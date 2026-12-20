---
id: 2026-12-20-probeschwung
status: review
owner: Codex
areas: [mobile, web]
touches: [apps/mobile/lib/play_controller_page.dart, apps/mobile/lib/swipe_shot_pad.dart, apps/mobile/lib/putt_power.dart, apps/mobile/test/play_controller_test.dart, apps/web/src/main.ts, apps/web/play.html, apps/web/src/styles/main.css, CHANGELOG.md]
depends_on: []
---
# Automatische Probeschwünge und Zielhilfe
## Ziel & Motivation
Nach stabiler Position wiederholt üben, erst per Taste den nächsten Schlag spielen.
## Scope / Nicht-Scope
Feindosierung und Zielanzeige im Controller und am TV. Keine Änderung der Ballphysik.
## Schnittstellen & Protokoll
Vorhandene practiceSwing-, carryPower- und totalPower-Werte.
## Arbeitsschritte
- [x] Probeautomatik und Puttkurve
- [x] Zielmarken und Kurzspielanzeigen
## Verifikation
- [x] npm run build und npm run test:golf
- [x] flutter analyze und flutter test
- [ ] Echte Sensoren und TV prüfen
## Übergabe-Notizen
Puttkurve für Swipe und IMU mit 41,25 % bei halber Eingabe. Flug markiert ersten Bodenkontakt, Stopp das Ausrollen. Am Gerät Wiederholung und Dosierung prüfen.
