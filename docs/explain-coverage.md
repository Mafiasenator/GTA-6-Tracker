# Tap-to-explain coverage

Every meaningful element opens a small bottom sheet: **What it means + What to do**
(plain language). Non-acting cards/stats/chips are tappable themselves
(`Explainable`); acting controls keep their action and get an adjacent 44px
`?` button (`ExplainInfoButton`) so explaining never breaks the control.
No explanation popup sits on a destructive confirm itself — the `?` is beside
the initial reset/delete button, and Confirm/Cancel stay plain.
Standard close (✕) buttons and dismiss scrims are intentionally unexplained.

## Home (`DashboardView`, `CoachCard`)
Hero chapter chip, hero shortcuts, hero stat cards, "What do I do now?",
backup reminder, daily goal/streak, Platinum focus, Coach card (headline,
burnout risk + bar, 100%/Platinum progress, chunks done, county focus, alerts, actions),
Up Next, Almost There, Story/Platinum rings, Overall Index, group stats,
chapter selector + save advice, Save Strategy + 15-slot milestones, Trophy
Breakdown + grade rows + hidden count, Recommended Next, Recent Activity
rows, Journal & Notes heading.

## Fast (`Fast100View`)
Ring %, Session, After this session, session-time line, Coach strip, From
county, Filters, Wake, next chunk title/why reasons/gain/time/region/count
chips, Done/Partial/Skip/Map action row, partial stepper, After that, Undo,
snoozed/Restore, queue-clear, Reset session, settings sheet (chunk size,
intensity, exclusions, estimates note).

## 100% (`ChecklistView`, `GranularTrackers`)
Header weighted %/counts/77-20-3 split, overall bar, Cards/Game Mirror
toggle, mirror group headers + per-row (order, count/total, weight, stepper,
done circle), search, Filters + badge, quick chips, group headers, card rows
(title/badges/expand/done, progress bar %, category·weight, count/total
stepper + Max), filters sheet selects/chips, detail sheet (progress, counter,
pills, warnings, quick actions, How to Complete, sub-checklist + sub-items,
Tips, Related Trophies, Priority Tag, Personal Note), drone matrix,
shooting venues/courses/tiers, WAiNK categories/steppers.

## Trophy (`TrophiesView`)
Summary, roadmap stages, grade-filter boxes, search/Filters, quick chips,
list header (row anatomy + all badges), per-row (grade/category/stage/
hidden/missable), empty state, filters sheet (category, sort, toggles, show),
detail sheet (status, Platinum auto-unlock, earned date, masked/Reveal,
description, badges, missable warning, known bug, How to Unlock, Walkthrough,
sub-checklist, tips, linked Map/checklist, personal note, sources).

## Sweep (`CountySweepView`)
Header progress, Coach strip, Next stop (Mark done/Map/badges), filters
(search/category/Hide done/Platinum only), per-county header
(found/total/remaining/%/expand), item rows (type/region/badges + tick/map),
Show more, loading/empty states.

## County Spotlight (`CountySpotlightView`, `DailySpotlightCard`)
Tab intro ?, per-county mapped-items ? in expanded card, Home daily
spotlight ?; county map (headline/buckets/%/left overlays), type filter chips,
item rows (tap = Map), Map/Sweep/Share buttons.

## Map (`MapView`)
Filters ?, View ?, zoom/fullscreen/pinch/cluster ?, credit (CC BY),
loading, add-pin/measure banner; filter drawer (search, county, counts,
Hide found/Show all/Hide all, Platinum preset, suggested places, group rows,
category rows icon/name/found-total/switch/Only, Favourites only); View sheet
(found Dim/Tick/Hide, group nearby, labels, map style, tools, attribution,
reset ? beside button only); pin card (icon, name/category/county, Approximate/
Legacy/Exact/Your-pin/n-of-total badges, description, Mark found/favourite/
prev-next, checklist/trophy/delete row); custom pin form.

## Guides / Saves (`GuidesView`, `MissablesView`)
Guide tabs, Saved filter, Reference cards, chapter rows (phase/hours/steps/
bookmark), Community cards (confidence/sources), reader sheet (summary,
warnings, Steps, Tips, linked pills); 15-slot save plan + slot rows,
missable filter chips, entry header, What/When/How wells, dispute box,
recoverable line, linked pills.

## Settings / Cloud (`SettingsView`, `CloudSyncCard`)
Section headers; toggles (Platinum focus, Coach, auto-sync, spoiler-free,
compact, celebrations, sound, high contrast, reduced transparency); theme,
text size, Undo, replay tour, Legal, Test Sound, Sync Trophies; backup badge,
export/import/print, clear map cache, reset options (? beside each), version
line, creator links; cloud status badge (per-state), sign-in/out, Sync Now,
delete cloud save (? beside initial button), error message.

## Legal (`LegalView`), Journal (`JournalView`), Shell/Search
Legal: header, version, every section (disclaimer, attributions, privacy,
deletion, terms, accessibility). Journal: tabs, New Entry + fields, entries,
history rows, dual rows, saved guides. AppShell: header ? (screen/search/menu/
VI/all 7 tabs), menu per-section/group ?, menu stats, Quick Controls, cloud
footer, sync-error/guest notices. SearchModal: header, Recent, examples,
no-matches, per-section ? (trophies/checklist/locations/guides/saves/sources).
