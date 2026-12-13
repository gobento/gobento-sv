# AGENTS.md

## Language

Write everything in English: code, comments, commit messages, docs and replies. German and Persian appear only in user-facing translations (`messages/de.json`, `messages/fa.json`) and localized legal content.

## Commits and pushing

Commit in small, logical steps, but **do not push after every commit**. Pushing `main` deploys the
site, so push once a batch of related work is finished and verified (`bun run check`, `bun run test`
and `bun run build` pass), not per commit.

Every push to `main` starts a Vercel deployment. Pushing many times in quick succession hits
Vercel's rate limits, and the later CI runs and deployments then fail. Batch several commits into
one push, and wait for that deployment to finish before the next push.

### Commit messages

Every commit must use this exact format:

```
type(scope): What was changed
```

- `type` is one of: `feat`, `fix`, `perf`, `docs`, `style`, `refactor`, `test`, `chore`, `build`, `ci`. Use `perf` for changes that only make something faster or lighter.
- `scope` is required and names the affected area, for example `site`, `ui`, `offers`, `reservations`, `donations`, `charities`, `team`, `admin`, `moderation`, `analytics`, `auth`, `pwa`, `mock`, `schema`, `deps`, `docs`, `bot`.
- The description starts with a capital letter, is one line, and says what changed in the past tense or imperative: `Add`, `Fix`, `Move`, `Remove`, `Update`.
- No merge-style or free-form messages such as `update`, `wip`, or `fix stuff`.

Examples:

```
feat(ui): Add daisyUI date picker and dropdown components
fix(offers): Delete an offer from its page
docs(changelog): Group entries by release
chore(deps): Bump dependencies and pin TypeScript 6.0.3
```

## Formatting and linting

Use `bun fmt` to format and `bun lint` to lint; don't call other formatters or linters directly.
There is no ESLint or Prettier setup: Bun's built-in linter needs no config, and the formatter is
configured in `bunfig.toml` (`[fmt]`: tabs, single quotes, 100 columns). The repo wraps both as
`bun run fmt` / `bun run lint` (and `bun run fmt:check`), which run them with `--smol` to keep
memory use down.

## Changelog

`CHANGELOG.md` at the repo root is the single source of truth (imported by the app through the
`src/lib/CHANGELOG.md` symlink) and is rendered at `/changelog`. It is for users: list only what
people notice on the site, in the app or in the bot, in plain words. Leave out internals: backend
services, APIs, refactors, tooling, tests and deployment.

- Follow Keep a Changelog: one `## [version] - YYYY-MM-DD` heading per release, with `### Added`,
  `### Changed`, `### Fixed`, `### Removed` or `### Security` groups and `-` list items.
- Work in progress goes under `## [Unreleased] - YYYY-MM-DD`; when it ships, rename it to the
  version that was released.
- Don't add a second section for the same release: merge new entries into the existing one.
- The parser lives in `src/lib/changelog.ts` and is covered by `src/lib/changelog.spec.ts`; keep
  both in sync when the format changes.

## SvelteKit notes (Kit 3)

- `$app/environment` does not exist; import from `$app/env` (`browser`, `building`, `dev`) and
  `$app/state` (`page`, `navigating`, `updated`).
- `navigating` is never `null` - it is an object of getters that return `null` while idle. Test
  `navigating.to`, not `if (navigating)`.
- Prerendered pages cannot access `page.url.searchParams` (the build fails with
  `url_search_unavailable_prerender`). Guard the initial read with `building`, not `browser`, so
  normal SSR keeps the params: `const params = building ? new URLSearchParams() : page.url.searchParams`.
- `goto(url, { replaceState: true })` is deprecated; use `{ replace: true }`.
- Internal links go through `resolve()` from `$app/paths` and stay normal `<a>` elements, so
  SvelteKit handles the navigation. Avoid `window.location.href` for in-app links: it forces a full
  reload.

## Testing and builds

- Unit tests run with `bun run test` (Vitest). They always run fully offline: `vitest.config.ts`
  serves `.env.example` with `MOCK=true` and an empty `DATABASE_URL`, so server code talks to the
  seeded in-process PGlite database and mocked providers.
- `bun run check` runs `svelte-check`; `bun run build` is the production build.
- Use `bun --smol run <script>` for memory-heavy runs (svelte-check, vite, tests) on smaller machines.
- Run one heavy job at a time (check, test, build) - don't run several suites in parallel.
- For the offline demo (in-process database, in-memory storage and one-click demo sign-in as user,
  business, charity, moderator, admin or staff), start the dev server with an empty
  `DATABASE_URL`: `DATABASE_URL= bun run dev`, then sign in at `/auth/login`. With a real
  `DATABASE_URL` set, the app uses the real database and the demo accounts are not offered.
- A production `bun run build` can leave generated Paraglide files in build mode; if unit tests then
  fail on missing virtual modules, restart the dev server or re-run the tests after `bun run dev`
  has compiled them once.
- There is no e2e suite yet; `@playwright/test` is installed but unused.
- Before pushing: `bun run check`, `bun run lint`, `bun run fmt:check`, `bun run test` and
  `bun run build`.

## Browser previews

When a change needs visual verification, use the in-app preview tools (Code Mode `t3-code-*` tools), not Playwright or another browser automation library.

1. Start the dev server in the background: `bun --smol run dev` from the repo root. The dev port is
   fixed at `3021` in `vite.config.ts` (`http://localhost:3021/`); a CLI `--port` still overrides it.
2. Open a preview tab: `preview_open({ url: "http://localhost:3021/", open: true, reuseExistingTab: false })` (or `target: { kind: "environment-port", port: 3021 }`). Keep the returned `tabId`.
3. After navigation or actions settle, snapshot: `preview_snapshot({ tabId, includeImage: true, save: true })` for a screenshot (save returns a file path). Use `includeImage: false` when only DOM/text/accessibility data is needed.
4. Interact with `preview_act` (click/type/press/scroll) using `aria-ref` locators from the snapshot; re-snapshot after refs expire (navigation or a new snapshot).
5. Close the tab you opened when done, and stop the dev server.

For quick non-visual checks, `curl -s -o /dev/null -w "%{http_code}" http://localhost:3021/` is enough; use the browser preview for rendered UI and animation checks.

Every UI change gets a visual check before it is pushed, across viewports, not just the default one:

- Sweep at least a narrow phone (320-360 px wide, portrait), a phone in landscape, a tablet (768 px) and a desktop (1280 px) with `preview_resize` (`mode: "freeform"` takes an explicit width and height).
- At each size check `document.documentElement.scrollWidth - innerWidth`: it must be 0 on every page you touched, or horizontal layout is broken.
- Measure instead of guessing: read element boxes, computed styles and text with `preview_evaluate`, and hide or restyle candidates live in the page to pin a culprit down before editing source.
- Common culprits seen here: `auto` grid tracks growing to max-content (force `minmax(0, 1fr)`), `fieldset`'s default `min-width: min-content`, absolutely positioned `sr-only` inputs escaping a scroll container (make the pill `relative`), and flex items missing `min-w-0`.
- Also check an empty/error state and the page at both ends of its content (few and many rows) where the page has lists.
- Report what was measured (viewport, overflow, key boxes), not just "looks fine".

## Concurrent sessions

Other sessions may be working in this same checkout at the same time and may edit the same files.

- Only commit your own changes. Stage files (or hunks) explicitly, e.g. `git add <file>` or `git add -p`, never `git add -A` / `git add .` / `git commit -a`.
- Before committing, review `git diff --staged` and make sure every staged line is yours.
- Do not revert, reformat, stash, or "clean up" changes you did not make.
