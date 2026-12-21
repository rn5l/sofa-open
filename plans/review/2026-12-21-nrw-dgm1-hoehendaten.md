---
id: 2026-12-21-nrw-dgm1-hoehendaten
status: review
owner: Antigravity
areas: [tools, golf-core, web]
touches: [.gitignore, tools/import_dgm1.py, tools/dgm1/dortmund.gcp.json, packages/golf-core/src/types/golf.ts, packages/golf-core/src/course/dortmund.heightmap.json, packages/golf-core/src/course/dortmundCourse.ts, packages/golf-core/test/precision.ts, CHANGELOG.md]
depends_on: []
---

# Geobasis NRW DGM1 Höhendaten-Pipeline & Integration (Dortmund)

## Ziel & Motivation
Ein wiederverwendbares Offline-Tool `tools/import_dgm1.py` erstellen, das amtliche DGM1-GeoTIFF-Kacheln (1 m Raster, `EPSG:25832`) von Geobasis NRW per Passpunkt-Kalibrierung (GCPs) auf das lokale Kurs-Koordinatensystem resampelt, glättet und als kompaktes Höhenraster (`*.heightmap.json`) für `golf-core` exportiert. Als erster Platz wird die **Golfrange Dortmund** mit realem Relief (Süd-Nord-Gefälle, Rennbahnböschungen) eingebunden.

## Scope / Nicht-Scope
- **Im Scope:** `tools/import_dgm1.py` (reines Python + `numpy`/`scipy`), `tools/dgm1/dortmund.gcp.json`, `dortmund.heightmap.json`, optionales `TerrainHeightmap`-Sampling in `packages/golf-core`, visuelles Kontroll-PNG und Präzisionstests.
- **Nicht im Scope:** Castrop-Rauxel- und Pebble-Beach-Höhendaten (folgen separat), Runtime-API-Fetches, TV-Shader-/HUD-Umbauten.

## Schnittstellen & Protokoll
- Keine Änderungen an `contracts/cast-game-protocol.md` oder `contracts/swing-v*.schema.json`.
- Neues optionales Feld `heightmap?: TerrainHeightmap` an `CourseDefinition` in `packages/golf-core/src/types/golf.ts`.

## Arbeitsschritte
- [x] Plan anlegen und `.gitignore` ergänzen
- [x] `tools/import_dgm1.py` und `tools/dgm1/dortmund.gcp.json` erstellen
- [x] Tool ausführen und Mapping visuell über `tools/dgm1/out/dortmund_overlay.png` verifizieren
- [x] `TerrainHeightmap` in `packages/golf-core` integrieren und Tests ergänzen
- [x] Verifikation (`npm run test:golf`, `npm run build`, `RECEIVER_ONLY=1 npm run build`, `py_compile`)
- [x] `CHANGELOG.md` ergänzen, Plan nach `plans/review/` verschieben und committen

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [x] `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Abweichung, DGM1-Test, 6 Webtests)
  - [x] `npm run build`
  - [x] `RECEIVER_ONLY=1 npm run build`
  - [x] `python3 -m py_compile tools/import_dgm1.py`
- Manuell:
  - [x] Visuelle Kontrolle `tools/dgm1/out/dortmund_overlay.png`
  - [ ] TV-Sichtprüfung auf echtem Chromecast/OLED-TV

## Übergabe-Notizen
- Automatisch ermittelte & gecachte NRW-DGM1-Kacheln (`dl-zero-de/2.0`): `dgm1_32_397_5707_1_nw_2025.tif`, `dgm1_32_397_5708_1_nw_2025.tif`, `dgm1_32_398_5707_1_nw_2025.tif`, `dgm1_32_398_5708_1_nw_2025.tif`.
- Höhencheck der 3 TIM-online-Referenzpunkte gegen Roh-DGM1: West `107.91 m` (+0.01 m), Teich `108.46 m` (-0.04 m), Ost `108.57 m` (+0.17 m).
- Transformationsfit (`similarity`): `scale = 0.94249`, `rotationDeg = 12.100°`, `origin(0,0) = E 397761.72, N 5708111.74`. Initiale manuelle Schätzung der Kurvenpunkte hatte `rotationDeg = 8.029°` / `RMSE = 10.055 m`; die Kurven-`(x, z)`-Werte von West und Ost wurden daraufhin an die realen LiDAR-Bunker, den Teich und die Rennbahnböschung feinjustiert (rechnerischer Fit-RMSE `0.003 m` bei 3 Punkten / 4 Parametern — maßgeblich ist die visuelle Deckungsgleichheit im Kontroll-PNG).
- Dortmund-Relief (`bounds`): `min = 96.47 m`, `max = 116.10 m`, `span = 19.63 m`, `refElevationNhn = 108.85 m ü. NHN`, exportiert als `681×391` (`2.0 m` Raster, `minY = -12.47 m`, `scaleY = 0.00100 m`, `raw = 520.1 KB`, `zlib = 417.5 KB`, `json = 693.7 KB`).
- Hinweis für den nächsten Schritt (Castrop-Rauxel): Nach demselben Muster eine `tools/dgm1/castrop.gcp.json` anlegen (mit 5–8 Passpunkten über A/B/C), `python3 tools/import_dgm1.py tools/dgm1/castrop.gcp.json` ausführen und im Overlay prüfen.
- Bundle-Hinweis: `dortmund.heightmap.json` wird aktuell direkt im Hauptbundle gebündelt (`ProceduralPBRTextures` 679 kB gzip, Receiver `play` 755 kB gzip). Bei weiteren Plätzen ggf. lazy nachladen.
