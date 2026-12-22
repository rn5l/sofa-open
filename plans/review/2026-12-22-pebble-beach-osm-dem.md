---
id: 2026-12-22-pebble-beach-osm-dem
status: review
owner: Antigravity
areas: [tools, golf-core, web]
touches: [tools/refine_pebble_beach_course.py, tools/import_pebble_beach_dem.py, packages/golf-core/src/course/pebble-beach.course.json, packages/golf-core/src/course/pebble-beach.heightmap.json, packages/golf-core/test/precision.ts, CHANGELOG.md]
depends_on: [2026-12-22-pebble-beach-rework]
---

# Pebble Beach Golf Links — Exakter Neuaufbau aus OSM-Geometrie & USGS-DEM-Prüfung

## Ziel & Motivation
Der bisherige von Hand abgelesene Pebble-Beach-Entwurf hatte bei vielen Bahnen deutliche Längen- und Lageabweichungen (H2/H3/H8/H9/H12/H15/H16/H17 bis zu 46 % zu kurz), Überlappungen (H8.teeW im H6-Fairway) sowie extreme Steilheits-/Küstensprünge auf H5, H7, H8 und H17. Mit den exakten OpenStreetMap-Daten (`api.openstreetmap.org`, alle 18 Bahnen, Fairways, Grüns, Bunker, Tees, Cart-Paths, Küste, Gebäude) in derselben EPSG:3857-Projektion wie das USGS-3DEP-DEM werden alle 18 Bahnen zentimetergenau neu aufgebaut und sämtliche Höhenprofile geprüft.

## Arbeitsschritte
- [x] OSM-Daten (West + Ost) auf `course_satellite.jpg` & USGS-3DEP-DEM registrieren und visuell prüfen
- [x] Alle 18 Löcher (inkl. echter Fairway-/Grün-/Bunker-Konturen, Tee-Boxen, Cart-Paths, Küstenlinie, Pier, Lodge, Seawall) generieren
- [x] USGS-3DEP-Heightmap & Küstenübergänge gegen alle 18 Bahnen prüfen (keine Klippen/Wasserlöcher im Fairway, glatte Grüns, echte Höhenprofile)
- [x] Overlay-Bildabgleich + Browser-Sichtprüfung auf mehreren Löchern
- [x] `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build`, `CHANGELOG.md` & Commit
