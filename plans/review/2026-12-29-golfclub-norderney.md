---
title: Golfclub Norderney (9-Loch Links Course, DGM1 & Küsten-Assets)
status: review
owner: antigravity
touches:
  - tools/import_norderney_dem.py
  - tools/refine_norderney_course.py
  - packages/golf-core/src/course/norderney.heightmap.json
  - packages/golf-core/src/course/norderney.course.json
  - packages/golf-core/src/course/dortmundCourse.ts
  - packages/golf-core/src/types/golf.ts
  - packages/golf-core/src/assets/assetRegistry.ts
  - packages/golf-core/test/precision.ts
  - apps/web/public/norderney/
  - apps/web/vite.config.ts
  - apps/web/src/scene/CourseArchitecture.ts
  - apps/web/src/scene/builders/PointAssetBuilder.ts
  - apps/web/src/scene/CourseBuilder.ts
---

# Golfclub Norderney

## Ziel
Den historischen 9-Loch-Links-Course **Golf-Club Norderney e.V.** (Par 36 / 18-Loch Par 72, Gelb 2.824 m / Rot 2.503 m) analog zu Morsum und Sylt anlegen — mit echten **1 m LiDAR DGM1-Höhendaten** (LGLN OpenGeoData Niedersachsen 2022, CC BY 4.0), reproduzierbarer Vektor-Pipeline, Norderney-spezifischen 3D-Assets, Registrierung im Editor/Spiel und vollständiger Verifikation.

## Aufgaben
- [x] Referenzbilder (`design_goal/Golfclub Norderney/`), 9 Bahn-Thumbnails & `golfclub-norderney.com` analysiert
- [x] Offene LGLN DGM1 GeoTIFF-Kacheln (2022, 1 m, CC BY 4.0) über STAC API geladen (`380..385`, `5951..5953`)
- [x] Exakte Sub-Meter-Registrierung & `tools/import_norderney_dem.py` → `norderney.heightmap.json`
- [x] Optimierte Referenz-Overlays in `apps/web/public/norderney/`
- [x] `tools/refine_norderney_course.py` → `norderney.course.json` (alle 9 Bahnen, Fairways, Grüns, Tees, Bunker, Teiche, Wege, Dünen, Wälder, Landmarks) + `--inspect`-Overlay
- [x] Neue Assets in `CourseArchitecture.ts`, `PointAssetBuilder.ts`, `assetRegistry.ts`, `types/golf.ts` & Norderney-Dünen/Sandanriss-Shading in `CourseBuilder.ts`
- [x] Kurs in `dortmundCourse.ts`, `vite.config.ts` & Tests in `precision.ts` registrieren
- [x] Pflicht-Gates (`npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build`)
- [x] Browser-QA (`course-editor.html?course=norderney` & `play.html?course=norderney&hole=1|5|8|9`)
- [x] `CHANGELOG.md` aktualisiert, Plan nach `plans/review/` verschoben & fokussierten Commit erstellt

## Übergabe-Notizen
- Offizielle Längen aus `thumbnail_Bahn-1_4.webp` .. `thumbnail_Bahn-9_v2.webp`: Par 36, Gelb 2.824 m, Rot 2.503 m (18-Loch 2×9 = Par 72, 5.648 m / 5.006 m).
- Großer Norderneyer Leuchtturm steht real bei `53.70923° N, 7.22963° E` (UTM32 `383151.4, 5952626.5`, world `890.55, 11.57`, DGM1 `12.56 m`). Für optimale Sichtbarkeit von Abschlag 1 steht die Landmarke leicht herangezogen auf der `8.5 m`-Düne `(760, 30)` mit `height: 68`, `radius: 6.2`, `fog = false` und `-9 m` Dünen-Sockelverlängerung.
- Offen für Review/Feinschliff:
  - Kurze visuelle Kontrolle der verlängerten Leuchtturm-Sockelansicht auf Bahn 1 (`V0`) nach dem letzten Build.
  - Echter TV-Cast-Akzeptanztest & optionales manuelles Feinjustieren einzelner Fairway-/Tee-Kanten im Kurs-Editor (`course-editor.html?course=norderney`).
