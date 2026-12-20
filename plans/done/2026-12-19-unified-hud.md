---
id: 2026-12-19-unified-hud
status: done
owner: codex
areas: [web, protocol]
touches: [apps/web/play.html, apps/web/src/main.ts, apps/web/src/styles/main.css, apps/web/src/ui/MinimapRenderer.ts, apps/web/src/packs/stylePacks.ts, apps/web/src/scene/themes.ts, apps/web/src/scene/AddressCamera.ts, apps/web/test/cast.test.cjs, contracts/cast-game-protocol.md, CHANGELOG.md]
depends_on: []
---

# Einheitliches Golf-HUD, Distanzkarten und Kamerasicht

## Ziel & Motivation
Geschlagene Meter während und nach dem Schlag als gleich breite, temporäre Karte über der Entfernung zur Fahne darstellen. Ein durchgängiges Sofa-Open-HUD für Desktop und TV, unabhängig vom Kurs-Style-Pack.

## Arbeitsschritte
- [x] Gemeinsame HUD-Stile und Minimap, HUD-Skin-Auswahl entfernen.
- [x] Gleich breite Distanzkarten in einer gemeinsamen rechten Spalte.
- [x] Verdeckt ein Baum den Spieler, Kameraposition für den Abschlag ausweichen.
- [x] Flugbahn als schlichte Linie mit wiederverwendeten GPU-Puffern.
- [x] Desktop-/TV-Browser-Prüfung, Golf-/Cast-Tests, Voll-/Receiver-Build.
- [x] Fokussierter Commit und Übergabe.

## Schnittstellen & Protokoll
Das bisherige optionale `hud`-Feld bleibt aus Kompatibilitätsgründen akzeptiert und hat keine Auswirkung mehr. Keine Änderung der Spiel-Commands.

## Verifikation
- [x] Golf-/Cast-Tests, Web-/Receiver-Build.
- [x] Browser-Ansicht im Desktop- und TV-Modus inklusive Ballflug/Schlagergebnis.
- [x] Reale TV-Sichtprüfung.

## Übergabe-Notizen
Bei Start lagen bereits andere uncommittete Änderungen an TV-Performance, Szene und Avatar vor. Änderungen daran erhalten und separat vom HUD-Commit behandeln.

- Gemeinsamer dunkler Sofa-Open-HUD und portraitförmige Minimap für alle Kurs-Style-Packs. Altparameter `hud` bleiben wirkungslos; die Kursgrafik- und Avatar-Optionen bleiben verfügbar. Geschlagene Meter während des Flugs bzw. 2,2 s nach dem Schlag in gleich breiter Karte oberhalb der Fahnenentfernung, Flug/Roll in zwei Spalten. Desktop-Steuerung darunter.
- Kamera prüft die vorhandenen TreeCollider für Sicht auf Avatar und Ball, versucht zunächst kleine Zoom-/Seitenausweichbewegungen, bei Bedarf näher und mit größerem Sichtfeld. Ergebnis wird je Zug, Kamera-/Avatarposition und Baumliste gecacht. Baumgeometrie und Physik bleiben erhalten.
- Zielvorschau aus opaker LineBasicMaterial-Linie mit festem 256-Punkte-Puffer, einzelner kleiner Landering ohne Glow, tatsächlicher Flugtrail mit wiederverwendetem Float32-Puffer und nach Schlagende geleert. Keine Änderung der Flugberechnung.
- Verifiziert in isolierter Kopie ohne die anderen lokalen Grafikänderungen sowie gemeinsamer Arbeitskopie: Golf 54 Carry-Fälle, Fehler 0 m; 4/4 Cast-/Kameratests; Voll- und Receiver-Builds. Browser bei 1280×720: TV-Distanzkarten 192 px, Desktop 204,8 px, jeweils 8 px Abstand ohne Überlagerung; einheitliche Farben auch mit Nordic-Kursgrafik. Reale instanzierte Kiefer im Browser-Test verdeckte vorher Avatar und Ball; anschließend beide Sichtlinien per Mesh-Raycast frei, kompletter Avatar sichtbar. Linie im Test 54 Vertices, nicht indiziert, opak, kein Glow-Mesh.
- Live auf dem OLED-TV getestet und abgenommen → nach `plans/done/` verschoben.
