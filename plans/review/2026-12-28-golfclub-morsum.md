---
status: review
owner: antigravity
created: 2026-12-28
touches:
  - packages/golf-core/src/course/morsum.course.json
  - packages/golf-core/src/course/morsum.heightmap.json
  - packages/golf-core/src/course/dortmundCourse.ts
  - packages/golf-core/src/types/golf.ts
  - packages/golf-core/test/precision.ts
  - apps/web/public/morsum/
  - apps/web/src/scene/CourseArchitecture.ts
  - apps/web/src/scene/CourseBuilder.ts
  - apps/web/src/audio/SoundEngine.ts
  - apps/web/course-editor.html
  - apps/web/src/editors/courseEditor.ts
  - apps/web/vite.config.ts
  - tools/import_morsum_dem.py
  - tools/refine_morsum_course.py
  - CHANGELOG.md
---

# Golfclub Morsum auf Sylt (18-Loch, Par 72)

## Ziel
Den **Golfclub Morsum auf Sylt e.V.** (`https://golf-morsum.de/`, Vorlagen in `design_goal/Golfclub Morsum/`) analog zu Pebble Beach & Marine Golf Club Sylt als spielbaren 18-Loch-Platz anlegen.

## Checkliste
- [x] Referenzen in `design_goal/Golfclub Morsum/` und `golf-morsum.de` gesichtet
- [x] LVermGeo SH DGM1-Kacheln (2024, CC BY 4.0) geladen, kalibriert und `morsum.heightmap.json` erzeugt (`673×593`, `2,5 m`, `183,2 KB` zlib)
- [x] Web-optimierte Referenz-Overlays in `apps/web/public/morsum/` angelegt (`satellite`, `vector`, `sketch`)
- [x] `tools/refine_morsum_course.py` gebaut und `morsum.course.json` (18 Loch, Par 72, deutsche Namen, `distanceMen`/`distanceWomen`) inkl. `--inspect`-Overlay erstellt
- [x] Neue 3D-Assets (Reetdach-Clubhaus, Hortensien-Beete, Wildblumen-Rough, Backsteinbrücken, Felder, Küsten-Knick-Sträucher, Leuchtturm) in `CourseArchitecture.ts` & `CourseBuilder.ts` integriert
- [x] Kurs in `golf-core` registriert (`dortmundCourse.ts`, `types/golf.ts`, `precision.ts`)
- [x] 3 iterative Browser-QA-Runden in `course-editor.html` und `play.html` (`mergeGeometries()`-Fix, `distanceMen`/`distanceWomen`-Fix, freie Abschlag-Korridore, `sketch`-Abgleich, Leuchtturm-Position) — `0` Fehler, `0` fehlgeschlagene Requests
- [x] Pflicht-Gates (`npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build`)
- [x] `CHANGELOG.md` aktualisiert, Plan nach `plans/review/` verschoben
- [ ] Echter TV-Cast-Akzeptanztest auf Chromecast / Google TV (offen)

## Übergabe-Notizen
- **Leuchtturm:** In der Realität steht der Kampener Leuchtturm („Langer Christian“) weiter westlich auf Sylt; auf Wunsch des Nutzers wurde ein rot-weißer Küsten-Leuchtturm (`44 m`) als stimmungsvolle Landmarke auf der offenen Klippe hinter Grün 6 platziert (prominent sichtbar vom Abschlag Bahn 6 und über das Wattenmeer).
- **Clubhaus:** `golf-morsum.de` bestätigt, dass kein Neubau existiert — das historische weiße Friesische Reetdachhaus (mit schmiedeeisernen „A S“-Initialen) wurde als eigenes Single-Draw-Call-Asset `morsum_clubhouse` umgesetzt (inkl. Terrasse, weißen Schirmen, Strandkörben, Hortensienhecke).
- **`PaintedParts.add()`-Fix:** Konvertiert indizierte Geometrien (`Box`/`Cylinder`/`Cone`) automatisch mit `toNonIndexed()`, damit sie sich sauber mit `DodecahedronGeometry` (z. B. Hortensien) mergen lassen.
- **Bestehende fremde Arbeitsbaum-Änderungen** (`play.html`, `main.ts`, `main.css`, `avatarConfig.json`, `generated_images/`, `tools/dgm1/cache/`) wurden bewusst unberührt gelassen und nicht mitcommittet.
