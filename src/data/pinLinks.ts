/*
 * ============================================================================
 * FILE: src/data/pinLinks.ts — Lightweight Pin Deep-Link Lookup Table
 * ============================================================================
 * Tiny O(1) dictionary mapping checklist/trophy IDs to their primary map pin
 * ID so initial views never pull the full 505-pin map dataset into boot JS.
 * ============================================================================
 */
export const CHECKLIST_PIN_ID_MAP: Record<string, string> = {
  "vaults-hit": "pin-vlt-lombank-obn",
  "bank-jobs": "pin-bnk-sm-1",
  "drone-time-trials": "pin-tf-1",
  "shooting-range": "pin-sr-griffin",
  "gang-operations": "pin-open-gang-operation-004",
  "kenton-sets": "pin-kenton-hub",
  "unique-playlists": "pin-playlist-hub",
  "meditation-spots": "pin-g6h-game-meditations-15ad2f7b-1qscfmr",
  "mini-golf": "pin-golf-king-gator",
  "waink-locations": "pin-wk-badger-tower",
  "underwater-discoveries": "pin-open-underwater-009",
  "stunts": "pin-open-stunt-jump-001",
  "cocaine-flamingos": "pin-open-cocaine-flamingo-056",
  "collectible-cards": "pin-open-collectible-card-040",
  "fenced-narcotics": "pin-g6h-game-pawn-shops-c17eea24-1bmtnpu",
  "magazines-books-comics": "pin-open-magazine-119",
  "optional-tasks": "pin-enc-pg-hub",
  "payday-loan-jobs": "pin-gtadb-l2475",
  "unique-races": "pin-gtadb-l590",
  "styles-discovered": "pin-gtadb-l2099",
  "weapons-found": "pin-gtadb-l1091"
};

export const TROPHY_PIN_ID_MAP: Record<string, string> = {
  "little-boxes": "pin-open-garage-002",
  "lets-go-bowling": "pin-open-gang-operation-004",
  "the-truth-is-out-there": "pin-sec-ufo",
  "challenging-tank": "pin-sec-tank",
  "catch-me-if-you-can": "pin-sec-vcia",
  "in-the-beginning": "pin-sec-ocean-view",
  "bad-luck-i-guess": "pin-sec-bad-luck",
  "capital-offense": "pin-sec-sunrise",
  "sneakthief": "pin-sec-richardson",
  "this-was-no-boat-accident": "pin-kenton-hub",
  "positive-mental-attitude": "pin-g6h-game-meditations-15ad2f7b-1qscfmr"
};

export function findPinIdForChecklist(checklistId: string): string | undefined {
  // hasOwn guard: plain-object lookup would leak Object.prototype members
  // ('__proto__', 'constructor', 'toString', ...) as non-string "ids".
  return Object.hasOwn(CHECKLIST_PIN_ID_MAP, checklistId)
    ? CHECKLIST_PIN_ID_MAP[checklistId]
    : undefined;
}

export function findPinIdForTrophy(trophyId: string): string | undefined {
  return Object.hasOwn(TROPHY_PIN_ID_MAP, trophyId)
    ? TROPHY_PIN_ID_MAP[trophyId]
    : undefined;
}
