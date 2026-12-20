# Changelog

All notable changes to GoBento are documented in this file. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased] - 2026-12-13

### Added

- Onboarding feels friendlier: a welcome hero with the bento mark, a "two minutes" promise and the three reasons to join; a progress stepper with step names that you can step back through; and a sticky footer that keeps Back and Continue within reach while a long step scrolls.
- Businesses can now edit an existing offer - name, description, photo, price, quantity, location, pickup window and whether it is active - from the offers list or the offer page. Lowering the quantity below the bags already reserved is refused.
- Discover can sort offers (price, biggest discount, closest), cap the price and hide everything sold out or past its pickup window. The choice lives in the URL, so a filtered view can be shared and reloaded.
- Stale things now close themselves every day: offers past their last day are paused, unclaimed reservations whose pickup window ended are released (which frees their bags for others), pending friend invites expire and abandoned payment intents are marked failed.
- Orders and pickups got a next-pickup spotlight with a countdown, a search box and status chips for past orders (completed, claimed, expired), each with its count.
- Sold-out offers can now grow a waiting list: customers and charities ask to be pinged, and a freed bag notifies everyone once - whether it came back from a closed pickup window, a raised quantity or a reactivated offer.
- Collected bags can be rated: one review per order, with stars and an optional comment. Offer, business and location pages show the averages, and offer and business pages the latest comments.
- Locations can now keep opening hours: a day-by-day editor in the create and edit forms, an "open now" badge and the full week on the location page.
- Payments can be exported as CSV: every settlement with what was owed and paid, or the individual payments of one month, ready for a tax advisor.
- Managing offers is quicker: pause or activate every offer at once (expired ones stay paused), each action confirms with a toast, and a card now says how many bags are really left - or that it is sold out.
- The Orders list groups past orders by month and marks collected bags you have not rated yet with a Rate badge.
- The locations list shows each shop's opening hours at a glance, with an open-now badge on the photo.
- The offer page can be shared (native share sheet, or the link copied) and says plainly when a bag has no reviews yet.
- The profile page is one overview for every account type now: an identity header with verification and Telegram badges, your impact or live business tallies (active offers, locations, team; gifts and pickups for charities), shortcuts to the pages you actually use, and your payment details in one place.
- A performance card on Analytics: businesses see their own page requests, error rate,
  server response time and the browser metrics collected from their pages.
- Pay for an order with Telegram Stars, right from the checkout.
- A GoBento payments bot that confirms Stars charges: `/start`, `/paysupport`, `/terms` and
  `/privacy`, plus `/set_cmd` for the team to brand it.
- Changelog page at `/changelog`, rendered from this file.
- daisyUI-based date picker and dropdown fields, used for offer dates, pickup times and filters.
- Unit tests for the changelog parser, date helpers, navigation, the mock backend and the demo seed.
- `bunfig.toml` so `bun fmt` keeps the house style.

### Changed

- The Persian interface mirrors properly: layouts, icons and spacing now follow right-to-left text.
- The admin telemetry page shows period-over-period changes, a response-status
  breakdown and the slowest routes.
- Discover stays smooth with long offer lists: reorder animations only run for short lists.
- Pages load faster: list and dashboard queries run in parallel, filters use database indexes, and the map only sends the fields it shows.
- Faster, shorter page transitions and staggered lists that no longer wait seconds on long pages.
- Maps and analytics charts load after the screen, so the page appears first and fills in.
- One title scale, page width and card style across the app.
- Every dependency updated to its latest release; TypeScript stays on 6.0.3.
- Formatting and linting now run through `bun fmt` and `bun lint` (`bun run fmt`, `bun run lint`).
- The PWA plugin moved to its `withPwa()` API on `@vite-pwa/sveltekit` 2.
- CSS output is minified and trimmed; heavy map and chart code loads on demand.

### Fixed

- Pages now declare their real language and text direction (the `<html>` tag shipped literal `%lang%`/`%dir%` placeholders), so screen readers, hyphenation and the right-to-left layout work as intended.
- Small controls are comfortable to tap: segmented tabs, the favourite hearts on cards, the Discover sort/filter chips, the offer share button and modal close buttons are all at least 40 px.
- An empty filtered map offers a one-tap way to clear its filters again.
- Onboarding started every account on the charity form, with the charity steps and fields; it now begins on your own account kind, and long field hints wrap instead of pushing the page sideways on small phones.
- Lint findings across the auth pages, location page and Telegram login widget.
- PWA types no longer reference the removed `vite-plugin-pwa` package.

## [0.3.0] - 2026-11-15

### Added

- SvelteKit 3 / Svelte 5 migration with runes and view transitions.
- PWA: install prompt, automatic updates and an offline shell.
- Telegram sign-in and company SSO (OpenID Connect).
- Staff accounts for businesses and charities with signed pickup codes.
- First-party telemetry with request timing, errors and real-user page speed.
- Regular gifts from businesses to charities.
- Link previews for offers, invites and pickup pages.
- Admin activity stats and a real business dashboard.
- Motion system with soft entrances, staggered lists and reduced-motion support.

### Changed

- Shared components grouped by feature (`account/`, `admin/`, `offers/`, `ui/`, ...).
- Navigation grouped by role, with a desktop sidebar and a mobile tab bar.

### Fixed

- Admin overview and telemetry queries on the real database.
- Location editing, offer deletion and dashboard links.

## [0.2.0] - 2026-07-10

### Added

- Payment checkout with Zarinpal and USDT/Tether, receipts and confirmation.
- PDF and XLSX exports for businesses and charities.
- Leaflet maps and postal-code based location search.

### Fixed

- Payment verification and the Tether service.

## [0.1.0] - 2025-10-15

### Added

- First GoBento release: offers, reservations, favourites, impact and profiles.
- Drizzle/PostgreSQL data layer, Paraglide translations (en, de, fa) and the DaisyUI theme.
