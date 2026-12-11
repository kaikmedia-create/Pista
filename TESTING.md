# Pista testing

The current UI uses two pages, complete weekly lists, a single whole-workout completion state and one PDF entry point on the progress page. The original Backyard reference is retained only as historical design context.

## 3.8.2: distance hill update gate

Run `npm run check`, `npm test` and every browser suite before publication. `tests/update-v382.test.js` has ten separately numbered cases against the frozen, normalized published 3.8.1 plan. They check exact doses/totals; unchanged calendar, strength and technique; selective migration and all progress; completed history; edits/moves/deletions; late updates; skipped revisions and protected mixed history; backup round trips; newer/foreign plans; and matching exports/stable remote IDs. `npm run test:update` runs these ten plus the ten established December cases.

`tests/hill-distance-sync.test.js` checks whole-metre calculations, distance-only watch steps, every recovery including the last, schema-v1 round trips, decimal notation, contradictory input, implausible distances, stable event IDs, validation before any batch write and non-mutation of progress. The legacy timed-hill export tests remain active, and ordinary easy/interval exports are checked against exact expected text. All API calls use mocks.

`python tests/update_v382_browser_test.py` restores the real published 3.8.1 files from commit `64b24bc39ae0fbd68df3f1eb8da163e499da2c64` and verifies its release/asset hashes. Chromium and WebKit each test one-click upgrade to 3.8.2, exact automatic snapshots without overwriting existing revision-5 backups, preservation of notes/flags with an old tab still open, precise distances in mobile/desktop views and PDFs, and offline reload. The PDF checks include December's partial final week: its goal must reflect the updated 2 January hill even though that workout lies outside the export month. A separate Node regression reproduces this boundary case without changing the saved plan. The four recorded checks per engine are written to `test-results/update-v382-results.json`. The broader existing storage-failure and updater tests also target this release.

## 3.8.1: one-click update regression gate

The 3.8.2 update also hardens worker handoff. `tests/pwa-handoff.test.js` requires that the retiring controller receive no activation-poll messages, while the actual replacement still answers with the exact release and the final save veto remains effective. `tests/sw-handoff.test.js` checks an explicit-activation-only liveness probe for already shipped clients: one old-worker response or a bounded 250 ms legacy fallback, closed ports/timer, no automatic activation and one shared request for concurrent messages. These eleven tests reproduced eight failures on the previous implementation; the three negative controls already passed. No existing deadlines or assertions were relaxed.

A failed prepublication 3.8.1 upgrade was reproduced with native Chromium lifecycle observation: the old worker stopped and restarted immediately after the update click's old-controller query, leaving the verified replacement waiting. The hardened worker handshake supports the real, unmodified 3.8.1 client, which cannot acquire the new page-side polling behavior until its first reload. The normal v382 browser suite therefore remains the gate for this compatibility path.

`tests/pwa-update.test.js` contains ten independent regression cases for the complete Aktualisieren action: discovery after startup, unavailable metadata, non-disruptive background checking, an installing worker, a missed first version reply, a lost controllerchange event, repeated clicks, a late note and failed save guard, offline activation, and a transient release mismatch. The same suite against the unchanged published `fcc2d09` reproduces eight failures; all ten pass with the repair. `tests/pwa-downgrade.test.js` separately rejects older workers, including the metadata-failure fallback.

`python tests/pwa_single_click_browser_test.py` uses real Chromium and WebKit service workers. It upgrades the independently archived 3.7 and original published 3.8 clients with exactly one visible update click. A synthetic predecessor additionally checks a single click before discovery, a 503 from version.json, and a missed version reply/controllerchange. The update path must not close/reopen the app, clear storage, unregister the worker, require a manual backup, or reload another open tab. Progress, automatic snapshots and offline use are checked. The original 3.8 files are restored from Git commit `0c58be7644b7c12a5382113c3492732c6939bda1`, so CI checks out the repository history as well.

The existing 3.7 migration/browser suite now targets 3.8.2, with its published predecessor fixture unchanged. All prior storage-failure protections remain required.

`tests/pwa-legacy.test.js` also covers a new page already served by the legacy network-first worker: a waiting worker with the page's same release ID must still activate and replace the old cache. `tests/pwa-downgrade.test.js` prevents older active or waiting workers from being offered as an update.

`tests/pwa-activation.test.js` covers a verified controller that remains `activating` while cache cleanup runs, including `clients.claim()` taking over during an in-progress check. The status check and explicit update cannot depend on a later `statechange` event in these cases.

## 3.8 publication gate

The ten explicitly numbered independent tests in `tests/update-v38.test.js` cover the effective date, unchanged historical/calendar data, pull-up dosage, current hill prescriptions, unaffected running work, migrations from revision 4/3/mixed histories, all progress fields, personal changes and deletions, late installations, and backup/idempotence behavior. They use independent published plan fixtures rather than regenerating the old plan from new code.

`tests/update_v38_browser_test.py` uses the real published 3.7 release from commit `80d8ab0b8204c51932a41a996fc0b61ea02695ef`, with archive and asset digests verified. In each browser it tests the real service-worker update, a still-open old tab, responsive workout details/PDF, offline reload, and separate failures in the pre-update snapshot, revision backup, and primary state write. Results are saved as `test-results/update-v38-results.json`. The old 3.5 upgrade tests remain active; their expected destination is now revision 6, and open historical November workouts are explicitly preserved.

The dedicated `tests/hill-sync.test.js` checks eight-second efforts, recovery after every repetition, time totals, schema-v1 round trips, stable external IDs, rejection of contradictory input before any upload, and non-mutation of progress. API calls in these tests are mocked; no athlete account is contacted. The ordinary Intervals.icu regression suite remains active.

## Automated checks

- The supplied client plan covers all 91 calendar days through 31 January: 55 scheduled sport days (including optional sessions) and 36 rest days, including nine university sport sessions and the January time changes.
- First-visit setup, demo migration with exact backup, rest-day migration preserving existing training data and notes, preservation of personal plans, full-plan PDF overview and blank daily paper checklists.
- Rest-day checks and notes survive reload, and rest days do not add training minutes. Exercises, alternative instructions and notes export independently; paper boxes stay empty even for digitally completed sessions.

- Node: dates, schema validation, completion and reopening, backup/restore, CSV, merge, escaping, size limits, A4 PDF structure and pagination; plus the actual Backyard weeks/days schema, stable IDs, weekly goals, target-date validation and reference-view structure.
- Chromium and WebKit: six widths (320, 375, 390, 430, 768 and 1440), both pages, no page overflow, light theme even when dark mode is preferred.
- No overview page, inline card expansion, block checkboxes or period switcher. Exactly one PDF entry point on progress and none on the training page. Tapping card text does nothing; only the explicit button opens the workout.
- Backyard week import, week switching, focus/goal preservation and all seven days in the first/current week. Legacy partial block state stays inert; existing whole-workout checks remain intact.
- Progress and notes after reload; a separate persistent-profile test fully closes and reopens Chromium.
- Downloaded backups and real restores; invalid imports must not overwrite valid data; merge and undo; hostile HTML remains plain text.
- Downloaded A4 PDFs in every export period, extractable workout text, all page dimensions, text bounds and rendered previews. Exactly one empty checkbox per day/workout; no checkbox in an exercise appendix.
- Cross-tab propagation, offline reload, corrupt-storage preservation and visible storage-failure warnings.

The tests use pinned Playwright 1.64.1, pypdf and PyMuPDF on Ubuntu 24.04. These are browser-engine tests, not physical iPhone/Safari hardware certification. A green workflow is evidence only for its recorded commit and environment. Screenshots, result JSON, PDFs and previews are retained in GitHub Actions artifacts.

## Private GitHub backup coverage

The isolated module tests private-repository enforcement before reading/writing, exact SHA conflict handling, invalid/oversized files, credential hygiene, non-mutating state validation, disconnects and timeouts. The browser suite intercepts every GitHub API request locally and uses an invalid fixture token to test the actual form, explicit upload, reload without retained credentials, and restore preview/confirmation. It never uploads a real client's data or claims a live customer backup is configured. A real user's private repository and token must be connected by that user.

## Web-app update coverage

Install metadata and PNG sizes are checked, along with the installation button and fallback guide. Browser tests use a real service worker and a separate local server to install one release, publish a second and apply the update while retaining training checks, rest-day checks and notes. They cover the offline case and a second open tab. A simulated install-prompt event checks the app's integration without claiming an actual operating-system installation. Browser-engine checks are not physical-device certification.

The release generator hashes app files and icons. `npm run check` also runs its `--check` mode to catch stale metadata before publication. The production release check includes the generated version files, update module and install icons.

## 3.6 exercise and migration checks

- Exact placement of six technique blocks, four body checks and three time-estimation tasks; all 78 other calendar entries, running distances, reserved times, intensity and strength work remain unchanged.
- Sparse help buttons only for the two exact technique exercises. Keyboard/touch disclosure, notes retained while opening help, mobile/desktop overflow checks and readable PDF exercise explanations.
- Revision 3 to 4 migration retains checks, Unicode/multiline notes, completed/past workouts, personal edits, moved/removed sessions, custom metadata and newer/unrelated plans. Migration is idempotent, with a deterministic test date for later CI runs.
- A verified archive of the actual published 3.5 app exercises the full service-worker upgrade, not just a current app with an older version label. It checks the original raw backup, an old second tab, offline reload, and storage failures that must leave the previous saved state intact.

## Live verification

The `gh-pages` quality run compares public file SHA-256 digests against the publication commit before running the browser suite on https://kaikmedia-create.github.io/Pista/. This prevents reporting a stale cached release as the new version. Personal data is confined to isolated test profiles; no existing user's saved state is touched.
