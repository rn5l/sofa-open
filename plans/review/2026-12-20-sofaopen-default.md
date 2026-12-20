---
id: 2026-12-20-sofaopen-default
status: review
owner: codex
areas: [mobile, tools, protocol]
touches: [apps/mobile/lib/cast_game_bridge.dart, apps/mobile/test/play_controller_test.dart, .github/workflows/mobile.yml, tools/cast_golf_preview.py, README.md, apps/mobile/README.md, contracts/cast-game-protocol.md, docs/deployment.md, CHANGELOG.md]
depends_on: []
---
# SofaOpen als Standard
## Ziel & Scope
Live-Receiver für neue Installationen, CI und Vorschau voreinstellen. Gespeicherte Auswahlen erhalten.
## Schnittstellen & Protokoll
Keine Änderung am Nachrichtenformat.
## Arbeitsschritte
- [x] Standard, Tests und Dokumentation anpassen
- [x] Changelog und Übergabe
## Verifikation
- [x] Flutter-Analyse und Tests, Golf-Tests und Web-Builds
- [ ] Verbindung am TV mit neuer Installation prüfen
## Übergabe-Notizen
Der Push auf main löst das Receiver-Deployment aus.
