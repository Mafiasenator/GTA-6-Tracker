# Changelog

## 1.11.0 — 2026-12-29
- Optimisation refactor (behaviour/progress unchanged): removed the last dead code (~190 lines: unused playPlus voice/money/daily/route utils and test-only helpers); Settings “Accent colours” renamed “Visual themes”. New `PinRepository` class indexes pins once (by id/category/checklist/trophy/county + pre-lowered search haystacks) and powers Map search; core 501-pin subset split into its own lazy chunk, out of the preloaded initial JS. Fixed heatmap O(pins × found) per frame (found-set hoisted + memoised cells); Map found-set deps narrowed to exactly what found-state reads; Fast skip penalties precomputed once per pick (O(skips) not O(tasks × skips)) and duplicate previews merged; search trie duplicate check is O(1). Typed `PersistedValue` storage service + key registry replaces duplicated localStorage parsing for coach/Fast stores.

## 1.10.0 — 2026-12-29
- Merged/removed redundant functionality (progress/state untouched): Home now has one “Do this next” card (Almost There as a strip) and one Pacing card (daily goal + Deadline Plan once + Coach burnout); removed Today in Leonida, Up Next, Recommended Next, duplicate progress rings, Recent Activity and the money tracker card; Save Strategy is a one-line link to Guides → Saves. Missables now live only in the Fast banner, Guides → Saves and row badges. Search is global + Map only; filter chips are inline only (sheets keep category/region/sort). Settings has one Backups card (Print PDF and Settings Undo removed; Map progress-backup export removed, pin export kept). One share sheet (progress card or session recap) from Home and Fast. Fast avoidance is Skip + Shuffle + Exclusions + one “Not today”; voice check-off removed; Undo is Fast-bottom + toast. Journal is photos/free notes only. Guides keep phase order; per-item steps stay on checklist/trophy details.

## 1.9.2 — 2026-12-28
- Challenges: removed the separate foldable card. The 80-challenges dropdown now expands inside the existing “Challenges Completed” card in the 100% checklist; Home/search jumps open that card expanded.

## 1.9.1 — 2026-12-28
- Challenges section is now a foldable dropdown: collapsed by default showing progress and the 50/70 milestones, tap to expand search, category filters and all 80 tick rows (smooth animation, state remembered). Tapping the Home Challenges card opens it expanded.

## 1.8.4 — 2026-12-28
- Removed the Sweep tab and all County Sweep functionality (view, county-focus Coach suggestion, tour step, swipe stop); back to 5 tabs: Home, Fast, 100%, Trophy, Map. Shared progress/data untouched; old ?tab=sweep links land on Map.

## 1.8.3 — 2026-12-28
- Fast Map focus banner now shows immediately on Map mount; Filters badge reads “paused” during focus; service worker update checks every 30s/focus so an open PWA cannot stay on an old bundle; version shown in map credit.

## 1.8.2 — 2026-12-28
- Fast “Map” now shows ONLY that task's pins: your existing map filters are paused (not changed) behind a “Showing Fast task” banner, and “Restore my filters” brings your previous filters back exactly. Same isolation for Sweep stops, 100% tasks, trophy pins, search and ?pin=/?category= deep links.

## 1.8.1 — 2026-12-28
- Map Filters modernised: rounded glass drawer/pin card/controls, soft shadows, smooth transitions (no more boxy square UI).
- Gang Operations now distinct per gang: each of the 9 gangs (Kingfishers, Kolt & Associates, San4San, Final Chapter MC, Guardia Brothers, PTT Youngin$, M7, La Polilla Negra, Other Criminals) has its own original icon, colour and monogram badge on map pins, search, pin card and Filters. Gang rows expand in Filters with found/total, toggle and ONLY per gang. Original artwork only.

## 1.8.0 — 2026-12-28
- Removed the Spot tab and all County Spotlight functionality (carousel, daily Home card, routes, share card); back to 6 tabs. Old #spotlight links land on Map.
- Map UI rebuilt clean: edge-to-edge map, square segmented controls (Filters / View / zoom / fullscreen), no surface clutter, smaller pins, flat solid dark filter drawer with left icon rail (Personal, Robberies, Activities, Exploration, Cards, Vehicles, Guns, Clothing, Food, Animals, Local), subcategory counts with ONLY/eye, Full list/100%/Trophies, search in drawer, Hide found/Show all, compact flush bottom-sheet pin card, one yellow accent. Original icons/data.

## 1.7.1 — 2026-12-28
- County Spotlight (Spot) is now swipeable carousel slides: each slide is a full map zoomed to the county/city/area (white outline, dashed area circle for cities) with ONLY one category family's pins, huge condensed title (Standout Vehicles / Robberies / Illegal Operations / Collectible Cards / Exploration / WAiNK Locations / Activities / Trophy Pins), yellow 'N IN <PLACE>' subtitle, slide counter and dots. Selector includes counties plus cities/towns/areas from tracker district data (radius-based, no invented boundaries). Swipe/arrows between slides, tap a pin for its card; headline/share/Full Map/Sweep compact below, list collapsed secondary.
- Map Filters redesign: left icon rail (Personal, Robberies, Activities, Exploration, Cards, Vehicles, Guns, Clothing store, Food, Animals, Local), selecting a group shows subcategories with found/total, group eye show/hide, ONLY per group/category, Collectible Cards expandable by set derived from pin names with real counts and per-set ONLY. Top Full list/100%/Trophies tabs, My filters save/apply, Hide found/Show all. Original UI/icons/data.

## 1.7.0 — 2026-12-28
- New County Spotlight tab (Spot): one original card per county with headline, vehicles/robberies/fronts/cards/collectibles/activities/trophy-pin counts and remaining, expandable mapped-item list with type filters, Map filtered to the county, Sweep jump, and a shareable county card. Daily rotating spotlight also on Home. Built only from tracker data with original copy.

## 1.6.1 — 2026-12-27
- Settings Deadline Plan toggle now completely switches the concept off/on: OFF restores the older UI everywhere (no today target/list, banners, date ask, deadline sorts or chapter pace; Fast keeps anti-burnout shuffle/caps without deadline boosts), ON restores it with your saved date/hours preserved.

## 1.6.0 — 2026-12-27
- Fast anti-burnout shuffle: hard chunk caps (Mixed max 3 collectibles / 1–2 activities, Grind max 5 — never 11 of one type), locally intelligent seeded weighted shuffle (daily + session, reload-stable), no same category/kind back-to-back, Shuffle button, session mix preview, burnout meter with break suggestion, reward chunk after 3 grinds, "Not this type today" mute, Chill/Mixed/Grind mood modes.
- Deadline Plan: Platinum + 100% by 3 Jan 2027 at 6–8 h/day (default 7, editable date/hours in Settings). Daily chunk/%/trophy targets recalculate from real progress over days left; today target card + shuffled today's list on Fast, compact card on Home; missable/trophy-critical first, endgame order story → activities → collectibles → cleanup. Daily targets only, no time estimates. Deadline is extendable/dynamic: onboarding and Settings ask target date + hours/day (default 2027-01-03, 7 h), changing either instantly recalculates quotas/on-track and reprioritises Fast ordering, Home today target, Sweep order (missable/trophy pins first), Trophy priority sort, missables order and chapter roadmap pace; passed/very-tight dates show a plain warning with a suggested calmer date.

## 1.5.0 — 2026-12-27
- Home: big Story 100% ring + next Fast chunk preview; visual chapter roadmap (tap a chapter to set it); weekly backup reminder respects the new Settings toggle.
- Fast: "I'm stuck" parks a whole category for the session (restore anytime); Done plays the completion sound. Settings: Vibration toggle (where the phone allows it).
- Appearance: accent-colour picker (9 themes) alongside Light/Dark/System (auto); XL text size accessibility mode.
- Map: count-badge clusters appear earlier when zoomed out; bigger badges. Search: All/Pins/100% tasks/Trophies type filters over the existing global search.
- Settings: compare with a friend — paste their transfer code to race Story 100% / trophies / pins without changing your progress.

## 1.4.0 — 2026-12-27
- Play+ pack: Fast Nearby-only + Finish-it hunt filters, trophy-proximity chip, missable banner, category/item celebration, voice check-off (browser permitting), explicit Undo + shareable session recap.
- Home “Today in Leonida”: daily fun challenge, finish-it hunt, money fenced tracker, Lucia/Jason grouping, missable warnings, trophies close to unlocking; share card now shows streak + county.
- Checklist Lucia/Jason/Both filters and “Up to my chapter” spoiler-safe filter. Sweep “Route: next 5 nearest”. Map remaining-pin heatmap in View.
- Photo proof: attach a downscaled photo in Journal or from a Map pin card (stored locally with journal, synced/backed up with progress).
- Settings transfer code for offline phone↔iPad progress (counts only ever rise on apply; full JSON backup unchanged). QR skipped: real progress exceeds QR capacity.

## 1.3.8 — 2026-12-27
- Fixed Fast Done button rendering as a huge wrapped circle overlapping Partial: Done is now a full-width single-line pill, with Partial / Map / Skip as equal pills below. Same no-wrap guard added to similar flex buttons.

## 1.3.7 — 2026-12-27
- Removed the ETA/estimated-time concept everywhere: Fast chunks are sized by count (Small/Medium/Big), session shows chunks + % only, Coach/Home show progress and chunks done instead of time left or pace. Progress and saved state are unchanged; old saves still load.
- Fixed Fast Partial not reflecting in the 100% checklist: partial defaults to at least 1 (was 0 for 1-count chunks, so saving did nothing) and writes the checklist count from the latest state immediately.

## 1.3.6 — 2026-12-27
- Fast snooze fix: skipping a task now snoozes it for 15 assignments (was 4) with a decaying variety penalty for recently skipped tasks/categories, so repeatedly snoozing surfaces fresh tasks instead of rotating the same 4–5.

## 1.3.4 — 2026-12-27
- Privacy cleanup: creator shown by first name only, share-card default handle changed, support email removed from repo config.

## 1.3.3 — 2026-12-27
- Cloudflare Web Analytics enabled (cookieless snippet before </body>); Legal privacy updated. Firebase App Check client wired (reCAPTCHA Enterprise, localhost debug token, not enforced server-side yet). CSP allows Cloudflare Insights + reCAPTCHA.

## 1.3.2 — 2026-12-26
- Removed all external guide/source links: source chips, search source results, checklist companion-map links, and Legal research links. Required CC BY 4.0 gtadb/GTA6Help/Open GTA 6 Map attribution remains as text; feedback GitHub and creator social links unchanged.

## 1.3.1 — 2026-12-26
- Guide external-link audit (docs/guide-link-audit.md): every Guides/Saves/Legal/About link verified; removed 9 unverifiable or generic-homepage source links (PSNProfiles guide/homepage, PlayStationTrophies, Rock Paper Shotgun, Eurogamer, Red Bull, r/Trophies, YouTube homepage, Steam Community homepage), fixed TrueAchievements to its exact GTA 6 achievements page, corrected GTA Base/IGN titles to match their destinations, and fixed all 11 MapGenie map links to the real Leonida map URL. No guide content copied.

## 1.3.0 — 2026-12-26
- Pre-promotion pack: About/FAQ with data sources, Exact vs Approximate pins, privacy (no analytics), feedback/report-wrong-pin/feature GitHub issue links (pin card pre-fills pin details), visible version + changelog links, try-without-signing-in onboarding, corrupt-backup import guard, refreshed SEO/social preview (14,159 pins) and OG image, stress-test report (docs/pre-promotion-stress-test.md).

- Tap-to-explain everywhere confusing: Fast/Coach stats, controls and next chunk, plus Home/Sweep/Trophy stats open a small plain-language sheet (what it means + what to do); ? buttons on controls that already act. Plain labels (Fatigue → Burnout risk, Projected → After this session). First-time 30s tour Home → Fast → Sweep → Map (skip anytime, replay in Settings → Help), Home “What do I do now?” jumps to next Fast chunk, undo toast after every tick (coalesced for multi-part ticks), gentle daily goal ring + streak (3 ticks/day, no punishment), backup reminder when progress is local-only and export is stale.
- Redundancy removal/merge: deleted Gallery, Planner, Play tab (wake-lock+undo moved to Fast), Session drawer/Reference modal (cheat-sheet now Guides → Reference), Home analytics charts/Weekly Pace; Guides absorbs Saves, Journal notes/history embedded on Home (data unchanged), Settings simplified to one Light/Dark/System picker (stored visual theme preserved); unused workerPool/stateDiff utils removed. 6 bottom tabs, 9 sections; legacy tab deep-links redirect.
- On-device Coach engine (no LLM/API/server, offline): live ETA 100%/Platinum from learned pace per category, fatigue/burnout detection forcing chill chunks, alerts (missable, county nearly done, trophy close, inefficient grind), session plan; Coach card Home/Fast, county focus Sweep, Settings toggle.
- County Sweep tab (7th bottom tab): county-wise checklist south→north over all 14,159 pins except main missions, next-stop nearest remaining, hide-done/search/category filter, per-item map button, missables first, resume persisted; ticks write through the same shared state as Map/100%/Fast (no duplicate state). Fast tab rebuilt as one-task anti-burnout coach. Page zoom banned on all tabs (map pinch zooms map only).
- Yoga/meditation pins deduped 19 → 11 (10 spots + 1 alternate; legacy duplicates up to 1,242 m off merged by name into exact spots, ticks via aliases). All-category pin audit: 184 further legacy duplicates merged by distinctive name/course/lab/spot rules (drone 90→52, race 78→62, kittylab 32→19, encounter 903→856), total 14,159; see docs/pin-category-audit.md. Map pins hard-deduped 15,005 → 14,343: legacy/approximate duplicates merged into nearest game-files exact pin (cards 481, safes 342, flamingos 125), ticks preserved via aliases. See docs/pin-dedupe-hard.md.
- Map UX overhaul: filter drawer as legend (icon-rail scrollspy, All/100%/Trophies
  tabs, ONLY/ALL solo, group eye+collapse, marker list expander, saved filter sets,
  hide-found footer, half-height sheet), persistent top search with fly-to + isolate,
  pin detail prev/next + favourite + big found toggle, curated default layers,
  persisted filters/favourites, marker opacity + clustering toggle, deep-link
  category/camera URL state.
- Map data: 505 → 9,011 pins (collectibles + remaining categories, CC BY 4.0 open data).
- Fix: land pins rendering in water (overlap spiral/cluster centroid), clearRect E2E flake.
- Dependabot: setup-node/checkout v7, lucide-react 1.95, vite 8.4.5.
- Production checklist: .nvmrc Node 22, README counts, SBOM refresh, owner actions doc.

## 1.2.0 — 2026-12-25
- Testing: vitest+coverage, Playwright E2E+axe in CI, rules-static gate, benchmarks.
- Security/legal: Terms of Use added, SBOM script, Dependabot, security audit pack,
  npm audit CI gate.
- Release: version alignment, coverage/ removed from git, release runbook.
- Includes prior overhaul: Liquid Glass UI, Fast 100% tab, 505 map pins, county filter,
  guest persistence/merge, scroll restoration, DSA engine.

## 1.1.0 — 2026-12-25
- Multi-phase overhaul (UI, map, Play Mode, legal, DSA utilities).

## 1.0.31 — 2026-12-24
- Pre-overhaul baseline.
