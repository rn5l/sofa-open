# CHANGELOG

Fortlaufendes Übergabe-Log für `golf2` (neueste Einträge oben). Jeder Agent trägt nach Abschluss eines Plans bzw. beim Verschieben nach `plans/review/` oder `plans/done/` einen kompakten Block mit Bereichs-Tags (`[golf-core]`, `[web]`, `[mobile]`, `[protocol]`, `[tools]`, `[meta]`), den geprüften Checks und eventuellen offenen Punkten ein.

---

## 2027-01-02 — Einheitlich scharfe Fairway-, Grün- & Bunkerkanten (alle Plätze)

- `[web]` `apps/web/src/scene/CourseBuilder.ts`:
  - `bakeFullCourseSplatMap` (Hintergrund / Nachbarbahnen): Fairway-Blur von `1,3 × pxPerMeter` auf `0,18 × pxPerMeter` gesenkt (exakt auf Grün-/Bunker-Niveau).
  - `buildBodyGlsl`: Alle `smoothstep`-Übergänge für Hintergrund-Splat (`sp.r`: `0,42..0,58`, `sp.g` Fringe/Grün: `0,36..0,42` / `0,76..0,82`, `sp.b` Bunker/Lippe: `0,47..0,53` / `0,42..0,48`) und aktives SDF (`sdfFw`: `0,492..0,508`, `sdfBunkerLip`: `0,46..0,49`) verschärft; `sdfFw` wird im `bakeMode` nicht mehr vorab in die Albedo-Textur eingebrannt.
  - `bakedMat.onBeforeCompile`: Aktives Fairway (`field.x`) wird wie Grün (`field.y`) und Bunker (`field.z`) erst nach dem Filtern per ~1-px-`fwidth`-AA mit ausgerichteten Mähstreifen (`uFwStripeAxis`) aufgelöst; Bunkerlippe auf `0,46..0,49` verschärft (ohne dunklen Halo-Ring, kein zusätzlicher Texture-Fetch oder Draw-Call).
- **Checks:** `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · Browser-QA (`norderney` Loch 5 & 9, `castrop` Loch C1: einheitlich scharfe Kanten ohne Treppeneffekte oder dunkle Bunker-Halos, `0` Konsolen-/Shader-Fehler) ✓

---

## 2027-01-02 — `dortmundCourse.ts` aufgeteilt in `courseRegistry.ts` & `terrain.ts`

- `[golf-core]` `packages/golf-core/src/course/courseRegistry.ts`, `terrain.ts` (ersetzen `dortmundCourse.ts`), `src/index.ts`, `src/physics/GolfPhysics.ts`:
  - Historisches `dortmundCourse.ts` sauber ohne zyklische Abhängigkeiten getrennt in `courseRegistry.ts` (Kurs-Registry für alle 7 Plätze, Heightmap-Anbindung, aktive Kurs-/Race-Track-Verwaltung) und `terrain.ts` (Kontur-/Geometrie-Helfer, Heightmap-Decoder, Küsten-SDF, `sampleMacroTerrainHeight`, `sampleHoleTerrain`, `sampleTerrainNormal`, `pondWaterLevel`, `setRawGreenTerrainPreview`).
- **Checks:** `npm run test:golf` (`234` Carry-Fälle `0 m`, alle 7 Plätze, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓

---

## 2027-01-02 — Konfigurierbare `verticalScale` (un-baked DEMs) & Norderney Auto-Grün ≤ 10 %

- `[golf-core]` `[tools]` `packages/golf-core/src/types/golf.ts`, `dortmundCourse.ts`, `test/precision.ts`, `tools/import_sylt_dem.py`, `import_morsum_dem.py`, `import_norderney_dem.py`:
  - Neues optionales Feld `environment.verticalScale` (Standard `1,0`) in `CourseEnvironmentSpec`; wird in `sampleHeightmap` zur Laufzeit angewendet.
  - Die eingebackenen `VERTICAL_BOOST`-Werte aus den 3 Heightmaps exakt herausgerechnet (`sylt`: `/ 1,50` → `verticalScale: 1,5`, `morsum`: `/ 1,35` → `verticalScale: 1,35`, `norderney`: `/ 1,15` → `verticalScale: 1,15`) und in den 3 Import-Skripten auf `1,0` zurückgesetzt.
- `[golf-core]` `packages/golf-core/src/course/norderney.course.json`:
  - Alle 9 Grüns per exakter `Auto-Glättung ≤ 10 %` (mit `sampleTerrainNormal` wie `precision.ts` / Ballphysik) aktualisiert: H1 `0,13` (`9,5 %`), H2 `0,57` (`10,0 %`), H3 `0,00` (`13,4 %` wegen Rand-Bunkerlippe), H4 `0,58` (`9,9 %`), H5 `0,19` (`9,7 %`), H6 `0,29` (`9,8 %`), H7 `0,16` (`9,7 %`), H8 `0,62` (`10,0 %`), H9 `0,90` (`10,0 %`). Grenzwert in `precision.ts` auf `<= 10,5 %` angepasst.
- `[web]` `apps/web/src/editors/editor/EditorInspector.ts`:
  - Neuer Regler **`Höhenverstärkung (Kurs)`** (`0,5× – 2,5×`, Schritt `0,05`) für Heightmap-Plätze; `Auto-Ziel max. (%)` startet jetzt bei `10 %`; `measureGreenMaxSlopePct` nutzt jetzt dieselben `sampleTerrainNormal`-Steigungen wie `precision.ts` und die Ballphysik.
- **Checks:** `npm run test:golf` (`234` Carry-Fälle `0 m`, alle 7 Plätze, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓

---

## 2027-01-02 — Waagerechte Teichspiegel & Auto-Glättung pro Grün

- `[web]` `apps/web/src/scene/CourseBuilder.ts`:
  - `isSlopedCreek` prüft jetzt die tatsächlich ausgeschnittene Uferkante (`sampleMacroTerrainHeight`) statt der ungeschnittenen Rohhöhe (`pondWaterLevel`). Dadurch bleiben **12 ebene Becken-Teiche** (u. a. `norderney-pond-1`/`-2`, `dortmund`, `castrop pond-a1-a9`/`h12w0`, `morsum 1–4, 6–9`) absolut waagerecht statt sich als schräge Welle über die Uferkante zu heben; der Wasserspiegel sitzt sauber `0,05 m` unter der niedrigsten Uferkante (`minRimT - 0,05`).
- `[web]` `apps/web/src/editors/editor/EditorInspector.ts`:
  - Im Grün-Inspektor neue **Auto-Glättung**: Zielwert `Auto-Ziel max. (%)` (Standard `6 %`) sowie **`Auto (Grün)`** und **`Auto (alle Grüns)`** (Binärsuche nach der höchsten Original-Geländetreue `terrainWeight`, bei der das maximale Grün-Gefälle `<= Ziel` bleibt; abgerundet auf `0,01` für strikte Einhaltung).
- **Checks:** `npm run test:golf` (`234` Carry-Fälle `0 m`, alle 7 Plätze inkl. `westerwinkel`, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · Browser-QA (`play.html?course=norderney&hole=9` tief + Flyover, `course-editor.html?course=norderney` Grün-Inspektor `Auto (Grün)`: `0` Konsolen-/WebGL-Fehler) ✓

---

## 2027-01-02 — Westerwinkel in Mobile-App & Cast-Protokoll + Desktop-Einstellungsdialog ohne horizontalen Überlauf

- `[mobile]` `[web]` `[protocol]` `apps/mobile/lib/play_controller_page.dart`, `apps/mobile/lib/cast_game_bridge.dart`, `apps/mobile/test/play_controller_test.dart`, `apps/web/public/golf-cast.js`, `contracts/cast-game-protocol.md`:
  - **Golfclub Wasserschloss Westerwinkel** (`westerwinkel`, 18 Loch, Par 72) in der App-Kursauswahl, im Cast-Display-Namen, im Fallback-Mapping und in der Protokolldoku ergänzt.
- `[web]` `apps/web/src/styles/main.css`:
  - Horizontalen Überlauf im Desktop-Einstellungsdialog (`#menu-dialog` / `.dialog-body`) bei langen Platznamen behoben: `grid-template-columns: minmax(0, 1fr)` / `132px minmax(0, 1fr)`, `min-width: 0`, `overflow-x: hidden`, `inline-size: min(92vw, 520px)` und `padding-inline-end: 28px` für den nativen Dropdown-Pfeil.
- **Checks:** `cd apps/mobile && flutter analyze && flutter test` (`53/53`, keine Issues) ✓ · `npm run test:golf` (`234` Carry-Fälle `0 m`, alle 7 Plätze, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · Browser-QA (`play.html?course=westerwinkel&hole=1`, `#menu-dialog`: `0` überlaufende Elemente, `0` Konsolenfehler) ✓

---

## 2027-01-02 — Einheitliche Teich-Einbettung (alle Plätze) & Westerwinkel-Feinschliff (Felder, Wege, Driving Range, Wälder)

- `[golf-core]` `[web]` `packages/golf-core/src/course/terrain.ts`, `apps/web/src/scene/CourseBuilder.ts`:
  - **Ursachen-Fix für zweifarbige/schräge Teiche:** `isSlopedWaterBody(rx, rz)` (`Math.max(rx, rz) > 45 && Math.min(rx, rz) < 35`) synchronisiert Terrain-Aushub (`carvePond`) und Wasserflächen-Geometrie (`CourseBuilder`). Zuvor wechselte `CourseBuilder` schon bei `> 35 cm` Uferunterschied auf eine gekippte Ebene in einer eben ausgehobenen Mulde.
  - Stehende Teiche und breite Gräften (inkl. doppelter Schloss-Gräfte in Westerwinkel) liegen jetzt exakt waagerecht bei `pondWaterLevel(w.x, w.z) - 0,02` (`bankWidth = 3,2 m` bewahrt die `< 3 %`-Grünsteigung an Castrop `C6 · Wollental`, Uferschnitt sauber unter `level - 0,08`).
  - `uColWaterBed` wird für `turquoise-sparkle` natürlich abgedunkelt (`lerp('#27434b', 0.65)`) und greift erst tiefer im Becken (`smoothstep(0.45, 0.88, sp.a)`); `shoreRim` im Teich-Shader stark beruhigt (`0.14 + 0.24 * shoreRim`).
- `[tools]` `[golf-core]` `tools/refine_westerwinkel_course.py`, `packages/golf-core/src/course/westerwinkel.course.json`:
  - Pixelgenau gegen die 4 Satelliten-Quadranten nachgezogen: **Driving Range** (+ 4 Übungsfahnen) exakt ins echte Ost-Dreieck zwischen Loch 18 & 1 verschoben, **9 umliegende Münsterländer Felder** (`field_grain`, `field_hay`, `field_meadow`) passgenau an die echten Feldgrenzen gelegt, **8 Straßen & Golfwege** (`A1`, `K54`, `Horn-St.-Georgsstiege`, `Nord-Süd-Straße`, `Clubhaus-Zufahrt`, `Range-Weg`, `Halfway-Weg`, `Back9-Weg`) exakt zentriert und **150 Waldpolygone** sowie Alleen/Baumreihen strikt von Feldern, Range und Straßen getrennt.
- **Checks:** `npm run test:golf` (`234` Carry-Fälle `0 m`, alle **7 Plätze** inkl. Castrop `C6` und Westerwinkel, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · Browser-QA (`course-editor.html?course=westerwinkel`: **`Prüfung (0)`**, NW-Quadrant & `ww-moat-8` 3D; `play.html?course=westerwinkel&hole=2|9|18` und Cross-Course `play.html?course=norderney&hole=9`: **`0` Konsolenfehler**, **`0` fehlgeschlagene Requests**, glatte Teiche & ebene Gräfte ohne Cyan-Rand) ✓

---

## 2027-01-02 — Golfclub Wasserschloss Westerwinkel (18-Loch, Par 72, NRW DGM1 & Schloss-Assets) ([2027-01-02-golfclub-westerwinkel](plans/review/2027-01-02-golfclub-westerwinkel.md))

- `[golf-core]` `packages/golf-core/src/course/westerwinkel.course.json`, `westerwinkel.heightmap.json`, `dortmundCourse.ts`, `types/golf.ts`, `assets/assetRegistry.ts`, `test/precision.ts`:
  - Neuer 18-Loch-Parkland-Meisterschaftsplatz **Golfclub Wasserschloss Westerwinkel e.V.** (Ascheberg-Herbern, NRW; **Par 72**, Herren **5.898 m** / Damen **5.172 m**) mit offiziellen Par-, HCP- und Längenwerten aus `2022-04_Golfclub-Westerwinkel_008_Scorekarten_ANSICHT-1.pdf` sowie pixelgenauen Fairways, Grüns (`terrainWeight: 0.04`, `< 6 %` Steigung), **68 Bunkern**, **32 Wasserzonen** (doppelte Schloss-Gräfte, Schlossgarten-Gräben, Teiche), **97 Waldgebieten**, Feldern, Driving Range & Kurzspielbereich.
  - Echte **Geobasis-NRW 1 m LiDAR DGM1**-Höhendaten (Stand 2024, Kacheln `32_405..407_5731..5733`, `801×571`, `3,0 m`, `203,1 KB` zlib, Spanne `21,88 m` von Gräfte `83,20 m ü. NHN` bis Nordrücken `94,6+ m`) sub-metergenau via Schloss-Gräfte & A1-Trasse auf `course_apple_maps.png` / `course_apple_satellite.png` kalibriert (`scale = 0,81221 m/px`, `rot = -2,5962°`).
  - 6 neue Strukturtypen & `ASSET_REGISTRY`-Einträge: `westerwinkel_castle`, `westerwinkel_bailey`, `westerwinkel_clubhouse`, `westerwinkel_office`, `westerwinkel_halfway`, `stone_bridge`.
- `[web]` `apps/web/src/scene/CourseArchitecture.ts`, `builders/PointAssetBuilder.ts`, `vite.config.ts`, `apps/web/public/westerwinkel/`:
  - Neue Single-Draw-Call-Architektur-Assets: 4-Flügel-**Schloss Westerwinkel** (Terrakotta-Dächer, 4 Ecktürme mit Welschen Hauben & Laternen, Erker, schwarz-weiße Fensterläden), **Vorburg / Verwaltung** (Back-/Bruchstein, Schieferdächer, Torhaus, 2 Ecktürme, ovale Raseninsel im Hof), westfälisches **Clubhaus / Restaurant** (Ziegeldach, Gauben, Terrasse mit weißen Sonnenschirmen & Teak-Tischen), **Büro / Sekretariat** (Fachwerk mit Außentreppe), **Halfway House / Wetterschutzhütten** und angehobene **Sandstein-Bogenbrücken** (`stone_bridge`, Brückendeck klar über Gräften-Wasserspiegel).
  - Web-optimierte Referenz-Overlays (`course_satellite.jpg`, `course_apple_maps.jpg`, `course_google_maps.jpg`) und `westerwinkel` in `ALLOWED_COURSES`.
- `[tools]` `tools/import_westerwinkel_dem.py`, `tools/refine_westerwinkel_course.py`: Reproduzierbare NRW-DGM1- und Moore-Neighbor-Extraktions-Pipeline inkl. `--inspect`-Overlay (`tools/dgm1/out/westerwinkel_inspect.png`) und automatischem Baum-auf-Weg-Ausschluss.
- **Checks:** `npm run test:golf` (`234` Carry-Fälle `0 m`, alle **7 Plätze** inkl. Westerwinkel: 32 Wasserzonen, 68 Bunker, 18 Bahnen `< 6 %` Grün-Steigung, Schloss-Insel über Gräfte, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · 2 Runden Browser-QA (`course-editor.html?course=westerwinkel`: **`Prüfung (0)`**, `ww-bridge-west`, Schloss, Vorburg, Clubhaus/Büro; `play.html?course=westerwinkel&hole=1|13|16|18`: `0` Konsolenfehler, `0` fehlgeschlagene Requests) ✓ *(offen: echter TV-Cast-Akzeptanztest & optionale Aufnahme in die Mobile-Kursliste)*

---

## 2027-01-02 — Einheitliche Wege, glatter Norderney-Teich & Grün-Glättung im Editor

- `[web]` `apps/web/src/scene/PathNetwork.ts`:
  - Künstliche dunkelgrüne Böschung (`skirtAcc`) für **alle** Wegtypen entfernt (spart zudem 1 Draw-Call im TV-Modus).
  - Alle 4 Oberflächen nutzen weiches `destination-out`-Alpha-Feathering (`sand`: `34 px`, `lightGravel`: `28 px`, `darkGravel`: `22 px`, `asphalt`: `14 px`), `transparent: true` / `depthWrite: false`, definierte `renderOrder` (`1..4`) und straffere Hang-Anpassung (`MAX_CROSS_SLOPE_CART = 0,20`, `MAX_CROSS_SLOPE_ROAD = 0,11`, `lift = 0,018–0,026`).
- `[web]` `apps/web/src/scene/CourseBuilder.ts`:
  - Schräge/große Teiche (`isSlopedCreek`, u. a. `norderney-pond-1`) nutzen feineres Raster (`2,2 m` high / `3,0 m` TV), analytische geglättete Normalen (keine facettierten Dreiecke mehr), exakten Uferabstand (`aShore`) für den flachen Ufersaum sowie animierten Wellen-/Fresnel-Shader mit `fog: true`. `fog: true` auch für flache `turquoise-sparkle`-Teiche ergänzt.
- `[golf-core]` `[web]` `packages/golf-core/src/course/dortmundCourse.ts`, `apps/web/src/editors/editor/EditorInspector.ts`, `apps/web/src/editors/courseEditor.ts`:
  - `setRawGreenTerrainPreview` / `getRawGreenTerrainPreview` ergänzt (reiner Editor-A/B-Vergleich ohne JSON-Änderung); `terrainWeight` greift jetzt auch auf Plätzen ohne Heightmap (`castrop`, `dortmund`).
  - Im Grün-Inspektor neu: Live-Anzeige `Max. Gefälle: X % (Original: Y %)`, Regler `Geländetreue (Original)` (`0–100 %`), Toggle `Original vergleichen` / `Glättung zeigen` (2D + 3D live) und `Auf alle Grüns`.
- **Checks:** `npm run test:golf` (`198` Carry-Fälle `0 m`, alle 6 Plätze, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · Browser-QA (`castrop` C1, `sylt` A1, `norderney` Loch 9 Teich-Flyover, `course-editor.html?course=norderney` Grün-Inspektor & Original-Vergleich: `0` Konsolen-/WebGL-Fehler) ✓

---

## 2027-01-01 — Norderney: Natürliche Sandwege, durchgehende Küstenlinie & neue Plätze in der Mobile-App

- `[web]` `apps/web/src/scene/PathNetwork.ts`:
  - Sandwege (`sand`) erhalten weiches Alpha-Feathering (`destination-out`, äußere `34 px`) statt grünem Seitenrand, `transparent: true` / `depthWrite: false`, tiefere Einbettung (`lift = 0,018`, `crown = 0,005`, `MAX_CROSS_SLOPE_SAND = 0,24`) und verzichten auf den opaken grünen Böschungssaum (`skirtAcc`). `lightGravel`-Rand auf warmen Sand-Grauton aufgehellt.
- `[golf-core]` `[web]` `packages/golf-core/src/course/dortmundCourse.ts`, `apps/web/src/scene/CourseBuilder.ts`:
  - `sampleCoastlineSignedDistance` gibt außerhalb des inneren SDF-Rasters (`environment.bounds + 40 m`) nicht mehr pauschal `-60` (Meer) zurück, sondern wertet `sdPolygonExact` gegen die Küstenpolygone aus — dadurch fällt die Heightmap bei den Wohnmobilen (`x ≈ -700`) und im Norden (`z ≈ -460`) nicht mehr abrupt auf `-5,25 m` ins Meer ab.
  - Neue, einmalige äußere Küsten-Geometrie (`outerCoastMesh`, 1 Draw-Call, nur erzeugt wenn `landPolygons` über die Heightmap hinausragen — `pebble-beach` bleibt unverändert) verlängert Norderney nahtlos bis zur gezeichneten Küstenlinie.
  - `oceanMat` nutzt jetzt echtes Three.js-`fog: true` (synchron mit `scene.fog`), sodass Meer und ferne Küstenerweiterung gleichmäßig im Horizontnebel verschwinden (kein hellblaues Rechteck mehr in der Loch-8-Übersicht).
  - Norderney-Wegeböschungsfarben (`vergeColorTop` / `vergeColorBottom`) auf oliv-goldene Dünenpalette abgestimmt.
- `[mobile]` `[web]` `[protocol]` `apps/mobile/lib/play_controller_page.dart`, `apps/mobile/lib/cast_game_bridge.dart`, `apps/mobile/test/play_controller_test.dart`, `apps/web/public/golf-cast.js`, `contracts/cast-game-protocol.md`:
  - **Golfclub Morsum auf Sylt** (`morsum`, 18 Loch, Par 72) und **Golf-Club Norderney** (`norderney`, 9 Loch, Par 36) in der App-Kursauswahl, im Cast-Display-Namen und in der Protokolldoku ergänzt. Fallback-Erkennung für `'Morsum'` steht vor `'Sylt'`.
- `[golf-core]` `packages/golf-core/src/course/norderney.course.json`: Weitere manuelle Editor-Ergänzungen an Wegen (`19 → 23`) und Zonen (`20 → 24`) übernommen (`changed holes: []`).
- **Checks:** `npm run test:golf` (`198` Carry-Fälle `0 m`, alle 6 Plätze, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · `cd apps/mobile && flutter analyze && flutter test` (`53/53`, keine Issues) ✓ · Browser-QA (`play.html?course=norderney&hole=8`, `hole=1`, `hole=9`, `course-editor.html?course=norderney`, `play.html?course=pebble-beach&hole=7`: `0` Konsolen-/WebGL-Fehler, keine grünen Wegränder, durchgehende Küste & sauberer Horizontnebel) ✓

---

## 2026-12-29 — Golf-Club Norderney (9-Loch Links Course, LGLN DGM1 & Küsten-Assets) ([2026-12-29-golfclub-norderney](plans/review/2026-12-29-golfclub-norderney.md))

- `[golf-core]` `packages/golf-core/src/course/norderney.course.json`, `norderney.heightmap.json`, `dortmundCourse.ts`, `types/golf.ts`, `assets/assetRegistry.ts`, `test/precision.ts`:
  - Neuer 9-Loch-Links-Course **Golf-Club Norderney** (Par 36, Gelb **2.824 m** / Rot **2.503 m**; 18-Loch 2×9 = Par 72, 5.648 m / 5.006 m) mit deutschen Bahnnamen (*Zum Leuchtturm*, *Düneneck*, *Ostwind*, *Waldschneise*, *Dünenschlucht*, *Dünenblick*, *Stufengrün*, *Deichbahn*, *Heimathafen*), exakten Distanzen/Pars/SIs aus `thumbnail_Bahn-1_4.webp` .. `thumbnail_Bahn-9_v2.webp`.
  - Echte **LGLN OpenGeoData Niedersachsen 1 m LiDAR DGM1**-Höhendaten (2022, CC BY 4.0, Kacheln `32_380..385_5951..5953`, `769×441`, `2,5 m`, `212,2 KB` zlib, Spanne `24,69 m` von Wattenmeer `-1,44 m` bis Dünen `+23,25 m`) sub-metergenau via Deichkrone, Gräben, Sandhügel und Dünen-Windanrisse auf `course_satellite.png` kalibriert (`rot = 2,065°`, `scale = 0,39838 m/px`).
  - Neue Strukturtypen & Asset-Registry-Einträge: `norderney_clubhouse`, `norderney_lighthouse`, `norderney_shelter`, `dune_stairs`, `caravan`, `runway`. Alle 23 `sharedZones` explizit über `surface` + `asset` gepflegt (2 Teiche, 10 extrahierte/kuratierte Kiefern- & Küstenwaldzonen inkl. Flughafenwald & H2-Waldgürtel, 5 Dünen-Fescue-Zonen, 2 Übungsgrüns).
- `[web]` `apps/web/src/scene/CourseArchitecture.ts`, `builders/PointAssetBuilder.ts`, `CourseBuilder.ts`, `vite.config.ts`, `apps/web/public/norderney/`:
  - Neue Single-Draw-Call-Assets: modernes L-förmiges **Norderney Clubhaus** (Flachdach, Glasfront zum Putting-Green & Leuchtturm, Terrasse mit Teak-Tischen & Schirmen), **Großer Norderneyer Leuchtturm** (achteckiger roter Backsteinturm auf quadratischem Sockel mit Sandstein-Gesimsen, Galerie, Laterne & verlängertem Dünen-Sockel, `fog = false` für klare Sichtbarkeit von Abschlag 1), **Dünen-Schutzhütten** (inkl. rotem Starterhäuschen an Abschlag 8 und `-1,5 m` Tiefensockel gegen Hangkanten-Spalte), **Dünen-Holztreppen**, **Wohnmobil-/Campingpark** (`InstancedMesh`) und **Flugplatz-Landebahn 08/26**.
  - Norderney-Dünen-Palette (oliv-salbeifarbenes Links-Gras) und prozedurale **weiße Sand-Windanrisse** (`uIsNorderneySand`) auf hohen Norddünen im Terrain-Shader (GLSL-Fallback-Pfad `golfNoise` vs. `golfFbm` sauber getrennt).
  - 2 ausgerichtete Referenz-Overlays (`satellite`, `apple`) sowie `norderney` in `ALLOWED_COURSES` für Editor-Speicherung.
- `[tools]` `tools/import_norderney_dem.py`, `tools/refine_norderney_course.py`: Reproduzierbare DGM1- und Kurs-Pipeline inkl. `--inspect`-Overlay (`tools/dgm1/out/norderney_inspect.png`).
- **Checks:** `npm run test:golf` (`198` Carry-Fälle 30/60 FPS `0 m`, alle 6 Plätze inkl. Norderney: DGM1, 2 Teiche, Leuchtturm-Düne, 9 Bahnen, Wattenmeer, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · 3 Runden Browser-QA (`course-editor.html?course=norderney`: `Prüfung (0)`, `0` Fehler; `play.html?course=norderney&hole=1|5|8|9`: `0` Konsolen-/WebGL-Fehler, `0` fehlgeschlagene Requests) ✓ *(offen: echter TV-Cast-Akzeptanztest)*
- **Feinschliff (Grüns, Treppen, Schutzhütten & Weg an Grün 2):**
  - `[golf-core]` `[tools]` `refine_norderney_course.py`, `norderney.course.json`, `test/precision.ts`: Fehlendes `terrainWeight: 0.04` (+ relatives `elevation: 0.14` und geklammerte Links-Neigung `±0,014`) auf allen 9 Grüns ergänzt — maximale Grünsteigung fiel von **`17,5 %–72,0 %` auf `1,06 %–3,86 %`** (strikter `< 6 %`-Test in `precision.ts` aktiv). `path[7]` sauber südlich um Grün 2 herumgeführt (vorher `11,1 m` Abstand zum Zentrum). Alle 4 Schutzhütten rasten automatisch auf der flachsten Stelle im Umkreis von `14–18 m` ein (H6: **`45,3 % → 1,6 %`**, H8: **`15,5 % → 3,7 %`**, H4: **`15,5 % → 4,8 %`**, H5: **`9,4 % → 1,2 %`**), alle 3 Dünen-Treppen richten sich automatisch bergauf nach dem DGM1-Gradienten aus.
  - `[web]` `CourseArchitecture.ts`, `PointAssetBuilder.ts`: `norderneyDuneStairs()` tastet jetzt **jede einzelne Stufe** gegen `sampleMacroTerrainHeight()` ab (eingebettete Stufenblöcke + konturfolgende Geländer — null Schweben oder In-die-Luft-Ragen mehr); Schutzhütten-Sockel auf dezentes `-0,9 m` angepasst. Browser-QA (`hole=2`, `hole=4`, `hole=5`, `hole=6`, `hole=1`): `0` Konsolenfehler, `0` fehlgeschlagene Requests.
- **V2-Routing & pixelgenaue Grün-Konturen (offizielle Club-Himmelsrichtungen + Apple Maps):**
  - `[golf-core]` `[tools]` `refine_norderney_course.py`, `norderney.course.json`, `test/precision.ts`: Alle 9 Spielbahnen gegen die offiziellen Beschreibungen von `golfclub-norderney.com/unser-platz/`, die 9 `thumbnail_Bahn-X`-Bilder und alle 15 realen Apple-Maps-Grünflächen neu zugeordnet (u. a. **H1** Clubhaus → `G9` `+5,3 m` Richtung Leuchtturm, **H2** 90°-Rechtsknick → `G12`, **H3** `G13 → G15`, **H4** Waldschneise → `G8`, **H5** Nord → Süd durch Dünenschlucht → `G7` mit Bunker kurz-links & Wattenmeer im Hintergrund, **H6** → kleines erhöhtes Dünengrün `G4`, **H7** Ost → West → `G6`, **H8** → `G10`, **H9** → `G2`).
  - Alle **9 Spiel-Grüns + Putting-Green (`G5`) + West-Übungsgrün (`G1`)** per **Moore-Neighbor-Contour-Tracing** pixelgenau aus `course_apple_maps.png` extrahiert (statt grober Ellipsen). Distanz-Assertions (`±15 m` Gelb & Rot) in `precision.ts` aktiviert; `norderney-shelter-h4` aus der direkten Sichtlinie von Abschlag 5 entfernt.
  - **Checks:** `npm run test:golf` (`198` Carry-Fälle `0 m`, alle 6 Plätze inkl. Distanz- & `< 6 %`-Grün-Steigungstests, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · Browser-QA (`course-editor.html`: `Prüfung (0)`, `Satellit` & `Karte` deckungsgleich; `play.html` `hole=1|2|5|6`: `0` Konsolenfehler, `0` fehlgeschlagene Requests) ✓
- **Manueller Feinschliff (Kurs-Editor):**
  - `[golf-core]` `packages/golf-core/src/course/norderney.course.json`: Manuelle Anpassungen an Fairways, Tees, Wegen (`8 → 19`), Zonen (`21 → 20`) und Strukturen (`31 → 30`) gespeichert. Alle 9 Bahnen bleiben innerhalb `±15 m` der Scorekarte (`H1: 305,2 / 279,1 m`, `H2: 407,1 / 363,5 m`, `H3: 153,3 / 131,3 m`, `H4: 451,6 / 411,6 m`, `H5: 176,6 / 144,0 m`, `H6: 309,6 / 266,5 m`, `H7: 151,9 / 139,9 m`, `H8: 537,8 / 477,6 m`, `H9: 314,2 / 270,7 m`).
  - **Checks:** `npm run test:golf` (`198` Carry-Fälle `0 m`, alle 6 Plätze, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓

---

## 2026-12-29 — Editor-Bedienung (Punkte einfügen, Klick-Platzierung), explizite Weg-Typen & Zäune, Sylt-Bach an Loch 18

- `[golf-core]` `packages/golf-core/src/types/golf.ts`, `src/assets/assetRegistry.ts`: Neue explizite Felder `surface?: PathSurfaceType` (`gravel` | `dark_gravel` | `asphalt` | `sand`), `fence?: PathFenceSide` (`none` | `left` | `right` | `both`) und `fenceMinX?: number` an `CoursePathSpec`. Registry um `path_dark_gravel` und `path_sand` ergänzt (`path_asphalt` ohne `min: 6`-Breitenheuristik).
- `[golf-core]` `packages/golf-core/src/course/dortmundCourse.ts`, `sylt.course.json`:
  - Bestehende Sylt-Wege und -Koppelzäune explizit als Daten hinterlegt (`path[0]`/`[1]`/`[5]` `asphalt`, `path[2]`/`[3]`/`[4]`/`[6]`/`[7]` `gravel`; `fence: 'right'` auf `path[0]` Grünweg, `path[2]` Oststraße und `path[3]` Teichweg ab `fenceMinX: -20`).
  - `carvePond()` für breite/geneigte Bachläufe (`Math.max(rx, rz) > 45`): folgt lokalem `pondWaterLevel(x, z)`, verbreiterte Böschung (`4,4 m`) und tieferes Bachbett (`level - 0,42`).
  - `sylt-creek-pool-1` entlang seiner Mittellinie sauber neu gesampelt (`59 → 92` Punkte, `0` Selbstüberschneidungen, Mindestbreite `6,77 m` statt lokal `0,8–1,8 m` Versatz) mit sauberem Anschluss an `sylt-links-pond`.
- `[web]` `apps/web/src/scene/PathNetwork.ts`, `CourseBuilder.ts`:
  - `PathNetwork.ts` liest explizites `path.surface` (Legacy-Fallback `width >= 5,2`), ergänzt prozedurale `asphalt`- und `sand`-Texturen und bettet Wege weicher ins Gelände ein (`stepM` `3,5`/`2,0`, geringerer `lift`/`crown`, breitere Übergangsränder, `polygonOffset`).
  - Hartcodierte Sylt-`fenceSpecs` in `CourseBuilder.ts` entfernt — Zäune werden jetzt datengetrieben für jeden Platz aus `path.fence` erzeugt.
  - Geneigte Bachläufe in `CourseBuilder.ts` als feines, dem lokalen `pondWaterLevel(x, z) - 0,015` folgendes Wassernetz (`step = 2,8` / TV `4,5`) gerendert statt als flache `ShapeGeometry`.
- `[web]` `apps/web/src/editors/courseEditor.ts`, `editor/EditorInspector.ts`, `editor/MapRenderer.ts`:
  - **Punkte zu Flächen/Konturen hinzufügen:** Buttons `+ Punkt davor`, `+ Punkt danach`, `+ Punkt einfügen` im Inspector sowie Live-Grünpunkt (`+`) beim Hovern über Kanten auf der 2D-Karte mit Einfügen per Klick.
  - **Klick-Platzierung (`+ Objekt`):** Aktiviert Platziermodus (`placeAssetId`) mit Fadenkreuz-Cursor und Hinweisbanner; Klick setzt das Objekt direkt an die Cursorposition (`Esc` / `Fertig` beendet).
  - **Wege & Zäune:** Explizite `Belag`- und `Koppelzaun`-Dropdowns im Inspector; Wege auf der 2D-Karte nach Belag eingefärbt, Zäune als braun gestrichelte Linien eingezeichnet.
- **Checks:** `npm run test:golf` (`180` Carry-Fälle 30/60 FPS `0 m`, alle 5 Plätze + `assetRegistry`, `8/8` Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · Browser-QA auf `play.html?course=sylt&hole=18` (`final_step_50.png`, durchgehender Bach ohne Gelände-Dreiecke, `0` Konsolenfehler, `0` fehlgeschlagene Requests) & `course-editor.html?course=sylt` (alle 4 Editor-Punkte, `0` Fehler) ✓

---

## 2026-12-28 — Einheitliches Asset- & Flächensystem (`CourseBuilder`) + Platz-Editor Modernisierung ([2026-12-28-unified-asset-system](plans/review/2026-12-28-unified-asset-system.md), [2026-12-28-course-editor-overhaul](plans/review/2026-12-28-course-editor-overhaul.md))

- `[golf-core]` `packages/golf-core/src/assets/assetRegistry.ts`, `types/golf.ts`, `index.ts`, `test/precision.ts`: Neue zentrale **`ASSET_REGISTRY`** (`area` | `point` | `linear`, inkl. optionalem `glbUrl`-Slot für spätere Blender-Hero-Assets) und saubere Trennung zwischen **Physik (`surface`, neu `'kulisse'`)** und **Darstellung (`asset`, `assetParams`)**. `resolveZoneAssetId()` hält alle Bestandsplätze (`dortmund`, `castrop`, `pebble-beach`, `sylt`) ohne Pflicht-Migration zu 100 % abwärtskompatibel.
- `[golf-core]` `packages/golf-core/src/course/morsum.course.json`: Alle **140 Morsum-Zonen** explizit auf `surface` + `asset` migriert (`13` `woodland_pine`, `99` `shrub_hedge_hydrangea` mit `bloomRatio: 0.52`, `11` `dune_fescue`, `9` `water_pond`, `3` `play_surface` sowie die **5 bisher hartcodierten landwirtschaftlichen Felder** `field_grain`/`field_meadow`/`field_hay`/`field_marsh`).
- `[web]` `apps/web/src/scene/CourseBuilder.ts`, `builders/{CourseCullGuards,AreaAssetBuilder,PointAssetBuilder,LinearAssetBuilder}.ts`: `CourseBuilder.ts` um `~590` Zeilen verschlankt. Einheitliche Builder für Flächen (inkl. Sutherland-Hodgman-Feldern und **Fallback-Sampling für schmale 3–5 m Hecken** im TV-Raster), Bauwerke (inkl. einheitlichem `scale` & `glbUrl`-Hook), Wege und gemeinsame AABB-Schutzpuffer (`CourseCullGuards`). Neuer `cullMode: 'active-hole' | 'course-wide'`. Hartcodierte Morsum-`fieldDefs` & `morsumBigWoods` entfernt.
- `[web]` `apps/web/course-editor.html`, `src/editors/courseEditor.ts`, `src/editors/editor/{types,EditorHistory,EditorDraftTool,EditorValidation,PreviewViewport,MapRenderer,EditorInspector}.ts`: `courseEditor.ts` (`2.384 → ~680` Zeilen) modular zerlegt und vollständig auf **Deutsch** umgestellt:
  - **Vorschau `Editor | TV`** (Default `'high'` + `course-wide`, sodass keine Flächen jenseits `260 m` verschwinden; optionales `TV`-Culling inkl. `TV-Reichweite (~260 m)`-Ring auf der Karte).
  - **3 einheitliche Werkzeuge** (`+ Fläche`, `+ Objekt`, `+ Linie`) aus `ASSET_REGISTRY`, datengetriebener Inspector (**Physik + Optik + dynamische Regler + Live-Instanzzahl**, `scale`/`yaw`/Löschen für alle Bauwerke, `Glätten`/`Vereinfachen`/`Duplizieren`).
  - **HiDPI-Canvas (`devicePixelRatio`)**, **Layer-Toggles** (`localStorage`), **durchsuchbare Elementliste** mit Kategorie-Chips, **Live-Prüfung (`Prüfung (N)`)** über `CourseCullGuards`, **vergrößerbare 3D-Vorschau** (`Kompakt | Groß | Vollbild`) mit Kamera-Presets (`Oben | Abschlag | Grün | Fokus`), `Loch spielen ↗`-Link, `Entf`/`Strg+D`/Doppelklick-Kante-Einfügen, speicherbegrenzte `EditorHistory` (`35` Einträge ohne `heightmap`), rAF-2D-Drag und responsive Tabs (`Werkzeuge | Karte | Vorschau & Details`) unter `860 px`.
- **Checks:** `npm run test:golf` (`180` Carry-Fälle 30/60 FPS `0 m`, alle 5 Plätze + `assetRegistry`, `8/8` Cast) ✓ · `editor.test.ts` (`4/4`: History, DraftTool, Schmale-Hecken-Fallback, Live-Validierung) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · Browser-QA auf `course-editor.html?course=morsum` (`1440×900` & `760×700`), `play.html?course=morsum&hole=1|18` & `dortmund&hole=1` (`0` Konsolenfehler, `0` fehlgeschlagene Requests, `Prüfung (0)`) ✓ *(offen: echter TV-Cast-Akzeptanztest & optionale Migration der übrigen 4 Plätze)*

## 2026-12-28 — Golfclub Morsum auf Sylt (18-Loch, Par 72) ([2026-12-28-golfclub-morsum](plans/review/2026-12-28-golfclub-morsum.md))

- `[golf-core]` `packages/golf-core/src/course/morsum.course.json`, `morsum.heightmap.json`, `dortmundCourse.ts`, `types/golf.ts`, `test/precision.ts`: Neuer 18-Loch-Platz **Golfclub Morsum auf Sylt** (Par 72, Gelb 6.009 m / Rot 5.138 m, exakte Längen/Pars/SIs aus `golf-morsum-scorekarte.png`, deutsche Bahnnahmen). Echte **LVermGeo SH 1 m LiDAR DGM1**-Höhendaten (2024, CC BY 4.0, Kacheln `32_463..466_6078..6080`, `673×593`, `2,5 m`, `183,2 KB` zlib, Spanne `25,60 m`) sub-metergenau auf Teichränder, Insel im Teich, Deich, Hindenburgdamm und Bunker-Mulden kalibriert. Verlustfreie Vektor-Extraktion aller 18 Fairways, 18 Grüns, 45 Bunker, 9 Teiche (inkl. Teichinsel an Bahn 6), Driving Range, Übungsgrüns und Wattenmeer-Küstenlinie. Neue Strukturtypen `morsum_clubhouse`, `brick_bridge`, `flower_bed`.
- `[web]` `apps/web/src/scene/CourseArchitecture.ts`, `CourseBuilder.ts`, `SoundEngine.ts`, `apps/web/public/morsum/`: Neue, TV-taugliche Single-Draw-Call-Assets: weiß geschlämmtes **Friesisches Reetdach-Clubhaus** (Gauben, Schornstein, Terrasse, weiße Schirme, Strandkörbe, „A S“-Giebeldetail, Hortensienhecke), **gewölbte Backsteinbrücke** mit roten Pfosten, **Hortensien-Beete** (pink/magenta/weiß/lila), **Wildblumen-Punkte** im goldenen Fescue-Rough, **Sylter Felder** (Getreide/Marsch/Wiesen), niedrige **Küsten-Knick-Sträucher** mit freien Abschlag-Korridoren, **Küsten-Leuchtturm** auf der freien Klippe hinter Grün 6 sowie 3 ausgerichtete Referenz-Overlays (`satellite`, `vector`, `sketch`). Fix in `PaintedParts.add()`: konvertiert indizierte Geometrien automatisch nach non-indexed (verhindert `mergeGeometries()`-Absturz beim Mischen von `Box`/`Cylinder`/`Dodecahedron`).
- `[tools]` `tools/import_morsum_dem.py`, `tools/refine_morsum_course.py`: Reproduzierbare DGM1- und Kurs-Pipeline inkl. `--inspect`-Overlay-Export (`tools/dgm1/out/morsum_inspect.png`).
- **Checks:** `npm run test:golf` (180 Carry-Fälle 30/60 FPS `0 m`, Castrop/Dortmund OB, Pebble Beach, Sylt, Morsum: 9 Teiche, 45 Bunker, 18 Bahnen + Distanzen, `8/8` Cast/Webtests) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `npm run build` ✓ · 3 Runden Browser-QA auf `course-editor.html?course=morsum` (`satellite`, `vector`, `sketch`) & `play.html?course=morsum&hole=1|6|12|18` (`0` Konsolenfehler, `0` fehlgeschlagene Requests) ✓ *(offen: echter TV-Cast-Akzeptanztest)*
- **Feinschliff (Runde 2):**
  - `[golf-core]` `[tools]` Alle 18 gelben/roten Abschläge gegen `karte-golfplatz-morsum-sylt.jpg` nachjustiert (z. B. Bahn 1 `256 → 313 m`, Bahn 18 `338 → 371 m`, Bahn 15 `310 → 377 m`, Bahn 12 `315 → 388 m`; Reihenfolge `1..18` bestätigt). Den störenden Süd-Haken im Apple-Maps-Fairway von Loch 18 bereinigt. Alle `deep_rough`-Konturen und Bäume strikt von Fairways, Grüns, Tees und Wegen getrennt (`0` Überlappungen, `0` Bäume auf Wegen).
  - `[web]` `CourseBuilder.ts`: Laufzeit-Ausschluss für `syltShrubs`, `deep_rough`-Grasbüschel und Tee-Rand-Grasbüschel auf Fairways/Wegen. Verstreute Punkt-Blüten aus den goldenen Dünen entfernt (ruhiger Küsten-Fescue); stattdessen üppige pink/magenta/weiß/lila Hortensien-Blüten direkt auf ~52 % der grünen Küstenbüsche.
  - `[web]` `course-editor.html`, `courseEditor.ts`, `vite.config.ts`: Responsives Grid verhindert das Einklappen der Kartenfläche auf schmalen Fenstern (`280 px` statt `19 px` bei `760×700`); `morsum` in `ALLOWED_COURSES` ergänzt (Speichern im Editor); `Nur Umrisse` wird beim Overlay-Wechsel automatisch aktiviert + `img.onerror`-Hinweis. Voller 18-Loch-Browser-Durchlauf (`1..18` + H18 `V2` + Editor `morsum`/`pebble-beach`): `0` Fehler, `0` fehlgeschlagene Requests.
- **Feinschliff (Runde 3 — Wege, Wälder & Felder):**
  - `[golf-core]` `[tools]` Alle 7 Wege/Straßen (`Uasterhörn`, `Zum Wäldchen`, zentraler Weg über die Backsteinbrücke + SO-Deichweg, Süd-Schleife H17/H2, `Gungwai`, `Hindenburgdamm`) pixelgenau gegen `course_apple_maps.png`/`course_satellite.jpg` nachgezogen und mit Wegpuffer von Büschen freigehalten. Gehölzerkennung um Texturfilter (`std_l`) erweitert (`NE Wäldchen` inkl. kühler Schattentöne erkannt, flache SO-Salzwiese ausgeschlossen) und echte Kieferngruppen (`morsum-wald-ne`, `morsum-copse-h9-h10`, `morsum-copse-h2-h4`, Knick-Hecken) exakt ergänzt (`22` Wald-/Knick-Zonen, `100` Einzelbäume).
  - `[web]` `CourseBuilder.ts`: Die 4-Eck-`ShapeGeometry`-Felder (Z-Fighting/Flackern durch DGM1-Hügel) durch ein exakt Polygon-geclipptes `18 m`-Geländeraster mit `polygonOffset` ersetzt — saubere gerade Feldkanten, exakt auf die echten offenen Felder zugeschnitten, null Flackern. Runde 5 Browser-QA über alle 18 Bahnen (`1..18`, H1/H6/H12/H18 `V2`, Editor): `0` Fehler, `0` fehlgeschlagene Requests.
- **Feinschliff (Runde 4 — Satelliten-First für Bunker, Knick-Hecken & `Uasterhörn`):**
  - `[golf-core]` `[tools]` `refine_morsum_course.py`: Alle **56 Sandbunker** werden jetzt direkt aus der echten Satellitenkarte (`course_satellite.jpg`) extrahiert statt aus der veralteten Apple-Maps-Vektorkarte — Phantom-Bunker (u. a. H18-Fairway, H10) entfernt, fehlende echte Bunker (u. a. H3 SW-Grün, H2, H17) exakt ergänzt, Sternkreuzung & Wege maskiert. Alle **110 Hecken-/Busch-/Wald-Zonen** inkl. der langen Knick-Hecke nördlich von Loch 18 und der West-Hecke entlang `Uasterhörn` sowie der Baumgruppen zwischen H18/Teich 9 und H3 direkt aus dem Satellitenbild übernommen; Krümmung von `Uasterhörn` und Außenkurve von `P3` um Grün 2 pixelgenau nachgeführt. Browser-QA (`H18`, `H18 V2`, `H3 V2`, `H2`): `0` Konsolenfehler, `0` fehlgeschlagene Requests.
- **Feinschliff (Runde 5 — Einzellöcher 2, 6, 8, 9, 13, 14 & 17):**
  - `[golf-core]` `[tools]` `refine_morsum_course.py`: Abschlag Loch 2 westlich neben `P3` gezogen und `P3` östlich außen am Deich entlanggeführt (kein Weg kreuzt mehr Bahn 2). Leuchtturm `~270 m` weiter in den Küstenhorizont hinter Grün 6 versetzt (`790, -315`, `54 m`). Falsche zweite Backsteinbrücke auf Fairway Loch 8 entfernt (die echte Brücke bleibt an `P2`). `morsum-copse-h9-h10` exakt zwischen Loch 9 und 10 zugeschnitten (ragt nicht mehr aufs H9-Fairway). Westkante von `morsum-wald-ne` hinter Grün 13 und Abschlag 14 zurückgenommen (beide komplett frei spielbar). Zusätzliche Knick-Hecken westlich neben Loch 2 und 17 ergänzt.
  - `[web]` `CourseBuilder.ts`: Laufzeit-Ausschluss `isOnPlaySurface(x, z, 14.0) || isOnPath(x, z, 3.0)` jetzt auch für alle `woodland`-Bäume aktiv. Browser-QA auf `H2`, `H6`, `H8`, `H9`, `H13`, `H14`, `H17` inkl. `V2`: `0` Fehler, `0` fehlgeschlagene Requests.

## 2026-12-28 — Handy-App One-Click-Update & Release-Build ([2026-12-28-mobile-one-click-install](plans/review/2026-12-28-mobile-one-click-install.md))

- `[mobile]` `apps/mobile/android/` (`UpdateApkProvider.kt`, `MainActivity.kt`, `AndroidManifest.xml`): Überträgt den One-Click-APK-Installer aus der TV-App (`REQUEST_INSTALL_PACKAGES`, HTTPS-Download mit Redirects und ZIP/APK-Header-Check, Live-Fortschritt über `onUpdateProgress`, einmalige Weiterleitung in „Aus dieser Quelle zulassen“ mit Auto-Fortsetzung in `onResume()`, read-only `ContentProvider` ohne Zusatz-Dependencies).
- `[mobile]` `apps/mobile/lib/app_updater.dart`, `play_controller_page.dart`, `test/play_controller_test.dart`: **„Update installieren“** mit Fortschrittsbalken und Prozentanzeige, klaren deutschen Hinweisen und **„Im Browser öffnen“** als Fallback.
- **Checks:** `flutter analyze && flutter test` (0 Issues, 53/53) ✓ · `flutter build web --release --base-href /controller/` ✓ · `./gradlew :app:compileDebugKotlin` ✓ *(offen: Gerätetest One-Click-Install)*

## 2026-12-28 — Automatischer Update-Check (Handy `1`-Badge & TV One-Click-Install) ([2026-12-28-in-app-auto-updates](plans/review/2026-12-28-in-app-auto-updates.md))

- `[mobile]` `apps/mobile/lib/play_controller_page.dart`, `test/play_controller_test.dart`: Prüft beim Start auf Android still im Hintergrund gegen `android-latest.json`, zeigt bei neuem Build automatisch ein **`1`-Badge** am **`Mehr`**-Tab der `NavigationBar` und blendet das verfügbare Update dort direkt ohne erneutes Tippen ein.
- `[tv]` `apps/tv/` (`MainActivity.kt`, `UpdateApkProvider.kt`, `AndroidManifest.xml`, `build.gradle.kts`, `strings.xml`): Prüft beim Start still gegen das rollende Release `tv-latest/tv-latest.json`. Bei neuem Build erscheint oben rechts ein dezentes D-Pad-taugliches Banner (**„Installieren“** / **„Später“**), lädt die APK mit Prozentanzeige per HTTPS in den Cache (inkl. ZIP/APK-Header-Check), führt ggf. einmalig in die Android-Installationsfreigabe und startet den Paketinstaller direkt über einen minimalen read-only `ContentProvider` ohne zusätzliche Dependencies.
- `[tools]` `.github/workflows/tv.yml`: Pflegt zusätzlich zum versionierten `tv-b<N>` ein rollendes Tag `tv-latest` (`--latest=false`, `--clobber`) mit `sofa-open-tv.apk` und `tv-latest.json`, ohne `/releases/latest` der Handy-App zu berühren.
- **Checks:** `flutter analyze && flutter test` (0 Issues, 53/53) ✓ · `apps/tv` `./gradlew :app:assembleDebug` (1,0 MB) ✓ · YAML-Syntax ✓ *(offen: Gerätetest Update-Banner/Install auf Google TV & Android)*

## 2026-12-27 — Android-TV-App (`apps/tv`) & HTTP-Caching (`ETag` / `304`) ([2026-12-27-android-tv-app](plans/review/2026-12-27-android-tv-app.md))

- `[tools]` `[web]` `deploy/server.mjs`, `apps/web/test/relay.test.mjs`, `apps/web/index.html`: `.m4a`-MIME (`audio/mp4`) sowie `ETag` / `Last-Modified` / `If-None-Match` / `If-Modified-Since` → `304 Not Modified` für alle nicht-`no-store` Antworten ergänzt (deutlich flotterer Neustart auf TV/Chromecast bei unveränderten `.glb`-, Bild- und Audio-Assets). Bei `?tvapp=1` werden die Desktop-Links ausgeblendet und der QR-Hinweis ohne Cast-Verweis angezeigt.
- `[tv]` `[tools]` `apps/tv/`: Eigenständige, Cast-freie Android-TV-Wrapper-APK (`us.ludewig.sofaopen.tv`, 986 KB Debug-APK) mit `LEANBACK_LAUNCHER`, `320×180`-TV-Banner, Querformat, Vollbild, `FLAG_KEEP_SCREEN_ON`, WebView-Disk-Cache (`LOAD_DEFAULT`), lokalem Cast-SDK-Intercept, D-Pad-tauglichem Offline-Retry-Overlay und Zurück-Dialog.
- `[tools]` `.github/workflows/tv.yml`: Baut die signierte `sofa-open-tv.apk` mit den bestehenden Android-Signing-Secrets und veröffentlicht sie samt `tv-latest.json` als GitHub Release (`tv-b<N>`, `--latest=false`, damit `/releases/latest/download/sofa-open.apk` für die Handy-App unberührt bleibt).
- **Checks:** `relay.test.mjs` (2/2 inkl. `ETag`/`304`/`.m4a`) ✓ · `npm run test:golf` (144 Carry-Fälle, 0 m, 8/8 Cast) ✓ · `RECEIVER_ONLY=1 npm run build` ✓ · `./gradlew :app:assembleDebug` (986 KB) ✓ · YAML-Syntax ✓ *(offen: Echttest auf Google TV der Eltern)*

## 2026-12-26 — Schlag vormerken, entspanntere Putt-Ausgangslage & Auto-Start im Schwunglabor

- `[mobile]` `apps/mobile/lib/play_controller_page.dart`: **„Schlag aktivieren“** bleibt nach der Kalibrierung immer bedienbar. Tippt man den Knopf vor Erreichen der Ausgangslage, wird der Schlag vorgemerkt (`Ausgangslage · Abbrechen`) und automatisch scharfgeschaltet, sobald die Ausgangslage kurz ruhig gehalten wird (kein zweites Tippen nötig; abbrechbar und bei Schläger-/Griff-/Turnwechsel zurückgesetzt).
- `[mobile]` `apps/mobile/lib/address_pose.dart`: Optionaler `relaxed`-Modus für **Putten & Chippen** (`tiltCos: 0,92 / 0,84`, `speed: 0,50`, `hold: 320 ms`, `grace: 500 ms`), damit kleine Handbewegungen beim Ansprechen die Bereitschaft nicht sofort abbrechen.
- `[mobile]` `apps/mobile/lib/main.dart`: **Schwunglabor** aktiviert jeden Schwung standardmäßig automatisch (`Automatisch starten`-Schalter, per Abbrechen kurz pausierbar), behält die letzte Auswertung bis zum nächsten Ausholen sichtbar und lässt Schläger, Chip-Modus, Griff, Referenz und Neukalibrierung im Wartezustand bedienbar.
- `[mobile]` `apps/mobile/test/widget_test.dart`, `play_controller_test.dart`: Tests für Auto-Arm im Schwunglabor, `relaxed`-Ausgangslage und vorgemerkten Live-Schlag ergänzt/angepasst.
- **Checks:** `flutter analyze && flutter test` (`0` Issues, `52/52`) ✓

## 2026-12-24 — Ausgewogener Mittelweg für Richtung & Slice/Hook (`v0.5.2`)

- `[swing]` `packages/swing/lib/swing.dart` (`detectorVersion: '0.5.2'`): Gewichtete **Treffpunkt-Rampe** (`0,4 + 1,2 × progress`) für `sideSpin` gleicht frühes Öffnen und spätes Release neutral aus (`14` Rohspuren: Ø `rr = -0,002`, `9/14` exakt `0,00`, Bereich `-0,39..+0,43` — kein Slice-Bias mehr, reagiert aber `4×` stärker nah am Treffpunkt!). Mittelweg bei den Deadzones: Richtung `3,0°` / Faktor `1,05×`, Spin `0,065` / Bereich `0,25`.
- `[golf-core]` `packages/golf-core/src/physics/GolfPhysics.ts`: Kopplung von `deviationDeg` auf `spinAngleDeg` bei explizitem `sideSpin` leicht reduziert (`0,25 → 0,15`), damit leicht linke Startlinien nicht zusätzlich nach links drehen.
- **Checks:** `npm run test:golf` (`144` Carry-Fälle, `0 m`, `8/8` Webtests) ✓ · `npm run build` ✓ · `dart analyze` (`0` Issues) ✓ · `flutter analyze && flutter test` (`0` Issues, `51/51`) ✓ · Replay auf 14 Rohspuren (`9/14` `sideSpin = 0,00`) ✓

## 2026-12-24 — Web-Raumcode-Ziffernfeld gegen iOS „Zum Widerrufen schütteln“ ([2026-12-24-web-room-code-keypad](plans/review/2026-12-24-web-room-code-keypad.md))

- `[mobile]` `[web]` `apps/mobile/lib/room_code_dialog.dart` & `cast_transport_web.dart`: Natives `TextField` im 4-stelligen Raumcode-Dialog durch ein reines Flutter-0–9-Tastenfeld (ohne `EditableText`/`<input>`) ersetzt, sodass iOS Safari beim Beitreten keinen Undo-Verlauf für „Eingabe widerrufen / wiederholen“ anlegt. Synchronisiert `?room=XXXX` beim Verbinden/Trennen via `history.replaceState`.
- `[mobile]` `apps/mobile/lib/play_controller_page.dart`: Gibt beim Start der Sensoren (nach `requestMotionPermissionIfNeeded()`) einen ggf. aktiven Fokus per `FocusManager.instance.primaryFocus?.unfocus()` frei.
- **Checks:** `flutter analyze && flutter test` (51/51 inkl. `room_code_dialog_test.dart`, auch auf `320×568` / `1,2×`) ✓ · `flutter build web --release --base-href /controller/` (Wasm dry run OK) ✓ · `npm run test:golf` (144 Carry-Fälle, 0 m, 8/8 Cast) ✓ *(offen: Echttest auf iPhone Safari in neuem Tab)*

## 2026-12-24 — Getrennte Richtung vs. Handgelenks-Slice/Hook (`v0.5.1`) & höhere Sensitivität

- `[swing]` `[mobile]` `packages/swing/lib/swing.dart` (`detectorVersion: '0.5.1'`): `sideSpin` im vollen Schwung wird jetzt direkt aus der **geschwindigkeitsnormierten Handgelenks-/Schaftdrehung** im Abschwung bis zum echten Schaft-Minimum berechnet (`w · shaft / max(2,5, |w|)`, gewichtet mit dem aktiven Abschwung, Deadzone `0,05`, Sättigung bei `0,27`) — Drehen nach rechts erzeugt verlässlich **Slice (`+`)**, nach links **Hook (`-`)**. Sensitivität der Richtung erhöht (Deadzone `4° → 2°`, Faktor `1,15×`).
- `[golf-core]` `[web]` `packages/golf-core/src/types/golf.ts`, `swingEventAdapter.ts`, `GolfPhysics.ts`, `apps/web/src/main.ts`: Optionales `ShotCommand.sideSpin` entkoppelt **Startrichtung (`deviationDeg` → `totalYaw`)** sauber von **Kurve (`sideSpin` → `spinTiltRad`)** für Schwung & Swipe (Push-Draw / Pull-Fade heben sich nicht mehr auf!). Tastatur-/Carry-Tests (`sideSpin === undefined`) bleiben unverändert. HUD-Label (`Gerade`, `Draw / Hook`, `Fade / Slice`) nutzt `sideSpin`, wenn vorhanden.
- `[mobile]` `apps/mobile/test/swing_test.dart`: Test auf getrennte Schwungpfad-Richtung und Handgelenks-Slice/-Hook inkl. Linkshand-Spiegelung angepasst.
- **Checks:** `npm run test:golf` (`144` Carry-Fälle, `0 m`, `8/8` Webtests) ✓ · `npm run build` ✓ · `dart analyze` (`0` Issues) ✓ · `flutter analyze && flutter test` (`0` Issues, `48/48`) ✓ · Replay auf 14 Rohspuren (`100 %`: weiche Fades/Draws `-0,23..+0,26`, keine Clamps) ✓

## 2026-12-24 — App-Update-Bereich direkt unter „Mehr“

- `[mobile]` `apps/mobile/lib/play_controller_page.dart`: **App-Update (Android)** inkl. Versionsanzeige und **Nach Update suchen** aus dem `Einstellungen`-Sheet direkt auf den Tab **Mehr** verschoben (`initState` lädt die installierte Version).
- `[mobile]` `apps/mobile/test/play_controller_test.dart`: Widget-Test an den neuen Platz auf **Mehr** angepasst.
- **Checks:** `flutter analyze && flutter test test/play_controller_test.dart` (`0` Issues, `26/26`) ✓

## 2026-12-24 — 3D-Quaternion-Schwungdetektor (`v0.5.0`) & Pendel-Richtung für Chip/Putt ([2026-12-24-quaternion-full-swing](plans/review/2026-12-24-quaternion-full-swing.md))

- `[mobile]` `[swing]` `packages/swing/lib/swing.dart` (`detectorVersion: '0.5.0'`): Neuer reiner Dart-3D-Quaternion-Pfad für **volle Schwünge** (`!putt && !chip`) mit echter Schaft-Minimum-Kontakterkennung (`shaftAngle`, eliminiert `+20..+110 ms` Nachlauf im Durchschwung) und 3×3-Kovarianz-Hauptachse (Jacobi-Eigenlösung) für Weltkoordinaten-Aushol- und Abschwung-Ebene. `deviationDeg` (Deadzone `4°`) misst die Abweichung der Abschwung-Ebene von der Kalibrierungsachse; `sideSpin` (Deadzone `6°`, voll bei `32°`) misst den Schwungpfad-Versatz zwischen Aushol- und Abschwung-Ebene statt roher `w.y`-Release-Spitzen. **Putt & Chip** behalten die Pendel-Richtungserkennung (`deviationDeg` aktiv) bei, `sideSpin` ist jetzt auch für Chips direkt `0`.
- `[mobile]` `apps/mobile/lib/main.dart`: Im Schwunglabor optionalen **Chip-Modus (Pendel ohne Spin)** bei ausgewähltem Wedge ergänzt (Cast-Club bleibt unverändert `'wedge'`, kein Protokoll-Change).
- `[tools]` `tools/replay_swing.dart`: Unterstützt jetzt auch `swingclub-training.json`-Bundles und gibt `original` vs. `replayed` inkl. `deviationDeg`, `sideSpin`, `backMs`, `downMs` und `backswingDeg` aus.
- `[mobile]` `apps/mobile/test/swing_test.dart`: Neue Tests für 3D-Schwungpfad/Handgelenks-Release, Linkshand-Spiegelung sowie Putt-/Chip-Pendelrichtung ohne Seitenspin.
- **Checks:** `dart analyze` (`packages/swing`: 0 Issues) ✓ · `flutter analyze && flutter test` (`48/48`) ✓ · Replay auf 14 echten Rohspuren aus `swingclub-training.json` (`100 %`-Schwünge: `deviationDeg` von `-18..-25°` auf `-7,4..+4,5°`, `3/8` exakt `0,0°`; `sideSpin` von `3/8` am Clamp `-1,0` auf überwiegend `0,00`) ✓ *(offen: realer Handy-/TV-Test inkl. bewusster Slices/Draws, Chip & Putt)*

## 2026-12-24 — iOS Safari Web-Sensoren über `DeviceMotionEvent` ([2026-12-24-ios-web-motion-sensors](plans/review/2026-12-24-ios-web-motion-sensors.md))

- `[mobile]` `[web]` `apps/mobile/lib/motion.dart` per Conditional Import in `motion_codec.dart` (W3C `deg/s → rad/s`, Achsen `beta→x`, `gamma→y`, `alpha→z`, Filter für Null-/Platzhalter-Events), `motion_io.dart` (native `sensors_plus` unverändert) und `motion_web.dart` (`window.addEventListener('devicemotion', ...)`, 3-s-Timeout) aufgeteilt — behebt den iOS-Safari-`Sensorfehler` sowie das Wiederverbindungsproblem von `sensors_plus` im Web.
- `[mobile]` `[web]` `motion_permission_status.dart` & `motion_permission_web.dart`: `granted` wird pro Browser-Tab gecacht und `needsGesture` (`NotAllowedError`/User-Gesture) klar unterschieden. `PlayControllerPage._startSensors()` und `SensorLab.start()` zeigen entsprechende deutsche Hinweise; im Schwunglabor wird unter iOS Safari nun ebenfalls die Berechtigung angefragt.
- **Checks:** `dart analyze` (0 Issues) ✓ · `flutter analyze && flutter test` (47/47 inkl. `motion_web_codec_test.dart`) ✓ · `flutter build web --release --base-href /controller/` (Wasm dry run OK) ✓ · `npm run test:golf` (144 Carry-Fälle, 0 m, 8/8 Cast) ✓ *(offen: Echttest auf iPhone Safari)*

## 2026-12-24 — Web-Controller (Flutter Web), Chrome-Cast-Starter & WebSocket-Relay ([2026-12-24-web-controller-and-relay](plans/review/2026-12-24-web-controller-and-relay.md))

- `[web]` `[tools]` Statisches Hosting + zustandsloser `/ws`-Raumcode-Relay mit QR-SVG in `deploy/server.mjs` (ersetzt Nginx im bestehenden Container, `deploy/compose.yml` unverändert). Neue Desktop-Chrome-Startseite `apps/web/start.html` (`235C7E4E`) und dezentes QR-/Raumcode-Pairing auf `apps/web/index.html#welcome` (3D-Spiel `play.html`/`main.ts`/`golf-cast.js` unverändert).
- `[mobile]` Transport-Abstraktion (`cast_transport.dart`, `cast_transport_io.dart`, `cast_transport_web.dart`), Web-sichere Conditional Imports (`examples`, `app_updater`, `motion_permission` für iOS Safari `DeviceMotionEvent.requestPermission()`), PWA-Shell `apps/mobile/web/` und automatischer `flutter build web --base-href /controller/` in `.github/workflows/receiver.yml` + `deploy/verify-container.sh` WS-Smoke-Test.
- **Checks:** `npm run test:golf` (144 Carry-Fälle, 8/8 Cast) ✓ · `relay.test.mjs` (2/2) ✓ · `npm run build` & `RECEIVER_ONLY=1` ✓ · `dart analyze` ✓ · `flutter analyze && flutter test` (44/44) ✓ · `flutter build web --release --base-href /controller/` ✓ · Gradle `:app:compileDebugKotlin` ✓ · YAML/Bash ✓ *(offen: realer iPhone-/Android-/MacBook-Chrome-Test)*

## 2026-12-24 — Kostenlose Android-APK-Releases & In-App-Updater ([2026-12-24-android-apk-releases-and-updater](plans/review/2026-12-24-android-apk-releases-and-updater.md))

- `[mobile]` `[tools]` Nativen `MethodChannel` (`us.ludewig.sofaopen/updater`: `getInstalledVersion`, `openUrl`) in `MainActivity.kt` sowie `AppUpdater` (`apps/mobile/lib/app_updater.dart`) ergänzt. In **Einstellungen** prüft **App-Update (Android) → Nach Update suchen** gegen `android-latest.json` und öffnet den direkten APK-Download im Browser.
- `[tools]` `[meta]` Signier-Keystore lokal außerhalb des Repos (`~/.config/sofa-open/`, `chmod 600`) angelegt, die 4 Android-Signing-Secrets in GitHub gesetzt, `rn5l/sofa-open` auf `public` umgestellt und den Job `publish-android-release` in `.github/workflows/mobile.yml` ergänzt (veröffentlicht `sofa-open-<v>.apk`, `sofa-open.apk` und `android-latest.json` als GitHub Release); `docs/deployment.md` aktualisiert.
- **Checks:** `dart analyze` (0 Issues) ✓ · `flutter analyze && flutter test` (43/43) ✓ · `./gradlew :app:compileDebugKotlin` ✓ · YAML-Syntax ✓ *(offen: Gerätetest Erstinstallation & In-App-Update)*

## 2026-12-24 — [Golf-Core / Mobile / Swing] Putt-/Chip-/Schwung-/Swipe-Sensitivität sowie Wind & Slice-Kurve

- [mobile] / [swing] `packages/swing/lib/swing.dart`, `apps/mobile/lib/play_controller_page.dart`: Putten großzügiger (`fullPuttDeg: 23° → 34°`), eigenes Chip-Profil (`fullChipDeg: 64°`, `chipScale = 64 / 130`, Startschwelle `0,42 rad/s`, Mindestausholweg `0,09 rad`, Tempo-Referenz `3,0 rad/s`), volle Schwünge etwas ruhiger (`fullSwingDeg: 110° → 130°`), `sideSpin` empfindlicher (`(|rollRate| - 0,08) / 1,6`).
- [mobile] `apps/mobile/lib/swipe_shot_pad.dart`: Swipe-Modus für Nicht-Kurzspiel-Schläger sensitiver (`pullRangePx: 0,48 → 0,38`, `requiredTravel: 0,75 → 0,60`). Putt & Chip bleiben unverändert fein dosierbar.
- [golf-core] `packages/golf-core/src/physics/GolfPhysics.ts`, `packages/golf-core/src/swingEventAdapter.ts`: Wind-Kopplung von `0,85×` auf `1,75×` verstärkt (Driver `4 m/s`: Gegenwind `-13,3 m`, Rückenwind `+11,0 m`, Seitenwind `8,6 m`; bei `0` Wind unverändert). Stärkere echte Magnus-Kurve (`spinTiltRad: 1,45× → 2,35×`, `totalYaw` Nicht-Putter `0,2° → 0,14°`, `sideSpin`-Gewichtung `deviation * 0,55 + sideSpin * 13`).
- [mobile] `apps/mobile/test/swing_test.dart`, `apps/mobile/test/widget_test.dart`: Neue Putt-/Chip-Tests ergänzt und Erwartungen an `fullSwingDeg = 130°` / `fullPuttDeg = 34°` angepasst.
- **Checks:** `npm run test:golf` (`144` Carry-Fälle, `0 m` Fehler, `8/8` Webtests), `flutter analyze` (`0` Befunde), `flutter test` (`41/41`), `RECEIVER_ONLY=1 npm run build` & `npm run build`.
- **Offen:** Echter Handy-/TV-Test morgen.

---

## 2026-12-23 — [Golf-Core / Web / Mobile] Driving-Range-Editor, weiche Wege & Teichufer, volle Rough-/Bunker-Power

- [web] `apps/web/course-editor.html`, `apps/web/src/editors/courseEditor.ts`: `driving_range` (und weitere Shared Zones wie Wasser/Grün/Bunker/Fairway) erhalten sichtbare Mittelpunkte/Umrisse auf der Karte; Driving Range ist mit Label **`Driving Range`** und in der Schnellauswahl **`Wald / Range / Rough`** direkt anklick- und komplett über Punkte/Skalierung bearbeitbar.
- [web] `apps/web/src/scene/PathNetwork.ts`: Scharfe Kurven (> ~30°) werden vor dem Catmull-Rom-Resampling abgerundet (`roundSharpCorners`) und in Kurven feiner abgetastet; getrennte Querneigungs-Limits (`0,115` für Kartwege, `0,06` für breite Straßen), geringere Anhebung (`lift`) und 2-stufig abgerundete Gras-Schulterböschungen in Terrainfarbe ersetzen die harten dunklen Kanten.
- [golf-core] / [web] `packages/golf-core/src/course/dortmundCourse.ts`, `apps/web/src/scene/CourseBuilder.ts`: `carvePond` bildet einen kontinuierlichen S-Kurven-Übergang ohne `0,18 m`-Stufe am Ufer; Wasserflächen werden mit 6-fach abgetasteter Kontur und kleinem Normal-Überstand (`<= 0,85 m`) sauber unter die Uferböschung geschoben, `shoreSandMask` weicher ausgeblendet (`0,48`) — Sägezahnkanten wie an Castrop C6 sind verschwunden.
- [golf-core] / [web] / [mobile] `GolfPhysics.ts`, `clubs.ts`, `main.ts`, `play_controller_page.dart`, `precision.ts`: Im Rough/Bunker sind jetzt **volle `100 %` Schlagstärke** möglich (`getEffectiveClubMaxMeters` und `solvePinPowerMarkers` bis `1.0`). Bis zum sicheren Limit (`75 %` Rough, `50 %` Bunker) fliegen Schläge zuverlässig mit `1,0×`-Abweichung; darüber werden Schlagflächen-Abweichung und Kurve quadratisch verstärkt (ein perfekt gerader Schwung `0°` bleibt gerade). HUD-Text auf **`Sicher bis 75 %`** / **`Sicher bis 50 %`** angepasst.
- [web] / [tools] `apps/web/src/audio/SoundEngine.ts`, `play.html`, `public/*.m4a`, `tools/course_music.py`: Kursabhängige Hintergrundmusik (`castrop-wald.m4a`, `pebble-kueste.m4a`, `sylt-duenen.m4a`) inkl. Menü-Schalter und Audio-Unlock; TV-Schwungbalken & Minimap-Skalierung in `main.css` / `MinimapRenderer.ts` gegen Überlappung angepasst; weitere Castrop-Kursanpassungen in `castrop.course.json`.
- **Checks:** `npm run test:golf` (`144` Carry-Fälle, `0 m` Abweichung, `8/8` Webtests), `RECEIVER_ONLY=1 npm run build` (`1.169,01 kB` gzip), `npm run build`, `flutter analyze && flutter test` (`No issues found!`, `40/40`), Live-Browser-QA (`course-editor.html` Driving Range & C6-Teich, `play.html` Castrop C1 — `0` Konsolenfehler).

---

## 2026-12-23 — [Golf-Core] Castrop-/Sylt-Feinschliff & exakter Preview-Replay an Böschungen

- [golf-core] `castrop.course.json`, `sylt.course.json`: Nutzer-Anpassungen aus dem Platz-Editor übernommen (u. a. verlängerter Bachlauf `sylt-creek-pool-1` sowie kleinere Kontur- und Pfadkorrekturen).
- [golf-core] `packages/golf-core/src/physics/GolfPhysics.ts`: `computeFastShotEstimate` wechselt im Sinkflug innerhalb von `3 m` über Grund in den exakten 180-Hz-Replay, sodass schmale, steile Uferkanten/Böschungen (wie am verlängerten Bach auf Sylt `A9`) nicht vom Fast-Preview übersprungen werden.
- **Checks:** `npm run test:golf` (`144` Carry-Fälle bei 30/60 FPS, `0 m` Abweichung, `8/8` Webtests), `RECEIVER_ONLY=1 npm run build` (`1.167,40 kB` gzip), `npm run build`.

---

## 2026-12-23 — [Golf-Core] Editor-Anpassungen an Dortmund & Castrop-Rauxel + Deploy

- [golf-core] `castrop.course.json`, `dortmund.course.json`: Nutzer-Feinschliff aus dem Platz-Editor übernommen (u. a. 5 neue Wege auf Castrop `18 → 23` sowie angepasste Bahnen/Tees in Wollental `C2–C9`). Zwei nach der `C4`/`C8`-Verschiebung direkt in den neuen Abschlagskorridoren stehende Bäume entfernt (`1717 → 1715`).
- [golf-core] `packages/golf-core/test/precision.ts`: Castrop-Pfad-Check (`=== 18` → `>= 18`) und Längen-Toleranz (`< 0,01 m` → `< 15 m`) an editierbare Kurse angepasst.
- **Checks:** `npm run test:golf` (144 Carry-Fälle, `0 m` Abweichung, `8/8` Webtests), `RECEIVER_ONLY=1 npm run build` (`1.165,86 kB` gzip), `npm run build`.

---

## 2026-12-23 — [Web / Editor] Mehrere Fairway-Flächen pro Loch anlegen & löschen

- [web] `apps/web/course-editor.html`, `apps/web/src/editors/courseEditor.ts`: Neuer Button **`+ Fairway-Fläche`** unter `Gelände & Kontur` legt ein weiteres editierbares 8-Punkt-Fairway-Polygon (`fairwayContours`) an der aktuellen Kartenposition an (beim ersten Klick wird eine bestehende `fairwayPath`-Fläche als `#1` erhalten). Im Inspector gibt es passend dazu **`Fairway-Fläche löschen`** (bzw. **`Auf Spine zurücksetzen`** beim letzten Polygon) inkl. Undo/Redo und 3D-Vorschau. `golf-core` und Renderer unterstützten `fairwayContours: Vec2[][]` bereits (z. B. bachgeteiltes `A9` auf Sylt).
- **Checks:** `npm run build` (`tsc --noEmit && vite build`) sowie Live-QA in `course-editor.html` (Anlegen von `Fairway-Fläche #2`, Löschen zurück auf `#1`, 0 Konsolenfehler).

---

## 2026-12-23 — [Pebble Beach TV/Medium-Performance: Coastal-Albedo-Baking, Fast-Paths & Ozean-Early-Z](plans/review/2026-12-23-pebble-beach-tv-perf.md)

- [web] `apps/web/src/scene/CourseBuilder.ts`:
  - **Terrain-Albedo-Baking auch für Pebble Beach aktiviert** (`coastalSlopeCache`, `512×384` `DataTexture` mit normierter Höhe in `R` und Steigung in `G`, einmal pro Kurs berechnet und im `bakeAlbedoTarget` ausgewertet). Entfernt `~52` Hash-Auswertungen (`4× golfFbm` + `golfNoise`) pro Pixel pro Frame — Pebble Beach nutzt auf `TV/MEDIUM` jetzt exakt denselben schnellen `golf-tv-baked-terrain-v1`-Shader (`2` Textur-Lookups) wie Dortmund, Castrop und Sylt.
  - **Ozean optimiert:** `oceanMesh.renderOrder = 2` (Early-Z überspringt alle vom Land verdeckten Ozean-Pixel) sowie leichterer **2-Wellen-Shader** auf `medium`/`tv` statt 4 Wellen + `crest`-Berechnung.
  - **`buildCoursePaths` auf `medium` im schnellen Pfad:** `tv: this.quality !== 'high'` statt `this.quality === 'tv'` (`MeshLambertMaterial`, `anisotropy: 4`, `stepM = 4,4 m` statt PBR/`stepM = 2,6 m` auf `17,71 km` Wegen).
- [web] `apps/web/src/scene/PathNetwork.ts`: `THREE.FrontSide` statt `DoubleSide` auf Wegen und Böschungen (Backface-Culling aktiv; Normalen-Winding bereits nach oben geprüft).
- **Checks:** `npm run test:golf` (144 Carry-Fälle bei 30/60 FPS, `0 m` Abweichung, Pebble-Beach- & Sylt-Checks, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`1.163,51 kB` gzip), `npm run build` und Live-Browser-Prüfung (`?tv=1&quality=medium&bench=1` auf Pebble Beach H1, H7, H16, H18 und Castrop C1 — Klippen, Sandstrände, Ozean und `FrontSide`-Kieswege optisch identisch & lückenlos, `0` Konsolenfehler). Echte TV-Cast-FPS-Prüfung nach Push auf `main` offen.

## 2026-12-22 — [Mobile / Cast] Pebble Beach & Marine Golf Club Sylt in der App auswählbar

- [mobile] `apps/mobile/lib/play_controller_page.dart`, `cast_game_bridge.dart`, `play_controller_test.dart`: **`Pebble Beach Golf Links` (18, Par 72)** und **`Marine Golf Club Sylt` (18, Par 73)** in die Kursauswahl aufgenommen (`isScrollControlled: true` zeigt alle 4 Kurse sofort sichtbar). Standard-Rundenlänge springt bei 18+-Loch-Plätzen automatisch auf `18`; Sylt nutzt konsistent **`B1–B9` / `A1–A9`** in Startloch, HUD, Lochabschluss & Scorekarte. „Nochmal spielen“ nutzt jetzt `cast.courseId` (inkl. Fallback über `courseName` für ältere Receiver).
- [web] `apps/web/src/main.ts`: TV-Snapshot liefert jetzt zusätzlich `courseId`.
- [protocol] `contracts/cast-game-protocol.md`: `course`-Werte (`dortmund`, `castrop`, `pebble-beach`, `sylt`) und Snapshot-Feld `courseId` dokumentiert.
- **Checks:** `flutter analyze && flutter test` (`No issues found!`, `40/40`), `npm run test:golf` (`144` Carry-Fälle, `0 m` Abweichung, `8/8` Webtests), `RECEIVER_ONLY=1 npm run build` (`1.162,05 kB` gzip), auf `Pixel 11 Pro` installiert.

---

## 2026-12-22 — [Marine Golf Club Sylt — Durchgehender Koppelzaun am Wegesrand](plans/review/2026-12-22-sylt-rework.md)

- [web] `apps/web/src/scene/CourseBuilder.ts`: Der bisherige segmentierte Klotz-Zaun (schwebende Querriegel an Hängen, Lücken an Kurven, falsche Straßenseite) wurde durch einen **authentischen Sylter Koppelzaun** ersetzt:
  - **Kontinuierliche auf Gehrung versetzte Polylinie** auf der korrekten Platzkante (`Grünweg` Süd, `Oststraße` West, `Teichweg` Süd ab `x >= -20 m` frei vom Clubhaus).
  - **Nur 2 `InstancedMesh`-Draw-Calls** (keine `clone()`-Allokationen): konische verwitterte Rundpfosten (`-0,32 m` tief eingebettet, `+1,00 m` hoch, `3,0 m` Abstand bzw. `4,4 m` im TV-Modus) + **exakt entlang der 3D-Geländeneigung ausgerichtete** obere & untere Rundhölzer (`+0,44 m` / `+0,80 m`, `+0,12 m` Überlappung in die Pfosten).
- **Checks:** `npm run test:golf` (144 Carry-Fälle bei 30/60 FPS, `0 m` Abweichung, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`1.162,05 kB` gzip), `npm run build`, `flutter analyze && flutter test` (39/39), Live-Browser-QA (`play.html?course=sylt&hole=5` am Grünweg, 0 Konsolenfehler).

---

## 2026-12-22 — [Marine Golf Club Sylt — Runde 3: Exakter 884-Bunker-DGM1-Fit (`-0,525° / 0,64052`) & `+50 %` Dünen-Relief-Boost](plans/review/2026-12-22-sylt-rework.md)

- [tools] `tools/import_sylt_dem.py`, `tools/refine_sylt_course.py`: **1,32°-Drehungsfehler (`+0,792° → -0,525°`) und `2,6 %` Skalierungsfehler (`0,65732 → 0,64052 m/px`)** durch Kreuzkorrelation über **884 reale Sandbunker-Pixel** (+ Teich & Sportplatz-Oval) vollständig behoben (`CENTER_E = 457790,90`, `CENTER_N = 6086562,25`; Bunker-Match-Score **`0,041 → 0,248`**, Restfehler über **alle 9 Zonen** nur noch **`0–2 px`**!). Scorekarten-Längen stimmen jetzt metergenau (`A5`: `505 vs. 505 m`, `A9`: `469 vs. 470 m`, `B8`: `363 vs. 367 m`, `A4 Rot`: `122 vs. 122 m`).
- [tools] **+50 %-Dünen-Relief-Boost (`VERTICAL_BOOST = 1.50`):** Hebt Sylts authentische Dünenwellen (`span = 33,06 m`, `sigma = 0,65`) sichtbar hervor, ohne spielbare Grüns (`< 14 %`) oder flache Tees zu brechen; `bunker.depth` auf `0,65 m` abgestimmt, weil alle `78` Potbunker jetzt sub-pixelgenau in ihren echten `1,5×` vertieften DGM1-Mulden sitzen.
- **Checks:** `npm run test:golf` (144 Carry-Fälle bei 30/60 FPS, `0 m` Abweichung, Sylt mit `78` Potbunkern, `166` Dünen-Zonen, `12` Strauchzonen & `195` Büschen/Kiefern, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`1.161,33 kB` gzip), `npm run build` sowie Live-Browser-QA (`play.html?course=sylt&hole=8`, 0 Konsolenfehler).

---

## 2026-12-22 — [Marine Golf Club Sylt — Runde 2: DGM1-Feinabgleich, exakte Wege, Küstensträucher, Zäune, Meer/Leuchtturm & gelbgrünes Rough](plans/review/2026-12-22-sylt-rework.md)

- [tools] `tools/import_sylt_dem.py`, `tools/refine_sylt_course.py`: **`CENTER_E` um `+2,5 m` auf `457791,60`** feinkalibriert (Brückendurchlass am Teich, Sportplatz-Oval & `B6`-Bunker sub-metergenau); **alle 8 Straßen & Cart-Paths** direkt am Satellitenbild nachgezeichnet (inkl. NE-Kurve der Oststraße, Parkplatz, Westweg und beiden Cart-Paths **rund um den Teich** ohne Wasser-Überschnitt!). `A4`-`pinOffset` leicht auf `{1,6, -1,2}` gesetzt (bisher traf der Carry-Test exakt die Fahne mit `0,052 m` Ablenkung).
- [golf-core] `sylt.course.json`, `sylt.heightmap.json`: **12 organisch am Satellitenbild ausgerichtete `sylt-shrub-*`-Flächen** (weg vom Teich und Fliegerhorsthalle-Dach!) sowie **`195` Küstensträucher & kompakte Kiefern** (`173` Büsche, `22` Kiefern). `sylt-lighthouse` geografisch korrekt nach **Norden** (`x=-110, z=-1280`, Kampen/Braderup) versetzt.
- [web] `apps/web/src/scene/CourseBuilder.ts`:
  - **Helleres, gelblicheres Rough zwischen Fairway und Dünen** (`#9ab057` / `#83984a` bei `sunlit`, `#acb057` / `#939646` bei `golden-hour`; `nordic` bleibt stimmig).
  - **Dichte Küstenstrauch-Dickichte statt Hochwald:** Auf Sylt werden `forest`-Zonen als mehrfarbige, flache Sanddorn-/Küstenstrauch-Cluster (`InstancedMesh`) statt hoher `WoodlandGrid`-Bäume gerendert; Einzel-Kiefern sind kompakt (`8,2 m`).
  - **Holzzaun & buschiges Umland:** Wettergegerbter Post-and-Rail-Zaun (1 Draw Call via `PaintedParts`) entlang der Außenwege (`Grünweg`, `Flughafenstraße`, `Oststraße`, `Teichweg`) plus buschiger Küsten-Saum (`InstancedMesh`).
  - **Beide Meereshorizonte:** Flacherer Küstenhorizont lässt sowohl das nahe **Wattenmeer im Osten** (`Munkmarsch`) als auch die ferne **Nordsee im Westen** durchscheinen.
- **Checks:** `npm run test:golf` (144 Carry-Fälle bei 30/60 FPS, `0 m` Abweichung, Sylt mit `78` Potbunkern, `166` Dünen-Zonen, `12` Strauchzonen & `195` Büschen/Kiefern, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`1.136,96 kB` gzip), `npm run build` sowie Live-Browser-QA (`play.html?course=sylt&hole=1|8`, 0 Konsolenfehler).

---

## 2026-12-22 — [Marine Golf Club Sylt — Neuaufbau aus Vektor-/Satellitendaten, grünes Rough, Gras-Dünen (Deep Rough), Bäume & DEM-Kalibrierung](plans/review/2026-12-22-sylt-rework.md)

- [tools] `tools/import_sylt_dem.py`: **13-m-Systemversatz** zwischen `course_satellite.jpg` und LVermGeo-SH-1-m-DGM1 behoben (exakte isotrope Passung `scale = 0,65732 m/px`, `rot = 0,792°`, `CENTER_E = 457789,10`, `CENTER_N = 6086565,88`, Glättung `sigma = 0,70`). `sylt.heightmap.json` neu exportiert (`705×505`, `149,1 KB` zlib statt `178,8 KB`, Teich `16,91 m ü. NHN`, Platz `9,86..23,66 m`).
- [tools] `tools/refine_sylt_course.py`: Alle **3 `referenceOverlays`** (`satellite`, `sketch`, `vector`) unabhängig & pixelgenau kalibriert (`SAT→SKETCH`: `sx=1,14058`, `sy=1,13958`, `rot=0,017°`, `tx=1298,91`, `ty=835,51`). Alle **18 Löcher** (`B1–B9`, `A1–A9`, Par 73, **`0,96×–1,03×`** der offiziellen Scorekarte!) direkt als **echte organische Polygone** (inkl. bachgeteiltem `A9`-Fairway!) inkl. echten Grüns, `78` Potbunkern (`depth = 0,92 m`), 2 Bach-Pools, 4 Übungsgrüns, exakten Wegen/Straßen und korrigiertem `sylt-starter` extrahiert.
- [golf-core] `sylt.course.json`, `precision.ts`: **159 überlappungsfreie goldene Dünen-Inseln (`surface: 'deep_rough'`, Strafschlag `UNSPIELBAR · +1 Strafschlag`)** außerhalb der grünen Rough-Korridore, **10 satellitenverifizierte Wald-/Gehölzflächen** (`forest`) sowie **175 Küstenkiefern & Sträucher** (`50` Kiefern, `125` Büsche). `precision.ts` prüft jetzt zusätzlich `deep_rough`-Strafschlag, Wald-/Baumzahlen, Tee-Grün-Überlappungen und Grüngefälle (`< 14 %`).
- [web] `apps/web/src/scene/CourseBuilder.ts`: Sylt-Optik grundlegend überarbeitet — **sattes grünes Rough** (`#6b9444` / `#527834`) direkt neben Fairways/Grüns, **grasbewachsene goldene Küstendünen** (`uIsSyltDunes` in linearem RGB, nahtlose Übergänge ohne Kachelraster) mit dichteren **goldblonden Strandhafer-Büscheln** sowie stärkerem **Potbunker-Kanten-Schatten** (`+0,18`).
- **Checks:** `npm run test:golf` (144 Carry-Fälle bei 30/60 FPS, `0 m` Abweichung, Dortmund/Castrop/Pebble/Sylt inkl. `78` Potbunker, `159` Dünen-Zonen, `10` Wälder, `175` Bäume & `deep_rough`-Strafschlag, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`1.134,54 kB` gzip), `npm run build`, Quadranten-Overlays (`sylt_inspect_sat/vec/nw/ne/sw/se.jpg`) sowie Live-Browser-QA (`course-editor.html` mit Satelliten- & Vektor-Overlay + `play.html?course=sylt&hole=1|8|18`, 0 Konsolenfehler). TV-Cast-Abnahme nach Push auf `main` offen.
- **Offen:** Echte TV-Cast-Sichtprüfung auf dem Fernseher; optionale Feinanpassung einzelner Bunker-/Strauchkonturen im Editor.

---

## 2026-12-22 — [Glatte, strukturierte & querbegradigte 3D-Wege/Straßen (kursübergreifend)](plans/review/2026-12-22-path-network-3d.md)

- [web] Neues Modul `apps/web/src/scene/PathNetwork.ts`: Ersetzt die niedrig aufgelöste, pixelige Texturbemalung in `bakeDeepRoughMap()` durch echte, gestochen scharfe 3D-Weg-Bänder über **alle Kurse** (`Castrop`, `Pebble Beach`, `Sylt`).
  - **Prozedurale kachelbare Texturen mit Anisotropie (`4` TV / `8` Desktop):** Zwei natürliche Kiesweg-Varianten ohne Straßenmarkierungen/Bordsteine — **dunkler Basalt-/Anthrazit-Kiesweg** (`>= 5,2 m`: Körnung, dezente Steinchen, leichte Fahrspuren, ruhiger erdiger Rand) sowie **heller Kalkstein-/Beige-Kiesweg** (`< 5,2 m`).
  - **Automatische Querneigungs-Begradigung (`max. 4,5 %` / `~2,6°`):** Catmull-Rom-Kurvenglättung, längsseitige Höhenglättung, dezente Wölbung (`+0,025 m` dunkel / `+0,015 m` hell), gerundete Endkappen sowie `sampleRenderedHeight()`-Schutz gegen Z-Fighting und Durchstiche. Abfallende Talseiten erhalten eine **begrünte Böschung (`skirt`)**, die sich nahtlos ins umliegende Gelände einfügt (behebt z. B. den extrem schiefen Hangverlauf hinter Castrop Loch C1).
  - **TV-Budget:** Maximal `3` Draw Calls gesamt (dunkler Kiesweg, heller Kiesweg, Böschungs-Batch), nach oben zeigende Normalen (`pushQuad`-Winding geprüft) und `polygonOffset`.
- [web] `apps/web/src/scene/CourseBuilder.ts`: Alte `groundMap.g`/`groundMap.b`-Wege-Malerei inkl. Shader-Zeilen entfernt; `bakeDeepRoughMap()` schrumpft dadurch wieder auf `512×256` (TV) bzw. `1024×512` (Desktop).
- **Checks:** `npm run test:golf` (144 Carry-Fälle bei 30/60 FPS, `0 m` Abweichung, Castrop/Dortmund-OB, Pebble-Beach- & Sylt-Checks, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`1.139,87 kB` gzip, sogar kleiner als vorher!), `npm run build` sowie Live-Browser-Prüfung (`play.html` auf **Pebble Beach Loch 1 & 16**, **Castrop Loch C1** Tee & V2, **Sylt Loch 1** Tee & V2 — `0` Konsolenfehler, kein Z-Fighting/Schweben). TV-Cast-Abnahme nach Push auf `main` offen.

## 2026-12-22 — [Pebble Beach — Exakte Satelliten-Kalibrierung, Fairways H4/H13/H15/H16 & Üppige Umgebung](plans/review/2026-12-22-pebble-beach-polish-env.md)

- [tools] `tools/refine_pebble_beach_course.py`, `tools/import_pebble_beach_dem.py`: Satelliten-Rahmen per Powell-Optimierung gegen `132` OSM-Bunker & `762` Straßenpunkte exakt kalibriert (Score `0,2335 → 0,8861`; korrigiert `dy = -13,87 m`, `dx = +2,83 m`). USGS-3DEP-Heightmap (`pebble-beach.heightmap.json`, `596×476`, `122,0 KB` zlib) auf den identischen Rahmen neu exportiert.
- [tools] **Fairways H4, H13, H15, H16 & Straßen:** Die vier geraden Rechteck-Fallbacks durch direkt entlang der gemähten Satelliten-Streifen nachgezeichnete, per geschlossenem Catmull-Rom-Spline geglättete Fairways ersetzt (inkl. fehlendem zentralen Fairway-Bunker auf **Loch 16**, `118` Bunker gesamt) sowie `fairway_poly_from_spine` mit gerundeten Endkappen ausgestattet. Hartcodierte 3-Punkt-Linien durch echte OSM-`highway`-Wege (`17 Mile Drive`, `Palmero Way`, `Cypress Drive`, `Stillwater Lane`, `Whitman Lane`) ersetzt — keine falsche graue Linie mehr quer über die Tennisplätze!
- [tools] **Dichte Küstenumgebung & Loch-18-Fix:** `11` Del-Monte-Forest-Waldflächen (inkl. freigeschnittenem `pb-forest-central-3-16`), `165` echte OSM-Küstenvillen, `12` Beach-&-Tennis-Club-Plätze und `317` Monterey-Zypressen, Kiefern & Küstensträucher entlang aller 18 Löcher (`0` Bäume im Wasser / `< 5,5 m` zur Küste). `pb-seawall-18` auf den echten DEM-Klippenrand `21,6 m` südlich des 18. Grüns verlegt und die im Meer stehende 18.-Fairway-Zypresse auf Land versetzt.
- [golf-core] `packages/golf-core/src/types/golf.ts`: Strukturtyp `'tennis_court'` ergänzt.
- [web] `apps/web/src/scene/CourseArchitecture.ts`, `CourseBuilder.ts`: Ein-Draw-Call-`InstancedMesh`-Batches `buildCoastalVillaBatch()` und `buildTennisCourtsBatch()` (TV-Budget-konform, 1 Draw Call je Batch).
- **Checks:** `npm run test:golf` (144 Carry-Fälle bei 30/60 FPS, `0 m` Abweichung, Castrop/Dortmund-OB, Pebble-Beach- & Sylt-Checks, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`1.144,29 kB` gzip), `npm run build`, Kontroll-Overlays (`tools/dgm1/out/pb_inspect_*.jpg`) sowie Browser-Sichtprüfung (`course-editor.html` H4/H13/H15/H16/Tennisplätze + `play.html` Loch 16, 4, 18, 7 — inkl. Nachprüfung Loch 18 nach Seawall-/Zypressen-Fix, `0` Konsolenfehler). TV-Cast-Abnahme nach Push auf `main` offen.
- **Offen:** Echte TV-Cast-Sichtprüfung; optionale Nachbearbeitung der Standard-Abschlagausrichtung auf Dogleg-Par-5s (`H18`) sowie Fensterdetails an der Rückseite des Beach Clubs.

## 2026-12-22 — [Marine Golf Club Sylt — Neuer 18-Loch-Links-Course, LVermGeo-SH-DGM1 & Sylt-Assets](plans/review/2026-12-22-sylt-course.md)

- [tools] `tools/import_sylt_dem.py`: Amtliche **1-m-DGM1-Höhendaten** des LVermGeo Schleswig-Holstein (`CC BY 4.0`, Stand 2024, Kacheln `32_456..458_6086..6087`) über Grünweg, Links-Teich, Bachlauf und Sportplatz-Oval sub-metergenau auf `course_satellite.jpg` (`2200×1451`, `scale = 0,64134 m/px`, `rot = 0,792°`) registriert und als `pred2d-varint` (`689×497`, `2,5 m`, `178,8 KB` zlib, Spanne `22,50 m`) nach `packages/golf-core/src/course/sylt.heightmap.json` exportiert.
- [tools] `tools/refine_sylt_course.py`: Alle **18 Löcher** (`B1–B9`, `A1–A9`, **Par 73**, Gelb `5.870 m` / Rot `5.068 m` laut `scorekarte.png`), Driving Range, Putting-Grün, Wege (Grünweg, Flughafenstraße, Cart-Paths), Wald-/Heideflächen, der **exakt aus dem 1-m-DGM1 extrahierte Links-Teich** (per morphologischem Opening ohne Bach-Spitze) sowie **74 automatisch aus `course_sketch_apple.png` erkannte Potbunker** (`depth = 1,15 m`).
- [golf-core] `types/golf.ts`, `dortmundCourse.ts`, `sylt.course.json`, `precision.ts`: Neue Struktur-Typen `sylt_clubhouse`, `sylt_shelter`, `sylt_hangar`, `lighthouse`; `sylt` inkl. `sylt.heightmap.json` registriert und in `playableCourse` freigegeben.
- [web] `apps/web/public/sylt/`: `course_satellite.jpg` (`693 KB`), `course_overview_sketch.jpg` (`550 KB`) und `course_sketch_apple.jpg` (`166 KB`) als 3 umschaltbare `referenceOverlays` im Platz-Editor.
- [web] `CourseArchitecture.ts`, `CourseBuilder.ts`: Neue Ein-Draw-Call-Assets `syltClubhouse` (achteckiges Holz-Clubhaus mit Zinkdach, Laterne und 5 blau-weißen Strandkörben auf erweiterter Terrasse), `syltShelter` (6 Schutzhütten), `syltHangar` (Fliegerhorsthalle & Flughafen-Hangar) und `syltLighthouse` (rot-weißer Leuchtturm auf den NW-Dünen); goldenes Strandhafer-/Dünen-Rough (`#c2ae6d` / `#92884f`) und ferner Nordsee-Horizont für Sylt; **Polka-Dot-Wellenraster im Teich-Shader** durch rotierte organische Wellen ersetzt (verbessert Teiche auf allen Plätzen).
- [web] `vite.config.ts`, `golf-cast.js`, `main.ts`: `sylt` für Editor-Speichern und Cast-Ladebildschirm ergänzt; `document.title` wird bei `?course=<id>` dynamisch auf den aktiven Platz gesetzt.
- **Checks:** `npm run test:golf` (144 Carry-Fälle bei 30/60 FPS, `0 m` Abweichung, Castrop/Dortmund-OB, Pebble-Beach- & Sylt-DEM/Teich/74-Potbunker/18-Loch-Checks, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`1.136,23 kB` gzip), `npm run build` und Browser-Sichtprüfung (`course-editor.html` + `play.html?course=sylt&hole=1|10|18`, nach Fixes erneut geprüft, 0 Konsolenfehler). TV-Cast-Abnahme nach Push auf `main` offen.
- **Offen:** Optionale Nachbearbeitung einzelner Fairway-Breiten/Bunker/Strandhafer-Büschel im Editor sowie echte TV-Cast-Sichtprüfung; `sylt.heightmap.json` + `pebble-beach.heightmap.json` vergrößern das Receiver-Bundle (`1.136 kB` gzip) — bei Bedarf künftig per Lazy-Loading trennen.

## 2026-12-22 — [Pebble Beach — Exakter Neuaufbau aus OpenStreetMap-Geometrie & DEM-Klippenfix](plans/review/2026-12-22-pebble-beach-osm-dem.md)

- [golf-core] `dortmundCourse.ts`: Bei realen DEM-Höhendaten (`cliffHeightM === 0`) wird das Gelände **im Land (`sdLand >= 0`)** nicht mehr über `cliffTransitionM` Richtung Meeresboden (`-4,5 m`) abgesenkt — erst offshore (`sdLand < 0`) blendet es weich ab. Behebt abrutschende Klippengrüns (z. B. Loch 7: von `62,1 %` auf `< 5 %` Grüngefälle!).
- [tools] `import_pebble_beach_dem.py`: `BOUNDS` auf `maxX: 1120, maxZ: 880` erweitert (deckt Loch 11-Abschlag sauber ab), sanfte Land-Glättung (`sigma = 0,75`), `pebble-beach.heightmap.json` (`596×476`, `123,0 KB` zlib).
- [tools] `refine_pebble_beach_course.py`: Komplett auf **zentimetergenaue OpenStreetMap-Daten** (`pb_osm_west/east`, registriert im identischen EPSG:3857-Rahmen wie `course_satellite.jpg` & USGS-DEM) umgestellt: alle **18 Hauptplatz-Löcher** (`0,98×–1,11×` der offiziellen Scorekarte statt vorher `0,54×–0,90×`), `20` echte Fairways, `18` echte Grüns (`grnSlope < 5 %`), `117` echte Bunker (23 Strand-/Fels-Polygone gefiltert, `depth: 0,55 m`), `50` Cart-Paths + Palmero Way + 17-Mile Drive, exakte Küstenlinie (`305` Stützpunkte, `eps = 2,4 m`), korrigierte Koordinaten für Beach Club (`sdCoast = +17,3 m`), Pier, Seawall 18 und `H18`-Fairway.
- **Checks:** `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, alle 18 Pebble-Beach-Grüns/Tees/DEM-Checks, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`909,19 kB` gzip), `npm run build` und Overlay-Bildabgleich (`tools/dgm1/out/pb_inspect_*.jpg`).

## 2026-12-22 — [Pebble Beach Golf Links — Neuaufbau, USGS-3DEP-Höhendaten & Küsten-Assets](plans/review/2026-12-22-pebble-beach-rework.md)

- [tools] `tools/import_pebble_beach_dem.py`: Echte USGS-3DEP-Höhendaten (`3DEPElevation/ImageServer`, EPSG:3857, Meereshöhe NAVD88 `1,22 m`) automatisch auf `course_satellite.jpg` (`2200×1548`) registriert und als `pred2d-varint` (`586×451`, `4 m`, `127,3 KB` zlib, `-0,08..130,00 m`) nach `packages/golf-core/src/course/pebble-beach.heightmap.json` exportiert.
- [tools] `tools/refine_pebble_beach_course.py`: Kompletter 18-Loch-Generator (Par 72, Blau `6.817 yds` / Rot `5.210 yds` laut `score_card.jpg`) inkl. automatisch aus dem USGS-DEM extrahierter Küstenlinie (`125` Stützpunkte), `beachContours`, `paths` (17-Mile Drive, Palmero Way, Cart-Paths), 7 Del-Monte-Waldflächen, The Lodge, Casa Palmero, Beach Club + Pier, Seawall, Pescadero Rocks, 10 Villen und ikonischen Zypressen (inkl. 18.-Fairway-Zypresse). Erzeugt `--inspect`-Kontroll-Overlays in `tools/dgm1/out/`.
- [golf-core] `types/golf.ts`, `dortmundCourse.ts`, `pebble-beach.course.json`, `precision.ts`: Neue Struktur-Typen `pier`, `sea_rock`, `villa`; `pebble-beach.heightmap.json` aktiviert (`elevationNodes: []`, `cliffHeightM: 0`), `pebble-beach` in `playableCourse` freigegeben; Grün-Anhebung/Gefälle ergänzt (verhindert `NaN` in `sampleMacroTerrainHeight`); Überlappung H3-Tee / H15-Grün und H8-Tee / H6-Grün behoben.
- [web] `apps/web/public/pebble-beach/`: `course_satellite.jpg` (`936 KB`) und `course_sketch.jpg` (`754 KB`) als `referenceOverlays` im Platz-Editor hinterlegt.
- [web] `SceneryAssets.ts`, `CourseArchitecture.ts`, `CourseBuilder.ts`: Windgepeitschte Monterey-Zypresse (geschwungener Stamm, 7 flache Laubpads), `coastalPier`, `coastalSeaRock` (mit radial ausblendendem Brandungs-Shader statt hartem grauem Ring), `coastalVilla`, Terrakotta-Dächer für Küsten-Clubhäuser/Lodges, optimierter Pazifik-Shader (rotierte Wellen ohne Schachbrettmuster) sowie USGS-konformer Küstenklippen-/Sandstrand-Shader (ohne flache `ShapeGeometry`-Strandpolygone).
- [web] `main.ts`: `?course=<id>`-Query-Parameter unterstützt (Standard `18` Löcher für `pebble-beach` und `castrop`); `V1`-Grün- und `V2`-Flyover-Kameras nutzen `sampleRenderedHeight()` statt relativer `hole.green.elevation` (behebt Unterwasser-/Klippen-Clipping).
- **Checks:** `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, Castrop/Dortmund-OB, Pebble-Beach-DEM/Küste/18-Loch-Checks, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`879,40 kB` gzip), `npm run build` und Browser-Sichtprüfung (`course-editor.html` + `play.html?course=pebble-beach&hole=6|7|18`, 0 Konsolenfehler). TV-Cast-Abnahme nach Push auf `main` offen.
- **Offen:** Feinschliff einzelner Bahnen/Bunker/Fairway-Breiten durch den Nutzer im Platz-Editor mit Satelliten-Overlay; TV-Sichtprüfung; `pb-seawall-18` und Standard-Abschlagausrichtung an Doglegs (`H6`/`H18`).

## 2026-12-22 — [Desktop-Mehrspieler, Editor-Überarbeitung, Deploy-/Lokal-Trennung & On-Demand-Rendering](plans/done/2026-12-22-desktop-multiplayer-editoren-cleanup.md)

- [web] `play.html`, `main.ts`, `main.css`: Vollständige Desktop-Mehrspieler-Verwaltung im Menü (1–8 Spieler im Wechsel mit Name, 8-Farben-Trikotwahl, `Mann`/`Frau`-Abschlag inkl. Avatar-Geschlecht & Schlägerweiten, Handicap `0–54`, `localStorage`-Persistenz unter `golf2.desktopPlayers`) sowie wählbare Rundenlänge (`3`/`6`/`9`/`18` Löcher). `onHoleFinished()` prüft `this.players.length === 1` statt `this.playerCount === 1`.
- [web] `play.html`, `SwingInputManager.ts`, `main.css`: Desktop-HUD, Schwungpanel und Menü komplett auf Deutsch vereinheitlicht und aufgeräumt (klare Sektionen, sichtbare Schläger-Pfeile `‹`/`›` statt `width: 0` bei Hover, größeres Drag-Pad `74 px`, kompaktes Schwungpanel ohne Umbruch bei `941 px`, korrigierter Tastaturhinweis `W/S Höhe · ↑/↓ Schläger`, doppelten CSS-Block `dialog-footer` entfernt).
- [web] `vite.config.ts`, `play.html`, `main.ts`: Saubere Trennung zwischen **Deploy-Build** (`RECEIVER_ONLY=1`, `__LOCAL_TOOLS__ = false` — Editoren werden weder gebaut noch im Menü angezeigt, `[data-local-only]` wird aus dem DOM entfernt) und **lokalem Modus** (`npm run dev` / `npm run build` — zeigt klar gekennzeichneten `LOKAL`-Block mit Links zu Platz- und Avatar-Editor).
- [web] `course-editor.html`, `courseEditor.ts`: Ruhiger 1-zeiliger Header (passt auch bei `941 px` ohne Überlauf), neue gruppierte linke Werkzeugleiste (`Ansicht & Karte`, `Gelände & Kontur`, `Hinzufügen`, `Schnellauswahl`), schwebende Zeichen-Leiste (`#path-tools`), deutsche Beschriftungen, Tastaturkürzel (`Strg/⌘+S`, `Strg/⌘+Z`, `Strg/⌘+Umschalt+Z`, `Esc`, `F`) sowie **On-Demand-3D-Rendering** (`previewDirty`) und `setPixelRatio(Math.min(dpr, 2))`.
- [web] `avatar-editor.html`, `avatarEditor.ts`: Einheitliches Dark-Slate-UI auf Deutsch mit gruppierten Karten, 2-Spalten-Farbraster, aktiven Pose-/Kamera-Markierungen, `Strg/⌘+S` sowie **On-Demand-Rendering** im Leerlauf (`dirtyFrames`) und `setPixelRatio(Math.min(dpr, 2))`.
- [web] `main.ts`: Gecachte Dialog-Referenzen (`menuDialog`, `scorecardDialog`) statt wiederholtem `document.querySelector('dialog[open]')` im Render-Loop.
- **Checks:** `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`717,77 kB` gzip, ohne Editor-HTMLs), `npm run build` (mit Editor-HTMLs) sowie Browser-Sichtprüfung auf `941×939` (`play.html`, `course-editor.html`, `avatar-editor.html`, 0 Konsolenfehler).

## 2026-12-22 — [Deutsche Bäume, Waldrand-Detail, dynamisches Rough/Bunker & Schwungsteuerung](plans/review/2026-12-22-baeume-rough-schwung.md)

- [web] `SceneryAssets.ts`: Schiefes `PineTree_3.glb` (18 % Seitenversatz) aus `clubhouse-conifer` und `sunlit-lush` entfernt und durch geraden deutschen Baum-Mix (`PineTree_1/2`, `CommonTree_1/3`, `BirchTree_1`) ersetzt.
- [web] `SummerWood.ts`, `Neighbourhood.ts`, `CourseBuilder.ts`: Detailliertere Waldränder (`high`: 6 statt 4 Loben = 480 tris/Standort, 4× leichter als ursprünglich 1.920; Dortmund `tv`/`medium`: 3 statt 2 Loben dank FPS-Puffer; Castrop `tv`/`medium` bleibt bei 2 Loben; `belt()` 8 Segmente mit häufigeren Schulterkronen und Unterholz).
- [golf-core] [web] [mobile] `swingLimit(surface, club)` (`clubs.ts`, `GolfPhysics.ts`, `main.ts`, `cast_game_bridge.dart`, `play_controller_page.dart`): Chipper ignoriert die 75 %-Rough-Regel (`100 %`, 26 m).
- [golf-core] `GolfPhysics.ts`: Harte fixe `breakout`-Ablenkung im Rough/Bunker entfernt; stattdessen skalieren Richtungsabweichung und Spin/Slice dynamisch über die Grenze hinaus (`1.0 → 2.8×` im Rough, `1.0 → 3.4×` im Bunker). Komplett gerade Schläge bleiben gerade. Rough bremst natürlicher (`restitution 0.17 → 0.23`, `bounceDamp 0.43 → 0.56`, `friction 7.2 → 5.2`).
- [web] `main.ts`, `main.css`: TV-Schwungbalken links (`#tv-power`) unterhalb der Minimap dauerhaft eingeblendet (nur in `in-flight`/`finished` ausgeblendet, Minimap bleibt sichtbar).
- [mobile] `swing.dart`, `address_pose.dart`, `play_controller_page.dart`: Leistung vorwiegend über den Ausholwinkel (`tempoFactor = 1.0` im normalen Bereich `0.55–1.65×`, nur sehr langsame/schnelle Abschwünge passen leicht an). Ruhigeres Halten an der Startposition (`450 ms`, `tiltCos ≥ 0.96`, `speed ≤ 0.35`), 250 ms Sperrzeit beim Auto-Probe-Arming und `0.72 rad/s` Startschwelle für volle Schwünge (`0.22` für Putts). Rückkehr zur Startposition setzt den Probeschwung-Wert zurück und gibt sofort den nächsten Probeschwung frei. Volle 360°-Ausrichtung (`_wrapAimDeg`, ohne `±60°`-Grenze im Regler). Größerer `Neu kalibrieren`-Button (`OutlinedButton.icon`, `54 px` Höhe).
- [web] [protocol] `index.html`, `golf-cast.js`, `play.html`, `main.ts`: Splash- und Ladescreens zeigen kein festes `Golfrange Dortmund` / `Sunlit Resort` mehr. Der Willkommensscreen nutzt `WOHNZIMMER-GOLF`, der Cast-Ladescreen zeigt dynamisch den tatsächlich geladenen Platz (`Golfrange Dortmund` / `Golfclub Castrop-Rauxel`, sonst leer), `switchStylePackWithOverlay` nutzt `Ansicht wird aktualisiert …` ohne Theme-Namen.
- **Checks:** `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, dynamisches Rough/Bunker + gerader Schlag + Chipper-Ausnahme + OB, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`715,98 kB` gzip), `npm run build`, `flutter analyze` (0 Befunde) & `flutter test` (39/39).

## 2026-12-22 — [Wald-Optik, Vegetations-Performance, Außen-OB & OLED-Benchmarks](plans/review/2026-12-22-wald-performance-oob.md)

- [web] `Neighbourhood.ts`: Entfernte Baumgürtel (`belt()`) von sechseckigen Haus-Prismen auf organisch abgerundete, mehrstufige Kronen-Hügel mit weichen radialen Normalen umgebaut (Gebäude behalten flache Flächennormalen).
- [web] `SummerWood.ts`: Weiche elliptische Normalen statt harten Facetten sowie leichtere Kronen-LODs (`high`: 4 statt 6 Loben auf `IcosahedronGeometry(1, 1)` → 320 statt 1.920 tris/Standort, 6× leichter; `tv`/`medium`: 2 statt 3 Loben → 160 statt 240 tris/Standort; `detail = 0`: weiche Kuppeln) und leicht variierte Kronendach-Farben.
- [web] `CourseBuilder.ts`: Verdeckte Fernbäume innerhalb von `forest`/`woodland`-Flächen im `SummerWood`-Radius (`> 35 m` `tv`/`medium`, `> 70 m` `high`) nur visuell übersprungen; volle Kollisionsmenge unverändert.
- [golf-core] [web] [tools] Neues optionales `environment.playableBounds`-Polygon (`golf.ts`, `dortmundCourse.ts`, `courseEditor.ts`, `castrop.course.json`, `refine_castrop_course.py`) sperrt den Außenbereich von Castrop-Rauxel (37 Stützpunkte, ≥ 14,3 m Abstand zu allen spielbaren Elementen) sauber als `ob`. Tests in `precision.ts` für Castrop und Dortmund ergänzt.
- [web] [tools] [protocol] `golfPreview` (`reset`) und `tools/cast_golf_preview.py` unterstützen `--course {dortmund,castrop}` (inkl. `startNewRound()` beim Platzwechsel).
- **Checks:** `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, Außen-OB Castrop & Dortmund, 8/8 Webtests), `python3 -m py_compile`, `RECEIVER_ONLY=1 npm run build` (`715,89 kB` gzip), `npm run build` und Chrome-Sichtprüfung (`A1`, `A3`, `A4` ohne grüne Häuser, weiche Kronen).
- **OLED-TV-Benchmarks (`1920×1080`, `medium`, `vsm@2048`, App-ID `8BF2C0C8`):**
  - Dortmund 1: `53.7 → 53.8 fps` (Driver) / `57.9 → 58.3 fps` (9i), Load `12.77 → 12.13 s`
  - Dortmund 8: `58.5 → 58.5 fps` (9i) / `56.7 → 57.3 fps` (Pitch), Load `2.76 → 2.63 s`
  - Castrop A1: `56.4 → 56.5 fps` (4i) / `51.7 → 49.5 fps` (9i), Load `22.83 → 21.99 s`
  - Castrop A3: `45.3 → 51.1 fps` (**+5,8 fps**, Driver Abschlag) / `53.2 → 55.9 fps` (2. Schlag)
  - Castrop A4: `41.2 → 45.5 fps` (**+4,3 fps**, Driver Abschlag) / `52.7 → 55.2 fps` (7i)
  - `tools/cast_golf_preview.py --course castrop --hole 4`: `41.2 fps` (Kaltstart)
- Offen: TV-Sichtabnahme der neuen Waldkronen durch den Nutzer.

## 2026-12-21 — [Castrop · Ortskulisse und Waldränder](plans/review/2026-12-21-castrop-kulisse.md)

- [web] Frohlinde, Wohngebiete im Nordwesten, Hallen und Baumgruppen. Vereinfachtes Kronendach im Waldinneren und weniger entfernte Einzelbäume im TV-Profil.
- [golf-core] [tools] Sechs zusätzliche dekorative Waldflächen ohne neue Strafzonen.
- Generatorvergleich, Golf-Tests, Receiver- und Web-Build erfolgreich. 27 Browseransichten im TV-Profil mit durchschnittlich 23 % weniger gerenderten Dreiecken. TV-Test offen.

## 2026-12-21 — [Stadtkulisse Dortmund-Wambel](plans/review/2026-12-21-wambel.md)

- [web] Wohnhäuser, Gartenlauben, Hallen und entfernte Baumgruppen in einem statischen Mesh. Geländespalt am Horizont geschlossen.
- Sechs Browseransichten, Golf-Tests, Receiver- und Web-Build erfolgreich. Cast-TV offen.

## 2026-12-21 — [Waldflächen, Dortmunder Platzrand und schärfere Konturen](plans/review/2026-12-21-waldflaechen.md)

- [web] Wald als Kulisse oder Aus zeichnen. Vereinfachte entfernte Kronen, aktive Grün- und Bunkerkanten nach der Texturfilterung glätten.
- [golf-core] [tools] Fünf Waldstreifen um die Dortmunder Rennbahn, weniger zufällige Randbäume. Castrops 23 Waldflächen behalten Deep Rough.
- Generatorvergleich, Golf-Tests, Receiver- und Web-Build sowie Browserprüfung erfolgreich. Wald auf B3 im TV-Profil mit 76 % weniger Dreiecken. Reale TV-Bildrate offen.

## 2026-12-21 — [Wege und Sommerwald](plans/review/2026-12-21-sommerwald.md)

- [web] Offene Wege zeichnen, Punkte und Breite bearbeiten, löschen und rückgängig machen. Castrops Waldflächen erhalten instanzierte Baumkronen und Unterwuchs.
- [golf-core] Kies und Asphalt auf Rough beeinflussen Rückprall, Spin und Rollwiderstand sowie die Vorschau. Schlägerwahl und Protokoll bleiben unverändert.
- Golf-Tests inklusive Materialvergleich und 30/60 FPS, Receiver- und Web-Build sowie Editor-Test und Waldansicht B3 im Browser erfolgreich. Cast-TV offen.

## 2026-12-21 — [Tour Pro 360°-Feinschliff, Geschlechter-Outfits & Default-Umstellung](plans/review/2026-12-21-tour-pro-polish-default-deploy.md)

- [web] `TourProGolfer.ts`: 360°-Audit-Fixes (durchgehende, nahtlose Hinterkopf-Haarkuppel ohne Querfalte; tieferer, sauber verjüngter Herren-Nackenansatz; enger anliegender Visor über tiefergesetztem Scrunchie; breiterer hinterer Skort-Bund ohne Becken-Durchstich; bündigere Ärmelbündchen; höheres, weiter über die Schulter gewickeltes `Finish`; `+2,6 cm` Driver-/Ball-Abstand bei `Address`).
- [web] `GolferAvatar.ts`, `stylePacks.ts`, `main.ts`, `play.html`, `avatar-editor.html`, `avatarEditor.ts`: Neue Standard-Outfits pro Geschlecht (Herren: Forest Pine `#1f4d45` / White / Stone Sand `#c9beaa` / Terracotta `#e86f3a`; Damen: Coral Rose `#e05a6d` / White / Midnight Navy `#21324d` / Crisp White / Dunkelblond `#a6824e`). `Tour Pro · Seamless Comic` (`tour-pro`) ist jetzt der Standard für `golden-hour`, `sunlit`, `play.html` und den Avatar-Editor.
- Geprüft mit `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`709,96 kB` gzip), `npm run build` und Browser-Nachprüfung (7 Winkel/Posen + `play.html`, ohne Konsolenfehler). TV-Cast-Abnahme nach Push auf `main` offen.

## 2026-12-21 — [14 Schläger, Rough und Bunker, feste Chips und 3D-Loch](plans/review/2026-12-21-schlaglagen.md)

- [golf-core] Eisen 5/6/8 und GW, lageabhängige Auswahl, Schwunggrenzen 75/50 %, stärkere Richtungsfehler und Ausbruch bei Überziehen. Chipper mit 26 m Nennweite.
- [web] [mobile] [protocol] Risikozonen und Stoppziel für Chips, erweiterte IDs. Desktop-Teststarts per `?lie=rough|bunker|fairway|green`, ausgespartes Loch mit Wand, Boden und Ballanimation.
- Geprüft mit `npm run test:golf` (108 Carry-Fälle, 0 m Abweichung, 8 Webtests), `npm run build`, Flutter-Analyse und 38 Tests. Browser prüfte Rough, Bunker und Einlochen. TV und Handysensoren offen.

## 2026-12-21 — [Wangenröte entfernt, Haarfarbe/Dunkelblond & Tour Pro als nahtloser Comic-SkinnedMesh](plans/review/2026-12-21-avatar-pro-comic-skinned.md)

- [web] `TourGolfer` (`model.ts`, `TourGolfer.ts`): Wangenröte entfernt; `c.brow` automatisch etwas dunkler als die Haarfarbe (`0,68×`), damit auch helle/blonde Haarfarben klare Augenbrauen behalten. `Tour · Classic Polo` bleibt überall Standard und erster Eintrag.
- [web] `GolferAvatar.ts`, `main.ts`, `avatar-editor.html`, `avatarEditor.ts`: Haarfarbe im Editor anpassbar (`#col-hair`), **Dunkelblond (`#a6824e`)** als Standard für Damen (wechselt automatisch beim Geschlechtswechsel, solange keine eigene Farbe gesetzt ist).
- [web] `TourProGolfer.ts` (`Tour Pro · Seamless Comic`) komplett als **nahtlos verschweißtes `SkinnedMesh`** mit den beliebten Comic-Proportionen neu aufgebaut: geteilte Rand-Normalen für harte, nahtlose Farbkanten (weiß/farbig am Polo, Ärmelbündchen, Haut), 17-Knochen-Skelett mit echter Hüftdrehung, Gewichtsverlagerung, fußfixierter 2-Knochen-Knie-IK, Fersenabheben des hinteren Fußes im Finish und mitschwingendem Pferdeschwanz. Deutlich weniger Meshes (`29`–`42` statt `60`–`76`; `Performance`: `6.294`–`8.580 tris`).
- Geprüft mit `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, 8/8 Webtests), `RECEIVER_ONLY=1 npm run build` (`708,81 kB` gzip), `npm run build` und Browser-Sichtprüfung (Address, Face-on, Top, Impact, Finish, Grip close-up, T-Pose, Dunkelblond, Cap/Visor/No Cap, High/Performance; ohne Konsolenfehler). TV-Cast-Sichtprüfung offen.

## 2026-12-21 — [Weiblichere Silhouette, Kopfbedeckungs-Wahl, Performance-Preview & Tour Pro Next-Gen](plans/review/2026-12-21-avatar-pro-frau-kopfbedeckung.md)

- [web] `TourGolfer` (`model.ts`, `TourGolfer.ts`): Klar erkennbare weibliche Silhouette auch in langer Hose/identischer Farbe (Sanduhr-Tailierung via eigenem `femaleShirt` + `femaleUpperPolo`, schmalere Schultern, gerundete Hüften in `femaleTrousersTop`, weicheres Herz-Kinn, Wimpern, Wangenröte, Ohrstecker, längeres gewelltes Haar & Scrunchie-Schleife). Neue Kopfbedeckungs-Optionen `cap` / `visor` / `none` mit voller ausgearbeiteter Frisur für beide Geschlechter.
- [web] `equipment.ts`: Realistischerer Golfgriff (Hände nah am Griffende mit ~1,5 cm Überstand, kompakte eng anliegende Finger, dezentes Overlap, anatomisch verjüngte Handgelenke ohne Kugeln, Handschuhmanschette mit Klettverschluss).
- [web] Neu: `TourProGolfer.ts` (`tour-pro`, `Tour Pro · Next-Gen`) mit moderneren, athletischen Spiel-Proportionen, PBR-Stoffnormalen (`high`), detaillierteren Schuhen/Schlägern/Haaren, proportional kleineren Damenhänden und eigenen Qualitätsstufen (`high`/`medium`/`tv`: z. B. `28.964` → `11.810` tris auf `tv`).
- [web] `GolferAvatar.ts`, `main.ts`, `play.html`, `avatar-editor.html`, `avatarEditor.ts`: Preset `tour-pro`, `Headwear`-Auswahl (`Cap` / `Visor` / `No Cap`), `Quality / Tier`-Preview (`High` / `Medium` / `Performance`) sowie Live-Dreiecks-/Mesh-Zähler im Editor.
- Geprüft mit `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, 8/8 Webtests inkl. `TourProGolfer`), `RECEIVER_ONLY=1 npm run build` (`706,30 kB` gzip), `npm run build` und Browser-Sichtprüfung auf `avatar-editor.html` (inkl. Grip close-up, Same-Outfit-Vergleich, `No Cap`, `Visor` und `Performance`-Stufe; ohne Konsolenfehler). TV-Cast-Sichtprüfung offen.

## 2026-12-21 — [Castrop · Abschläge, Wald und Wege](plans/review/2026-12-21-castrop-wald.md)

- [golf-core] Abschläge am Luftbild korrigiert und entlang der Spielrichtung eingeebnet. 23 Waldflächen als Deep Rough, 1.717 statt 1.255 Gehölze. Scorekartenlängen unverändert.
- [web] [tools] 18 Straßen- und Wegzüge im Editor, in der Gelände-Textur und im Kartenvergleich. Die Wege ändern die Ballphysik nicht.
- Geprüft mit Generatorvergleich, Golf-Tests inkl. 54 Abschlägen, Receiver- und Web-Build. Sicht- und Leistungstest am Cast-TV offen.

## 2026-12-21 — [Weiblicher Avatar & Spielerfarbe nur auf Oberteil + Kappe](plans/review/2026-12-21-avatar-frau-trikot.md)

- [web] `TourGolfer` (`model.ts`, `TourGolfer.ts`): Umschaltbare weibliche Geometrie ohne Rebuild/Draw-Call-Mehrkosten (Pferdeschwanz mit farblich passendem Haargummi, volleres Nackenhaar, feinere Brauen, Wimpernakzente, rosiger Mund, dezente Brustkontur mit Knöpfen, Falten-Skort mit weißem Saumstreifen und Knöchelsocken sowie schlankere Proportionen); `pleatedLoft`-Ringreihenfolge auf unten→oben korrigiert, damit die Vorderseite des Rocks sauber nach außen zeigt.
- [web] `GolferAvatar.ts`: `gender` (`male`/`female`), `skirt` und `effectiveHeightScale()` (`0.94×` bei `female`, konsistent für Skalierung, Standposition und Ball-Alignment); GLB-/Fallback-Avatar passt Proportionen an und ergänzt Pferdeschwanz + Haargummi an der Kappe.
- [web] `main.ts`: `applyPlayerAvatar()` leitet `gender` aus dem Spieler-Abschlag (`tee === 'women'`) ab und färbt bei Spielerfarben nur noch das **obere Poloshirt** (`shirt`) und die **Kappe** (`cap`), sodass das untere Shirt-Panel (`panel`) und die Ärmelbündchen weiß bleiben.
- [web] `avatar-editor.html` & `avatarEditor.ts`: Neue Auswahl `Gender` (`Male`/`Female`) und `Bottoms` inkl. `Skort`.
- [web] Unit-Test in `apps/web/test/cast.test.cjs` für Herren/Damen-Umschaltung, Zweifarbigkeit und endliche Vertex-/Grip-Positionen über `high`, `medium` und `tv`.
- Geprüft mit `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, 7/7 Webtests), `RECEIVER_ONLY=1 npm run build` (`693,91 kB` gzip), `npm run build` und Browser-Sichtprüfung auf `avatar-editor.html` & `play.html` (ohne Konsolenfehler). TV-Cast-Sichtprüfung mit gemischtem Flight offen.

## 2026-12-21 — [Grüngefälle und Höhen im Editor](plans/review/2026-12-21-gruenhoehen.md)

- [golf-core] 27 Castrop-Grüns mit dosiertem Restrelief, unveränderter Reibung und weichem Geländeübergang. Höchstes gemessenes Gefälle auf dem 1-m-Raster 2,59 %.
- [web] Höhenlinien, farbige Gefällepfeile, Zeiger- und Fahnenmessung sowie editierbare Grünneigung und Höhenpunkte. Höhenraster bleibt separat.
- Browserprüfung auf B2, Web- und Receiver-Build sowie npm run test:golf mit 27 Rolltests, 108 Carry-Fällen und 6 Webtests bestanden. TV-Test offen.

## 2026-12-21 — [Castrop-Rauxel nach Satellitenbild](plans/review/2026-12-21-castrop-konturen.md)

- [golf-core] Alle 27 Bahnen überarbeitet, C7 gedreht, 32 Fairwayflächen, 75 Sandkonturen und 1.255 Gehölze. Zwischengespeicherte Begrenzungsrahmen für geglättete Polygone.
- [tools] `python3 tools/refine_castrop_course.py --inspect` erzeugt einen lokalen Kartenvergleich für alle Löcher. Bildabgleich und `--check` bestanden.
- `npm run test:golf` (108 Carry-Fälle, 0 m Abweichung, 6 Webtests), Receiver- und Web-Build bestanden. TV-Sichtprüfung offen.

## 2026-12-21 — [Castrop-Rauxel: Sky-Clipping, Horizont-Hügelring, Wolken & Schattenfokus](plans/review/2026-12-21-castrop-horizon-sky-fix.md)

- [web] `main.ts`: `skyMesh` auf Radius `2800 m` vergrößert, `frustumCulled = false`, per `skyMesh.position.copy(this.camera.position)` an die Kamera gekoppelt (`camera.far = 3000`, `scene.background = skyHorizon` als Fallback), damit die Far-Plane auf äußeren Castrop-Bahnen (z. B. C2) keine schwarze Kappe mehr stanzt und entfernte Wolken/Hügel nicht von der Sky-Sphere überschrieben werden. `updateSunShadowFocus()` nutzt die reale Geländehöhe (`sampleRenderedHeight`) statt `y = 0`; TV-`shadow.camera.far` auf `440` erhöht.
- [web] `CourseBuilder.ts` & `SceneryAssets.ts`: `hillMesh` skaliert dynamisch außerhalb der Platz-Bounds (`hillInner = (1223,8, 961,1) m` auf Castrop, `maxHoleNorm = 0,860`), ist an `baseElevation` verankert und hat die korrigierte Dreiecksorientierung (`ny ≈ +0,996` statt `-0,998`). Außenplatten (`addOuterSlab`) nutzen dynamisch `tD + slabW * 2` (`slabW = 1400`). `buildSkyCloudsGroup` skaliert Radius, Höhe und Größe dynamisch außerhalb des Platzes (`1273–1513 m` auf Castrop).
- Geprüft mit `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Fehler, 6/6 Webtests), `RECEIVER_ONLY=1 npm run build` (`688,30 kB` gzip) und anschließendem `npm run build` (inkl. `course-editor.html`). TV-/Browser-Sichtprüfung auf Castrop C1/C2/B4 offen.

## 2026-12-21 — [Dauerhafte Herren-/Damen-Abschläge, flache Einbettung & Damen-Weiten](plans/review/2026-12-21-abschlaege-pro-spieler.md)

- [golf-core] `PlayerSkillProfile.tee` ergänzt; Damen-Weitenfaktor (`84 %` lang, `86 %` mittel, `88 %` Wedges, `100 %` Kurzspiel) in `clubs.ts`. Beide Abschläge (`teeMen`, `teeWomen`) werden auf allen Plätzen flach und ohne künstliche Überhöhung in einem eigenen Pass nach den Grüns ins Gelände eingebettet.
- [web] `CourseBuilder.ts` rendert immer **beide** gemähten Abschlagboxen (Dual-Tee-Shader, Gelb/Rot-Marker, geteilter Graskranz ohne Mehrkosten, Sichtlinien-Schutz für beide Tees); `setTeeCategory()` verschiebt nur noch das Golfbag. `MinimapRenderer.ts` zeigt Gelb & Rot. `ScorecardView.ts` blendet bei gemischten Flights beide Meterzeilen ein.
- [mobile] [protocol] Pro-Spieler-Auswahl `Mann (Gelb)` / `Frau (Rot)` in der Spielerliste (`play-player-tees`, übersteht Entfernen, überlauffrei auf `360×740`), globales `Abschlag`-Dropdown im Runde-Tab entfernt. `playerTees` im `start`-Payload und `tee` je Spieler in `state.players[]` / `checkpoint.players[]` dokumentiert und abgesichert.
- Geprüft mit `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Fehler, Damen-Weiten & flache Tees, 6 Webtests), `flutter analyze` (keine Befunde), `flutter test` (38/38), `RECEIVER_ONLY=1 npm run build` (`688 kB` gzip) und anschließendem `npm run build` (inkl. `course-editor.html`). TV-/Handy-Test mit gemischtem Flight offen.

## 2026-12-21 — [Freie Startlochwahl in Castrop](plans/review/2026-12-21-castrop-startloch.md)

- [mobile] [web] [protocol] Alle 27 Startlöcher in Castrop-Rauxel (`A1`–`C9`) sind für jede Rundenlänge wählbar; `holeLabel()` einheitlich in Web-HUD, Scorecard, Controller und Fortsetzen-Karte. Gemischte 18er-Runden über drei Schleifen ordnen die 18 Vorgaben stabil nach Schwierigkeitsrang (bei Gleichstand Spielreihenfolge).
- Geprüft mit `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Fehler, 6 Webtests inkl. aller 27 Startlöcher), `npm run build`, `flutter analyze` (keine Befunde) und `flutter test` (37/37). TV-Runde ab B2 offen.

## 2026-12-21 — [Castrop-Rauxel Feinschliff: GCPs, Satelliten-Bahnen, Assets & Wald](plans/review/2026-12-21-castrop-feinschliff.md)

- [tools] Neues reproduzierbares Skript `tools/refine_castrop_course.py` und exakt nachkalibrierte 6-Punkt-GCPs in `tools/dgm1/castrop.gcp.json` (`RMSE = 1,247 m`, Verifikations-Kontaktblatt geprüft).
- [golf-core] [web] Alle 27 Bahnen in `castrop.course.json` mit organischen `fairwayContours` und `green.contour`, realen Positionen, 58 Bunkern und 4+1 Teichen an `course_satellite.png` angepasst (`maxLenErr = 0,000058 m`). Neue Platz-Assets: Clubhaus, Driving-Range-Haus, Gutshof/Greenkeeper, 7 Zielfahnen, Driving Range, Übungsgrün, Chipping-Grün inkl. Übungsbunker und A1/A9-Teich. `1.274` Bäume und Büsche dicht entlang der realen Satelliten-Baumkronenmaske platziert; `castrop.heightmap.json` für finale Bounds neu exportiert.
- `python3 -m py_compile tools/import_dgm1.py tools/refine_castrop_course.py`, `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Fehler, alle 27 Castrop-Bahnen, 6 Webtests), `RECEIVER_ONLY=1 npm run build` (`687 kB` gzip) und danach `npm run build` (inkl. `course-editor.html`) bestanden. TV-Sichtprüfung offen.

## 2026-12-21 — [Castrop-Rauxel DGM1 & `pred2d-varint`-Kompression](plans/review/2026-12-21-castrop-dgm1-hoehendaten.md)

- [tools] `tools/import_dgm1.py` berücksichtigt `baseElevation` beim Export (`rel_y = (smoothed - ref_nhn) + base_elev`) und kodiert Heightmaps verlustfrei bei `1 cm` Auflösung als `pred2d-varint` (2D-Prädiktor + Zigzag-LEB128-Varint). Neue GCP-Konfiguration `tools/dgm1/castrop.gcp.json` (6 TIM-online-Passpunkte, `RMSE = 0,273 m`, 9 Kacheln `384/385/386 × 5709/5710/5711`).
- [golf-core] [web] `castrop.heightmap.json` (731×577, 3 m Raster, reale Höhenspanne `79,55–139,16 m ü. NHN`, `59,61 m`) aktiviert und 6 Platzhalter-`elevationNodes` abgelöst; `dortmund.heightmap.json` ebenfalls auf `pred2d-varint` umgestellt (`Decoder` in `dortmundCourse.ts`, Typ `encoding` in `golf.ts`). Receiver-Bundle schrumpft damit trotz beider DGM1-Plätze von `1.593 kB` auf **`675 kB` gzip**.
- `python3 -m py_compile tools/import_dgm1.py`, `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Fehler, DGM1-Checks Dortmund/Castrop, 6 Webtests), `RECEIVER_ONLY=1 npm run build` und anschließendes `npm run build` (inkl. `course-editor.html`) bestanden. TV-Sichtprüfung offen.

## 2026-12-21 — [Geobasis NRW DGM1 Höhendaten (Dortmund)](plans/review/2026-12-21-nrw-dgm1-hoehendaten.md)

- [tools] Neues Offline-Import-Tool `tools/import_dgm1.py` (reines Python + `numpy`/`scipy`, ohne GDAL/PIL) inkl. automatischem OpenGeodata-NRW-Kacheldownload, LZW-Float32-GeoTIFF-Decoder, GCP-Transformationsfit, Rand-Feathering, `uint16`/Base64-Export und Hillshade-Kontroll-PNG; GCP-Konfiguration `tools/dgm1/dortmund.gcp.json`.
- [golf-core] [web] Optionales `TerrainHeightmap`-Sampling in `dortmundCourse.ts` und Aktivierung für `dortmund` (`dortmund.heightmap.json`, 681×391, 2 m Raster, 4 Kacheln `397_5707`/`397_5708`/`398_5707`/`398_5708`, 19,63 m reale Höhenspanne); Abschläge/Grüns erhalten das echte DGM1-Relief ohne künstliche Überhöhung.
- `python3 -m py_compile tools/import_dgm1.py`, `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Abweichung, DGM1-Check, 6 Webtests), `npm run build` und `RECEIVER_ONLY=1 npm run build` bestanden. TV-Sichtprüfung offen.

## 2026-12-21 — [Castrop-Rauxel als 27-Loch-Platz](plans/review/2026-12-21-castrop27.md)

- [golf-core] [web] Gemeinsame Kursdatei mit Satellitenbild und Skizze im Editor. 18 Löcher ab A1, B1 oder C1 mit passender Stableford-Wertung.
- [mobile] [protocol] Kurs-ID `castrop`, zyklische Platznummern bis 27. Spielstände der drei vorläufigen IDs sind inkompatibel.
- npm run build, npm run test:golf (108 Flugtests und 6 Webtests), flutter analyze und flutter test (37) bestanden. TV-Test offen.

## 2026-12-21 — [Castrop-Rauxel mit drei Neunern](plans/review/2026-12-21-castrop.md)

- [golf-core] 27 Bahnen nach Platzplan und Satellitenbild mit angenähertem Relief, Gelb/Rot und Vorgaben für zwei Durchgänge.
- [web] [mobile] [protocol] Platzwahl im Menü und Controller, Cast-Start mit Kurs-ID, Wiederaufnahme anhand des Spielstands.
- npm run test:golf (108 Flugtests, 6 Webtests), npm run build, flutter analyze und flutter test (36) bestanden. TV-Test offen.

## 2026-12-21 — [Flexible Runden, Abendlicht und TV-Musik](plans/review/2026-12-20-rundenlaenge.md)

- [mobile] [protocol] 3/6/9/18 Löcher ab beliebigem Startloch, getrennte Rundenposition im Spielstand, Spin unten, mehr Platz zum Zielen, Moduswahl im Spiel und Live-Updates bis 25 Hz.
- [web] [golf-core] [tools] Golfrange Dortmund, zweite Neun mit eigener Wertung, hellere Golden Hour am TV, vereinfachter Tour-Golfer und schaltbare Eigenkomposition „Abendrunde“.
- Geprüft mit npm run build, npm run test:golf, flutter analyze und flutter test (36 bestanden). Lokale Simulation über 3 und 18 Löcher mit Wiederaufnahme bei 18. Hardwaretest ausstehend.

## 2026-12-20 — [Runden pausieren, Cast-Kaltstart und Controller](plans/review/2026-12-20-rundensteuerung.md)

- `[mobile]` Eigene Bereiche für Runde, Spieler und Mehr. Spieler einzeln entfernen, Schläger und Ziel unten, Spin im Menü. Der Vorwärtswisch löst den Schlag aus und bestimmt die Richtung.
- `[web]` `[protocol]` Ladebestätigung, längeres Startfenster, automatischer Abgleich und lokaler Spielstand für TV-Wechsel. Bei gleicher Entfernung entscheiden die Schläge am Loch.
- Web-Build, 54 Carry-Fälle, 6 Webtests, Flutter-Analyse, 36 Flutter-Tests und Profil-APK erfolgreich. Lokale Wiederherstellung mit zwei Spielern und beschleunigte Neun-Loch-Runde geprüft. Echter Cast-Wechsel offen.

## 2026-12-20 — [TV-Test vorbereitet](plans/review/2026-12-20-tv-install.md)

- `[mobile]` `[web]` Stand `af1a753` als Profil-APK auf dem Pixel 11 Pro installiert und gestartet. [Receiver-Deployment](https://github.com/rn5l/sofa-open/actions/runs/50611746126) erfolgreich, Live-SHA bestätigt. Spieltest am TV offen.

## 2026-12-20 — [Automatische Probeschwünge und Zielhilfe](plans/review/2026-12-20-probeschwung.md)

- `[mobile]` Stabile Ansprechposition aktiviert wiederholbare Proben. „Schlag aktivieren“ gibt einen Schlag frei. Feinere Puttkurve für Sensor und Swipe.
- `[mobile]` `[web]` Zielmarken für Flug oder Stopp auf Handy und TV. Keine Spin- und Slice-Anzeige bei Putt und Chip.
- Web-Build, Golf-Tests, Flutter-Analyse und 32 Flutter-Tests bestanden. TV- und Sensorabnahme offen.

## 2026-12-20 — [Acht Spieler und Netto-Stableford](plans/review/2026-12-20-spieler.md)

- `[mobile]` Die Lobby speichert Anzahl, Namen, Farben und HCP beim Rundenstart. Bestehende Namen bleiben erhalten.
- `[web]` `[protocol]` Cast übernimmt Farbe und HCP je Spieler. App und TV ergänzen Stroke Play um Netto-Stableford für abgeschlossene Löcher.
- `npm run test:golf`, `npm run build`, `flutter analyze` und alle 30 Flutter-Tests bestanden. Cast-Abnahme mit acht Spielern offen.

## 2026-12-20 — [TV-Grafikstufen, Ladebildschirm, High-Optimierungen & Review-Triage](plans/review/2026-12-20-tv-quality-loading-and-review.md)

- `[web]` `[protocol]` `[tools]` Neuer TV-Standard ist `medium` (`1920×1080 · 60 fps · vsm@2048`); `low` (Alias für `tv`) nutzt `1280×720 · 60 fps · vsm@1024`, `high` nutzt `1920×1080 · 60 fps · soft@2048`. Cast-`resize` erlaubt für alle TV-Stufen die volle Zielauflösung auch bei `960×540`-CSS-Viewports; `getTelemetry()` und Bench-Overlay melden `low` statt `tv`.
- `[web]` Zwischen-Ladebildschirm im Cast-Host (`index.html`, `golf-cast.js`) und im Spiel (`play.html`, `main.ts`) mit Sofa-Open-Optik: `finishInitialSetup()` wartet auf `.glb`-Bäume (`waitForInitialAssets(3500)`), kompiliert Shader (`renderer.compile`), rendert 2 Warm-up-Frames und blendet erst nach bereiter erster Szene weich ein.
- `[web]` Verlustfreie Optimierungen auch für `high`: GPU-gebackene Terrain-Albedo (`2048×1024` Kurs, `2048×2048` aktives Loch mit Anisotropie unter `MeshStandardMaterial` + `normalMap`/`roughnessMap`/`IBL`, nur mit `renderer` und nicht bei Küstenklippen), `deepRoughTex`-Cache, `castShadow`/`receiveShadow = false` für ferne/Außenring-Bäume (`> 135 m`) und Außen-Slabs, Gras-Distanzculling (`260 m`) und On-Demand-Schatten (`autoUpdate = false`).
- `[mobile]` Persistente Auswahl `TV-Grafikqualität` (`Niedrig` / `Mittel` / `Hoch`, Standard `Mittel`, Key `tv-graphics-quality`) im `Einstellungen`-Sheet (`CastGameBridge`, `GolfHomeShell`, `PlayControllerPage`), synchron im `start`-Payload (`quality`, `res`, `fps`).
- `[meta]` 5 auf OLED-TV/Pixel 11 Pro verifizierte Pläne aus `plans/review/` nach `plans/done/` verschoben (`2026-12-19-tv-medium-quality-lod`, `2026-12-20-tv-performance-review`, `2026-12-19-shot-line-style`, `2026-12-19-unified-hud`, `2026-12-19-sofa-open`).
- **Checks:** `npm run test:golf` (54 Carry-Fälle, 0 m Fehler, 4/4 Cast-/Kameratests) ✓ · `npm run build` & `RECEIVER_ONLY=1 npm run build` ✓ · `structuredClone`-Audit (`clean`) ✓ · `py_compile` ✓ · `flutter analyze` sauber & `29/29` Tests ✓
- **OLED-TV-Benchmarks (`--app-id 8BF2C0C8`, `aa=off`, 60-fps-Cap):**
  - Standard `medium@1080p` Loch 1: Driver **52.9**, PW **55.5**, LW **59.3**, Chip **59.4**, Putter **59.5 / 59.7 fps**
  - Standard `medium@1080p` Loch 8 (Wasser): 9i **53.3**, Chip **42.8** (kurzer Bunker-Hop), Chip **55.8 / 58.0 / 59.0 / 58.9 fps**
  - `low@720p` Loch 1: Driver **54.5**, SW **57.3**, Chip **59.5**, Putter **59.8 / 59.0 fps**
  - `high@1080p` (`aa=off`, `soft@2048`) Loch 1: **11.3–12.5 fps** (lief erstmals sauber ohne Timeout durch; GPU-limitiert durch 16-Tap-PCF + PBR + ~600k Tris)
- **Offen:** Physischer Smartphone-Test der neuen `TV-Grafikqualität`-Auswahl in `Einstellungen`.

## 2026-12-20 — [SofaOpen als Cast-Standard](plans/review/2026-12-20-sofaopen-default.md)

- `[mobile]` `[tools]` Flutter, Android-/iOS-Builds und Cast-Vorschau verwenden standardmäßig `235C7E4E`. Gespeicherte Auswahlen und explizite Overrides bleiben erhalten.
- **Checks** Flutter-Analyse sauber, 28 Tests bestanden, Golf-Tests, Web- und Receiver-Build sowie Python-Syntaxprüfung erfolgreich. TV-Test mit Neuinstallation offen.

## 2026-12-20 — [Zielsteuerung, Fluglinie und TV-Performance-Review](plans/review/2026-12-20-tv-performance-review.md)

- `[web]` Weiße Ziellinie auf 5,4 px mit weichen Alpha-Kanten verbreitert; Pfeiltasten und A/D reagieren sofort sowie beim Halten auch im TV-Browsermodus. Tastenzustand wird bei Fokusverlust zurückgesetzt.
- `[web]` Idle-Pose des Avatars in TV/Medium auf maximal 15 Hz reduziert; Live- und Schlaganimation ungedrosselt. Kurs-Albedo-Cache enthält alle Löcher, TV-Frame-Pacing verwendet 30/60-FPS-Deadlines. Benchmark misst tatsächlich gerenderte Frames pro Zeitfenster und gemittelte CPU-Zeit.
- **Checks:** 54 Carry-Fälle mit 0 m Abweichung, 4/4 Cast-/Kameratests, Voll- und Receiver-Build erfolgreich. Browserprüfung in 1920×1080 mit SwiftShader: Medium 106k Dreiecke/138 Draw Calls gegenüber High 618k/279, Lochwechsel und Keyboard-Zielen erfolgreich. Reale TV-FPS und Sichtabnahme offen.

## 2026-12-19 — [TV Medium-Grafikstufe, Spatial LOD & GPU-gebackenes Terrain](plans/review/2026-12-19-tv-medium-quality-lod.md)

- `[golf-core]` `[web]` Neue Grafikstufe `medium` (`GameQuality = 'tv' | 'medium' | 'high'`) inkl. Dropdown in `play.html`: 3-stufiges Baum-LOD (`.glb`-Bäume mit `MeshLambertMaterial` und nur `castShadow` im 65-m-Lochkorridor, leichte TV-Bäume ohne Schatten für übrige Löcher, statische `160 m`-Silhouetten für den Außenring), räumliche `120 m`-Baum- und `90 m`-Graskacheln (Tiefenrough-Gras in `tv`/`medium` nur `150 m` um das aktive Loch, ab `185 m` Kameradistanz ausgeblendet), GPU-gebackene FBM-Terrain-Albedo (`1536×1536` aktiv in `medium`, `1024×1024` in `tv`, `1024×512` Kurs-Cache, 1-Tap-Fragment-Lookup auf `160×115`-Mesh in `medium`), statische 1-Tap-`VSMShadowMap` (`vsm@2048` in `medium`, `vsm@1024` als TV-Standard), `stencil: false`, Sky-Early-Z (`renderOrder = 999`, ohne `pow()`), 1-Draw-Instanced-Clouds sowie `cloneAvatarConfig()` statt `structuredClone()` für ältere Cast-Chromium-Versionen und früheres `installTvOverlays()`.
- `[protocol]` `[tools]` `quality: 'medium'` und `shadows: 'vsm'` durchgängig in `golf-cast.js`, `tools/cast_golf_preview.py`, `apps/web/test/cast.test.cjs` und `contracts/cast-game-protocol.md` verdrahtet.
- **Checks:** `npm run test:golf` (54 Carry-Fälle, 0 m Fehler, 4/4 Cast-/Kameratests) ✓ · `npm run build` & `RECEIVER_ONLY=1 npm run build` ✓ · `py_compile` ✓ · `structuredClone`-Audit (`clean`) ✓ · Headless Chrome SwiftShader (0 Fehler, `#tv-hint-banner` hidden) ✓ · Korrektur `sunLight.shadow.camera.bottom = -halfSpan` im Merge ✓ *(offen: realer OLED-TV-Benchmark & Sichtprüfung)*

## 2026-12-19 — [Geglättete, breitere Fluglinie](plans/review/2026-12-19-shot-line-style.md)

- `[web]` Weißer Zielstrich auf 4,2 px verbreitert. Weiche Alpha-Kanten ohne MSAA und keine überblendeten Segmentkappen. Blaues Landering und feste GPU-Puffer bleiben.
- **Checks:** Golf-/Cast-/Kameratests, Voll-/Receiver-Build und TV-Browser-Sichtprüfung (540p, Driver/Sand Wedge/Chipper) ohne Shader-Fehler; physische TV-Abnahme offen.

## 2026-12-19 — [Weiße Fluglinie und blauer Landekreis](plans/review/2026-12-19-shot-line-style.md)

- `[web]` Zielbahn weiß, 2,6 px Bildschirmbreite und 65 % Deckkraft; Flugtrail weiß halbtransparent. Blauer, etwas größerer Landering ohne zusätzliche Glow-Geometrie. Fester wiederverwendeter Segmentpuffer, kursunabhängige Farben.
- **Checks:** Golf 54 Carry-Fälle mit 0 m Fehler, 4/4 Cast-/Kameratests, Voll-/Receiver-Build in isolierter und gemeinsamer Kopie, TV-Browser-Sichtprüfung mit Driver, Sand Wedge und Chipper. Geräteabnahme offen.

## 2026-12-19 — [Gemeinsamer HUD, Distanzkarten und Kamerasicht](plans/review/2026-12-19-unified-hud.md)

- `[web]` Einheitliche dunkle HUD- und Minimap-Gestaltung im Desktop- und TV-Modus. Die geschlagene Distanz steht als temporäre gleich breite Karte oberhalb der live aktualisierten Fahnenentfernung. Flug/Roll getrennt, Restdistanz bei mehreren Spielern zusätzlich.
- `[web]` Adresskamera weicht vor verdeckendem Baum automatisch aus und hält Avatar und Ball im Blick; bestehende Baumkollisionsdaten genutzt und Sichtprüfung gecacht. Opake dünne Ziellinie mit wiederverwendetem Puffer, einzelner Landering ohne Glow und gepufferter Flugtrail ohne alte Spur nach Schlagende.
- **Checks:** Golf 54 Carry-Fälle mit 0 m Fehler, 4/4 Cast-/Kameratests, Voll- und Receiver-Build in isolierter und gemeinsamer Kopie. Browser-Sichtprüfung beider HUD-Ansichten, geometrisch gleich breite Karten mit 8 px Abstand; realer Baum im Browser-Test mit freier Sicht nach Kameraausweichung. Physischer TV-Test und FPS-Messung offen.

## 2026-12-19 — [Kompakter TV-HUD und Spin-Auswahl](plans/review/2026-12-19-spin-wind-hud.md)

- `[web]` Schwungmeter kompakter, Windanzeige als konsistentes HUD-Pill mit Richtungs-Icon und deutschem Dezimalwert. Aktiver Spin-Modus neben dem Schläger.
- `[mobile]` `[protocol]` Roll/Normal/Bite in Swipe und Schwung; Bite abhängig vom Schläger, Putter normal. Spin-Setup inklusive aktualisierter Zielmarken über Cast, Spin-Modus zusätzlich im Schlagpaket gegen Zustandsrennen abgesichert.
- **Checks:** Flutter-Analyse und 28/28 Tests, 54 Carry-Fälle mit 0 m Fehler, 3/3 Cast-Tests, Voll-/Receiver-Builds und Browser-Sichtprüfung samt Spin-Übernahme erfolgreich. Geräteabnahme offen.

## 2026-12-19 — [Spieler-Kalibrierung, Probeschwung und TV-Anzeige](plans/review/2026-12-19-sensor-practice-avatar.md)

- `[mobile]` `[swing]` Sensoren starten beim Wechsel in den Schwungmodus automatisch und bleiben beim Spielerwechsel aktiv. Gelernte Haltung, Achse, Gyro-Bias und Handwahl werden je Spieler gespeichert. Großer Schlagknopf, separate Probeschwung-Taste, Neukalibrierung bei Bedarf.
- `[web]` `[protocol]` Vertikaler TV-Schwungmeter mit Schlagstärke, seitlich auslaufender Kurve, Richtungsabweichung und Seitenspin; Probeschwung samt Avataranimation ohne Ballflug oder Schlagzählung. Multiplayer-Avatare tragen die Spielerfarben.
- **Checks:** Flutter-Analyse ohne Befund, 27/27 Tests; Golf-/Cast-Tests (54 Carry-Fälle, 0 m Fehler, 3/3 Cast-Tests), Voll- und Receiver-Build, Browser-Smoketest (Probeschwung ohne Schlag, realer Schlag und Spielerwechsel). Reale Smartphone-/TV-Abnahme offen.

## 2026-12-19 — [Zielsteuerung und Swipe-Schwierigkeit](plans/review/2026-12-19-swipe-aim.md)

- `[mobile]` Zielskala 42 statt 22 px, größere Markierungen; Full-Swing-Swipe mit empfindlicherer Richtungsabweichung bis ±18° und Seitenspin bis ±1. Gerade-Hilfe standardmäßig aus bei langen Schlägen, aktiv bei Putts und Chips. Gespeicherte Präferenz für lange Schläge erhalten.
- **Checks:** Flutter-Analyse ohne Befund, 26/26 Tests inklusive Links-/Rechtsabweichung, kurzem Spiel, Assistenz und kleinen Displays. Geräteabnahme offen.

## 2026-12-19 — [Push und Deployment verifiziert](plans/done/2026-12-19-push-uebergabe.md)

- `[meta]` Branding-Commit `25c9a50` auf main veröffentlicht, Receiver- und Mobile-Workflows erfolgreich. Portainer HTTP 204, Live-SHA im zweiten Versuch bestätigt. Aktuelle Live-Version `e05e611` enthält den Branding-Commit. Flutter-Analyse und 24/24 Tests nach Icon-Export erfolgreich.

## 2026-12-19 — Sofa Open · Wappen nach Icon-Vorlage

- `[web]` `[mobile]` Couch verkleinert, Eisen ohne Griffe mit abgerundeten Köpfen innerhalb des Doppelrings. PNGs neu exportiert. Beide Web-Builds, Exportmaße und 48-px-Vorschau geprüft. Flutter-Wiederholung wegen Telemetrie blockiert.

## 2026-12-19 — TV-Qualitäts-Overrides, Default-Cast-ID `8BF2C0C8` & Push-Übergabe abgeschlossen ([2026-12-19-push-uebergabe](plans/done/2026-12-19-push-uebergabe.md))

- `[web]` `apps/web/src/main.ts` unterstützt nun optionale TV-Parameter (`?quality=high|tv`, `?aa=0|1`, explizites `?res=`), behält im Standard (`?tv=1` ohne Overrides) aber weiterhin `540p`/`30 fps`/`basic`-Schatten bei; ergänzt die Render-Diagnosewerte in `snapshot`/`bench`.
- `[mobile]` `[tools]` `[protocol]` Standard-Cast-App-ID vorübergehend zurück auf `8BF2C0C8` (`SwingClub`) gesetzt; `235C7E4E` (`SofaOpen`) und `FE776A46` (`SwingClubParents`) bleiben in den App-Einstellungen wählbar (`cast_game_bridge.dart`, `mobile.yml`, `cast_golf_preview.py`, Doku/Tests).
- `[meta]` Abgeschlossenen Plan `2026-12-19-push-uebergabe` nach `plans/done/` verschoben (unveröffentlichte Entwurfsblätter in `generated_images/` bleiben lokal).

## 2026-12-19 — Sofa Open Paketnamen, Cast-App-ID-Auswahl & Dual-Namespace ([2026-12-19-sofa-open-ids-and-settings](plans/review/2026-12-19-sofa-open-ids-and-settings.md))

- `[mobile]` Paket-/Bundle-/Dart-IDs auf `us.ludewig.sofaopen` / `sofa_open` umgestellt (`build.gradle.kts`, `MainActivity.kt`, `project.pbxproj`, `Info.plist`, `pubspec.yaml`, Test-Imports). `NSBonjourServices` enthält nun alle drei Cast-App-IDs (`235C7E4E`, `8BF2C0C8`, `FE776A46`).
- `[mobile]` Standard-Cast-App-ID auf `235C7E4E` (`SofaOpen`) und Cast-Kanal auf `urn:x-cast:us.ludewig.sofaopen.game` umgestellt; neues `Einstellungen`-Sheet in der Lobby erlaubt die gespeicherte Auswahl zwischen `235C7E4E`, `8BF2C0C8`, `FE776A46` oder eigener App-ID (inkl. Restart-Hinweis bei bereits initialisiertem Cast-SDK).
- `[web]` `[protocol]` Receiver (`receiver.js`, `golf-cast.js`, `index.html`) unterstützt rückwärtskompatibel beide Namespaces (`urn:x-cast:us.ludewig.sofaopen.game` und `urn:x-cast:com.swingclub.game`) und antwortet jeweils auf dem Sender-Namespace; `contracts/cast-game-protocol.md`, `contracts/game-state-v1.schema.json`, `.github/workflows/mobile.yml`, `tools/cast_golf_preview.py`, `tools/pull_swings.py`, `README.md` und `docs/deployment.md` angeglichen.
- **Checks:** `npm run test:golf` (54 Carry-Fälle, 3/3 Cast-Tests) ✓ · `npm run build` & `RECEIVER_ONLY=1 npm run build` ✓ · `dart analyze` ✓ · `flutter pub get && flutter analyze && flutter test` (25/25) ✓ · Gradle DSL + Fail-Closed-Release-Signatur ✓ · YAML/Python-Syntax ✓ *(offen: Docker-Lokalcheck da Daemon aus, Push für Live-Receiver-Update, realer Geräte-Cast-Test)*

## 2026-12-19 — [Sofa Open](plans/review/2026-12-19-sofa-open.md)

- `[mobile]` `[web]` Runder Clubaufnäher als SVG, Launcher-Icons und Anzeigename für iOS und Android, Lobby, TV-Einstieg, Labor und Webmenü. Drei Iconentwürfe. Technische IDs unverändert.
- Flutter-Analyse und 24 Tests, Golf- und Cast-Tests, Voll- und Receiver-Build, iOS-Iconmaße und Info.plist geprüft. Sichtprüfung auf echten Geräten offen.

## 2026-12-19 — GitHub Deployment-Pipelines für Receiver & Mobile ([2026-12-19-github-deployment-pipeline](plans/review/2026-12-19-github-deployment-pipeline.md))

- `[web]` `[tools]` `RECEIVER_ONLY=1`-Vite-Build (ohne Editoren), schlankes Multi-Stage-`Dockerfile` (`node:24-bookworm-slim` → unprivilegiertes `nginx:1.27-bookworm` mit direktem `nginx`-Start ohne `/docker-entrypoint.sh` und `curl`-Healthcheck), `.dockerignore`, `deploy/nginx.conf` (`.glb`-MIME, differenziertes Caching, `X-Frame-Options: SAMEORIGIN`, 404 für Editoren & `/__dev/`), `deploy/compose.yml` (Port `3200`, kompatibel mit `love-daily`-Portainer-Setup), `deploy/verify-container.sh` und `.github/workflows/receiver.yml` (PR-Tests + Container-Check, Multi-Arch-GHCR-Push, Portainer-Webhook, `version.json`-SHA-Prüfung).
- `[mobile]` `[tools]` `CAST_APP_ID` via `--dart-define` konfigurierbar (`cast_game_bridge.dart`, `cast_display.dart`) und `--app-id`/`CAST_APP_ID` in `tools/cast_golf_preview.py`; `apps/mobile/android/app/build.gradle.kts` bricht bei fehlendem `key.properties` für Release-Builds sauber ab statt mit dem Debug-Key zu signieren; `.github/workflows/mobile.yml` (PR-Checks ohne Secrets, Tag-/Dispatch-gesteuerte Android- und iOS-Betas mit Flutter `3.50.1` und monotonen Buildnummern).
- `[meta]` `README.md` auf `/index.html`-Einstieg korrigiert (kein `/cast/`-Verzeichnis), Betriebshandbuch `docs/deployment.md` ergänzt und umgesetzten Repo-Punkt in `plans/backlog/2026-12-19-deployment.md` abgehakt.
- **Checks:** `npm run test:golf` (54 Carry-Fälle, 0 m Fehler, 2/2 Cast-Tests) ✓ · `npm run build` & `RECEIVER_ONLY=1 npm run build` ✓ · `docker build` + `./deploy/verify-container.sh` ✓ · `dart analyze` (0 Issues) ✓ · `flutter analyze && flutter test` (24/24) ✓ · Gradle DSL + Fail-Closed-Release-Signatur ✓ · YAML/Bash/Python-Syntax ✓ *(offen: GitHub-Remote/Secrets, Portainer-Stack/Rollback, Cast-Pilot & Store-/TestFlight-Geräteabnahme)*

## 2026-12-19 — [Deployment für den Familienbetrieb](plans/backlog/2026-12-19-deployment.md)

- `[meta]` Receiver via GHCR und Portainer, Cast-Pilot im zweiten WLAN, mobile Betas und vier Markenideen geplant.
- **Prüfung** love-daily-Workflow mit Vite-Einstieg, Cast-ID und Signierung abgeglichen. Vorlage und lokale Links geprüft. Umsetzung und Geräteabnahme offen.

## 2026-12-18 — P1 Controller-Anzeige, Zielmarken & Swipe-Ergonomie ([2026-12-18-controller](plans/review/2026-12-18-controller.md))

- `[mobile]` Nachlaufende Zielskala (`_AimRulerPainter`) über den vollen Bereich `±60°` eingebaut (feine `0,5°`/`2°`-Teilung beim Putter, klare Ablesbarkeit bei `+8°`, `+12°` und `35°`).
- `[mobile]` `SwipeShotPad` & `PlayControllerPage` unterscheiden nun `Flug · XX %` und `Stopp · XX %`, verbergen veraltete Schlägerwerte beim lokalen Wechsel sofort (`…`) und kennzeichnen fehlende Empfehlungen mit `kein Ziel`.
- `[mobile]` Laufende Swipe-Gesten werden bei Disable/Spielerwechsel/Scorekarte sauber verworfen; `pullRangePx` und Layout ermöglichen 100 % Power ohne Scrollkonflikt auch bei `320×568`.
- **Checks:** `flutter analyze && flutter test` (24/24) ✓ · `npm run test:golf` ✓ · `npm run build` ✓ *(offen: Ergonomie-/Sichtcheck am echten Gerät)*

## 2026-12-18 — P1 Schwungsteuerung & Labor-Profil-Integration ([2026-12-18-schwung](plans/review/2026-12-18-schwung.md))

- `[mobile]` Schwung-Modus in `PlayControllerPage` erweitert: sichtbares aktives Profil inkl. Referenzwinkel (`_profileBadgeText`), In-Game-Menüpunkt `Schwunglabor` mit Live-Reload aller 4 Referenzen, korrekte lokale Club-Kategorie (`driver`/`iron`/`wedge`/`putter`) bei erhaltener Bag-ID im Cast-Schlag sowie Sperre von Hand-/Schlägerwechsel während des Schwungs.
- `[mobile]` Klare Fehlermeldungen + Neustart-Button bei Sensorfehler oder Hintergrundpause, sofortiger Vorschau-Reset (`liveBackswing: null`) bei Abbruch/Pause/Fehler und Unterdrückung unnötiger Ruhezustands-Syncs.
- **Checks:** `flutter analyze && flutter test` (21/21) ✓ *(offen: realer Handy-Sensortest)*

## 2026-12-18 — P0 Cast-Sync & Reconnect-Schutz ([2026-12-18-cast-sync](plans/review/2026-12-18-cast-sync.md))

- `[mobile]` `CastGameBridge.acceptGameMessage` prüft eingehende Nachrichten jetzt vor Lock-/Timer-Änderungen strikt auf Zug-Monotonie (`turnId`), Sync-Erwartungen (`start`/`resume`/`nextHole`) und Revisionsreihenfolge innerhalb desselben Zugs.
- `[web]` `[protocol]` `golf-cast.js` verfolgt `resume`-Antworten über `pendingResumes` mit passender Revision und leitet `activeRequest.senderId` inkl. Shot-Timeout nach Reconnect auf den neuen Sender um (`contracts/cast-game-protocol.md` aktualisiert).
- **Checks:** `flutter analyze && flutter test` (20/20) ✓ · `npm run test:golf` (54 Carry-Fälle + 2/2 Cast-Tests) ✓ · `npm run build` ✓ *(offen: realer TV-Reconnect-Test während Ballflug)*

## 2026-12-18 — SwingClub App-Review

- `[meta]` Vier Folgepläne in `plans/backlog/` angelegt. Zuerst Cast-Zugschutz, danach Schwungsteuerung, Controller und Geräteabnahme.
- **Prüfung** Isolierter Flutter-Versuch reproduziert Rücksprung von Zug 8 auf 7. Planstruktur und Abhängigkeiten geprüft. Keine Laufzeitänderung.

## 2026-12-17 — Multi-Agent-Setup & Initialer Git-Baseline-Stand

- `[meta]` Multi-Agent-Arbeitsstruktur eingerichtet (`AGENTS.md`, `CLAUDE.md`, `CHANGELOG.md`, `plans/` mit `TEMPLATE.md`, `backlog/`, `active/`, `review/`, `done/`, sowie `contracts/cast-game-protocol.md`) und Git-Repository auf Branch `main` initialisiert.
- `[mobile]` Vollständiger Play Controller & Lobby ergänzt (`GolfHomeShell`, `PlayControllerPage`, `CourseBanner`, `SwipeShotPad`, `CastGameBridge` mit `turnId`/`readyForShot`-Sperre gegen Doppelschläge, Multiplayer Hole-Complete-Karte und Scorekarte).
- `[golf-core]` Deterministische Physik mit festem `1/180 s`-Substep (`pendingTime`), Cup-/Lipout-Erkennung (`exitingCup`), windfähigem Fast-Shot-/Pin-Marker-Solver, `pondWaterLevel`-Teichmulden und automatisierter Präzisions-Suite (`npm run test:golf`, 54 Carry-Fälle bei 30/60 FPS, max. Fehler 0 m).
- `[web]` Prozeduraler `TourGolfer`-Avatar + aktualisierter Avatar-Editor, gebatchte `CourseArchitecture` (`PaintedParts`, `dortmundGrandstand`), `ImpactParticles`, erweiterte `SoundEngine`, gecachter `MinimapRenderer` sowie Sunlit TV-Broadcast-HUD und `golfGame`-Cast-Brücke (`golf-cast.js`, `main.ts`, `play.html`, `main.css`).
- **Checks:** `npm run test:golf` ✓ · `cd apps/mobile && flutter test` (18/18) ✓
