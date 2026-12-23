---
id: 2026-12-23-pebble-beach-tv-perf
status: review
owner: Antigravity
areas: [web]
touches: [apps/web/src/scene/CourseBuilder.ts, apps/web/src/scene/PathNetwork.ts, CHANGELOG.md]
depends_on: [2026-12-22-path-network-3d, 2026-12-22-pebble-beach-polish-env]
---

# Pebble Beach TV/Medium-Performance (Coastal-Albedo-Baking, Paths & Ozean)

## Ziel & Motivation
Messung im Modus `TV/MEDIUM` (`554×1080`) zeigte identische `draws`/`tris` (`70–93` / `101k–112k`), aber eine **~6×–10× höhere Fragment-Shader-Last** auf Pebble Beach:
1. `!hasCoastalCliffs` deaktivierte das komplette Terrain-Albedo-Baking (`~52` Hash-Auswertungen pro Pixel pro Frame statt `2` Textur-Lookups!).
2. `PathNetwork.ts` lief auf `medium` im Desktop-PBR-Pfad (`stepM = 2,6 m`, `MeshStandardMaterial`, `DoubleSide`, `anisotropy: 8`).
3. Der `4800×4800`-Ozean-Shader rechnete `4` Wellen auch unter verdeckten Land-Pixeln.

## Arbeitsschritte
- [x] `coastalSlopeCache` (`512×384` `DataTexture` mit normierter Höhe in `R` und Steigung in `G`) in `CourseBuilder.ts` einmal pro Küstenkurs erzeugen und im `bakeAlbedoTarget` auswerten → **vollständiges Albedo-Baking auch für Pebble Beach**
- [x] `buildCoursePaths` in `CourseBuilder.ts` mit `tv: this.quality !== 'high'` aufrufen & `THREE.FrontSide` in `PathNetwork.ts` aktivieren
- [x] Ozean in `CourseBuilder.ts` mit `renderOrder = 2` (Early-Z hinter Terrain) und leichterem 2-Wellen-Shader auf `medium`/`tv` versehen
- [x] Verifikation: `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build`
- [x] Live-Browser-Vergleich: `#bench-stats` + Screenshots auf Pebble Beach H1, H7, H16, H18 und Castrop C1 (`0` Konsolenfehler, Klippen/Strände/Ozean/Wege optisch unverändert & lückenlos)
- [x] `CHANGELOG.md`, Plan → `plans/review/`, fokussierter Commit

## Übergabe-Notizen
- **TV-Gewinn:** Auf dem Mac bleiben `draws`/`tris` nahezu unverändert (FPS gedeckelt bei 60), die **Fragment-Shader-ALU pro Pixel** auf Pebble Beach sinkt jedoch drastisch (Terrain: `~52` Hashes → `2` Textur-Lookups; Ozean: `4` → `2` Wellen + Early-Z; Wege: PBR → Lambert + Backface-Culling).
- **Offen für Review:** Echter TV-Cast-FPS-Vergleich auf dem Fernseher nach Push auf `main`. Optional nächster Schritt falls nötig: größeres `spacing` (z. B. `12 m` statt `9 m`) für die `81,8 ha` Waldfläche im `medium`-Modus für schnellere Lochwechsel-Ladezeit.
