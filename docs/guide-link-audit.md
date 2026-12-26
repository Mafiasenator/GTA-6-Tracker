# Guide External Link Audit — 2026-12-26

> Superseded in v1.3.2: all external guide/source links were removed from the app. This audit is retained as history only.

Scope: every external link reachable from Guides, Saves (now inside Guides),
Legal/About, checklist source chips, search source results, and the
interactive-map companion links. Each URL was fetched/read or corroborated via
independent search citations on 2026-12-26. Rule applied: keep only links
verified live **and** pointing at the page their label/title describes.
Unverifiable, generic-homepage, or wrong-destination links were removed —
never replaced with a guessed slug. No content was copied from any guide page;
this audit only checked destinations.

## Kept — verified live, destination matches title

| Link | Destination | Evidence |
|---|---|---|
| PowerPyx trophy roadmap | powerpyx.com/gta-6-grand-theft-auto-vi-trophy-guide-roadmap/ | Page fetched, title matches |
| PowerPyx 100% checklist | powerpyx.com/gta-6-100-completion-checklist-guide/ | Page fetched, title matches |
| TrueTrophies trophies | truetrophies.com/game/Grand-Theft-Auto-VI/trophies | Page fetched, title matches |
| GTA Base 100% guide | gtabase.com/articles/gta-6/gta-6-100-completion-guide-interactive-checklist | Page fetched; app title corrected to match (was "Trophies, 100% & Arcade Guides") |
| Mobalytics all trophies | mobalytics.gg/gamebase/guides/grand-theft-auto-6-all-trophies | Page fetched, title matches |
| gtadb.org map (Legal + source) | map.gtadb.org/ | Page fetched, title matches |
| GTA Wiki | gta.fandom.com/wiki/Grand_Theft_Auto_VI | Page fetched, title matches |
| GTA6Map (companion) | gta6map.io/ | Page fetched: GTA 6 interactive map |
| GTA Base hub (companion) | gtabase.com/grand-theft-auto-6/ | Page fetched: GTA 6 features guide hub |
| r/GTA6, r/GTA6unmoderated | reddit.com/r/GTA6/, reddit.com/r/GTA6unmoderated/ | Corroborated active communities; titles softened to community names (were specific claims pointing at a generic subreddit) |
| GitHub repo / issues / changelog (Legal, Settings, feedback) | github.com/nikunjsaraf-oss/GTA-6-Tracker | Own repo; feedback links prefill issue title/body/labels |
| Instagram (Settings) | instagram.com/nikunj.saraf.22/ | Owner's confirmed account |

## Kept with caveat — corroborated, page itself bot/policy-blocked

| Link | Destination | Caveat |
|---|---|---|
| IGN 100 Percent Guide | ign.com/wikis/gta-6/GTA_6_100_Percent_Guide | IGN blocks automated fetches; exact URL corroborated in independent search-result citations. Title corrected to match. Re-check manually in a browser before promotion. |

## Fixed — was wrong/generic, replaced with verified exact URL

| Link | Was | Now |
|---|---|---|
| TrueAchievements | trueachievements.com/ (homepage, titled as GTA 6 guides) | trueachievements.com/news/grand-theft-auto-6-xbox-achievements (exact page from search results) |
| MapGenie (11 companion links) | mapgenie.io/gta-6 (wrong path, 403) | mapgenie.io/grand-theft-auto-6/maps/leonida (real Leonida map path per independent coverage; MapGenie itself returns 403 to automated fetches, so re-check manually) |

## Removed — unverifiable or misleading (9 source entries)

| Removed link | Reason |
|---|---|
| psnprofiles.com/guide/26440-grand-theft-auto-vi-trophy-guide | 403 to fetches; exact guide not corroborated in search — possibly fabricated ID |
| psnprofiles.com/ (homepage) | Generic homepage titled as GTA VI trophy list |
| playstationtrophies.org/game/grand-theft-auto-6/guide/gta-6-100-completion-guide-checklist | 403; exact page not corroborated in search |
| rockpapershotgun.com/gta-6-100-percent-completion | 403; site search found no such article — likely fabricated slug |
| eurogamer.net/gta-6-trophy-achievements | 403; site search found no relevant article — likely fabricated slug |
| redbull.com/in-en/gta-6-100-percent-checklist | Domain policy-blocked; site search found nothing — unverified |
| reddit.com/r/Trophies/ | Specific trophy claims pointing at a generic subreddit; not corroborated |
| youtube.com/ (homepage) | Generic homepage titled as specific video guides |
| steamcommunity.com/ (homepage) | Generic homepage titled as specific community guides |

All `sourceIds` references to removed entries were stripped from checklist,
guides, missables, and trophies data (items left with none fall back to
r/GTA6). Legal research credits were updated to match. Source count:
20 → 11.

## Gaps / manual re-checks for the owner

- IGN and MapGenie destinations are corroborated but could not be read
  directly (bot/policy blocks). Open both once in a normal browser before
  promoting.
- Removed guide sites (PSNProfiles, PlayStationTrophies, RPS, Eurogamer,
  Red Bull) may have real GTA 6 pages under different URLs; they were removed
  rather than guessed. Add back only with a URL opened and confirmed manually.
- External sites can move/rename pages after this date; re-run this audit
  before each promotion push.
