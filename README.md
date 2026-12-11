# Pista

Public app: **https://kaikmedia-create.github.io/Pista/index.html**

A compact, mobile-first training planner. The app has two pages: **Trainingsplan** and **Fortschritt**. The visual starting point was the user's Backyard Tracker; the current interaction is deliberately reduced to a complete week, one completion control per day/workout, and an explicit **Workout anzeigen** button.

## Features

- Public GitHub Pages with no subscription, runtime CDN or required login.
- Complete Monday–Sunday view only. The prepared plan covers all 91 dates from 2 November 2026 to 31 January 2027: 55 scheduled sport days (including optional sessions) and 36 rest days. The six days before the optional 8 November start are explicitly marked as before training starts.
- Current and future weeks are shown in full. Switching weeks never changes the layout to a month or two-week display.
- Each whole workout or rest day has one completion state. Cards do not expand; **Workout anzeigen** or **Ruhetag anzeigen** opens all instructions and notes together. Exercise blocks are read-only descriptions, with no individual checkboxes.
- Older plans and backups gain missing days and the revised schedule without rewriting completed workouts or personal session edits. The original local state is retained at `pista.plan-review.previous.v1`. Legacy block flags are retained inertly for compatibility and never determine completion.
- A single **PDF-Übersicht** entry point on **Fortschritt**. The dialog keeps compact overview and paper checklist layouts, with whole-plan, week, two-week and month export ranges.
- Redesigned A4 paper checklists: one weekly sheet with Monday–Sunday rows, date, activity, time/duration, one empty box per day/workout and writing space. Optional exercise details use a separate readable appendix without extra checkboxes. Saved notes are never attached to a PDF; blank writing space remains.
- JSON/CSV import with validation, preview, replace/merge and undo. Local JSON backups and optional private GitHub backups.
- Installable web app with PNG/maskable icons, Apple home-screen help, offline shell and verified in-place updates that preserve saved progress.
- **Apple Watch via Intervals.icu (v3.7)**: upload structured planned running workouts via the official Intervals.icu API, then transfer them to the native Apple Watch Workout app using the independent Intervals.icu Companion iPhone app. Stable external IDs and bulk upsert prevent duplicates.
- **Pull-up bar and hill sessions (from 11 December 2026)**: two existing strength sessions use band-assisted pull-ups, with a lighter weekend dose. Version 3.8.2 prescribes three hill sessions by distance: 4, up to 5 and up to 6 × 0.04 km, each followed by 0.20 km slow walking. Existing calendar reservations, completed sessions, notes and personal changes are retained.

## Your data and backups

App code, release history and the supplied generic training schedule are stored in this GitHub repository. Personal imported plans, completion and notes are stored locally under `pista.state.v1`; they are never written to the public app repository by the app.

**Einstellungen → GitHub-Sicherung** (also on **Fortschritt**) provides an optional manual external backup. Connect your own separate **private** GitHub repository using a fine-grained personal access token limited to that repository with **Contents: Read and write**. The app checks repository privacy before reading or writing and blocks public repositories. The fixed file is `backups/pista-backup.json` (maximum 1 MiB); GitHub retains its commit history.

The token exists only in memory until disconnect/reload and is excluded from training state, local/session storage, exported files and application code. Only the non-secret repository name and last confirmed upload time are remembered locally. The app talks directly to `https://api.github.com`; redirects, cookies and credential caching are disabled. Each upload uses the file SHA that was read and shown first. Conflicting or interrupted changes require a fresh read instead of silently overwriting the newer backup. Restoring opens a preview and requires a separate confirmation, with the previous local state preserved for undo.

**This is manual backup, not automatic cross-device synchronization.** A GitHub account, a private repository and a restricted token must be supplied by the person using the app. No remote personal backup is active just because the application was deployed. A JSON file can also be downloaded and placed in iCloud Drive, Google Drive or OneDrive; the download alone does not mean it was uploaded to those services.

## Apple Watch and Intervals.icu

In Pista, open a running workout via **Workout anzeigen → Zur Apple Watch · über Intervals.icu**, or go to **Einstellungen → Apple Watch / Intervals.icu** to upload upcoming unfinished runs (next 14 days). Create a personal API key in [Intervals.icu Settings → Developer Settings](https://intervals.icu/settings), paste it into Pista, connect, and upload. The key is held **in JavaScript memory only** for the current open page, forgotten on disconnect/reload/close; it is not kept in localStorage, sessionStorage, training state, backups, public GitHub, or URL.

Ordinary distance intervals send warmup, explicitly listed fast repetitions, exactly one fewer recovery jogs, and cooldown. The revised hill sessions send 1.50 km warmup, 4/5/6 efforts of 0.04 km, 0.20 km slow walking after every effort including the last, and 1.00 km cooldown. Their exact totals are 3.46/3.70/3.94 km including walking. Extend recovery or pause the watch before the next effort when needed. Protected older timed hill sessions retain their original time-based export. Easy runs retain their exact distance and qualitative zone 2 effort. No arbitrary bpm/pace targets are added. Mobility, drills, strength and personal progress remain within Pista and are not modified. Inconsistent personalized run steps are rejected before upload instead of silently inventing a workout. If a workout was uploaded before this plan update, send it again to update the same Intervals.icu event; the existing ID prevents duplicates.

The official Intervals.icu API uses POST /api/v1/athlete/0/events/bulk?upsert=true. A persistent deterministic per-workout external_id causes future uploads to **update** the same Intervals.icu calendar event. This is not an automatic always-on background sync. Uploading does not mark a run complete.

**Watch transfer happens separately**: install [Intervals.icu Companion](https://apps.apple.com/app/intervals-icu-companion/id6739638454) on iPhone, sign in, enable planned-workout sync to Apple Watch under Workouts, and open the iPhone app while unlocked to sync the next seven days. The Apple Watch Workout app then offers the transferred training. Pista does not communicate with WatchOS directly, nor does its website verify the Watch's installed workouts. Event structure may differ by Intervals.icu parser and watchOS versions.

API keys grant broad access to Intervals.icu data. Do not paste them on shared devices. For a future multi-user product, OAuth with a proper authenticated backend would be more appropriate than personal API keys.

## Web app and updates

Open **Einstellungen → Web-App installieren**. On supported browsers, the button opens the native installation prompt. Other browsers receive a short installation guide; on iPhone use Safari's Share menu and add Pista to the home screen. The existing app identity and start URL stay unchanged.

Pista checks for updates when opened, after reconnecting and when returning to the app (throttled). **Einstellungen → Aktualisieren** searches, downloads and applies an update in one action, even if the background check did not find it yet. The button stays visible. A downloaded release also offers **Jetzt aktualisieren** in a banner. The app automatically saves a snapshot before starting and checks/saves the latest state again immediately before reloading. No manual backup, closing the app or reinstallation is part of the update flow. Other open tabs receive a prompt instead of an unsolicited reload. Training checks, rest-day checks and notes stay in localStorage. If local saving has actually failed, the interface blocks the reload to protect session-only edits.

The service worker installs a complete release whose files match the release hashes before offering activation. Its top-level import URL changes with every release. Registration and the `version.json` status request run independently: an unavailable status file cannot hide an independently verified waiting update. A failed check is never reported as current. Temporary deployment mismatches and a missing first worker response are retried within the action. Activation is confirmed against the exact target worker even if `controllerchange` is missed. Older app versions cannot be offered as a fallback. A fully installed update can also be activated offline. App updates do not provide cross-device data synchronization.

### Publishing a new version

After changing app files or icons, run:

```sh
npm run release:build
npm run check
npm test
```

Commit the generated `version.js` and `version.json` with the source changes. The release identifier follows asset content, so changed files are detected even if the visible version number stays the same. CI rejects stale release metadata. PNG icons can be regenerated from `logo.svg` with `python3 scripts/export_icons.py`; Inkscape is only a build-time tool.

## Native JSON plan format

```json
{
  "schemaVersion": 1,
  "id": "my-plan",
  "title": "Mein Trainingsplan",
  "description": "Individuell erstellter Trainingsplan",
  "workouts": [{
    "id": "session-01",
    "date": "2026-11-09",
    "title": "Probe-Workout",
    "type": "mobility",
    "durationMinutes": 25,
    "weekGoal": "Die App kennenlernen",
    "focus": "Funktionsdemo",
    "description": "Keine individuelle Trainingsempfehlung.",
    "steps": [{"id":"warmup","title":"Aufwärmen","details":"Individuell anpassen."}]
  }]
}
```

The supplied plan is defined in `training-plan.js`. It contains only the training schedule and exercise instructions, no private university calendar feed or personal health profile. Workouts support validated `startTime`/`endTime` (`HH:MM`), `optional`, `sessionCode` and read-only `instructions`; `weekNumber: 0` labels the complete introductory week. Plan-level `goalSummary` displays the July goals.

Optional `targetDate` (`YYYY-MM-DD`) and `targetLabel` add a target countdown; no date is assumed. Workout types: `run`, `strength`, `mobility`, `cycle`, `rest`, `recovery`, `other`, `longrun`, `tempo`, `race`. CSV fields: `date,title,type,durationMinutes,description,steps`; separate step titles with `|`. German column names Datum, Titel, Typ, Dauer, Beschreibung and Schritte are accepted. JSON/CSV files are limited to 2 MB and 2,000 workouts. Templates are available in the import dialog.

Backyard duration ranges are displayed verbatim; Pista does not invent a numeric duration for ranges. Set `durationMinutes` explicitly when time totals are needed. PDF standard fonts support German and Western European characters; unsupported characters are reported and replaced.

## Tests and deployment

`npm run check` validates JavaScript. `npm test` runs pure logic and reference-schema tests. `python tests/browser_test.py` uses Chromium and WebKit to check real interactions, mobile widths, persistence, import and downloaded PDFs. Artifacts contain screenshots and PDF previews.

The historical reference adaptation workflow is manual-only; it does not rewrite the current UI when source changes are pushed. The normal quality workflow tests `main` first. A verified commit is then promoted to `gh-pages`, where all public asset digests and the browser suite are checked against that exact commit.

## Design and API references

The paper layout follows the clear date/activity/time/duration and notes structure used in the [CDC physical activity diary](https://www.cdc.gov/healthy-weight-growth/media/pdfs/physical_activity_diary_cdc.pdf), adapted to the requested weekly workout checklist. The 3.4 coaching revision is documented in [the training review](docs/training-review-2026-11.md).

GitHub integration follows the official [Contents API](https://docs.github.com/en/rest/repos/contents), [fine-grained token guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens), and [CORS support](https://docs.github.com/en/rest/using-the-rest-api/using-cors-and-jsonp-to-make-cross-origin-requests).

The 3.5 running revision adds weekly intervals from the first week, 4–5 km total running distances, and lossless migration from 3.4; see [the running review](docs/running-review-v35.md).

## 3.6: simple running exercises and safe plan updates

Six selected interval sessions now include a short knee march and small steps in place after the existing warm-up. Four easy runs include a body check; three include a time-estimation task. These fit inside the existing sessions and do not add running distance or training days. [The exercise schedule](docs/drills-review-v36.md) records every date and dose.

Only the two technique exercises have a small **?** button in **Workout anzeigen**. It opens a short explanation in place, with keyboard support and no change to the workout or note. Detailed PDF exports include the explanations as readable text. A workout still has exactly one completion control.

Plan revision 4 updates only unchanged, open, current or future sessions from the supplied revision 3 plan. Completed sessions, past sessions, personal changes, moved or removed sessions, plan metadata, checks and notes are preserved. Before migrating, the exact stored original is retained under `pista.plan-review.previous.r4`; existing import backups are kept. Applying an app update also retains a local snapshot under `pista.before-app-update.v1`. If safe storage fails, the app blocks reloading. It does not silently retry a stale session over data saved by another tab.

Exercise explanations are part of the app release, derived only for exactly matching exercises. No new fields are required in saved plans, so a still-open older tab cannot strip them from the user's data. These local snapshots remain on the same device/browser; the existing file and private GitHub backup options are still available for a device change.

## 3.8.2: hill distances and the same one-click update

The hill dates remain **19 December 2026, 2 January 2027 and 16 January 2027**. The first uses 4 × 0.04 km, the later dates up to 5 and 6 repetitions if the previous session and following day were well tolerated. Every effort has 0.20 km slow walking afterwards, including the last. With 1.50 km easy warmup and 1.00 km easy cooldown, totals are **3.46, 3.70 and 3.94 km including walking**. Weekly totals explicitly include the walking portions and retain their exact decimal distances. This is a new short-distance prescription, not an exact conversion from seconds at an assumed pace. The [training review](docs/training-review-v382.md) records the practical route, intensity and progression decisions.

Revision 6 replaces only the three exact, unchanged, eligible timed hill workouts from revision 5. Completed workouts, past open sessions, personal changes, moves, deletions, all other days and progress remain intact. Users skipping older versions still receive the applicable updates. The raw original is automatically retained under `pista.plan-review.previous.r6`, while previous backups are preserved. Schema version 1 and every workout/step ID remain compatible with older open tabs.

**Aktualisieren** remains one action. No manual backup, reset or reinstallation is required. The ten independent `tests/update-v382.test.js` cases cover dosage, exact changes, progress, history, personal edits, late updates, skipped versions, backup round trips, newer/foreign plans and exports. `python tests/update_v382_browser_test.py` upgrades the actual published 3.8.1 release in Chromium and WebKit, checking a still-open old tab, exact snapshots, mobile/desktop views, PDFs and offline reload. The established fault-injection update tests remain active. `npm run test:update` runs both the ten December cases and these ten distance-update cases.

## 3.8: original pull-up and hill update from 11 December

The December review starts with the existing Saturday workout on **12 December**; **11 December remains a rest day**. The two fixed strength blocks replace rowing with band-assisted pull-ups. Thursday starts with light scapular pulls and two sets of 3–5 pull-ups. Only the main sessions on 7, 14 and 21 January offer a third set, conditional on two well-tolerated sessions. The weekend remains two easier sets with more repetitions in reserve; Tuesday remains light rowing/core work. The actual Thursday-to-Saturday gap can be about 40 hours, so lingering fatigue means omitting the weekend pulling block, without catching up later.

The original 3.8 release used short timed hill efforts on **19 December, 2 January and 16 January**, replacing longer intervals. Version 3.8.2 supersedes the future unchanged hill prescriptions as described above. Ordinary intervals, holiday deloads, daylight requirements and all calendar windows remain intact. The original [training rationale and sources](docs/training-review-v38.md) are retained for release history.

Plan revision 5 recognizes unchanged entries from both published revisions 3 and 4, including mixed histories. It updates only eligible unfinished dates on or after the later of **11 December 2026** and the local installation date. Completed workouts, past open days, edits, moved/deleted entries, metadata, notes and stable workout/step IDs are retained. The exact original saved text is backed up under `pista.plan-review.previous.r5` before the primary state is written. Existing backup keys and the app's origin, identity and primary `pista.state.v1` key stay unchanged. No reset, reinstallation or fresh-plan import is required.

`python tests/update_v38_browser_test.py` exercises an actual archived 3.7 release upgrading to the current release through its visible update control, with an old open tab, offline reload, PDF/UI checks and simulated storage failures in Chromium and WebKit. All test progress is synthetic; a successful test does not claim access to the athlete's own browser storage.
