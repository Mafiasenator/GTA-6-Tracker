# QA_FINAL_REPORT.md — GTA 6 Tracker Principal QA Audit

Mode: REPORT_ONLY audit, then FIX_AND_RETEST (owner approved "Fix all bugs now"). Date: 2026-12-28. Version audited: v1.8.4; fixes shipped v1.8.5.

## FIX_AND_RETEST outcome (2026-12-28)
- **69/69 bugs fixed**: all 67 `it.fails` + 2 E2E `test.fail` reproducers flipped to normal passing tests; zero expected-fail markers remain, no assertions weakened (one query made exact-name to avoid ambiguous match).
- Coverage after fixes: Lines **93.34%** (4952/5305), Statements 91.21%, Branches 85.55%, Functions 87.82%.
- Regression 57/57, Firestore rules static pass, typecheck pass. E2E chromium-mobile run recorded in PR.
- Highlights: cross-account cloud leak closed, queued-edit retry, trophy-count regression, pinLinks/drone ids resolve, 299 guide URLs stripped from pin data, bogus deep-link validated, spoiler search masked, Escape/live-region/inert a11y, NaN/corrupt-state sanitisation throughout.

## Executive summary
- Verdict: **Ship-worthy core, fix High bugs next.** No critical/security-blocking defect found; XSS escaping, Firestore rules invariants, CSP/headers, corrupted-storage recovery all pass. 67 genuine defects documented as expected-fail reproducers (`it.fails`/`test.fail`) so CI stays green and each flips red when fixed.
- Source inventoried: 82 src files + 20 config/scripts (TEST_INVENTORY.md). Coverage scope expanded from 20 hand-picked files to all app code (vitest.config.ts); excluded only generated pin datasets (collectible/remaining/verified/gta6help pins — validated by data-integrity tests), type-only files, CSS.
- Tests: baseline 87 unit/component. Now **663 vitest (596 pass + 67 expected-fail bug reproducers), 32 files**, regression **57/57**, rules static pass, typecheck pass, build pass, E2E qa.spec.ts 14 tests chromium-mobile (12 pass + 2 expected-fail) plus existing app.spec.ts suite in CI.
- Reproduce: `npm run test:coverage && npm test && npm run test:rules && npm run typecheck && npm run build && npx playwright test --project=chromium-mobile`

## Coverage (verbatim totals)
Statements **91.43%** (5530/6048) · Branches **85.92%** (4480/5214) · Functions **87.84%** (1272/1448) · Lines **93.41%** (4777/5114). 52/75 files at 100% lines. 100% target not met — gaps below are honest, not hidden.

| File | Stmts% | Branch% | Funcs% | Lines% |
|---|---|---|---|---|
| src/App.tsx | 54.01 | 57.05 | 33.33 | 56.54 |
| src/components/checklist/ChecklistView.tsx | 96.31 | 92.93 | 93.33 | 97.5 |
| src/components/checklist/GranularTrackers.tsx | 100 | 85.29 | 100 | 100 |
| src/components/coach/CoachCard.tsx | 100 | 100 | 100 | 100 |
| src/components/coach/DeadlinePlanCard.tsx | 100 | 95.74 | 100 | 100 |
| src/components/common/ConfirmModal.tsx | 100 | 100 | 100 | 100 |
| src/components/common/Explain.tsx | 100 | 93.75 | 100 | 100 |
| src/components/common/GlassBadge.tsx | 100 | 100 | 100 | 100 |
| src/components/common/MergeConflictModal.tsx | 100 | 100 | 100 | 100 |
| src/components/common/OnboardingTour.tsx | 100 | 93.75 | 100 | 100 |
| src/components/common/OverlayFeedback.tsx | 100 | 100 | 100 | 100 |
| src/components/common/ProgressRing.tsx | 100 | 100 | 100 | 100 |
| src/components/common/ScrollReveal.tsx | 97.61 | 92.3 | 100 | 100 |
| src/components/dashboard/DashboardView.tsx | 93.63 | 86.04 | 90.47 | 94.05 |
| src/components/fast/Fast100View.tsx | 96.11 | 85.41 | 97.53 | 99.33 |
| src/components/guides/GuidesView.tsx | 88.88 | 94.64 | 91.3 | 92.3 |
| src/components/journal/JournalView.tsx | 100 | 96.55 | 100 | 100 |
| src/components/layout/AppShell.tsx | 96.66 | 94.01 | 95.45 | 96.22 |
| src/components/layout/SearchModal.tsx | 95.74 | 90.9 | 94 | 96.05 |
| src/components/legal/LegalView.tsx | 100 | 100 | 100 | 100 |
| src/components/map/MapView.tsx | 80.64 | 72 | 73.83 | 86.01 |
| src/components/map/categoryIcons.tsx | 100 | 96.29 | 100 | 100 |
| src/components/missables/MissablesView.tsx | 94.59 | 90.27 | 100 | 100 |
| src/components/settings/CloudSyncCard.tsx | 100 | 95.34 | 100 | 100 |
| src/components/settings/SettingsView.tsx | 92.81 | 84.37 | 94.54 | 94.73 |
| src/components/trophies/TrophiesView.tsx | 97.57 | 96.22 | 95.08 | 97.79 |
| src/components/ui/LiquidGlass.tsx | 92.98 | 89.17 | 95.45 | 92.56 |
| src/constants/themes.ts | 100 | 100 | 100 | 100 |
| src/constants/version.ts | 100 | 100 | 100 | 100 |
| src/data/chapters.ts | 100 | 100 | 100 | 100 |
| src/data/checklist.ts | 100 | 100 | 100 | 100 |
| src/data/companion.ts | 100 | 100 | 100 | 100 |
| src/data/counties.ts | 100 | 96.15 | 100 | 100 |
| src/data/guides.ts | 100 | 100 | 100 | 100 |
| src/data/mapPins.ts | 97.48 | 86.66 | 100 | 100 |
| src/data/missables.ts | 100 | 100 | 100 | 100 |
| src/data/pinLinks.ts | 100 | 100 | 100 | 100 |
| src/data/trophies.ts | 100 | 100 | 100 | 100 |
| src/data/trophySubChecklists.ts | 100 | 100 | 100 | 100 |
| src/hooks/useCloudSync.ts | 96.29 | 85.84 | 100 | 97.79 |
| src/hooks/useSwipeTabs.ts | 98.18 | 97.14 | 100 | 97.82 |
| src/hooks/useTrackerState.ts | 87.64 | 68.29 | 82.22 | 91.09 |
| src/lib/firebase.ts | 91.46 | 72.13 | 88.88 | 96 |
| src/main.tsx | 0 | 0 | 0 | 0 |
| src/utils/coach.ts | 100 | 96.61 | 100 | 100 |
| src/utils/dailyGoal.ts | 100 | 100 | 100 | 100 |
| src/utils/deadlinePlan.ts | 100 | 91.6 | 100 | 100 |
| src/utils/fastQueue.ts | 100 | 96.55 | 100 | 100 |
| src/utils/fastScheduler.ts | 96.6 | 93.93 | 100 | 96.89 |
| src/utils/feedback.ts | 100 | 90 | 100 | 100 |
| src/utils/focus.ts | 100 | 97.91 | 100 | 100 |
| src/utils/format.ts | 100 | 100 | 100 | 100 |
| src/utils/gangIcons.ts | 100 | 100 | 100 | 100 |
| src/utils/guestStorage.ts | 92.5 | 89.47 | 100 | 100 |
| src/utils/lruCache.ts | 100 | 100 | 100 | 100 |
| src/utils/mapFilterGroups.ts | 100 | 100 | 100 | 100 |
| src/utils/mapFocus.ts | 100 | 100 | 100 | 100 |
| src/utils/mapPipeline.ts | 100 | 93.47 | 100 | 100 |
| src/utils/merge.ts | 96.96 | 76.66 | 90 | 98.76 |
| src/utils/nextPack.ts | 100 | 95.91 | 100 | 100 |
| src/utils/photo.ts | 100 | 100 | 100 | 100 |
| src/utils/pinState.ts | 92.59 | 95 | 100 | 100 |
| src/utils/playPlus.ts | 98.48 | 89.79 | 98.03 | 99.03 |
| src/utils/progress.ts | 100 | 93.51 | 100 | 100 |
| src/utils/pwa.ts | 87.5 | 86.95 | 90.9 | 94.87 |
| src/utils/routing.ts | 100 | 100 | 100 | 100 |
| src/utils/searchIndex.ts | 99.33 | 98.64 | 100 | 100 |
| src/utils/sfx.ts | 99.12 | 96.29 | 100 | 100 |
| src/utils/shareCard.ts | 100 | 100 | 100 | 100 |
| src/utils/spatialIndex.ts | 98.97 | 100 | 100 | 98.86 |
| src/utils/storage.ts | 99.33 | 96.27 | 100 | 100 |
| src/utils/swrCache.ts | 88.88 | 81.25 | 100 | 100 |
| src/utils/sync.ts | 98.07 | 85.88 | 100 | 97.87 |
| src/utils/tilePrefetch.ts | 93.75 | 89.65 | 90 | 96 |
| src/workers/cluster.worker.ts | 100 | 83.33 | 100 | 100 |

## Uncovered / below-100 justifications
- `src/main.tsx` 0%: entry bootstrap (theme stamp, SW registration, zoom ban) — exercised by every E2E run, not unit-importable without side effects; SW update flow verified in prior live work + E2E manifest/SW test.
- `src/App.tsx` 56.5% lines: shell wiring; deep-link/keyboard/corrupt/XSS paths covered in qa-app + E2E, remaining is per-view prop wiring exercised via E2E tab tour.
- `MapView.tsx` 86% / `useTrackerState.ts` 91%: Leaflet canvas/gesture and long-tail state actions; filter/focus/gang/card-set logic covered component+E2E.
- Branch gaps elsewhere are mostly defensive `??`/optional-chain fallbacks and browser-API-absent paths (visualViewport, WakeLock, speech) not present in jsdom.
- Generated pin datasets excluded from line coverage (see above); integrity asserted: 14,159 pins, unique ids, bounds, categories, aliases.
- Live Firebase Auth/Firestore, real device PWA install, WebKit/Firefox: CI runs all three browsers; live cloud not tested destructively (SDK mocked at boundary, rules static-tested).

## Bug log (67, all with reproducers in QA test files)
Severity highlights — **High:** account switch A->B can push A state into B (qa-hooks); queued edit not retried after in-flight push fails; pinLinks + DRONE_ROUTE_PIN_IDS reference pin ids missing from dataset; guide-site URLs present in pin data (owner removed guide links); bogus map deep-link empties map (E2E); spoiler-free search matches/shows hidden trophy names/text.
**Medium:** sync can regress unlocked trophy count; merge note non-idempotent; transfer-code corrupt payload trusted + completed-0 lost; analytics memo stale; count-complete items re-recommended; corrupt coach/dailyGoal shapes crash or lose ticks; NaN accepted in setChecklistValue/movePin; share/export failures report success or throw; stacked sheets leave body scroll locked; cloudStatus=error labelled Synced; onboarding reopen stale-step navigation; Fast zero-partial advances; hours-per-day clear resets to 7; wake toggle claims Awake without API.
**Low/a11y:** Escape missing on Confirm/Search/Tour/Celebration/Map dialogs; toasts/banners no live-region/alert roles; drawer aria-modal without inert background; NaN rendering in rings/merge modal; Invalid Date; duplicate gradient ids; nested buttons on dashboard; search clear button unnamed; unicode search, LRU/quadtree boundary, date rollover, prototype-key pinLinks, and remaining items below.

Full list:
1. BUG AppShell: background shell is inert while the modal drawer is open
2. BUG AppShell: cloudStatus=error is not labelled Synced in drawer
3. BUG AppShell: sync error is announced via role=alert
4. BUG CelebrationModal: exposed as a labelled modal dialog and Escape closes it
5. BUG ConfirmModal: Escape cancels and dialog is named by its title
6. BUG DRONE_ROUTE_PIN_IDS: every stop exists in the loaded dataset
7. BUG DeadlinePlanCard: malformed deadlineDate does not render "Invalid Date"
8. BUG DeadlinePlanCard: pace variant works from plan alone (no computeFrom)
9. BUG GlassChip: pending long-press is cancelled on unmount
10. BUG LiquidProgressRing: NaN sanitised and gradient ids unique per instance
11. BUG LruCache: NaN/fractional capacity is normalised to a bound
12. BUG LruCache: undefined oldest key still evicts (size stays <= capacity)
13. BUG MergeConflictModal: NaN / out-of-range summary values are sanitised
14. BUG OnboardingTour: Escape dismisses the tour
15. BUG OnboardingTour: reopening navigates only to dashboard, not via the stale last step
16. BUG ProgressRing: NaN percent renders 0% with progressbar semantics
17. BUG Quadtree.findNearest: point exactly at maxRadius is included
18. BUG SearchIndex: negative limit returns []
19. BUG SearchIndex: unicode (CJK) titles are searchable
20. BUG SearchModal: Escape closes search
21. BUG SearchModal: kind filter with zero hits shows a no-matches message
22. BUG SearchModal: spoiler-free also masks hidden trophy names
23. BUG ToastStack: toasts are announced via a live region role
24. BUG analyseCoach: overshot trophy count is not "close" with negative left
25. BUG chunkForTask: finished task chunks 0; stepSize cannot break hard cap
26. BUG coach: corrupt stored memory shape is sanitised, analyse does not crash
27. BUG computeAnalytics: count-complete items are not recommended again
28. BUG computeAnalyticsMemoized: different progress never returns stale analytics
29. BUG dailyGoal: array-shaped stored activity is rejected, tick persists
30. BUG dailyGoal: corrupt counts are sanitised to finite >=0
31. BUG daysLeftToDeadline: impossible date 2027-02-31 does not roll into March
32. BUG decodeTransferCode: corrupt payload values are sanitised/rejected
33. BUG merge+sync: Top Fun count survives merge without drone sub-items
34. BUG merge: note merge is idempotent
35. BUG pinLinks: every linked pin id exists in the loaded dataset
36. BUG pinLinks: prototype keys return undefined
37. BUG sanitize: checklist subChecked/bookmarks/journal fields are capped like trophies
38. BUG statesHaveProgressDiff: hiddenPinIds-only difference is detected
39. BUG sync: unlocked trophy count does not regress to checklist count
40. BUG transfer code: completed-with-0-current survives the round-trip
41. BUG useShellScaleEffect: out-of-order close of stacked sheets restores scroll
42. Escape closes the filters and view dialogs
43. Reset keeps roadmap sort in platinum focus
44. account switch A->B never pushes A state into B
45. applyMyFilters rejects an unknown saved county
46. bogus trophy sub-item ids do not auto-unlock
47. checklist detail Show on Map forwards pin + focus context
48. clearing hours-per-day does not immediately reset it to 7
49. deleting a missing pin / ending a non-session does not claim success
50. drone/shooting totals ignore unknown matrix keys
51. empty displayName with no email/photo does not crash
52. entry chapter follows settings.currentChapter changes
53. export failure notifies a warning instead of throwing
54. movePin/addCustomPin clamp coords into the map and reject NaN
55. no guide-site URLs anywhere in src, including pin data
56. no nested buttons anywhere on the dashboard
57. queued edit is retried after the in-flight push fails
58. saving a zero partial does not advance to another task
59. search clear button has an accessible name
60. setChecklistValue rejects NaN/Infinity
61. share failure notifies warning, not success
62. share recap failure tells the user something went wrong
63. spoiler-free search does not match hidden trophy spoiler text
64. trophy detail Show on Map forwards pin + focus and closes the sheet
65. unknown category glyph falls back instead of throwing
66. unknown trophy/checklist ids no-op instead of throwing
67. wake toggle does not claim Awake when Wake Lock API is unavailable
Plus 2 E2E expected-fails: bogus deep-link empties map; Escape closes map filters.

## Security / a11y / dead code
- Pass: XSS payloads inert in search/journal/name/feedback; no dangerouslySetInnerHTML; sole document.write is Settings print/export of app-generated HTML (review if user text ever interpolated); CSP + _headers + manifest + SW static invariants; Firestore rules: own-doc only, field allowlist, server timestamp, no listing; no secrets/guide links in src except pin-data guide URLs (bug above); no ETA strings.
- A11y: axe zero critical on all tabs (E2E); keyboard/Escape/live-region gaps listed above.
- Dead/config drift: old coverage include referenced deleted `stateDiff.ts`/`fastEstimates.ts` (fixed by new config); LegalView dates inconsistent (27/26/25 Dec).

## Residual risks
Live Firebase sync multi-device races, iOS Safari PWA/SW update timing, Leaflet gesture performance on low-end Android, pin data accuracy vs final game, App Check unenforced (known owner decision).
