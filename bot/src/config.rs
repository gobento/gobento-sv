use std::env;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    Support,
    Payments,
}

#[derive(Clone, Debug)]
pub struct Config {
    pub token: String,
    pub container: bool,
    /// Telegram user ids of the team: they receive every support message and answer by replying.
    pub admins: Vec<i64>,
    /// Folder the reply routing is stored in.
    pub data_path: String,
    pub app_url: String,
    pub role: Role,
    /// Shared with the web app: it authorises the successful-payment callback.
    pub payment_webhook_secret: String,
    /// Folder with the bot artwork used by /set_cmd.
    pub assets_path: String,
}

impl Config {
    pub fn from_env() -> Self {
        let token = env::var("TELEGRAM_STARS_BOT_TOKEN")
            .ok()
            .filter(|v| !v.is_empty())
            .or_else(|| env::var("TELEGRAM").ok())
            .unwrap_or_default();
        let container = env::var("CONTAINER")
            .unwrap_or_else(|_| "False".into())
            .to_lowercase()
            == "true";
        let admins: Vec<i64> = env::var("ADMINS")
            .ok()
            .and_then(|v| serde_json::from_str(&v).ok())
            .unwrap_or_default();
        let data_path = env::var("DATA_PATH").unwrap_or_else(|_| "./data".into());
        let app_url = env::var("APP_URL")
            .unwrap_or_else(|_| "https://gobento-sv.vercel.app".into())
            .trim_end_matches('/')
            .to_string();
        let role = match env::var("ROLE")
            .unwrap_or_else(|_| "support".into())
            .as_str()
        {
            "payments" => Role::Payments,
            _ => Role::Support,
        };
        let payment_webhook_secret = env::var("TELEGRAM_STARS_WEBHOOK_SECRET")
            .ok()
            .filter(|v| !v.is_empty())
            .or_else(|| env::var("PAYMENT_WEBHOOK_SECRET").ok())
            .unwrap_or_default();
        let assets_path = env::var("ASSETS_PATH").unwrap_or_else(|_| "./assets".into());
        Self {
            token,
            container,
            admins,
            data_path,
            app_url,
            role,
            payment_webhook_secret,
            assets_path,
        }
    }
}
