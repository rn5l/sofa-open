---
id: 2026-12-21-waldflaechen
status: review
owner: Codex
areas: [web, golf-core]
touches: [apps/web/src/editors/courseEditor.ts, apps/web/course-editor.html, apps/web/src/scene/CourseBuilder.ts, apps/web/src/scene/SummerWood.ts, packages/golf-core/src/types/golf.ts, packages/golf-core/src/course/dortmund.course.json, packages/golf-core/src/course/castrop.course.json, tools/refine_castrop_course.py, CHANGELOG.md]
depends_on: []
---
# Waldflächen und Platzränder
## Ziel und Scope
- [x] Editorflächen und Dortmunder Kulisse
- [x] Waldgeometrie reduzieren und Kanten schärfen
## Verifikation
- [x] Golf-Tests, Builds und Browser
## Übergabe-Notizen
Keine Änderung am Protokoll.
Neue Flächen sind standardmäßig Kulisse. Wald (Aus) nutzt bestehendes Deep Rough mit woodland-Flag. Fünf Streifen in Dortmund nach Luftbild, alle geglätteten Polygone gültig. Keine zusätzlichen Stammkollisionen.
TV-Profil im Browser, B3 Sommerwald von 106.560 auf 25.480 Dreiecke bei zwei statt einem Draw Call. Aktive Grün- und Bunkerkanten nutzen einen zusätzlichen Distanztexturzugriff pro Bodenfragment. Editorzeichnung, Flächentyp, Undo/Redo, Dortmund 3 und Castrop B3 geprüft.
- [ ] Bildrate und Kantenglättung auf echtem Cast-TV prüfen.
