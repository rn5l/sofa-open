---
id: 2026-12-20-tv-quality-loading-and-review
status: review
owner: antigravity
areas: [web, mobile, protocol, tools]
touches:
  - apps/web/src/scene/SceneryAssets.ts
  - apps/web/src/scene/CourseBuilder.ts
  - apps/web/src/main.ts
  - apps/web/src/styles/main.css
  - apps/web/play.html
  - apps/web/index.html
  - apps/web/public/golf-cast.js
  - apps/web/test/cast.test.cjs
  - apps/mobile/lib/cast_game_bridge.dart
  - apps/mobile/lib/home_shell.dart
  - apps/mobile/lib/play_controller_page.dart
  - apps/mobile/test/play_controller_test.dart
  - tools/cast_golf_preview.py
  - contracts/cast-game-protocol.md
  - CHANGELOG.md
depends_on: [2026-12-19-tv-medium-quality-lod, 2026-12-20-tv-performance-review]
---

# TV-Grafikstufen (`low`/`medium`/`high`), Ladebildschirm, High-Optimierungen & Review-Triage

## Ziel & Motivation
`medium` (`1080p · 60 fps · vsm@2048`) soll neuer TV-Standard werden, ergänzt um eine persistente TV-Grafikauswahl (`Niedrig` = `720p`, `Mittel` = `1080p`, `Hoch` = Desktop-Grafik) in der Flutter-App. Gleichzeitig beseitigt ein gemeinsamer Zwischen-Ladebildschirm das anfängliche Ruckeln beim Aufbau der 3D-Szene, und alle verlustfreien Performance-Optimierungen werden auch für `high` nutzbar gemacht. Zusätzlich werden bereits auf dem OLED-TV und Pixel 11 Pro verifizierte Pläne aus `plans/review/` nach `plans/done/` verschoben.

## Scope / Nicht-Scope
- **Im Scope:** `low`/`medium`/`high`-Defaults (Web, Cast, CLI, Mobile), Zwischen-Ladebildschirm (`index.html`, `golf-cast.js`, `play.html`, `main.ts`), geteilte `high`-Optimierungen (GPU-gebackenes Albedo, Baum-Schattensplit, Gras-Distanzculling, On-Demand-Schatten, Deep-Rough-Cache), `plans/review/`-Triage und OLED-TV-Benchmarks.
- **Nicht im Scope:** Änderungen an `GolfPhysics.ts`, dem Live-Deployment oder ungeklärte Hardware-Tests der übrigen Review-Pläne.

## Schnittstellen & Protokoll
- `contracts/cast-game-protocol.md`: Neue Defaults (`quality: 'medium'`, `low`/`tv` mit `720p`, `medium`/`high` mit `1080p`, `fps: 60` Standard / `30` optional) sowie `low`-Alias und Ladebereitschaft vor `ready` dokumentieren.

## Arbeitsschritte
- [x] Verlustfreie Performance-Optimierungen für `high` teilen (`SceneryAssets.ts`, `CourseBuilder.ts`)
- [x] TV-Defaults (`low`/`medium`/`high`) und Zwischen-Ladebildschirm umsetzen (`play.html`, `main.css`, `main.ts`, `index.html`, `golf-cast.js`, `cast.test.cjs`, `cast_golf_preview.py`, `cast-game-protocol.md`)
- [x] Persistente `TV-Grafikqualität`-Einstellung in der Flutter-App einbauen (`cast_game_bridge.dart`, `home_shell.dart`, `play_controller_page.dart`, `play_controller_test.dart`)
- [x] 5 verifizierte Pläne aus `plans/review/` nach `plans/done/` verschieben
- [x] Pflicht-Gates (`npm run test:golf`, `npm run build`, `RECEIVER_ONLY=1 npm run build`, `flutter analyze && flutter test`, `py_compile`) und OLED-TV-Benchmarks ausführen
- [x] `CHANGELOG.md` ergänzen, Plan verschieben und sauber committen

## Verifikation
- Automatisch:
  - [x] `npm run test:golf`
  - [x] `npm run build`
  - [x] `RECEIVER_ONLY=1 npm run build`
  - [x] `structuredClone`-Audit in `apps/web/dist/`
  - [x] `cd apps/mobile && flutter analyze && flutter test`
  - [x] `python3 -m py_compile tools/cast_golf_preview.py`
- Hardware (TV / Handy):
  - [x] OLED-TV-Benchmark Standard (`medium@1080p`), `low@720p`, `high@1080p --aa 0`
  - [ ] Physischer Smartphone-Test der neuen `TV-Grafikqualität`-Auswahl in `Einstellungen`

## Übergabe-Notizen
- OLED-TV-Benchmarks (`--app-id 8BF2C0C8`, lokaler `8765`-Server, `aa=off`, 60-fps-Cap):
  - Standard `medium@1080p` Loch 1: Driver 52.9, PW 55.5, LW 59.3, Chip 59.4, Putter 59.5 / 59.7 fps
  - Standard `medium@1080p` Loch 8: 9i 53.3, Chip 42.8 (kurzer Bunker-Hop), Chip 55.8 / 58.0 / 59.0 / 58.9 fps
  - `low@720p` Loch 1: Driver 54.5, SW 57.3, Chip 59.5, Putter 59.8 / 59.0 fps
  - `high@1080p` (`soft@2048`) Loch 1: 11.3–12.5 fps (ohne Timeout abgeschlossen; limitiert durch 16-Tap-PCF + PBR + ~600k Tris `.glb`-Geometrie auf dem Cast-Chipset).
- `courseEditor.ts` nutzt `new CourseBuilder(scene, theme)` ohne `renderer` und bleibt dadurch im Live-Shader-Modus.
- `cast.test.cjs` hat kein `clearTimeout` / `document.getElementById` im Sandbox-Kontext; beide Aufrufe in `golf-cast.js` sind entsprechend abgesichert.
- Offen: einmalige Sicht-/Bedienprüfung der `TV-Grafikqualität`-Einstellung auf dem Smartphone.
