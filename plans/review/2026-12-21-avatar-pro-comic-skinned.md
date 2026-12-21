---
id: 2026-12-21-avatar-pro-comic-skinned
status: review
owner: Antigravity
areas: [web]
touches: [apps/web/src/avatar/tour/model.ts, apps/web/src/avatar/tour/TourGolfer.ts, apps/web/src/avatar/tour/TourProGolfer.ts, apps/web/src/avatar/GolferAvatar.ts, apps/web/src/main.ts, apps/web/play.html, apps/web/avatar-editor.html, apps/web/src/editors/avatarEditor.ts, apps/web/test/cast.test.cjs, CHANGELOG.md]
depends_on: []
---

# Wangenröte entfernen, Haarfarbe & Dunkelblond-Default, Tour Pro als nahtloser Comic-SkinnedMesh

## Ziel & Motivation
1. Die zu stark hervorstechende Wangenröte bei den weiblichen Avataren entfernen (`TourGolfer` & `TourProGolfer`).
2. `Tour · Classic Polo` (`tour`) bleibt der Standard überall (auch als erster Eintrag im Menü/Editor).
3. Haarfarbe im Editor anpassbar machen (`#col-hair`), mit **Dunkelblond (`#a6824e`)** als Standard für die Frau und automatisch passender, etwas dunklerer Augenbrauenfarbe.
4. `Tour Pro` (`tour-pro`) komplett überarbeiten: **Comic-Proportionen beibehalten** (kein realistischerer Körper!), aber als **nahtlos verschweißtes `SkinnedMesh`-Modell** mit echten Gelenk-Gewichtungen, glatten Farbübergängen (geteilte Rand-Normalen), lebendiger Ganzkörper-Animation (Hüftdrehung, Gewichtsverlagerung, Knie-IK, Fersenabheben im Finish, mitschwingender Pferdeschwanz) und deutlich weniger Einzel-Meshes.

## Scope / Nicht-Scope
- **Im Scope:** `TourGolfer` (`model.ts`, `TourGolfer.ts`), kompletter Neubau von `TourProGolfer.ts`, `GolferAvatar.ts`, `main.ts`, `play.html`, `avatar-editor.html`, `avatarEditor.ts`, `cast.test.cjs`, `CHANGELOG.md`.
- **Nicht im Scope:** `apps/web/src/avatar/avatarConfig.json` (Nutzereinstellung bleibt unberührt), Cast-Protokoll, Flutter-App, `design_goal/`.

## Schnittstellen & Protokoll
Keine.

## Arbeitsschritte
- [x] Plan anlegen
- [x] Wangenröte aus `model.ts` entfernen, `c.brow` in `TourGolfer.ts` für Blondinen-Kontrast ergänzen
- [x] Haarfarbe (`DEFAULT_FEMALE_HAIR = '#a6824e'`) in `GolferAvatar.ts`, `main.ts`, `avatar-editor.html`, `avatarEditor.ts` ergänzen und `tour` als ersten Eintrag / Default sicherstellen
- [x] `TourProGolfer.ts` als nahtlosen Comic-`SkinnedMesh`-Avatar mit Hüft-/Bein-/Knie-IK, Finish-Fersenabhebung und Pferdeschwanz-Physik neu aufbauen
- [x] Unit-Tests in `apps/web/test/cast.test.cjs` aktualisieren
- [x] Visuelle Browser-Prüfung (inkl. Fix für `rigHolder`-local IK-Raum & Skort-Ausstellung bei gebeugten Knien)
- [x] `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build`, `CHANGELOG.md`, Plan nach `plans/review/`, Commit

## Verifikation
- [x] `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, 8/8 Webtests)
- [x] `RECEIVER_ONLY=1 npm run build` (`708,81 kB` gzip)
- [x] `npm run build` (inkl. `avatar-editor.html` & `course-editor.html`)
- [x] Browser-Sichtprüfung (keine Clipping-/Naht-Fehler, keine Konsolenfehler)
- [ ] TV-Cast-Sichtprüfung mit `tour-pro` & gemischtem Flight vor Verschiebung nach `plans/done/`

## Übergabe-Notizen
- Während der Browser-Prüfung wurden zwei Fehler im neuen `SkinnedMesh`-Rig direkt behoben:
  1. `rigHolder`-lokale Zielpunkte wurden initial gegen Welt-Knochenpositionen gelöst; jetzt konsequent über `worldToLocal` und `holderWorldQ` im `rigHolder`-Raum.
  2. Der A-Linien-Falten-Skort war an den gebeugten Knien (`Face-on` `Address`, `Impact`) etwas eng; symmetrisch an `B_HIPS` gebunden und leicht nach vorn ausgestellt (kein Durchstechen in irgendeiner Schwungphase).
- `apps/web/src/avatar/avatarConfig.json` wurde bewusst nicht überschrieben oder committet.
