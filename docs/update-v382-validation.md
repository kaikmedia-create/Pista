# Pista 3.8.2: distance hill update validation

Validated on 11 December 2026 for release
`713c8ba1c42528b50eb30d90887e6210f3c68020b523bdfb5a84211ccf45f46c`.

The published predecessor is commit
`64b24bc39ae0fbd68df3f1eb8da163e499da2c64` (3.8.1, plan revision 5).
The new plan uses revision 6 while retaining schema version 1 and every workout/step ID.

## Result before pushing

`npm run check` passed: all JavaScript files parse and all 18 release assets match the generated metadata.
`npm test` passed **163 tests, zero failures**.
All seven browser suites passed **107 recorded checks, zero failures** across Chromium and WebKit.

| Browser suite | Passed |
| --- | ---: |
| General UI, storage, imports, PDFs and legacy PWA upgrades | 57 |
| Running plan and older plan migration | 4 |
| Exercise explanations and PDF details | 8 |
| Intervals.icu interface and mocked uploads | 6 |
| Real 3.7 upgrade and injected storage failures | 14 |
| One-click updates and missing activation/metadata signals | 10 |
| Real 3.8.1 to 3.8.2 update | 8 |
| **Total** | **107** |

Tests used synthetic data in isolated browser profiles. No athlete account or saved browser profile was accessed, and all calendar upload tests were mocked. Browser engines do not certify physical Apple Watch or iPhone behavior.

## Ten independent distance-update cases

All ten separately numbered cases in `tests/update-v382.test.js` passed against the frozen published `tests/fixtures/plan-v381.json`.

| Case | Verified behavior |
| --- | --- |
| 01 | Three hill doses: 1,500 m + 4/5/6 × (40 m + 200 m) + 1,000 m, including the last recovery |
| 02 | Stable IDs, dates, reservations, strength and technique; unchanged unrelated content |
| 03 | Revision 5 replaces only the three eligible original hills; all progress and input remain intact |
| 04 | Completed past and future workouts retain their exact prescription and completion record |
| 05 | Personal changes, moves, deletions, additions and plan metadata are protected |
| 06 | Late updates preserve past open days; invalid dates cannot move the release boundary backwards |
| 07 | Older releases can skip revisions; protected mixed revision-5 history is not overwritten |
| 08 | Schema-v1 backup round trips preserve distances, flags, notes and timestamps |
| 09 | Foreign/newer plans pass through; repeated updates and separate clients remain independent |
| 10 | Export distances agree with the plan, existing remote IDs are reused, contradictory totals are rejected |

The nine new `hill-distance-sync.test.js` tests additionally cover 28 contradictory input variants, ten internally consistent but invalid distance combinations, whole-metre calculations, decimal notation, full recovery, validation before any batch write and non-mutation of progress. Existing timed-hill support remains covered by the unchanged legacy suite.

## One-click upgrade evidence

The new browser suite restores the actual 3.8.1 files from Git history and verifies the old and new release hashes. Both engines passed with exactly one update click and one app-initiated reload, without a manual backup, app restart, reinstallation or storage clearing.

The original revision-5 backup remains unchanged. The automatic pre-update snapshot and revision-6 backup preserve the exact previous storage bytes. An old second tab can save a note after the update without replacing the new plan. Protected completed hills retain their old prescription, and offline reload preserves the migrated plan and progress.

The browser checks verify exact distance labels, walking-recovery wording and weekly sums on mobile/desktop and in downloaded A4 PDFs. The December month export also uses the updated whole-week goal when the actual 2 January hill lies outside the selected month; a separate Node regression reproduced the old stale goal before the fix. Text boundaries, pagination and representative rendered views were checked. The established failure tests still block unsafe reloads when a snapshot, migration backup or primary state write fails.

## Release gate

### Activation regression found before publication

The preceding candidate failed its [main CI update test](https://github.com/kaikmedia-create/Pista/actions/runs/48864541306) and was not promoted to GitHub Pages. A local reproduction on exactly that candidate confirmed successful file downloads and version replies, followed by a stalled activation. Native Chromium lifecycle events then recorded the old controller stopping and immediately restarting after the old page queried it during handoff. The original 20-second activation deadline expired; progress and existing backups remained intact.

The final updater observes controller ownership before sending another version request, so it does not wake the retiring worker. The new worker additionally performs one bounded liveness probe before explicitly requested activation. This bridges the transition from the already published 3.8.1 client, whose old polling code remains loaded until its first reload. A response proves reachability, not an internal browser idle state. Workers without the reply protocol fall back after 250 ms. Discovery and installation never trigger automatic activation, and no existing timeout or save protection was weakened.

Eleven added handoff regressions cover this behavior. Before the correction, eight failed and three negative controls passed; after the correction all eleven passed. They also require exact release verification after takeover, preservation of the final save veto, legacy fallback, resource cleanup and deduplicated activation requests. The real 3.8.1 upgrade remains covered in both browser engines.

A separate native lifecycle trace of the hardened release, again with the unmodified published 3.8.1 page, recorded the old worker moving from stopping to stopped to redundant without restarting. The new worker then activated and claimed control. This diagnostic observation is separate from the eight uninstrumented Chromium/WebKit upgrade checks and does not inflate the 107-check total.

### Publication

The quality workflow repeats the logic and browser suites on `main`. The same verified commit is promoted to `gh-pages`; that run verifies all 21 public file hashes against the commit before browser checks on the live site. GitHub Actions retains JSON evidence, logs, screenshots and PDFs as workflow artifacts.

Training choices and primary sources are documented in [the distance hill review](training-review-v382.md). The 40 m dose is a new short-distance prescription, not an exact conversion from a presumed running speed.
