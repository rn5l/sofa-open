---
id: 2026-12-19-tv-medium-quality-lod
status: done
owner: antigravity
areas: [golf-core, web, protocol, tools]
touches: [packages/golf-core/src/types/golf.ts, apps/web/src/scene/CourseBuilder.ts, apps/web/src/scene/SceneryAssets.ts, apps/web/src/avatar/GolferAvatar.ts, apps/web/src/packs/stylePacks.ts, apps/web/src/main.ts, apps/web/play.html, apps/web/public/golf-cast.js, apps/web/test/cast.test.cjs, contracts/cast-game-protocol.md, tools/cast_golf_preview.py, CHANGELOG.md]
depends_on: []
---

# TV Medium-Grafikstufe mit Spatial LOD & GPU-gebackenem Terrain

## Ziel & Motivation
Die Desktop-Stufe `high` fiel auf dem OLED-TV bei 1080p auf 12–20 fps ab (dynamische `2048`-Soft-Shadows, Live-PBR-FBM-Terrain, ~300 `.glb`-Bäume mit Selbstschatten, 5× dichteres Gras über den gesamten Platz und `Reflector`-Doppelrender). Die neue Stufe `medium` verbindet die bessere Optik am aktiven Loch (`.glb`-Bäume, detailreiches FBM-Terrain, schärfere `vsm@2048`-Schatten) mit klassischer Game-Engine-Optimierung (Spatial-Tile-Frustum-Culling, 3-stufiges Baum-LOD, Distanz-Culling für Gras und 1-Tap-GPU-Baking).

## Scope / Nicht-Scope
- **Im Scope:**
  - Neues Preset `GameQuality = 'tv' | 'medium' | 'high'` inkl. UI-Dropdown in `play.html`, Cast-Bridge (`golf-cast.js`), Preview-CLI (`tools/cast_golf_preview.py`) und Protokoll-Doku (`contracts/cast-game-protocol.md`).
  - Räumliche `120 m × 120 m`-Kacheln für Bäume (`InstancedMesh` mit enger Bounding-Sphere) und `90 m × 90 m`-Kacheln für Tiefenrough-Gras (in `tv`/`medium` nur `150 m` um den aktiven Lochkorridor erzeugt und ab `185 m` Kameradistanz ausgeblendet).
  - 3-stufiges Baum-LOD in `medium`: aktive Lochkorridor-Bäume (`65 m`) als `.glb` mit leichtem `MeshLambertMaterial` (nur `castShadow`), übrige Lochbäume als leichte TV-Bäume ohne Schatten, Außenring als zusammengefasste statische `160 m`-Silhouetten (`buildDistantTreelineSilhouettes`, ~16–20 Tris/Baum, ohne Schatten).
  - GPU-gebackene Terrain-Albedo (`1024×512` Kurs-Cache, `1536×1536` aktives Loch in `medium` mit vollem FBM- & Bunker-Schatten-Shader, `1024×1024` in `tv`) für 1-Tap-Fragment-Lookup auf glatterem `160×115`-Mesh (`medium`).
  - Statische 1-Tap-`VSMShadowMap` (`vsm@2048` in `medium`, `vsm@1024` als neuer Standard in `tv` statt blockigem `BasicShadowMap`), `stencil: false`, Sky-Dome mit `renderOrder = 999` (Early-Z) und ohne `pow()`, sowie 1-Draw-Instanced-Clouds.
  - ES2020-kompatibles `cloneAvatarConfig()` in `GolferAvatar.ts` (ersetzt `structuredClone()` für Cast Chromium < 98) und früheres `installTvOverlays()` für sichtbare TV-Startfehler.
- **Nicht im Scope:**
  - Änderungen an der Flutter-App, `packages/swing` oder der deterministischen Ballphysik (`GolfPhysics.ts`).
  - Unabgestimmte Änderung des Cast-Standard-Presets (`tv` bleibt Standard, `medium`/`high` opt-in).

## Schnittstellen & Protokoll
- `contracts/cast-game-protocol.md` erweitert um `quality: 'medium'` und `shadows: 'vsm'`.
- `apps/web/public/golf-cast.js` leitet beide Werte in den Iframe-Query weiter und erstellt das Iframe bei Änderung neu.
- `tools/cast_golf_preview.py` akzeptiert `--quality {tv,medium,high}` und `--shadows {0,1,basic,vsm,soft}`.

## Arbeitsschritte
- [x] `GameQuality` in `packages/golf-core/src/types/golf.ts` um `'medium'` erweitert
- [x] `cloneAvatarConfig()` und Lambert-Schatteneinstellungen für `medium` in `apps/web/src/avatar/GolferAvatar.ts` ergänzt
- [x] Sky-Shader vereinfacht (`apps/web/src/packs/stylePacks.ts`) und Wolken als einzelnes `InstancedMesh` gebaut
- [x] Räumliche Baum-/Gras-Kacheln, 3-stufiges Baum-LOD und statische Silhouetten in `apps/web/src/scene/SceneryAssets.ts` umgesetzt
- [x] GPU-Terrain-Baking (`medium` mit FBM-Shader @ `1536×1536`), `160×115`-Mesh, Distanz-Gras und 3-Tier-Aktivbaum-Rebuild in `apps/web/src/scene/CourseBuilder.ts` integriert
- [x] `medium`, `vsm@2048`/`vsm@1024`, `stencil: false`, `skyMesh.renderOrder = 999`, frühes `installTvOverlays()`, 4-Hz-Bench-Throttling und `camera.position`-Übergabe in `apps/web/src/main.ts` verdrahtet
- [x] UI-Auswahl (`play.html`), Cast-Bridge (`golf-cast.js`), Preview-CLI, Cast-Test und Protokoll-Doku aktualisiert
- [x] Tests & lokale Verifikation ausgeführt
- [x] `CHANGELOG.md` ergänzt und Plan in `plans/review/` angelegt

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [x] `npm run test:golf` (54 Carry-Fälle bei 30/60 FPS, max. Fehler 0 m; 3/3 Cast-Tests inkl. `quality=medium&shadows=vsm`)
  - [x] `npm run build` (`tsc --noEmit && vite build`)
  - [x] `RECEIVER_ONLY=1 npm run build`
  - [x] `python3 -m py_compile tools/cast_golf_preview.py`
  - [x] `structuredClone`-Audit über `apps/web/src/` und `apps/web/dist/assets/*.js` (`clean`)
  - [x] Headless-Chrome-SwiftShader-Prüfung (`1741×1080`, Loch 1, 0 JS-/WebGL-/Shader-Fehler, `#tv-hint-banner` hidden):
    - `TV/TV`: `77k tris · 137 draws`
    - `TV/MEDIUM`: `106k tris · 141 draws`
    - `TV/HIGH`: `616k tris · 280 draws`
- Manuell (vor Verschiebung von `review/` nach `done/`):
  - [x] Browser-Sichtvergleich `tv` vs. `medium` vs. `high` (Loch 1 und Wasserloch 8)
  - [x] Reale OLED-TV-Benchmarks bei `1080p` und `720p` (`--quality medium --res 1080`, `--res 720`, Loch 8)
  - [x] Sichtprüfung der `vsm@2048`-Schatten, Baumübergänge (`.glb` ↔ TV ↔ Silhouetten) und Gras-Ausblendung auf dem TV

## Übergabe-Notizen
- Branch `feat/tv-medium-quality-lod` wurde in einem isolierten Git-Worktree (`/Users/malte.ludewig/Development/antigravity/golf2-medium-quality`) ab Commit `a0f151c` angelegt, während `2026-12-19-unified-hud` parallel auf `main` lief (aktuell `65fbd15`). Beim späteren Merge in `main` sollten die HUD-Commits und diese Render-Optimierungen sauber zusammenführbar sein (leichte Konfliktprüfung in `apps/web/src/main.ts`, `apps/web/play.html`, `contracts/cast-game-protocol.md` und `CHANGELOG.md` einplanen).
- Die vorherigen uncommitteten TV-Performance-/`structuredClone`-Änderungen im Haupt-Worktree (`golf2`) wurden bewusst nicht verändert; sie sind in diesem Branch vollständig enthalten.
- OLED-TV-Benchmarks auf `main` bestanden (`medium@1080p`: Loch 1 54.8–59.8 fps, Loch 8 54.7–56.4 fps; `medium@720p`: 55.8–57.7 fps) → als Standard übernommen (Nachfolgeplan `2026-12-20-tv-quality-loading-and-review`) und nach `plans/done/` verschoben.
