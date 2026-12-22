---
id: 2026-12-22-sylt-course
status: review # backlog | active | review | done
owner: Antigravity
areas: [tools, golf-core, web]
touches: [tools/import_sylt_dem.py, tools/refine_sylt_course.py, packages/golf-core/src/types/golf.ts, packages/golf-core/src/course/sylt.course.json, packages/golf-core/src/course/sylt.heightmap.json, packages/golf-core/src/course/dortmundCourse.ts, packages/golf-core/test/precision.ts, apps/web/public/sylt/course_satellite.jpg, apps/web/public/sylt/course_overview_sketch.jpg, apps/web/public/sylt/course_sketch_apple.jpg, apps/web/src/scene/CourseArchitecture.ts, apps/web/src/scene/CourseBuilder.ts, apps/web/src/scene/themes.ts, apps/web/src/main.ts, apps/web/public/golf-cast.js, CHANGELOG.md]
depends_on: []
---

# Marine Golf Club Sylt (18 Loch, Par 73) — Neuer Links-Course, LVermGeo-SH-DGM1 & Sylt-Assets

## Ziel & Motivation
Der Marine Golf Club Sylt e.G. (Tinnum/Flughafen Sylt, 18-Loch-Links-Course, Par 73) soll als neuer, voll spielbarer und editierbarer Kurs analog zu Castrop-Rauxel und Pebble Beach umgesetzt werden — mit amtlichen **1-m-DGM1-Höhendaten** des LVermGeo Schleswig-Holstein (`CC BY 4.0`), Satelliten-/Skizzen-Overlays für den Platz-Editor, präzisen Fairways/Grüns/Potbunkern/Teichen und authentischen Sylt-Architektur-Assets (rundes Holz-Clubhaus mit Zinkdach, Laterne & Strandkörben, Schutzhütten, Flughafen-Hangar, Küsten-Leuchtturm).

## Scope / Nicht-Scope
- **Im Scope:**
  - LVermGeo-SH-DGM1-Kacheln (`dgm1_32_456..458_6084..6086`, Stand 2024) laden, auf `course_satellite_apple.png` registrieren und als `pred2d-varint` `sylt.heightmap.json` exportieren.
  - Web-optimierte Referenzkarten (`course_satellite.jpg`, `course_overview_sketch.jpg`, `course_sketch_apple.jpg`) in `apps/web/public/sylt/` als `referenceOverlays`.
  - Alle 18 Bahnen (`B1–B9`, `A1–A9`, Par 73, Gelb `5.870 m` / Rot `5.068 m` laut `scorekarte.png`), Driving Range, Putting-/Chipping-Grün, großen Links-Teich, Bachlauf, Wege, Dünen-Heideflächen und alle ~77 Potbunker über `tools/refine_sylt_course.py` exakt aus den Referenzkarten erzeugen und per `--inspect`-Overlay prüfen.
  - Neue Ein-Draw-Call-Assets in `CourseArchitecture.ts`: `sylt_clubhouse` (rundes/achteckiges Holz-Clubhaus mit Zinkdach, Dachlaterne & blau-weißen Strandkörben), `sylt_shelter` (Schutzhütten), `sylt_hangar` (Fliegerhorsthalle südlich des Platzes), `lighthouse` (rot-weißer Sylter Leuchtturm auf dem fernen Dünenhorizont).
  - Dünen-Links-Optik (goldenes Strandhafer-/Heide-Rough in `CourseBuilder.ts`, tief eingegrabene Potbunker, dunkler Links-Teich, ferner Nordsee-Horizont).
  - Integration in `dortmundCourse.ts`, `main.ts`, `precision.ts`, `golf-cast.js` (Anzeigename) + Verifikation & Browser-Sichtprüfung.
- **Nicht im Scope:**
  - Änderungen an `contracts/cast-game-protocol.md` oder an der Flutter-App (`apps/mobile`).
  - Änderungen an `dortmund`, `castrop` oder `pebble-beach`.

## Schnittstellen & Protokoll
- Keine Protokolländerung; nur neuer Anzeigename für `'sylt'` in `golf-cast.js` und Freigabe in `playableCourse`.
- Neue optionale `StructureEntity.kind`-Werte: `'sylt_clubhouse' | 'sylt_shelter' | 'sylt_hangar' | 'lighthouse'`.

## Arbeitsschritte
- [x] LVermGeo-SH-DGM1-Kacheln laden & `tools/import_sylt_dem.py` → `sylt.heightmap.json`
- [x] Referenzbilder nach `apps/web/public/sylt/` konvertieren & als `referenceOverlays` einbinden
- [x] `tools/refine_sylt_course.py` schreiben (alle 18 Bahnen `B1–B9`, `A1–A9`, Bunker, Teich, Bach, Wege, Wald/Dünen, Bauwerke) & per `--inspect` prüfen
- [x] Neue Assets (`sylt_clubhouse`, `sylt_shelter`, `sylt_hangar`, `lighthouse`) + Dünen-Links-Terrainfarben in `CourseArchitecture.ts` & `CourseBuilder.ts` umsetzen
- [x] `dortmundCourse.ts`, `main.ts`, `golf-cast.js`, `precision.ts` anbinden, `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build` & Browser-Sichtprüfung
- [x] `CHANGELOG.md` ergänzen, Plan nach `plans/review/` verschieben & committen

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [x] `npm run test:golf`
  - [x] `npm run build`
  - [x] `RECEIVER_ONLY=1 npm run build`
- Manuell:
  - [x] Overlay-Bildabgleich aller 18 Bahnen auf `course_satellite_apple.png` & `course_sketch_apple.png`
  - [x] Browser-Sichtprüfung (`course-editor.html` + `play.html?course=sylt&hole=1|10|18`)
  - [ ] TV-Cast-Abnahme nach Push auf `main`

## Übergabe-Notizen
- Referenzen: `design_goal/Marine Golf Club Sylt/` (`course_satellite_apple.png`, `course_overview_sketch.png`, `course_sketch_apple.png`, `scorekarte.png`, `reference_image.jpg`–`3.jpg`).
- Lizenz der Höhendaten: `© GeoBasis-DE/LVermGeo SH/CC BY 4.0` (Stand 2024).
