---
id: 2026-12-21-sommerwald
status: review
owner: Codex
areas: [web, golf-core]
touches: [apps/web/src/editors/courseEditor.ts, apps/web/course-editor.html, apps/web/src/scene/CourseBuilder.ts, apps/web/src/scene/SummerWood.ts, packages/golf-core/src/physics/GolfPhysics.ts, packages/golf-core/src/types/golf.ts, packages/golf-core/test/precision.ts, CHANGELOG.md]
depends_on: []
---
# Wege und Sommerwald
## Ziel und Scope
- [x] Wege zeichnen und bearbeiten
- [ ] Sprung und Rollen auf Wegen
- [ ] Sommerwald in Castrop
## Verifikation
- [x] Golf-Tests und Web-Builds
## Übergabe-Notizen
Keine Änderung am Cast-Protokoll.
Wege über Rough verwenden Kies unter 6 m, sonst Asphalt. Die Materialwahl folgt der vorhandenen Darstellung. Wald-Instanzen sind rein visuell, vorhandene Baumkollisionen und Deep-Rough-Regeln bleiben aktiv.
- [x] Browserprüfung mit temporärem Weg, Breite, Undo und Redo sowie TV-Render B3.
- [ ] Bildrate und Darstellung am echten Cast-TV prüfen.
