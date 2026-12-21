---
id: 2026-12-21-castrop-dgm1-hoehendaten
status: review
owner: Antigravity
areas: [tools, golf-core, web]
touches: [tools/import_dgm1.py, tools/dgm1/castrop.gcp.json, packages/golf-core/src/types/golf.ts, packages/golf-core/src/course/dortmund.heightmap.json, packages/golf-core/src/course/castrop.heightmap.json, packages/golf-core/src/course/dortmundCourse.ts, packages/golf-core/test/precision.ts, CHANGELOG.md]
depends_on: [2026-12-21-nrw-dgm1-hoehendaten]
---

# Geobasis NRW DGM1 Höhendaten für Golfclub Castrop-Rauxel (27 Loch)

## Ziel & Motivation
Die 6 vom Nutzer in TIM-online NRW markierten Passpunkte (Gebäude, Straßenkreuzung und Barbach-Querungen, `85,8 m` bis `130,2 m ü. NHN`) auf `course_satellite.png` exakt einmessen, über `tools/import_dgm1.py` die amtlichen NRW-DGM1-Kacheln herunterladen und resampeln, visuell gegen die realen Täler/Hänge prüfen und als `castrop.heightmap.json` in `golf-core` aktivieren (unter Ablösung der 6 groben Platzhalter-`elevationNodes`). Um die Bundle-Größe klein zu halten, werden beide Heightmaps verlustfrei (1 cm Auflösung) per `pred2d-varint` kodiert.

## Scope / Nicht-Scope
- **Im Scope:** `base_elev`-Fix & `pred2d-varint`-Kompression in `tools/import_dgm1.py`, `encoding` in `golf.ts`, Decoder in `dortmundCourse.ts`, `tools/dgm1/castrop.gcp.json`, `castrop.heightmap.json` & neu exportierte `dortmund.heightmap.json`, DGM1-Check in `precision.ts`, visuelles Kontroll-PNG und Verifikation.
- **Nicht im Scope:** Änderungen an `castrop.course.json`, Pebble-Beach-Höhendaten, UI-/Shader-Änderungen.

## Schnittstellen & Protokoll
- Keine Änderungen an `contracts/cast-game-protocol.md` oder `contracts/swing-v*.schema.json`.
- Optionales Feld `encoding?: 'u16' | 'pred2d-varint'` in `TerrainHeightmap` (`packages/golf-core/src/types/golf.ts`).

## Arbeitsschritte
- [x] Plan anlegen und `tools/import_dgm1.py` für `baseElevation != 0` korrigieren
- [x] Exakte Pixel-Koordinaten der 6 Passpunkte über Zoom-Crops (`tools/dgm1/out/castrop_gcp_crops.png`) auf `course_satellite.png` ablesen
- [x] `tools/dgm1/castrop.gcp.json` erstellen, `import_dgm1.py` ausführen, RMSE & `castrop_overlay.png` prüfen
- [x] `castrop.heightmap.json` in `dortmundCourse.ts` aktivieren (`elevationNodes: []`) und `precision.ts` ergänzen
- [x] `pred2d-varint`-Kompression (1 cm, 2D-Prädiktor + Zigzag-LEB128-Varint) in `golf.ts`, `import_dgm1.py` und `dortmundCourse.ts` einbauen und beide Heightmaps neu exportieren
- [x] Verifikation (`py_compile`, `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, danach `npm run build` inkl. `course-editor.html`)
- [x] `CHANGELOG.md` ergänzen, Plan nach `plans/review/` verschieben und committen

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [x] `python3 -m py_compile tools/import_dgm1.py`
  - [x] `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Abweichung, Dortmund- & Castrop-DGM1-Checks, 6 Webtests)
  - [x] `RECEIVER_ONLY=1 npm run build` (`play-CSI30GSx.js`: `1.907,96 kB` / `675,39 kB` gzip)
  - [x] `npm run build` (`ProceduralPBRTextures-BJmecXfS.js`: `598,86 kB` gzip; alle 4 HTML-Seiten inkl. `course-editor.html` in `apps/web/dist/`)
- Manuell:
  - [x] Visuelle Kontrolle `tools/dgm1/out/castrop_overlay.png`
  - [ ] TV-Sichtprüfung auf echtem Chromecast/OLED-TV

## Übergabe-Notizen
- 9 automatisch geladene & gecachte NRW-DGM1-Kacheln (`dl-zero-de/2.0`, Stand 2025): `384_5709`, `384_5710`, `384_5711`, `385_5709`, `385_5710`, `385_5711`, `386_5709`, `386_5710`, `386_5711`.
- Höhencheck der 6 TIM-online-Referenzpunkte gegen Roh-DGM1:
  - `sw-industrial`: `130.18 m` vs. `130.20 m` (`-0.02 m`)
  - `west-building`: `119.27 m` vs. `119.30 m` (`-0.03 m`)
  - `clubhouse`: `120.49 m` vs. `120.50 m` (`-0.01 m`)
  - `crossroads`: `124.43 m` vs. `124.50 m` (`-0.07 m`)
  - `north-bridge`: `128.17 m` vs. `128.20 m` (`-0.03 m`)
  - `se-barbach`: `85.72 m` vs. `85.80 m` (`-0.08 m`)
- Transformationsfit (`similarity`): `scale = 0.96588`, `rotationDeg = 0.002°`, `origin(0,0) = E 385092.58, N 5710635.01`, `RMSE = 0.273 m`.
- Reales Castrop-Relief (`bounds`): `min = 79.55 m`, `max = 139.16 m`, `span = 59.61 m`, `refElevationNhn = 116.10 m ü. NHN` (A Barbachtal: `84.8–129.6 m` / `44.8 m`, B Frohlinde: `83.0–126.1 m` / `43.0 m`, C Wollental: `94.3–129.3 m` / `35.0 m`).
- Kompressionsergebnis (`pred2d-varint`, `scaleY = 0.01 m`):
  - `dortmund.heightmap.json` (`681×391`, 2 m): `json = 347.0 KB`, `zlib = 100.9 KB` (vorher `693.7 KB` / `417.5 KB`)
  - `castrop.heightmap.json` (`731×577`, 3 m): `json = 549.7 KB`, `zlib = 228.5 KB` (vorher `1,098.7 KB` / `786.4 KB`)
  - Receiver-Bundle gzip: von `1,592.98 kB` auf `675.39 kB` reduziert (sogar kleiner als vorher mit Dortmund allein: `755.46 kB`).
- Hinweis für `castrop_overlay.png`: Im Hintergrund ist die sehr tiefe Barbach-Schlucht im Norden/Osten und die Wollental-Senke im Südwesten klar erkennbar; die 6 rot markierten Referenzpunkte sitzen deckungsgleich auf Kreuzung, Gebäuden, Barbach-Querungen und Gewerbehalle.
