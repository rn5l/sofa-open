---
id: 2026-12-20-tv-install
status: review
owner: Codex
areas: [mobile, web]
touches: [CHANGELOG.md]
depends_on: []
---
# TV-Test vorbereiten
## Ziel & Motivation
Aktuelle App und Receiver für den Gerätetest bereitstellen.
## Scope / Nicht-Scope
Pixel aktualisieren und Live-Receiver veröffentlichen, keine Stores.
## Schnittstellen & Protokoll
Unverändert.
## Arbeitsschritte
- [x] Receiver veröffentlichen
- [x] Android aktualisieren
## Verifikation
- [x] Live-SHA und App-Start prüfen
- [ ] TV und Sensoren im Spiel prüfen
## Übergabe-Notizen
Buildstand af1a753, Gates im zugehörigen Featureplan.
Pixel 11 Pro per adb install -r aktualisiert und gestartet. Actions 50611746126 erfolgreich, öffentliche version.json stimmt überein.
