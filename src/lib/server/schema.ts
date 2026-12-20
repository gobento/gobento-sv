// src/lib/server/schema.ts
import {
	pgTable,
	boolean,
	integer,
	text,
	doublePrecision,
	timestamp,
	primaryKey,
	time,
	uniqueIndex,
	index
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// Base accounts table - shared fields for all account types
export const accounts = pgTable('accounts', {
	id: text('id').primaryKey(),
	email: text('email').notNull().unique(),
	accountType: text('account_type', {
		enum: ['user', 'moderator', 'business', 'charity', 'admin', 'employee']
	}).notNull(),
	// Telegram user id, once the account signs in with or connects Telegram
	telegramId: text('telegram_id').unique(),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Files uploaded to Backblaze
export const files = pgTable('files', {
	id: text('id').primaryKey(),
	key: text('key').notNull().unique(),
	fileName: text('file_name').notNull(),
	contentType: text('content_type').notNull(),
	sizeBytes: integer('size_bytes').notNull(),
	uploadedBy: text('uploaded_by')
		.notNull()
		.references(() => accounts.id, { onDelete: 'cascade' }),
	uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow()
});

// User-specific data
export const userProfiles = pgTable('user_profiles', {
	accountId: text('account_id')
		.primaryKey()
		.references(() => accounts.id, { onDelete: 'cascade' }),

	// Payment configuration - users can have optional payment methods
	ibanNumber: text('iban_number'),
	ibanEnabled: boolean('iban_enabled').notNull().default(false),
	ibanConfirmed: boolean('iban_confirmed').notNull().default(false),
	tetherAddress: text('tether_address'),
	tetherEnabled: boolean('tether_enabled').notNull().default(false),
	tetherConfirmed: boolean('tether_confirmed').notNull().default(false),
	preferredPaymentMethod: text('preferred_payment_method', {
		enum: ['iban', 'tether']
	}),

	// Timestamps
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

// Business-specific data
export const businessProfiles = pgTable(
	'business_profiles',
	{
		accountId: text('account_id')
			.primaryKey()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		description: text('description').notNull(),
		country: text('country').notNull(),
		businessType: text('business_type', {
			enum: ['bakery', 'restaurant', 'cafe', 'grocery', 'supermarket', 'hotel', 'catering', 'other']
		}).notNull(),
		profilePictureId: text('profile_picture_id')
			.notNull()
			.references(() => files.id, { onDelete: 'restrict' }),

		// Verification handled manually by a moderator before the business can go live
		verificationStatus: text('verification_status', {
			enum: ['pending', 'verified', 'rejected']
		})
			.notNull()
			.default('pending'),
		verificationNotes: text('verification_notes'),
		verifiedAt: timestamp('verified_at', { withTimezone: true }),
		verifiedByAccountId: text('verified_by_account_id').references(() => accounts.id, {
			onDelete: 'set null'
		})
	},
	(table) => ({
		verificationStatus: index('business_profiles_verification_idx').on(table.verificationStatus)
	})
);

// Business locations
export const businessLocations = pgTable(
	'business_locations',
	{
		id: text('id').primaryKey(),
		businessAccountId: text('business_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		address: text('address').notNull(),
		city: text('city').notNull(),
		province: text('province'),
		zipCode: text('zip_code').notNull(),
		country: text('country').notNull(),
		latitude: doublePrecision('latitude').notNull(),
		longitude: doublePrecision('longitude').notNull(),
		imageId: text('image_id')
			.notNull()
			.references(() => files.id, { onDelete: 'set null' }),
		// Weekly opening hours as JSON (see src/lib/openingHours.ts); null = not set.
		openingHours: text('opening_hours'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => ({
		businessAccount: index('business_locations_business_idx').on(table.businessAccountId)
	})
);

// User favorite locations
export const favoriteLocations = pgTable(
	'favorite_locations',
	{
		accountId: text('account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		locationId: text('location_id')
			.notNull()
			.references(() => businessLocations.id, { onDelete: 'cascade' }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => ({
		pk: primaryKey({ columns: [table.accountId, table.locationId] }),
		location: index('favorite_locations_location_idx').on(table.locationId)
	})
);

// Business offers
export const businessOffers = pgTable(
	'business_offers',
	{
		id: text('id').primaryKey(),
		businessAccountId: text('business_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		locationId: text('location_id').references(() => businessLocations.id, { onDelete: 'cascade' }),
		imageId: text('image_id').references(() => files.id, { onDelete: 'set null' }),
		name: text('name').notNull(),
		description: text('description').notNull(),
		originalValue: doublePrecision('original_value').notNull(),
		price: doublePrecision('price').notNull(),
		currency: text('currency').notNull().default('EUR'),
		isActive: boolean('is_active').notNull().default(true),
		isRecurring: boolean('is_recurring').notNull().default(false),
		validUntil: timestamp('valid_until', { withTimezone: true }),
		quantity: integer('quantity').notNull().default(1),
		pickupTimeFrom: time('pickup_time_from').notNull(),
		pickupTimeUntil: time('pickup_time_until').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => ({
		businessAccount: index('business_offers_business_idx').on(table.businessAccountId),
		location: index('business_offers_location_idx').on(table.locationId),
		active: index('business_offers_active_idx')
			.on(table.createdAt)
			.where(sql`${table.isActive}`)
	})
);

// Offer reservations
export const reservations = pgTable(
	'reservations',
	{
		id: text('id').primaryKey(),
		offerId: text('offer_id')
			.notNull()
			.references(() => businessOffers.id, { onDelete: 'cascade' }),
		userAccountId: text('user_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		status: text('status', {
			enum: ['active', 'completed', 'expired', 'claimed']
		})
			.notNull()
			.default('active'),
		pickupFrom: timestamp('pickup_from', { withTimezone: true }).notNull(),
		pickupUntil: timestamp('pickup_until', { withTimezone: true }).notNull(),
		reservedAt: timestamp('reserved_at', { withTimezone: true }).notNull().defaultNow(),
		completedAt: timestamp('completed_at', { withTimezone: true }),
		claimedAt: timestamp('claimed_at', { withTimezone: true }),
		claimedBy: text('claimed_by').references(() => accounts.id, { onDelete: 'set null' }),
		claimToken: text('claim_token').notNull().unique(),
		notes: text('notes')
	},
	(table) => ({
		userAccount: index('reservations_user_account_idx').on(table.userAccountId),
		offerStatus: index('reservations_offer_status_idx').on(table.offerId, table.status),
		activeOffer: index('reservations_active_offer_idx')
			.on(table.offerId)
			.where(sql`${table.status} = 'active'`),
		reservedAt: index('reservations_reserved_at_idx').on(table.reservedAt)
	})
);

// Friend invites for reservations
export const reservationInvites = pgTable(
	'reservation_invites',
	{
		id: text('id').primaryKey(),
		reservationId: text('reservation_id')
			.notNull()
			.references(() => reservations.id, { onDelete: 'cascade' }),
		invitedByAccountId: text('invited_by_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		invitedAccountId: text('invited_account_id').references(() => accounts.id, {
			onDelete: 'cascade'
		}),
		userId: text('user_id').references(() => accounts.id, { onDelete: 'set null' }),
		inviteToken: text('invite_token').notNull().unique(),
		status: text('status', { enum: ['pending', 'accepted', 'declined', 'expired'] })
			.notNull()
			.default('pending'),
		invitedAt: timestamp('invited_at', { withTimezone: true }).notNull().defaultNow(),
		acceptedAt: timestamp('accepted_at', { withTimezone: true }),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
	},
	(table) => ({
		reservation: index('reservation_invites_reservation_idx').on(table.reservationId)
	})
);

// Reservation claims by staff
export const reservationClaims = pgTable('reservation_claims', {
	id: text('id').primaryKey(),
	reservationId: text('reservation_id')
		.notNull()
		.references(() => reservations.id, { onDelete: 'cascade' })
		.unique(),
	claimedByAccountId: text('claimed_by_account_id')
		.notNull()
		.references(() => accounts.id, { onDelete: 'cascade' }),
	claimedAt: timestamp('claimed_at', { withTimezone: true }).notNull().defaultNow(),
	notes: text('notes')
});

// Bags people are waiting for: one row per offer and account. When a bag
// frees up the row is notified and removed (see server/waitlist.ts).
export const offerWaitlist = pgTable(
	'offer_waitlist',
	{
		id: text('id').primaryKey(),
		offerId: text('offer_id')
			.notNull()
			.references(() => businessOffers.id, { onDelete: 'cascade' }),
		accountId: text('account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		notifiedAt: timestamp('notified_at', { withTimezone: true })
	},
	(table) => ({
		offerAccount: uniqueIndex('offer_waitlist_offer_account_idx').on(
			table.offerId,
			table.accountId
		),
		account: index('offer_waitlist_account_idx').on(table.accountId)
	})
);

// Reviews of a collected bag: one per reservation, written by its collector.
// The author's display name is snapshotted so public pages never show emails.
export const offerReviews = pgTable(
	'offer_reviews',
	{
		id: text('id').primaryKey(),
		reservationId: text('reservation_id')
			.notNull()
			.references(() => reservations.id, { onDelete: 'cascade' })
			.unique(),
		offerId: text('offer_id')
			.notNull()
			.references(() => businessOffers.id, { onDelete: 'cascade' }),
		businessAccountId: text('business_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		userAccountId: text('user_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		authorName: text('author_name').notNull(),
		/** 1..5 stars. */
		rating: integer('rating').notNull(),
		comment: text('comment'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => ({
		offer: index('offer_reviews_offer_idx').on(table.offerId),
		business: index('offer_reviews_business_idx').on(table.businessAccountId),
		userAccount: index('offer_reviews_user_idx').on(table.userAccountId)
	})
);

// Charity-specific data
export const charityProfiles = pgTable(
	'charity_profiles',
	{
		accountId: text('account_id')
			.primaryKey()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		description: text('description').notNull(),
		country: text('country').notNull(),
		profilePictureId: text('profile_picture_id')
			.notNull()
			.references(() => files.id, { onDelete: 'restrict' }),

		// Verification handled manually by Go Bento staff before the charity goes live
		registrationNumber: text('registration_number').notNull(),
		contactEmail: text('contact_email').notNull(),
		verificationStatus: text('verification_status', {
			enum: ['pending', 'verified', 'rejected']
		})
			.notNull()
			.default('pending'),
		verificationNotes: text('verification_notes'),
		verifiedAt: timestamp('verified_at', { withTimezone: true }),
		verifiedByAccountId: text('verified_by_account_id').references(() => accounts.id, {
			onDelete: 'set null'
		})
	},
	(table) => ({
		verificationStatus: index('charity_profiles_verification_idx').on(table.verificationStatus)
	})
);

// Food types a charity is willing to receive (used for business search + matching)
export const charityFoodPreferences = pgTable(
	'charity_food_preferences',
	{
		charityAccountId: text('charity_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		foodType: text('food_type', {
			enum: [
				'bakery',
				'produce',
				'dairy',
				'prepared_meals',
				'packaged_dry',
				'frozen',
				'beverages',
				'other'
			]
		}).notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => ({
		pk: primaryKey({ columns: [table.charityAccountId, table.foodType] })
	})
);

// Regular gifts: a business gives surplus food to a charity on a fixed schedule.
// The charity agrees once; each occurrence is then created as an accepted pickup request.
export const recurringGifts = pgTable(
	'recurring_gifts',
	{
		id: text('id').primaryKey(),
		businessAccountId: text('business_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		charityAccountId: text('charity_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		locationId: text('location_id').references(() => businessLocations.id, {
			onDelete: 'set null'
		}),
		foodType: text('food_type', {
			enum: [
				'bakery',
				'produce',
				'dairy',
				'prepared_meals',
				'packaged_dry',
				'frozen',
				'beverages',
				'other'
			]
		}),
		message: text('message').notNull(),
		frequency: text('frequency', { enum: ['weekly', 'biweekly', 'monthly'] }).notNull(),
		weekday: integer('weekday'), // 0-6, Sunday first (weekly / biweekly)
		dayOfMonth: integer('day_of_month'), // 1-28 (monthly)
		pickupTimeFrom: time('pickup_time_from').notNull(),
		pickupTimeUntil: time('pickup_time_until').notNull(),
		timeZone: text('time_zone').notNull(),
		startsOn: text('starts_on').notNull(), // YYYY-MM-DD in time_zone
		status: text('status', {
			enum: ['proposed', 'active', 'paused', 'declined', 'ended']
		})
			.notNull()
			.default('proposed'),
		// Start of the next pickup window that has not been turned into a request yet
		nextOccurrenceAt: timestamp('next_occurrence_at', { withTimezone: true }),
		notes: text('notes'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		respondedAt: timestamp('responded_at', { withTimezone: true }),
		endedAt: timestamp('ended_at', { withTimezone: true })
	},
	(table) => ({
		businessAccount: index('recurring_gifts_business_idx').on(table.businessAccountId),
		charityAccount: index('recurring_gifts_charity_idx').on(table.charityAccountId),
		due: index('recurring_gifts_due_idx').on(table.status, table.nextOccurrenceAt)
	})
);

// Pickup requests sent by a business to a charity to collect surplus food
export const pickupRequests = pgTable(
	'pickup_requests',
	{
		id: text('id').primaryKey(),
		businessAccountId: text('business_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		charityAccountId: text('charity_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		locationId: text('location_id').references(() => businessLocations.id, {
			onDelete: 'set null'
		}),
		offerId: text('offer_id').references(() => businessOffers.id, { onDelete: 'set null' }),
		foodType: text('food_type', {
			enum: [
				'bakery',
				'produce',
				'dairy',
				'prepared_meals',
				'packaged_dry',
				'frozen',
				'beverages',
				'other'
			]
		}),
		message: text('message').notNull(),
		proposedPickupFrom: timestamp('proposed_pickup_from', { withTimezone: true }),
		proposedPickupUntil: timestamp('proposed_pickup_until', { withTimezone: true }),
		status: text('status', {
			enum: ['pending', 'accepted', 'declined', 'cancelled', 'completed']
		})
			.notNull()
			.default('pending'),
		reservationId: text('reservation_id').references(() => reservations.id, {
			onDelete: 'set null'
		}),
		notes: text('notes'),
		recurringGiftId: text('recurring_gift_id').references(() => recurringGifts.id, {
			onDelete: 'set null'
		}),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		respondedAt: timestamp('responded_at', { withTimezone: true })
	},
	(table) => ({
		// One request per gift occurrence, even when two requests race to create it
		giftOccurrence: uniqueIndex('pickup_requests_gift_occurrence_idx').on(
			table.recurringGiftId,
			table.proposedPickupFrom
		),
		businessAccount: index('pickup_requests_business_idx').on(table.businessAccountId),
		charityAccount: index('pickup_requests_charity_idx').on(table.charityAccountId),
		status: index('pickup_requests_status_idx').on(table.status)
	})
);

// Staff of a business or charity: a low-level account that works for one employer.
// Business staff are bound to exactly one location; charity staff to none.
export const employees = pgTable(
	'employees',
	{
		accountId: text('account_id')
			.primaryKey()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		employerAccountId: text('employer_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		locationId: text('location_id').references(() => businessLocations.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		// Subject (`sub`) of the company identity first used to sign in with SSO;
		// later SSO sign-ins must present the same one.
		ssoSubject: text('sso_subject'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => ({
		employer: index('employees_employer_idx').on(table.employerAccountId)
	})
);

// Company single sign-on (OpenID Connect) for an organisation's staff
export const ssoConnections = pgTable('sso_connections', {
	employerAccountId: text('employer_account_id')
		.primaryKey()
		.references(() => accounts.id, { onDelete: 'cascade' }),
	issuer: text('issuer').notNull(),
	clientId: text('client_id').notNull(),
	// AES-256-GCM, see lib/server/secretBox.ts
	clientSecretEncrypted: text('client_secret_encrypted').notNull(),
	enabled: boolean('enabled').notNull().default(true),
	// Staff may then only sign in through SSO (not with Google)
	requireSso: boolean('require_sso').notNull().default(false),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

// Admin-specific data
export const adminProfiles = pgTable('admin_profiles', {
	accountId: text('account_id')
		.primaryKey()
		.references(() => accounts.id, { onDelete: 'cascade' })
});

export const sessions = pgTable(
	'sessions',
	{
		id: text('id').primaryKey(),
		accountId: text('account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull()
	},
	(table) => ({
		account: index('sessions_account_idx').on(table.accountId)
	})
);

// User push notification subscriptions
export const pushSubscriptions = pgTable(
	'push_subscriptions',
	{
		id: text('id').primaryKey(),
		accountId: text('account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		ntfyTopic: text('ntfy_topic').notNull().unique(),
		isActive: boolean('is_active').notNull().default(true),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		lastNotifiedAt: timestamp('last_notified_at', { withTimezone: true })
	},
	(table) => ({
		account: index('push_subscriptions_account_idx').on(table.accountId)
	})
);

// Notification log
export const notificationLog = pgTable('notification_log', {
	id: text('id').primaryKey(),
	accountId: text('account_id')
		.notNull()
		.references(() => accounts.id, { onDelete: 'cascade' }),
	offerId: text('offer_id')
		.notNull()
		.references(() => businessOffers.id, { onDelete: 'cascade' }),
	ntfyTopic: text('ntfy_topic').notNull(),
	sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
	status: text('status', { enum: ['sent', 'failed'] }).notNull()
});

// User complaints about offers or locations
export const complaints = pgTable(
	'complaints',
	{
		id: text('id').primaryKey(),
		reporterAccountId: text('reporter_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		businessAccountId: text('business_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		targetType: text('target_type', { enum: ['offer', 'location'] }).notNull(),
		offerId: text('offer_id').references(() => businessOffers.id, { onDelete: 'cascade' }),
		locationId: text('location_id').references(() => businessLocations.id, { onDelete: 'cascade' }),
		category: text('category', {
			enum: ['quality', 'expired', 'unavailable', 'incorrect_info', 'hygiene', 'other']
		}).notNull(),
		message: text('message').notNull(),
		status: text('status', { enum: ['open', 'resolved'] })
			.notNull()
			.default('open'),
		resolutionNote: text('resolution_note'),
		resolvedByAccountId: text('resolved_by_account_id').references(() => accounts.id, {
			onDelete: 'set null'
		}),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		resolvedAt: timestamp('resolved_at', { withTimezone: true })
	},
	(table) => ({
		businessAccount: index('complaints_business_idx').on(table.businessAccountId)
	})
);

// Payment transactions
export const payments = pgTable(
	'payments',
	{
		id: text('id').primaryKey(),
		offerId: text('offer_id')
			.notNull()
			.references(() => businessOffers.id, { onDelete: 'cascade' }),
		userAccountId: text('user_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		businessAccountId: text('business_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		amount: doublePrecision('amount').notNull(),
		currency: text('currency').notNull(),
		amountUsdt: doublePrecision('amount_usdt'), // Store USDT amount separately
		paymentMethod: text('payment_method', {
			enum: ['iban', 'tether', 'telegram_stars']
		}).notNull(),
		feeAmount: doublePrecision('fee_amount').notNull(),
		businessAmount: doublePrecision('business_amount').notNull(),
		status: text('status', {
			enum: ['pending', 'processing', 'completed', 'failed', 'refunded']
		})
			.notNull()
			.default('pending'),
		ibanReference: text('iban_reference'),
		tetherTxHash: text('tether_tx_hash'),
		tetherFromAddress: text('tether_from_address'),
		// Telegram Stars charge id, set by the bot after a successful payment.
		telegramChargeId: text('telegram_charge_id'),
		isMock: boolean('is_mock').notNull().default(false),
		reservationId: text('reservation_id').references(() => reservations.id, {
			onDelete: 'set null'
		}),
		metadata: text('metadata'),
		errorMessage: text('error_message'),
		settlementId: text('settlement_id').references(() => monthlySettlements.id, {
			onDelete: 'set null'
		}),
		payoutStatus: text('payout_status', {
			enum: ['pending_payout', 'queued_for_payout', 'paid_out', 'payout_failed']
		})
			.notNull()
			.default('pending_payout'),
		paidOutAt: timestamp('paid_out_at', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		completedAt: timestamp('completed_at', { withTimezone: true }),
		expiresAt: timestamp('expires_at', { withTimezone: true })
	},
	(table) => ({
		reservation: index('payments_reservation_idx').on(table.reservationId),
		status: index('payments_status_idx').on(table.status),
		tetherTxHash: index('payments_tether_tx_hash_idx').on(table.tetherTxHash)
	})
);

// Payment wallet configurations - BUSINESSES MUST HAVE AT LEAST ONE
export const businessWallets = pgTable('business_wallets', {
	accountId: text('account_id')
		.primaryKey()
		.references(() => accounts.id, { onDelete: 'cascade' }),
	// At least one must be provided and enabled
	ibanNumber: text('iban_number'),
	ibanEnabled: boolean('iban_enabled').notNull().default(false),
	ibanConfirmed: boolean('iban_confirmed').notNull().default(false),
	tetherAddress: text('tether_address'),
	tetherEnabled: boolean('tether_enabled').notNull().default(false),
	tetherConfirmed: boolean('tether_confirmed').notNull().default(false),
	preferredPaymentMethod: text('preferred_payment_method', {
		enum: ['iban', 'tether']
	}).notNull(),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

// src/lib/server/schema.ts - ADD THESE TABLES

// Monthly settlement records for batched business payouts
export const monthlySettlements = pgTable(
	'monthly_settlements',
	{
		id: text('id').primaryKey(),
		businessAccountId: text('business_account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		month: text('month').notNull(), // Format: YYYY-MM
		year: integer('year').notNull(),

		// Separate tracking for each payment method
		ibanTotalAmount: doublePrecision('iban_total_amount').notNull().default(0),
		ibanPaymentCount: integer('iban_payment_count').notNull().default(0),
		ibanCurrency: text('iban_currency'), // EUR, IRR, etc.

		tetherTotalAmount: doublePrecision('tether_total_amount').notNull().default(0),
		tetherPaymentCount: integer('tether_payment_count').notNull().default(0),

		telegramTotalAmount: doublePrecision('telegram_total_amount').notNull().default(0),
		telegramPaymentCount: integer('telegram_payment_count').notNull().default(0),
		telegramCurrency: text('telegram_currency'), // XTR

		status: text('status', {
			enum: ['pending', 'processing', 'paid', 'failed', 'partially_paid']
		})
			.notNull()
			.default('pending'),

		// Payout tracking
		ibanPaidAt: timestamp('iban_paid_at', { withTimezone: true }),
		ibanTransactionRef: text('iban_transaction_ref'),
		ibanPayoutError: text('iban_payout_error'),

		tetherPaidAt: timestamp('tether_paid_at', { withTimezone: true }),
		tetherTxHash: text('tether_tx_hash'),
		tetherPayoutError: text('tether_payout_error'),

		notes: text('notes'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => ({
		businessAccount: index('monthly_settlements_business_idx').on(table.businessAccountId)
	})
);

// Link payments to settlements for reconciliation
export const settlementPayments = pgTable(
	'settlement_payments',
	{
		id: text('id').primaryKey(),
		settlementId: text('settlement_id')
			.notNull()
			.references(() => monthlySettlements.id, { onDelete: 'cascade' }),
		paymentId: text('payment_id')
			.notNull()
			.references(() => payments.id, { onDelete: 'cascade' })
			.unique(), // Each payment can only be in one settlement
		businessAmount: doublePrecision('business_amount').notNull(),
		currency: text('currency').notNull(),
		paymentMethod: text('payment_method', {
			enum: ['iban', 'tether', 'telegram_stars']
		}).notNull(),
		addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow()
	},
	(table) => ({
		settlement: index('settlement_payments_settlement_idx').on(table.settlementId)
	})
);

// Full log of every payment option a user attempted for an offer, including
// switches (e.g. Tether → IBAN fallback), failures and cancellations. Unlike the
// `payments` table — which stores the surviving intent — this records every step.
export const paymentAttempts = pgTable('payment_attempts', {
	id: text('id').primaryKey(),
	// The payment record this attempt is associated with, when one was created.
	paymentId: text('payment_id').references(() => payments.id, { onDelete: 'set null' }),
	offerId: text('offer_id').references(() => businessOffers.id, { onDelete: 'set null' }),
	userAccountId: text('user_account_id').references(() => accounts.id, { onDelete: 'set null' }),
	businessAccountId: text('business_account_id').references(() => accounts.id, {
		onDelete: 'set null'
	}),
	paymentMethod: text('payment_method', {
		enum: ['iban', 'tether', 'telegram_stars']
	}).notNull(),
	amount: doublePrecision('amount'),
	currency: text('currency'),
	// Lifecycle outcome of this individual attempt.
	outcome: text('outcome', {
		enum: ['initiated', 'redirected', 'switched', 'failed', 'cancelled', 'completed']
	}).notNull(),
	// Human-readable context: error message, fallback reason, etc.
	reason: text('reason'),
	isMock: boolean('is_mock').notNull().default(false),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Export types
export type MonthlySettlement = typeof monthlySettlements.$inferSelect;
export type SettlementPayment = typeof settlementPayments.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type BusinessWallet = typeof businessWallets.$inferSelect;
export type PushSubscription = typeof pushSubscriptions.$inferSelect;
export type NotificationLog = typeof notificationLog.$inferSelect;
export type Complaint = typeof complaints.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type File = typeof files.$inferSelect;
export type UserProfile = typeof userProfiles.$inferSelect;
export type BusinessProfile = typeof businessProfiles.$inferSelect;
export type BusinessLocation = typeof businessLocations.$inferSelect;
export type FavoriteLocation = typeof favoriteLocations.$inferSelect;
export type BusinessOffer = typeof businessOffers.$inferSelect;
export type Reservation = typeof reservations.$inferSelect;
export type ReservationInvite = typeof reservationInvites.$inferSelect;
export type ReservationClaim = typeof reservationClaims.$inferSelect;
export type CharityProfile = typeof charityProfiles.$inferSelect;
export type CharityFoodPreference = typeof charityFoodPreferences.$inferSelect;
export type PickupRequest = typeof pickupRequests.$inferSelect;
export type RecurringGift = typeof recurringGifts.$inferSelect;
export type Employee = typeof employees.$inferSelect;
export type SsoConnection = typeof ssoConnections.$inferSelect;
export type AdminProfile = typeof adminProfiles.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type PaymentAttempt = typeof paymentAttempts.$inferSelect;

export * from './telemetrySchema';
