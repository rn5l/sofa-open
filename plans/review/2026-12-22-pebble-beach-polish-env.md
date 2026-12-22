---
id: 2026-12-22-pebble-beach-polish-env
status: review
owner: Antigravity
areas: [tools, golf-core, web]
touches: [tools/import_pebble_beach_dem.py, tools/refine_pebble_beach_course.py, packages/golf-core/src/course/pebble-beach.heightmap.json, packages/golf-core/src/course/pebble-beach.course.json, packages/golf-core/src/types/golf.ts, apps/web/src/scene/CourseBuilder.ts, apps/web/src/scene/CourseArchitecture.ts, CHANGELOG.md]
depends_on: [2026-12-22-pebble-beach-osm-dem]
---

# Pebble Beach — Exakte Satelliten-Kalibrierung, Fairways H4/H13/H15/H16 & Üppige Umgebung

## Ziel & Motivation
In den Nutzer-Screenshots aus `course-editor.html` waren drei Punkte sichtbar:
1. Das Satellitenbild (`referenceOverlays[0]`) war gegenüber den OSM-/DEM-Konturen leicht nach oben links verschoben (bzw. alle Formen leicht nach unten rechts).
2. Die synthetischen Rechteck-Fairways auf **H4, H13, H15 und H16** hatten unnatürliche Formen (schnitten über Straßen, Sandflächen und Abschläge).
3. Die Umgebung wirkte noch karg (nur 15 Einzelbäume, 6 Wald-Polygone, 10 Villen).

## Arbeitsschritte
- [x] `referenceOverlays` & `import_pebble_beach_dem.py` per Powell-Optimierung gegen `132` OSM-Bunker & `762` Straßenpunkte exakt kalibriert (Score `0,2335 → 0,8861`; `dy = -13,87 m`, `dx = +2,83 m`) und Heightmap neu exportiert (`596×476`, `122,0 KB` zlib)
- [x] Echte, organische Fairways für **H4, H13, H15, H16** direkt von den gemähten Satelliten-Streifen nachgezeichnet und mit geschlossenem Catmull-Rom-Spline geglättet (inkl. zentralem Fairway-Bunker auf H16; `118` Bunker gesamt) + `fairway_poly_from_spine` mit runden Endkappen
- [x] `Palmero Way`, `17 Mile Drive`, `Cypress Drive`, `Stillwater Lane` & `Whitman Lane` exakt aus OSM-`highway`-Wegen gezogen (falsche 3-Punkt-Linie quer über die Tennisplätze entfernt)
- [x] **Realistische Umgebung aufgebaut:** `11` Del-Monte-Forest-Waldflächen (`pb-forest-central-3-16` frei von H16), `317` Zypressen/Kiefern/Küstensträucher entlang aller 18 Löcher (`0` im Wasser / `< 5,5 m` zur Küste), `165` echte OSM-Küstenvillen (`buildCoastalVillaBatch`, 1 Draw Call) und `12` Beach-&-Tennis-Club-Plätze (`buildTennisCourtsBatch`, 1 Draw Call)
- [x] Visueller Abgleich (Kontroll-Overlays + Browser-Screenshots in `course-editor.html` & `play.html` Loch 16, 4, 18, 7) inkl. Fix von `pb-seawall-18` (21,6 m südlich des 18. Grüns) & der im Meer stehenden 18.-Fairway-Zypresse
- [x] `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build`, `CHANGELOG.md` & Commit

## Übergabe-Notizen
- **TV-Performance:** Villen (`165`) und Tennisplätze (`12`) werden in je einem einzigen `InstancedMesh`-Draw-Call gerendert; `RECEIVER_ONLY=1`-Bundle bei `1.144,29 kB` gzip.
- **Offen für Review:** Echte TV-Cast-Sichtprüfung nach Push auf `main`. Optional: Standard-Abschlagausrichtung an Dogleg-Par-5s (`H18`) sowie detailliertere Rückseiten-Fenster am Beach Club.
