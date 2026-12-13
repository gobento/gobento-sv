// src/lib/server/payments/handler.ts
import { db } from '#lib/server/db.js';
import { payments, businessWallets, reservations, paymentAttempts } from '#lib/server/schema.js';
import { eq, and } from 'drizzle-orm';
import { TetherService, platformWalletAddress } from './tether';
import { ZarinpalService } from './zarinpal';
import { createStarsInvoice } from '#lib/server/telegram/stars.js';
import { CurrencyService } from './currency';
import { SettlementService } from './settlement';

export class PaymentHandler {
	private static tetherService = new TetherService();
	private static currencyService = new CurrencyService();

	/**
	 * Record a single payment attempt in the full payment-attempt log.
	 * Best-effort only: logging must never break the payment flow.
	 */
	private static async logAttempt(
		attempt: {
			paymentId?: string | null;
			offerId?: string | null;
			userAccountId?: string | null;
			businessAccountId?: string | null;
			paymentMethod: 'iban' | 'tether' | 'telegram_stars';
			amount?: number | null;
			currency?: string | null;
			outcome: 'initiated' | 'redirected' | 'switched' | 'failed' | 'cancelled' | 'completed';
			reason?: string | null;
			isMock?: boolean;
		},
		/** Pass the open transaction when it holds a lock on the payment row. */
		executor: Pick<typeof db, 'insert'> = db
	): Promise<void> {
		try {
			await executor.insert(paymentAttempts).values({
				id: crypto.randomUUID(),
				paymentId: attempt.paymentId ?? null,
				offerId: attempt.offerId ?? null,
				userAccountId: attempt.userAccountId ?? null,
				businessAccountId: attempt.businessAccountId ?? null,
				paymentMethod: attempt.paymentMethod,
				amount: attempt.amount ?? null,
				currency: attempt.currency ?? null,
				outcome: attempt.outcome,
				reason: attempt.reason ?? null,
				isMock: attempt.isMock ?? false
			});
		} catch (err) {
			console.error('Failed to log payment attempt:', err);
		}
	}

	/**
	 * Calculate platform fee (round UP to ensure we cover costs)
	 */
	private static calculateFee(
		amount: number,
		paymentMethod: 'iban' | 'tether' | 'telegram_stars'
	): number {
		const feePercentage = paymentMethod === 'tether' ? 0.03 : 0.05; // 3% for Tether, 5% for the rest
		const fee = amount * feePercentage;

		// Round fee UP to 2 decimal places
		return Math.ceil(fee * 100) / 100;
	}

	/**
	 * Calculate business amount (what they receive after fees)
	 * Round DOWN to ensure we don't overpay
	 */
	private static calculateBusinessAmount(amount: number, fee: number): number {
		const businessAmount = amount - fee;

		// Round DOWN to 2 decimal places (floor instead of ceil)
		return Math.floor(businessAmount * 100) / 100;
	}

	/**
	 * Generate unique claim token for reservation
	 */
	private static generateClaimToken(): string {
		return `CLAIM-${crypto.randomUUID()}`;
	}

	static async initiatePayment(params: {
		offerId: string;
		userAccountId: string;
		businessAccountId: string;
		amount: number;
		currency: string;
		paymentMethod: 'iban' | 'tether' | 'telegram_stars';
		pickupDate: Date;
		metadata?: { email?: string } & Record<string, unknown>;
	}): Promise<{
		success: boolean;
		paymentId?: string;
		zarinpalAuthority?: string;
		zarinpalPaymentUrl?: string;
		tetherAddress?: string;
		amountUsdt?: number;
		conversionRate?: number;
		error?: string;
	}> {
		try {
			// Get live conversion to USDT
			const conversion = await this.currencyService.convertToUsdt(params.amount, params.currency);

			// Calculate fees (on original amount)
			const feeAmount = this.calculateFee(params.amount, params.paymentMethod);
			const businessAmount = this.calculateBusinessAmount(params.amount, feeAmount);

			// Calculate fee and business amounts in USDT as well
			const feeAmountUsdt = this.calculateFee(conversion.amountUsdt, params.paymentMethod);
			const businessAmountUsdt = this.calculateBusinessAmount(conversion.amountUsdt, feeAmountUsdt);

			console.log('conversion', conversion);
			console.log('feeAmountUsdt', feeAmountUsdt);
			console.log('businessAmountUsdt', businessAmountUsdt);
			console.log('params.amount', params.amount);

			// Create payment record with USDT amount stored
			const [payment] = await db
				.insert(payments)
				.values({
					id: crypto.randomUUID(),
					offerId: params.offerId,
					userAccountId: params.userAccountId,
					businessAccountId: params.businessAccountId,
					amount: params.amount,
					currency: params.currency,
					amountUsdt: conversion.amountUsdt, // ALWAYS store USDT equivalent
					paymentMethod: params.paymentMethod,
					feeAmount,
					businessAmount,
					status: 'pending',
					payoutStatus: 'pending_payout',
					metadata: JSON.stringify({
						...params.metadata,
						pickupDate: params.pickupDate.toISOString(),
						calculatedAt: new Date().toISOString(),
						conversionRate: conversion.rate,
						conversionTimestamp: conversion.timestamp.toISOString(),
						feeAmountUsdt,
						businessAmountUsdt,
						conversionNote:
							params.currency === 'USDT'
								? 'Direct USDT payment'
								: `Converted from ${params.currency} at rate ${conversion.rate.toFixed(6)} (via CoinGecko)`
					}),
					expiresAt: new Date(Date.now() + 30 * 60 * 1000) // 30 minutes
				})
				.returning();

			// Log the attempt for this payment option.
			await this.logAttempt({
				paymentId: payment.id,
				offerId: params.offerId,
				userAccountId: params.userAccountId,
				businessAccountId: params.businessAccountId,
				paymentMethod: params.paymentMethod,
				amount: params.amount,
				currency: params.currency,
				outcome: 'initiated'
			});

			// Handle payment method
			if (params.paymentMethod === 'iban') {
				// Initiate Zarinpal payment
				const callbackUrl = `${process.env.PUBLIC_APP_URL || 'http://localhost:5173'}/payments/verify?paymentId=${payment.id}`;

				const zarinpalResult = await ZarinpalService.requestPayment({
					amount: params.amount,
					description: `Payment for offer ${params.offerId}`,
					email: params.metadata?.email,
					callbackUrl,
					metadata: {
						paymentId: payment.id,
						offerId: params.offerId
					}
				});

				if (!zarinpalResult.success) {
					// Update payment status to failed
					await db
						.update(payments)
						.set({
							status: 'failed',
							errorMessage: zarinpalResult.error
						})
						.where(eq(payments.id, payment.id));

					await this.logAttempt({
						paymentId: payment.id,
						offerId: params.offerId,
						userAccountId: params.userAccountId,
						businessAccountId: params.businessAccountId,
						paymentMethod: 'iban',
						amount: params.amount,
						currency: params.currency,
						outcome: 'failed',
						reason: zarinpalResult.error
					});

					return {
						success: false,
						error: zarinpalResult.error
					};
				}

				// Update payment with Zarinpal reference
				await db
					.update(payments)
					.set({
						ibanReference: zarinpalResult.authority,
						status: 'processing'
					})
					.where(eq(payments.id, payment.id));

				await this.logAttempt({
					paymentId: payment.id,
					offerId: params.offerId,
					userAccountId: params.userAccountId,
					businessAccountId: params.businessAccountId,
					paymentMethod: 'iban',
					amount: params.amount,
					currency: params.currency,
					outcome: 'redirected'
				});

				return {
					success: true,
					paymentId: payment.id,
					zarinpalAuthority: zarinpalResult.authority,
					zarinpalPaymentUrl: zarinpalResult.paymentUrl,
					amountUsdt: conversion.amountUsdt,
					conversionRate: conversion.rate
				};
			} else if (params.paymentMethod === 'tether') {
				// Get business wallet for USDT transfers
				const [wallet] = await db
					.select()
					.from(businessWallets)
					.where(eq(businessWallets.accountId, params.businessAccountId))
					.limit(1);

				// If business doesn't have USDT wallet, try IBAN fallback
				if (!wallet?.tetherAddress || !wallet.tetherEnabled) {
					if (wallet?.ibanNumber && wallet.ibanEnabled) {
						// Fallback to IBAN payment
						console.log('Business USDT wallet not configured, falling back to IBAN');

						// Mark the original Tether attempt as switched to IBAN.
						await db
							.update(payments)
							.set({
								status: 'failed',
								errorMessage: 'Switched to IBAN: business USDT wallet not configured'
							})
							.where(eq(payments.id, payment.id));

						await this.logAttempt({
							paymentId: payment.id,
							offerId: params.offerId,
							userAccountId: params.userAccountId,
							businessAccountId: params.businessAccountId,
							paymentMethod: 'tether',
							amount: params.amount,
							currency: params.currency,
							outcome: 'switched',
							reason: 'Business USDT wallet not configured, falling back to IBAN'
						});

						return await this.initiatePayment({
							...params,
							paymentMethod: 'iban'
						});
					}

					await db
						.update(payments)
						.set({
							status: 'failed',
							errorMessage: 'Business wallet not configured for either USDT or IBAN'
						})
						.where(eq(payments.id, payment.id));

					await this.logAttempt({
						paymentId: payment.id,
						offerId: params.offerId,
						userAccountId: params.userAccountId,
						businessAccountId: params.businessAccountId,
						paymentMethod: 'tether',
						amount: params.amount,
						currency: params.currency,
						outcome: 'failed',
						reason: 'Business wallet not configured for either USDT or IBAN'
					});

					return {
						success: false,
						error: 'Business wallet not configured'
					};
				}

				// Generate payment request (user pays to platform wallet)
				const tetherResult = await this.tetherService.generatePaymentRequest({
					businessWalletAddress: wallet.tetherAddress,
					amount: conversion.amountUsdt, // Use calculated USDT amount
					orderId: payment.id
				});

				if (!tetherResult.success) {
					await db
						.update(payments)
						.set({
							status: 'failed',
							errorMessage: tetherResult.error
						})
						.where(eq(payments.id, payment.id));

					await this.logAttempt({
						paymentId: payment.id,
						offerId: params.offerId,
						userAccountId: params.userAccountId,
						businessAccountId: params.businessAccountId,
						paymentMethod: 'tether',
						amount: params.amount,
						currency: params.currency,
						outcome: 'failed',
						reason: tetherResult.error
					});

					return {
						success: false,
						error: tetherResult.error
					};
				}

				// Update payment status
				await db
					.update(payments)
					.set({
						status: 'processing'
					})
					.where(eq(payments.id, payment.id));

				await this.logAttempt({
					paymentId: payment.id,
					offerId: params.offerId,
					userAccountId: params.userAccountId,
					businessAccountId: params.businessAccountId,
					paymentMethod: 'tether',
					amount: params.amount,
					currency: params.currency,
					outcome: 'redirected'
				});

				return {
					success: true,
					paymentId: payment.id,
					tetherAddress: platformWalletAddress(),
					amountUsdt: conversion.amountUsdt,
					conversionRate: conversion.rate
				};
			}

			return {
				success: false,
				error: 'Invalid payment method'
			};
		} catch (error) {
			console.error('Payment initiation error:', error);
			return {
				success: false,
				error: error instanceof Error ? error.message : 'Unknown error'
			};
		}
	}

	/**
	 * Create reservation after payment is completed
	 */
	private static async addToSettlement(paymentId: string): Promise<void> {
		// Queued for the business' month-end payout; a failure must not undo the payment.
		try {
			await SettlementService.addPaymentToSettlement(paymentId);
		} catch (error) {
			console.error('Failed to add payment to settlement:', error);
		}
	}

	/**
	 * Runs on the caller's transaction: that transaction holds a row lock on the
	 * payment, so updating it through another connection would wait forever.
	 */
	private static async createReservation(
		executor: Pick<typeof db, 'insert' | 'update'>,
		params: {
			paymentId: string;
			offerId: string;
			userAccountId: string;
			pickupDate: Date;
		}
	): Promise<{ success: boolean; reservationId?: string; error?: string }> {
		try {
			const pickupFrom = params.pickupDate;
			const pickupUntil = new Date(pickupFrom.getTime() + 3600000); // +1 hour

			const [reservation] = await executor
				.insert(reservations)
				.values({
					id: crypto.randomUUID(),
					offerId: params.offerId,
					userAccountId: params.userAccountId,
					status: 'active',
					pickupFrom,
					pickupUntil,
					claimToken: this.generateClaimToken()
				})
				.returning();

			// Link payment to reservation
			await executor
				.update(payments)
				.set({
					reservationId: reservation.id
				})
				.where(eq(payments.id, params.paymentId));

			return {
				success: true,
				reservationId: reservation.id
			};
		} catch (error) {
			console.error('Reservation creation error:', error);
			return {
				success: false,
				error: error instanceof Error ? error.message : 'Unknown error'
			};
		}
	}

	/**
	 * Complete Zarinpal payment after user returns from gateway
	 */
	static async completeZarinpalPayment(params: {
		paymentId: string;
		authority: string;
		status: string;
	}): Promise<{
		success: boolean;
		reservationId?: string;
		error?: string;
	}> {
		try {
			// Use transaction with row locking to prevent race conditions
			const result = await db.transaction(async (tx) => {
				// Get payment record with row lock
				const [payment] = await tx
					.select()
					.from(payments)
					.where(eq(payments.id, params.paymentId))
					.for('update') // Locks the row
					.limit(1);

				if (!payment) {
					return { success: false, error: 'Payment not found' };
				}

				if (payment.status !== 'processing') {
					return { success: false, error: 'Payment is not in processing state' };
				}

				// Check if user cancelled
				if (params.status !== 'OK') {
					await tx
						.update(payments)
						.set({
							status: 'failed',
							errorMessage: 'Payment cancelled by user'
						})
						.where(eq(payments.id, params.paymentId));

					await this.logAttempt(
						{
							paymentId: payment.id,
							offerId: payment.offerId,
							userAccountId: payment.userAccountId,
							businessAccountId: payment.businessAccountId,
							paymentMethod: payment.paymentMethod,
							amount: payment.amount,
							currency: payment.currency,
							outcome: 'cancelled',
							reason: 'Payment cancelled by user'
						},
						tx
					);

					return {
						success: false,
						error: 'Payment cancelled'
					};
				}

				// Verify payment with Zarinpal
				const verifyResult = await ZarinpalService.verifyPayment({
					authority: params.authority,
					amount: payment.amount
				});

				if (!verifyResult.success) {
					await tx
						.update(payments)
						.set({
							status: 'failed',
							errorMessage: verifyResult.error
						})
						.where(eq(payments.id, params.paymentId));

					await this.logAttempt(
						{
							paymentId: payment.id,
							offerId: payment.offerId,
							userAccountId: payment.userAccountId,
							businessAccountId: payment.businessAccountId,
							paymentMethod: payment.paymentMethod,
							amount: payment.amount,
							currency: payment.currency,
							outcome: 'failed',
							reason: verifyResult.error
						},
						tx
					);

					return {
						success: false,
						error: verifyResult.error
					};
				}

				// Payment verified - update status
				await tx
					.update(payments)
					.set({
						status: 'completed',
						ibanReference: `REF_${verifyResult.refId}`,
						completedAt: new Date(),
						payoutStatus: 'queued_for_payout'
					})
					.where(eq(payments.id, params.paymentId));

				await this.logAttempt(
					{
						paymentId: payment.id,
						offerId: payment.offerId,
						userAccountId: payment.userAccountId,
						businessAccountId: payment.businessAccountId,
						paymentMethod: payment.paymentMethod,
						amount: payment.amount,
						currency: payment.currency,
						outcome: 'completed'
					},
					tx
				);

				// Create reservation
				const metadata = payment.metadata ? JSON.parse(payment.metadata) : {};
				const pickupDate = metadata.pickupDate ? new Date(metadata.pickupDate) : new Date();

				const reservationResult = await this.createReservation(tx, {
					paymentId: payment.id,
					offerId: payment.offerId,
					userAccountId: payment.userAccountId,
					pickupDate
				});

				if (!reservationResult.success) {
					// Log error but don't fail the payment
					console.error('Failed to create reservation:', reservationResult.error);
				}

				return {
					success: true,
					reservationId: reservationResult.reservationId
				};
			});

			// After commit, so the settlement sees the payment as completed.
			if (result.success) await this.addToSettlement(params.paymentId);
			return result;
		} catch (error) {
			console.error('Zarinpal completion error:', error);
			return {
				success: false,
				error: error instanceof Error ? error.message : 'Unknown error'
			};
		}
	}

	/**
	 * Verify USDT payment transaction
	 */
	static async verifyTetherPayment(params: { paymentId: string; txHash: string }): Promise<{
		success: boolean;
		/** Transfer found but not confirmed yet; the payment stays open, ask again later. */
		pending?: boolean;
		confirmations?: number;
		reservationId?: string;
		error?: string;
	}> {
		try {
			// Check for idempotency - has this txHash been processed?
			const [existingPayment] = await db
				.select()
				.from(payments)
				.where(and(eq(payments.tetherTxHash, params.txHash), eq(payments.status, 'completed')))
				.limit(1);

			if (existingPayment) {
				return {
					success: true,
					reservationId: existingPayment.reservationId || undefined
				};
			}

			// Use transaction with row locking
			const result = await db.transaction(async (tx) => {
				// Get payment record with lock
				const [payment] = await tx
					.select()
					.from(payments)
					.where(eq(payments.id, params.paymentId))
					.for('update') // Locks the row
					.limit(1);

				if (!payment) {
					return { success: false, error: 'Payment not found' };
				}

				if (payment.status !== 'processing') {
					return { success: false, error: 'Payment is not in processing state' };
				}

				// Verify the blockchain transaction
				const verifyResult = await this.tetherService.verifyPayment({
					txHash: params.txHash,
					expectedAmount: payment.amountUsdt!, // Use stored USDT amount
					recipientAddress: platformWalletAddress()
				});

				if (verifyResult.pending) {
					return { success: false, pending: true, confirmations: verifyResult.confirmations ?? 0 };
				}

				if (!verifyResult.success) {
					// Usually a mistyped or wrong hash. Keep the payment open so the
					// customer can paste the right one instead of starting over.
					await tx
						.update(payments)
						.set({ errorMessage: verifyResult.error })
						.where(eq(payments.id, params.paymentId));

					await this.logAttempt(
						{
							paymentId: payment.id,
							offerId: payment.offerId,
							userAccountId: payment.userAccountId,
							businessAccountId: payment.businessAccountId,
							paymentMethod: payment.paymentMethod,
							amount: payment.amount,
							currency: payment.currency,
							outcome: 'failed',
							reason: verifyResult.error
						},
						tx
					);

					return {
						success: false,
						error: verifyResult.error
					};
				}

				// Payment verified - update status
				await tx
					.update(payments)
					.set({
						status: 'completed',
						tetherTxHash: params.txHash,
						tetherFromAddress: verifyResult.from,
						completedAt: new Date(),
						payoutStatus: 'queued_for_payout'
					})
					.where(eq(payments.id, params.paymentId));

				await this.logAttempt(
					{
						paymentId: payment.id,
						offerId: payment.offerId,
						userAccountId: payment.userAccountId,
						businessAccountId: payment.businessAccountId,
						paymentMethod: payment.paymentMethod,
						amount: payment.amount,
						currency: payment.currency,
						outcome: 'completed'
					},
					tx
				);

				// Create reservation
				const metadata = payment.metadata ? JSON.parse(payment.metadata) : {};
				const pickupDate = metadata.pickupDate ? new Date(metadata.pickupDate) : new Date();

				const reservationResult = await this.createReservation(tx, {
					paymentId: payment.id,
					offerId: payment.offerId,
					userAccountId: payment.userAccountId,
					pickupDate
				});

				if (!reservationResult.success) {
					console.error('Failed to create reservation:', reservationResult.error);
				}

				return {
					success: true,
					reservationId: reservationResult.reservationId
				};
			});

			// After commit, so the settlement sees the payment as completed.
			if (result.success) await this.addToSettlement(params.paymentId);
			return result;
		} catch (error) {
			console.error('Tether verification error:', error);
			return {
				success: false,
				error: error instanceof Error ? error.message : 'Unknown error'
			};
		}
	}

	/**
	 * Start a Telegram Stars payment: create the pending record and ask the
	 * Bot API for an invoice link. The bot confirms the charge later through
	 * {@link completeStarsPayment}.
	 */
	static async initiateStarsPayment(params: {
		offerId: string;
		userAccountId: string;
		businessAccountId: string;
		/** Price in Stars (the invoice amount). */
		stars: number;
		/** USDT equivalent, kept for settlement reporting. */
		amountUsdt: number;
		title: string;
		description: string;
		pickupDate: Date;
		metadata?: Record<string, unknown>;
	}): Promise<{
		success: boolean;
		paymentId?: string;
		invoiceUrl?: string;
		error?: string;
	}> {
		try {
			const feeAmount = this.calculateFee(params.stars, 'telegram_stars');
			const businessAmount = this.calculateBusinessAmount(params.stars, feeAmount);

			const [payment] = await db
				.insert(payments)
				.values({
					id: crypto.randomUUID(),
					offerId: params.offerId,
					userAccountId: params.userAccountId,
					businessAccountId: params.businessAccountId,
					amount: params.stars,
					currency: 'XTR',
					amountUsdt: params.amountUsdt,
					paymentMethod: 'telegram_stars',
					feeAmount,
					businessAmount,
					status: 'pending',
					payoutStatus: 'pending_payout',
					metadata: JSON.stringify({
						...params.metadata,
						pickupDate: params.pickupDate.toISOString(),
						stars: params.stars,
						calculatedAt: new Date().toISOString()
					}),
					expiresAt: new Date(Date.now() + 30 * 60 * 1000)
				})
				.returning();

			await this.logAttempt({
				paymentId: payment.id,
				offerId: params.offerId,
				userAccountId: params.userAccountId,
				businessAccountId: params.businessAccountId,
				paymentMethod: 'telegram_stars',
				amount: params.stars,
				currency: 'XTR',
				outcome: 'initiated'
			});

			const invoice = await createStarsInvoice({
				title: params.title,
				description: params.description,
				paymentId: payment.id,
				userAccountId: params.userAccountId,
				stars: params.stars
			});

			if (!invoice.ok) {
				await db
					.update(payments)
					.set({ status: 'failed', errorMessage: invoice.error })
					.where(eq(payments.id, payment.id));
				await this.logAttempt({
					paymentId: payment.id,
					offerId: params.offerId,
					userAccountId: params.userAccountId,
					businessAccountId: params.businessAccountId,
					paymentMethod: 'telegram_stars',
					amount: params.stars,
					currency: 'XTR',
					outcome: 'failed',
					reason: invoice.error
				});
				return { success: false, error: invoice.error };
			}

			await db.update(payments).set({ status: 'processing' }).where(eq(payments.id, payment.id));

			return { success: true, paymentId: payment.id, invoiceUrl: invoice.url };
		} catch (error) {
			console.error('Stars payment initiation error:', error);
			return {
				success: false,
				error: error instanceof Error ? error.message : 'Unknown error'
			};
		}
	}

	/**
	 * The bot reports a successful Stars charge: mark the payment completed
	 * and create the reservation. Idempotent, so a repeated callback is safe.
	 */
	static async completeStarsPayment(params: {
		paymentId: string;
		userAccountId?: string;
		chargeId: string;
		amount: number;
	}): Promise<{
		success: boolean;
		reservationId?: string;
		alreadyCompleted?: boolean;
		error?: string;
	}> {
		try {
			const result = await db.transaction(async (tx) => {
				const [payment] = await tx
					.select()
					.from(payments)
					.where(eq(payments.id, params.paymentId))
					.for('update') // Locks the row
					.limit(1);

				if (!payment) return { success: false, error: 'Payment not found' };
				if (payment.paymentMethod !== 'telegram_stars') {
					return { success: false, error: 'Not a Telegram Stars payment' };
				}
				if (params.userAccountId && payment.userAccountId !== params.userAccountId) {
					return { success: false, error: 'Payment belongs to another account' };
				}
				if (payment.status === 'completed') {
					return {
						success: true,
						alreadyCompleted: true,
						reservationId: payment.reservationId ?? undefined
					};
				}
				if (payment.status !== 'pending' && payment.status !== 'processing') {
					return { success: false, error: `Payment is ${payment.status}` };
				}
				if (Math.round(payment.amount) !== Math.round(params.amount)) {
					return { success: false, error: 'The charged amount does not match the invoice' };
				}

				await tx
					.update(payments)
					.set({
						status: 'completed',
						telegramChargeId: params.chargeId,
						completedAt: new Date(),
						payoutStatus: 'queued_for_payout'
					})
					.where(eq(payments.id, params.paymentId));

				await this.logAttempt(
					{
						paymentId: payment.id,
						offerId: payment.offerId,
						userAccountId: payment.userAccountId,
						businessAccountId: payment.businessAccountId,
						paymentMethod: 'telegram_stars',
						amount: payment.amount,
						currency: payment.currency,
						outcome: 'completed'
					},
					tx
				);

				const metadata = payment.metadata ? JSON.parse(payment.metadata) : {};
				const pickupDate = metadata.pickupDate ? new Date(metadata.pickupDate) : new Date();

				const reservationResult = await this.createReservation(tx, {
					paymentId: payment.id,
					offerId: payment.offerId,
					userAccountId: payment.userAccountId,
					pickupDate
				});

				if (!reservationResult.success) {
					console.error('Failed to create reservation:', reservationResult.error);
				}

				return { success: true, reservationId: reservationResult.reservationId };
			});

			// After commit, so the settlement sees the payment as completed.
			if (result.success && !result.alreadyCompleted) await this.addToSettlement(params.paymentId);
			return result;
		} catch (error) {
			console.error('Stars payment completion error:', error);
			return {
				success: false,
				error: error instanceof Error ? error.message : 'Unknown error'
			};
		}
	}

	/** Status of a Stars payment for the waiting screen (only for its owner). */
	static async starsPaymentStatus(
		paymentId: string,
		userAccountId: string
	): Promise<{ status: string; reservationId?: string } | null> {
		const [payment] = await db
			.select({
				status: payments.status,
				reservationId: payments.reservationId,
				userAccountId: payments.userAccountId
			})
			.from(payments)
			.where(and(eq(payments.id, paymentId), eq(payments.paymentMethod, 'telegram_stars')))
			.limit(1);
		if (!payment || payment.userAccountId !== userAccountId) return null;
		return { status: payment.status, reservationId: payment.reservationId ?? undefined };
	}
}
