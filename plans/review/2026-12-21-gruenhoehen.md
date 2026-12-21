---
id: 2026-12-21-gruenhoehen
status: review
owner: Codex
areas: [golf-core, web]
touches: [packages/golf-core/src/course/dortmundCourse.ts, packages/golf-core/src/course/castrop.course.json, packages/golf-core/src/types/golf.ts, packages/golf-core/test/precision.ts, apps/web/src/editors/courseEditor.ts, apps/web/course-editor.html, CHANGELOG.md]
depends_on: []
---
# Höhen und Grüngefälle
## Ziel und Scope
Castrop-Grüns spielbar modellieren, Höhen und Neigung im Editor anzeigen und lokal bearbeiten. Reibung unverändert.
## Schnittstellen & Protokoll
Keine Änderungen am Cast-Protokoll.
## Arbeitsschritte
- [x] Neigungen messen und Grünmodell anpassen
- [x] Anzeige, Höhensteuerung und Speichern
- [x] Übergabe
## Verifikation
- [x] npm run test:golf
- [x] npm run build
- [x] Browserprüfung B2, Höhenanzeige, Restrelief und Undo, Receiver-Build
- [ ] TV-Spielgefühl auf B2 und C8
## Übergabe-Notizen
Raster unverändert als Basis verwenden.

Castrop behält 4 % des DGM-Gefälles zusätzlich zum eingetragenen Anstieg. Übergang ab 1 m außerhalb der Kontur über 22 m. Die ursprüngliche Rasterdatei bleibt getrennt von den Editor-Daten. 11.343 Messpunkte im 1-m-Raster, maximal 2,59 % statt 40,44 %. B2 an der Fahne 2,20 % statt 31,21 %. Kein Änderungstest am gespeicherten Nutzerkurs, Änderungen im Browser per Undo zurückgenommen.
