"""
Support relay and Stars payments.

Support role: customers write to the bot, the team answers by replying.

- /start (optionally with err_<reference> from the website) greets the customer and tells the team.
- Every other message from a customer is copied to each admin, under a line saying who sent it.
- An admin's reply to such a copy (or to that line) goes back to the customer.

Payments role: /start opens the app, Stars checkouts are confirmed and the
successful charge is forwarded to GoBento. In both roles admins can use
/set_cmd to brand the bot.
"""
import logging

from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Message, Update
from telegram.constants import ParseMode
from telegram.error import TelegramError
from telegram.ext import (
    Application,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    PreCheckoutQueryHandler,
    filters,
)

import bot_profile
import stars
import texts
from settings.config import ADMINS, APP_URL, ASSETS_PATH, ROLE
from store import Store

logger = logging.getLogger(__name__)

PRIVATE = filters.ChatType.PRIVATE
# An empty list matches nobody, so without ADMINS every sender counts as a customer.
FROM_ADMIN = filters.User(user_id=ADMINS)


def _store(context: ContextTypes.DEFAULT_TYPE) -> Store:
    return context.application.bot_data["store"]


def _app_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([[InlineKeyboardButton("Open GoBento", url=APP_URL)]])


async def _to_admins(context: ContextTypes.DEFAULT_TYPE, message: Message, header: str, copy: bool) -> None:
    """Sends the header line (and a copy of the message) to every admin, remembering the customer."""
    store = _store(context)
    for admin in ADMINS:
        try:
            note = await context.bot.send_message(admin, header, parse_mode=ParseMode.HTML)
            store.remember(admin, note.message_id, message.chat_id)
            if copy:
                copied = await message.copy(admin)
                store.remember(admin, copied.message_id, message.chat_id)
        except TelegramError as e:
            # An admin who never pressed Start cannot be messaged; the others still are.
            logger.warning("Could not relay to admin %s: %s", admin, e)


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    language = texts.lang(user.language_code)

    if ROLE == "payments":
        await update.message.reply_text(
            texts.payment_hello(language),
            reply_markup=_app_keyboard(),
            disable_web_page_preview=True,
        )
        return

    if user.id in ADMINS:
        await update.message.reply_text(texts.ADMIN_HINT)
        return

    reference = texts.error_reference(context.args[0] if context.args else None)
    if reference:
        context.user_data["reference"] = reference
    await update.message.reply_text(texts.hello(language, reference), parse_mode=ParseMode.HTML)

    header = texts.admin_header(user.full_name, user.username, user.id, reference) + "\nopened the support chat"
    await _to_admins(context, update.message, header, copy=False)


async def set_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Brand the bot (photo, name, descriptions). Admins only."""
    if update.effective_user.id not in ADMINS:
        return
    errors = await bot_profile.apply_profile(context.bot, ASSETS_PATH)
    text = (
        texts.set_cmd_done(bot_profile.BOT_DISPLAY_NAME)
        if not errors
        else texts.set_cmd_failed(errors)
    )
    await update.message.reply_text(text)


async def paysupport(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(texts.paysupport(texts.lang(update.effective_user.language_code)))


async def terms(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(texts.terms(texts.lang(update.effective_user.language_code)))


async def privacy(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(texts.privacy(texts.lang(update.effective_user.language_code)))


async def pre_checkout(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Telegram asks before charging: approve only our own XTR invoices."""
    query = update.pre_checkout_query
    reason = stars.check_checkout(
        query.invoice_payload, query.currency, query.total_amount, query.from_user.id
    )
    if reason:
        logger.warning("Rejected checkout %s: %s", query.invoice_payload, reason)
        await query.answer(ok=False, error_message=reason)
        return
    await query.answer(ok=True)


async def successful_payment(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Telegram charged the Stars: activate the order in GoBento."""
    payment = update.message.successful_payment
    language = texts.lang(update.effective_user.language_code)
    checkout = stars.parse_payload(payment.invoice_payload)
    if checkout is None:
        logger.error("Paid invoice with unknown payload: %s", payment.invoice_payload)
        await update.message.reply_text(texts.stars_failed(language))
        return

    confirmed = await stars.confirm_payment(
        checkout, payment.telegram_payment_charge_id, payment.total_amount
    )
    if confirmed:
        await update.message.reply_text(texts.stars_received(language, payment.total_amount))
    else:
        await update.message.reply_text(texts.stars_failed(language))


async def from_customer(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    header = texts.admin_header(user.full_name, user.username, user.id, context.user_data.get("reference"))
    await _to_admins(context, update.message, header, copy=True)

    # Confirm once per conversation, not after every message.
    if not context.user_data.get("acknowledged"):
        context.user_data["acknowledged"] = True
        await update.message.reply_text(texts.received(texts.lang(user.language_code)))


async def from_admin(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    message = update.message
    replied = message.reply_to_message
    customer = _store(context).customer_for(message.chat_id, replied.message_id) if replied else None
    if customer is None:
        await message.reply_text(texts.REPLY_UNKNOWN)
        return
    try:
        await message.copy(customer)
        await message.reply_text(texts.REPLY_SENT)
    except TelegramError as e:
        await message.reply_text(f"Could not deliver: {e}")


def register_handlers(app: Application) -> None:
    app.add_handler(CommandHandler("start", start, filters=PRIVATE))
    app.add_handler(CommandHandler("set_cmd", set_cmd))
    app.add_handler(CommandHandler(["paysupport"], paysupport))
    app.add_handler(CommandHandler(["terms", "bedingungen"], terms))
    app.add_handler(CommandHandler(["privacy", "datenschutz"], privacy))
    app.add_handler(PreCheckoutQueryHandler(pre_checkout))
    app.add_handler(MessageHandler(filters.SUCCESSFUL_PAYMENT, successful_payment))
    if ROLE == "support":
        app.add_handler(MessageHandler(PRIVATE & FROM_ADMIN & ~filters.COMMAND, from_admin))
        app.add_handler(MessageHandler(PRIVATE & ~FROM_ADMIN & ~filters.COMMAND, from_customer))
