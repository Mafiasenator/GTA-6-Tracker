# TEST_INVENTORY.md — GTA 6 Tracker Principal QA

Generated Phase 1 reconnaissance. App: React 19 + TypeScript + Vite + Tailwind, Leaflet map, Firebase Auth/Firestore (optional sync), Cloudflare Workers/PWA. No backend server code in repo; Firestore rules are the server-side authorization layer. Routes are hash/query tab routes (Home/Fast/100%/Trophy/Map + Settings/Guides/Legal/Journal/Missables sections), deep links `?tab=&pin=&category=&county=`.

## Roles
Unauthenticated guest (localStorage), signed-in user (Firebase, own doc only per firestore.rules), no admin/editor roles exist.

## Source file checklist

| File Path | Layer | Lines | Test Cases Planned | Automated | Coverage (Line/Branch/Func) | Status |
|---|---|---|---|---|---|---|
| src/App.tsx | App/Config | 661 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/checklist/ChecklistView.tsx | Component | 1241 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/checklist/GranularTrackers.tsx | Component | 271 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/coach/CoachCard.tsx | Component | 136 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/coach/DeadlinePlanCard.tsx | Component | 145 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/common/ConfirmModal.tsx | Component | 84 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/common/Explain.tsx | Component | 99 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/common/GlassBadge.tsx | Component | 37 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/common/MergeConflictModal.tsx | Component | 109 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/common/OnboardingTour.tsx | Component | 83 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/common/OverlayFeedback.tsx | Component | 148 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/common/ProgressRing.tsx | Component | 70 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/common/ScrollReveal.tsx | Component | 104 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/dashboard/DashboardView.tsx | Component | 1124 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/fast/Fast100View.tsx | Component | 815 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/guides/GuidesView.tsx | Component | 375 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/journal/JournalView.tsx | Component | 363 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/layout/AppShell.tsx | Component | 632 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/layout/SearchModal.tsx | Component | 417 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/legal/LegalView.tsx | Component | 156 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/map/MapView.tsx | Component | 2075 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/map/categoryIcons.tsx | Component | 683 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/missables/MissablesView.tsx | Component | 290 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/settings/CloudSyncCard.tsx | Component | 249 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/settings/SettingsView.tsx | Component | 911 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/trophies/TrophiesView.tsx | Component | 935 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/components/ui/LiquidGlass.tsx | Component | 664 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/constants/themes.ts | Constants | 271 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/constants/version.ts | Constants | 12 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/chapters.ts | Data | 80 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/checklist.ts | Data | 1174 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/collectiblePins.ts | Data | 34765 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/companion.ts | Data | 147 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/counties.ts | Data | 192 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/gta6helpPins.ts | Data | 43 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/guides.ts | Data | 355 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/mapPins.ts | Data | 615 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/missables.ts | Data | 220 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/pinLinks.ts | Data | 53 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/remainingPins.ts | Data | 6666 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/trophies.ts | Data | 1474 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/trophySubChecklists.ts | Data | 56 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/data/verifiedGtadbPins.ts | Data | 7232 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/hooks/useCloudSync.ts | Hook | 436 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/hooks/useSwipeTabs.ts | Hook | 106 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/hooks/useTrackerState.ts | Hook | 1402 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/index.css | App/Config | 1446 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/lib/firebase.ts | Integration | 223 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/main.tsx | App/Config | 109 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/types/index.ts | Types | 413 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/coach.ts | Util | 182 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/dailyGoal.ts | Util | 58 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/deadlinePlan.ts | Util | 260 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/fastQueue.ts | Util | 107 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/fastScheduler.ts | Util | 355 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/feedback.ts | Util | 28 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/focus.ts | Util | 122 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/format.ts | Util | 113 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/gangIcons.ts | Util | 64 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/guestStorage.ts | Util | 68 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/lruCache.ts | Util | 72 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/mapFilterGroups.ts | Util | 53 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/mapFocus.ts | Util | 33 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/mapPipeline.ts | Util | 248 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/merge.ts | Util | 241 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/nextPack.ts | Util | 139 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/photo.ts | Util | 32 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/pinState.ts | Util | 40 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/playPlus.ts | Util | 215 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/progress.ts | Util | 325 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/pwa.ts | Util | 92 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/routing.ts | Util | 68 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/searchIndex.ts | Util | 221 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/sfx.ts | Util | 279 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/shareCard.ts | Util | 183 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/spatialIndex.ts | Util | 207 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/storage.ts | Util | 464 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/swrCache.ts | Util | 70 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/sync.ts | Util | 154 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/utils/tilePrefetch.ts | Util | 117 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/vite-env.d.ts | App/Config | 1 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |
| src/workers/cluster.worker.ts | Worker | 54 | see TEST_CASES.md | yes | see QA_FINAL_REPORT.md | inventoried |

## Config / infra / scripts

| File Path | Layer | Lines | Test Cases Planned | Automated | Coverage | Status |
|---|---|---|---|---|---|---|
| index.html | Config/Script | 109 | static/security | yes | n/a (static assertions) | inventoried |
| public/sw.js | Config/Script | 159 | static/security | yes | n/a (static assertions) | inventoried |
| public/_headers | Config/Script | 29 | static/security | yes | n/a (static assertions) | inventoried |
| public/manifest.webmanifest | Config/Script | 31 | static/security | yes | n/a (static assertions) | inventoried |
| public/robots.txt | Config/Script | 4 | static/security | yes | n/a (static assertions) | inventoried |
| public/sitemap.xml | Config/Script | 2 | static/security | yes | n/a (static assertions) | inventoried |
| firestore.rules | Config/Script | 171 | static/security | yes | n/a (static assertions) | inventoried |
| firestore.indexes.json | Config/Script | 4 | static/security | yes | n/a (static assertions) | inventoried |
| firebase.json | Config/Script | 20 | static/security | yes | n/a (static assertions) | inventoried |
| vite.config.ts | Config/Script | 43 | static/security | yes | n/a (static assertions) | inventoried |
| vitest.config.ts | Config/Script | 39 | static/security | yes | n/a (static assertions) | inventoried |
| playwright.config.ts | Config/Script | 44 | static/security | yes | n/a (static assertions) | inventoried |
| tsconfig.json | Config/Script | 20 | static/security | yes | n/a (static assertions) | inventoried |
| wrangler.jsonc | Config/Script | 9 | static/security | yes | n/a (static assertions) | inventoried |
| .github/workflows/ci.yml | Config/Script | 73 | static/security | yes | n/a (static assertions) | inventoried |
| scripts/audit-pins.py | Config/Script | 546 | static/security | yes | n/a (static assertions) | inventoried |
| scripts/benchmark.mjs | Config/Script | 151 | static/security | yes | n/a (static assertions) | inventoried |
| scripts/dedupe-pins.mjs | Config/Script | 319 | static/security | yes | n/a (static assertions) | inventoried |
| scripts/import-gta6help.mjs | Config/Script | 942 | static/security | yes | n/a (static assertions) | inventoried |
| scripts/sbom.mjs | Config/Script | 20 | static/security | yes | n/a (static assertions) | inventoried |

## Existing tests at baseline

- tests/components/categoryIcons.test.tsx
- tests/components/deadlineToggle.test.tsx
- tests/components/ui.test.tsx
- tests/e2e/app.spec.ts
- tests/regression.ts
- tests/rules-static.mjs
- tests/run.mjs
- tests/unit/coach.test.ts
- tests/unit/dailyGoal.test.ts
- tests/unit/deadlinePlan.test.ts
- tests/unit/fastScheduler.test.ts
- tests/unit/feedback.test.ts
- tests/unit/focus.test.ts
- tests/unit/fuzz.test.ts
- tests/unit/gangIcons.test.ts
- tests/unit/mapFilterGroups.test.ts
- tests/unit/mapFocus.test.ts
- tests/unit/nextPack.test.ts
- tests/unit/pinState.test.ts
- tests/unit/playPlus.test.ts
- tests/unit/utils.test.ts
- tests/vitest.setup.ts

## Assets
- public/map/** : ~7.8k map tile JPGs (binary assets; verified via tile URL/bounds tests + E2E load, not line coverage)
- public/*.png, og-image.jpg, icon.svg: PWA icons (manifest E2E checks)


## Integrations
Firebase Auth/Firestore/App Check (mocked at boundary in tests; live only via manual smoke), Cloudflare Web Analytics snippet, Leaflet, service worker (public/sw.js), localStorage persistence, Web Share/clipboard/speech/photo file APIs.

