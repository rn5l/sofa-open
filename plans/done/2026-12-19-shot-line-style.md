---
id: 2026-12-19-shot-line-style
status: done
owner: codex
areas: [web]
touches: [apps/web/src/main.ts, apps/web/src/packs/stylePacks.ts, CHANGELOG.md]
depends_on: []
---

# Schmale weiße Flugbahn und blauer Landekreis

## Ziel & Motivation
Eine etwas breitere, weiße halbtransparente Zielvorschau und ein blauer Landekreis. Schmale, einfache Darstellung bei wiederverwendeten GPU-Puffern.

## Arbeitsschritte
- [x] Schmale Bildschirmbreite und Transparenz umsetzen.
- [x] Blauen Landering und weißen Flugtrail abstimmen.
- [x] Golf-/Cast-Tests, Voll-/Receiver-Build und Browser-Sichtprüfung.
- [x] Fokussierter Commit und Übergabe.

- [x] Nach Nutzerfeedback Linienbreite und weichere Kanten auf TV-Auflösung prüfen.

## Verifikation
- [x] `npm run test:golf`, `npm run build`, Receiver-Build.
- [x] Browser-Sichtprüfung.
- [x] Physischer TV-Test.

## Übergabe-Notizen
Andere lokale Grafikänderungen an main.ts und stylePacks.ts bleiben separat erhalten.

- Weißer Zielstrich als einzelne LineSegments2 mit 2,6 Pixel Bildschirmbreite, 65 % Deckkraft und festem dynamischem Segmentpuffer. Flugtrail weiß mit 60 % Deckkraft. Blauer Landering mit 85 % Deckkraft, etwas größer und ohne zusätzliche Glow-Geometrie. Farben in allen Style-Packs identisch.
- Golf 54 Carry-Fälle, Fehler 0 m; 4/4 Cast-/Kameratests; Voll- und Receiver-Build in isolierter sowie gemeinsamer Kopie. Browser-Sichtprüfung Driver, Sand Wedge und Chipper ohne Runtime-Fehler. Physische TV-Performance und Optik noch auf Gerät prüfen.
- Nach Sichtfeedback: Zielstrich auf 4,2 Pixel Renderbreite erhöht. Weiche Alpha-Kanten im Fragmentshader auch ohne MSAA; Segment-Enden gekürzt, damit sich die transparenten Kappen nicht als helle Punkte überlagern. 65 % Deckkraft und blauer Ring bleiben. Erneut automatisierte Gates und Browser-Sichtprüfung bei 540p ohne Shader-Fehler bestanden.
- Live auf dem OLED-TV über mehrere volle Löcher getestet und abgenommen → nach `plans/done/` verschoben.
