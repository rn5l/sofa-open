---
id: 2026-12-21-castrop-kulisse
status: review
owner: Codex
areas: [web, golf-core, tools]
touches: [apps/web/src/scene/CourseBuilder.ts, apps/web/src/scene/DortmundBackdrop.ts, apps/web/src/scene/Neighbourhood.ts, apps/web/src/scene/SummerWood.ts, tools/refine_castrop_course.py, packages/golf-core/src/course/castrop.course.json, CHANGELOG.md]
depends_on: []
---
# Castrop · Kulisse und Wald
## Ziel und Scope
- [x] Außenbereiche anhand des Luftbildes ergänzen
- [x] Waldinneres vereinfachen
## Verifikation
- [x] Vergleiche, Golf-Tests und Builds
## Übergabe-Notizen
Keine Änderung am Protokoll.
6 zusätzliche Kulissenwälder, Wohnstraßen und Baumreihen am Luftbild ausgerichtet. Außerhalb des Ausschnitts ergänzt, Höhen geschätzt. Waldgitter verbindet benachbarte Punkte, umschlossene Standorte erhalten keine zusätzlichen Einzelkronen. Kollisionen unverändert.
27 Anspielansichten im Browser, TV-Profil mit identischen Kameras. Ø Waldgeometrie 17.633 → 7.674 Dreiecke, Ø gerenderte Szene 73.892 → 57.145. Unterschiedliche Ergebnisse je Blickwinkel. Keine FPS-Messung.
- [ ] Sicht und Bildrate am echten Cast-TV prüfen.
