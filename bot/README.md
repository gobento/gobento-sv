# GoBento support bot

Telegram bot behind GoBento's "Contact support" button. Customers write to the bot; the team gets
every message and answers by replying to it. It is a small Rust program (`ptb-gobento`) that talks
to the Telegram Bot API directly.

- The website links to `https://t.me/<bot>?start=err_<reference>` when an error page has a
  reference, so the customer is greeted with a short hello that already names the reference, and the
  team sees it on the first line.
- Every customer message is copied to each user in `ADMINS`, below a line naming the sender.
- An admin's reply to that copy (or to the line above it) is sent back to the customer.
- Which copy belongs to which customer is kept in a small JSON file (`DATA_PATH`), so replies
  still reach the right person after a restart.
- On start the bot sets its commands and, only when they differ, its name and descriptions.

The same code also runs the payments bot (`ROLE=payments`):

- It confirms Telegram Stars checkouts (`pre_checkout_query`) and forwards a successful charge to the
  web app (`/api/payments/telegram`), which creates the reservation.
- `/start` opens the app, `/paysupport`, `/terms` and `/privacy` explain payments and the legal pages.
- Admins can brand the bot with `/set_cmd` (profile photo, name, descriptions).

## Run locally

```sh
cp example.env .env   # fill in TELEGRAM and ADMINS
cargo run             # from bot/
cargo test            # unit tests plus the end-to-end tests against a mock Telegram API
```

`cargo fmt` and `cargo clippy --all-targets -- -D warnings` should stay clean; CI runs `cargo test`.
