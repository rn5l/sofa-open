---
id: 2026-12-19-spin-wind-hud
status: review
owner: codex
areas: [mobile, web, protocol]
touches: [apps/mobile/lib/play_controller_page.dart, apps/mobile/lib/cast_game_bridge.dart, apps/mobile/test/play_controller_test.dart, apps/web/play.html, apps/web/src/main.ts, apps/web/src/styles/main.css, apps/web/public/golf-cast.js, apps/web/test/cast.test.cjs, contracts/cast-game-protocol.md, contracts/game-state-v1.schema.json, CHANGELOG.md]
depends_on: []
---

# Kompakter TV-HUD und Spin-Auswahl am Handy

## Ziel & Motivation
Schwungmeter verkleinern, Windanzeige im TV-Stil vereinheitlichen und Roll/Normal/Bite in der App auswählbar machen.

## Arbeitsschritte
- [x] TV-Meter und Windanzeige überarbeiten.
- [x] Spin-Auswahl mit Schlägerabhängigkeit und sicherem Cast-Sync in Swipe und Schwung.
- [x] Verifikation und Übergabe.

## Schnittstellen & Protokoll
Bereits spezifiziertes `spinMode` als Live-Setup an den Receiver durchreichen und im eigentlichen Schlag mitschicken. Keine neue Command-Art.

## Verifikation
- [x] Flutter-Analyse und Tests.
- [x] Golf-/Cast-Tests, Voll- und Receiver-Build, Browser-Sichtprüfung.
- [ ] Geräteabnahme.

## Übergabe-Notizen
- TV-Meter von 12 auf 9,5 vw und SVG-Höhe 35 auf 27 vh reduziert. Windanzeige verwendet ein rundes HUD-Pill mit Wind-Label, Pfeil und deutschem Dezimalwert.
- Roll/Normal/Bite im Controller für Swipe und Sensor, mit Tooltips. Bei Putter ist die Auswahl ausgeblendet und Normal aktiv; Bite bei Driver/Holz 3 nicht verfügbar. Solange TV-Spin und lokale Auswahl voneinander abweichen, wird die bisherige Zielmarke entfernt. Der konkrete Schlag enthält den gewählten Spin-Modus unabhängig vom Throttle der Live-State-Nachrichten.
- Flutter: 28/28 Tests und Analyse ohne Befund; Golf: 54 Carry-Fälle bei 0 m Fehler, 3/3 Cast-Tests; Voll- und Receiver-Builds. Browser: kleineres Meter (121,6 × 285,1 px bei 1280 × 720), Wind-Pill, Bite bei Eisen, Normal bei Driver-Bite und konkreter Schlag überschreibt vorheriges Roll-Setup.
