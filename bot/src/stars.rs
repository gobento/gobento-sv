//! Telegram Stars checkouts: invoice payload, validation and the bridge to GoBento.
//!
//! The web app creates the invoice link (Bot API `createInvoiceLink`, currency
//! XTR) with the payload `gobento:<paymentId>:<userAccountId>`. Telegram then asks
//! this bot to confirm the checkout, and after the payment it tells the bot the
//! charge id, which the bot forwards to the app so the reservation can be created.
//!
//! The payload format is shared with the web app's Telegram module; keep the
//! two in sync.

use serde_json::json;

use crate::config::Config;

pub const CURRENCY: &str = "XTR";
const PREFIX: &str = "gobento";
pub const CONFIRM_PATH: &str = "/api/payments/telegram";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Checkout {
    pub payment_id: String,
    pub user_id: i64,
}

/// The invoice payload for one payment (must stay below 128 bytes).
/// The web app builds the same string when creating the invoice link.
#[allow(dead_code)]
pub fn make_payload(payment_id: &str, user_id: i64) -> String {
    format!("{PREFIX}:{payment_id}:{user_id}")
}

pub fn parse_payload(payload: Option<&str>) -> Option<Checkout> {
    let parts: Vec<&str> = payload.unwrap_or("").split(':').collect();
    if parts.len() != 3 || parts[0] != PREFIX || parts[1].is_empty() {
        return None;
    }
    let user_id = parts[2].parse().ok()?;
    Some(Checkout {
        payment_id: parts[1].to_string(),
        user_id,
    })
}

/// Why a checkout must be refused, or None when it is fine.
pub fn check_checkout(
    payload: Option<&str>,
    currency: Option<&str>,
    total_amount: Option<i64>,
    from_id: Option<i64>,
) -> Option<&'static str> {
    let Some(checkout) = parse_payload(payload) else {
        return Some("Unknown payment.");
    };
    if currency != Some(CURRENCY) {
        return Some("This invoice is not paid in Telegram Stars.");
    }
    if total_amount.unwrap_or(0) <= 0 {
        return Some("The invoice has no amount.");
    }
    if let Some(from_id) = from_id
        && checkout.user_id != from_id
    {
        return Some("This invoice belongs to another account.");
    }
    None
}

/// Tell the web app that Telegram charged the Stars; retries once on 5xx.
pub async fn confirm_payment(
    http: &reqwest::Client,
    cfg: &Config,
    checkout: &Checkout,
    charge_id: &str,
    amount: i64,
) -> bool {
    if cfg.payment_webhook_secret.is_empty() {
        tracing::error!(
            payment = %checkout.payment_id,
            "PAYMENT_WEBHOOK_SECRET is not set; cannot confirm"
        );
        return false;
    }

    let body = json!({
        "paymentId": checkout.payment_id,
        "userAccountId": checkout.user_id,
        "chargeId": charge_id,
        "amount": amount,
        "currency": CURRENCY,
    });
    let url = format!("{}{}", cfg.app_url, CONFIRM_PATH);

    for attempt in 1..=2 {
        let response = http
            .post(&url)
            .json(&body)
            .header("x-telegram-payment-secret", &cfg.payment_webhook_secret)
            .send()
            .await;
        let response = match response {
            Ok(response) => response,
            Err(e) => {
                tracing::warn!(payment = %checkout.payment_id, attempt, "Confirming failed: {e}");
                continue;
            }
        };
        let status = response.status();
        if status.as_u16() < 500 {
            if !status.is_success() {
                let text = response.text().await.unwrap_or_default();
                tracing::error!(
                    payment = %checkout.payment_id,
                    "Confirming was refused: {status} {}",
                    &text[..text.len().min(300)]
                );
            }
            return status.is_success();
        }
        tracing::warn!(payment = %checkout.payment_id, attempt, "Confirming failed: {status}");
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn payload_roundtrip() {
        let payload = make_payload("pay-1", 42);
        assert_eq!(payload, "gobento:pay-1:42");
        let checkout = parse_payload(Some(&payload)).expect("parsed");
        assert_eq!(checkout.payment_id, "pay-1");
        assert_eq!(checkout.user_id, 42);
    }

    #[test]
    fn payload_rejects_garbage() {
        for payload in [
            None,
            Some(""),
            Some("gobento"),
            Some("gobento::1"),
            Some("gobento:p:x"),
            Some("other:p:1"),
            Some("gobento:p:1:2"),
        ] {
            assert_eq!(parse_payload(payload), None, "payload {payload:?}");
        }
    }

    #[test]
    fn check_checkout_accepts_our_invoice() {
        let payload = make_payload("p", 7);
        assert_eq!(
            check_checkout(Some(&payload), Some("XTR"), Some(50), Some(7)),
            None
        );
    }

    #[test]
    fn check_checkout_rejects_wrong_invoice() {
        let payload = make_payload("p", 7);
        assert_eq!(
            check_checkout(Some(&payload), Some("EUR"), Some(50), Some(7)),
            Some("This invoice is not paid in Telegram Stars.")
        );
        assert_eq!(
            check_checkout(Some(&payload), Some("XTR"), Some(0), Some(7)),
            Some("The invoice has no amount.")
        );
        assert_eq!(
            check_checkout(Some(&payload), Some("XTR"), Some(50), Some(8)),
            Some("This invoice belongs to another account.")
        );
        assert_eq!(
            check_checkout(Some("nope"), Some("XTR"), Some(50), Some(7)),
            Some("Unknown payment.")
        );
    }
}
