---
id: 2026-12-20-tv-performance-review
status: done
owner: codex
areas: [web]
touches: [apps/web/src/main.ts, apps/web/src/avatar/GolferAvatar.ts, apps/web/src/scene/CourseBuilder.ts, CHANGELOG.md]
depends_on: []
---
# TV-Performance und Desktop-Zielen

## Ziel
Flugbahn verbreitern, Tastatur-Zielen wiederherstellen und Medium auf sinnvolle 1080p60-Optimierungen prüfen.

## Schnittstellen & Protokoll
Keine Änderungen.

## Arbeitsschritte
- [x] Linie und Tastatur korrigieren.
- [x] Renderpfade prüfen und Engpässe reduzieren.
- [x] Build, Physiktests und Browserprüfung.
- [x] Changelog und Übergabe.

## Verifikation
- [x] npm run test:golf (54 Carry-Fälle, 0 m Abweichung, 4/4 Cast-/Kameratests)
- [x] npm run build und RECEIVER_ONLY=1 npm run build
- [x] TV-Hardwaremessung

## Übergabe-Notizen

- Medium spart gegenüber High insbesondere durch LOD, räumliches Culling, Lambert-Materialien, gecachte Schatten und Terrain-Baking. 1080p hat viermal so viele Pixel wie 540p; zusammen mit 60 statt 30 FPS wächst die theoretische Pixelrate um Faktor acht. Hardwaremessungen müssen CPU/GPU unterscheiden.
- In der Welt-Albedo war die beim ersten Loch erzeugte Splatmap ohne dieses Loch dauerhaft gecacht. Welt-Bake verwendet jetzt alle Löcher und eine feste Streifenrichtung; aktive SDF bleibt lochspezifisch.
- Idle-Avatarpose in TV/Medium auf maximal 15 Hz beschränkt; Live- und Schlaganimation bleiben bei voller Frequenz. Deadline-basiertes TV-Frame-Pacing für 30/60 FPS begrenzt auch schnellere Displays. Benchmark-FPS zählen tatsächliche Frames pro Sekunde, CPU-Walltime wird über dasselbe Fenster gemittelt (inkl. Render-Submission, ohne GPU-Timing).
- Küstenkurs läuft weiterhin ohne Terrain-Bake (höhenabhängige Klippen); Medium auf Pebble Beach separat messen. Desktop-Grafikwechsel aktualisiert weiterhin nur Teile des Rendering-Profils, da AA, Schatten und Avatarqualität bei der Konstruktion gesetzt werden.
- Nächste Hardware-Messung: Medium 1080p/60, dann als Vergleich 900p/60 und 720p/60 mit identischem Loch/Schlag und VSM; bei GPU-Limit Schatten und AA separat vergleichen. Zielbudget 16,7 ms pro Frame. Standard bleibt TV 540p/30.
- Browservergleich mit SwiftShader, 1920×1080, Loch 1 (Draw Calls und gerenderte Dreiecke): TV 134/77k, Medium 138/106k, High 279/618k. Medium Loch 8: 106/99k. Pfeiltasten in Desktop und TV mit Cast-Telemetrie geprüft, Lochwechsel und Screenshot ohne Laufzeit-/Shaderfehler. Software-FPS sind für den realen Cast-Empfänger nicht übertragbar.
- Abschließender Browsertest nach Umstellung der FPS-Messung mit Medium und High bei 1080p erfolgreich, gemessene FPS weder über dem Cap noch als Hardwarevergleich gewertet (SwiftShader).
- TV-Hardwaremessung auf dem OLED-TV erfolgreich durchgeführt (`medium@1080p`: 54.8–59.8 fps auf Loch 1, 54.7–56.4 fps auf Loch 8; `medium@720p`: 55.8–57.7 fps) → nach `plans/done/` verschoben.
