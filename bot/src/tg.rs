use anyhow::Result;
use serde_json::{Value, json};

/// The Bot API methods the bot uses, over a plain reqwest client.
#[derive(Clone)]
pub struct BotApi {
    pub api: String,
    pub client: reqwest::Client,
}

pub fn is_ok(value: &Value) -> bool {
    value.get("ok").and_then(Value::as_bool).unwrap_or(false)
}

pub fn result_message_id(value: &Value) -> Option<i64> {
    value.pointer("/result/message_id").and_then(Value::as_i64)
}

impl BotApi {
    pub fn new(token: &str) -> Result<Self> {
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(40))
            .connect_timeout(std::time::Duration::from_secs(10))
            .build()?;
        // BOT_API_URL points at a local Bot API server (or a mock in tests);
        // Telegram's own endpoint is the default.
        let api = match std::env::var("BOT_API_URL") {
            Ok(base) if !base.is_empty() => {
                format!("{}/bot{token}", base.trim_end_matches('/'))
            }
            _ => format!("https://api.telegram.org/bot{token}"),
        };
        Ok(Self { api, client })
    }

    pub async fn call(&self, method: &str, body: &Value) -> Result<Value> {
        let resp = self
            .client
            .post(format!("{}/{}", self.api, method))
            .json(body)
            .send()
            .await?;
        let value: Value = resp.json().await?;
        if !is_ok(&value) {
            tracing::warn!(method, response = %value, "Telegram call failed");
        }
        Ok(value)
    }

    pub async fn call_multipart(
        &self,
        method: &str,
        form: reqwest::multipart::Form,
    ) -> Result<Value> {
        let resp = self
            .client
            .post(format!("{}/{}", self.api, method))
            .multipart(form)
            .send()
            .await?;
        let value: Value = resp.json().await?;
        if !is_ok(&value) {
            tracing::warn!(method, response = %value, "Telegram call failed");
        }
        Ok(value)
    }

    pub async fn send_message(
        &self,
        chat_id: i64,
        text: &str,
        reply_markup: Option<Value>,
    ) -> Result<Value> {
        let mut body = json!({
            "chat_id": chat_id,
            "text": text,
            "parse_mode": "HTML",
            "disable_web_page_preview": true,
        });
        if let Some(markup) = reply_markup {
            body["reply_markup"] = markup;
        }
        self.call("sendMessage", &body).await
    }

    /// Answers a message in the chat it came from, quoting it.
    pub async fn reply_text(
        &self,
        message: &Value,
        text: &str,
        reply_markup: Option<Value>,
    ) -> Result<Value> {
        let chat_id = message
            .pointer("/chat/id")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let message_id = message
            .get("message_id")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let mut body = json!({
            "chat_id": chat_id,
            "text": text,
            "parse_mode": "HTML",
            "reply_parameters": {"message_id": message_id, "allow_sending_without_reply": true},
        });
        if let Some(markup) = reply_markup {
            body["reply_markup"] = markup;
        }
        self.call("sendMessage", &body).await
    }

    pub async fn copy_message(
        &self,
        chat_id: i64,
        from_chat_id: i64,
        message_id: i64,
    ) -> Result<Value> {
        self.call(
            "copyMessage",
            &json!({"chat_id": chat_id, "from_chat_id": from_chat_id, "message_id": message_id}),
        )
        .await
    }
}
