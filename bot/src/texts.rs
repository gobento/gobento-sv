//! Everything the bot says, in English and German (Telegram tells us the user's language).

use std::sync::OnceLock;

use regex::Regex;

/// The website links here with ?start=err_<reference>; Telegram allows [A-Za-z0-9_-]{1,64}.
fn error_payload() -> &'static Regex {
    static ERROR_PAYLOAD: OnceLock<Regex> = OnceLock::new();
    ERROR_PAYLOAD.get_or_init(|| Regex::new(r"^err_([A-Za-z0-9-]{1,60})$").expect("valid regex"))
}

/// The error reference from a /start payload, or None when there is none.
pub fn error_reference(payload: Option<&str>) -> Option<String> {
    error_payload()
        .captures(payload?)
        .map(|capture| capture[1].to_string())
}

pub fn lang(language_code: Option<&str>) -> &'static str {
    if language_code.unwrap_or("").to_lowercase().starts_with("de") {
        "de"
    } else {
        "en"
    }
}

pub fn escape_html(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for c in raw.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#x27;"),
            _ => out.push(c),
        }
    }
    out
}

pub fn hello(language: &str, reference: Option<&str>) -> String {
    let reference = reference.map(escape_html);
    match (language, reference) {
        ("de", Some(reference)) => format!(
            "Hallo! 👋 Danke, dass du dich meldest.\n\n\
             Wir haben deine Fehlerreferenz: <code>{reference}</code>\n\
             Schreib uns kurz, was du gerade gemacht hast. Wir antworten dir hier."
        ),
        ("de", None) => {
            "Hallo! 👋 Wie können wir helfen? Schreib uns einfach hier, wir antworten dir in diesem Chat."
                .to_string()
        }
        (_, Some(reference)) => format!(
            "Hi! 👋 Thanks for reaching out.\n\n\
             We've got your error reference: <code>{reference}</code>\n\
             Tell us briefly what you were doing. We'll answer right here."
        ),
        (_, None) => {
            "Hi! 👋 How can we help? Just write your message here and we'll answer in this chat."
                .to_string()
        }
    }
}

pub fn received(language: &str) -> &'static str {
    if language == "de" {
        "Danke! Wir melden uns hier. 🍱"
    } else {
        "Thanks! We'll get back to you here. 🍱"
    }
}

pub fn admin_header(
    name: &str,
    username: Option<&str>,
    user_id: i64,
    reference: Option<&str>,
) -> String {
    let mut who = escape_html(name);
    if let Some(username) = username {
        who.push_str(&format!(" (@{})", escape_html(username)));
    }
    let mut lines = vec![format!("💬 <b>{who}</b> · <code>{user_id}</code>")];
    if let Some(reference) = reference {
        lines.push(format!(
            "Error reference: <code>{}</code>",
            escape_html(reference)
        ));
    }
    lines.join("\n")
}

pub const ADMIN_HINT: &str = "Reply to a customer's message to answer them.";
pub const REPLY_SENT: &str = "✓ Sent";
pub const REPLY_UNKNOWN: &str = "Reply to one of the forwarded customer messages to answer.";

/// Greeting of the payments bot: open the app or support it with Stars.
pub fn payment_hello(language: &str) -> &'static str {
    if language == "de" {
        "Willkommen bei GoBento! 🍱\n\n\
         Hier kannst du Zahlungen mit Telegram Stars abschließen und das Projekt unterstützen.\n\n\
         Öffne die App, um Essen in deiner Nähe zu retten."
    } else {
        "Welcome to GoBento! 🍱\n\n\
         Complete Telegram Stars payments here and support the project.\n\n\
         Open the app to rescue food near you."
    }
}

pub fn paysupport(language: &str) -> &'static str {
    if language == "de" {
        "Bei Problemen mit einer Zahlung wende dich bitte über /start an unser Team. \
         Wir helfen dir und erstatten Stars-Fehler, wenn etwas doppelt abgebucht wurde."
    } else {
        "For payment problems, reach the team via /start. \
         We will help and refund Stars if something was charged twice."
    }
}

pub fn terms(language: &str, app_url: &str) -> String {
    let label = if language == "de" {
        "Nutzungsbedingungen"
    } else {
        "Terms of service"
    };
    format!("{label}: {app_url}/terms-of-service")
}

pub fn privacy(language: &str, app_url: &str) -> String {
    let label = if language == "de" {
        "Datenschutzerklärung"
    } else {
        "Privacy policy"
    };
    format!("{label}: {app_url}/privacy-policy")
}

pub fn stars_received(language: &str, amount: i64) -> String {
    if language == "de" {
        format!("⭐ Danke! {amount} Stars erhalten. Deine Bestellung ist jetzt aktiv.")
    } else {
        format!("⭐ Thank you! {amount} Stars received. Your order is active now.")
    }
}

pub fn stars_failed(language: &str) -> &'static str {
    if language == "de" {
        "Deine Zahlung kam an, aber wir konnten die Bestellung noch nicht bestätigen. \
         Bitte wende dich mit dieser Nachricht an den Support."
    } else {
        "Your payment arrived, but we could not confirm the order yet. \
         Please contact support with this message."
    }
}

pub fn set_cmd_done(display_name: &str) -> String {
    format!("✅ Profile photo, name („{display_name}“) and descriptions updated!")
}

pub fn set_cmd_failed(errors: &[String]) -> String {
    format!("⚠️ Not everything could be set:\n{}", errors.join("\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_reference_from_start_payload() {
        let reference = "3f2c9a10-1b2c-4d5e-8f90-123456789abc";
        assert_eq!(
            error_reference(Some(&format!("err_{reference}"))).as_deref(),
            Some(reference)
        );
        assert_eq!(error_reference(None), None);
        assert_eq!(error_reference(Some("")), None);
        assert_eq!(error_reference(Some("donate")), None);
        assert_eq!(error_reference(Some("err_<script>")), None);
    }

    #[test]
    fn hello_mentions_the_reference_escaped() {
        assert!(hello("en", Some("abc-1")).contains("<code>abc-1</code>"));
        // An injected tag is escaped, not sent as HTML.
        assert!(!hello("en", Some("<b>bold</b>")).contains("<b>"));
        assert!(hello("de", None).contains("Hallo"));
        assert_eq!(lang(Some("de-AT")), "de");
        assert_eq!(lang(Some("fa")), "en");
        assert_eq!(lang(None), "en");
    }

    #[test]
    fn admin_header_escapes_the_sender() {
        let header = admin_header("A <script> & B", Some("user_name"), 7, Some("ref-1"));
        assert!(header.contains("A &lt;script&gt; &amp; B"));
        assert!(header.contains("(@user_name)"));
        assert!(header.contains("<code>7</code>"));
        assert!(header.contains("<code>ref-1</code>"));
    }

    #[test]
    fn payment_texts_mention_the_amount() {
        assert!(stars_received("en", 50).contains("50"));
        assert!(stars_received("de", 50).contains("50"));
        assert!(stars_failed("en").to_lowercase().contains("support"));
    }
}
