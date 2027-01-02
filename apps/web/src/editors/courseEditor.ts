import {
  getActiveCourse,
  getAssetDef,
  getAvailableCourses,
  getOvalPoint,
  getPinPosition,
  getRawGreenTerrainPreview,
  invalidateCoastlineCache,
  invalidateContourCache,
  listAssetsByCategory,
  ovalNormalizedRadius,
  resolveZoneAssetId,
  sampleMacroTerrainHeight,
  sampleTerrainNormal,
  setActiveCourse,
  setActiveCourseData,
  setRawGreenTerrainPreview,
  type CourseDefinition,
  type ElevationNode,
  type HoleDefinition,
  type SharedZoneSurface,
  type StructureEntity,
  type Vec2
} from '@golf2/golf-core';
import type { CourseThemeId } from '../scene/themes';
import {
  findClosestSegmentInsertIndex,
  formatDraftMetrics,
  roundPt
} from './editor/EditorDraftTool';
import { EditorHistory } from './editor/EditorHistory';
import { renderEditorInspector } from './editor/EditorInspector';
import { validateCourseForEditor } from './editor/EditorValidation';
import { renderEditorMap, screenToWorld, worldToScreen } from './editor/MapRenderer';
import { PreviewViewport } from './editor/PreviewViewport';
import {
  DEFAULT_LAYER_FLAGS,
  featureKey,
  getPolyCenter,
  type DraftMode,
  type EditorLayerFlags,
  type FeatureCategory,
  type FeatureEntry,
  type PreviewSizeMode,
  type Selection,
  type ValidationIssue
} from './editor/types';

const LAYER_STORAGE_KEY = 'sofa-open-editor-layers-v1';

const LAYER_LABELS: Array<[keyof EditorLayerFlags, string]> = [
  ['overlay', 'Referenzkarte'],
  ['contours', 'Höhenlinien'],
  ['playSurfaces', 'Spielflächen'],
  ['paths', 'Wege'],
  ['zones', 'Flächen'],
  ['trees', 'Bäume/Büsche'],
  ['structures', 'Bauwerke'],
  ['elevationNodes', 'Höhenpunkte'],
  ['labels', 'Namen'],
  ['warnings', 'Warnungen']
];

function ensureZoneContour(zone: { x: number; z: number; rx: number; rz: number; rotation?: number; contour?: Vec2[] }): Vec2[] {
  if (zone.contour && zone.contour.length >= 3) return zone.contour;
  const pts: Vec2[] = [];
  const rot = zone.rotation ?? 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const lx = Math.cos(a) * zone.rx;
    const lz = Math.sin(a) * zone.rz;
    pts.push(roundPt(zone.x + lx * cos - lz * sin, zone.z + lx * sin + lz * cos));
  }
  zone.contour = pts;
  return pts;
}

function ensureFairwayContours(h: HoleDefinition): Vec2[][] {
  if (h.fairwayContours && h.fairwayContours.length > 0) return h.fairwayContours;
  const spine = h.fairwayPath.length >= 2 ? h.fairwayPath : [h.teeMen, { x: h.green.x, z: h.green.z, halfWidth: 13 }];
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  for (let i = 0; i < spine.length; i++) {
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(spine.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    const hw = 'halfWidth' in spine[i] ? (spine[i] as { halfWidth: number }).halfWidth : 13;
    left.push(roundPt(spine[i].x + nx * hw, spine[i].z + nz * hw));
    right.push(roundPt(spine[i].x - nx * hw, spine[i].z - nz * hw));
  }
  h.fairwayContours = [[...left, ...right.reverse()]];
  return h.fairwayContours;
}

function loadSavedLayers(): EditorLayerFlags {
  try {
    const raw = localStorage.getItem(LAYER_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LAYER_FLAGS };
    return { ...DEFAULT_LAYER_FLAGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_LAYER_FLAGS };
  }
}

class CourseEditorApp {
  private course!: CourseDefinition;
  private holeIdx = 0;
  private selection: Selection = null;
  private camX = 0;
  private camZ = 0;
  private zoom = 1.6;
  private mapW = 800;
  private mapH = 600;
  private overlayId = 'none';
  private overlayOpacity = 1;
  private outlineOnly = false;
  private readonly overlayImages = new Map<string, HTMLImageElement>();
  private layers: EditorLayerFlags = loadSavedLayers();
  private previewSize: PreviewSizeMode = 'compact';
  private previewMode: 'editor' | 'tv' = 'editor';

  private draftMode: DraftMode = null;
  private draftPoints?: Vec2[];
  private placeAssetId: string | null = null;
  private hoverInsert: { insertIndex: number; point: Vec2 } | null = null;
  private searchQuery = '';
  private activeCategory: FeatureCategory = 'all';
  private issues: ValidationIssue[] = [];
  private saving = false;
  private mapRaf = 0;

  private readonly history = new EditorHistory();
  private readonly preview: PreviewViewport;

  private readonly mapCanvas = document.querySelector<HTMLCanvasElement>('#map-canvas')!;
  private readonly ctx = this.mapCanvas.getContext('2d')!;
  private readonly courseSelect = document.querySelector<HTMLSelectElement>('#course-select')!;
  private readonly holeSelect = document.querySelector<HTMLSelectElement>('#hole-select')!;
  private readonly themeSelect = document.querySelector<HTMLSelectElement>('#theme-select')!;
  private readonly overlaySelect = document.querySelector<HTMLSelectElement>('#overlay-select')!;
  private readonly inspectorEl = document.querySelector<HTMLDivElement>('#inspector')!;
  private readonly featureListEl = document.querySelector<HTMLDivElement>('#feature-list')!;
  private readonly featureSearchEl = document.querySelector<HTMLInputElement>('#feature-search')!;
  private readonly statusEl = document.querySelector<HTMLSpanElement>('#save-status')!;
  private readonly undoBtn = document.querySelector<HTMLButtonElement>('#btn-undo')!;
  private readonly redoBtn = document.querySelector<HTMLButtonElement>('#btn-redo')!;
  private readonly saveBtn = document.querySelector<HTMLButtonElement>('#btn-save')!;
  private readonly validationBtn = document.querySelector<HTMLButtonElement>('#btn-validation')!;
  private readonly validationDrawer = document.querySelector<HTMLDivElement>('#validation-drawer')!;
  private readonly validationListEl = document.querySelector<HTMLDivElement>('#validation-list')!;
  private readonly playHoleLink = document.querySelector<HTMLAnchorElement>('#btn-play-hole')!;
  private readonly createAreaSel = document.querySelector<HTMLSelectElement>('#create-area-asset')!;
  private readonly createPointSel = document.querySelector<HTMLSelectElement>('#create-point-asset')!;
  private readonly createLinearSel = document.querySelector<HTMLSelectElement>('#create-linear-asset')!;

  private get hole(): HoleDefinition {
    return this.course.holes[this.holeIdx];
  }

  constructor() {
    const params = new URLSearchParams(window.location.search);
    const reqCourse = params.get('course') ?? 'dortmund';
    this.preview = new PreviewViewport(
      document.querySelector<HTMLCanvasElement>('#preview-canvas')!,
      'golden-hour'
    );

    this.populateCourseSelector();
    this.populateAssetCreateSelectors();
    this.renderLayerToggles();
    this.bindUI();
    this.bindMapInteractions();
    this.loadCourse(reqCourse);

    window.addEventListener('resize', () => this.handleResize());
    window.addEventListener('beforeunload', (e) => {
      if (this.history.isDirty()) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    this.handleResize();
    requestAnimationFrame(this.loop);
  }

  private populateCourseSelector(): void {
    this.courseSelect.innerHTML = '';
    for (const c of getAvailableCourses()) {
      if (c.holesCount === 0) continue;
      this.courseSelect.add(new Option(`${c.name} (${c.holesCount} L)`, c.id));
    }
  }

  private populateAssetCreateSelectors(): void {
    const fill = (sel: HTMLSelectElement, category: 'area' | 'point' | 'linear', defaultId: string) => {
      sel.innerHTML = '';
      const groups = new Map<string, HTMLOptGroupElement>();
      for (const a of listAssetsByCategory(category)) {
        if (a.id === 'play_surface') continue;
        let g = groups.get(a.groupDe);
        if (!g) {
          g = document.createElement('optgroup');
          g.label = a.groupDe;
          groups.set(a.groupDe, g);
          sel.add(g);
        }
        g.append(new Option(a.labelDe, a.id));
      }
      if ([...sel.options].some((o) => o.value === defaultId)) sel.value = defaultId;
    };
    fill(this.createAreaSel, 'area', 'shrub_hedge_hydrangea');
    fill(this.createPointSel, 'point', 'tree_pine');
    fill(this.createLinearSel, 'linear', 'path_gravel');
  }

  private renderLayerToggles(): void {
    const root = document.querySelector<HTMLDivElement>('#layer-toggles')!;
    root.innerHTML = '';
    for (const [key, label] of LAYER_LABELS) {
      const wrap = document.createElement('label');
      wrap.className = 'dock-check';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = this.layers[key];
      cb.addEventListener('change', () => {
        this.layers[key] = cb.checked;
        try {
          localStorage.setItem(LAYER_STORAGE_KEY, JSON.stringify(this.layers));
        } catch {
          // ignore storage quota errors
        }
        document.getElementById('terrain-hint')!.hidden = !this.layers.contours;
        document.getElementById('btn-toggle-contours')!.classList.toggle('is-active', this.layers.contours);
        document.getElementById('btn-toggle-contours')!.setAttribute('aria-pressed', String(this.layers.contours));
        this.scheduleMapRedraw();
      });
      const span = document.createElement('span');
      span.textContent = label;
      wrap.append(cb, span);
      root.appendChild(wrap);
    }
  }

  private loadCourse(courseId: string): void {
    this.setDraft(null);
    setActiveCourse(courseId);
    const active = getActiveCourse();
    const cached = this.history.getSavedForCourse(courseId);
    this.course = JSON.parse(cached ?? JSON.stringify({ ...active, heightmap: undefined }));
    this.course.heightmap = active.heightmap;
    setActiveCourseData(this.course);
    this.history.initCourse(this.course);
    this.courseSelect.value = this.course.id;

    // Populate holes dropdown (German)
    this.holeSelect.innerHTML = '';
    this.course.holes.forEach((h, i) => {
      this.holeSelect.add(new Option(`Loch ${h.number}: ${h.name || 'Ohne Namen'} (Par ${h.par})`, String(i)));
    });

    // Populate overlays
    const overlays = this.course.environment?.referenceOverlays ?? [];
    this.overlayId = overlays.some((o) => o.id === 'satellite') ? 'satellite' : overlays[0]?.id ?? 'none';
    this.outlineOnly = this.overlayId !== 'none';
    document.querySelector<HTMLInputElement>('#outline-only')!.checked = this.outlineOnly;
    this.overlaySelect.replaceChildren(new Option('Aus', 'none'));
    for (const ov of overlays) {
      this.overlaySelect.add(new Option(ov.label, ov.id));
      if (!this.overlayImages.has(ov.src)) {
        const img = new Image();
        img.onload = () => this.scheduleMapRedraw();
        img.onerror = () => this.setStatus(`Overlay fehlt: ${ov.src}`);
        img.src = ov.src;
        this.overlayImages.set(ov.src, img);
      }
    }
    this.overlaySelect.value = this.overlayId;

    document.getElementById('btn-edit-track')!.hidden = !this.course.environment?.raceTrack;
    document.getElementById('btn-edit-outer-track')!.hidden = !this.course.environment?.outerTrack;
    document.getElementById('btn-edit-coast')!.hidden = !this.course.environment?.coastline;

    this.selection = null;
    this.selectHole(0, true);
    this.setStatus(`${this.course.name} geladen`);
  }

  private selectHole(idx: number, rebuildAll = false): void {
    this.holeIdx = Math.max(0, Math.min(this.course.holes.length - 1, idx));
    this.holeSelect.value = String(this.holeIdx);
    this.playHoleLink.href = `./play.html?course=${encodeURIComponent(this.course.id)}&hole=${this.hole.number}`;
    if (rebuildAll) {
      this.preview.rebuildAll(this.hole);
    } else {
      this.preview.rebuildActiveHoleOnly(this.hole);
    }
    this.fitHole();
    this.preview.applyPreset('top', this.hole);
    this.refreshValidation();
    this.refreshFeatureList();
    this.renderInspector();
    this.scheduleMapRedraw();
  }

  private fitHole(): void {
    const pin = getPinPosition(this.hole);
    const minX = Math.min(this.hole.teeMen.x, this.hole.teeWomen.x, pin.x) - 35;
    const maxX = Math.max(this.hole.teeMen.x, this.hole.teeWomen.x, pin.x) + 35;
    const minZ = Math.min(this.hole.teeMen.z, this.hole.teeWomen.z, pin.z) - 35;
    const maxZ = Math.max(this.hole.teeMen.z, this.hole.teeWomen.z, pin.z) + 35;
    this.camX = (minX + maxX) * 0.5;
    this.camZ = (minZ + maxZ) * 0.5;
    this.zoom = Math.max(0.4, Math.min(6, Math.min(this.mapW / Math.max(60, maxX - minX), this.mapH / Math.max(60, maxZ - minZ)) * 0.88));
    this.scheduleMapRedraw();
  }

  private fitCourse(): void {
    const b = this.course.environment?.bounds;
    if (!b) return;
    this.camX = (b.minX + b.maxX) * 0.5;
    this.camZ = (b.minZ + b.maxZ) * 0.5;
    this.zoom = Math.max(0.25, Math.min(4, Math.min(this.mapW / (b.maxX - b.minX + 60), this.mapH / (b.maxZ - b.minZ + 60)) * 0.92));
    this.scheduleMapRedraw();
  }

  private getElevationList(scope: 'course' | 'hole' | 'green'): ElevationNode[] {
    if (scope === 'course') return (this.course.elevationNodes ??= []);
    if (scope === 'hole') return (this.hole.elevationNodes ??= []);
    return (this.hole.green.elevationNodes ??= []);
  }

  private getSelectionCenter(sel: Selection): Vec2 | null {
    if (!sel) return null;
    if (sel.kind === 'teeMen') return this.hole.teeMen;
    if (sel.kind === 'teeWomen') return this.hole.teeWomen;
    if (sel.kind === 'pin') return getPinPosition(this.hole);
    if (sel.kind === 'green') return this.hole.green;
    if (sel.kind === 'fairway') return this.hole.fairwayPath[sel.index] ?? null;
    if (sel.kind === 'fairwayContour') return getPolyCenter(this.hole.fairwayContours?.[sel.polyIndex] ?? []);
    if (sel.kind === 'bunker') return this.hole.bunkers[sel.index] ?? null;
    if (sel.kind === 'water') return this.hole.water[sel.index] ?? null;
    if (sel.kind === 'tree') return this.hole.trees[sel.index] ?? null;
    if (sel.kind === 'courseTree') return this.course.trees?.[sel.index] ?? null;
    if (sel.kind === 'sharedZone') return getPolyCenter(this.course.sharedZones?.[sel.index]?.contour ?? []);
    if (sel.kind === 'path') return getPolyCenter(this.course.environment?.paths?.[sel.index]?.points ?? []);
    if (sel.kind === 'structure') return this.course.structures?.[sel.index] ?? null;
    if (sel.kind === 'elevationNode') return this.getElevationList(sel.scope)[sel.index] ?? null;
    return null;
  }

  private setPlaceAsset(assetId: string | null): void {
    this.placeAssetId = assetId;
    if (assetId) this.setDraft(null);
    const bar = document.getElementById('path-tools')!;
    const createBtn = document.getElementById('btn-create-point')!;
    createBtn.classList.toggle('is-active', Boolean(assetId));
    if (assetId) {
      const def = getAssetDef(assetId);
      bar.hidden = false;
      document.getElementById('path-back')!.hidden = true;
      (document.getElementById('path-finish') as HTMLButtonElement).disabled = false;
      document.getElementById('path-finish')!.textContent = 'Fertig';
      document.getElementById('draft-help')!.textContent =
        `Platzieren: ${def?.labelDe ?? assetId} · Klick auf Karte setzt Objekt (Esc zum Beenden)`;
    } else if (!this.draftMode) {
      bar.hidden = true;
      document.getElementById('path-back')!.hidden = false;
    }
    this.mapCanvas.classList.toggle('is-drafting', Boolean(assetId || this.draftMode));
    this.scheduleMapRedraw();
  }

  private setDraft(mode: DraftMode, points?: Vec2[]): void {
    if (mode && this.placeAssetId) {
      this.placeAssetId = null;
      document.getElementById('btn-create-point')!.classList.remove('is-active');
    }
    this.draftMode = mode;
    this.draftPoints = mode ? points ?? [] : undefined;
    const bar = document.getElementById('path-tools')!;
    document.getElementById('path-back')!.hidden = false;
    bar.hidden = !mode;
    if (mode) {
      const def = getAssetDef(mode.assetId);
      const metrics = formatDraftMetrics(this.draftPoints ?? [], mode.kind === 'area');
      const minPts = mode.kind === 'area' ? 3 : 2;
      document.getElementById('draft-help')!.textContent =
        `${def?.labelDe ?? mode.assetId} · Klick: Punkt setzen (mind. ${minPts})${metrics ? ` · ${metrics}` : ''}`;
      (document.getElementById('path-finish') as HTMLButtonElement).disabled = (this.draftPoints?.length ?? 0) < minPts;
    }
    this.mapCanvas.classList.toggle('is-drafting', Boolean(mode || this.placeAssetId));
    this.scheduleMapRedraw();
  }

  private setStatus(msg: string): void {
    const dirty = this.history.isDirty();
    this.statusEl.textContent = dirty ? `${msg} •` : msg;
    this.undoBtn.disabled = !this.history.canUndo();
    this.redoBtn.disabled = !this.history.canRedo();
    this.saveBtn.textContent = dirty ? 'Speichern •' : 'Speichern';
    this.saveBtn.disabled = !dirty || this.saving;
  }

  private commitChange(msg: string, scope: 'hole' | 'course'): void {
    this.history.commit(this.course);
    setActiveCourseData(this.course);
    if (scope === 'course') {
      this.preview.rebuildAll(this.hole);
    } else {
      this.preview.rebuildActiveHoleOnly(this.hole);
    }
    this.refreshValidation();
    this.refreshFeatureList();
    this.renderInspector();
    this.setStatus(msg);
    this.scheduleMapRedraw();
  }

  private restoreHistory(dir: 'undo' | 'redo'): void {
    const snap = dir === 'undo' ? this.history.undo() : this.history.redo();
    if (!snap) return;
    const hm = this.course.heightmap;
    this.course = JSON.parse(snap);
    this.course.heightmap = hm;
    this.holeIdx = Math.min(this.holeIdx, this.course.holes.length - 1);
    setActiveCourseData(this.course);
    this.preview.rebuildAll(this.hole);
    this.selection = null;
    this.refreshValidation();
    this.refreshFeatureList();
    this.renderInspector();
    this.setStatus(dir === 'undo' ? 'Rückgängig' : 'Wiederholt');
    this.scheduleMapRedraw();
  }

  private refreshValidation(): void {
    this.issues = validateCourseForEditor(
      this.course,
      this.hole,
      this.preview.getQuality(),
      this.preview.getCullMode()
    );
    const errors = this.issues.filter((i) => i.severity === 'error').length;
    const warnings = this.issues.filter((i) => i.severity === 'warning').length;
    const visibleCount = errors + warnings;
    this.validationBtn.textContent = `Prüfung (${visibleCount})`;
    this.validationBtn.classList.toggle('error-badge', errors > 0);
    this.validationBtn.classList.toggle('warn-badge', errors === 0 && warnings > 0);

    this.validationListEl.innerHTML = '';
    if (this.issues.length === 0) {
      this.validationListEl.innerHTML = '<div class="inspector-badge tone-ok">Keine Probleme gefunden.</div>';
      return;
    }
    for (const issue of this.issues) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `issue-row sev-${issue.severity}`;
      btn.textContent = issue.message;
      btn.addEventListener('click', () => {
        if (issue.selection) this.selection = issue.selection;
        if (issue.at) {
          this.camX = issue.at.x;
          this.camZ = issue.at.z;
          this.preview.setFocus(issue.at);
        }
        this.validationDrawer.hidden = true;
        this.refreshFeatureList();
        this.renderInspector();
        this.scheduleMapRedraw();
      });
      this.validationListEl.appendChild(btn);
    }
  }

  private refreshFeatureList(): void {
    const h = this.hole;
    const entries: FeatureEntry[] = [
      { label: 'Abschlag Herren', subtitle: 'Gelb', category: 'hole', selection: { kind: 'teeMen' }, center: h.teeMen },
      { label: 'Abschlag Damen', subtitle: 'Rot', category: 'hole', selection: { kind: 'teeWomen' }, center: h.teeWomen },
      { label: 'Grün', subtitle: `Loch ${h.number}`, category: 'hole', selection: { kind: 'green' }, center: h.green },
      { label: 'Fahne', subtitle: `Loch ${h.number}`, category: 'hole', selection: { kind: 'pin' }, center: getPinPosition(h) }
    ];
    h.fairwayContours?.forEach((p, i) => entries.push({ label: `Fairway-Fläche ${i + 1}`, category: 'hole', selection: { kind: 'fairwayContour', polyIndex: i }, center: getPolyCenter(p) }));
    h.bunkers.forEach((b, i) => entries.push({ label: `Bunker ${i + 1}`, category: 'hole', selection: { kind: 'bunker', index: i }, center: b }));
    h.water.forEach((w, i) => entries.push({ label: `Wasser ${i + 1}`, category: 'hole', selection: { kind: 'water', index: i }, center: w }));
    h.trees.forEach((t, i) => entries.push({ label: `${t.kind === 'bush' ? 'Busch' : 'Baum'} ${i + 1}`, subtitle: `Loch ${h.number}`, category: 'trees', selection: { kind: 'tree', index: i }, center: t }));
    (this.course.trees ?? []).forEach((t, i) => entries.push({ label: `${t.kind === 'bush' ? 'Busch' : 'Baum'} ${i + 1}`, subtitle: 'Platz', category: 'trees', selection: { kind: 'courseTree', index: i }, center: t }));
    (this.course.sharedZones ?? []).forEach((z, i) => {
      const a = getAssetDef(resolveZoneAssetId(z, this.course));
      entries.push({ label: z.id, subtitle: a?.labelDe ?? z.surface, category: 'zones', selection: { kind: 'sharedZone', index: i }, center: getPolyCenter(z.contour) });
    });
    (this.course.environment?.paths ?? []).forEach((p, i) => {
      entries.push({ label: `Weg ${i + 1}`, subtitle: p.width >= 6 ? 'Asphalt' : 'Kies', category: 'paths', selection: { kind: 'path', index: i }, center: getPolyCenter(p.points) });
    });
    (this.course.structures ?? []).forEach((s, i) => {
      const a = getAssetDef(s.kind);
      entries.push({ label: s.id ?? a?.labelDe ?? s.kind, subtitle: a?.labelDe, category: 'structures', selection: { kind: 'structure', index: i }, center: s });
    });
    for (const [scope, label] of [['course', 'Platz'], ['hole', `Loch ${h.number}`], ['green', 'Grün']] as const) {
      this.getElevationList(scope).forEach((n, i) => entries.push({ label: `Höhenpunkt ${i + 1}`, subtitle: label, category: 'elevation', selection: { kind: 'elevationNode', scope, index: i }, center: n }));
    }

    const q = this.searchQuery.trim().toLowerCase();
    const filtered = entries.filter((e) => {
      if (this.activeCategory !== 'all' && e.category !== this.activeCategory) return false;
      if (!q) return true;
      return e.label.toLowerCase().includes(q) || (e.subtitle?.toLowerCase().includes(q) ?? false);
    });
    const activeKey = featureKey(this.selection);
    this.featureListEl.innerHTML = '';
    for (const entry of filtered.slice(0, 120)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'feature-item';
      if (featureKey(entry.selection) === activeKey) btn.classList.add('is-selected');
      const name = document.createElement('span');
      name.textContent = entry.label;
      btn.appendChild(name);
      if (entry.subtitle) {
        const sub = document.createElement('span');
        sub.className = 'sub';
        sub.textContent = entry.subtitle;
        btn.appendChild(sub);
      }
      btn.addEventListener('click', () => {
        this.selection = entry.selection;
        this.camX = entry.center.x;
        this.camZ = entry.center.z;
        this.preview.setFocus(entry.center);
        this.refreshFeatureList();
        this.renderInspector();
        this.scheduleMapRedraw();
      });
      this.featureListEl.appendChild(btn);
    }
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted-note';
      empty.style.padding = '6px';
      empty.textContent = 'Keine Treffer.';
      this.featureListEl.appendChild(empty);
    }
  }

  private renderInspector(): void {
    renderEditorInspector(this.inspectorEl, {
      course: this.course,
      hole: this.hole,
      selection: this.selection,
      overlayId: this.overlayId,
      quality: this.preview.getQuality(),
      cullMode: this.preview.getCullMode(),
      onMutate: (msg, scope) => this.commitChange(msg, scope),
      onSelect: (sel) => {
        this.selection = sel;
        this.refreshFeatureList();
        this.renderInspector();
        this.scheduleMapRedraw();
      },
      onDuplicate: () => this.duplicateSelection(),
      onDelete: () => this.deleteSelection(),
      onFocusPoint: (pt) => {
        this.camX = pt.x;
        this.camZ = pt.z;
        this.preview.setFocus(pt);
        this.scheduleMapRedraw();
      },
      onToggleRawGreenPreview: () => {
        setRawGreenTerrainPreview(!getRawGreenTerrainPreview());
        this.preview.rebuildActiveHoleOnly(this.hole);
        this.renderInspector();
        this.scheduleMapRedraw();
      },
      getElevationList: (s) => this.getElevationList(s)
    });
  }

  private duplicateSelection(): void {
    const sel = this.selection;
    if (!sel) return;
    const off = 8;
    if (sel.kind === 'sharedZone' && this.course.sharedZones?.[sel.index]) {
      const src = this.course.sharedZones[sel.index];
      const copy = JSON.parse(JSON.stringify(src));
      copy.id = `${src.id}-kopie`;
      copy.contour = copy.contour.map((p: Vec2) => roundPt(p.x + off, p.z + off));
      this.course.sharedZones.push(copy);
      this.selection = { kind: 'sharedZone', index: this.course.sharedZones.length - 1 };
      this.commitChange('Fläche dupliziert', 'course');
    } else if (sel.kind === 'structure' && this.course.structures?.[sel.index]) {
      const copy: StructureEntity = JSON.parse(JSON.stringify(this.course.structures[sel.index]));
      copy.x = Number((copy.x + off).toFixed(1));
      copy.z = Number((copy.z + off).toFixed(1));
      if (copy.id) copy.id = `${copy.id}-kopie`;
      if (copy.points) copy.points = copy.points.map((p) => roundPt(p.x + off, p.z + off));
      this.course.structures.push(copy);
      this.selection = { kind: 'structure', index: this.course.structures.length - 1 };
      this.commitChange('Objekt dupliziert', 'course');
    } else if (sel.kind === 'path' && this.course.environment?.paths?.[sel.index]) {
      const copy = JSON.parse(JSON.stringify(this.course.environment.paths[sel.index]));
      copy.points = copy.points.map((p: Vec2) => roundPt(p.x + off, p.z + off));
      this.course.environment.paths.push(copy);
      this.selection = { kind: 'path', index: this.course.environment.paths.length - 1 };
      this.commitChange('Weg dupliziert', 'course');
    } else if (sel.kind === 'tree' && this.hole.trees[sel.index]) {
      const src = this.hole.trees[sel.index];
      this.hole.trees.push({ ...src, x: Number((src.x + 5).toFixed(1)), z: Number((src.z + 5).toFixed(1)) });
      this.selection = { kind: 'tree', index: this.hole.trees.length - 1 };
      this.commitChange('Baum/Busch dupliziert', 'hole');
    } else if (sel.kind === 'courseTree' && this.course.trees?.[sel.index]) {
      const src = this.course.trees[sel.index];
      this.course.trees.push({ ...src, x: Number((src.x + 5).toFixed(1)), z: Number((src.z + 5).toFixed(1)) });
      this.selection = { kind: 'courseTree', index: this.course.trees.length - 1 };
      this.commitChange('Baum/Busch dupliziert', 'course');
    } else if (sel.kind === 'bunker' && this.hole.bunkers[sel.index]) {
      const copy = JSON.parse(JSON.stringify(this.hole.bunkers[sel.index]));
      copy.x += off;
      copy.z += off;
      if (copy.contour) copy.contour = copy.contour.map((p: Vec2) => roundPt(p.x + off, p.z + off));
      this.hole.bunkers.push(copy);
      this.selection = { kind: 'bunker', index: this.hole.bunkers.length - 1 };
      this.commitChange('Bunker dupliziert', 'hole');
    } else if (sel.kind === 'water' && this.hole.water[sel.index]) {
      const copy = JSON.parse(JSON.stringify(this.hole.water[sel.index]));
      copy.x += off;
      copy.z += off;
      if (copy.contour) copy.contour = copy.contour.map((p: Vec2) => roundPt(p.x + off, p.z + off));
      this.hole.water.push(copy);
      this.selection = { kind: 'water', index: this.hole.water.length - 1 };
      this.commitChange('Wasser dupliziert', 'hole');
    }
  }

  private deleteSelection(): void {
    const sel = this.selection;
    if (!sel) return;
    if (sel.kind === 'sharedZone' && this.course.sharedZones?.[sel.index]) {
      this.course.sharedZones.splice(sel.index, 1);
      this.selection = null;
      this.commitChange('Fläche gelöscht', 'course');
    } else if (sel.kind === 'structure' && this.course.structures?.[sel.index]) {
      this.course.structures.splice(sel.index, 1);
      this.selection = null;
      this.commitChange('Objekt gelöscht', 'course');
    } else if (sel.kind === 'path' && this.course.environment?.paths?.[sel.index]) {
      this.course.environment.paths.splice(sel.index, 1);
      this.selection = null;
      this.commitChange('Weg gelöscht', 'course');
    } else if (sel.kind === 'tree' && this.hole.trees[sel.index]) {
      this.hole.trees.splice(sel.index, 1);
      this.selection = null;
      this.commitChange('Baum/Busch gelöscht', 'hole');
    } else if (sel.kind === 'courseTree' && this.course.trees?.[sel.index]) {
      this.course.trees.splice(sel.index, 1);
      this.selection = null;
      this.commitChange('Baum/Busch gelöscht', 'course');
    } else if (sel.kind === 'bunker' && this.hole.bunkers[sel.index]) {
      this.hole.bunkers.splice(sel.index, 1);
      this.selection = null;
      this.commitChange('Bunker gelöscht', 'hole');
    } else if (sel.kind === 'water' && this.hole.water[sel.index]) {
      this.hole.water.splice(sel.index, 1);
      this.selection = null;
      this.commitChange('Wasser gelöscht', 'hole');
    } else if (sel.kind === 'elevationNode') {
      this.getElevationList(sel.scope).splice(sel.index, 1);
      this.selection = null;
      this.commitChange('Höhenpunkt gelöscht', sel.scope === 'course' ? 'course' : 'hole');
    } else if (sel.kind === 'fairwayContour' && (this.hole.fairwayContours?.length ?? 0) > 1) {
      this.hole.fairwayContours!.splice(sel.polyIndex, 1);
      this.selection = null;
      this.commitChange('Fairway-Fläche gelöscht', 'hole');
    } else if (sel.kind === 'fairway' && this.hole.fairwayPath.length > 2) {
      this.hole.fairwayPath.splice(sel.index, 1);
      this.selection = null;
      this.commitChange('Fairway-Punkt gelöscht', 'hole');
    }
  }

  private bindUI(): void {
    this.courseSelect.addEventListener('change', () => {
      if (this.history.isDirty() && !window.confirm('Ungespeicherte Änderungen verwerfen?')) {
        this.courseSelect.value = this.course.id;
        return;
      }
      this.loadCourse(this.courseSelect.value);
    });
    this.holeSelect.addEventListener('change', () => this.selectHole(Number(this.holeSelect.value)));
    this.themeSelect.addEventListener('change', () => this.preview.applyTheme(this.themeSelect.value as CourseThemeId));
    this.overlaySelect.addEventListener('change', () => {
      this.overlayId = this.overlaySelect.value;
      if (this.overlayId !== 'none') {
        this.outlineOnly = true;
        document.querySelector<HTMLInputElement>('#outline-only')!.checked = true;
      }
      this.scheduleMapRedraw();
      if (this.selection?.kind === 'reference') this.renderInspector();
    });
    document.querySelector<HTMLInputElement>('#overlay-opacity')!.addEventListener('input', (e) => {
      this.overlayOpacity = Number((e.target as HTMLInputElement).value);
      this.scheduleMapRedraw();
    });
    document.querySelector<HTMLInputElement>('#outline-only')!.addEventListener('change', (e) => {
      this.outlineOnly = (e.target as HTMLInputElement).checked;
      this.scheduleMapRedraw();
    });

    document.getElementById('btn-fit-hole')!.onclick = () => this.fitHole();
    document.getElementById('btn-fit-course')!.onclick = () => this.fitCourse();
    document.getElementById('btn-toggle-contours')!.onclick = () => {
      this.layers.contours = !this.layers.contours;
      document.getElementById('terrain-hint')!.hidden = !this.layers.contours;
      document.getElementById('btn-toggle-contours')!.classList.toggle('is-active', this.layers.contours);
      this.renderLayerToggles();
      this.scheduleMapRedraw();
    };
    document.getElementById('btn-green-heights')!.onclick = () => {
      this.layers.contours = true;
      this.camX = this.hole.green.x;
      this.camZ = this.hole.green.z;
      this.zoom = 10;
      document.getElementById('terrain-hint')!.hidden = false;
      this.renderLayerToggles();
      this.scheduleMapRedraw();
    };

    // Unified 3 creation tools powered by ASSET_REGISTRY
    document.getElementById('btn-create-area')!.onclick = () => {
      this.setDraft({ kind: 'area', assetId: this.createAreaSel.value }, []);
    };
    document.getElementById('btn-create-linear')!.onclick = () => {
      this.setDraft({ kind: 'linear', assetId: this.createLinearSel.value }, []);
    };
    document.getElementById('btn-create-point')!.onclick = () => {
      const id = this.createPointSel.value;
      this.setPlaceAsset(this.placeAssetId === id ? null : id);
    };
    this.createPointSel.addEventListener('change', () => {
      if (this.placeAssetId) this.setPlaceAsset(this.createPointSel.value);
    });

    document.getElementById('path-cancel')!.onclick = () => {
      this.setPlaceAsset(null);
      this.setDraft(null);
    };
    document.getElementById('path-back')!.onclick = () => {
      if (this.draftMode) this.setDraft(this.draftMode, this.draftPoints?.slice(0, -1));
    };
    document.getElementById('path-finish')!.onclick = () => {
      if (this.placeAssetId) {
        this.setPlaceAsset(null);
        return;
      }
      const mode = this.draftMode;
      const pts = this.draftPoints;
      if (!mode || !pts) return;
      const asset = getAssetDef(mode.assetId);
      if (mode.kind === 'area' && pts.length >= 3) {
        const zones = (this.course.sharedZones ??= []);
        let n = zones.length + 1;
        const prefix = mode.assetId.replace(/_/g, '-');
        while (zones.some((z) => z.id === `${prefix}-${n}`)) n++;
        const surface: SharedZoneSurface = asset?.defaultSurface ?? 'kulisse';
        zones.push({
          id: `${prefix}-${n}`,
          surface,
          asset: mode.assetId,
          contour: pts
        });
        this.selection = { kind: 'sharedZone', index: zones.length - 1 };
        this.setDraft(null);
        this.commitChange(`${asset?.labelDe ?? 'Fläche'} angelegt`, 'course');
      } else if (mode.kind === 'linear' && pts.length >= 2) {
        if (asset?.structureKind === 'seawall' || asset?.structureKind === 'pier') {
          const list = (this.course.structures ??= []);
          const c = getPolyCenter(pts);
          list.push({ id: `${asset.structureKind}-${Date.now().toString(36)}`, kind: asset.structureKind, x: c.x, z: c.z, points: pts });
          this.selection = { kind: 'structure', index: list.length - 1 };
        } else {
          const paths = (this.course.environment!.paths ??= []);
          const surface =
            mode.assetId === 'path_asphalt'
              ? 'asphalt'
              : mode.assetId === 'path_sand'
                ? 'sand'
                : mode.assetId === 'path_dark_gravel'
                  ? 'dark_gravel'
                  : 'gravel';
          const width =
            surface === 'asphalt' ? 6.5 : surface === 'dark_gravel' ? 4.5 : surface === 'sand' ? 2.6 : 3.0;
          paths.push({ width, surface, points: pts });
          this.selection = { kind: 'path', index: paths.length - 1 };
        }
        this.setDraft(null);
        this.commitChange(`${asset?.labelDe ?? 'Linie'} angelegt`, 'course');
      }
    };

    // Hole quick actions
    document.getElementById('btn-add-bunker')!.onclick = () => {
      const c = roundPt(this.camX, this.camZ);
      this.hole.bunkers.push({ x: c.x, z: c.z, rx: 9, rz: 6, depth: 0.72 });
      ensureZoneContour(this.hole.bunkers[this.hole.bunkers.length - 1]);
      this.selection = { kind: 'bunker', index: this.hole.bunkers.length - 1 };
      this.commitChange('Bunker angelegt', 'hole');
    };
    document.getElementById('btn-add-water')!.onclick = () => {
      const c = roundPt(this.camX, this.camZ);
      this.hole.water.push({ x: c.x, z: c.z, rx: 14, rz: 10, depth: 0.35 });
      ensureZoneContour(this.hole.water[this.hole.water.length - 1]);
      this.selection = { kind: 'water', index: this.hole.water.length - 1 };
      this.commitChange('Wasserhindernis angelegt', 'hole');
    };
    document.getElementById('btn-add-fairway')!.onclick = () => {
      const c = roundPt(this.camX, this.camZ);
      this.hole.fairwayPath.push({ x: c.x, z: c.z, halfWidth: 15 });
      this.selection = { kind: 'fairway', index: this.hole.fairwayPath.length - 1 };
      this.commitChange('Fairway-Punkt angelegt', 'hole');
    };
    document.getElementById('btn-add-fairway-contour')!.onclick = () => {
      const list = (this.hole.fairwayContours ??= []);
      const c = roundPt(this.camX, this.camZ);
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2;
        return roundPt(c.x + Math.cos(a) * 18, c.z + Math.sin(a) * 12);
      });
      list.push(pts);
      this.selection = { kind: 'fairwayContour', polyIndex: list.length - 1 };
      this.commitChange('Fairway-Fläche angelegt', 'hole');
    };
    document.getElementById('btn-reshape-fairway')!.onclick = () => {
      ensureFairwayContours(this.hole);
      this.selection = { kind: 'fairwayContour', polyIndex: 0 };
      this.refreshFeatureList();
      this.renderInspector();
      this.scheduleMapRedraw();
    };
    document.getElementById('btn-reshape-green')!.onclick = () => {
      ensureZoneContour(this.hole.green);
      this.selection = { kind: 'green' };
      this.refreshFeatureList();
      this.renderInspector();
      this.scheduleMapRedraw();
    };
    document.getElementById('btn-add-height')!.onclick = () => {
      const list = this.getElevationList('hole');
      const c = roundPt(this.camX, this.camZ);
      list.push({ x: c.x, z: c.z, deltaY: 0.6, radius: 18, shape: 'smooth' });
      this.selection = { kind: 'elevationNode', scope: 'hole', index: list.length - 1 };
      this.commitChange('Höhenpunkt angelegt', 'hole');
    };
    document.getElementById('btn-edit-track')!.onclick = () => {
      this.selection = { kind: 'raceTrack' };
      this.renderInspector();
      this.scheduleMapRedraw();
    };
    document.getElementById('btn-edit-outer-track')!.onclick = () => {
      this.selection = { kind: 'outerTrack' };
      this.renderInspector();
      this.scheduleMapRedraw();
    };
    document.getElementById('btn-edit-coast')!.onclick = () => {
      this.selection = { kind: 'coastline', polyIndex: 0 };
      this.renderInspector();
      this.scheduleMapRedraw();
    };

    // Undo/Redo/Save/Export
    this.undoBtn.onclick = () => this.restoreHistory('undo');
    this.redoBtn.onclick = () => this.restoreHistory('redo');
    this.saveBtn.onclick = async () => {
      if (this.saving || !this.history.isDirty()) return;
      this.saving = true;
      const snapshot = this.history.getCurrentSnapshot();
      const cid = this.course.id;
      this.setStatus('Speichere…');
      try {
        const res = await fetch('/__dev/save-course', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ courseId: cid, data: JSON.parse(snapshot) })
        });
        if (res.status === 400) {
          this.setStatus(`Nicht erlaubt (ALLOWED_COURSES: ${cid})`);
        } else if (!res.ok) {
          throw new Error('Save failed');
        } else {
          this.history.markSaved(cid, snapshot);
          this.setStatus(`${cid}.course.json gespeichert`);
        }
      } catch {
        this.setStatus('Speichern fehlgeschlagen · JSON nutzen');
      } finally {
        this.saving = false;
        this.setStatus(this.statusEl.textContent ?? 'Bereit');
      }
    };
    document.getElementById('btn-export')!.onclick = () => {
      const blob = new Blob([JSON.stringify({ ...this.course, heightmap: undefined }, null, 2) + '\n'], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${this.course.id}.course.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      this.setStatus(`${this.course.id}.course.json exportiert`);
    };

    // Search & category chips
    this.featureSearchEl.addEventListener('input', () => {
      this.searchQuery = this.featureSearchEl.value;
      this.refreshFeatureList();
    });
    document.getElementById('feature-chips')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-cat]');
      if (!btn) return;
      this.activeCategory = btn.dataset.cat as FeatureCategory;
      document.querySelectorAll('#feature-chips button').forEach((b) => b.classList.toggle('is-active', b === btn));
      this.refreshFeatureList();
    });

    // Validation drawer
    this.validationBtn.onclick = () => {
      this.validationDrawer.hidden = !this.validationDrawer.hidden;
    };
    document.getElementById('btn-close-validation')!.onclick = () => {
      this.validationDrawer.hidden = true;
    };

    // Preview toolbar: Editor vs TV, size toggle, camera presets
    const modeEditorBtn = document.getElementById('btn-mode-editor')!;
    const modeTvBtn = document.getElementById('btn-mode-tv')!;
    const pill = document.getElementById('preview-status-pill')!;
    const setPreviewMode = (mode: 'editor' | 'tv') => {
      this.previewMode = mode;
      modeEditorBtn.classList.toggle('is-active', mode === 'editor');
      modeTvBtn.classList.toggle('is-active', mode === 'tv');
      pill.textContent = mode === 'editor' ? '3D · Editor (komplett)' : '3D · TV (Culling aktiv)';
      this.preview.setMode(mode, this.hole);
      this.refreshValidation();
      this.renderInspector();
      this.scheduleMapRedraw();
    };
    modeEditorBtn.onclick = () => setPreviewMode('editor');
    modeTvBtn.onclick = () => setPreviewMode('tv');

    document.getElementById('btn-preview-size')!.onclick = () => {
      this.previewSize = this.previewSize === 'compact' ? 'large' : this.previewSize === 'large' ? 'full' : 'compact';
      document.body.classList.toggle('preview-large', this.previewSize === 'large');
      document.body.classList.toggle('preview-full', this.previewSize === 'full');
      this.handleResize();
    };
    document.querySelectorAll<HTMLButtonElement>('.preview-toolbar-bottom button[data-cam]').forEach((btn) => {
      btn.onclick = () => {
        const preset = btn.dataset.cam as 'top' | 'tee' | 'green' | 'focus';
        this.preview.applyPreset(preset, this.hole, this.getSelectionCenter(this.selection));
      };
    });

    // Responsive mobile tabs
    document.querySelectorAll<HTMLButtonElement>('.mobile-tabs button[data-pane]').forEach((btn) => {
      btn.onclick = () => {
        document.body.dataset.mobilePane = btn.dataset.pane;
        document.querySelectorAll('.mobile-tabs button').forEach((b) => b.classList.toggle('is-active', b === btn));
        this.handleResize();
      };
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA');
      if (e.key === 'Escape' && (this.draftMode || this.placeAssetId)) {
        this.setPlaceAsset(null);
        this.setDraft(null);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.saveBtn.click();
        return;
      }
      if (inInput) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        this.restoreHistory(e.shiftKey ? 'redo' : 'undo');
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.restoreHistory('redo');
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        this.duplicateSelection();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.selection) {
          e.preventDefault();
          this.deleteSelection();
        }
      } else if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        this.fitHole();
      }
    });
  }

  private getActiveContourPts(): { pts: Vec2[]; closed: boolean; scope: 'hole' | 'course'; onChange: () => void } | null {
    const sel = this.selection;
    if (!sel) return null;
    if (sel.kind === 'sharedZone' && this.course.sharedZones?.[sel.index]) {
      const sz = this.course.sharedZones[sel.index];
      return { pts: sz.contour, closed: true, scope: 'course', onChange: () => invalidateContourCache(sz.contour) };
    }
    if (sel.kind === 'path' && this.course.environment?.paths?.[sel.index]) {
      return { pts: this.course.environment.paths[sel.index].points, closed: false, scope: 'course', onChange: () => {} };
    }
    if (sel.kind === 'structure' && this.course.structures?.[sel.index]?.points) {
      return { pts: this.course.structures[sel.index].points!, closed: false, scope: 'course', onChange: () => {} };
    }
    if (sel.kind === 'fairwayContour' && this.hole.fairwayContours?.[sel.polyIndex]) {
      const fc = this.hole.fairwayContours[sel.polyIndex];
      return { pts: fc, closed: true, scope: 'hole', onChange: () => invalidateContourCache(fc) };
    }
    if (sel.kind === 'green' && this.hole.green.contour) {
      return { pts: this.hole.green.contour, closed: true, scope: 'hole', onChange: () => invalidateContourCache(this.hole.green.contour!) };
    }
    if (sel.kind === 'bunker' && this.hole.bunkers[sel.index]?.contour) {
      const b = this.hole.bunkers[sel.index];
      return { pts: b.contour!, closed: true, scope: 'hole', onChange: () => invalidateContourCache(b.contour!) };
    }
    if (sel.kind === 'water' && this.hole.water[sel.index]?.contour) {
      const w = this.hole.water[sel.index];
      return { pts: w.contour!, closed: true, scope: 'hole', onChange: () => invalidateContourCache(w.contour!) };
    }
    if (sel.kind === 'coastline' && this.course.environment?.coastline) {
      const coast = this.course.environment.coastline;
      const poly = (sel.beach ? coast.beachContours : coast.landPolygons)?.[sel.polyIndex];
      if (poly) return { pts: poly, closed: true, scope: 'course', onChange: () => { invalidateContourCache(poly); invalidateCoastlineCache(coast); } };
    }
    return null;
  }

  private hitTest(sx: number, sy: number): Selection {
    const w2s = (x: number, z: number) => worldToScreen(x, z, this.camX, this.camZ, this.zoom, this.mapW, this.mapH);
    const near = (x: number, z: number, r = 11) => {
      const s = w2s(x, z);
      return Math.hypot(s.sx - sx, s.sy - sy) <= r;
    };

    // 1. Active contour vertex handles first
    const active = this.getActiveContourPts();
    if (active && this.selection) {
      for (let i = 0; i < active.pts.length; i++) {
        if (near(active.pts[i].x, active.pts[i].z, 10)) {
          return { ...this.selection, pointIndex: i } as Selection;
        }
      }
    }

    const h = this.hole;
    if (near(getPinPosition(h).x, getPinPosition(h).z, 12)) return { kind: 'pin' };
    if (near(h.teeMen.x, h.teeMen.z, 12)) return { kind: 'teeMen' };
    if (near(h.teeWomen.x, h.teeWomen.z, 12)) return { kind: 'teeWomen' };
    for (let i = h.fairwayPath.length - 1; i >= 0; i--) {
      if (near(h.fairwayPath[i].x, h.fairwayPath[i].z, 10)) return { kind: 'fairway', index: i };
    }
    if (this.layers.elevationNodes) {
      for (const scope of ['green', 'hole', 'course'] as const) {
        const list = this.getElevationList(scope);
        for (let i = list.length - 1; i >= 0; i--) {
          if (near(list[i].x, list[i].z, 10)) return { kind: 'elevationNode', scope, index: i };
        }
      }
    }
    if (this.layers.structures) {
      const list = this.course.structures ?? [];
      for (let i = list.length - 1; i >= 0; i--) {
        if (near(list[i].x, list[i].z, 11)) return { kind: 'structure', index: i };
      }
    }
    if (this.layers.trees) {
      for (let i = h.trees.length - 1; i >= 0; i--) {
        if (near(h.trees[i].x, h.trees[i].z, 10)) return { kind: 'tree', index: i };
      }
      const ct = this.course.trees ?? [];
      for (let i = ct.length - 1; i >= 0; i--) {
        if (near(ct[i].x, ct[i].z, 10)) return { kind: 'courseTree', index: i };
      }
    }

    // 2. Polygon / point-in-world hit tests
    const wp = screenToWorld(sx, sy, this.camX, this.camZ, this.zoom, this.mapW, this.mapH);
    if (this.layers.playSurfaces) {
      if (near(h.green.x, h.green.z, Math.max(12, Math.max(h.green.rx, h.green.rz) * this.zoom))) return { kind: 'green' };
      for (let i = h.bunkers.length - 1; i >= 0; i--) {
        if (near(h.bunkers[i].x, h.bunkers[i].z, Math.max(11, Math.max(h.bunkers[i].rx, h.bunkers[i].rz) * this.zoom))) return { kind: 'bunker', index: i };
      }
      for (let i = h.water.length - 1; i >= 0; i--) {
        if (near(h.water[i].x, h.water[i].z, Math.max(11, Math.max(h.water[i].rx, h.water[i].rz) * this.zoom))) return { kind: 'water', index: i };
      }
    }
    if (this.layers.paths) {
      const paths = this.course.environment?.paths ?? [];
      for (let i = paths.length - 1; i >= 0; i--) {
        const hit = findClosestSegmentInsertIndex(paths[i].points, wp.x, wp.z, false, Math.max(paths[i].width * 0.6, 8 / this.zoom));
        if (hit) return { kind: 'path', index: i };
      }
    }
    if (this.layers.zones) {
      const zones = this.course.sharedZones ?? [];
      for (let i = zones.length - 1; i >= 0; i--) {
        const z = zones[i];
        let inside = false;
        const pts = z.contour;
        for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
          if ((pts[a].z > wp.z) !== (pts[b].z > wp.z) && wp.x < ((pts[b].x - pts[a].x) * (wp.z - pts[a].z)) / (pts[b].z - pts[a].z || 1e-9) + pts[a].x) {
            inside = !inside;
          }
        }
        if (inside) return { kind: 'sharedZone', index: i };
      }
    }
    const rt = this.course.environment?.raceTrack;
    if (rt && Math.abs(ovalNormalizedRadius(wp.x, wp.z, rt.centerX, rt.straightHalfLen, rt.radius, rt.centerZ) - 1) < 0.06) return { kind: 'raceTrack' };
    const ot = this.course.environment?.outerTrack;
    if (ot && Math.abs(ovalNormalizedRadius(wp.x, wp.z, ot.centerX, ot.straightHalfLen, ot.radius, ot.centerZ, ot.eastCurveScale ?? 1) - 1) < 0.06) return { kind: 'outerTrack' };
    if (rt) {
      const p0 = getOvalPoint(0, rt.centerX, rt.straightHalfLen, rt.radius, rt.centerZ);
      if (near(p0.x, p0.z, 10)) return { kind: 'raceTrack' };
    }
    return null;
  }

  private bindMapInteractions(): void {
    let dragging = false;
    let moved = false;
    let panning = false;
    let clearSelectionOnClick = false;
    let lastSx = 0;
    let lastSy = 0;
    let dragScope: 'hole' | 'course' = 'hole';
    const setPanCursor = (active: boolean) => this.mapCanvas.classList.toggle('is-panning', active);

    this.mapCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.mapCanvas.addEventListener('dblclick', (e) => {
      if (this.draftMode) return;
      const active = this.getActiveContourPts();
      if (!active) return;
      const rect = this.mapCanvas.getBoundingClientRect();
      const wp = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, this.camX, this.camZ, this.zoom, this.mapW, this.mapH);
      const hit = findClosestSegmentInsertIndex(active.pts, wp.x, wp.z, active.closed, 18 / this.zoom);
      if (!hit) return;
      active.pts.splice(hit.insertIndex, 0, hit.point);
      active.onChange();
      this.selection = { ...this.selection!, pointIndex: hit.insertIndex } as Selection;
      this.commitChange('Punkt auf Kante eingefügt', active.scope);
    });

    this.mapCanvas.addEventListener('pointerdown', (e) => {
      const rect = this.mapCanvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      lastSx = sx;
      lastSy = sy;
      moved = false;
      clearSelectionOnClick = false;

      if (e.button === 1 || e.button === 2 || e.altKey) {
        panning = true;
        setPanCursor(true);
        return;
      }
      if (this.placeAssetId) {
        const asset = getAssetDef(this.placeAssetId);
        const pt = roundPt(
          screenToWorld(sx, sy, this.camX, this.camZ, this.zoom, this.mapW, this.mapH).x,
          screenToWorld(sx, sy, this.camX, this.camZ, this.zoom, this.mapW, this.mapH).z
        );
        if (asset?.treeKind) {
          this.hole.trees.push({ x: pt.x, z: pt.z, scale: 1, kind: asset.treeKind });
          this.selection = { kind: 'tree', index: this.hole.trees.length - 1 };
          this.commitChange(`${asset.labelDe} platziert`, 'hole');
        } else if (asset?.structureKind) {
          const list = (this.course.structures ??= []);
          const st: StructureEntity = {
            id: `${asset.structureKind}-${Date.now().toString(36)}`,
            kind: asset.structureKind,
            x: pt.x,
            z: pt.z,
            scale: 1,
            yaw: 0
          };
          list.push(st);
          this.selection = { kind: 'structure', index: list.length - 1 };
          this.commitChange(`${asset.labelDe} platziert`, 'course');
        }
        return;
      }
      if (this.draftMode) {
        const wp = screenToWorld(sx, sy, this.camX, this.camZ, this.zoom, this.mapW, this.mapH);
        this.setDraft(this.draftMode, [...(this.draftPoints ?? []), roundPt(wp.x, wp.z)]);
        return;
      }
      // Single-click directly on the hovering green `+` dot inserts a vertex on the edge
      if (this.hoverInsert) {
        const active = this.getActiveContourPts();
        if (active && this.selection) {
          const sp = worldToScreen(this.hoverInsert.point.x, this.hoverInsert.point.z, this.camX, this.camZ, this.zoom, this.mapW, this.mapH);
          if (Math.hypot(sp.sx - sx, sp.sy - sy) <= 10) {
            const insIdx = this.hoverInsert.insertIndex;
            active.pts.splice(insIdx, 0, this.hoverInsert.point);
            active.onChange();
            this.selection = { ...this.selection, pointIndex: insIdx } as Selection;
            this.hoverInsert = null;
            dragging = true;
            dragScope = active.scope;
            this.commitChange('Punkt auf Kante eingefügt', active.scope);
            return;
          }
        }
      }
      const hit = this.hitTest(sx, sy);
      if (!hit) {
        // Left-drag on empty canvas pans the map; plain click without drag deselects.
        panning = true;
        clearSelectionOnClick = this.selection !== null;
        setPanCursor(true);
        return;
      }
      this.selection = hit;
      dragging = true;
      dragScope =
        hit.kind === 'sharedZone' || hit.kind === 'structure' || hit.kind === 'path' || hit.kind === 'courseTree' || hit.kind === 'coastline' || (hit.kind === 'elevationNode' && hit.scope === 'course')
          ? 'course'
          : 'hole';
      this.refreshFeatureList();
      this.renderInspector();
      this.scheduleMapRedraw();
    });

    window.addEventListener('pointermove', (e) => {
      const rect = this.mapCanvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      if (!panning && !dragging) {
        // Show green `+` preview dot when hovering near an edge of the selected contour
        if (!this.draftMode && !this.placeAssetId && e.target === this.mapCanvas) {
          const active = this.getActiveContourPts();
          if (active) {
            const wpH = screenToWorld(sx, sy, this.camX, this.camZ, this.zoom, this.mapW, this.mapH);
            const nearVertex = active.pts.some((p) => {
              const s = worldToScreen(p.x, p.z, this.camX, this.camZ, this.zoom, this.mapW, this.mapH);
              return Math.hypot(s.sx - sx, s.sy - sy) <= 11;
            });
            const hit = nearVertex
              ? null
              : findClosestSegmentInsertIndex(active.pts, wpH.x, wpH.z, active.closed, 14 / this.zoom);
            const nextHover = hit ? { insertIndex: hit.insertIndex, point: hit.point } : null;
            const changed =
              Boolean(nextHover) !== Boolean(this.hoverInsert) ||
              (nextHover && this.hoverInsert && (nextHover.insertIndex !== this.hoverInsert.insertIndex || Math.hypot(nextHover.point.x - this.hoverInsert.point.x, nextHover.point.z - this.hoverInsert.point.z) > 0.5));
            if (changed) {
              this.hoverInsert = nextHover;
              this.scheduleMapRedraw();
            }
          } else if (this.hoverInsert) {
            this.hoverInsert = null;
            this.scheduleMapRedraw();
          }
        } else if (this.hoverInsert) {
          this.hoverInsert = null;
          this.scheduleMapRedraw();
        }
        return;
      }
      const dx = sx - lastSx;
      const dy = sy - lastSy;
      lastSx = sx;
      lastSy = sy;
      if (Math.abs(dx) + Math.abs(dy) > 0.5) moved = true;

      if (panning) {
        this.camX -= dx / this.zoom;
        this.camZ -= dy / this.zoom;
        this.scheduleMapRedraw();
        return;
      }
      if (!dragging || !this.selection) return;
      const dWx = dx / this.zoom;
      const dWz = dy / this.zoom;
      const wpWorld = screenToWorld(sx, sy, this.camX, this.camZ, this.zoom, this.mapW, this.mapH);
      const wp = roundPt(wpWorld.x, wpWorld.z);
      const sel = this.selection;
      const active = this.getActiveContourPts();
      if (active && 'pointIndex' in sel && sel.pointIndex !== undefined && active.pts[sel.pointIndex]) {
        active.pts[sel.pointIndex] = wp;
        active.onChange();
      } else if (sel.kind === 'sharedZone' || sel.kind === 'path' || sel.kind === 'fairwayContour') {
        if (active) {
          for (const p of active.pts) {
            p.x = Number((p.x + dWx).toFixed(2));
            p.z = Number((p.z + dWz).toFixed(2));
          }
          active.onChange();
        }
      } else if (sel.kind === 'teeMen') Object.assign(this.hole.teeMen, wp);
      else if (sel.kind === 'teeWomen') Object.assign(this.hole.teeWomen, wp);
      else if (sel.kind === 'pin') {
        this.hole.green.pinOffset = roundPt(wp.x - this.hole.green.x, wp.z - this.hole.green.z);
      } else if (sel.kind === 'tree') Object.assign(this.hole.trees[sel.index], wp);
      else if (sel.kind === 'courseTree' && this.course.trees?.[sel.index]) Object.assign(this.course.trees[sel.index], wp);
      else if (sel.kind === 'structure' && this.course.structures?.[sel.index]) {
        const st = this.course.structures[sel.index];
        st.x = Number((st.x + dWx).toFixed(2));
        st.z = Number((st.z + dWz).toFixed(2));
        st.points?.forEach((p) => { p.x = Number((p.x + dWx).toFixed(2)); p.z = Number((p.z + dWz).toFixed(2)); });
      } else if (sel.kind === 'fairway') Object.assign(this.hole.fairwayPath[sel.index], wp);
      else if (sel.kind === 'elevationNode') Object.assign(this.getElevationList(sel.scope)[sel.index], wp);
      else if (sel.kind === 'bunker') {
        const b = this.hole.bunkers[sel.index];
        b.x = Number((b.x + dWx).toFixed(2));
        b.z = Number((b.z + dWz).toFixed(2));
        b.contour?.forEach((p) => { p.x = Number((p.x + dWx).toFixed(2)); p.z = Number((p.z + dWz).toFixed(2)); });
        if (b.contour) invalidateContourCache(b.contour);
      } else if (sel.kind === 'water') {
        const w = this.hole.water[sel.index];
        w.x = Number((w.x + dWx).toFixed(2));
        w.z = Number((w.z + dWz).toFixed(2));
        w.contour?.forEach((p) => { p.x = Number((p.x + dWx).toFixed(2)); p.z = Number((p.z + dWz).toFixed(2)); });
        if (w.contour) invalidateContourCache(w.contour);
      } else if (sel.kind === 'green') {
        this.hole.green.x = Number((this.hole.green.x + dWx).toFixed(2));
        this.hole.green.z = Number((this.hole.green.z + dWz).toFixed(2));
        this.hole.green.contour?.forEach((p) => { p.x = Number((p.x + dWx).toFixed(2)); p.z = Number((p.z + dWz).toFixed(2)); });
        if (this.hole.green.contour) invalidateContourCache(this.hole.green.contour);
      }
      // Fast rAF-throttled 2D update only during drag; 3D rebuild happens on pointerup!
      this.scheduleMapRedraw();
    });

    window.addEventListener('pointerup', () => {
      if (dragging && moved) {
        this.commitChange('Position aktualisiert', dragScope);
      } else if (clearSelectionOnClick && !moved) {
        this.selection = null;
        this.refreshFeatureList();
        this.renderInspector();
        this.scheduleMapRedraw();
      }
      dragging = false;
      panning = false;
      clearSelectionOnClick = false;
      setPanCursor(false);
    });

    this.mapCanvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = this.mapCanvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const before = screenToWorld(sx, sy, this.camX, this.camZ, this.zoom, this.mapW, this.mapH);
        this.zoom = Math.max(0.25, Math.min(18, this.zoom * (e.deltaY > 0 ? 0.89 : 1.12)));
        const after = screenToWorld(sx, sy, this.camX, this.camZ, this.zoom, this.mapW, this.mapH);
        this.camX += before.x - after.x;
        this.camZ += before.z - after.z;
        this.scheduleMapRedraw();
      },
      { passive: false }
    );
  }

  private scheduleMapRedraw(): void {
    if (this.mapRaf) return;
    this.mapRaf = requestAnimationFrame(() => {
      this.mapRaf = 0;
      this.drawMap();
    });
  }

  private drawMap(): void {
    renderEditorMap(this.ctx, {
      course: this.course,
      hole: this.hole,
      selection: this.selection,
      camX: this.camX,
      camZ: this.camZ,
      zoom: this.zoom,
      width: this.mapW,
      height: this.mapH,
      layers: this.layers,
      outlineOnly: this.outlineOnly,
      overlayId: this.overlayId,
      overlayOpacity: this.overlayOpacity,
      overlayImages: this.overlayImages,
      draftPoints: this.draftPoints,
      draftMode: this.draftMode,
      hoverInsert: this.hoverInsert,
      showTvRangeRing: this.previewMode === 'tv',
      issues: this.issues,
      onHeightStepLabel: (t) => {
        document.getElementById('height-step')!.textContent = t;
      },
      onMeasurement: (at) => {
        const ref = this.course.heightmap?.refElevationNhn;
        const elev = sampleMacroTerrainHeight(at.x, at.z) + (ref ?? 0);
        const n = sampleTerrainNormal(this.hole, at.x, at.z);
        const grade = (100 * Math.hypot(n.nx, n.nz)) / n.ny;
        document.getElementById('height-value')!.textContent =
          `Fahne: ${elev.toFixed(2)} m${ref == null ? '' : ' NHN'} · ${grade.toFixed(2)} %`;
      }
    });
  }

  private handleResize(): void {
    const mw = this.mapCanvas.clientWidth || 800;
    const mh = this.mapCanvas.clientHeight || 600;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.mapW = mw;
    this.mapH = mh;
    this.mapCanvas.width = Math.round(mw * dpr);
    this.mapCanvas.height = Math.round(mh * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.scheduleMapRedraw();
    this.preview.resize();
  }

  private loop = (): void => {
    requestAnimationFrame(this.loop);
    this.preview.renderIfDirty();
  };
}

new CourseEditorApp();
