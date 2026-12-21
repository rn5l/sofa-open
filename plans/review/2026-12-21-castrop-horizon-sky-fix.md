---
id: 2026-12-21-castrop-horizon-sky-fix
status: review
owner: agent
areas: [web]
touches:
  - apps/web/src/main.ts
  - apps/web/src/scene/CourseBuilder.ts
  - apps/web/src/scene/SceneryAssets.ts
depends_on: []
---

# Castrop-Rauxel: Sky-Clipping, Horizont-Hügelring, Wolken und Schattenfokus

## Ziel & Motivation
Castrop-Rauxel (`~1905 × 1436 m`, DGM1-Höhen `-34,3 m` bis `+26,9 m`) ist fast doppelt so groß wie Dortmund. Mehrere Szenenparameter waren noch auf Dortmund hardcodiert und erzeugten auf Castrop eine schwarze Far-Plane-Kappe im Himmel (u. a. C2), eine dunkelgrün-schwarze Querwand mitten im Platz (u. a. Grün C1 durch den zu engen, invertiert gewickelten `hillMesh`-Ring), zu nahe Wolken über den Fairways sowie ein an `y = 0` fixiertes Schatten-Frustum in den tiefen Tälern.

## Scope / Nicht-Scope
- **Im Scope:**
  - `skyMesh` vergrößern (`2800 m`), an `camera.position` koppeln, `camera.far = 3000`, `scene.background` als Fallback setzen.
  - `updateSunShadowFocus` an die reale Geländehöhe (`sampleRenderedHeight`) koppeln und TV-`shadow.camera.far` auf `440` anheben.
  - `hillMesh` dynamisch außerhalb der Platz-Bounds (`bounds + 140 m`) skalieren, an `baseElevation` verankern und Dreiecksorientierung (Normalen nach oben/innen) korrigieren.
  - Außenplatten (`addOuterSlab`) dynamisch an `tD + slabW * 2` anpassen.
  - Wolkenring (`buildSkyCloudsGroup`) dynamisch über `minRadius` und `baseElevation` außerhalb des Platzes platzieren.
- **Nicht im Scope:**
  - Änderungen an `packages/golf-core`, `apps/mobile`, `packages/swing` oder `contracts/`.
  - Kursdaten (`castrop.course.json`, `castrop.heightmap.json`).

## Schnittstellen & Protokoll
- Keine.

## Arbeitsschritte
- [x] Plan anlegen und Dateien in `touches` reservieren
- [x] `apps/web/src/main.ts`: `camera.far`, `skyMesh`-Radius/Tracking, `scene.background`, `updateSunShadowFocus` und `shadow.camera.far` anpassen
- [x] `apps/web/src/scene/CourseBuilder.ts`: Außenplatten, `buildLandmarks`-Signatur, `hillMesh`-Skalierung & Winding-Order, Wolkenring-Aufruf anpassen
- [x] `apps/web/src/scene/SceneryAssets.ts`: `buildSkyCloudsGroup` um `minRadius` und `baseElevation` erweitern
- [x] Tests, Builds und Geometrie-Check ausführen
- [x] `CHANGELOG.md` ergänzen, Plan nach `plans/review/` verschieben und gezielt committen

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [x] `npm run test:golf` (108 Carry-Fälle 30/60 FPS, 0 m Fehler, 6/6 Webtests)
  - [x] `RECEIVER_ONLY=1 npm run build` (`688,30 kB` gzip)
  - [x] `npm run build` (inkl. `course-editor.html` und `avatar-editor.html`)
- Manuell (TV-/Browser-Abnahme vor Verschiebung von `review/` nach `done/`):
  - [ ] Castrop-Rauxel C1 Grün (kein dunkler Querstreifen), C2 Abschlag (kein schwarzer Dom im Himmel, Wolken am Horizont) und B4/A4 Tal (intakte Schatten) visuell prüfen.

## Übergabe-Notizen
- `createAtmosphericSkyMaterial` in `apps/web/src/packs/stylePacks.ts` nutzt bereits lokales `normalize(position)`, sodass `skyMesh.position.copy(this.camera.position)` keine Shader-Änderung erfordert und pro Frame allokationsfrei ist.
- **Abstandspuffer erhöht:** Bei der Geometrieprüfung zeigte sich, dass auf Castrop die weitesten Wolken (`2446,5 m`) und Hügel-Außenkanten (`2477,3 m`) von äußeren Bahnen aus knapp hinter dem ursprünglich geplanten Sky-Radius (`2400 m`) lagen (wodurch die spät gerenderte `skyMesh` mit `renderOrder = 999` sie im Tiefentest überschrieben hätte). Deshalb wurden `skyGeo` auf `2800 m` und `camera.far` auf `3000 m` erhöht.
- Dortmund bleibt unverändert sauber (`hillInner = (761,6, 436,8)`, `maxHoleNorm = 0,577`, `normal@0 = (-0,060, 0,998, -0,003)`, `clouds = [675, 861]`).
