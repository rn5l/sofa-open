---
id: 2026-12-21-abschlaege-pro-spieler
status: review
owner: Antigravity
areas: [golf-core, web, mobile, protocol]
touches: [packages/golf-core/src/types/golf.ts, packages/golf-core/src/course/clubs.ts, packages/golf-core/src/course/dortmundCourse.ts, packages/golf-core/test/precision.ts, apps/web/src/scene/CourseBuilder.ts, apps/web/src/ui/MinimapRenderer.ts, apps/web/src/ui/ScorecardView.ts, apps/web/src/roundSave.ts, apps/web/src/main.ts, apps/web/public/golf-cast.js, apps/web/test/cast.test.cjs, apps/mobile/lib/cast_game_bridge.dart, apps/mobile/lib/play_controller_page.dart, apps/mobile/test/play_controller_test.dart, contracts/cast-game-protocol.md, CHANGELOG.md]
depends_on: [2026-12-21-castrop-startloch]
---

# Dauerhafte Herren-/Damen-Abschläge, flache Einbettung, Damen-Weiten & Pro-Spieler-Auswahl

## Ziel & Motivation
Auf jedem Loch sollen Herren- (Gelb) und Damen-Abschlag (Rot) dauerhaft sichtbar und flach in die Umgebung eingebettet sein. In der App wählt jeder Spieler individuell `Mann` oder `Frau`; Damen spielen vom roten Abschlag mit realistisch reduzierten Schlägerweiten (`84–88 %`, Kurzspiel `100 %`).

## Scope / Nicht-Scope
- **Im Scope:** `golf-core` (Damen-Weitenfaktor, flache Tee-Einbettung in eigenem Pass nach den Grüns, Tests), `CourseBuilder.ts` (Dual-Tee-Shader, Gelb/Rot-Marker, verschiebbares Bag, aufgeteilter Graskranz, Sichtschutz für beide Tees), `MinimapRenderer.ts`, `ScorecardView.ts`, `roundSave.ts`, `main.ts`, `golf-cast.js`, `cast_game_bridge.dart`, `play_controller_page.dart`, `cast-game-protocol.md` und Tests.
- **Nicht im Scope:** Anpassung von Kurs-JSON-Geometrien, eigene Damen-Avatar-Meshes.

## Schnittstellen & Protokoll
- Optionales `playerTees?: ('men' | 'women')[]` bei `start` (Fallback auf globales `tee`).
- Optionales `tee?: 'men' | 'women'` pro Spieler in `state.players[]` und `checkpoint.players[]`.

## Arbeitsschritte
- [x] `golf-core`: `PlayerSkillProfile.tee`, Damen-Weitenfaktor in `clubs.ts`, flache Tee-Einbettung (eigener Pass nach Grüns) in `dortmundCourse.ts`, Tests in `precision.ts`
- [x] `web`: Dual-Tee in `CourseBuilder.ts` & `MinimapRenderer.ts`
- [x] `web`/`protocol`: Pro-Spieler `tee` in `ScorecardView.ts`, `roundSave.ts`, `golf-cast.js`, `main.ts`, `cast.test.cjs`, `cast-game-protocol.md`
- [x] `mobile`: Pro-Spieler `Mann`/`Frau`-Auswahl in `cast_game_bridge.dart`, `play_controller_page.dart`, Test in `play_controller_test.dart`
- [x] Verifikation (`npm run test:golf`, `flutter analyze`, `flutter test`, `RECEIVER_ONLY=1 npm run build`, dann `npm run build` inkl. `course-editor.html`)
- [x] `CHANGELOG.md` ergänzen, Plan nach `plans/review/` verschieben und committen

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [x] `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Fehler, Damen-Weiten, flache Tees, 6 Webtests)
  - [x] `cd apps/mobile && flutter analyze && flutter test` (0 Issues, 38/38 Tests)
  - [x] `RECEIVER_ONLY=1 npm run build` (`play-CEb5GPXK.js`: `1.972,83 kB` / `688,03 kB` gzip)
  - [x] `npm run build` (alle 4 HTML-Seiten inkl. `course-editor.html` in `apps/web/dist/`)
- Manuell:
  - [ ] TV- & Handy-Test mit gemischtem Flight (Mann/Frau)

## Übergabe-Notizen
- `castrop-startloch` wurde direkt zuvor geprüft und separat committet (`c3d9e7e`).
- Auf Castrop lagen einige Abschläge nah an Nachbargrüns (z. B. `A5` Damen nur `15 m` neben `A6` Grün); durch den eigenen Tee-Leveling-Pass *nach* den Grüns bleiben alle Abschläge garantiert eben.
- Damen-Faktoren: `loft <= 20°: 0.84`, `20° < loft <= 40°: 0.86`, `loft > 40°: 0.88`, `pt`/`chip: 1.0`.
