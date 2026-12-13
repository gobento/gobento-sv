"""Everything the bot says, in English and German (Telegram tells us the user's language)."""
import html
import re
from typing import Final

from settings.config import APP_URL

# The website links here with ?start=err_<reference>; Telegram allows [A-Za-z0-9_-]{1,64}.
_ERROR_PAYLOAD: Final = re.compile(r"^err_([A-Za-z0-9-]{1,60})$")


def error_reference(payload: str | None) -> str | None:
    """The error reference from a /start payload, or None when there is none."""
    match = _ERROR_PAYLOAD.match(payload or "")
    return match.group(1) if match else None


def lang(language_code: str | None) -> str:
    return "de" if (language_code or "").lower().startswith("de") else "en"


def hello(language: str, reference: str | None) -> str:
    ref = html.escape(reference) if reference else None
    if language == "de":
        if ref:
            return (
                "Hallo! 👋 Danke, dass du dich meldest.\n\n"
                f"Wir haben deine Fehlerreferenz: <code>{ref}</code>\n"
                "Schreib uns kurz, was du gerade gemacht hast. Wir antworten dir hier."
            )
        return "Hallo! 👋 Wie können wir helfen? Schreib uns einfach hier, wir antworten dir in diesem Chat."
    if ref:
        return (
            "Hi! 👋 Thanks for reaching out.\n\n"
            f"We've got your error reference: <code>{ref}</code>\n"
            "Tell us briefly what you were doing. We'll answer right here."
        )
    return "Hi! 👋 How can we help? Just write your message here and we'll answer in this chat."


def received(language: str) -> str:
    return "Danke! Wir melden uns hier. 🍱" if language == "de" else "Thanks! We'll get back to you here. 🍱"


def admin_header(name: str, username: str | None, user_id: int, reference: str | None = None) -> str:
    who = html.escape(name) + (f" (@{html.escape(username)})" if username else "")
    lines = [f"💬 <b>{who}</b> · <code>{user_id}</code>"]
    if reference:
        lines.append(f"Error reference: <code>{html.escape(reference)}</code>")
    return "\n".join(lines)


ADMIN_HINT: Final = "Reply to a customer's message to answer them."
REPLY_SENT: Final = "✓ Sent"
REPLY_UNKNOWN: Final = "Reply to one of the forwarded customer messages to answer."


def payment_hello(language: str) -> str:
    """Greeting of the payments bot: open the app or support it with Stars."""
    if language == "de":
        return (
            "Willkommen bei GoBento! 🍱\n\n"
            "Hier kannst du Zahlungen mit Telegram Stars abschließen und das Projekt unterstützen.\n\n"
            "Öffne die App, um Essen in deiner Nähe zu retten."
        )
    return (
        "Welcome to GoBento! 🍱\n\n"
        "Complete Telegram Stars payments here and support the project.\n\n"
        "Open the app to rescue food near you."
    )


def paysupport(language: str) -> str:
    if language == "de":
        return (
            "Bei Problemen mit einer Zahlung wende dich bitte über /start an unser Team. "
            "Wir helfen dir und erstatten Stars-Fehler, wenn etwas doppelt abgebucht wurde."
        )
    return (
        "For payment problems, reach the team via /start. "
        "We will help and refund Stars if something was charged twice."
    )


def terms(language: str) -> str:
    label = "Nutzungsbedingungen" if language == "de" else "Terms of service"
    return f"{label}: {APP_URL}/terms-of-service"


def privacy(language: str) -> str:
    label = "Datenschutzerklärung" if language == "de" else "Privacy policy"
    return f"{label}: {APP_URL}/privacy-policy"


def stars_received(language: str, amount: int) -> str:
    if language == "de":
        return f"⭐ Danke! {amount} Stars erhalten. Deine Bestellung ist jetzt aktiv."
    return f"⭐ Thank you! {amount} Stars received. Your order is active now."


def stars_failed(language: str) -> str:
    if language == "de":
        return (
            "Deine Zahlung kam an, aber wir konnten die Bestellung noch nicht bestätigen. "
            "Bitte wende dich mit dieser Nachricht an den Support."
        )
    return (
        "Your payment arrived, but we could not confirm the order yet. "
        "Please contact support with this message."
    )


def set_cmd_done(display_name: str) -> str:
    return f"✅ Profile photo, name („{display_name}“) and descriptions updated!"


def set_cmd_failed(errors: list[str]) -> str:
    return "⚠️ Not everything could be set:\n" + "\n".join(errors)
