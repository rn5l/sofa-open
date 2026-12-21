---
id: 2026-12-21-avatar-frau-trikot
status: review
owner: Antigravity
areas: [web]
touches: [apps/web/src/avatar/tour/model.ts, apps/web/src/avatar/tour/TourGolfer.ts, apps/web/src/avatar/GolferAvatar.ts, apps/web/src/main.ts, apps/web/avatar-editor.html, apps/web/src/editors/avatarEditor.ts, apps/web/test/cast.test.cjs, CHANGELOG.md]
depends_on: []
---

# Weiblicher Avatar & Spielerfarbe nur auf Oberteil + Kappe

## Ziel & Motivation
Wenn ein Spieler als Frau (`tee === 'women'`) spielt, passt sich der 3D-Avatar automatisch an eine weibliche, sportliche Golferin an (im `TourGolfer` mit Pferdeschwanz, Haargummi, weicheren Gesichtszügen, schlankeren Proportionen, dezenter Brustkontur und Falten-Skort; im GLB-/Fallback-Avatar proportional + Pferdeschwanz). Außerdem färbt die Spielerfarbe nicht mehr das gesamte Poloshirt ein, sondern nur noch den oberen Polo-Teil (`shirt` / `c.polo`) und die Kappe (`cap` / `c.cap`); das untere Shirt-Panel bleibt hellweiß (`#f7fbff`).

## Scope / Nicht-Scope
- **Im Scope:** `TourGolfer`-Geometrie und -Konfiguration, `GolferAvatar`-Felder (`gender`, `skirt`, `effectiveHeightScale`), `main.ts`-Spielerfarben & Geschlechtsableitung aus `tee`, `avatar-editor.html`/`avatarEditor.ts`, Unit-Test in `cast.test.cjs`, visuelle Browser-Prüfung.
- **Nicht im Scope:** Cast-Protokoll, Flutter-App, `Casual.glb`-Vertex-Color-Split, fremde Dateien aus `2026-12-21-castrop-wald`.

## Schnittstellen & Protokoll
Keine.

## Arbeitsschritte
- [x] Aktiven Plan anlegen
- [x] Weibliche Geometrie in `apps/web/src/avatar/tour/model.ts` ergänzen
- [x] `TourGolfer.ts` und `GolferAvatar.ts` erweitern
- [x] `main.ts`: Spielerfarbe nur auf Oberteil + Kappe und `gender` aus `tee` ableiten
- [x] `avatar-editor.html` und `avatarEditor.ts` um `Gender` und `Skort` erweitern
- [x] Unit-Test in `apps/web/test/cast.test.cjs` ergänzen
- [x] Visuelle Prüfung im Browser (`avatar-editor.html` & `play.html`) inkl. Fix für Skort-Winding, Ohrlinie & Brustkontur
- [x] `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build`
- [x] `CHANGELOG.md` ergänzen, Plan nach `plans/review/` verschieben und committen

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [x] `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Fehler, 7/7 Webtests)
  - [x] `RECEIVER_ONLY=1 npm run build` (`693,91 kB` gzip)
  - [x] `npm run build` (inkl. `avatar-editor.html` & `course-editor.html`)
- Manuell:
  - [x] Visuelle Prüfung im Browser (`avatar-editor.html` & `play.html`, keine Konsolenfehler)
  - [ ] TV-Cast-Sichtprüfung mit gemischtem Flight vor Verschiebung nach `plans/done/`

## Übergabe-Notizen
- Beim ersten Browser-Review wurden drei Optikfehler entdeckt und direkt behoben:
  1. `pleatedLoft`-Ringreihenfolge beim Falten-Skort ging von oben nach unten, wodurch die Normalen nach innen zeigten (Backface-Culling der Vorderwand). Auf unten→oben gedreht.
  2. Seitliche Haarsträhne und Nackenhaar ragten als dunkler Streifen unter dem Ohrläppchen hervor; gekürzt und nach hinten gesetzt.
  3. Zwei runde Brust-Ovale wirkten aufgesetzt; durch einen sanften, integrierten Brust-Loft mit passenden weißen Knöpfen ersetzt.
- Fremde ungestagte Änderungen aus `plans/active/2026-12-21-castrop-wald.md` bleiben unberührt.
