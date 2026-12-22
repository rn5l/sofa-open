---
id: 2026-12-22-path-network-3d
status: review
owner: Antigravity
areas: [web]
touches: [apps/web/src/scene/PathNetwork.ts, apps/web/src/scene/CourseBuilder.ts, CHANGELOG.md]
depends_on: []
---

# Glatte, strukturierte & querbegradigte 3D-Wege/Straßen (kursübergreifend)

## Ziel & Motivation
Bisher wurden Straßen und Cart-Paths in `CourseBuilder.ts` über `bakeDeepRoughMap()` direkt in eine niedrig aufgelöste Textur (`1024×1024` TV / `2048×2048` Desktop über den gesamten Platz) gemalt:
1. Dadurch entstanden pixelige, verwaschene Kanten ohne echte Struktur/Textur.
2. Da sie roh auf den DEM-Hang projiziert wurden, kippten Wege an Steilhängen (z. B. **Castrop Loch C1** hinter dem Abschlag) extrem schief zur Seite.

## Arbeitsschritte
- [x] Neues Modul `apps/web/src/scene/PathNetwork.ts`:
  - Prozedurale, kachelbare Canvas-Texturen mit Anisotropie (Asphalt mit Mittelstreifen für `>= 6,5 m`, Asphalt ohne Mittelstreifen für `5,2–6,49 m`, heller Kies-/Beton-Cart-Path für `< 5,2 m`)
  - Catmull-Rom-Kurvenglättung, runde Endkappen, dezente Straßenkrone (`+0,035 m` Asphalt / `+0,015 m` Kies)
  - Automatische Querneigungs-Begrenzung (`max. 4,5 %` bzw. `~2,6°`), längsseitige Glättung + `sampleRenderedHeight()`-Schutz gegen Durchstiche/Z-Fighting
  - Sanfte begrünte Böschung/Schulter (`skirt`) bis ins umliegende Gelände, damit erhöhte Talränder natürlich ins Terrain übergehen
  - Maximal 4 Draw Calls gesamt (TV-Budget-konform)
- [x] In `apps/web/src/scene/CourseBuilder.ts` integriert & alte `deepRoughMap`-Wege-Malerei inkl. Shader-Zeilen entfernt (Textur schrumpft wieder auf `512×256` TV / `1024×512` Desktop)
- [x] Verifikation: `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build`
- [x] Live-Browser-Prüfung auf **Castrop C1** (`hole=19`), **Pebble Beach** (`hole=1`, `hole=16`) und **Sylt** (`hole=1`) (`0` Konsolenfehler, scharfe Kanten, Textur, begradigte Straßen)
- [x] `CHANGELOG.md`, Plan → `plans/review/`, fokussierter Commit

## Übergabe-Notizen
- **Normalen-Winding:** `pushQuad` auf `a, c, b, b, c, d` gesetzt, damit die Flächennormalen exakt nach oben (`+Y`) zeigen.
- **Bundle & TV-Budget:** `RECEIVER_ONLY=1` schrumpfte leicht (`1.144,29 → 1.139,87 kB` gzip); max. 4 Draw Calls für alle Straßen/Wege eines Kurses.
- **Offen für Review:** Echte TV-Cast-Sichtprüfung auf dem Fernseher nach Push auf `main`.
