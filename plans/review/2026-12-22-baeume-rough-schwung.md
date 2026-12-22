---
id: 2026-12-22-baeume-rough-schwung
status: review
owner: antigravity
areas: [web, golf-core, mobile]
touches:
  - apps/web/src/scene/SceneryAssets.ts
  - apps/web/src/scene/SummerWood.ts
  - apps/web/src/scene/Neighbourhood.ts
  - apps/web/src/scene/CourseBuilder.ts
  - apps/web/src/main.ts
  - apps/web/src/styles/main.css
  - packages/golf-core/src/course/clubs.ts
  - packages/golf-core/src/physics/GolfPhysics.ts
  - packages/golf-core/test/precision.ts
  - packages/swing/lib/swing.dart
  - apps/mobile/lib/address_pose.dart
  - apps/mobile/lib/cast_game_bridge.dart
  - apps/mobile/lib/play_controller_page.dart
  - apps/mobile/test/swing_test.dart
  - apps/mobile/test/widget_test.dart
  - apps/mobile/test/play_controller_test.dart
  - CHANGELOG.md
depends_on: [2026-12-22-wald-performance-oob]
---

# Deutsche Bäume, detailliertere Waldränder, dynamisches Rough/Bunker & Schwungsteuerung

## Ziel & Scope
1. Schiefes Tannen-Asset (`PineTree_3.glb`, 18 % Seitenversatz) entfernen und durch typisch deutsche Baumarten (`PineTree_1/2`, `CommonTree_1/3`, `BirchTree_1`) ersetzen.
2. Waldränder (`SummerWood.ts`, `Neighbourhood.ts`) dort detaillierter gestalten, wo genügend Leistungsreserve besteht (`high`: 6 Loben, Dortmund `tv`/`medium`: 3 Loben, Castrop `tv`/`medium`: 2 Loben; `belt()`: 8 Segmente + Schulterkronen + Unterholz).
3. Chipper von der 75 %-Rough-Regel ausnehmen (`swingLimit(surface, club)`).
4. Überziehen im Rough/Bunker dynamisch gestalten (kein fixer `breakout`, stattdessen sanft steigender Multiplikator für Abweichung/Spin/Slice; gerader Schlag bleibt gerade). Rough bremst natürlicher (`restitution 0.17 → 0.23`, `bounceDamp 0.43 → 0.56`, `friction 7.2 → 5.2`).
5. TV-Schwungbalken links dauerhaft einblenden (unterhalb der Minimap, bei `in-flight`/`finished` ausgeblendet).
6. Schwungsteuerung beruhigen (450 ms ruhiges Halten, 250 ms Probe-Sperrzeit, `0.72 rad/s` Schwungschwelle) und Schlagstärke primär über Ausholwinkel bestimmen.

## Verifikation
- [x] `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, dynamisches Rough/Bunker + Chipper-Ausnahme + OB, 8/8 Webtests)
- [x] `RECEIVER_ONLY=1 npm run build` (`715,98 kB` gzip) & `npm run build`
- [x] `cd apps/mobile && flutter analyze && flutter test` (39/39)
- [ ] Reale Sicht- und Schwungprüfung durch den Nutzer (TV + Handy)
