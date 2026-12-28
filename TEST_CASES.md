# TEST_CASES.md — GTA 6 Tracker Principal QA

Each automated test name in the QA test files is the executable form of these cases; IDs below map area→file. Precondition unless stated: fresh localStorage, guest role, deterministic seed/date where applicable. Expected: asserted return/DOM/callback/storage state in test.

## TC-UTIL-001..  (Unit)
src/utils/* pure logic, storage, merge, progress, scheduler, coach, deadline, map pipeline/focus/groups, search, spatial, routing, caches, format, sfx, share, photo, pwa, sync, playPlus, nextPack, focus, pinState, gangIcons, feedback, dailyGoal, guest/swr storage, tilePrefetch

- TC-UTIL-HAPPY: happy path per exported function/component branch
- TC-UTIL-BOUND: boundary/min-1/min/max/max+1/empty/unicode inputs
- TC-UTIL-NEG: negative/error/corrupted/offline/quota paths, graceful recovery
- TC-UTIL-STATE: persistence, reload, double-action, race/rapid interaction
- TC-UTIL-A11YSEC: aria/keyboard/XSS/injection where surface accepts input

## TC-DATA-001..  (Unit)
src/data/* + constants: unique ids, cross-refs, weights=100, trophy grades 1/2/6/46, pin count/bounds/categories, counties polygons, themes, version/SW sync

- TC-DATA-HAPPY: happy path per exported function/component branch
- TC-DATA-BOUND: boundary/min-1/min/max/max+1/empty/unicode inputs
- TC-DATA-NEG: negative/error/corrupted/offline/quota paths, graceful recovery
- TC-DATA-STATE: persistence, reload, double-action, race/rapid interaction
- TC-DATA-A11YSEC: aria/keyboard/XSS/injection where surface accepts input

## TC-COMP-001..  (Component)
src/components/common, layout, coach, legal, ui: render branches, modals, Escape/focus, aria, search, tour, explain, badges, rings

- TC-COMP-HAPPY: happy path per exported function/component branch
- TC-COMP-BOUND: boundary/min-1/min/max/max+1/empty/unicode inputs
- TC-COMP-NEG: negative/error/corrupted/offline/quota paths, graceful recovery
- TC-COMP-STATE: persistence, reload, double-action, race/rapid interaction
- TC-COMP-A11YSEC: aria/keyboard/XSS/injection where surface accepts input

## TC-VIEW-001..  (Component)
dashboard/checklist/trophies/fast/guides/journal/missables/settings views: empty/partial/complete/platinum/deadline states, steppers, toggles, filters, callbacks

- TC-VIEW-HAPPY: happy path per exported function/component branch
- TC-VIEW-BOUND: boundary/min-1/min/max/max+1/empty/unicode inputs
- TC-VIEW-NEG: negative/error/corrupted/offline/quota paths, graceful recovery
- TC-VIEW-STATE: persistence, reload, double-action, race/rapid interaction
- TC-VIEW-A11YSEC: aria/keyboard/XSS/injection where surface accepts input

## TC-MAP-001..  (Component+E2E)
MapView/categoryIcons: filters rail groups, ONLY/eye, card sets, gang icons, focus banner/restore, pin card, search, county

- TC-MAP-HAPPY: happy path per exported function/component branch
- TC-MAP-BOUND: boundary/min-1/min/max/max+1/empty/unicode inputs
- TC-MAP-NEG: negative/error/corrupted/offline/quota paths, graceful recovery
- TC-MAP-STATE: persistence, reload, double-action, race/rapid interaction
- TC-MAP-A11YSEC: aria/keyboard/XSS/injection where surface accepts input

## TC-HOOK-001..  (Component)
useTrackerState/useCloudSync/useSwipeTabs: persistence, corrupted storage, merge conflict, sync status, swipe thresholds

- TC-HOOK-HAPPY: happy path per exported function/component branch
- TC-HOOK-BOUND: boundary/min-1/min/max/max+1/empty/unicode inputs
- TC-HOOK-NEG: negative/error/corrupted/offline/quota paths, graceful recovery
- TC-HOOK-STATE: persistence, reload, double-action, race/rapid interaction
- TC-HOOK-A11YSEC: aria/keyboard/XSS/injection where surface accepts input

## TC-SEC-001..  (Unit+E2E)
CSP/headers/firestore rules/sw/manifest static invariants, XSS payloads in inputs/search/journal/feedback URLs, no secrets, no guide links, no ETA strings, open-redirect deep links

- TC-SEC-HAPPY: happy path per exported function/component branch
- TC-SEC-BOUND: boundary/min-1/min/max/max+1/empty/unicode inputs
- TC-SEC-NEG: negative/error/corrupted/offline/quota paths, graceful recovery
- TC-SEC-STATE: persistence, reload, double-action, race/rapid interaction
- TC-SEC-A11YSEC: aria/keyboard/XSS/injection where surface accepts input

## TC-A11Y-001..  (E2E)
axe on all tabs, keyboard nav, labels/roles, focus visible, Escape closes modals

- TC-A11Y-HAPPY: happy path per exported function/component branch
- TC-A11Y-BOUND: boundary/min-1/min/max/max+1/empty/unicode inputs
- TC-A11Y-NEG: negative/error/corrupted/offline/quota paths, graceful recovery
- TC-A11Y-STATE: persistence, reload, double-action, race/rapid interaction
- TC-A11Y-A11YSEC: aria/keyboard/XSS/injection where surface accepts input

## TC-E2E-001..  (E2E)
journeys: tabs, Fast done/partial/skip/map-focus, persistence reload, corrupted localStorage recovery, invalid deep links, viewports 375/768/1440 overflow, console errors, PWA manifest/SW

- TC-E2E-HAPPY: happy path per exported function/component branch
- TC-E2E-BOUND: boundary/min-1/min/max/max+1/empty/unicode inputs
- TC-E2E-NEG: negative/error/corrupted/offline/quota paths, graceful recovery
- TC-E2E-STATE: persistence, reload, double-action, race/rapid interaction
- TC-E2E-A11YSEC: aria/keyboard/XSS/injection where surface accepts input

## TC-BOUND-001..  (Unit+Component)
boundaries: 0/negative/huge/NaN/Infinity, unicode/emoji/RTL, whitespace, leap/DST dates, quota errors, double-submit, rapid toggles

- TC-BOUND-HAPPY: happy path per exported function/component branch
- TC-BOUND-BOUND: boundary/min-1/min/max/max+1/empty/unicode inputs
- TC-BOUND-NEG: negative/error/corrupted/offline/quota paths, graceful recovery
- TC-BOUND-STATE: persistence, reload, double-action, race/rapid interaction
- TC-BOUND-A11YSEC: aria/keyboard/XSS/injection where surface accepts input

