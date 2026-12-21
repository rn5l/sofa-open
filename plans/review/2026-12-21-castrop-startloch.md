---
id: 2026-12-21-castrop-startloch
status: review
owner: Codex (verifiziert & abgeschlossen von Antigravity)
areas: [mobile, web, protocol]
touches: [apps/mobile/lib/play_controller_page.dart, apps/mobile/test/play_controller_test.dart, apps/web/src/main.ts, apps/web/src/roundSave.ts, apps/web/src/ui/ScorecardView.ts, apps/web/test/cast.test.cjs, contracts/cast-game-protocol.md, CHANGELOG.md]
depends_on: []
---
# Freie Startlochwahl in Castrop
## Ziel und Scope
A1 bis C9 für jede Rundenlänge, Anzeige und Wertung.
## Schnittstellen & Protokoll
Platznummern bleiben 1 bis 27.
## Arbeitsschritte
- [x] Auswahl und Anzeige
- [x] Wertung und Wiederaufnahme
- [x] Übergabe
## Verifikation
- [x] npm run build und npm run test:golf
- [x] flutter analyze und flutter test (37/37)
- [ ] TV-Runde ab B2
## Übergabe-Notizen
Für gemischte 18er-Runden über drei Schleifen die Vorgaben nach Schwierigkeitsrang ordnen, bei Gleichstand nach Spielreihenfolge.
Alle betroffenen automatischen Gates durch Antigravity am 2026-12-21 grün verifiziert und vor `2026-12-21-abschlaege-pro-spieler` committet.
