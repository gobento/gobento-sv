"""Telegram Stars checkouts: invoice payload, validation and the bridge to GoBento.

The web app creates the invoice link (Bot API `createInvoiceLink`, currency
XTR) with the payload `gobento:<paymentId>:<userAccountId>`. Telegram then asks
this bot to confirm the checkout, and after the payment it tells the bot the
charge id, which the bot forwards to the app so the reservation can be created.

The payload format is shared with `src/lib/server/telegram/stars.ts`; keep the
two in sync.
"""
import logging
from dataclasses import dataclass
from typing import Final

import httpx

from settings.config import APP_URL, PAYMENT_WEBHOOK_SECRET

logger = logging.getLogger(__name__)

CURRENCY: Final = "XTR"
_PREFIX: Final = "gobento"
CONFIRM_PATH: Final = "/api/payments/telegram"


@dataclass(frozen=True)
class Checkout:
    payment_id: str
    user_id: int


def make_payload(payment_id: str, user_id: int) -> str:
    """The invoice payload for one payment (must stay below 128 bytes)."""
    return f"{_PREFIX}:{payment_id}:{user_id}"


def parse_payload(payload: str | None) -> Checkout | None:
    parts = (payload or "").split(":")
    if len(parts) != 3 or parts[0] != _PREFIX or not parts[1]:
        return None
    try:
        return Checkout(parts[1], int(parts[2]))
    except ValueError:
        return None


def check_checkout(
    payload: str | None, currency: str | None, total_amount: int | None, from_id: int | None
) -> str | None:
    """Why a checkout must be refused, or None when it is fine."""
    checkout = parse_payload(payload)
    if checkout is None:
        return "Unknown payment."
    if currency != CURRENCY:
        return "This invoice is not paid in Telegram Stars."
    if not total_amount or total_amount <= 0:
        return "The invoice has no amount."
    if from_id is not None and checkout.user_id != from_id:
        return "This invoice belongs to another account."
    return None


async def confirm_payment(checkout: Checkout, charge_id: str, amount: int) -> bool:
    """Tell the web app that Telegram charged the Stars; retries once on 5xx."""
    if not PAYMENT_WEBHOOK_SECRET:
        logger.error("PAYMENT_WEBHOOK_SECRET is not set; cannot confirm %s", checkout.payment_id)
        return False

    body = {
        "paymentId": checkout.payment_id,
        "userAccountId": checkout.user_id,
        "chargeId": charge_id,
        "amount": amount,
        "currency": CURRENCY,
    }
    headers = {"x-telegram-payment-secret": PAYMENT_WEBHOOK_SECRET}

    for attempt in (1, 2):
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                response = await client.post(APP_URL + CONFIRM_PATH, json=body, headers=headers)
        except httpx.HTTPError as e:
            logger.warning("Confirming %s failed (attempt %s): %s", checkout.payment_id, attempt, e)
            continue
        if response.status_code < 500:
            if response.status_code >= 300:
                logger.error(
                    "Confirming %s was refused: %s %s",
                    checkout.payment_id,
                    response.status_code,
                    response.text[:300],
                )
            return response.status_code < 300
        logger.warning(
            "Confirming %s failed (attempt %s): %s", checkout.payment_id, attempt, response.status_code
        )
    return False
