import sys
from os import path

sys.path.insert(0, path.join(path.dirname(__file__), "..", "bot"))

import bot_profile  # noqa: E402
import stars  # noqa: E402
import texts  # noqa: E402


def test_payload_roundtrip():
    payload = stars.make_payload("pay-1", 42)
    assert payload == "gobento:pay-1:42"
    checkout = stars.parse_payload(payload)
    assert checkout is not None
    assert checkout.payment_id == "pay-1"
    assert checkout.user_id == 42


def test_payload_rejects_garbage():
    for payload in (
        None,
        "",
        "gobento",
        "gobento::1",
        "gobento:p:x",
        "other:p:1",
        "gobento:p:1:2",
    ):
        assert stars.parse_payload(payload) is None


def test_check_checkout_accepts_our_invoice():
    payload = stars.make_payload("p", 7)
    assert stars.check_checkout(payload, "XTR", 50, 7) is None


def test_check_checkout_rejects_wrong_invoice():
    payload = stars.make_payload("p", 7)
    assert stars.check_checkout(payload, "EUR", 50, 7) == "This invoice is not paid in Telegram Stars."
    assert stars.check_checkout(payload, "XTR", 0, 7) == "The invoice has no amount."
    assert (
        stars.check_checkout(payload, "XTR", 50, 8) == "This invoice belongs to another account."
    )
    assert stars.check_checkout("nope", "XTR", 50, 7) == "Unknown payment."


def test_payment_texts_mention_the_amount():
    assert "50" in texts.stars_received("en", 50)
    assert "50" in texts.stars_received("de", 50)
    assert "support" in texts.stars_failed("en").lower()


def test_profile_texts_exist_for_every_language():
    assert bot_profile.BOT_DISPLAY_NAME
    for language in ("en", "de"):
        assert bot_profile.DESCRIPTION[language]
        assert bot_profile.SHORT_DESCRIPTION[language]
