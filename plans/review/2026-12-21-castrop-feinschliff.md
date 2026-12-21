---
id: 2026-12-21-castrop-feinschliff
status: review
owner: Antigravity
areas: [tools, golf-core, web]
touches: [tools/dgm1/castrop.gcp.json, tools/refine_castrop_course.py, packages/golf-core/src/course/castrop.course.json, packages/golf-core/src/course/castrop.heightmap.json, CHANGELOG.md]
depends_on: [2026-12-21-castrop-dgm1-hoehendaten]
---

# Castrop-Rauxel Feinschliff: GCPs, Satelliten-Bahnen, Assets & Wald

## Ziel & Motivation
Auf Basis des Nutzer-Feedbacks die 6 TIM-online-Passpunkte pixelgenau nachkalibrieren, alle 27 Bahnen (Fairway-Konturen, Grüns, Bunker, Teiche) präzise an `course_satellite.png` / `course_sketch.png` anpassen, fehlende Platz-Assets (Clubhaus, Driving Range, Übungs-/Chipping-Grüns, Gut/Greenkeeper) ergänzen und den Wald anhand der realen Satelliten-Baumkronenmaske deutlich dichter und realistischer gestalten.

## Scope / Nicht-Scope
- **Im Scope:** `tools/dgm1/castrop.gcp.json`, `tools/refine_castrop_course.py`, `packages/golf-core/src/course/castrop.course.json`, `packages/golf-core/src/course/castrop.heightmap.json`, Verifikations-Overlays und Tests.
- **Nicht im Scope:** Dateien des parallelen Codex-Plans `plans/active/2026-12-21-castrop-startloch.md`.

## Schnittstellen & Protokoll
- Keine Änderungen an `contracts/cast-game-protocol.md` oder `contracts/swing-v*.schema.json`.

## Arbeitsschritte
- [x] Plan anlegen
- [x] Alle 6 TIM-online-GCPs im 10-px-Zoom-Crop nachmessen, `castrop.gcp.json` aktualisieren, Verifikations-Kontaktblatt prüfen und DGM1 neu exportieren
- [x] 3 Satelliten-Quadranten vermessen und `tools/refine_castrop_course.py` bauen (27 Bahnen, organische Fairway-/Grün-Konturen, echte Bunker & Teiche, Clubhaus/Driving-Range/Übungsgrüns/Gutshof, dichter Satelliten-Wald)
- [x] `castrop_sat_after.png` und `castrop_overlay.png` visuell prüfen und C9-Teich sowie A3-Abschlag nachjustieren
- [x] Verifikation (`py_compile`, `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, danach `npm run build` inkl. `course-editor.html`)
- [x] `CHANGELOG.md` ergänzen, Plan nach `plans/review/` verschieben und committen

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [x] `python3 -m py_compile tools/import_dgm1.py tools/refine_castrop_course.py`
  - [x] `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Abweichung, alle 27 Castrop-Bahnen, 6 Webtests)
  - [x] `RECEIVER_ONLY=1 npm run build` (`play-VU4auxPJ.js`: `1.969,81 kB` / `687,25 kB` gzip)
  - [x] `npm run build` (`ProceduralPBRTextures-CKO1XhI8.js`: `610,70 kB` gzip; alle 4 HTML-Seiten inkl. `course-editor.html` in `apps/web/dist/`)
- Manuell:
  - [x] Visuelle Kontrolle `castrop_gcp_crops_verified.png`, `castrop_sat_after.png`, `castrop_overlay.png`
  - [ ] TV-Sichtprüfung auf echtem Chromecast/OLED-TV

## Übergabe-Notizen
- **6-Punkt-GCP-Nachkalibrierung** (`similarity`): `scale = 0.97833`, `rotationDeg = -0.060°`, `origin(0,0) = E 385103.11, N 5710631.32`, **`RMSE = 1.247 m`** (vorher ~22 m Versatz bei `se-barbach` durch erste Schätzung):
  - `sw-industrial`: `1.17 m` · `west-building`: `0.43 m` · `clubhouse`: `0.73 m` · `crossroads`: `1.87 m` · `north-bridge`: `1.49 m` · `se-barbach`: `1.24 m`.
- **27 Bahnen & Assets** (`castrop.course.json`: `216.1 KB`, `maxLenErr = 0.000058 m`):
  - Organische `fairwayContours` + `green.contour` auf allen 27 Löchern, 58 echte Bunker, 4 Loch-Teiche (B3, C6, C7, C9) + `pond-a1-a9`.
  - 10 `structures`: `clubhaus`, `driving-range-haus`, `gutshof-main`, `gutshof-shed`, 4 Range-Fahnen, Ü-Grün-Fahne, Chipping-Fahne.
  - 5 `sharedZones`: `driving-range`, `uebungsgruen`, `chipping-green-east`, `practice-bunker`, `pond-a1-a9`.
- **Satelliten-Waldmaske**: `1.274` Bäume/Büsche (`deciduous`, `poplar`, `pine`, `bush`) anhand der Google-Maps-Baumkronenfarbe/Textur (cool shadow `g-b < 0.055`, `lum 0.12..0.41`, `var_l > 0.00045`), dichter Waldrand (`14 m`-Raster, `7.5..46 m` außerhalb der Bahnen) + Hintergrundwald (`28 m`-Raster).
- **DGM1-Re-Export** (`castrop.heightmap.json`, `729×573`, `pred2d-varint`, `scaleY = 0.01 m`): `raw = 408.1 KB`, `zlib = 227.0 KB`, `json = 544.4 KB`, `79.40–139.30 m ü. NHN` (`59.91 m` Spanne).
- Offene Kleinigkeit: TV-Sichtprüfung auf Performance & Walddichte (insbesondere in den engen Schneisen von A3/A4/A7 und C1–C9) sowie Abgleich der exakten Gebäudedrehung von Clubhaus/Gutshof.
