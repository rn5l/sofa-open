---
id: 2026-12-22-pebble-beach-rework
status: review # backlog | active | review | done
owner: Antigravity
areas: [tools, golf-core, web]
touches: [tools/import_pebble_beach_dem.py, tools/refine_pebble_beach_course.py, packages/golf-core/src/types/golf.ts, packages/golf-core/src/course/pebble-beach.course.json, packages/golf-core/src/course/pebble-beach.heightmap.json, packages/golf-core/src/course/dortmundCourse.ts, packages/golf-core/test/precision.ts, apps/web/public/pebble-beach/course_satellite.jpg, apps/web/public/pebble-beach/course_sketch.jpg, apps/web/src/scene/CourseBuilder.ts, apps/web/src/scene/SceneryAssets.ts, apps/web/src/scene/CourseArchitecture.ts, apps/web/src/editors/courseEditor.ts, CHANGELOG.md]
depends_on: []
---

# Pebble Beach Golf Links — Neuaufbau (Layout, USGS-Höhendaten, Küsten-Assets & Editor-Overlay)

## Ziel & Motivation
Die bisherige Umsetzung von `pebble-beach` ist stark ungenau (verdrehte/erfundene Bahnen, keine realen Höhendaten, kein Satellitenbild im Editor, minimale Platzhalter-Vegetation und -Gebäude). Mit den neuen Referenzbildern in `design_goal/Pebble Beach/`, der offiziellen Scorekarte und echten USGS-3DEP-Höhendaten soll Pebble Beach vollständig, maßstabsgetreu und visuell authentisch neu aufgebaut werden.

## Scope / Nicht-Scope
- **Im Scope:**
  - Echte USGS-3DEP-Höhendaten (`3DEPElevation/ImageServer`) exakt auf `course_pebble_beach2.png` kalibrieren und als `pred2d-varint` `pebble-beach.heightmap.json` speichern.
  - Komprimiertes Satellitenbild + illustrierte Übersichtskarte in `apps/web/public/pebble-beach/` als `referenceOverlays` für den Kurs-Editor einbinden.
  - Alle 18 Bahnen (Par 72, Blau 6.817 yds / Rot 5.210 yds laut `score_card.jpg`), Küstenlinie, Strände, Wege/17-Mile Drive, Waldflächen, Bunker, Grüns und Abschläge über `tools/refine_pebble_beach_course.py` exakt nach Satellitenbild nachzeichnen und visuell prüfen.
  - Neue/verbesserte Küsten-Assets: authentische windgepeitschte Monterey-Zypressen, geschichtete Steilküsten + Sandbuchten + Küstenschaum/Pescadero Rocks, überarbeitete Lodge, Beach-Club-Pier, 18.-Grün-Seawall und Küstenhäuser (TV-Performance-tauglich).
  - Tests in `packages/golf-core/test/precision.ts` (Heightmap, Küste/Ozean, Abschlag-Ebenheit, 18-Loch-Checks) sowie Web-/Receiver-Builds und Browser-Sichtprüfung.
- **Nicht im Scope:**
  - Änderungen am Cast-Protokoll (`contracts/cast-game-protocol.md`) oder an der Flutter-App (`apps/mobile`).
  - Änderungen an `dortmund` oder `castrop`.

## Schnittstellen & Protokoll
- Keine Änderungen an `contracts/cast-game-protocol.md` oder `contracts/swing-v*.schema.json`.
- Optionale Struktur-Typen (`pier`, `sea_rock`, `villa`) oder Erweiterung bestehender `StructureEntity.kind`-Werte in `packages/golf-core/src/types/golf.ts` falls sinnvoll.

## Arbeitsschritte
- [x] USGS-3DEP-GeoTIFF herunterladen und exakt auf `course_pebble_beach2.png` einpassen (`tools/import_pebble_beach_dem.py`)
- [x] `course_satellite.jpg` & `course_sketch.jpg` in `apps/web/public/pebble-beach/` ablegen und als `referenceOverlays` einbinden
- [x] Alle 18 Bahnen, Küste, Strände, Wege, Waldflächen, Bäume und Bauwerke per `tools/refine_pebble_beach_course.py` nachzeichnen und per Overlay-Bildabgleich prüfen
- [x] Küsten-Vegetation (Monterey-Zypresse), Klippen/Strand/Brandung/Pescadero Rocks und Gebäude (Lodge, Pier, Seawall, Küstenhäuser) umsetzen
- [x] `precision.ts`, `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build` und Browser-Screenshots prüfen
- [x] `CHANGELOG.md` ergänzen, Plan nach `plans/review/` verschieben und committen

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [x] `npm run test:golf`
  - [x] `npm run build`
  - [x] `RECEIVER_ONLY=1 npm run build`
- Manuell:
  - [x] Overlay-Bildabgleich aller 18 Bahnen auf `course_pebble_beach2.png`
  - [x] Browser-Sichtprüfung (`course-editor.html` + `play.html?course=pebble-beach&hole=6|7|18`)
  - [ ] TV-Cast-Abnahme nach Push auf `main`

## Übergabe-Notizen
- Referenzen: `design_goal/Pebble Beach/course_pebble_beach2.png` (2532×1782), `course_pebble_beach_sketch.jpg` (3000×2316), `pebble-beach-course-map.avif`, `score_card.jpg`, `refrence_image.jpeg`, `refrence_image2.jpg`.
