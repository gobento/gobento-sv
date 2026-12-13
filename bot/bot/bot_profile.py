"""The bot profile Telegram shows: name, descriptions and the GoBento logo.

`/set_cmd` (admins only) applies it, so a freshly created bot can be branded
without leaving the chat.
"""
import logging
from pathlib import Path

from telegram import Bot, InputProfilePhotoStatic
from telegram.error import TelegramError

logger = logging.getLogger(__name__)

BOT_DISPLAY_NAME = "GoBento"

DESCRIPTION = {
    "en": "GoBento rescues surplus food from local shops and restaurants. Open the app to find a surprise bag near you, or support the project with Telegram Stars.",
    "de": "GoBento rettet überschüssiges Essen aus Läden und Restaurants. Öffne die App und finde eine Überraschungstüte in deiner Nähe – oder unterstütze das Projekt mit Telegram Stars.",
}

SHORT_DESCRIPTION = {
    "en": "Rescue surplus food near you, one bento at a time.",
    "de": "Rette Essen in deiner Nähe – eine Bento-Box nach der anderen.",
}


async def apply_profile(bot: Bot, assets_path: str) -> list[str]:
    """Set photo, name and descriptions; returns the errors that occurred."""
    errors: list[str] = []

    photo = Path(assets_path) / "profile.png"
    if photo.is_file():
        try:
            await bot.set_my_profile_photo(InputProfilePhotoStatic(photo=photo))
        except TelegramError as e:
            errors.append(f"Profile photo: {e}")
    else:
        logger.info("No profile photo at %s, skipping it", photo)

    for language, code in (("en", None), ("de", "de")):
        calls = (
            ("Name", bot.set_my_name, BOT_DISPLAY_NAME),
            ("Description", bot.set_my_description, DESCRIPTION[language]),
            ("Short description", bot.set_my_short_description, SHORT_DESCRIPTION[language]),
        )
        for label, method, text in calls:
            try:
                await method(text, language_code=code)
            except TelegramError as e:
                errors.append(f"{label} ({language}): {e}")

    for error in errors:
        logger.warning("[set_cmd] %s", error)
    return errors
