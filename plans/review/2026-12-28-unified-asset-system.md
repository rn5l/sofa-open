---
id: 2026-12-28-unified-asset-system
status: review # backlog | active | review | done
owner: antigravity
areas: [golf-core, web, tools]
touches:
  - packages/golf-core/src/assets/assetRegistry.ts
  - packages/golf-core/src/types/golf.ts
  - packages/golf-core/src/course/morsum.course.json
  - packages/golf-core/test/precision.ts
  - apps/web/src/scene/CourseBuilder.ts
  - apps/web/src/scene/builders/AreaAssetBuilder.ts
  - apps/web/src/scene/builders/PointAssetBuilder.ts
  - apps/web/src/scene/builders/LinearAssetBuilder.ts
  - apps/web/src/scene/builders/CourseCullGuards.ts
  - apps/web/src/scene/SummerWood.ts
depends_on: []
---

# Einheitliches Asset- & Flächensystem (`CourseBuilder`-Rework)

## Ziel & Motivation
Derzeit mischt `apps/web/src/scene/CourseBuilder.ts` (4.007 Zeilen) Terrain-GLSL-Shader, 30+ hartcodierte `course.id`-Sonderzweige (`sylt`, `morsum`, `castrop`, `dortmund`), Vegetations-Platzierung, Spielflächen-Schutzpuffer und Bauwerke in einer einzigen Datei. Im Kurs-Schema gibt es drei getrennte, uneinheitliche Konzepte (`SharedSurfaceZone`, `StructureEntity`, `TreeSpot`), sodass z. B. Büsche/Hecken unter `surface: 'forest'` überladen und die 5 Morsum-Felder gar nicht im JSON bzw. Editor bearbeitbar sind.

Dieses Rework führt **ohne Engine-Wechsel** (weiterhin schlankes Three.js `^0.174.0`, MIT) eine **zentrale `AssetRegistry`**, eine saubere Trennung zwischen **Physik (`surface`)** und **Darstellung (`asset`)** sowie fokussierte Builder für alle 3 Geometrie-Typen (`area` | `point` | `linear`) ein — vollständig abwärtskompatibel zu allen 5 bestehenden Plätzen und innerhalb des Cast-TV-Budgets (`540p`/`30fps`).

## Scope / Nicht-Scope
- **Im Scope:**
  - `packages/golf-core/src/assets/assetRegistry.ts` als Single Source of Truth für alle Flächen-, Punkt- und Linien-Assets (inkl. optionalem `glbUrl`-Slot für künftige Blender-Hero-Assets).
  - Abwärtskompatible Schema-Erweiterung in `packages/golf-core/src/types/golf.ts` (`asset`, `assetParams` auf `SharedSurfaceZone`, optional `label`/`params` auf `StructureEntity` und `paths`).
  - Schrittweise Zerlegung von `CourseBuilder.ts` in fokussierte Builder (`AreaAssetBuilder`, `PointAssetBuilder`, `LinearAssetBuilder`, `CourseCullGuards`).
  - Entfernung der hartcodierten `course.id`-Verzweigungen (Pilot: `morsum`, danach optional `sylt`, `pebble-beach`, `castrop`, `dortmund`).
  - Sampling-Fix für schmale 3–5 m Hecken/Knick-Streifen (dürfen im 7,5 m-TV-Raster nicht mehr verschwinden).
- **Nicht im Scope:**
  - Kein Wechsel auf eine externe Game-Engine (Needle, Rogue, Hology, X3JS, Babylon.js).
  - Keine Änderung an der Ballflug-Physik (`PHYSICS_DT = 1/180`), am Cast-Protokoll (`contracts/cast-game-protocol.md`) oder an der Flutter-App.
  - Keine Pflicht-Umstellung auf `.glb` — bestehende prozedurale `PaintedParts`-/`InstancedMesh`-Assets bleiben Standard; `glbUrl` ist nur als optionaler Slot vorgesehen.

## Schnittstellen & Protokoll
- Änderungen an `contracts/cast-game-protocol.md` oder `contracts/swing-v*.schema.json`? **Keine.**
- Interne Daten-Schnittstelle: `CourseDataFile` / `SharedSurfaceZone` bleibt zu 100 % abwärtskompatibel (alle neuen Felder sind optional; fehlendes `asset` fällt deterministisch auf `auto` anhand von `surface` + Kurs-Defaults zurück).

## Architektur-Entwurf

### 1. Trennung Physik vs. Darstellung
Bisher war `surface` doppelt belegt (z. B. `'forest'` = Kulisse *und* im Morsum-Code heimlich „Busch-Hecke außer bei 3 IDs“). Künftig gilt:
- **Physik / Gameplay (`surface`):** `'fairway' | 'green' | 'bunker' | 'water' | 'driving_range' | 'deep_rough' | 'ob' | 'kulisse'`
  *(Hinweis: Bestehendes `surface: 'forest'` bleibt aus Kompatibilitätsgründen gültig und wird als `surface: 'kulisse'` + `asset: 'auto'` interpretiert.)*
- **Darstellung (`asset`):** ID aus `ASSET_REGISTRY` (z. B. `woodland_summer`, `shrub_hedge_coastal`, `shrub_hedge_hydrangea`, `dune_fescue`, `field_grain`, `field_meadow`, `field_marsh`, `water_pond`).

### 2. Drei einheitliche Asset-Kategorien (`assetRegistry.ts`)
```ts
export type AssetCategory = 'area' | 'point' | 'linear';

export interface AssetParamDef {
  key: 'density' | 'heightScale' | 'width' | 'scale' | 'yaw' | 'seed' | 'edgeSoftness' | 'depth' | 'bloomRatio';
  labelDe: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
}

export interface AssetDefinition {
  id: string;
  labelDe: string;
  category: AssetCategory;
  groupDe: string; // z. B. "Vegetation", "Felder & Küste", "Bauwerke", "Wege & Zäune"
  defaultSurface?: SharedSurfaceZone['surface'] | 'kulisse';
  allowedSurfaces?: Array<SharedSurfaceZone['surface'] | 'kulisse'>;
  params: AssetParamDef[];
  tvBudget: {
    maxDistM: number;       // Default-Culling-Radius im TV-Modus
    gridSpacingTvM?: number;
    gridSpacingHighM?: number;
    maxInstancesTv?: number;
  };
  /** Optionaler Pfad für künftige Blender-Exports (glTF/GLB). */
  glbUrl?: string;
  /** Kurze Beschreibung / Tipp im Inspector (Deutsch). */
  hintDe?: string;
}
```

### 3. Erste Asset-Liste (aus dem bestehenden Bestand abgeleitet)

| Kategorie | `id` | `labelDe` | Ersetzt bisherigen Code / Sonderfall |
| --- | --- | --- | --- |
| `area` | `woodland_summer` | Laub-/Mischwald (Sommerwald) | `WoodlandGrid` / `morsumBigWoods` |
| `area` | `woodland_pine` | Kiefern- & Küstenwald | `morsum-wald-ne`, `morsum-copse-*` |
| `area` | `shrub_hedge_coastal` | Küsten-Knick / Büsche | `syltShrubs` (Sylt) |
| `area` | `shrub_hedge_hydrangea` | Küsten-Büsche mit Hortensien | `syltShrubs` + `isMorsumCourse` Blüten |
| `area` | `dune_fescue` | Dünen- & Fescue-Grasbüschel | `tufts` mit `isSyltDunes` |
| `area` | `rough_tufts` | Deep-Rough-Grasbüschel | `tufts` (Parkland) |
| `area` | `field_grain` | Getreidefeld (gemäht) | `morsum` `fieldDefs` (`#b49e60`, `#8f814e`) |
| `area` | `field_meadow` | Weide / Wiese | `morsum` `fieldDefs` (`#58693f`, `#5c6e43`) |
| `area` | `field_marsh` | Salzwiese / Marsch | `morsum` `fieldDefs` (`#4a5c39`) |
| `area` | `water_pond` | Teich / Wasserfläche | `sharedZones[surface='water']` |
| `area` | `play_surface` | Spielfläche (ohne Bewuchs) | `fairway` / `green` / `bunker` / `driving_range` |
| `point` | `tree_deciduous` | Laubbaum (Einzel) | `TreeSpot.kind = 'deciduous'` |
| `point` | `tree_pine` | Kiefer (Einzel) | `TreeSpot.kind = 'pine'` |
| `point` | `tree_cypress` | Zypresse (Einzel) | `TreeSpot.kind = 'cypress'` |
| `point` | `tree_poplar` | Pappel (Einzel) | `TreeSpot.kind = 'poplar'` |
| `point` | `shrub_single` | Einzelbusch | `TreeSpot.kind = 'bush'` |
| `point` | `morsum_clubhouse` | Friesisches Reetdach-Clubhaus | `StructureEntity.kind = 'morsum_clubhouse'` |
| `point` | `sylt_clubhouse` | Sylt Clubhaus | `sylt_clubhouse` |
| `point` | `clubhouse` / `lodge` | Clubhaus / Lodge | `clubhouse` / `lodge` |
| `point` | `grandstand` | Tribüne | `grandstand` |
| `point` | `abschlaghaus_arc` | Abschlaghaus (Bogen) | `abschlaghaus_arc` |
| `point` | `sylt_shelter` / `sylt_hangar` | Unterstand / Hangar | `sylt_shelter` / `sylt_hangar` |
| `point` | `lighthouse` | Leuchtturm | `lighthouse` |
| `point` | `brick_bridge` | Backsteinbrücke | `brick_bridge` |
| `point` | `flower_bed` | Hortensien-Beet | `flower_bed` |
| `point` | `villa` / `tennis_court` | Villa / Tennisplatz (Batched) | `villa` / `tennis_court` |
| `point` | `practice_flag` | Übungsfahne | `practice_flag` |
| `linear` | `path_gravel` | Kiesweg (< 6 m) | `environment.paths` (`width < 6`) |
| `linear` | `path_asphalt` | Asphaltstraße (≥ 6 m) | `environment.paths` (`width >= 6`) |
| `linear` | `seawall` | Ufermauer / Deichkante | `StructureEntity.kind = 'seawall'` |
| `linear` | `pier` | Seebrücke / Steg | `StructureEntity.kind = 'pier'` |
| *(Ausblick)* | `fence_koppel` | Koppelzaun (Post & Rail) | Optional in Phase 4 |

### 4. Geplante Modul-Zerlegung von `CourseBuilder.ts` (4.007 Zeilen)
1. **`apps/web/src/scene/builders/CourseCullGuards.ts`**
   - Zentrale Ausschluss-Helfer (`isOnPlaySurface`, `isOnPath`, `distanceToHoleCorridorSq`), einheitlich nutzbar von `AreaAssetBuilder` *und* vom Editor-Validator (`EditorValidation.ts`).
   - Vorberechnete Bounding-Boxes pro Loch/Pfad (spart unnötige `pointInPolygon`-Checks im TV-Build).
2. **`apps/web/src/scene/builders/AreaAssetBuilder.ts`**
   - Rendert alle `area`-Assets aus `sharedZones`:
     - `woodland_*` (`WoodlandGrid` / `SummerWood`)
     - `shrub_hedge_*` (InstancedMesh + optional Hortensien-Blütenlayer)
     - `dune_fescue` / `rough_tufts` (InstancedMesh)
     - `field_*` (Sutherland-Hodgman-geclipptes `18 m`-Geländeraster mit `polygonOffset` — ausgelagert aus `CourseBuilder.ts:1245–1340`)
   - **Schmale-Hecken-Fix:** Wenn das Welt-Raster (`spacing = 7.5 m` TV / `5.2 m` High) in einer Zone `0` Punkte trifft, automatisch Zentroid- + Polylinien-/Kanten-Mittelpunkt-Sampling als Fallback ausführen, sodass keine 3–5 m Hecke mehr unsichtbar bleibt.
   - **Editor-/Full-Preview-Option:** Akzeptiert `cullMode: 'active-hole' | 'course-wide'`, damit der Editor (siehe Plan `2026-12-28-course-editor-overhaul.md`) weit entfernte Zonen optional vollständig anzeigen kann.
3. **`apps/web/src/scene/builders/PointAssetBuilder.ts`**
   - Vereint den riesigen `buildStructure`-Block (`CourseBuilder.ts:1009–1206`) und `buildCourseTrees` (`CourseBuilder.ts:3909–3990`) inklusive Batches (`villaBatch`, `courtBatch`, `practiceSpots`) und optionalem `glbUrl`-Loader-Hook.
4. **`apps/web/src/scene/builders/LinearAssetBuilder.ts`**
   - Dünner Wrapper um `PathNetwork.ts` + `seawall`/`pier`, gesteuert durch `asset`-IDs (inkl. sauberer `width`-/`height`-Defaults aus der Registry).

### 5. Inventar aller zu eliminierenden `course.id`-Sonderfälle in `CourseBuilder.ts`
- **Zeile 841 (`dortmund` / `castrop`):** `neighbourhood(course.id)` → optionales `environment.neighbourhoodPreset` im JSON.
- **Zeile 1243–1340 (`morsum` `fieldDefs`):** Die 5 hartcodierten Felder als `sharedZones` mit `asset: 'field_grain' | 'field_meadow' | 'field_marsh'` nach `morsum.course.json` verschieben.
- **Zeile 1341–1585 (`sylt` Horizont & Wellen):** Über `environment.backdropParams` (z. B. `horizonProfile: 'coastal-low' | 'parkland-rolling' | 'hills-high'`) steuern.
- **Zeile 2337–2354 (Terrain-Shader-Farben `sylt` / `morsum`):** Über `environment.paletteVariant` (`'coastal-dunes' | 'parkland'`) steuern.
- **Zeile 2905 (`dortmund` / `castrop` `joinHorizon`):** Über `environment.horizonProfile`.
- **Zeile 3044–3178 (`isSyltCourse`, `isMorsumCourse`, `morsumBigWoods`, `isSyltZone`):** Komplett durch `sz.asset` (`woodland_pine` vs. `shrub_hedge_hydrangea` vs. `shrub_hedge_coastal` vs. `dune_fescue`) ersetzen.
- **Zeile 3207 (Hortensien auf Büschen):** Wird zu `asset: 'shrub_hedge_hydrangea'` (mit Parameter `bloomRatio`, Default `0.52`).
- **Zeile 3251–3299 (`isSyltDunes`):** Wird zu `asset: 'dune_fescue'`.
- **Zeile 3909–3971 (`isSyltTreeCourse`, `castrop` `farLimit`):** Über `environment.treeStyle` / `tvBudget` in der Registry.

## Arbeitsschritte

### Phase 1 — Schema & Asset-Registry (ohne Verhaltensänderung)
- [ ] `packages/golf-core/src/assets/assetRegistry.ts` anlegen (Typen, `ASSET_REGISTRY`, Helfer `getAssetDef(id)`, `resolveZoneAsset(zone, course)`, `listAssetsByCategory(cat)`).
- [ ] `packages/golf-core/src/types/golf.ts` abwärtskompatibel erweitern: `SharedSurfaceZone` erhält `asset?: string`, `assetParams?: Partial<Record<AssetParamDef['key'], number>>`, `surface` erlaubt zusätzlich `'kulisse'`; `StructureEntity` erhält optional `params?: Record<string, number>`.
- [ ] `packages/golf-core/src/index.ts` Exports ergänzen.
- [ ] Unit-Tests in `packages/golf-core/test/precision.ts` für `resolveZoneAsset` (Fallback alter Zonen ohne `asset` auf `dortmund`, `castrop`, `pebble-beach`, `sylt`, `morsum`).

### Phase 2 — Builder-Zerlegung & Sampling-Fix
- [ ] `CourseCullGuards.ts` extrahieren (gemeinsame AABB-beschleunigte Schutzpuffer für Fairway/Grün/Tee/Bunker/Weg).
- [ ] `AreaAssetBuilder.ts` extrahieren (Wald, Küsten-Büsche, Hortensien, Dünen-/Rough-Grasbüschel, geclippte `18 m`-Felder) + Zentroid-/Kanten-Fallback für schmale 3–5 m Hecken.
- [ ] `PointAssetBuilder.ts` extrahieren (Strukturen + Einzelbäume/-büsche + optionaler `glbUrl`-Hook als Stub/Lazy-Loader).
- [ ] `LinearAssetBuilder.ts` als Schnittstelle für Wege/Mauern/Stege ergänzen.
- [ ] `CourseBuilder.ts` auf die neuen Builder umstellen; `cullMode`-Parameter (`'active-hole' | 'course-wide'`) an `rebuild()` / `setActiveHole()` durchreichen.
- [ ] Sicherstellen, dass `rebuild('tv')` identische Draw-Call-Zahlen / Budgets hält (keine Pro-Frame-Allokationen).

### Phase 3 — Pilot-Migration `morsum` & JSON-Bereinigung
- [ ] `tools/refine_morsum_course.py` bzw. Migrationsskript so erweitern, dass `morsum.course.json`:
  - die 5 bisher hartcodierten Felder als explizite `sharedZones` (`asset: 'field_grain' | 'field_meadow' | 'field_marsh'`, `surface: 'kulisse'`) enthält;
  - `morsum-wald-ne`, `morsum-copse-h9-h10`, `morsum-copse-h2-h4` und NE-Wäldchen explizit `asset: 'woodland_pine'` erhalten;
  - alle 100+ Knick-/Busch-Zonen `asset: 'shrub_hedge_hydrangea'` erhalten;
  - `deep_rough`-Zonen `asset: 'dune_fescue'` erhalten.
- [ ] `morsum`-spezifische Branches (`fieldDefs`, `morsumBigWoods`, `isMorsumCourse` in `buildZoneVegetation`) aus `CourseBuilder.ts` entfernen.
- [ ] Visuellen Vorher-/Nachher-Abgleich auf `H1`, `H2`, `H6`, `H8`, `H9`, `H13`, `H14`, `H17`, `H18` prüfen.

### Phase 4 — Übrige Plätze & Doku
- [ ] Optional nach Pilot-Abnahme: `sylt`, `pebble-beach`, `castrop`, `dortmund` per Skript mit expliziten `asset`-IDs versehen und verbleibende `course.id`-Sonderfälle entfernen.
- [ ] `CHANGELOG.md` ergänzen, Tests prüfen und Plan nach `plans/review/` verschieben.

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [ ] `npm run test:golf` (inkl. 180 Carry-Fälle 30/60 FPS `0 m` Abweichung + Asset-Fallback-Tests)
  - [ ] `RECEIVER_ONLY=1 npm run build`
  - [ ] `npm run build`
- Visuell / Browser-QA:
  - [ ] `play.html?course=morsum` (Bahnen 1, 2, 6, 8, 9, 13, 14, 17, 18) — `0` Konsolenfehler, alle Felder/Wälder/Hecken/Hortensien identisch oder besser
  - [ ] Stichprobe auf `dortmund`, `castrop`, `pebble-beach`, `sylt` (Rückwärtskompatibilität ohne Migration)
- Manuell (TV-Abnahme):
  - [ ] Draw-Call-Zahl & FPS im TV-Modus (`540p`/`30fps`) vor/nach Umbau vergleichen
  - [ ] Echter TV-Cast-Test auf Chromecast / Google TV

## Übergabe-Notizen
- **Koordination mit Editor-Plan:** Phase 1 (`assetRegistry.ts`) ist die direkte Grundlage für Phase D des parallelen Plans `plans/backlog/2026-12-28-course-editor-overhaul.md` (3 einheitliche Tools `+ Fläche`, `+ Objekt`, `+ Linie/Weg`). Beide Pläne berühren `apps/web/src/scene/CourseBuilder.ts` nur über dessen öffentliche Schnittstelle (`rebuild`, `setActiveHole`, `cullMode`).
- **Achtung bestehende uncommittete Dateien:** `apps/web/src/main.ts`, `apps/web/play.html`, `apps/web/src/avatar/avatarConfig.json`, `apps/web/src/styles/main.css` enthalten vorbestehende Änderungen — bei der Umsetzung unangetastet lassen.
- **Performance-Risiko:** `AreaAssetBuilder` darf bei `quality === 'tv'` keine zusätzlichen Materialien oder ungebatchten Meshes pro Zone erzeugen — weiter streng `InstancedMesh` pro Asset-Typ (nicht pro Zone!) nutzen.
- **Schnittstelle für Blender-Assets:** Das optionale `glbUrl`-Feld in `AssetDefinition` erlaubt es, einzelne Hero-Objekte später mit Blender zu modellieren und nahtlos gegen prozedurale `PaintedParts`-Builder auszutauschen.
