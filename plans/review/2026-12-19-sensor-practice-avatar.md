---
id: 2026-12-19-sensor-practice-avatar
status: review
owner: codex
areas: [mobile, swing, web, protocol]
touches: [apps/mobile/lib/play_controller_page.dart, apps/mobile/lib/address_pose.dart, apps/mobile/lib/cast_game_bridge.dart, packages/swing/lib/swing.dart, apps/mobile/test/play_controller_test.dart, apps/web/src/main.ts, apps/web/src/styles/main.css, apps/web/play.html, apps/web/public/golf-cast.js, apps/web/test/cast.test.cjs, contracts/cast-game-protocol.md, contracts/game-state-v1.schema.json, CHANGELOG.md]
depends_on: []
---

# Spieler-Kalibrierung, Probeschwung und TV-Anzeige

## Ziel & Motivation
Sensoren im Spiel automatisch bereitstellen, Spieler-Kalibrierung speichern und bei Bedarf erneuern. Großer Schlagknopf am Handy, Probeschwünge samt Schlagwerten auf dem TV und unterscheidbare Avatar-Farben je Spieler.

## Arbeitsschritte
- [x] Kalibrierung und Sensor-Lebenszyklus je Spieler.
- [x] Große Schlagfläche und sichere Probeschwünge ohne Schlagzählung.
- [x] TV-Meter, Live-Spin und Spielerfarben.
- [x] Automatische Prüfungen.
- [ ] Geräteabnahme.

## Schnittstellen & Protokoll
Optionale Live-Spin- und Probe-Felder im bestehenden `state`-Paket. Kein neuer Schlagbefehl.

## Verifikation
- [x] Flutter-Analyse und Tests.
- [x] Physik/Cast-Tests und Web-Builds.
- [ ] Reales Smartphone/TV-Spiel und Spielerwechsel.

## Übergabe-Notizen
- Kalibrierung speichert die gelernte Achse, Ruhe-Bias und Schwerkraft-Referenz je Spielername, Spielerslot und Hand. Bei Wiederverwendung ist eine kurze stabile Ansprechposition nötig; die Sensorkalibrierung wird nur auf Anforderung erneuert. Sensorfehler und Hintergrundpause bieten einen erneuten Start.
- Probeschwung ist ausschließlich eine `state`-Vorschau, einschließlich Endwertung. Richtiger Schlag behält den bestehenden `shot`-Lock. TV-Meter ersetzt die kleine horizontale Leiste, blendet bei aktiver Auswertung vorübergehend die Minimap aus und zeigt Links/Rechts sowie Seitenspin. Avatar-Kleidung nutzt die vorhandene Spielerfarbe.
- Flutter: 27/27 Tests, Analyse ohne Befund; Golf: 54 Carry-Fälle, Fehler 0 m, 3/3 Cast-Tests; Voll- und Receiver-Builds; Browser-Smoketest mit Probe ohne Schlagzählung, 64 % und Slice 55 %, realem Schlag und blauem/rosa Avatarwechsel erfolgreich. Physische Geräteabnahme steht aus.
