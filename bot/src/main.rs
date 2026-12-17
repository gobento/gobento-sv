//! GoBento support bot: customers write here, the team answers by replying.
//!
//! The website's "Contact support" opens this bot with /start err_<reference>, so the error
//! reference arrives with the customer's first hello.

mod bot_profile;
mod config;
mod handlers;
mod stars;
mod store;
mod texts;
mod tg;

use std::time::Duration;

use serde_json::{Value, json};
use tracing_subscriber::EnvFilter;

use crate::config::{Config, Role};
use crate::handlers::AppState;
use crate::tg::BotApi;

fn init_logging(_container: bool) {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(false)
        .init();
}

fn commands(role: Role) -> (Vec<Value>, Vec<Value>) {
    let mut en = vec![json!({"command": "start", "description": "Open GoBento"})];
    let mut de = vec![json!({"command": "start", "description": "GoBento öffnen"})];
    if role == Role::Payments {
        en.extend([
            json!({"command": "paysupport", "description": "Payment support"}),
            json!({"command": "terms", "description": "Terms of use"}),
            json!({"command": "privacy", "description": "Privacy policy"}),
        ]);
        de.extend([
            json!({"command": "paysupport", "description": "Hilfe zu Zahlungen"}),
            json!({"command": "terms", "description": "Nutzungsbedingungen"}),
            json!({"command": "privacy", "description": "Datenschutz"}),
        ]);
    } else {
        en[0] = json!({"command": "start", "description": "Contact GoBento support"});
        de[0] = json!({"command": "start", "description": "GoBento-Support kontaktieren"});
    }
    (en, de)
}

fn support_description(lang: &str) -> &'static str {
    match lang {
        "de" => {
            "Fragen zu einer Bestellung, deinem Konto oder einem Fehler in GoBento? Schreib uns hier; das Team antwortet in diesem Chat."
        }
        _ => {
            "Questions about an order, your account or an error in GoBento? Write to us here; the team answers in this chat."
        }
    }
}

fn support_short_description(lang: &str) -> &'static str {
    match lang {
        "de" => "GoBento-Support: Wir antworten direkt hier.",
        _ => "GoBento support: we answer right here.",
    }
}

async fn get_text(bot: &BotApi, method: &str, field: &str, code: Option<&str>) -> Option<String> {
    let mut body = json!({});
    if let Some(code) = code {
        body["language_code"] = json!(code);
    }
    let value = bot.call(method, &body).await.ok()?;
    value
        .pointer(&format!("/result/{field}"))
        .and_then(Value::as_str)
        .map(str::to_string)
}

async fn set_text(
    bot: &BotApi,
    method: &str,
    field: &str,
    text: &str,
    code: Option<&str>,
    language: &str,
) {
    let mut body = json!({ field: text });
    if let Some(code) = code {
        body["language_code"] = json!(code);
    }
    if let Err(e) = bot.call(method, &body).await {
        tracing::warn!("Could not update the bot profile ({language}): {e}");
    }
}

async fn post_init(bot: &BotApi, cfg: &Config) {
    let _ = bot
        .call("deleteWebhook", &json!({"drop_pending_updates": false}))
        .await;

    let (en, de) = commands(cfg.role);
    let _ = bot.call("setMyCommands", &json!({"commands": en})).await;
    let _ = bot
        .call(
            "setMyCommands",
            &json!({"commands": de, "language_code": "de"}),
        )
        .await;

    // The branding command is only listed for the team.
    let mut admin_commands = en.clone();
    admin_commands
        .push(json!({"command": "set_cmd", "description": "Set photo, name and description"}));
    for admin_id in &cfg.admins {
        let result = bot
            .call(
                "setMyCommands",
                &json!({"commands": admin_commands, "scope": {"type": "chat", "chat_id": admin_id}}),
            )
            .await;
        if let Err(e) = result {
            tracing::warn!("Could not set the command menu for admin {admin_id}: {e}");
        }
    }

    let menu = json!({
        "menu_button": {"type": "web_app", "text": "GoBento", "web_app": {"url": cfg.app_url}}
    });
    if let Err(e) = bot.call("setChatMenuButton", &menu).await {
        tracing::warn!("Could not set the menu button: {e}");
    }

    // Name and descriptions are rate-limited by Telegram, so only touch them when they differ.
    let display_name = if cfg.role == Role::Payments {
        bot_profile::BOT_DISPLAY_NAME
    } else {
        "GoBento Support"
    };
    for (language, code) in [("en", None::<&str>), ("de", Some("de"))] {
        let description = if cfg.role == Role::Payments {
            bot_profile::description(language)
        } else {
            support_description(language)
        };
        let short_description = if cfg.role == Role::Payments {
            bot_profile::short_description(language)
        } else {
            support_short_description(language)
        };
        if get_text(bot, "getMyName", "name", code).await.as_deref() != Some(display_name) {
            set_text(bot, "setMyName", "name", display_name, code, language).await;
        }
        if get_text(bot, "getMyDescription", "description", code)
            .await
            .as_deref()
            != Some(description)
        {
            set_text(
                bot,
                "setMyDescription",
                "description",
                description,
                code,
                language,
            )
            .await;
        }
        if get_text(bot, "getMyShortDescription", "short_description", code)
            .await
            .as_deref()
            != Some(short_description)
        {
            set_text(
                bot,
                "setMyShortDescription",
                "short_description",
                short_description,
                code,
                language,
            )
            .await;
        }
    }
}

async fn poll(state: &AppState) {
    let mut offset: i64 = 0;
    let mut backoff: u64 = 1;
    tracing::info!("polling");
    loop {
        let resp = state
            .bot
            .client
            .get(format!("{}/getUpdates", state.bot.api))
            .query(&[
                ("offset", offset.to_string()),
                ("timeout", "25".to_string()),
                (
                    "allowed_updates",
                    r#"["message","pre_checkout_query"]"#.to_string(),
                ),
            ])
            .send()
            .await;
        match resp {
            Ok(response) => match response.json::<Value>().await {
                Ok(value) if tg::is_ok(&value) => {
                    backoff = 1;
                    let updates = value
                        .get("result")
                        .and_then(Value::as_array)
                        .cloned()
                        .unwrap_or_default();
                    for update in updates {
                        if let Some(id) = update.get("update_id").and_then(Value::as_i64) {
                            offset = offset.max(id + 1);
                        }
                        state.handle_update(&update).await;
                    }
                }
                Ok(value) => {
                    tracing::warn!(response = %value, retry_in_s = backoff, "getUpdates returned error");
                    tokio::time::sleep(Duration::from_secs(backoff)).await;
                    backoff = (backoff * 2).min(60);
                }
                Err(e) => {
                    tracing::warn!(error = %e, retry_in_s = backoff, "getUpdates JSON parse failed");
                    tokio::time::sleep(Duration::from_secs(backoff)).await;
                    backoff = (backoff * 2).min(60);
                }
            },
            Err(e) => {
                tracing::warn!(error = %e, retry_in_s = backoff, "getUpdates failed");
                tokio::time::sleep(Duration::from_secs(backoff)).await;
                backoff = (backoff * 2).min(60);
            }
        }
    }
}

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();
    let cfg = Config::from_env();
    init_logging(cfg.container);

    if cfg.token.is_empty() {
        eprintln!("TELEGRAM is not set");
        std::process::exit(1);
    }

    let bot = BotApi::new(&cfg.token).expect("failed to create bot client");
    let store = store::Store::open(&cfg.data_path).expect("failed to open the reply store");

    post_init(&bot, &cfg).await;

    let state = AppState::new(cfg, bot, store);

    tokio::select! {
        _ = poll(&state) => {}
        _ = tokio::signal::ctrl_c() => {
            tracing::info!("shutdown");
        }
    }
}
