# AGENTS.md — Arbeitsregeln für Agenten in `golf2`

Verbindliche Einstiegs- und Übergaberegeln für alle KI-Agenten (Antigravity, Claude Code, Codex, Cursor) und menschlichen Entwickler in diesem Repository.

## 1. Projektüberblick & Modul-Karte

- `packages/golf-core/` — Gemeinsame TypeScript-Kursdaten (GolfRange Dortmund 9-Loch Par 33 + Pebble Beach JSON), 10-Schläger-Bag (`clubs.ts`), 3D-Aerodynamik-Physik (`GolfPhysics.ts`), `swing-v2`-Adapter und Präzisionstests (`test/precision.ts`).
- `apps/web/` — Vite + Three.js 3D-Golfspiel (`src/main.ts`), prozeduraler `TourGolfer`-Avatar (`src/avatar/`), Kurs-/Avatar-Editoren und TV Cast Receiver (`public/golf-cast.js`, `public/receiver.js`, `play.html`).
- `apps/mobile/` — Flutter Android + iOS Play Controller (`PlayControllerPage`, `SwipeShotPad`, `CastGameBridge`) und Schwunglabor (`SensorLab` in `lib/main.dart`).
- `packages/swing/` — Reines Dart-Paket für 100-Hz-IMU-Schwungerkennung, Kalibrierung und Replay.
- `contracts/` — JSON-Schemas (`swing-v1`, `swing-v2`) und das Cast-Protokoll (`cast-game-protocol.md`).
- `tools/` — Hilfsskripte (`pull_swings.py`, `replay_swing.dart`, `cast_golf_preview.py`, `export_blender_golfer.py`).

> **Hinweis zu `docs/`:** `docs/architektur.md` und `docs/backlog.md` sind historische Frühentwürfe (Nov 2026) und beschreiben noch den veralteten Canvas-2D-Ansatz. Maßgeblich für den aktuellen Stand sind der Code, `CHANGELOG.md` und `contracts/`.

## 2. Verbindlicher Workflow (Start → Arbeit → Abschluss)

1. **Start (Orientierung):**
   - Oberste Einträge in `CHANGELOG.md` lesen.
   - `git status` und `git log -n 5` prüfen.
   - Alle Dateien in `plans/active/` lesen, um laufende Claims und gesperrte Dateien (`touches`) zu kennen.
2. **Plan & Claim:**
   - Passenden Plan aus `plans/backlog/` nach `plans/active/` verschieben **oder** einen neuen Plan `plans/active/YYYY-MM-DD-<kurzname>.md` auf Basis von `plans/TEMPLATE.md` anlegen.
   - Im YAML-Frontmatter `status: active`, `owner` und die voraussichtlich geänderten Dateien unter `touches` eintragen.
   - **Keine Datei bearbeiten, die in `touches` eines anderen Plans in `plans/active/` steht**, solange keine explizite Absprache oder ein isolierter Branch/Worktree genutzt wird.
3. **Umsetzung:**
   - Strikt im definierten Scope des Plans bleiben; größere Nebenthemen als neuen Plan in `plans/backlog/` anlegen statt ungeplant mitzubauen.
   - Checklisten (`- [ ]` → `- [x]`) im aktiven Plan laufend aktualisieren.
   - Nicht-offensichtliche Entscheidungen, Annahmen und Fallstricke kurz unter `## Übergabe-Notizen` festhalten.
4. **Verifikation (Pflicht-Gates vor Abschluss — alle betroffenen Bereiche ausführen):**
   - `packages/golf-core`: `npm run test:golf`
   - `apps/web`: `npm run build`
   - `apps/mobile` / `packages/swing`: `cd apps/mobile && flutter analyze && flutter test`
5. **Abschluss & Übergabe:**
   - Neuen, kompakten Eintrag **ganz oben** in `CHANGELOG.md` ergänzen (mit Tags, Änderungen und Verifikationsergebnissen).
   - Plan-Frontmatter `status` aktualisieren und Datei verschieben:
     - nach `plans/review/`, wenn noch ein echter TV-Cast- oder Smartphone-Sensortest aussteht;
     - nach `plans/done/`, wenn alles vollständig verifiziert ist.
   - Fokussierten, sauberen Git-Commit erstellen.

## 3. Parallelbetrieb & Konfliktregeln

- **Gut parallelisierbar:** Änderungen in `packages/golf-core/`, `apps/web/src/scene/` / `apps/web/src/avatar/` und `apps/mobile/` können parallel laufen, solange `touches` disjunkt sind und `contracts/cast-game-protocol.md` stabil bleibt.
- **Hotspot-Dateien:** `apps/web/src/main.ts` und `apps/mobile/lib/play_controller_page.dart` sind zentrale Integrationsdateien. Immer nur **ein** aktiver Plan pro Hotspot-Datei gleichzeitig (oder Koordination über dedizierte Git-Branches/Worktrees).
- Bei paralleler Ausführung mehrerer Agenten bevorzugt eigene Git-Branches oder Worktrees nutzen und Änderungen sauber in `main` zusammenführen.

## 4. Technische Invarianten (Do Not Break)

- **Physik-Determinismus:** `GolfPhysics.ts` nutzt einen festen `PHYSICS_DT = 1 / 180`-Akkumulator (`pendingTime`). 30 FPS (TV) und 60 FPS (Desktop) müssen identische Carry- und Landepunkte liefern (`npm run test:golf` prüft `< 0.05 m` Abweichung).
- **TV-Performance-Budget:** Cast TV läuft standardmäßig mit 540p-Cap und 30-fps-Cap. Statische Geometrie über `PaintedParts` bzw. `batch` (in `TourGolfer`) zusammenfassen, statischen Minimap-Hintergrund cachen und GPU-Puffer/Partikel (`aimRibbon`, `ImpactParticles`) wiederverwenden. Keine Pro-Frame-Allokationen oder teures transparentes Overdraw im TV-Modus.
- **Cast-Protokoll-Stabilität:** `turnId`-, `readyForShot`- und `revision`-Schutz gegen Doppelschläge und veraltete Pakete wahren. Protokolländerungen immer synchron in `apps/web/public/golf-cast.js`, `apps/web/src/main.ts`, `apps/mobile/lib/cast_game_bridge.dart` und `contracts/cast-game-protocol.md` pflegen.
- **UI-Sprache:** Sichtbare UI-Texte im TV-Broadcast-HUD und in der Flutter-App sind **Deutsch** (z. B. `Loch`, `Schlag`, `Abschlag`, `Grün`, `Zur Fahne`, `Schwunglabor`).
