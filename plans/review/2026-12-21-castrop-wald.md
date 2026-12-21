---
id: 2026-12-21-castrop-wald
status: review
owner: Codex
areas: [golf-core, tools, web]
touches: [apps/web/src/scene/CourseBuilder.ts, apps/web/src/editors/courseEditor.ts, packages/golf-core/src/types/golf.ts, tools/refine_castrop_course.py, packages/golf-core/src/course/castrop.course.json, packages/golf-core/src/course/dortmundCourse.ts, packages/golf-core/test/precision.ts, CHANGELOG.md]
depends_on: []
---
# Castrop Abschläge und Wald
## Ziel und Scope
Beide Abschläge jeder Bahn prüfen, Waldinseln als Deep Rough mit dichterem Bestand abbilden.
## Schnittstellen & Protokoll
Keine Änderungen.
## Arbeitsschritte
- [x] Abschläge und freie Korridore
- [x] Waldflächen und zusätzliche Bäume
- [x] Sichtbare Wege in Spiel und Editor
- [x] Übergabe
## Verifikation
- [x] npm run test:golf
- [x] npm run build
## Übergabe-Notizen
Deep Rough gilt im Spiel als Aus. Nur im Waldinneren einsetzen.
Wege sind optisch, Breiten geschätzt. Waldgrenzen aus Kronendichte und Freihaltezonen, Nordwald manuell. Abschlagform folgt dem Shader. Alle 54 Standflächen und Startkorridore getestet, 23 geglättete Waldpolygone auf gültige Geometrie und Überschneidungen mit Spielflächen geprüft.
- [ ] Sicht und Leistung mit den zusätzlichen Bäumen und Wegen am echten Cast-TV prüfen.
