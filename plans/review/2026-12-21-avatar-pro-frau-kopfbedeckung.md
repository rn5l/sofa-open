---
id: 2026-12-21-avatar-pro-frau-kopfbedeckung
status: review
owner: Antigravity
areas: [web]
touches: [apps/web/src/avatar/tour/model.ts, apps/web/src/avatar/tour/equipment.ts, apps/web/src/avatar/tour/TourGolfer.ts, apps/web/src/avatar/tour/TourProGolfer.ts, apps/web/src/avatar/GolferAvatar.ts, apps/web/src/main.ts, apps/web/play.html, apps/web/avatar-editor.html, apps/web/src/editors/avatarEditor.ts, apps/web/test/cast.test.cjs, CHANGELOG.md]
depends_on: []
---

# Weiblichere Silhouette, Kopfbedeckungs-Wahl, Performance-Preview & Tour Pro Next-Gen

## Ziel & Motivation
1. Die weibliche Variante soll auch bei gleichem Outfit (z. B. lange Hose / gleiche Farbe) klar erkennbar sein: ausgeprägtere Sanduhr-/Taillen-Hüft-Linie, schmalere Schultern, weicheres Gesicht mit zarten Wimpern/Wangen/Ohrsteckern und volleres, längeres Haar mit geschwungenem Pferdeschwanz.
2. Optionale Kopfbedeckung (`cap` / `visor` / `none`) mit ausgearbeiteter Frisur für beide Geschlechter, wenn die Kappe abgesetzt oder ein Visor getragen wird.
3. Vorschau der Performance-/Qualitätsstufen (`high`, `medium`, `tv`) direkt im Avatar-Editor inkl. Live-Dreiecks-/Mesh-Zähler.
4. Neue, hochwertigere Avatar-Variante `tour-pro` (`Tour Pro · Next-Gen`) mit deutlich natürlicherem, anatomischem Golfgriff (Hände nah am Griffende, kompakte anliegende Finger, sauberes Overlap, anatomische Handgelenke ohne Kugeln, Handschuhmanschette mit Klettverschluss), PBR-Stoffnormalen auf `high` und verfeinerten Proportionen — sowie Verbesserung des Griffs im bestehenden `TourGolfer`.

## Scope / Nicht-Scope
- **Im Scope:** `apps/web/src/avatar/**`, `apps/web/avatar-editor.html`, `apps/web/src/editors/avatarEditor.ts`, `apps/web/play.html`, `apps/web/src/main.ts` (Preset-Auswahl `tour-pro`), `apps/web/test/cast.test.cjs`.
- **Nicht im Scope:** Cast-Protokoll, Flutter-App, fremde Dateien aus `2026-12-21-castrop-wald`.

## Schnittstellen & Protokoll
Keine.

## Arbeitsschritte
- [x] Plan anlegen
- [x] `TourGolfer` (`model.ts`, `TourGolfer.ts`): deutlichere weibliche Silhouette + `headwear` (`cap` / `visor` / `none`)
- [x] `equipment.ts`: realistischer, sauber anliegender Golfgriff + weibliche Handskalierung
- [x] Neue Variante `TourProGolfer.ts` (`tour-pro`) mit athletischen Spiel-Proportionen, PBR-Stoffnormalen (`high`), detaillierteren Schuhen/Schlägern/Haaren und Tier-Skalierung (`high`/`medium`/`tv`)
- [x] `GolferAvatar.ts`, `main.ts`, `play.html`, `avatar-editor.html`, `avatarEditor.ts` anbinden (inkl. `Headwear`-Dropdown, `Quality`-Preview & Tris/Mesh-Anzeige)
- [x] Automatisierte Tests in `apps/web/test/cast.test.cjs` erweitern
- [x] Visuelle Browser-Prüfung (`avatar-editor.html`: Male/Female, Cap/Visor/No Cap, Same-Outfit-Vergleich, Grip close-up, `high` vs `tv`, `tour` vs `tour-pro`) inkl. 3 Detail-Fixes
- [x] `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build`, `CHANGELOG.md`, Plan nach `plans/review/`, Commit

## Verifikation
- [x] `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, 8/8 Webtests)
- [x] `RECEIVER_ONLY=1 npm run build` (`706,30 kB` gzip)
- [x] `npm run build` (inkl. `avatar-editor.html` & `course-editor.html`)
- [x] Visuelle Browser-Prüfung (`avatar-editor.html`, keine Konsolenfehler)
- [ ] TV-Cast-Sichtprüfung mit `tour-pro` & gemischtem Flight vor Verschiebung nach `plans/done/`

## Übergabe-Notizen
- Nach der ersten Sichtprüfung drei Detail-Korrekturen durchgeführt:
  1. Zu klobigen schwarzen Uhren-Zylinder am `tour-pro`-Handgelenk durch schlanken Klettverschluss-Riemen ersetzt.
  2. Mundlinien bei `tour-pro` (Herren war hinter dem Kiefer-Loft verborgen) exakt auf die vordere Kieferfläche gelegt.
  3. Skort-Taillenbund und Schnalle minimal nach vorn geschoben (kein Saum-Überlapp in der T-Pose).
- Performance-Vergleich im Editor (`tour-pro`, Female, Visor, Skort): `28.964 tris` (`high`) → `11.810 tris` (`tv` / Performance, ~59 % Reduktion).
- Bestehendes `tour`-Preset bleibt für den direkten Vergleich auswählbar; `castrop-wald`-Dateien bleiben unberührt.
