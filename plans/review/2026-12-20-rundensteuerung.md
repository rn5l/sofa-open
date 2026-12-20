---
id: 2026-12-20-rundensteuerung
status: review
owner: Codex
areas: [mobile, web, protocol]
touches: [apps/mobile/lib/play_controller_page.dart, apps/mobile/lib/cast_game_bridge.dart, apps/mobile/lib/swipe_shot_pad.dart, apps/mobile/test/play_controller_test.dart, apps/mobile/test/players_test.dart, apps/web/src/main.ts, apps/web/src/roundSave.ts, apps/web/public/golf-cast.js, apps/web/test/cast.test.cjs, contracts/cast-game-protocol.md, CHANGELOG.md]
depends_on: []
---
# Rundensteuerung
## Ziel & Motivation
Robuster Kaltstart, Unterbrechung und übersichtlicher Controller.
## Scope / Nicht-Scope
Lokaler Spielstand auf dem Handy, keine Cloud oder neuen Plätze.
## Schnittstellen & Protokoll
Versionierter Spielstand und Startbestätigung.
## Arbeitsschritte
- [x] Cast und Wiederaufnahme
- [x] Lobby und Spielansicht
- [x] Vorwärtswisch
- [x] Gleiche Balllagen nach Strafschlag und Wiederaufnahme deterministisch auflösen
## Verifikation
- [x] npm run build und npm run test:golf
- [x] flutter analyze und flutter test
- [ ] TV-Kaltstart und Gerätewechsel testen
## Übergabe-Notizen
- Der bisherige Timeout nach 15 s führte zum Verwerfen später Startantworten. Start wartet 60 s und fragt dann einmal den TV ab.
- Ein lokaler Pausenplatz, vor dem Trennen gespeichert. Beim Fortsetzen werden Ziel und Schläger neu berechnet. Nur Dortmund ist freigeschaltet.
- Lokaler Chrome mit echtem Spielfenster und simuliertem Cast-Transport. Zwei Spieler, Wiederherstellung nach erstem Schlag mit identischem Checkpoint, zwei Löcher abgeschlossen. Beschleunigter Einzeltest mit ausgelassenen Renderframes über alle neun Löcher (41 Schläge).
- Im Zweispielertest wiederholte der Automat auf Loch 3 volle Drives ins Aus. Gleiche Distanz nach Strafschlag priorisiert jetzt weniger Schläge, mit Unit-Test geprüft.
- Flutter-Layoutprüfung bei 380 × 788, Profil-APK gebaut. Am TV Start, Pausieren mitten im Loch, Handy-App neu starten und an zweitem TV fortsetzen. Noch kein Rollout.
