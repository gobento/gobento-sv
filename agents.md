# AGENTS.md

## Language

Write everything in English: code, comments, commit messages, docs and replies. German appears only in user-facing translations (`messages/de.json`, German legal and doc pages).

## Commits and pushing

Commit in small, logical steps, but **do not push after every commit**. Pushing `main` deploys the
site, so push once a batch of related work is finished and verified (`bun run ci` passes), not per
commit.

Every push to `main` starts a Vercel deployment. Pushing many times in quick succession hits
Vercel's rate limits, and the later CI runs and deployments then fail. Batch several commits into
one push, and wait for that deployment to finish before the next push.

### Commit messages

Every commit must use this exact format:

```
type(scope): What was changed
```

- `type` is one of: `feat`, `fix`, `perf`, `docs`, `style`, `refactor`, `test`, `chore`, `build`, `ci`. Use `perf` for changes that only make something faster or lighter.
- `scope` is required and names the affected area (for example `site`, `viz`, `geo`, `chart`, `newsmix`, `backend`, `bot`, `docs`, `deps`, `monorepo`).
- The description starts with a capital letter, is one line, and says what changed in the past tense or imperative: `Add`, `Fix`, `Move`, `Remove`, `Update`.
- No merge-style or free-form messages such as `update`, `wip`, or `fix stuff`.

Examples:

```
feat(monorepo): Add viz, geo and chart as workspace packages
fix(site): Correct channel avatar links
docs(changelog): Group entries by date
chore(deps): Bump dependencies and pin TypeScript 6.0.3
```

## Formatting and linting

Use `bun fmt` to format and `bun lint` to lint; don't call prettier or other tools directly. After
`bun fmt`, restore `frontend/static/offline.html` with `git checkout`.

## Changelog

`frontend/src/lib/changelog.ts` is for users. List only what people notice on the site, in the apps or
in the bots, in plain words. Leave out internals: backend services, APIs, refactors, tooling, tests and
deployment.

- One entry per UTC day: merge new changes into the day's existing release object instead of adding
  a second one with the same date (dates are used as keys and anchors).
- No SemVer releases: don't bump `package.json` or add "Release version x" commits. Just keep the
  daily changelog entries and commit features normally.

## SvelteKit notes (Kit 3)

- `$app/environment` does not exist; import from `$app/env` (`browser`, `building`, `dev`) and
  `$app/state` (`page`, `navigating`, `updated`).
- `navigating` is never `null` - it is an object of getters that return `null` while idle. Test
  `navigating.to`, not `if (navigating)`.
- Prerendered pages cannot access `page.url.searchParams` (the build fails with
  `url_search_unavailable_prerender`). Guard the initial read with `building`, not `browser`, so
  normal SSR keeps the params: `const params = building ? new URLSearchParams() : page.url.searchParams`.
- `goto(url, { replaceState: true })` is deprecated; use `{ replace: true }`.
- Prefer client-side `goto` for internal links (see `#lib/navigate.js` `openHref`) over
  `window.location.href`, which forces a full reload.

## Testing and builds

See `TESTING.md` for the layers and commands. Practical hints:

- Use `bun --smol run <script>` for memory-heavy runs (svelte-check, vite, tests) on smaller machines.
- To open signed-in pages locally, start the dev server with `MN_DEV_AUTH=<role>` (for example
  `MN_DEV_AUTH=admin bun run dev`). It fakes a signed-in viewer and is only honoured in `vite dev`,
  never in a production build.
- Run one heavy job at a time (check, test, build) - don't run several suites in parallel.
- A production `bun run build` leaves the generated paraglide files in build mode; run
  `bun run i18n:compile` before unit tests again or they fail on missing virtual modules.
- The e2e tests spawn their own dev server on a random port and wait ~20s for it. Leftover dev
  servers from aborted runs can break the next run - check and kill strays before retrying.
- Before pushing: `bun run check`, `bun lint`, `bun run fmt:check`, `bun run test`, and a
  `bun run build`.

## Browser previews

When a change needs visual verification, use the in-app preview tools (Code Mode `t3-code-*` tools), not Playwright or another browser automation library.

1. Start the dev server in the background: `bun --smol run dev` from the repo root. The dev port is
   fixed at `5188` in `vite.config.ts` (`http://localhost:5188/`); a CLI `--port` still overrides it.
2. Open a preview tab: `preview_open({ url: "http://localhost:5188/", open: true, reuseExistingTab: false })` (or `target: { kind: "environment-port", port: 5188 }`). Keep the returned `tabId`.
3. After navigation or actions settle, snapshot: `preview_snapshot({ tabId, includeImage: true, save: true })` for a screenshot (save returns a file path). Use `includeImage: false` when only DOM/text/accessibility data is needed.
4. Interact with `preview_act` (click/type/press/scroll) using `aria-ref` locators from the snapshot; re-snapshot after refs expire (navigation or a new snapshot).
5. Close the tab you opened when done with `t3_preview_close({ tabId })`, and stop the dev server.

For quick non-visual checks, `curl -s -o /dev/null -w "%{http_code}" http://localhost:5188/` is enough; use the browser preview for rendered UI and animation checks.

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
