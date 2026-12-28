---
id: 2026-12-28-course-editor-overhaul
status: review # backlog | active | review | done
owner: antigravity
areas: [web]
touches:
  - apps/web/course-editor.html
  - apps/web/src/editors/courseEditor.ts
  - apps/web/src/editors/editor/MapRenderer.ts
  - apps/web/src/editors/editor/EditorInspector.ts
  - apps/web/src/editors/editor/EditorHistory.ts
  - apps/web/src/editors/editor/EditorValidation.ts
  - apps/web/src/editors/editor/PreviewViewport.ts
  - apps/web/src/editors/editor/EditorDraftTool.ts
depends_on:
  - 2026-12-28-unified-asset-system # Nur für Phase D (einheitliche Asset-Tools); Phasen A–C sind unabhängig umsetzbar
---

# Platz-Editor Modernisierung (`course-editor.html`)

## Ziel & Motivation
Der Platz-Editor (`apps/web/course-editor.html`, `apps/web/src/editors/courseEditor.ts` — 2.384 Zeilen) ist organisch gewachsen und bremst inzwischen beim Pflegen realer 18-Loch-Plätze wie Pebble Beach, Sylt und Morsum spürbar aus:
- **Unsichtbare Flächen in der 3D-Vorschau:** `courseEditor.ts` ruft an Zeilen `369` und `1219` fest `courseBuilder.rebuild('tv')` auf → Zonen jenseits `150–260 m` vom aktiven Loch werden weggecullt, schmale Hecken fallen durch das `7,5 m`-TV-Raster.
- **Träge Edits & hoher Speicherverbrauch:** `sync3DAndUI()` führt bei jedem Edit ein komplettes `JSON.stringify` des Kurses + vollen `rebuild('tv')` aus (Undo-Stack hält bis zu `100` komplette JSON-Strings, bei 18-Loch-Plätzen ~30–65 MB).
- **Überladene Auswahl & fehlende Filter:** Bei 110+ Hecken-/Buschzonen (Morsum) sind die flachen Dropdowns (`#feature-select`, `#rough-select`, `#structure-select`) kaum nutzbar.
- **Inkonsistente UX & Sprache:** UI-Shell ist Deutsch, große Teile von `courseEditor.ts` sind Englisch (`No Selection`, `Delete Zone`, `Tree #1`, `Back tee`, `Overlay: Off`, `Loaded ...`).
- **Fehlende Basis-Werkzeuge:** Kein Löschen-Button für Bauwerke (`structure`), kein `Delete`/`Backspace`-Shortcut, kein Duplizieren, kein Retina-HiDPI-Scaling auf `#map-canvas`, keine Layer-Toggles, keine Validierungs-Warnungen für verschluckte Zonen oder Bäume auf dem Fairway.
- **Winzige 3D-Vorschau (`360×230 px`)**, die unter `820 px` Fensterbreite sogar komplett ausgeblendet wird.

Dieser Plan bringt den Editor in **5 klaren Phasen** auf ein sauberes, schnelles, durchgängig deutsches Niveau — abgestimmt auf das neue Asset-System (`2026-12-28-unified-asset-system`).

## Scope / Nicht-Scope
- **Im Scope:**
  - Sofort-Fixes (Vorschau-Qualität umschaltbar, HiDPI-Canvas, Tastatur-Shortcuts, fehlende Löschen-/Duplizieren-Aktionen, vollständige deutsche UI, responsive Inspector-Ansicht unter `820 px`).
  - Performance- & History-Upgrade (schnellere Vorschau-Aktualisierung, speichereffiziente History).
  - Layer-Panel, durchsuchbare Elementliste & Live-Validierung (Warnungen direkt auf Karte und im Inspector).
  - Vereinheitlichung auf 3 Werkzeuge (`+ Fläche`, `+ Objekt`, `+ Linie / Weg`) aus `assetRegistry.ts`, erweiterter Inspector (`scale`/`yaw` für alle Bauwerke, Parameter-Sliders), vergrößerbare 3D-Vorschau mit Kamera-Presets.
  - Saubere Zerlegung von `courseEditor.ts` (2.384 Zeilen) in fokussierte Module unter `apps/web/src/editors/editor/`.
- **Nicht im Scope:**
  - Keine Änderung am Spiel-HUD (`play.html`), an `main.ts` oder am Cast-Protokoll.
  - Keine neue Frontend-Framework-Migration (kein React/Vue) — schlankes TypeScript + HTML/CSS passend zum restlichen `apps/web/`-Setup.
  - Kein Backend-Deploy für `/__dev/save-course` (bleibt Dev-Server-Endpunkt in `vite.config.ts`).

## Schnittstellen & Protokoll
- Änderungen an `contracts/cast-game-protocol.md` oder `contracts/swing-v*.schema.json`? **Keine.**
- Nutzt `cullMode: 'active-hole' | 'course-wide'` auf `CourseBuilder` und `assetRegistry.ts` aus `2026-12-28-unified-asset-system` (nur ab Phase D zwingend).

## Arbeitsschritte

### Phase A — Sofort-Fixes, Shortcuts & Sprachbereinigung *(unabhängig umsetzbar)*
- [ ] **Vorschau-Qualität umschaltbar machen** (`courseEditor.ts:369`, `1219`):
  - Default auf **`'high'` (Editor-Vorschau)** statt fest `'tv'` setzen, damit gezeichnete Wälder, Hecken und Grasbüschel nicht ab `150–260 m` verschwinden.
  - Kompakter Umschalter **`Vorschau: Editor | TV`** im Preview-Header zum schnellen TV-Culling-/Budget-Check.
- [ ] **HiDPI/Retina-Schärfe für `#map-canvas`** (`handleResize()`): `devicePixelRatio` (gecappt auf `2`) analog zu `#preview-canvas` anwenden (`ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`).
- [ ] **Fehlende Basis-Aktionen ergänzen:**
  - `Delete` / `Backspace` löscht ausgewähltes Element (mit Sicherheitsabfrage nur bei großen Zonen/Bauwerken; Undo bleibt immer aktiv).
  - **`Duplizieren` (`Strg/⌘+D`)** für Zonen, Bäume/Büsche, Bunker, Wasser, Bauwerke (leicht versetzt platziert).
  - **Löschen-Button für `structure`** (fehlt aktuell im Inspector um Zeile `2010–2025`).
  - **Vertex-Aktion „Punkt auf Kante einfügen“** per Klick/Doppelklick auf ein Polygon-/Weg-Segment (statt umständlich über Inspector-Buttons).
  - `scale` und `yaw` für **alle** Bauwerke im Inspector zugänglich machen (`abschlaghaus_arc`, `morsum_clubhouse`, `brick_bridge`, `flower_bed`, `lighthouse` usw.).
- [ ] **Vollständige deutsche UI (Regel aus `AGENTS.md`):**
  - Alle englischen Labels, Statusmeldungen, Dropdowns, `Hole X:`, `Overlay: Off`, `No Selection`, `Delete Zone/Bunker/Water/Tree`, `Back tee`/`Forward tee`, `Height Pin` usw. konsistent ins Deutsche übersetzen.
  - Fallback-`<option>`-Liste im `#course-select` aktualisieren (oder leer lassen, bis `populateCourseSelector()` aus `getAvailableCourses()` befüllt).
- [ ] **Responsive Layout fixen:** Statt `.sidebar { display: none; }` unter `820 px` einen umschaltbaren **Tab/Drawer (`Karte | Vorschau | Details`)** anbieten, damit Inspektor und 3D-Vorschau auch auf kleinen Fenstern nutzbar bleiben.

### Phase B — Performance & Speicher-Hygiene
- [ ] **Inkrementelles Preview-Update:**
  - Während des Ziehens eines Punktes (`pointermove`) nur **2D-Karte** mit `requestAnimationFrame` aktualisieren; 3D-`rebuild` erst beim `pointerup` (oder sauber gedrosselt per `debounce`).
  - Wo möglich nur `setActiveHole(this.hole)` statt vollständigem `rebuild()` ausführen (z. B. beim Verschieben von Tee/Pin/Bunker/Fairway/Baum des aktuellen Lochs); vollen `rebuild()` nur bei globalen Änderungen (`sharedZones`, `paths`, `structures`, `heightmap`, `coastline`).
- [ ] **Effiziente History (`EditorHistory.ts`):**
  - Statt 100 kompletter Kurs-JSON-Strings im RAM (~30–65 MB bei 18-Loch-Plätzen): kompaktes Undo/Redo-Limit bzw. strukturelle Patches / `structuredClone` mit Größenbudget (z. B. max. 30–40 Snapshots oder Delta-Patches auf geänderter Top-Level-Sektion `holes[i]` / `sharedZones` / `structures` / `paths`).
  - Anzeige des Dirty-Status inkl. ungespeicherter Anzahl Änderungen im Speichern-Button (`Speichern •` / Status-Badge).
- [ ] **Speicher-Komfort:** Hinweis auf fehlenden `ALLOWED_COURSES`-Eintrag direkt im Status, falls `/__dev/save-course` `400` liefert.

### Phase C — Layer-Steuerung, Suche & Live-Validierung
- [ ] **Layer-Sichtbarkeit** (kleines einklappbares Panel unter *Ansicht & Karte*, in `localStorage` gemerkt):
  - Schalter für: *Referenzkarte*, *Höhenlinien*, *Spielflächen (Fairway/Grün/Bunker)*, *Wege*, *Zonen (Wald/Büsche/Felder/Rough)*, *Einzelbäume/-büsche*, *Bauwerke*, *Höhenpunkte*, *Beschriftungen*.
  - *Ausgewählte Zone hervorheben* (deutlicher Umriss, übrige Flächen leicht abblenden).
- [ ] **Durchsuchbare & gruppierte Elementliste:**
  - Das überladene `#feature-select` (plus redundante `#structure-select`/`#rough-select`) durch ein kompaktes **Such-/Filter-Panel** ersetzen:
    - Textsuche nach ID/Name (z. B. `morsum-wald`, `copse`, `H18`, `Teich`).
    - Kategorie-Chips: *Loch*, *Zonen*, *Wege*, *Bauwerke*, *Bäume*, *Höhen*.
    - Klick wählt direkt aus + optional *Zentrieren* (Fokus).
- [ ] **Live-Validierung (`EditorValidation.ts`) — direkt im Editor sichtbar:**
  - Nutzt `CourseCullGuards` (identische Logik wie 3D-Spiel!) für sofortige Qualitätsprüfungen:
    - **Geschluckte Zone (Warnung gelb):** Eine gezeichnete Fläche liefert `0` sichtbare Elemente, weil sie komplett vom Spielflächen- oder Wege-Puffer überdeckt wird.
    - **Baum/Busch auf Spielfläche oder Weg (Warnung orange):** Überlappt Fairway, Grün, Abschlag-Radius oder Weg.
    - **Schema-Check (Fehler rot):** Doppelte `zone.id`, ungültige Kontur (`< 3` Punkte), fehlende `name`/`distanceMen`/`distanceWomen`.
  - Dezente Markierung auf der 2D-Karte + anklickbare Liste unter einem **`Prüfung (N)`**-Badge im Header/Sidebar (klick springt direkt zur Problemstelle).

### Phase D — Einheitliche Asset-Werkzeuge & 3D-Vorschau *(setzt `2026-12-28-unified-asset-system` Phase 1 voraus)*
- [ ] **3 universelle Werkzeuge** statt verstreuter `+ Wald` / `+ Baum` / `+ Busch` / `+ Deep Rough`-Buttons:
  1. **`+ Fläche`** → wählbar über Asset-Picker (gruppiert aus `ASSET_REGISTRY`: *Wald*, *Küsten-Büsche*, *Hortensien-Büsche*, *Dünen*, *Getreidefeld*, *Wiese*, *Salzwiese*, *Wasser*, *Deep Rough*, *OB*).
  2. **`+ Objekt`** → alle Punkt-Assets aus `ASSET_REGISTRY` (Einzelbäume, Einzelbüsche, Clubhäuser, Leuchtturm, Brücke, Blumenbeet, Unterstand, Hangar, Übungsfahne, Villa, Tennisplatz).
  3. **`+ Linie / Weg`** → Kiesweg, Asphaltstraße, Ufermauer, Seebrücke/Steg.
- [ ] **Einheitlicher Inspector (`EditorInspector.ts`):**
  - Für jede Fläche getrennt anzeigbar: **Funktion (Physik)** (`kulisse` | `deep_rough` | `ob` | `water` | `fairway` | `green` | `bunker` | `driving_range`) **+** **Asset (Optik)** **+** dynamisch aus `AssetDefinition.params` generierte Regler (*Dichte*, *Höhe*, *Blütenanteil*, *Breite*, *Drehung*, *Tiefe*).
  - Klare Klartext-Vorschau im Inspector, wie viele Instanzen die Fläche aktuell erzeugt (z. B. `42 Büsche · 18 Hortensien`, bzw. `0 — durch Wegpuffer verdeckt`).
  - Kontur-Helfer: *Glätten*, *Vereinfachen (Douglas-Peucker)*, *Größe ±10 %*, *Drehen*.
- [ ] **Erweiterte 3D-Vorschau (`PreviewViewport.ts`):**
  - **Größen-Umschalter:** Kompakt (`360×230`), Groß (50/50 Split) oder Vollbild.
  - **Kamera-Presets:** *Oben*, *Abschlag → Grün* (echte Spielperspektive!), *Grün*, *Auswahl fokussieren*.
  - **Direkt-Sprung ins Spiel:** Button **`Loch spielen ↗`** öffnet `play.html?course=<id>&hole=<num>`.
  - **Live-Vorschau für Entwürfe:** Beim Zeichnen einer Fläche oder eines Weges den Umriss bereits klar in der 2D-Karte und mit Längen-/Flächenangabe (`m` / `m²`) anzeigen.
  - **Bisherige `TV`-Culling-Grenze sichtbar** als optionaler Kreis (`TV-Reichweite`), wenn `Vorschau: TV` aktiv ist.

### Phase E — Modul-Zerlegung von `courseEditor.ts` (2.384 Zeilen)
- [ ] Aufteilen in übersichtliche, leicht testbare Dateien:
  - `apps/web/src/editors/editor/MapRenderer.ts` — 2D-Canvas-Rendering, Overlays, Höhenlinien, Layer-Steuerung, Validierungs-Badges.
  - `apps/web/src/editors/editor/EditorInspector.ts` — datengetriebener Inspector aus `ASSET_REGISTRY`.
  - `apps/web/src/editors/editor/EditorHistory.ts` — speichereffizientes Undo/Redo + Dirty-Tracking.
  - `apps/web/src/editors/editor/EditorValidation.ts` — Live-Prüfungen über `CourseCullGuards`.
  - `apps/web/src/editors/editor/PreviewViewport.ts` — Three.js-Orbit-Vorschau, Kamera-Presets, TV-/Editor-Modus.
  - `apps/web/src/editors/editor/EditorDraftTool.ts` — Zeichnen von Flächen/Linien, Segment-Insertion, Live-Längen-/Flächenmessung.
  - `apps/web/src/editors/courseEditor.ts` bleibt als schlanker Orchestrator (~300–450 Zeilen).
- [ ] `CHANGELOG.md` ergänzen, Browser-QA durchführen und Plan nach `plans/review/` verschieben.

## Empfohlene Reihenfolge (gemeinsam mit Asset-System-Plan)
1. **Editor Phase A** *(schneller Sofort-Gewinn: Editor-Vorschau zeigt wieder alle Zonen, HiDPI, Shortcuts, Deutsch, Structure-Löschen)*.
2. **Asset-System Phase 1 + 2** *(`assetRegistry.ts` + `CourseBuilder`-Zerlegung + `CourseCullGuards` + Hecken-Sampling-Fix)*.
3. **Asset-System Phase 3** *(Pilot `morsum` — alle 5 Felder & 110 Zonen sauber im JSON)*.
4. **Editor Phase B + C + D** *(Performance, Layer, Suche, Live-Validierung, 3 einheitliche Tools, erweiterte 3D-Vorschau)*.
5. **Editor Phase E** *(finales Aufteilen von `courseEditor.ts`)* + optional **Asset-System Phase 4** *(weitere Plätze)*.

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [ ] `npm run test:golf`
  - [ ] `npm run build`
  - [ ] Unit-Tests für `EditorHistory` (Undo/Redo/Dirty) und `EditorValidation` (geschluckte Zonen, Baum auf Fairway, Doppel-IDs)
- Manuell / Browser-QA:
  - [ ] `course-editor.html?course=morsum` (Desktop `1440×900` & schmal `760×700`): `0` Konsolenfehler, Overlays (`satellite`, `vector`, `sketch`) scharf auf HiDPI, alle entfernten Zonen in der Editor-Vorschau sichtbar
  - [ ] Stichprobe `pebble-beach`, `sylt`, `castrop`, `dortmund`: Laden, Punkt verschieben, Undo/Redo, Duplizieren, Löschen, Suche, Layer-Toggles, Validierungs-Sprung, Speichern-Check
  - [ ] Test **Vorschau: Editor vs. TV** (bestätigt, dass Zonen > 260 m im Editor-Modus sichtbar sind und im TV-Modus das reale TV-Culling abbilden)

## Übergabe-Notizen
- **`beforeunload`-Schutz** ist bereits in `courseEditor.ts:301` vorhanden und muss beim Umbau in `EditorHistory.ts` erhalten bleiben.
- **`ALLOWED_COURSES`** in `apps/web/vite.config.ts` enthält bereits alle 5 Plätze (`castrop`, `dortmund`, `pebble-beach`, `sylt`, `morsum`).
- **Achtung bestehende uncommittete Dateien:** `apps/web/src/main.ts`, `apps/web/play.html`, `apps/web/src/avatar/avatarConfig.json`, `apps/web/src/styles/main.css` nicht anfassen.
- **Konfliktfreiheit:** Solange `courseEditor.ts` nur über die öffentliche API von `CourseBuilder` (`rebuild`, `setActiveHole`, `cullMode`) mit der 3D-Szene spricht, können Teile der Editor-Modernisierung (Phase A/B/C) und der Asset-Builder-Zerlegung sauber hintereinander oder in getrennten Worktrees laufen.
