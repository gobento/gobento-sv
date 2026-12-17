//! The bot profile Telegram shows: name, descriptions and the GoBento logo.
//!
//! `/set_cmd` (admins only) applies it, so a freshly created bot can be branded
//! without leaving the chat.

use serde_json::json;

use crate::config::Config;
use crate::tg::{self, BotApi};

pub const BOT_DISPLAY_NAME: &str = "GoBento";

pub fn description(lang: &str) -> &'static str {
    match lang {
        "de" => {
            "GoBento rettet überschüssiges Essen aus Läden und Restaurants. Öffne die App und finde eine Überraschungstüte in deiner Nähe – oder unterstütze das Projekt mit Telegram Stars."
        }
        _ => {
            "GoBento rescues surplus food from local shops and restaurants. Open the app to find a surprise bag near you, or support the project with Telegram Stars."
        }
    }
}

pub fn short_description(lang: &str) -> &'static str {
    match lang {
        "de" => "Rette Essen in deiner Nähe – eine Bento-Box nach der anderen.",
        _ => "Rescue surplus food near you, one bento at a time.",
    }
}

/// Set photo, name and descriptions; returns the errors that occurred.
pub async fn apply_profile(bot: &BotApi, cfg: &Config) -> Vec<String> {
    let mut errors: Vec<String> = Vec::new();

    let photo_path = format!("{}/profile.png", cfg.assets_path);
    match tokio::fs::read(&photo_path).await {
        Ok(bytes) => {
            let part = reqwest::multipart::Part::bytes(bytes)
                .file_name("profile.png")
                .mime_str("image/png")
                .unwrap_or_else(|_| reqwest::multipart::Part::bytes(vec![]));
            let photo_json =
                serde_json::to_string(&json!({"type": "static", "photo": "attach://photo"}))
                    .unwrap();
            let form = reqwest::multipart::Form::new()
                .text("photo", photo_json)
                .part("photo", part);
            match bot.call_multipart("setMyProfilePhoto", form).await {
                Ok(value) if tg::is_ok(&value) => {}
                Ok(value) => errors.push(format!("Profile photo: {value}")),
                Err(e) => errors.push(format!("Profile photo: {e}")),
            }
        }
        Err(e) => {
            tracing::info!("No profile photo at {photo_path}, skipping it ({e})");
        }
    }

    for (lang, code) in [("en", None::<&str>), ("de", Some("de"))] {
        let mut name_body = json!({"name": BOT_DISPLAY_NAME});
        let mut desc_body = json!({"description": description(lang)});
        let mut short_body = json!({"short_description": short_description(lang)});
        if let Some(code) = code {
            name_body["language_code"] = json!(code);
            desc_body["language_code"] = json!(code);
            short_body["language_code"] = json!(code);
        }
        for (label, method, body) in [
            (format!("Name ({lang})"), "setMyName", name_body),
            (
                format!("Description ({lang})"),
                "setMyDescription",
                desc_body,
            ),
            (
                format!("Short description ({lang})"),
                "setMyShortDescription",
                short_body,
            ),
        ] {
            match bot.call(method, &body).await {
                Ok(value) if tg::is_ok(&value) => {}
                Ok(value) => errors.push(format!("{label}: {value}")),
                Err(e) => errors.push(format!("{label}: {e}")),
            }
        }
    }

    for error in &errors {
        tracing::warn!("[set_cmd] {error}");
    }
    errors
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profile_texts_exist_for_every_language() {
        assert!(!BOT_DISPLAY_NAME.is_empty());
        for language in ["en", "de"] {
            assert!(!description(language).is_empty());
            assert!(!short_description(language).is_empty());
        }
    }
}
