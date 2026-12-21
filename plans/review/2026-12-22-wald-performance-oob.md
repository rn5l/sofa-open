---
id: 2026-12-22-wald-performance-oob
status: review
owner: antigravity
areas: [web, golf-core, tools]
touches:
  - apps/web/src/scene/Neighbourhood.ts
  - apps/web/src/scene/SummerWood.ts
  - apps/web/src/scene/CourseBuilder.ts
  - apps/web/src/editors/courseEditor.ts
  - apps/web/src/main.ts
  - packages/golf-core/src/types/golf.ts
  - packages/golf-core/src/course/dortmundCourse.ts
  - packages/golf-core/src/course/castrop.course.json
  - packages/golf-core/test/precision.ts
  - tools/refine_castrop_course.py
  - tools/cast_golf_preview.py
  - contracts/cast-game-protocol.md
  - CHANGELOG.md
depends_on: [2026-12-21-castrop-kulisse, 2026-12-21-waldflaechen]
---

# Wald-Optik, Vegetations-Performance, Außen-OB & OLED-Benchmarks

## Ziel & Motivation
1. Entfernte Baumgürtel (`belt()` in `Neighbourhood.ts`) von sechseckigen Haus-Prismen auf weiche, organische Waldkronen (A4-Stil) umbauen.
2. `SummerWood` mit weichen Normalen und deutlich reduzierter Geometrie ausstatten sowie verdeckte Doppel-Bäume in Waldflächen nur visuell ausblenden.
3. Außen um Castrop-Rauxel ein echtes Aus (`environment.playableBounds`) einrichten, damit Bälle hinter begrenzenden Baumreihen/Wäldern nicht weitergespielt werden können.
4. `tools/cast_golf_preview.py` und `golfPreview` (`reset`) um `--course` erweitern; Vorher/Nachher-Benchmarks auf dem OLED-TV für Dortmund und Castrop messen.

## Arbeitsschritte
- [x] Baseline-Benchmark auf dem OLED-TV (Dortmund + Castrop) messen
- [x] `Neighbourhood.ts`: `belt()` auf weiche abgerundete Baumkronen umbauen
- [x] `SummerWood.ts`: weiche Normalen, effizientere Kronen-LODs und variiertes Kronendach
- [x] `CourseBuilder.ts`: überlappende Fernbäume in Waldflächen visuell überspringen (Kollisionen unverändert)
- [x] `playableBounds` für Castrop-Rauxel definieren, in `dortmundCourse.ts` (`createDefaultEnvironment` + `classifyWorldSurface`), `refine_castrop_course.py`, `courseEditor.ts` und Tests verankern
- [x] `--course` für `golfPreview` (`main.ts`, `cast_golf_preview.py`, `cast-game-protocol.md`)
- [x] Chrome-Screenshots (Castrop A1, A3, A4) visuell geprüft
- [x] Pflicht-Gates (`npm run test:golf`, `npm run build`, `RECEIVER_ONLY=1 npm run build`, `py_compile`) + Nachher-Benchmarks auf OLED-TV
- [x] `CHANGELOG.md` aktualisiert, Plan nach `plans/review/` verschoben

## Verifikation
- Automatisch:
  - [x] `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, Außen-OB Castrop & Dortmund, 8/8 Webtests)
  - [x] `python3 -m py_compile tools/cast_golf_preview.py tools/refine_castrop_course.py`
  - [x] `RECEIVER_ONLY=1 npm run build` (`715,89 kB` gzip)
  - [x] `npm run build`
- Visuell:
  - [x] Headless Chrome Screenshots: Castrop A1, A3, A4 (keine grünen Häuser, weiche Kronen)
- Hardware (OLED-TV `1920×1080`, `medium`, `vsm@2048`, App-ID `8BF2C0C8`):
  - [x] Dortmund 1: `53.7 → 53.8 fps` (Driver), `57.9 → 58.3 fps` (9i), Load `12.77 → 12.13 s`
  - [x] Dortmund 8: `58.5 → 58.5 fps` (9i), `56.7 → 57.3 fps` (Pitch), Load `2.76 → 2.63 s`
  - [x] Castrop A1: `56.4 → 56.5 fps` (4i), `51.7 → 49.5 fps` (9i), Load `22.83 → 21.99 s`
  - [x] Castrop A3: `45.3 → 51.1 fps` (+5,8 fps Driver Abschlag), `53.2 → 55.9 fps` (2. Schlag)
  - [x] Castrop A4: `41.2 → 45.5 fps` (+4,3 fps Driver Abschlag), `52.7 → 55.2 fps` (7i)
  - [ ] Sichtabnahme der neuen Waldkronen durch den Nutzer auf dem OLED-TV

## Übergabe-Notizen
- `createDefaultEnvironment()` in `dortmundCourse.ts` übernimmt nur explizit gelistete Felder aus `course.environment` — `playableBounds` musste dort ergänzt werden (durch den neuen Test in `precision.ts` direkt gefangen).
- Castrop A4 zeigt im Desktop-`high`-Profil trotz 6× kleinerem `SummerWood` noch hohe Dreieckszahlen durch `.glb`-Einzelbäume (`buildThemedTreesGroup`). Für weitere FPS-Steigerung auf Castrop A3/A4 (`medium@1080p` → 55+ fps) bietet sich als nächster Plan ein engerer `farLimit` für `buildTvTrees` (`600 m` → z. B. `360 m`) an.
- Dortmunds Außen-OB wird bereits zuverlässig durch `parkOuterOval > 1.04` abgedeckt (alle 5 Waldstreifen liegen im Außenbereich).
