---
id: 2026-12-21-castrop-konturen
status: review
owner: Codex
areas: [golf-core, tools]
touches: [tools/castrop-inspect.html, packages/golf-core/src/course/dortmundCourse.ts, tools/refine_castrop_course.py, packages/golf-core/src/course/castrop.course.json, packages/golf-core/test/precision.ts, CHANGELOG.md]
depends_on: []
---
# Castrop nach Satellitenbild
## Ziel und Scope
Alle 27 Bahnen im Bild prüfen, Spielflächen und Baumbestand nachzeichnen.
## Schnittstellen & Protokoll
Keine Änderungen.
## Arbeitsschritte
- [x] Bildabgleich und Konturen A/B/C
- [x] Wald, Hindernisse und Sichtprüfung
- [x] Übergabe
- [x] Begrenzungsrahmen für detailliertere Polygone zwischenspeichern
## Verifikation
- [x] npm run test:golf
- [x] npm run build
- [x] 27 Bildausschnitte und Übersicht, Import mit --check reproduzierbar, Receiver-Build
- [ ] TV-Sichtprüfung von Waldkanten und Spielbarkeit, besonders A3, B9, C7 und C8
## Übergabe-Notizen
Koordinaten der hinterlegten Satellitenkarte verwenden, DGM1 unverändert lassen.

- `python3 tools/refine_castrop_course.py --inspect` erzeugt `tools/dgm1/out/castrop/index.html` aus dem aktuellen Editorstand. NumPy und OpenCV erforderlich. Ohne Argument überschreibt der Import die Geometrie.
- Luftbild und Skizze zeigen C7 mit Grün im Südwesten. Abschläge folgen den Scorekartenlängen entlang der Spiellinie. Schattige Ufer, Baumarten und einzelne Bäume sind angenähert.
- Bildvergleich über die gleiche Catmull-Rom-Interpolation wie im Editor. Geometrieprüfung ohne Selbstüberschneidungen. 108 Carry-Fälle ohne Abweichung, 6 Webtests bestanden. Keine Änderung am Höhenmodell.
