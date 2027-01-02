---
id: 2027-01-02-golfclub-westerwinkel
status: review
owner: antigravity
areas: [golf-core, web, tools]
touches:
  - tools/import_westerwinkel_dem.py
  - tools/refine_westerwinkel_course.py
  - packages/golf-core/src/course/westerwinkel.course.json
  - packages/golf-core/src/course/westerwinkel.heightmap.json
  - packages/golf-core/src/course/dortmundCourse.ts
  - packages/golf-core/src/types/golf.ts
  - packages/golf-core/src/assets/assetRegistry.ts
  - packages/golf-core/test/precision.ts
  - apps/web/public/westerwinkel/
  - apps/web/src/scene/CourseArchitecture.ts
  - apps/web/src/scene/builders/PointAssetBuilder.ts
  - apps/web/vite.config.ts
depends_on: []
---

# Golfclub Wasserschloss Westerwinkel (18-Loch, Par 72)

## Ziel & Motivation
Neuer 18-Loch-Parkland-Meisterschaftsplatz **Golfclub Wasserschloss Westerwinkel e.V.** (Ascheberg-Herbern, NRW; Par 72, Herren 5.898 m / Damen 5.172 m) auf Basis der Referenzen in `design_goal/Golfclub Westerwinkel/`, `https://gc-westerwinkel.de/` sowie echter Geobasis-NRW DGM1-Höhendaten (Stand 2024, 1 m LiDAR).

## Scope / Nicht-Scope
- **Im Scope:** DGM1-Höhendaten (`westerwinkel.heightmap.json`), Referenz-Overlays (`apps/web/public/westerwinkel/`), alle 18 Spielbahnen + 68 Bunker + 32 Wasserzonen + 97 Waldgebiete + Straßen/Felder/Range, 6 neue Architektur-Assets (`westerwinkel_castle`, `westerwinkel_bailey`, `westerwinkel_clubhouse`, `westerwinkel_office`, `westerwinkel_halfway`, `stone_bridge`), Registrierung & Tests (`precision.ts`), Browser-QA.
- **Nicht im Scope:** Änderungen an bestehenden Plätzen, `avatarConfig.json`, uncommitteten `main.ts`/`morsum.course.json`-Änderungen oder `contracts/cast-game-protocol.md` (Mobile-Kursliste optionaler separater Schritt).

## Schnittstellen & Protokoll
Keine Änderungen an `contracts/cast-game-protocol.md` oder `contracts/swing-v*.schema.json`.

## Arbeitsschritte
- [x] Referenzen in `design_goal/Golfclub Westerwinkel/` und Scorekarte sichten
- [x] NRW DGM1 Kacheln laden, sub-metergenau kalibrieren & `westerwinkel.heightmap.json` generieren
- [x] Overlays nach `apps/web/public/westerwinkel/` exportieren & 18 Bahnen + Umgebung tracen (`tools/refine_westerwinkel_course.py`)
- [x] Architektur-Assets (Schloss, Vorburg/Verwaltung, Clubhaus, Büro, Halfway/Schutzhütte, Steinbrücke) bauen
- [x] Kurs in `golf-core` & `apps/web` registrieren, Tests in `precision.ts` ergänzen
- [x] `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build` & Browser-QA (2 Runden, `Prüfung (0)`, `0` Fehler)
- [x] `CHANGELOG.md` aktualisieren, Plan nach `plans/review/` verschieben & gezielt committen

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [x] `npm run test:golf` (234 Carry-Fälle `0 m`, alle 7 Plätze inkl. Westerwinkel, `8/8` Cast)
  - [x] `RECEIVER_ONLY=1 npm run build`
  - [x] `npm run build`
- Manuell (falls Hardware/TV/Sensorik betroffen):
  - [ ] Echter TV-Cast-Akzeptanztest auf `Golfclub Wasserschloss Westerwinkel`

## Übergabe-Notizen
- `course_apple_satellite.png` (`3418×1816`) und `course_apple_maps.png` (`3418×1810`) sind identisch orientiert (**Norden links, Osten oben, Süden rechts, Westen unten**), wie `Platzuebersicht_Golfclub_Westerwinkel_V13.pdf`.
- `westerwinkelStoneBridge()` hebt das Brückendeck gezielt auf `+1,55 m` über dem ausgehobenen Gräften-Boden an, sodass das Deck sauber über dem Wasserspiegel liegt.
- Bäume werden im Generator automatisch mit `3,2 m` Abstand von allen Wegen freigehalten (`Prüfung (0)` im Kurs-Editor).
- Die `apps/web/src/editors/`- & `main.ts`-Struktur arbeitet bereits datengetrieben über `getAvailableCourses()` / `playableCourse()`, daher waren keine Änderungen an den uncommitteten `main.ts`-Änderungen nötig.
- Optionaler Folgeschritt: `westerwinkel` in der Mobile-Kursauswahl (`apps/mobile/lib/play_controller_page.dart`) und im Cast-Anzeigenamen (`golf-cast.js`) ergänzen.
- **Nachbesserung (2027-01-02):** `isSlopedWaterBody()` synchronisiert `terrain.ts` und `CourseBuilder.ts` (glatte, waagerechte Teiche & Schloss-Gräfte, abgedunkeltes `uColWaterBed` & ruhiges `shoreRim`). Driving Range, 9 Felder, 8 Straßen/Wege, Alleen und 150 Waldstücke exakt gegen Satelliten-Quadranten nachgezogen (`Prüfung (0)`, `234` Carry-Fälle `0 m`, Builds & Browser-QA grün).
