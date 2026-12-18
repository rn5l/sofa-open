---
id: 2026-12-18-controller
status: review
owner: antigravity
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
- [x] In _aim den gesamten erlaubten Bereich sichtbar halten, etwa durch eine nachlaufende Skala. Feine Putt-Schritte und Antippen zum Zentrieren erhalten.
- [x] Die gewählte Marke als Flug oder Stopp beschriften. Für Putts totalPower verwenden. Bei Schlägerwechsel keine Werte des vorherigen Schlägers anzeigen. Fehlende Empfehlung eindeutig darstellen.
- [x] Die letzte Geste bei Verbindungsverlust, Wechsel des Spielers oder Öffnen der Scorekarte verwerfen. Nach Wiederfreigabe muss eine neue Geste beginnen.
- [x] Widget-Tests bei 320×568 und 430×932 mit langem Spielernamen, 3,40-m-Putt, 35°-Ziel und letzter Schlaganzeige ergänzen.
- [x] Checks dokumentieren, CHANGELOG.md ergänzen und Plan nach review oder done verschieben.

## Verifikation
- [x] `cd apps/mobile && flutter analyze && flutter test`
- [ ] Die maximale Stärke muss auf kleinem Display ohne Scrollkonflikt erreichbar sein. Bei +8° und +12° im Putt muss die Skala klar unterscheidbar bleiben.

## Übergabe-Notizen
- `_AimRulerPainter` rendert nun eine mitlaufende Skala über die volle Breite von `[-60°, +60°]` mit klaren Anschlägen bei `±60°`, Pin-Markierung bei `0°` und fester Mitten-Nadel (Sichtfenster `±8°` beim Putter, sonst `±20°`), sodass `+8°`, `+12°` und `35°` sauber unterscheidbar bleiben.
- `SwipeShotPad` unterscheidet `Flug · XX %` (`carryPower`) vs. `Stopp · XX %` (`totalPower` für Putter/Chip bzw. Fallback), blendet alte Schlägerwerte bei lokalem Wechsel sofort bis zum TV-Sync (`…`) aus und zeigt ohne Zielmarke explizit `kein Ziel`.
- Laufende Swipe-Gesten werden in `didUpdateWidget` bei `!enabled || shotInFlight` inkl. `_fired = true` verworfen, `ValueKey('${cast.turnId}-${cast.playerIdx}')` isoliert Spielerwechsel, und `pullRangePx` (`0.48 * padHeight`, min 64 px) + `min = 140` ohne Scrollkonflikt sichern 100 % Zugkraft auch auf `320×568`.
- Alle automatisierten Gates grün (`flutter analyze && flutter test` 24/24 ✓, `npm run test:golf` ✓, `npm run build` ✓). Haptik-/Display-Check am echten Gerät offen → Plan in `plans/review/`.
