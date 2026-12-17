//! End-to-end tests: the real bot binary against a mock Telegram Bot API.
//!
//! The mock speaks plain HTTP/1.1 on an ephemeral localhost port (no extra
//! dependencies), records every call, and hands out scripted `getUpdates`
//! batches. The bot process is the actual release/debug binary built by cargo.

use std::collections::VecDeque;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

#[derive(Clone, Debug)]
struct Call {
    method: String,
    body: Value,
    response: Value,
}

#[derive(Clone, Default)]
struct Mock {
    calls: Arc<Mutex<Vec<Call>>>,
    updates: Arc<Mutex<VecDeque<Value>>>,
    next_message_id: Arc<Mutex<i64>>,
}

impl Mock {
    fn push_updates(&self, updates: Vec<Value>) {
        self.updates.lock().unwrap().extend(updates);
    }

    fn calls(&self, method: &str) -> Vec<Call> {
        self.calls
            .lock()
            .unwrap()
            .iter()
            .filter(|call| call.method == method)
            .cloned()
            .collect()
    }

    fn find(&self, method: &str, pred: impl Fn(&Call) -> bool) -> Option<Call> {
        self.calls(method).into_iter().find(|call| pred(call))
    }
}

async fn spawn_mock(mock: Mock) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move {
        while let Ok((stream, _)) = listener.accept().await {
            let mock = mock.clone();
            tokio::spawn(async move {
                let _ = serve(stream, mock).await;
            });
        }
    });
    format!("http://{address}")
}

async fn serve(mut stream: TcpStream, mock: Mock) -> std::io::Result<()> {
    // Read headers, then the body announced by content-length.
    let mut buffer = Vec::new();
    let mut chunk = [0u8; 8192];
    let header_end = loop {
        let read = stream.read(&mut chunk).await?;
        if read == 0 {
            return Ok(());
        }
        buffer.extend_from_slice(&chunk[..read]);
        if let Some(pos) = buffer.windows(4).position(|w| w == b"\r\n\r\n") {
            break pos;
        }
    };
    let head = String::from_utf8_lossy(&buffer[..header_end]).to_string();
    let mut lines = head.lines();
    let path = lines
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        .unwrap_or("/")
        .to_string();
    let content_length: usize = lines
        .filter_map(|line| line.split_once(':'))
        .find(|(name, _)| name.eq_ignore_ascii_case("content-length"))
        .and_then(|(_, value)| value.trim().parse().ok())
        .unwrap_or(0);
    let mut body = buffer[header_end + 4..].to_vec();
    while body.len() < content_length {
        let read = stream.read(&mut chunk).await?;
        if read == 0 {
            break;
        }
        body.extend_from_slice(&chunk[..read]);
    }
    let body: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);

    let response = respond(&mock, &path, body).await;
    let text = response.to_string();
    let reply = format!(
        "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{}",
        text.len(),
        text
    );
    stream.write_all(reply.as_bytes()).await
}

async fn respond(mock: &Mock, path: &str, body: Value) -> Value {
    // The web app's payment confirmation callback.
    if path == "/api/payments/telegram" {
        let response = json!({"ok": true});
        record(mock, "confirmPayment", &body, &response);
        return response;
    }

    let method = path
        .split('?')
        .next()
        .unwrap_or(path)
        .rsplit('/')
        .next()
        .unwrap_or("")
        .to_string();
    let response = match method.as_str() {
        "getUpdates" => {
            let batch: Vec<Value> = mock.updates.lock().unwrap().drain(..).collect();
            if batch.is_empty() {
                // Keep the long-poll loop from spinning at full speed.
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            json!({"ok": true, "result": batch})
        }
        "sendMessage" | "copyMessage" => {
            let mut next = mock.next_message_id.lock().unwrap();
            *next += 1;
            json!({"ok": true, "result": {"message_id": *next}})
        }
        "getMyName" => json!({"ok": true, "result": {"name": "GoBento Support"}}),
        _ => json!({"ok": true, "result": true}),
    };
    record(mock, &method, &body, &response);
    response
}

fn record(mock: &Mock, method: &str, body: &Value, response: &Value) {
    mock.calls.lock().unwrap().push(Call {
        method: method.to_string(),
        body: body.clone(),
        response: response.clone(),
    });
}

/// Waits until `pred` holds, panicking with the recorded calls after ~10s.
async fn wait_until(mock: &Mock, what: &str, pred: impl Fn(&Mock) -> bool) {
    for _ in 0..200 {
        if pred(mock) {
            return;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    panic!(
        "timed out waiting for {what}; calls: {:#?}",
        mock.calls.lock().unwrap()
    );
}

fn temp_dir(label: &str) -> std::path::PathBuf {
    let unique = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!(
        "gobento-e2e-{label}-{}-{unique}",
        std::process::id()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

struct BotProcess(Child);

impl Drop for BotProcess {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn spawn_bot(api_url: &str, role: &str, data_path: &str) -> BotProcess {
    let child = Command::new(env!("CARGO_BIN_EXE_ptb-gobento"))
        .env("TELEGRAM", "123456:TEST")
        .env("BOT_API_URL", api_url)
        .env("ADMINS", "[1]")
        .env("DATA_PATH", data_path)
        // No artwork there: the profile photo step is skipped.
        .env("ASSETS_PATH", data_path)
        .env("ROLE", role)
        .env("APP_URL", api_url)
        .env("TELEGRAM_STARS_WEBHOOK_SECRET", "test-secret")
        .env("RUST_LOG", "warn")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("bot process starts");
    BotProcess(child)
}

fn text_of(call: &Call) -> &str {
    call.body.get("text").and_then(Value::as_str).unwrap_or("")
}

#[tokio::test]
async fn support_relay_forwards_messages_and_routes_replies() {
    let mock = Mock::default();
    let api = spawn_mock(mock.clone()).await;
    let data = temp_dir("support");
    let _bot = spawn_bot(&api, "support", data.to_str().unwrap());

    // The customer opens the chat from an error page: /start err_<reference>.
    mock.push_updates(vec![json!({
        "update_id": 1,
        "message": {
            "message_id": 10,
            "date": 0,
            "chat": {"id": 99, "type": "private"},
            "from": {"id": 99, "first_name": "Ada", "last_name": "Lovelace", "username": "ada", "language_code": "de"},
            "text": "/start err_abc-1"
        }
    })]);
    wait_until(&mock, "the admin note with the reference", |m| {
        m.calls("sendMessage")
            .iter()
            .any(|c| c.body["chat_id"] == 1 && text_of(c).contains("abc-1"))
    })
    .await;
    let hello = mock
        .find("sendMessage", |c| {
            c.body["chat_id"] == 99 && text_of(c).contains("Fehlerreferenz")
        })
        .expect("the customer is greeted in German");
    assert!(text_of(&hello).contains("Hallo"));

    // A follow-up message is copied to the admin.
    mock.push_updates(vec![json!({
        "update_id": 2,
        "message": {
            "message_id": 11,
            "date": 0,
            "chat": {"id": 99, "type": "private"},
            "from": {"id": 99, "first_name": "Ada", "last_name": "Lovelace", "username": "ada", "language_code": "de"},
            "text": "Mein Konto ist gesperrt"
        }
    })]);
    wait_until(&mock, "the copy for the admin", |m| {
        m.find("copyMessage", |c| {
            c.body["chat_id"] == 1 && c.body["from_chat_id"] == 99
        })
        .is_some()
    })
    .await;
    let copied_id = mock
        .find("copyMessage", |c| {
            c.body["chat_id"] == 1 && c.body["from_chat_id"] == 99
        })
        .and_then(|c| {
            c.response
                .pointer("/result/message_id")
                .and_then(Value::as_i64)
        })
        .expect("the copy has a message id");

    // The admin replies to the copy; it goes back to the customer.
    mock.push_updates(vec![json!({
        "update_id": 3,
        "message": {
            "message_id": 20,
            "date": 0,
            "chat": {"id": 1, "type": "private"},
            "from": {"id": 1, "first_name": "Team"},
            "text": "Wir haben dein Konto entsperrt.",
            "reply_to_message": {"message_id": copied_id, "chat": {"id": 1, "type": "private"}}
        }
    })]);
    wait_until(&mock, "the reply to the customer", |m| {
        m.find("copyMessage", |c| {
            c.body["chat_id"] == 99 && c.body["from_chat_id"] == 1
        })
        .is_some()
    })
    .await;
    assert!(
        mock.find("sendMessage", |c| c.body["chat_id"] == 1
            && text_of(c).contains("✓ Sent"))
            .is_some(),
        "the admin is told the reply was delivered"
    );
}

#[tokio::test]
async fn payments_validates_checkouts_and_forwards_the_charge() {
    let mock = Mock::default();
    let api = spawn_mock(mock.clone()).await;
    let data = temp_dir("payments");
    let _bot = spawn_bot(&api, "payments", data.to_str().unwrap());

    // Telegram asks before charging: our own invoice is approved.
    mock.push_updates(vec![json!({
        "update_id": 1,
        "pre_checkout_query": {
            "id": "q1",
            "from": {"id": 42},
            "currency": "XTR",
            "total_amount": 50,
            "invoice_payload": "gobento:pay-1:42"
        }
    })]);
    wait_until(&mock, "the checkout approval", |m| {
        m.find("answerPreCheckoutQuery", |c| c.body["ok"] == true)
            .is_some()
    })
    .await;

    // An invoice that belongs to another account is refused with a reason.
    mock.push_updates(vec![json!({
        "update_id": 2,
        "pre_checkout_query": {
            "id": "q2",
            "from": {"id": 43},
            "currency": "XTR",
            "total_amount": 50,
            "invoice_payload": "gobento:pay-1:42"
        }
    })]);
    wait_until(&mock, "the checkout rejection", |m| {
        m.find("answerPreCheckoutQuery", |c| {
            c.body["ok"] == false
                && c.body["error_message"] == "This invoice belongs to another account."
        })
        .is_some()
    })
    .await;

    // The charge went through: the web app is told and the customer thanked.
    mock.push_updates(vec![json!({
        "update_id": 3,
        "message": {
            "message_id": 30,
            "date": 0,
            "chat": {"id": 42, "type": "private"},
            "from": {"id": 42, "first_name": "Sam", "language_code": "en"},
            "successful_payment": {
                "invoice_payload": "gobento:pay-1:42",
                "telegram_payment_charge_id": "charge-1",
                "total_amount": 50
            }
        }
    })]);
    wait_until(&mock, "the charge confirmation", |m| {
        m.find("confirmPayment", |c| c.body["paymentId"] == "pay-1")
            .is_some()
    })
    .await;
    let confirmation = mock
        .find("confirmPayment", |c| c.body["paymentId"] == "pay-1")
        .unwrap();
    assert_eq!(confirmation.body["userAccountId"], 42);
    assert_eq!(confirmation.body["chargeId"], "charge-1");
    assert_eq!(confirmation.body["amount"], 50);
    assert_eq!(confirmation.body["currency"], "XTR");
    wait_until(&mock, "the thank-you message", |m| {
        m.find("sendMessage", |c| {
            c.body["chat_id"] == 42 && text_of(c).contains("50 Stars received")
        })
        .is_some()
    })
    .await;
}
