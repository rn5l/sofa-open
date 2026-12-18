---
id: 2026-12-18-controller
status: backlog
owner: unassigned
areas: [mobile]
touches: [apps/mobile/lib/play_controller_page.dart, apps/mobile/lib/swipe_shot_pad.dart, apps/mobile/test/play_controller_test.dart]
depends_on: [2026-12-18-schwung]
---

# P1 · Zielrichtung und Schlagkraft auf kleinen Displays eindeutig anzeigen

## Ziel & Motivation
Die Aim-Skala endet beim Putter bei ±8°, sonst bei ±30°. Die Steuerung akzeptiert aber ±60°. Außerdem bezeichnet das Pad sowohl die Flug- als auch die Ausrollmarke als Ziel. Dadurch ist unklar, wo der Ball aufkommen soll.

## Scope / Nicht-Scope
Ausrichten, Swipe und Feedback im bestehenden Sunlit-Controller. Keine neuen Modi oder eigene Physik in Flutter.

## Schnittstellen & Protokoll
Keine Änderungen.

## Arbeitsschritte
- [ ] In _aim den gesamten erlaubten Bereich sichtbar halten, etwa durch eine nachlaufende Skala. Feine Putt-Schritte und Antippen zum Zentrieren erhalten.
- [ ] Die gewählte Marke als Flug oder Stopp beschriften. Für Putts totalPower verwenden. Bei Schlägerwechsel keine Werte des vorherigen Schlägers anzeigen. Fehlende Empfehlung eindeutig darstellen.
- [ ] Die letzte Geste bei Verbindungsverlust, Wechsel des Spielers oder Öffnen der Scorekarte verwerfen. Nach Wiederfreigabe muss eine neue Geste beginnen.
- [ ] Widget-Tests bei 320×568 und 430×932 mit langem Spielernamen, 3,40-m-Putt, 35°-Ziel und letzter Schlaganzeige ergänzen.
- [ ] Checks dokumentieren, CHANGELOG.md ergänzen und Plan nach review oder done verschieben.

## Verifikation
- [ ] `cd apps/mobile && flutter analyze && flutter test`
- [ ] Die maximale Stärke muss auf kleinem Display ohne Scrollkonflikt erreichbar sein. Bei +8° und +12° im Putt muss die Skala klar unterscheidbar bleiben.

## Übergabe-Notizen
Teilt play_controller_page.dart mit dem Schwungplan. Vor dem Claim auch den Testdatei-Claim von cast-sync prüfen. Vorhandenes Haptikfeedback beibehalten.
