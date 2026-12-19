//! Support relay and Stars payments.
//!
//! Support role: customers write to the bot, the team answers by replying.
//!
//! - /start (optionally with err_<reference> from the website) greets the customer and tells the team.
//! - Every other message from a customer is copied to each admin, under a line saying who sent it.
//! - An admin's reply to such a copy (or to that line) goes back to the customer.
//!
//! Payments role: /start opens the app, Stars checkouts are confirmed and the
//! successful charge is forwarded to GoBento. In both roles admins can use
//! /set_cmd to brand the bot.

use std::collections::HashMap;
use std::sync::Mutex;

use serde_json::{Value, json};
use tokio::task::JoinSet;

use crate::bot_profile;
use crate::config::{Config, Role};
use crate::stars;
use crate::store::Store;
use crate::texts;
use crate::tg::{self, BotApi};

#[derive(Default)]
struct UserData {
    reference: Option<String>,
    acknowledged: bool,
}

pub struct AppState {
    pub cfg: Config,
    pub bot: BotApi,
    pub store: Store,
    pub http: reqwest::Client,
    user_data: Mutex<HashMap<i64, UserData>>,
}

fn get_i64(value: &Value, pointer: &str) -> Option<i64> {
    value.pointer(pointer).and_then(Value::as_i64)
}

fn get_str<'a>(value: &'a Value, pointer: &str) -> Option<&'a str> {
    value.pointer(pointer).and_then(Value::as_str)
}

fn user_id(user: &Value) -> i64 {
    user.get("id").and_then(Value::as_i64).unwrap_or(0)
}

fn user_lang(user: &Value) -> &'static str {
    texts::lang(user.get("language_code").and_then(Value::as_str))
}

fn full_name(user: &Value) -> String {
    let first = user.get("first_name").and_then(Value::as_str).unwrap_or("");
    match user.get("last_name").and_then(Value::as_str) {
        Some(last) if !last.is_empty() => format!("{first} {last}"),
        _ => first.to_string(),
    }
}

/// Splits "/command@bot args" into the command and the rest.
fn parse_command(text: &str) -> Option<(String, String)> {
    let mut parts = text.trim().splitn(2, char::is_whitespace);
    let token = parts.next()?;
    if !token.starts_with('/') {
        return None;
    }
    let command = token.split('@').next().unwrap_or(token).to_string();
    let args = parts.next().unwrap_or("").trim().to_string();
    Some((command, args))
}

impl AppState {
    pub fn new(cfg: Config, bot: BotApi, store: Store) -> Self {
        let http = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(20))
            .build()
            .expect("http client");
        Self {
            cfg,
            bot,
            store,
            http,
            user_data: Mutex::new(HashMap::new()),
        }
    }

    fn reference_of(&self, id: i64) -> Option<String> {
        self.user_data
            .lock()
            .expect("user data lock")
            .get(&id)
            .and_then(|data| data.reference.clone())
    }

    fn set_reference(&self, id: i64, reference: String) {
        self.user_data
            .lock()
            .expect("user data lock")
            .entry(id)
            .or_default()
            .reference = Some(reference);
    }

    /// True the first time per conversation, false afterwards.
    fn acknowledge(&self, id: i64) -> bool {
        let mut data = self.user_data.lock().expect("user data lock");
        let entry = data.entry(id).or_default();
        if entry.acknowledged {
            false
        } else {
            entry.acknowledged = true;
            true
        }
    }

    pub async fn handle_update(&self, update: &Value) {
        if let Some(query) = update.get("pre_checkout_query") {
            self.pre_checkout(query).await;
            return;
        }
        if let Some(message) = update.get("message") {
            self.handle_message(message).await;
        }
    }

    async fn handle_message(&self, message: &Value) {
        if let Some(payment) = message.get("successful_payment") {
            self.successful_payment(message, payment).await;
            return;
        }

        let user = message.get("from").cloned().unwrap_or(Value::Null);
        let id = user_id(&user);
        let is_private = get_str(message, "/chat/type") == Some("private");

        if let Some((command, args)) = message
            .get("text")
            .and_then(Value::as_str)
            .and_then(parse_command)
        {
            self.handle_command(message, &user, &command, &args).await;
            return;
        }

        if self.cfg.role != Role::Support || !is_private {
            return;
        }
        if self.cfg.admins.contains(&id) {
            self.on_admin_reply(message).await;
        } else {
            self.on_customer_message(message, &user).await;
        }
    }

    async fn handle_command(&self, message: &Value, user: &Value, command: &str, args: &str) {
        let id = user_id(user);
        let language = user_lang(user);
        let is_private = get_str(message, "/chat/type") == Some("private");
        match command {
            "/start" if is_private => self.start(message, user, language, args).await,
            "/set_cmd" => self.set_cmd(message, id).await,
            "/paysupport" => {
                let _ = self
                    .bot
                    .reply_text(message, texts::paysupport(language), None)
                    .await;
            }
            "/terms" | "/bedingungen" => {
                let text = texts::terms(language, &self.cfg.app_url);
                let _ = self.bot.reply_text(message, &text, None).await;
            }
            "/privacy" | "/datenschutz" => {
                let text = texts::privacy(language, &self.cfg.app_url);
                let _ = self.bot.reply_text(message, &text, None).await;
            }
            _ => {}
        }
    }

    async fn start(&self, message: &Value, user: &Value, language: &str, args: &str) {
        let id = user_id(user);

        if self.cfg.role == Role::Payments {
            let keyboard =
                json!({"inline_keyboard": [[{"text": "Open GoBento", "url": self.cfg.app_url}]]});
            let _ = self
                .bot
                .reply_text(message, texts::payment_hello(language), Some(keyboard))
                .await;
            return;
        }

        if self.cfg.admins.contains(&id) {
            let _ = self.bot.reply_text(message, texts::ADMIN_HINT, None).await;
            return;
        }

        let reference = texts::error_reference(if args.is_empty() { None } else { Some(args) });
        if let Some(reference) = &reference {
            self.set_reference(id, reference.clone());
        }
        let hello = texts::hello(language, reference.as_deref());

        let header = format!(
            "{}\nopened the support chat",
            texts::admin_header(
                &full_name(user),
                user.get("username").and_then(Value::as_str),
                id,
                reference.as_deref(),
            )
        );
        // Greet the customer while the team is told.
        let (_, _) = tokio::join!(
            self.bot.reply_text(message, &hello, None),
            self.to_admins(message, &header, false),
        );
    }

    /// Sends the header line (and a copy of the message) to every admin, remembering the customer.
    async fn to_admins(&self, message: &Value, header: &str, copy: bool) {
        let customer_chat_id = get_i64(message, "/chat/id").unwrap_or(0);
        let message_id = get_i64(message, "/message_id").unwrap_or(0);
        // Every admin is served concurrently; one slow chat does not delay the others.
        let mut tasks = JoinSet::new();
        for admin in self.cfg.admins.iter().copied() {
            let bot = self.bot.clone();
            let header = header.to_string();
            tasks.spawn(async move {
                let mut relayed = Vec::new();
                let note = match bot.send_message(admin, &header, None).await {
                    Ok(note) => note,
                    Err(e) => {
                        // An admin who never pressed Start cannot be messaged; the others still are.
                        tracing::warn!("Could not relay to admin {admin}: {e}");
                        return (admin, relayed);
                    }
                };
                if let Some(note_id) = tg::result_message_id(&note) {
                    relayed.push(note_id);
                }
                if copy {
                    match bot.copy_message(admin, customer_chat_id, message_id).await {
                        Ok(copied) => {
                            if let Some(copied_id) = tg::result_message_id(&copied) {
                                relayed.push(copied_id);
                            }
                        }
                        Err(e) => tracing::warn!("Could not copy to admin {admin}: {e}"),
                    }
                }
                (admin, relayed)
            });
        }
        let mut entries = Vec::new();
        while let Some(joined) = tasks.join_next().await {
            match joined {
                Ok((admin, relayed)) => {
                    entries.extend(relayed.into_iter().map(|id| (admin, id)));
                }
                Err(e) => tracing::warn!("Relay task failed: {e}"),
            }
        }
        if !entries.is_empty() {
            let _ = self.store.remember_all(&entries, customer_chat_id);
        }
    }

    async fn on_customer_message(&self, message: &Value, user: &Value) {
        let id = user_id(user);
        let header = texts::admin_header(
            &full_name(user),
            user.get("username").and_then(Value::as_str),
            id,
            self.reference_of(id).as_deref(),
        );

        // Confirm once per conversation, not after every message, while the team is told.
        let confirm = async {
            if self.acknowledge(id) {
                let _ = self
                    .bot
                    .reply_text(message, texts::received(user_lang(user)), None)
                    .await;
            }
        };
        let (_, ()) = tokio::join!(self.to_admins(message, &header, true), confirm);
    }

    async fn on_admin_reply(&self, message: &Value) {
        let admin_chat_id = get_i64(message, "/chat/id").unwrap_or(0);
        let customer = get_i64(message, "/reply_to_message/message_id")
            .and_then(|replied_id| self.store.customer_for(admin_chat_id, replied_id));
        let Some(customer) = customer else {
            let _ = self
                .bot
                .reply_text(message, texts::REPLY_UNKNOWN, None)
                .await;
            return;
        };
        let message_id = get_i64(message, "/message_id").unwrap_or(0);
        let copied = self
            .bot
            .copy_message(customer, admin_chat_id, message_id)
            .await;
        match copied {
            Ok(value) if tg::is_ok(&value) => {
                let _ = self.bot.reply_text(message, texts::REPLY_SENT, None).await;
            }
            Ok(value) => {
                let reason = value
                    .get("description")
                    .and_then(Value::as_str)
                    .unwrap_or("Telegram error");
                let text = format!("Could not deliver: {reason}");
                let _ = self.bot.reply_text(message, &text, None).await;
            }
            Err(e) => {
                let text = format!("Could not deliver: {e}");
                let _ = self.bot.reply_text(message, &text, None).await;
            }
        }
    }

    async fn set_cmd(&self, message: &Value, id: i64) {
        if !self.cfg.admins.contains(&id) {
            return;
        }
        let errors = bot_profile::apply_profile(&self.bot, &self.cfg).await;
        let text = if errors.is_empty() {
            texts::set_cmd_done(bot_profile::BOT_DISPLAY_NAME)
        } else {
            texts::set_cmd_failed(&errors)
        };
        let _ = self.bot.reply_text(message, &text, None).await;
    }

    /// Telegram asks before charging: approve only our own XTR invoices.
    async fn pre_checkout(&self, query: &Value) {
        let payload = query.get("invoice_payload").and_then(Value::as_str);
        let reason = stars::check_checkout(
            payload,
            query.get("currency").and_then(Value::as_str),
            query.get("total_amount").and_then(Value::as_i64),
            get_i64(query, "/from/id"),
        );
        let mut body =
            json!({"pre_checkout_query_id": query.get("id").and_then(Value::as_str).unwrap_or("")});
        match reason {
            Some(reason) => {
                tracing::warn!(payload = payload.unwrap_or(""), reason, "Rejected checkout");
                body["ok"] = json!(false);
                body["error_message"] = json!(reason);
            }
            None => body["ok"] = json!(true),
        }
        let _ = self.bot.call("answerPreCheckoutQuery", &body).await;
    }

    /// Telegram charged the Stars: activate the order in GoBento.
    async fn successful_payment(&self, message: &Value, payment: &Value) {
        let language = user_lang(message.get("from").unwrap_or(&Value::Null));
        let payload = payment.get("invoice_payload").and_then(Value::as_str);
        let Some(checkout) = stars::parse_payload(payload) else {
            tracing::error!(
                payload = payload.unwrap_or(""),
                "Paid invoice with unknown payload"
            );
            let _ = self
                .bot
                .reply_text(message, texts::stars_failed(language), None)
                .await;
            return;
        };
        let charge_id = payment
            .get("telegram_payment_charge_id")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let amount = payment
            .get("total_amount")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        // Confirming can take a while (the web app is retried): run it in the background so
        // other updates keep flowing. The customer still gets exactly one reply, as before.
        let bot = self.bot.clone();
        let http = self.http.clone();
        let cfg = self.cfg.clone();
        let message = message.clone();
        tokio::spawn(async move {
            if stars::confirm_payment(&http, &cfg, &checkout, &charge_id, amount).await {
                let text = texts::stars_received(language, amount);
                let _ = bot.reply_text(&message, &text, None).await;
            } else {
                let _ = bot
                    .reply_text(&message, texts::stars_failed(language), None)
                    .await;
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_command_splits_command_and_args() {
        assert_eq!(
            parse_command("/start err_abc-1"),
            Some(("/start".to_string(), "err_abc-1".to_string()))
        );
        // In groups Telegram appends the bot name to the command.
        assert_eq!(
            parse_command("/terms@GoBentoBot"),
            Some(("/terms".to_string(), String::new()))
        );
        assert_eq!(
            parse_command("  /privacy datenschutz  "),
            Some(("/privacy".to_string(), "datenschutz".to_string()))
        );
    }

    #[test]
    fn parse_command_ignores_plain_text() {
        assert_eq!(parse_command("hello"), None);
        assert_eq!(parse_command(""), None);
        assert_eq!(parse_command("/"), Some(("/".to_string(), String::new())));
    }

    #[test]
    fn full_name_joins_first_and_last_name() {
        assert_eq!(
            full_name(&json!({"first_name": "Ada", "last_name": "Lovelace"})),
            "Ada Lovelace"
        );
        assert_eq!(full_name(&json!({"first_name": "Ada"})), "Ada");
        assert_eq!(
            full_name(&json!({"first_name": "Ada", "last_name": ""})),
            "Ada"
        );
        assert_eq!(full_name(&json!({})), "");
    }
}
