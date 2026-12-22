---
id: 2026-12-22-sylt-rework
status: review
owner: Antigravity
areas: [tools, golf-core, web]
touches: [tools/import_sylt_dem.py, tools/refine_sylt_course.py, packages/golf-core/src/course/sylt.course.json, packages/golf-core/src/course/sylt.heightmap.json, packages/golf-core/test/precision.ts, apps/web/src/scene/CourseBuilder.ts, CHANGELOG.md]
depends_on: [2026-12-22-sylt-course]
---

# Marine Golf Club Sylt — Exakte Geometrie, grünes Rough, Gras-Dünen (Deep Rough), Bäume & Höhen-Audit

## Ziel & Motivation
In den Nutzer-Screenshots aus `course-editor.html` (Satellitenbild & Apple-Vektorkarte) sowie dem Gameplay (`B8`) waren vier klare Probleme sichtbar: Overlay-Fehlausrichtung & grobe Bahnformen, karge flache braune Optik, fehlende Bäume/Sträucher/Waldgebiete sowie auffällige Höhendaten (13-m-DGM1-Versatz).

## Arbeitsschritte
- [x] Höhen-Audit (`sylt_course_1m.npy` ↔ `sylt.heightmap.json` ↔ `course_satellite.jpg` ↔ `course_sketch_apple.png`) — 13-m-Versatz behoben (`scale=0.65732`, `CE=457789.10`, `CN=6086565.88`, `sigma=0.70`)
- [x] Alle 3 `referenceOverlays` (`satellite`, `vector`, `sketch`) unabhängig & pixelgenau kalibriert
- [x] Echte organische Fairways (inkl. bachgeteiltem `A9`), Grüns, Tees, `78` Potbunker (`depth=0.92 m`), Teich + 2 Bach-Pools, 4 Übungsgrüns, Wege, Driving Range & Gebäude Loch für Loch (`B1–B9`, `A1–A9`, `0.96×–1.03×` Scorekarte) nachgebildet
- [x] Satelliten-verifizierte Wälder (`10` Zonen), `175` Einzelbäume/Sträucher (`50` Kiefern, `125` Büsche) sowie `159` überlappungsfreie `deep_rough`-Dünengürtel (Strafschlag `UNSPIELBAR · +1 Strafschlag`) ergänzt
- [x] Sylt-Optik in `CourseBuilder.ts` aufgewertet: grünes Rough (`#6b9444`/`#527834`), grasbewachsene goldene Küstendünen (`uIsSyltDunes`, lineares RGB) mit dichteren goldblonden Strandhafer-Büscheln & kontrastreichen Potbunker-Kanten
- [x] Mehrstufiger visueller Selbst-Abgleich (Quadranten-Overlays Satellit & Vektorkarte + `course-editor.html` + `play.html?course=sylt&hole=1|8|18`, 0 Konsolenfehler)
- [x] `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build`, `CHANGELOG.md` & Commit

## Übergabe-Notizen
- **Koppelzaun-Upgrade:** Segmentierter Box-Zaun durch kontinuierlichen, auf Gehrung versetzten **Sylter Koppelzaun** ersetzt (2 `InstancedMesh`-Draw-Calls, tief eingebettete konische Rundpfosten, Querriegel per `setFromUnitVectors` exakt an der 3D-Geländeneigung ausgerichtet). Geprüft an `B5` (Grünweg).
- **Runde 3 ergänzt (Durchbruch DGM1-Registrierung):** Kreuzkorrelation über 884 reale Sandbunker-Pixel deckte eine 1,32°-Drehungsabweichung (`+0,792° → -0,525°`) und 2,6 % Skala (`0,65732 → 0,64052 m/px`) auf. Mit `CENTER_E = 457790,90`, `CENTER_N = 6086562,25` liegt der Restfehler auf allen 9 geprüften Zonen bei `0–2 px` (Bunker-Score `0,041 → 0,248`). Zudem **`VERTICAL_BOOST = 1.50`** (`+50 %` Dünen-Relief, `bunker.depth = 0,65 m` auf echten vertieften DGM1-Mulden).
- **Runde 2 ergänzt:** Alle 8 Straßen/Cart-Paths pixelgenau ohne Teich-Überschnitt, 12 organische `sylt-shrub-*`-Küstenstrauchzonen (statt Hochwald), kompakte Kiefern (`8,2 m`), Post-and-Rail-Holzzaun + buschiges Umland, Wattenmeer (Ost) + Nordsee (West), Leuchtturm im Norden (`x=-110, z=-1280`) sowie helleres gelbgrünes Rough zwischen Fairway und goldenen Dünen (themenabhängig).
- **TV-Performance-Hinweis:** `166` überlappende `deep_rough`-Kacheln werden beim Laden in `deepRoughMap` eingebrannt (Pro-Frame-Kosten = 0). Die 3D-Dünengras-Büschel bleiben über `cellSize = 90` distanz-/frustum-gecullt und haben im TV-Modus ein strengeres Limit (`40` pro Zone). Holzzaun = 1 Draw Call (`PaintedParts`), Umland-Sträucher = 1 `InstancedMesh`.
- **Koordination mit `2026-12-22-pebble-beach-polish-env`:** Sauber auf `7496fa5` aufgebaut.
- **Offen für Review:** Echte TV-Cast-Sichtprüfung nach Push auf `main`.
