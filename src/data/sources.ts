/*
 * ============================================================================
 * FILE: src/data/sources.ts — Attributed GTA VI Guide & Community Sources
 * ============================================================================
 * In plain English:
 *   A central directory of the guide/community sources referenced in the
 *   tracker. Every URL here was audited on 2026-12-26 (see
 *   docs/guide-link-audit.md): only links verified live and pointing at the
 *   page their title describes are kept. Unverifiable, generic-homepage, or
 *   wrong-destination links were removed rather than guessed at.
 * ============================================================================
 */
import type { ResearchSource } from '../types';

export const RESEARCH_SOURCES: ResearchSource[] = [
  {
    id: 'powerpyx-roadmap',
    name: 'PowerPyx',
    platform: 'Guide Site',
    title: 'GTA 6 (Grand Theft Auto VI) Trophy Guide & Roadmap',
    url: 'https://www.powerpyx.com/gta-6-grand-theft-auto-vi-trophy-guide-roadmap/',
    summary: 'Trophy roadmap and difficulty/time estimates cross-checked against the tracker trophy list.',
  },
  {
    id: 'powerpyx-100',
    name: 'PowerPyx',
    platform: 'Guide Site',
    title: 'GTA 6 100% Completion Checklist & Guide',
    url: 'https://www.powerpyx.com/gta-6-100-completion-checklist-guide/',
    summary: '100% completion categories and partial-threshold requirements cross-checked against the tracker checklist.',
  },
  {
    id: 'truetrophies',
    name: 'TrueTrophies',
    platform: 'Database',
    title: 'Grand Theft Auto VI Trophies List',
    url: 'https://www.truetrophies.com/game/Grand-Theft-Auto-VI/trophies',
    summary: 'PS5 trophy list (55 trophies) and rarity tracking.',
  },
  {
    id: 'trueachievements',
    name: 'TrueAchievements',
    platform: 'Database',
    title: 'Grand Theft Auto 6 Xbox Achievements',
    url: 'https://www.trueachievements.com/news/grand-theft-auto-6-xbox-achievements',
    summary: 'Xbox achievement list coverage, cross-checked against the PS5 trophy list.',
  },
  {
    id: 'gtabase',
    name: 'GTA Base',
    platform: 'Database',
    title: 'GTA 6 100% Completion Guide & Interactive Checklist',
    url: 'https://www.gtabase.com/articles/gta-6/gta-6-100-completion-guide-interactive-checklist',
    summary: '100% completion checklist reference. Linked for reading only — no GTA Base artwork, map asset, or pin database is copied into this app.',
  },
  {
    id: 'ign',
    name: 'IGN',
    platform: 'Guide Site',
    title: 'GTA 6 100 Percent Guide (IGN Wiki)',
    url: 'https://www.ign.com/wikis/gta-6/GTA_6_100_Percent_Guide',
    summary: 'IGN wiki 100% guide, cross-referenced for completion categories.',
    accessNote: 'Exact URL corroborated via independent search citations on 2026-12-26; IGN blocks automated page fetches, so the page itself could not be read directly.',
  },
  {
    id: 'mobalytics',
    name: 'Mobalytics',
    platform: 'Guide Site',
    title: 'Grand Theft Auto 6 — All Trophies',
    url: 'https://mobalytics.gg/gamebase/guides/grand-theft-auto-6-all-trophies',
    summary: 'Per-trophy guide pages cross-checked against the tracker trophy list.',
  },
  {
    id: 'reddit-gta6',
    name: 'Reddit (r/GTA6)',
    platform: 'Reddit',
    title: 'r/GTA6 community',
    url: 'https://www.reddit.com/r/GTA6/',
    summary: 'Community discussion; player-reported details are treated as unverified until cross-checked.',
  },
  {
    id: 'reddit-unmod',
    name: 'Reddit (r/GTA6unmoderated)',
    platform: 'Reddit',
    title: 'r/GTA6unmoderated community',
    url: 'https://www.reddit.com/r/GTA6unmoderated/',
    summary: 'Community troubleshooting discussion; player-reported details are treated as unverified until cross-checked.',
  },
  {
    id: 'gtadb-org',
    name: 'gtadb.org (CC BY 4.0)',
    platform: 'Database',
    title: 'Grand Theft Auto VI Landmarks & Coordinates Dataset',
    url: 'https://map.gtadb.org/',
    summary: 'Open-license (CC BY 4.0) map tiles and landmark coordinates (github.com/rolux/gtadb.org).',
  },
  {
    id: 'gta-wiki',
    name: 'GTA Wiki',
    platform: 'Database',
    title: 'Grand Theft Auto VI',
    url: 'https://gta.fandom.com/wiki/Grand_Theft_Auto_VI',
    summary: 'Location descriptions, district boundaries, and collectible naming cross-reference.',
  },
];

export const SOURCE_MAP: Record<string, ResearchSource> = Object.fromEntries(
  RESEARCH_SOURCES.map((s) => [s.id, s])
);
