//! Which customer a relayed support message came from.
//!
//! Each message a customer sends is copied to every admin; the copy's id is stored here so an
//! admin's reply (to that copy) can be routed back. A small JSON file is plenty: one map, one
//! process, and it survives restarts.

use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use anyhow::{Context, Result};

type Relayed = HashMap<String, i64>;

pub struct Store {
    path: PathBuf,
    relayed: Mutex<Relayed>,
}

fn key(admin_chat_id: i64, admin_message_id: i64) -> String {
    format!("{admin_chat_id}:{admin_message_id}")
}

impl Store {
    pub fn open(data_path: &str) -> Result<Self> {
        fs::create_dir_all(data_path).with_context(|| format!("creating {data_path}"))?;
        let path = PathBuf::from(data_path).join("relayed.json");
        let relayed = match fs::read(&path) {
            Ok(bytes) => serde_json::from_slice::<Relayed>(&bytes).unwrap_or_default(),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Relayed::new(),
            Err(e) => return Err(e).with_context(|| format!("reading {}", path.display())),
        };
        Ok(Self {
            path,
            relayed: Mutex::new(relayed),
        })
    }

    /// Remembers several relayed messages with a single file write.
    pub fn remember_all(&self, entries: &[(i64, i64)], customer_chat_id: i64) -> Result<()> {
        let mut relayed = self.relayed.lock().expect("store lock");
        for (admin_chat_id, admin_message_id) in entries {
            relayed.insert(key(*admin_chat_id, *admin_message_id), customer_chat_id);
        }
        let tmp = self.path.with_extension("json.tmp");
        fs::write(&tmp, serde_json::to_vec(&*relayed)?)?;
        fs::rename(&tmp, &self.path)?;
        Ok(())
    }

    pub fn customer_for(&self, admin_chat_id: i64, admin_message_id: i64) -> Option<i64> {
        self.relayed
            .lock()
            .expect("store lock")
            .get(&key(admin_chat_id, admin_message_id))
            .copied()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir() -> PathBuf {
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!("gobento-store-{}-{unique}", std::process::id()))
    }

    #[test]
    fn routes_replies_back() {
        let dir = temp_dir();
        let path = dir.to_str().unwrap();
        let store = Store::open(path).unwrap();
        store.remember_all(&[(1, 10)], 99).unwrap();
        assert_eq!(store.customer_for(1, 10), Some(99));
        assert_eq!(store.customer_for(1, 11), None);
        // Survives a restart.
        assert_eq!(Store::open(path).unwrap().customer_for(1, 10), Some(99));
        fs::remove_dir_all(dir).ok();
    }
}
