---
id: 2026-12-21-schlaglagen
status: review
owner: Codex
areas: [golf-core, web, mobile, protocol]
touches: [apps/web/src/input/SwingInputManager.ts, apps/mobile/test/play_controller_test.dart, apps/web/src/styles/main.css, packages/golf-core/src/course/clubs.ts, packages/golf-core/src/physics/GolfPhysics.ts, packages/golf-core/src/index.ts, packages/golf-core/test/precision.ts, apps/web/src/main.ts, apps/web/src/scene/CourseBuilder.ts, apps/web/play.html, apps/web/public/golf-cast.js, apps/mobile/lib/play_controller_page.dart, apps/mobile/lib/swipe_shot_pad.dart, apps/mobile/lib/cast_game_bridge.dart, contracts/game-state-v1.schema.json, contracts/cast-game-protocol.md, CHANGELOG.md]
depends_on: []
---
# Schlaglagen und kurzes Spiel
## Ziel & Motivation
Lagen und Dosierung sollen spürbar sein.
## Scope / Nicht-Scope
Bag, Auswahl, Physik, Anzeigen und Loch. Keine Sensoränderung.
## Schnittstellen & Protokoll
Weitere IDs im bestehenden String-Feld.
## Arbeitsschritte
- [x] Bag, Regeln und Prognose
- [x] Anzeigen und Loch
- [x] Übergabe
## Verifikation
- [x] npm run test:golf
- [x] npm run build
- [x] flutter analyze und flutter test
- [ ] TV und Handy mit Rough und Sand testen
## Übergabe-Notizen

- Desktop über play.html?lie=rough, bunker, fairway oder green. Suche im Umkreis von 110 m, sonst regulärer Abschlag. Im TV-Modus deaktiviert.
- Nennweite und sichere Schwunggrenze sind lageabhängig. Tatsächlicher Carry variiert mit Loft, Spin, Gelände und Wind. Bei völlig neutralem Überziehen bricht der Ball reproduzierbar nach rechts aus.
- Browser prüfte Bunker, Rough und Lochabschluss. Auf TV und Handy noch Warnbereiche, Schlägerwechsel und Sensorverhalten prüfen.
