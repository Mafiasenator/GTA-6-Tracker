# Archived legacy pin datasets

`collectiblePins.ts` and `remainingPins.ts` are the pre-GTA6Help legacy pin
datasets. They are not imported by the app (the live map uses
`src/data/gta6helpPins.ts`, 14,159 pins) and are kept only as regeneration
input for `scripts/import-gta6help.mjs`, which reads them from this folder.
