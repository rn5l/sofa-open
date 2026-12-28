import * as THREE from 'three';
import {
  hitsPath,
  getActiveCourse,
  getAvailableCourses,
  getOvalPoint,
  getPinPosition,
  ovalNormalizedRadius,
  invalidateCoastlineCache,
  invalidateContourCache,
  sampleMacroTerrainHeight,
  sampleTerrainNormal,
  sampleOrganicContour,
  setActiveCourse,
  setActiveCourseData,
  setRaceTrackConfig,
  type BunkerZone,
  type CourseDefinition,
  type ElevationNode,
  type GreenSpec,
  type HoleDefinition,
  type Vec2,
  type WaterZone
} from '@golf2/golf-core';
import { CourseBuilder } from '../scene/CourseBuilder';
import { createThemedSkyDomeTexture, resolveCourseTheme, type CourseThemeId } from '../scene/themes';

type Selection =
  | { kind: 'raceTrack' | 'outerTrack' }
  | { kind: 'structure'; index: number; pointIndex?: number }
  | { kind: 'obStrip'; index: number }
  | { kind: 'parkOuterOval' | 'perimeterTrees' | 'reference' }
  | { kind: 'coastline'; polyIndex: number; pointIndex?: number; beach?: boolean }
  | { kind: 'path'; index: number; pointIndex?: number }
  | { kind: 'sharedZone'; index: number; pointIndex?: number }
  | { kind: 'elevationNode'; scope: 'course' | 'hole' | 'green'; index: number }
  | { kind: 'teeMen' }
  | { kind: 'teeWomen' }
  | { kind: 'green'; pointIndex?: number }
  | { kind: 'pin' }
  | { kind: 'fairway'; index: number }
  | { kind: 'fairwayContour'; polyIndex: number; pointIndex?: number }
  | { kind: 'bunker'; index: number; pointIndex?: number }
  | { kind: 'water'; index: number; pointIndex?: number }
  | { kind: 'tree'; index: number }
  | { kind: 'courseTree'; index: number }
  | null;

type Feature = { label: string; selection: NonNullable<Selection>; center: Vec2 };
type VertexSelection = { pointIndex?: number };

function movePointGroup(points: Vec2[], axis: keyof Vec2, distance: number): void {
  for (const point of points) point[axis] += distance;
}

function featureKey(selection: Selection): string {
  if (!selection) return '';
  const { pointIndex: _pointIndex, ...feature } = selection as NonNullable<Selection> & VertexSelection;
  return JSON.stringify(feature);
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
    left.push({ x: Number((spine[i].x + nx * hw).toFixed(1)), z: Number((spine[i].z + nz * hw).toFixed(1)) });
    right.push({ x: Number((spine[i].x - nx * hw).toFixed(1)), z: Number((spine[i].z - nz * hw).toFixed(1)) });
  }
  const poly = [...left, ...right.reverse()];
  h.fairwayContours = [poly];
  return h.fairwayContours;
}

function getPolyCenter(pts: Vec2[]): Vec2 {
  let sx = 0;
  let sz = 0;
  for (const p of pts) {
    sx += p.x;
    sz += p.z;
  }
  const n = Math.max(1, pts.length);
  return { x: sx / n, z: sz / n };
}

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
    pts.push({
      x: Number((zone.x + lx * cos - lz * sin).toFixed(2)),
      z: Number((zone.z + lx * sin + lz * cos).toFixed(2))
    });
  }
  zone.contour = pts;
  return pts;
}

function ensureContour(zone: BunkerZone | WaterZone): Vec2[] {
  return ensureZoneContour(zone);
}

function updateBoundsFromContour(zone: BunkerZone | WaterZone | GreenSpec): void {
  const pin = 'pinOffset' in zone
    ? { x: zone.x + zone.pinOffset.x, z: zone.z + zone.pinOffset.z }
    : null;
  const pts = zone.contour;
  if (!pts || pts.length < 3) return;
  let sx = 0;
  let sz = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    sx += p.x;
    sz += p.z;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  zone.x = Number((sx / pts.length).toFixed(2));
  zone.z = Number((sz / pts.length).toFixed(2));
  zone.rx = Number(Math.max(2, (maxX - minX) * 0.5).toFixed(2));
  zone.rz = Number(Math.max(2, (maxZ - minZ) * 0.5).toFixed(2));
  if (pin && 'pinOffset' in zone) {
    zone.pinOffset = { x: pin.x - zone.x, z: pin.z - zone.z };
  }
}

class CourseEditorApp {
  private drawingForest = false;
  private draftPoints?: Vec2[];

  private updateDraft(points?: Vec2[]): void {
    this.draftPoints = points;
    document.getElementById('path-tools')!.hidden = !points;
    document.getElementById('draw-path')!.hidden = !!points;
    document.getElementById('draw-forest')!.hidden = !!points;
    document.getElementById('draft-help')!.textContent = this.drawingForest
      ? 'Waldrand anklicken · mindestens 3 Punkte' : 'Weg anklicken · mindestens 2 Punkte';
    document.querySelector<HTMLButtonElement>('#path-finish')!.disabled = !points || points.length < (this.drawingForest ? 3 : 2);
    document.querySelector<HTMLButtonElement>('#path-back')!.disabled = !points?.length;
    this.drawMap();
  }

  private course!: CourseDefinition;
  private holeIdx = 0;
  private selection: Selection = { kind: 'green' };
  private previewFocus: Vec2 | null = null;
  private readonly featureSelect = document.querySelector<HTMLSelectElement>('#feature-select')!;
  private features = new Map<string, Feature>();
  private showContours = false;
  private outlineOnly = false;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private lastEdit = '';
  private savedEdit = '';
  private readonly savedCourses = new Map<string, string>();
  private saving = false;
  private readonly structureSelect = document.querySelector<HTMLSelectElement>('#structure-select')!;
  private readonly roughSelect = document.querySelector<HTMLSelectElement>('#rough-select')!;

  // 2D map viewport & dynamic reference overlays
  private readonly mapCanvas = document.getElementById('map-canvas') as HTMLCanvasElement;
  private readonly ctx = this.mapCanvas.getContext('2d')!;
  private camX = 0;
  private camZ = 0;
  private zoom = 2.6;
  private overlayId = 'none';
  private overlayOpacity = 1;
  private readonly overlayImages = new Map<string, HTMLImageElement>();

  // 3D live preview
  private readonly previewCanvas = document.getElementById('preview-canvas') as HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(48, 1, 0.5, 2200);
  private readonly courseBuilder: CourseBuilder;
  private readonly hemiLight = new THREE.HemisphereLight('#ffe7c4', '#355568', 1.45);
  private readonly sunLight = new THREE.DirectionalLight('#ffd496', 1.5);
  private readonly skyMesh: THREE.Mesh;
  private orbitYaw = 0.6;
  private orbitPitch = 0.55;
  private orbitDist = 75;
  private previewDirty = true;

  private readonly courseSelect = document.getElementById('course-select') as HTMLSelectElement | null;
  private readonly holeSelect = document.getElementById('hole-select') as HTMLSelectElement;
  private readonly themeSelect = document.getElementById('theme-select') as HTMLSelectElement;
  private readonly overlaySelect = document.getElementById('overlay-select') as HTMLSelectElement | null;
  private readonly overlayOpacityInput = document.getElementById('overlay-opacity') as HTMLInputElement | null;
  private readonly inspectorEl = document.getElementById('inspector') as HTMLDivElement;
  private readonly statusEl = document.getElementById('save-status') as HTMLSpanElement;

  constructor() {
    const params = new URLSearchParams(window.location.search);
    const reqCourse = params.get('course') ?? 'dortmund';
    setActiveCourse(reqCourse);

    const initialTheme = resolveCourseTheme('golden-hour');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.previewCanvas, antialias: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.skyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1400, 24, 16),
      new THREE.MeshBasicMaterial({ map: createThemedSkyDomeTexture(initialTheme), side: THREE.BackSide, fog: false })
    );
    this.scene.add(this.skyMesh);
    this.scene.add(this.hemiLight);
    this.scene.add(this.sunLight);

    this.courseBuilder = new CourseBuilder(this.scene, initialTheme);
    this.populateCourseSelector();
    this.loadActiveCourseIntoEditor(reqCourse);
    this.applyPreviewTheme(initialTheme.id);

    this.courseSelect?.addEventListener('change', () => {
      if (this.lastEdit !== this.savedEdit && !window.confirm('Discard unsaved course changes?')) {
        this.courseSelect!.value = this.course.id;
        return;
      }
      this.loadActiveCourseIntoEditor(this.courseSelect!.value);
    });
    this.holeSelect.addEventListener('change', () => {
      this.selectHole(Number(this.holeSelect.value));
    });
    this.themeSelect.addEventListener('change', () => {
      this.applyPreviewTheme(this.themeSelect.value as CourseThemeId);
    });
    this.overlaySelect?.addEventListener('change', () => {
      this.overlayId = this.overlaySelect!.value;
      if (this.overlayId !== 'none') {
        this.outlineOnly = true;
        const cb = document.querySelector<HTMLInputElement>('#outline-only');
        if (cb) cb.checked = true;
      }
      this.drawMap();
      if (this.selection?.kind === 'reference') this.renderInspector();
    });
    this.overlayOpacityInput?.addEventListener('input', () => {
      this.overlayOpacity = Number(this.overlayOpacityInput!.value);
      this.drawMap();
    });

    document.getElementById('outline-only')?.addEventListener('change', event => {
      this.outlineOnly = (event.target as HTMLInputElement).checked;
      this.drawMap();
    });
    document.getElementById('btn-fit-hole')?.addEventListener('click', () => this.fitHole());
    document.getElementById('btn-fit-course')?.addEventListener('click', () => {
      const bounds = this.course.environment?.bounds;
      if (!bounds) return;
      this.camX = (bounds.minX + bounds.maxX) / 2;
      this.camZ = (bounds.minZ + bounds.maxZ) / 2;
      this.zoom = Math.max(0.35, Math.min(
        this.mapCanvas.clientWidth * .9 / (bounds.maxX - bounds.minX),
        this.mapCanvas.clientHeight * .9 / (bounds.maxZ - bounds.minZ)
      ));
      this.drawMap();
    });
    this.structureSelect.addEventListener('change', () => {
      if (!this.structureSelect.value) return;
      const index = Number(this.structureSelect.value);
      const item = this.course.structures?.[index];
      if (item) this.focusFeature({ kind: 'structure', index }, item);
    });
    this.roughSelect.addEventListener('change', () => {
      if (!this.roughSelect.value) return;
      const index = Number(this.roughSelect.value);
      const zone = this.course.sharedZones?.[index];
      if (zone) this.focusFeature({ kind: 'sharedZone', index }, getPolyCenter(zone.contour));
    });
    this.featureSelect.addEventListener('change', () => {
      const feature = this.features.get(this.featureSelect.value);
      if (feature) this.focusFeature(feature.selection, feature.center);
    });
    document.getElementById('btn-focus-feature')?.addEventListener('click', () => {
      const key = featureKey(this.selection);
      const feature = this.features.get(key);
      if (feature) this.focusFeature(this.selection ?? feature.selection, feature.center);
    });
    document.getElementById('btn-undo')?.addEventListener('click', () => this.restoreEdit('undo'));
    document.getElementById('btn-redo')?.addEventListener('click', () => this.restoreEdit('redo'));
    window.addEventListener('beforeunload', event => {
      if (this.lastEdit !== this.savedEdit) event.preventDefault();
    });
    this.bindToolbar();
    this.bindMapInteractions();
    this.bindPreviewOrbit();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());

    this.selectHole(0);
    requestAnimationFrame(this.loop);
  }

  private populateCourseSelector(): void {
    if (!this.courseSelect) return;
    this.courseSelect.innerHTML = '';
    for (const c of getAvailableCourses()) {
      if (c.holesCount === 0) continue;
      this.courseSelect.add(new Option(`${c.name} (${c.holesCount}H)`, c.id));
    }
  }

  private loadActiveCourseIntoEditor(courseId: string): void {
    if (this.draftPoints) this.updateDraft();
    setActiveCourse(courseId);
    // The DEM lives in a separate file. Keep its original reference across
    // edits instead of serializing it into every undo step and saved course.
    const active = getActiveCourse();
    this.course = JSON.parse(this.savedCourses.get(courseId) ?? JSON.stringify({ ...active, heightmap: undefined }));
    this.course.heightmap = active.heightmap;
    setActiveCourseData(this.course);
    if (this.courseSelect) this.courseSelect.value = this.course.id;

    // Populate holes dropdown
    this.holeSelect.innerHTML = '';
    for (let i = 0; i < this.course.holes.length; i++) {
      const h = this.course.holes[i];
      this.holeSelect.add(new Option(`Hole ${h.number}: ${h.name} (Par ${h.par})`, String(i)));
    }

    // Populate reference overlays from course metadata
    const overlays = this.course.environment?.referenceOverlays ?? [];
    this.overlayId = overlays.some(overlay => overlay.id === 'satellite') ? 'satellite' : 'none';
    this.outlineOnly = this.overlayId === 'satellite';
    document.querySelector<HTMLInputElement>('#outline-only')!.checked = this.outlineOnly;
    if (this.overlaySelect) {
      this.overlaySelect.replaceChildren(new Option('Overlay: Off', 'none'));
      for (const ov of overlays) {
        this.overlaySelect.add(new Option(ov.label, ov.id));
        if (!this.overlayImages.has(ov.src)) {
          const img = new Image();
          img.onload = () => this.drawMap();
          img.onerror = () => this.updateEditStatus(`Overlay failed: ${ov.src}`);
          img.src = ov.src;
          this.overlayImages.set(ov.src, img);
        }
      }
      this.overlaySelect.value = this.overlayId;
    }

    // Toggle raceTrack vs coastline toolbar buttons cleanly
    const editTrackBtn = document.getElementById('btn-edit-track') as HTMLButtonElement | null;
    const editCoastBtn = document.getElementById('btn-edit-coast') as HTMLButtonElement | null;
    if (editTrackBtn) editTrackBtn.hidden = !this.course.environment?.raceTrack;
    const outerButton = document.getElementById('btn-edit-outer-track');
    if (outerButton) outerButton.hidden = !this.course.environment?.outerTrack;
    if (editCoastBtn) editCoastBtn.hidden = !this.course.environment?.coastline;

    this.courseBuilder.rebuild('tv');
    this.previewDirty = true;
    this.selectHole(0);
    this.lastEdit = this.savedEdit = JSON.stringify({ ...this.course, heightmap: undefined });
    this.savedCourses.set(this.course.id, this.savedEdit);
    this.undoStack = [];
    this.redoStack = [];
    this.updateEditStatus(`Loaded ${this.course.name}`);
  }

  private applyPreviewTheme(themeId: CourseThemeId): void {
    const theme = resolveCourseTheme(themeId);
    this.scene.fog = new THREE.Fog(theme.lighting.fogColor, theme.lighting.fogNear, theme.lighting.fogFar);
    const skyMat = this.skyMesh.material as THREE.MeshBasicMaterial;
    skyMat.map?.dispose();
    skyMat.map = createThemedSkyDomeTexture(theme);
    skyMat.needsUpdate = true;
    this.hemiLight.color.set(theme.lighting.hemiSky);
    this.hemiLight.groundColor.set(theme.lighting.hemiGround);
    this.hemiLight.intensity = theme.lighting.hemiIntensity;
    this.sunLight.color.set(theme.lighting.sunColor);
    this.sunLight.intensity = theme.lighting.sunIntensity;
    this.sunLight.position.set(...theme.lighting.sunPos);
    this.courseBuilder.setTheme(theme);
    this.previewDirty = true;
  }

  private get hole(): HoleDefinition {
    return this.course.holes[this.holeIdx];
  }

  private getElevationList(scope: 'course' | 'hole' | 'green'): ElevationNode[] {
    if (scope === 'course') {
      if (!this.course.elevationNodes) this.course.elevationNodes = [];
      return this.course.elevationNodes;
    }
    if (scope === 'hole') {
      if (!this.hole.elevationNodes) this.hole.elevationNodes = [];
      return this.hole.elevationNodes;
    }
    if (!this.hole.green.elevationNodes) this.hole.green.elevationNodes = [];
    return this.hole.green.elevationNodes;
  }

  private selectHole(idx: number): void {
    if (this.draftPoints) this.updateDraft();
    this.holeIdx = Math.max(0, Math.min(this.course.holes.length - 1, idx));
    this.holeSelect.value = String(this.holeIdx);
    const h = this.hole;
    this.fitHole();
    this.selection = { kind: 'green' };
    this.courseBuilder.setActiveHole(h);
    this.renderInspector();
    this.drawMap();
  }

  private updateTrackWarning(): void {
    const status = document.getElementById('track-warning')!;
    const outlines = [this.hole.green.contour ?? [], ...(this.hole.fairwayContours ?? [])]
      .filter(points => points.length >= 3).map(points => sampleOrganicContour(points, 8));
    const hits = (['raceTrack', 'outerTrack'] as const).filter(key => {
      const track = this.course.environment?.[key];
      if (!track) return false;
      return outlines.some(outline =>
        outline.some(({ x, z }, i) => {
          const next = outline[(i + 1) % outline.length];
          const signedDistance = (px: number, pz: number) =>
            (ovalNormalizedRadius(px, pz, track.centerX, track.straightHalfLen, track.radius,
              track.centerZ, key === 'outerTrack' ? this.course.environment?.outerTrack?.eastCurveScale : 1) - 1) * track.radius;
          const a = signedDistance(x, z), b = signedDistance(next.x, next.z);
          return Math.min(a, b) <= track.halfWidth && Math.max(a, b) >= -track.halfWidth;
        })
      );
    });
    status.hidden = !hits.length;
    status.textContent = hits.length
      ? `Hole ${this.hole.number}: contour crosses the ${hits.map(key => key === 'raceTrack' ? 'inner track' : 'outer track').join(' and ')}`
      : '';
  }

  private fitHole(): void {
    this.previewFocus = null;
    const h = this.hole;
    const points = [h.teeMen, h.teeWomen, h.green, ...(h.green.contour ?? []),
      ...(h.fairwayContours?.flat() ?? h.fairwayPath),
      ...[...h.bunkers, ...h.water].flatMap(zone => zone.contour ?? [zone])];
    const xs = points.map(point => point.x);
    const zs = points.map(point => point.z);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minZ = Math.min(...zs), maxZ = Math.max(...zs);
    this.camX = (minX + maxX) / 2;
    this.camZ = (minZ + maxZ) / 2;
    this.zoom = Math.max(.35, Math.min(4.8,
      this.mapCanvas.clientWidth * .78 / Math.max(50, maxX - minX),
      this.mapCanvas.clientHeight * .74 / Math.max(50, maxZ - minZ)
    ));
    this.drawMap();
  }

  private focusFeature(selection: Selection, point: Vec2): void {
    this.selection = selection;
    this.previewFocus = point;
    this.camX = point.x;
    this.camZ = point.z;
    this.zoom = Math.max(this.zoom, 2.5);
    this.renderInspector();
    this.drawMap();
  }

  private updateEditStatus(message: string): void {
    const dirty = this.lastEdit !== this.savedEdit;
    this.statusEl.textContent = dirty ? `${message} · Unsaved changes` : message;
    document.querySelector<HTMLButtonElement>('#btn-undo')!.disabled = this.undoStack.length === 0;
    document.querySelector<HTMLButtonElement>('#btn-redo')!.disabled = this.redoStack.length === 0;
    document.querySelector<HTMLButtonElement>('#btn-save')!.disabled = this.saving || !dirty;
    if (this.courseSelect) this.courseSelect.disabled = this.saving;
  }

  private restoreEdit(direction: 'undo' | 'redo'): void {
    if (this.draftPoints) this.updateDraft();
    const from = direction === 'undo' ? this.undoStack : this.redoStack;
    const to = direction === 'undo' ? this.redoStack : this.undoStack;
    const previous = from.pop();
    if (previous === undefined) return;
    to.push(this.lastEdit);
    this.lastEdit = previous;
    this.course = { ...JSON.parse(previous), heightmap: this.course.heightmap };
    this.selection = null;
    this.previewFocus = null;
    this.sync3DAndUI(direction === 'undo' ? 'Undone' : 'Redone');
  }

  private worldToScreen(wx: number, wz: number): { sx: number; sy: number } {
    const cx = this.mapCanvas.width * 0.5;
    const cy = this.mapCanvas.height * 0.5;
    return {
      sx: cx + (wx - this.camX) * this.zoom,
      sy: cy + (wz - this.camZ) * this.zoom
    };
  }

  private screenToWorld(sx: number, sy: number): Vec2 {
    const cx = this.mapCanvas.width * 0.5;
    const cy = this.mapCanvas.height * 0.5;
    return {
      x: Number((this.camX + (sx - cx) / this.zoom).toFixed(2)),
      z: Number((this.camZ + (sy - cy) / this.zoom).toFixed(2))
    };
  }

  private bindToolbar(): void {
    const selectTrack = (kind: 'raceTrack' | 'outerTrack') => {
      const track = this.course.environment?.[kind];
      if (!track) return;
      this.selection = { kind };
      this.renderInspector();
      this.drawMap();
    };
    document.getElementById('btn-edit-track')?.addEventListener('click', () => selectTrack('raceTrack'));
    document.getElementById('btn-edit-outer-track')?.addEventListener('click', () => selectTrack('outerTrack'));

    document.getElementById('btn-edit-coast')?.addEventListener('click', () => {
      const coast = this.course.environment?.coastline;
      if (!coast || coast.landPolygons.length === 0) return;
      this.selection = { kind: 'coastline', polyIndex: 0 };
      const b = this.course.environment!.bounds;
      this.camX = (b.minX + b.maxX) * 0.5;
      this.camZ = (b.minZ + b.maxZ) * 0.5;
      this.zoom = Math.max(0.45, Math.min(1.2, (this.mapCanvas.clientWidth * 0.78) / (b.maxX - b.minX)));
      this.renderInspector();
      this.drawMap();
    });

    document.getElementById('btn-add-fairway')?.addEventListener('click', () => {
      const h = this.hole;
      const insertAt = Math.max(1, h.fairwayPath.length - 1);
      const a = h.fairwayPath[insertAt - 1] ?? h.teeMen;
      const b = h.fairwayPath[insertAt] ?? h.green;
      const hw = h.fairwayPath[insertAt - 1]?.halfWidth ?? 14;
      h.fairwayPath.splice(insertAt, 0, {
        x: Number(((a.x + b.x) * 0.5).toFixed(1)),
        z: Number(((a.z + b.z) * 0.5).toFixed(1)),
        halfWidth: hw
      });
      this.selection = { kind: 'fairway', index: insertAt };
      this.sync3DAndUI('Added fairway waypoint');
    });

    document.getElementById('btn-reshape-fairway')?.addEventListener('click', () => {
      const h = this.hole;
      ensureFairwayContours(h);
      this.selection = { kind: 'fairwayContour', polyIndex: 0 };
      this.sync3DAndUI('Enabled fairway contour handles');
    });

    const addFairwayArea = () => {
      const h = this.hole;
      const contours = ensureFairwayContours(h);
      const dx = h.green.x - h.teeMen.x;
      const dz = h.green.z - h.teeMen.z;
      const dist = Math.hypot(dx, dz) || 1;
      const ux = dx / dist;
      const uz = dz / dist;
      const nx = -uz;
      const nz = ux;
      const angle = Math.atan2(dz, dx);
      // Place near current view if close to the hole, otherwise neatly forward/offset from the existing fairway
      const midX = (h.teeMen.x + h.green.x) * 0.5;
      const midZ = (h.teeMen.z + h.green.z) * 0.5;
      const nearHole = Math.hypot(this.camX - midX, this.camZ - midZ) < Math.max(180, dist * 0.9);
      const offset = contours.length * 10;
      const cx = nearHole ? this.camX : midX + nx * (26 + offset);
      const cz = nearHole ? this.camZ : midZ + nz * (26 + offset);
      const rx = 20;
      const rz = 12;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const poly: Vec2[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const lx = Math.cos(a) * rx;
        const lz = Math.sin(a) * rz;
        poly.push({
          x: Number((cx + lx * cos - lz * sin).toFixed(1)),
          z: Number((cz + lx * sin + lz * cos).toFixed(1))
        });
      }
      contours.push(poly);
      this.selection = { kind: 'fairwayContour', polyIndex: contours.length - 1 };
      this.sync3DAndUI(`Added fairway area #${contours.length}`);
    };
    document.getElementById('btn-add-fairway-contour')?.addEventListener('click', addFairwayArea);

    document.getElementById('btn-reshape-green')?.addEventListener('click', () => {
      const h = this.hole;
      ensureZoneContour(h.green);
      this.selection = { kind: 'green' };
      this.sync3DAndUI('Enabled green contour handles');
    });

    document.getElementById('btn-add-height')?.addEventListener('click', () => {
      const h = this.hole;
      const isGreenSelected = this.selection?.kind === 'green' || this.selection?.kind === 'pin';
      const scope: 'hole' | 'green' = isGreenSelected ? 'green' : 'hole';
      const list = this.getElevationList(scope);
      const node: ElevationNode =
        scope === 'green'
          ? { x: Number((h.green.x + 2).toFixed(1)), z: Number((h.green.z - 2).toFixed(1)), deltaY: 0.05, radius: 9, shape: 'smooth' }
          : {
              x: Number(((h.teeMen.x + h.green.x) * 0.5).toFixed(1)),
              z: Number(((h.teeMen.z + h.green.z) * 0.5).toFixed(1)),
              deltaY: 2.5,
              radius: 36,
              shape: 'smooth'
            };
      list.push(node);
      this.selection = { kind: 'elevationNode', scope, index: list.length - 1 };
      this.sync3DAndUI(`Added ${scope} elevation pin`);
    });

    const contourBtn = document.getElementById('btn-toggle-contours')!;
    const showHeights = (visible: boolean) => {
      this.showContours = visible;
      contourBtn.classList.toggle('primary', visible);
      contourBtn.setAttribute('aria-pressed', String(visible));
      document.getElementById('terrain-hint')!.hidden = !visible;
      document.getElementById('map-help')!.hidden = visible;
      this.drawMap();
    };
    contourBtn.addEventListener('click', () => showHeights(!this.showContours));
    document.getElementById('btn-green-heights')!.addEventListener('click', () => {
      const g = this.hole.green;
      this.camX = g.x;
      this.camZ = g.z;
      this.zoom = Math.min(18, this.mapCanvas.width / (g.rx * 3.2), this.mapCanvas.height / (g.rz * 3.2));
      this.selection = { kind: 'green' };
      this.previewFocus = g;
      this.renderInspector();
      showHeights(true);
    });

    document.getElementById('btn-add-bunker')!.addEventListener('click', () => {
      const h = this.hole;
      const bx = Number((h.green.x - 16).toFixed(1));
      const bz = Number((h.green.z + 12).toFixed(1));
      const bunker: BunkerZone = { x: bx, z: bz, rx: 6, rz: 4, depth: 0.72 };
      ensureContour(bunker);
      h.bunkers.push(bunker);
      this.selection = { kind: 'bunker', index: h.bunkers.length - 1 };
      this.sync3DAndUI('Added bunker');
    });

    document.getElementById('btn-add-water')!.addEventListener('click', () => {
      const h = this.hole;
      const wx = Number((h.green.x + 18).toFixed(1));
      const wz = Number((h.green.z + 14).toFixed(1));
      const water: WaterZone = { x: wx, z: wz, rx: 11, rz: 9, depth: 0.35 };
      ensureContour(water);
      h.water.push(water);
      this.selection = { kind: 'water', index: h.water.length - 1 };
      this.sync3DAndUI('Added water');
    });

    document.getElementById('btn-add-tree')!.addEventListener('click', () => {
      const h = this.hole;
      h.trees.push({
        x: Number((h.green.x - 20).toFixed(1)),
        z: Number((h.green.z - 18).toFixed(1)),
        scale: 1.05,
        kind: this.course.environment?.backdrop === 'coastal-links' ? 'cypress' : 'deciduous'
      });
      this.selection = { kind: 'tree', index: h.trees.length - 1 };
      this.sync3DAndUI('Added tree');
    });

    document.getElementById('btn-add-bush')?.addEventListener('click', () => {
      const h = this.hole;
      h.trees.push({
        x: Number(this.camX.toFixed(1)),
        z: Number(this.camZ.toFixed(1)),
        scale: 1.0,
        kind: 'bush'
      });
      this.selection = { kind: 'tree', index: h.trees.length - 1 };
      this.sync3DAndUI('Added bush');
    });

    for (const id of ['draw-path', 'draw-forest']) {
      document.getElementById(id)!.onclick = () => {
        this.drawingForest = id === 'draw-forest';
        this.updateDraft([]);
      };
    }
    document.getElementById('path-cancel')!.onclick = () => this.updateDraft();
    document.getElementById('path-back')!.onclick = () => this.updateDraft(this.draftPoints?.slice(0, -1));
    document.getElementById('path-finish')!.onclick = () => {
      const points = this.draftPoints;
      if (!points || points.length < (this.drawingForest ? 3 : 2)) return;
      if (this.drawingForest) {
        if (points.length < 3) return;
        const zones = this.course.sharedZones ??= [];
        let number = zones.length + 1;
        while (zones.some(zone => zone.id === 'Wald ' + number)) number++;
        const index = zones.push({ id: 'Wald ' + number, surface: 'forest', contour: points }) - 1;
        this.selection = { kind: 'sharedZone', index };
        this.updateDraft();
        this.sync3DAndUI('Wald angelegt');
        return;
      }
      const paths = this.course.environment!.paths ??= [];
      this.selection = { kind: 'path', index: paths.push({ width: 3, points }) - 1 };
      this.updateDraft();
      this.sync3DAndUI('Weg angelegt');
    };

    document.getElementById('btn-add-deep-rough')?.addEventListener('click', () => {
      if (!this.course.sharedZones) this.course.sharedZones = [];
      const cx = Number(this.camX.toFixed(1));
      const cz = Number(this.camZ.toFixed(1));
      const contour: Vec2[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        contour.push({
          x: Number((cx + Math.cos(a) * 18).toFixed(1)),
          z: Number((cz + Math.sin(a) * 13).toFixed(1))
        });
      }
      this.course.sharedZones.push({
        id: `deep-rough-${Date.now().toString(36)}`,
        surface: 'deep_rough',
        contour
      });
      this.selection = { kind: 'sharedZone', index: this.course.sharedZones.length - 1 };
      this.sync3DAndUI('Added deep rough zone');
    });

    document.getElementById('btn-save')!.addEventListener('click', async () => {
      if (this.saving || this.lastEdit === this.savedEdit) return;
      this.saving = true;
      const snapshot = this.lastEdit;
      const courseId = this.course.id;
      this.updateEditStatus('Saving…');
      let message: string;
      try {
        const response = await fetch('/__dev/save-course', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ courseId, data: JSON.parse(snapshot) })
        });
        if (!response.ok) throw new Error('Save refused');
        this.savedEdit = snapshot;
        this.savedCourses.set(courseId, snapshot);
        message = `Saved ${courseId}.course.json`;
      } catch {
        message = 'Save failed · Use JSON to export';
      } finally {
        this.saving = false;
      }
      this.updateEditStatus(message);
    });

    document.getElementById('btn-export')!.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ ...this.course, heightmap: undefined }, null, 2) + '\n'], {
        type: 'application/json'
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${this.course.id}.course.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      this.updateEditStatus(`Downloaded ${this.course.id}.course.json`);
    });
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA');
      if (e.key === 'Escape' && this.draftPoints) {
        this.updateDraft();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        document.getElementById('btn-save')?.click();
        return;
      }
      if (inInput) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        this.restoreEdit(e.shiftKey ? 'redo' : 'undo');
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.restoreEdit('redo');
        return;
      }
      if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        this.fitHole();
      }
    });
  }

  private bindMapInteractions(): void {
    let draggingSelection = false;
    let panning = false;
    let lastSx = 0;
    let lastSy = 0;

    this.mapCanvas.addEventListener('pointerleave', () => {
      if (this.showContours) this.showMeasurement(getPinPosition(this.hole), 'Fahne');
    });
    this.mapCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.mapCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      this.zoom = Math.max(0.35, Math.min(18, this.zoom * factor));
      this.drawMap();
    });

    this.mapCanvas.addEventListener('pointerdown', (e) => {
      const rect = this.mapCanvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      lastSx = sx;
      lastSy = sy;

      if (e.button === 2 || e.altKey) {
        panning = true;
        return;
      }

      if (this.draftPoints) {
        const point = this.screenToWorld(sx, sy);
        const last = this.draftPoints[this.draftPoints.length - 1];
        if (!last || Math.hypot(last.x - point.x, last.z - point.z) >= .25) {
          this.updateDraft([...this.draftPoints, point]);
        }
        return;
      }
      const hit = this.hitTest(sx, sy);
      if (hit) {
        this.selection = hit;
        draggingSelection = true;
        this.renderInspector();
        this.drawMap();
      } else {
        panning = true;
      }
    });

    window.addEventListener('pointermove', (e) => {
      const rect = this.mapCanvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const dxPx = sx - lastSx;
      const dyPx = sy - lastSy;
      lastSx = sx;
      lastSy = sy;

      if (panning) {
        this.camX -= dxPx / this.zoom;
        this.camZ -= dyPx / this.zoom;
        this.drawMap();
        return;
      }

      if (this.showContours && e.target === this.mapCanvas && !draggingSelection) {
        this.showMeasurement(this.screenToWorld(sx, sy), 'Zeiger');
      }
      if (!draggingSelection || !this.selection) return;
      const worldPt = this.screenToWorld(sx, sy);
      const h = this.hole;
      const sel = this.selection;

      if (sel.kind === 'raceTrack' || sel.kind === 'outerTrack') {
        const track = this.course.environment?.[sel.kind];
        if (track) {
          track.centerX = worldPt.x;
          track.centerZ = worldPt.z;
          if (sel.kind === 'raceTrack') setRaceTrackConfig(track);
        }
      } else if (sel.kind === 'structure') {
        const item = this.course.structures?.[sel.index];
        if (item && sel.pointIndex !== undefined && item.points?.[sel.pointIndex]) {
          item.points[sel.pointIndex] = worldPt;
        } else if (item) {
          const dx = worldPt.x - item.x, dz = worldPt.z - item.z;
          item.x = worldPt.x;
          item.z = worldPt.z;
          for (const point of item.points ?? []) {
            point.x += dx;
            point.z += dz;
          }
        }
      } else if (sel.kind === 'coastline' && this.course.environment?.coastline) {
        const coast = this.course.environment.coastline;
        const poly = (sel.beach ? coast.beachContours : coast.landPolygons)?.[sel.polyIndex];
        if (poly && sel.pointIndex !== undefined) {
          poly[sel.pointIndex] = worldPt;
          invalidateContourCache(poly);
          invalidateCoastlineCache(coast);
        }
      } else if (sel.kind === 'obStrip') {
        const area = h.obStrips?.[sel.index];
        if (area) Object.assign(area, worldPt);
      } else if (sel.kind === 'elevationNode') {
        const node = this.getElevationList(sel.scope)[sel.index];
        if (node) {
          node.x = worldPt.x;
          node.z = worldPt.z;
        }
      } else if (sel.kind === 'teeMen') Object.assign(h.teeMen, worldPt);
      else if (sel.kind === 'teeWomen') Object.assign(h.teeWomen, worldPt);
      else if (sel.kind === 'pin') {
        h.green.pinOffset = {
          x: Number((worldPt.x - h.green.x).toFixed(2)),
          z: Number((worldPt.z - h.green.z).toFixed(2))
        };
      } else if (sel.kind === 'green') {
        if (sel.pointIndex !== undefined && h.green.contour) {
          h.green.contour[sel.pointIndex] = worldPt;
          invalidateContourCache(h.green.contour);
          updateBoundsFromContour(h.green);

        } else {
          const dx = worldPt.x - h.green.x;
          const dz = worldPt.z - h.green.z;
          h.green.x = worldPt.x;
          h.green.z = worldPt.z;
          movePointGroup(h.green.elevationNodes ?? [], 'x', dx);
          movePointGroup(h.green.elevationNodes ?? [], 'z', dz);
          if (h.green.contour) {
            for (const p of h.green.contour) {
              p.x = Number((p.x + dx).toFixed(2));
              p.z = Number((p.z + dz).toFixed(2));
            }
            invalidateContourCache(h.green.contour);
          }
        }
      } else if (sel.kind === 'fairway') {
        h.fairwayPath[sel.index].x = worldPt.x;
        h.fairwayPath[sel.index].z = worldPt.z;
      } else if (sel.kind === 'fairwayContour' && h.fairwayContours) {
        const poly = h.fairwayContours[sel.polyIndex];
        if (poly) {
          if (sel.pointIndex !== undefined) {
            poly[sel.pointIndex] = worldPt;
          } else {
            const c = getPolyCenter(poly);
            const dx = worldPt.x - c.x;
            const dz = worldPt.z - c.z;
            for (const p of poly) {
              p.x = Number((p.x + dx).toFixed(1));
              p.z = Number((p.z + dz).toFixed(1));
            }
          }
          invalidateContourCache(poly);
        }
      } else if (sel.kind === 'path') {
        const points = this.course.environment!.paths![sel.index].points;
        if (sel.pointIndex !== undefined) points[sel.pointIndex] = worldPt;
        else for (const point of points) {
          point.x += dxPx / this.zoom;
          point.z += dyPx / this.zoom;
        }
      } else if (sel.kind === 'sharedZone' && this.course.sharedZones) {
        const sz = this.course.sharedZones[sel.index];
        if (sz && sz.contour.length >= 3) {
          if (sel.pointIndex !== undefined) {
            sz.contour[sel.pointIndex] = worldPt;
          } else {
            const c = getPolyCenter(sz.contour);
            const dx = worldPt.x - c.x;
            const dz = worldPt.z - c.z;
            for (const p of sz.contour) {
              p.x = Number((p.x + dx).toFixed(1));
              p.z = Number((p.z + dz).toFixed(1));
            }
          }
          invalidateContourCache(sz.contour);
        }
      } else if (sel.kind === 'tree') {
        h.trees[sel.index].x = worldPt.x;
        h.trees[sel.index].z = worldPt.z;
      } else if (sel.kind === 'courseTree' && this.course.trees) {
        this.course.trees[sel.index].x = worldPt.x;
        this.course.trees[sel.index].z = worldPt.z;
      } else if (sel.kind === 'bunker') {
        const b = h.bunkers[sel.index];
        const pts = ensureContour(b);
        if (sel.pointIndex !== undefined) {
          pts[sel.pointIndex] = worldPt;
          updateBoundsFromContour(b);
        } else {
          const dx = worldPt.x - b.x;
          const dz = worldPt.z - b.z;
          b.x = worldPt.x;
          b.z = worldPt.z;
          for (const p of pts) {
            p.x = Number((p.x + dx).toFixed(2));
            p.z = Number((p.z + dz).toFixed(2));
          }
        }
        invalidateContourCache(pts);
      } else if (sel.kind === 'water') {
        const w = h.water[sel.index];
        const pts = ensureContour(w);
        if (sel.pointIndex !== undefined) {
          pts[sel.pointIndex] = worldPt;
          updateBoundsFromContour(w);
        } else {
          const dx = worldPt.x - w.x;
          const dz = worldPt.z - w.z;
          w.x = worldPt.x;
          w.z = worldPt.z;
          for (const p of pts) {
            p.x = Number((p.x + dx).toFixed(2));
            p.z = Number((p.z + dz).toFixed(2));
          }
        }
        invalidateContourCache(pts);
      }

      this.drawMap();
    });

    window.addEventListener('pointerup', () => {
      if (draggingSelection) {
        draggingSelection = false;
        this.sync3DAndUI('Updated geometry');
      }
      panning = false;
    });
  }

  private hitTest(sx: number, sy: number): Selection {
    const h = this.hole;
    const hitDist = (wx: number, wz: number) => {
      const p = this.worldToScreen(wx, wz);
      return Math.hypot(p.sx - sx, p.sy - sy);
    };

    const paths = this.course.environment?.paths ?? [];
    if (this.selection?.kind === 'path') {
      const { index } = this.selection;
      const pointIndex = paths[index]?.points.findIndex(p => hitDist(p.x, p.z) < 10) ?? -1;
      if (pointIndex >= 0) return { kind: 'path', index, pointIndex };
    }
    // Elevation pins (green, hole, course)
    for (const scope of ['green', 'hole', 'course'] as const) {
      const list = scope === 'course' ? this.course.elevationNodes : scope === 'hole' ? h.elevationNodes : h.green.elevationNodes;
      if (list) {
        for (let i = 0; i < list.length; i++) {
          if (hitDist(list[i].x, list[i].z) < 11) return { kind: 'elevationNode', scope, index: i };
        }
      }
    }

    if (this.selection?.kind === 'structure') {
      const { index } = this.selection;
      const pointIndex = this.course.structures?.[index]?.points?.findIndex(point => hitDist(point.x, point.z) < 9) ?? -1;
      if (pointIndex >= 0) return { kind: 'structure', index, pointIndex };
    }
    const obIndex = h.obStrips?.findIndex(area => hitDist(area.x, area.z) < 9) ?? -1;
    if (obIndex >= 0) return { kind: 'obStrip', index: obIndex };

    // Coastline vertices when coastline is selected or zoomed out
    const coast = this.course.environment?.coastline;
    if (coast && this.selection?.kind === 'coastline' && this.selection.beach) {
      const { polyIndex } = this.selection;
      const pointIndex = coast.beachContours?.[polyIndex]?.findIndex(point => hitDist(point.x, point.z) < 9) ?? -1;
      if (pointIndex >= 0) return { kind: 'coastline', polyIndex, pointIndex, beach: true };
    }
    if (coast && (this.selection?.kind === 'coastline' || this.zoom < 1.6)) {
      for (let pi = 0; pi < coast.landPolygons.length; pi++) {
        const poly = coast.landPolygons[pi];
        for (let vi = 0; vi < poly.length; vi++) {
          if (hitDist(poly[vi].x, poly[vi].z) < 9) {
            return { kind: 'coastline', polyIndex: pi, pointIndex: vi };
          }
        }
      }
    }

    const pin = getPinPosition(h);
    if (hitDist(pin.x, pin.z) < 11) return { kind: 'pin' };

    for (let bi = 0; bi < h.bunkers.length; bi++) {
      const b = h.bunkers[bi];
      const pts = ensureContour(b);
      for (let pi = 0; pi < pts.length; pi++) {
        if (hitDist(pts[pi].x, pts[pi].z) < 9) return { kind: 'bunker', index: bi, pointIndex: pi };
      }
      if (hitDist(b.x, b.z) < 14) return { kind: 'bunker', index: bi };
    }

    for (let wi = 0; wi < h.water.length; wi++) {
      const w = h.water[wi];
      const pts = ensureContour(w);
      for (let pi = 0; pi < pts.length; pi++) {
        if (hitDist(pts[pi].x, pts[pi].z) < 9) return { kind: 'water', index: wi, pointIndex: pi };
      }
      if (hitDist(w.x, w.z) < 14) return { kind: 'water', index: wi };
    }

    const selectedTrack = this.selection?.kind;
    const trackKeys = selectedTrack === 'outerTrack' ? ['outerTrack', 'raceTrack'] as const : ['raceTrack', 'outerTrack'] as const;
    for (const kind of trackKeys) {
      const track = this.course.environment?.[kind];
      if (track && hitDist(track.centerX, track.centerZ) < 14) return { kind };
    }
    const structures = this.course.structures ?? [];
    for (let index = 0; index < structures.length; index++) {
      const item = structures[index];
      if (hitDist(item.x, item.z) < 10) return { kind: 'structure', index };
    }

    if (h.green.contour) {
      for (let gi = 0; gi < h.green.contour.length; gi++) {
        if (hitDist(h.green.contour[gi].x, h.green.contour[gi].z) < 9) {
          return { kind: 'green', pointIndex: gi };
        }
      }
    }
    if (hitDist(h.green.x, h.green.z) < 14) return { kind: 'green' };
    if (hitDist(h.teeMen.x, h.teeMen.z) < 12) return { kind: 'teeMen' };
    if (hitDist(h.teeWomen.x, h.teeWomen.z) < 12) return { kind: 'teeWomen' };

    if (h.fairwayContours) {
      for (let pi = 0; pi < h.fairwayContours.length; pi++) {
        const poly = h.fairwayContours[pi];
        for (let vi = 0; vi < poly.length; vi++) {
          if (hitDist(poly[vi].x, poly[vi].z) < 9) {
            return { kind: 'fairwayContour', polyIndex: pi, pointIndex: vi };
          }
        }
        const c = getPolyCenter(poly);
        if (hitDist(c.x, c.z) < 12) return { kind: 'fairwayContour', polyIndex: pi };
      }
    }

    for (let fi = 0; fi < h.fairwayPath.length; fi++) {
      if (hitDist(h.fairwayPath[fi].x, h.fairwayPath[fi].z) < 11) return { kind: 'fairway', index: fi };
    }

    for (let ti = 0; ti < h.trees.length; ti++) {
      if (hitDist(h.trees[ti].x, h.trees[ti].z) < 10) return { kind: 'tree', index: ti };
    }

    const szList = this.course.sharedZones ?? [];
    for (let szi = 0; szi < szList.length; szi++) {
      const sz = szList[szi];
      if (sz.contour.length < 3) continue;
      for (let pi = 0; pi < sz.contour.length; pi++) {
        if (hitDist(sz.contour[pi].x, sz.contour[pi].z) < 9) {
          return { kind: 'sharedZone', index: szi, pointIndex: pi };
        }
      }
      const c = getPolyCenter(sz.contour);
      if (hitDist(c.x, c.z) < 14) return { kind: 'sharedZone', index: szi };
    }

    const cTrees = this.course.trees ?? [];
    for (let ti = 0; ti < cTrees.length; ti++) {
      if (hitDist(cTrees[ti].x, cTrees[ti].z) < 10) return { kind: 'courseTree', index: ti };
    }

    const pt = this.screenToWorld(sx, sy);
    for (let index = paths.length - 1; index >= 0; index--) {
      if (hitsPath(paths[index], pt.x, pt.z, 6 / this.zoom)) return { kind: 'path', index };
    }
    return null;
  }

  private bindPreviewOrbit(): void {
    let orbiting = false;
    let lastX = 0;
    let lastY = 0;
    this.previewCanvas.addEventListener('pointerdown', (e) => {
      orbiting = true;
      lastX = e.clientX;
      lastY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!orbiting) return;
      this.orbitYaw -= (e.clientX - lastX) * 0.01;
      this.orbitPitch = Math.max(0.18, Math.min(1.4, this.orbitPitch + (e.clientY - lastY) * 0.008));
      lastX = e.clientX;
      lastY = e.clientY;
      this.previewDirty = true;
    });
    window.addEventListener('pointerup', () => {
      orbiting = false;
    });
    this.previewCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.orbitDist = Math.max(24, Math.min(260, this.orbitDist * (e.deltaY > 0 ? 1.08 : 0.92)));
      this.previewDirty = true;
    });
  }

  private sync3DAndUI(statusMsg: string): void {
    const current = JSON.stringify({ ...this.course, heightmap: undefined });
    if (current !== this.lastEdit) {
      this.undoStack.push(this.lastEdit);
      if (this.undoStack.length > 100) this.undoStack.shift();
      this.redoStack = [];
      this.lastEdit = current;
    }
    setActiveCourseData(this.course);
    this.courseBuilder.rebuild('tv');
    this.courseBuilder.setActiveHole(this.hole);
    this.previewDirty = true;
    this.updateEditStatus(statusMsg);
    this.drawMap();
    this.renderInspector();
  }

  private measurement({ x, z }: Vec2): string {
    const ref = this.course.heightmap?.refElevationNhn;
    const elevation = sampleMacroTerrainHeight(x, z) + (ref ?? 0);
    const n = sampleTerrainNormal(this.hole, x, z);
    const grade = 100 * Math.hypot(n.nx, n.nz) / n.ny;
    return `${elevation.toFixed(2)} m${ref == null ? '' : ' NHN'} · ${grade.toFixed(2)} % Gefälle`;
  }

  private showMeasurement(at: Vec2, label: string): void {
    document.getElementById('height-value')!.textContent = label + ' · ' + this.measurement(at);
  }

  private drawTopographicContours(): void {
    const { width, height } = this.mapCanvas;
    const ctx = this.ctx;
    const step = 12;
    const cols = Math.ceil(width / step) + 1;
    const rows = Math.ceil(height / step) + 1;
    const grid = new Float64Array(cols * rows);
    const interval = this.zoom > 8 ? .1 : this.zoom > 2.2 ? .5 : 2;
    this.showMeasurement(getPinPosition(this.hole), 'Fahne');
    document.getElementById('height-step')!.textContent = `Höhenlinien alle ${interval} m`;
    const ref = this.course.heightmap?.refElevationNhn ?? 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const w = this.screenToWorld(c * step, r * step);
        grid[r * cols + c] = sampleMacroTerrainHeight(w.x, w.z) + ref;
      }
    }
    ctx.save();
    ctx.beginPath();
    // Interpolate isolines on two triangles per grid cell.
    const triangle = (x: number, y: number, size: number, a: number, b: number, c: number) => {
      const top = Math.max(a, b, c);
      for (let i = Math.floor(Math.min(a, b, c) / interval) + 1; i * interval <= top; i++) {
        const level = i * interval;
        const ab = (a < level) !== (b < level);
        const ac = (a < level) !== (c < level);
        if (ab) ctx.moveTo(x + size * (level - a) / (b - a), y);
        if (ac) {
          const sy = y + size * (level - a) / (c - a);
          if (ab) ctx.lineTo(x, sy);
          else ctx.moveTo(x, sy);
        }
        if (ab !== ac) {
          const u = (level - b) / (c - b);
          ctx.lineTo(x + size * (1 - u), y + size * u);
        }
      }
    };
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const k = r * cols + c;
        const x = c * step, y = r * step;
        triangle(x, y, step, grid[k], grid[k+1], grid[k+cols]);
        triangle(x+step, y+step, -step, grid[k+cols+1], grid[k+cols], grid[k+1]);
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,.52)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.shadowColor = '#001014';
    ctx.shadowBlur = 3;
    ctx.lineWidth = 2;
    for (let r = 2; r < rows - 1; r += 4) {
      for (let c = 2; c < cols - 1; c += 4) {
        const k = r * cols + c;
        const dx = grid[k - 1] - grid[k + 1];
        const dz = grid[k - cols] - grid[k + cols];
        const grade = Math.hypot(dx, dz) * this.zoom * 50 / step;
        if (grade < .1) continue;
        ctx.save();
        ctx.translate(c * step, r * step);
        ctx.rotate(Math.atan2(dz, dx));
        ctx.strokeStyle = grade <= 2 ? '#90f4c5' : grade <= 4 ? '#ffdc75' : '#ff9087';
        ctx.beginPath();
        ctx.moveTo(-7, 0); ctx.lineTo(7, 0);
        ctx.moveTo(2, -4); ctx.lineTo(7, 0); ctx.lineTo(2, 4);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawMap(): void {
    this.updateTrackWarning();
    const { width, height } = this.mapCanvas;
    const ctx = this.ctx;
    const env = this.course.environment;
    const coast = env?.coastline;
    ctx.clearRect(0, 0, width, height);

    if (coast) {
      // Coastal ocean base + land polygons
      ctx.fillStyle = '#0e3048';
      ctx.fillRect(0, 0, width, height);
      for (const poly of coast.landPolygons) {
        if (poly.length < 3) continue;
        const smooth = sampleOrganicContour(poly, 4);
        ctx.fillStyle = '#183823';
        ctx.beginPath();
        smooth.forEach((pt, idx) => {
          const sp = this.worldToScreen(pt.x, pt.z);
          if (idx === 0) ctx.moveTo(sp.sx, sp.sy);
          else ctx.lineTo(sp.sx, sp.sy);
        });
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = this.selection?.kind === 'coastline' ? '#38bdf8' : 'rgba(228, 213, 175, 0.72)';
        ctx.lineWidth = this.selection?.kind === 'coastline' ? 2.6 : 1.6;
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#183823';
      ctx.fillRect(0, 0, width, height);
    }

    // Optional calibrated reference overlay
    if (this.overlayId !== 'none') {
      const ov = (env?.referenceOverlays ?? []).find((o) => o.id === this.overlayId);
      const img = ov ? this.overlayImages.get(ov.src) : undefined;
      if (ov && img && img.complete && img.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = this.overlayOpacity;
        const origin = this.worldToScreen(ov.originX, ov.originZ);
        ctx.translate(origin.sx, origin.sy);
        ctx.scale(this.zoom * ov.scaleX, this.zoom * ov.scaleZ);
        if (ov.rotationRad) ctx.rotate(ov.rotationRad);
        ctx.drawImage(img, -ov.imgCenterX, -ov.imgCenterY);
        ctx.restore();
      }
    }

    const drawSurface = (outline: string) => {
      if (!this.outlineOnly) {
        ctx.fill();
        return;
      }
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    };

    // Shared zones (Driving Range, shared central pond, practice greens)
    for (const sz of this.course.sharedZones ?? []) {
      if (sz.contour.length < 3) continue;
      const smooth = sampleOrganicContour(sz.contour, 4);
      ctx.beginPath();
      smooth.forEach((pt, idx) => {
        const sp = this.worldToScreen(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(sp.sx, sp.sy);
        else ctx.lineTo(sp.sx, sp.sy);
      });
      ctx.closePath();
      if (sz.surface === 'forest' || sz.woodland) ctx.fillStyle = 'rgba(12, 73, 45, .72)';
      else if (sz.surface === 'water') ctx.fillStyle = '#2563eb';
      else if (sz.surface === 'green') ctx.fillStyle = 'rgba(126, 211, 93, 0.72)';
      else if (sz.surface === 'bunker') ctx.fillStyle = '#e6d39c';
      else if (sz.surface === 'driving_range') ctx.fillStyle = 'rgba(163, 230, 53, 0.26)';
      else if (sz.surface === 'deep_rough' || sz.surface === 'ob') ctx.fillStyle = 'rgba(17, 56, 32, 0.58)';
      else ctx.fillStyle = 'rgba(130, 195, 92, 0.16)';
      const boundary = sz.surface === 'deep_rough' || sz.surface === 'ob';
      if (!this.outlineOnly || !boundary) drawSurface(sz.surface === 'forest' ? '#34d399' : sz.surface === 'water' ? '#93c5fd' : sz.surface === 'driving_range' ? '#a3e635' : '#bef264');
      if (sz.surface === 'driving_range') {
        ctx.save();
        ctx.setLineDash([7, 4]);
        ctx.strokeStyle = 'rgba(190, 242, 100, 0.9)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      if (boundary) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.75)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }
    }

    if (env?.playableBounds && env.playableBounds.length >= 3) {
      ctx.save();
      ctx.beginPath();
      env.playableBounds.forEach((pt, idx) => {
        const sp = this.worldToScreen(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(sp.sx, sp.sy);
        else ctx.lineTo(sp.sx, sp.sy);
      });
      ctx.closePath();
      ctx.setLineDash([8, 5]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    }

    const outerTrack = env?.outerTrack;
    if (outerTrack) {
      ctx.save();
      const traceOuter = (r: number) => {
        ctx.beginPath();
        const segs = 128;
        for (let i = 0; i <= segs; i++) {
          const pt = getOvalPoint(
            i / segs, outerTrack.centerX, outerTrack.straightHalfLen, r, outerTrack.centerZ, outerTrack.eastCurveScale
          );
          const sp = this.worldToScreen(pt.x, pt.z);
          if (i === 0) ctx.moveTo(sp.sx, sp.sy);
          else ctx.lineTo(sp.sx, sp.sy);
        }
        ctx.closePath();
      };
      if (!this.outlineOnly) {
        traceOuter(outerTrack.radius);
        ctx.strokeStyle = 'rgba(218, 194, 144, 0.36)';
        ctx.lineWidth = Math.max(1.5, outerTrack.halfWidth * 2 * this.zoom);
        ctx.stroke();
      }
      ctx.strokeStyle = this.selection?.kind === 'outerTrack' ? '#38bdf8' : 'rgba(245, 243, 232, 0.65)';
      ctx.lineWidth = this.selection?.kind === 'outerTrack' ? 2.2 : 1;
      traceOuter(outerTrack.radius - outerTrack.halfWidth);
      ctx.stroke();
      traceOuter(outerTrack.radius + outerTrack.halfWidth);
      ctx.stroke();
      ctx.restore();
    }

    // Optional Race Track oval (Dortmund)
    const rt = env?.raceTrack;
    if (rt) {
      ctx.save();
      const traceOval = (r: number) => {
        ctx.beginPath();
        const segs = 128;
        for (let i = 0; i <= segs; i++) {
          const pt = getOvalPoint(i / segs, rt.centerX, rt.straightHalfLen, r, rt.centerZ);
          const sp = this.worldToScreen(pt.x, pt.z);
          if (i === 0) ctx.moveTo(sp.sx, sp.sy);
          else ctx.lineTo(sp.sx, sp.sy);
        }
        ctx.closePath();
      };
      if (!this.outlineOnly) {
        traceOval(rt.radius);
        ctx.strokeStyle = 'rgba(218, 194, 144, 0.42)';
        ctx.lineWidth = Math.max(2, rt.halfWidth * 2 * this.zoom);
        ctx.stroke();
      }

      ctx.strokeStyle = this.selection?.kind === 'raceTrack' ? '#38bdf8' : 'rgba(245, 243, 232, 0.72)';
      ctx.lineWidth = this.selection?.kind === 'raceTrack' ? 2.2 : 1.3;
      traceOval(rt.radius - rt.halfWidth);
      ctx.stroke();
      traceOval(rt.radius + rt.halfWidth);
      ctx.stroke();
      ctx.restore();
    }

    const drawHole = (h: HoleDefinition, active: boolean) => {
      ctx.save();
      ctx.globalAlpha = active ? 1 : 0.42;

      if (h.fairwayContours && h.fairwayContours.length > 0) {
        ctx.fillStyle = '#4c9347';
        for (const poly of h.fairwayContours) {
          if (poly.length < 3) continue;
          const smooth = sampleOrganicContour(poly, 4);
          ctx.beginPath();
          smooth.forEach((pt, idx) => {
            const sp = this.worldToScreen(pt.x, pt.z);
            if (idx === 0) ctx.moveTo(sp.sx, sp.sy);
            else ctx.lineTo(sp.sx, sp.sy);
          });
          ctx.closePath();
          drawSurface('#b2df83');
        }
      } else if (h.fairwayPath.length >= 2) {
        ctx.strokeStyle = '#4c9347';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i < h.fairwayPath.length - 1; i++) {
          const a = h.fairwayPath[i];
          const b = h.fairwayPath[i + 1];
          const pa = this.worldToScreen(a.x, a.z);
          const pb = this.worldToScreen(b.x, b.z);
          ctx.lineWidth = this.outlineOnly ? 1.8 : (a.halfWidth + b.halfWidth) * this.zoom;
          ctx.beginPath();
          ctx.moveTo(pa.sx, pa.sy);
          ctx.lineTo(pb.sx, pb.sy);
          ctx.stroke();
        }
      }

      for (const w of h.water) {
        const poly = sampleOrganicContour(ensureContour(w), 4);
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        poly.forEach((p, idx) => {
          const sp = this.worldToScreen(p.x, p.z);
          if (idx === 0) ctx.moveTo(sp.sx, sp.sy);
          else ctx.lineTo(sp.sx, sp.sy);
        });
        ctx.closePath();
        drawSurface('#93c5fd');
      }

      for (const b of h.bunkers) {
        const poly = sampleOrganicContour(ensureContour(b), 4);
        ctx.fillStyle = '#e6d39c';
        ctx.beginPath();
        poly.forEach((p, idx) => {
          const sp = this.worldToScreen(p.x, p.z);
          if (idx === 0) ctx.moveTo(sp.sx, sp.sy);
          else ctx.lineTo(sp.sx, sp.sy);
        });
        ctx.closePath();
        drawSurface('#f5d992');
      }

      ctx.fillStyle = '#7ed35d';
      ctx.beginPath();
      if (h.green.contour && h.green.contour.length >= 3) {
        const gPoly = sampleOrganicContour(h.green.contour, 4);
        gPoly.forEach((p, idx) => {
          const sp = this.worldToScreen(p.x, p.z);
          if (idx === 0) ctx.moveTo(sp.sx, sp.sy);
          else ctx.lineTo(sp.sx, sp.sy);
        });
        ctx.closePath();
      } else {
        const gp = this.worldToScreen(h.green.x, h.green.z);
        ctx.ellipse(gp.sx, gp.sy, h.green.rx * this.zoom, h.green.rz * this.zoom, h.green.rotation ?? 0, 0, Math.PI * 2);
      }
      drawSurface('#e2f8aa');

      for (const t of h.trees) {
        const tp = this.worldToScreen(t.x, t.z);
        ctx.fillStyle =
          t.kind === 'bush' ? '#4ade80' : t.kind === 'cypress' ? '#0f5132' : t.kind === 'pine' ? '#1e4620' : '#2d6a30';
        ctx.beginPath();
        const r = (t.kind === 'bush' ? 2.8 : 4.2) * (t.scale ?? 1) * (this.zoom * 0.4);
        ctx.arc(tp.sx, tp.sy, Math.max(2.2, r), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const path of this.course.environment?.paths ?? []) {
      ctx.lineWidth = Math.max(1, path.width * this.zoom);
      ctx.strokeStyle = path.width >= 6 ? '#939699' : '#c7bca4';
      ctx.beginPath();
      path.points.forEach((point, i) => {
        const { sx, sy } = this.worldToScreen(point.x, point.z);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }
    ctx.restore();

    for (const h of this.course.holes) {
      if (h.number !== this.hole.number) drawHole(h, false);
    }
    const h = this.hole;
    drawHole(h, true);

    for (const ct of this.course.trees ?? []) {
      const tp = this.worldToScreen(ct.x, ct.z);
      ctx.fillStyle = ct.kind === 'bush' ? '#4ade80' : '#2d6a30';
      ctx.beginPath();
      const r = (ct.kind === 'bush' ? 2.8 : 4.0) * (ct.scale ?? 1) * (this.zoom * 0.4);
      ctx.arc(tp.sx, tp.sy, Math.max(2.2, r), 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.showContours) {
      this.drawTopographicContours();
    }

    const drawDot = (wx: number, wz: number, color: string, r = 5, selected = false) => {
      const p = this.worldToScreen(wx, wz);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = selected ? '#38bdf8' : '#0f172a';
      ctx.lineWidth = selected ? 2.5 : 1.5;
      ctx.stroke();
    };

    const sel = this.selection;
    const line = this.draftPoints ?? (sel?.kind === 'path' ? env?.paths?.[sel.index]?.points : undefined);
    if (line) {
      ctx.beginPath();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      const closed = this.draftPoints && this.drawingForest && line.length >= 3;
      for (const p of closed ? sampleOrganicContour(line, 4) : line) {
        const { sx, sy } = this.worldToScreen(p.x, p.z);
        ctx.lineTo(sx, sy);
      }
      if (closed) {
        ctx.closePath();
        ctx.fillStyle = 'rgba(25, 100, 45, .45)';
        ctx.fill();
      }
      ctx.stroke();
      line.forEach((p, i) => drawDot(p.x, p.z, '#fef3c7', 5, sel?.kind === 'path' && sel.pointIndex === i));
    }
    const plotOval = (shape: { centerX: number; centerZ: number; straightHalfLen: number }, radius: number, color: string) => {
      ctx.beginPath();
      for (let i = 0; i <= 192; i++) {
        const point = getOvalPoint(i / 192, shape.centerX, shape.straightHalfLen, radius, shape.centerZ);
        const screen = this.worldToScreen(point.x, point.z);
        if (i === 0) ctx.moveTo(screen.sx, screen.sy);
        else ctx.lineTo(screen.sx, screen.sy);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    };
    if (sel?.kind === 'parkOuterOval' && env?.parkOuterOval) plotOval(env.parkOuterOval, env.parkOuterOval.radius, '#fdba74');
    if (sel?.kind === 'perimeterTrees' && env?.perimeterTrees) {
      plotOval(env.perimeterTrees, env.perimeterTrees.radiusMin, '#86efac');
      plotOval(env.perimeterTrees, env.perimeterTrees.radiusMax, '#86efac');
    }
    if (rt) drawDot(rt.centerX, rt.centerZ, '#fb923c', 7, sel?.kind === 'raceTrack');
    if (outerTrack) drawDot(outerTrack.centerX, outerTrack.centerZ, '#facc15', 7, sel?.kind === 'outerTrack');
    (this.course.structures ?? []).forEach((item, index) => {
      const selected = sel?.kind === 'structure' && sel.index === index;
      drawDot(item.x, item.z, '#c4b5fd', 5, selected);
      if (selected) {
        if (item.points?.length) {
          ctx.beginPath();
          item.points.forEach((point, i) => {
            const screen = this.worldToScreen(point.x, point.z);
            if (i === 0) ctx.moveTo(screen.sx, screen.sy);
            else ctx.lineTo(screen.sx, screen.sy);
          });
          ctx.strokeStyle = '#c4b5fd';
          ctx.lineWidth = 2;
          ctx.stroke();
          item.points.forEach((point, i) => drawDot(point.x, point.z, '#c4b5fd', 4, sel.pointIndex === i));
        }
        const at = this.worldToScreen(item.x, item.z);
        ctx.font = '12px system-ui';
        ctx.fillStyle = '#ede9fe';
        ctx.fillText(item.id ?? item.kind, at.sx + 9, at.sy - 8);
      }
    });

    (this.course.sharedZones ?? []).forEach((sz, szi) => {
      if (sz.contour.length < 3) return;
      const isSel = sel?.kind === 'sharedZone' && sel.index === szi;
      const showHandle =
        sz.surface === 'deep_rough' ||
        sz.surface === 'ob' ||
        sz.surface === 'forest' ||
        sz.surface === 'driving_range' ||
        sz.surface === 'water' ||
        sz.surface === 'green' ||
        sz.surface === 'bunker' ||
        sz.surface === 'fairway' ||
        isSel;
      if (showHandle) {
        const c = getPolyCenter(sz.contour);
        const dotColor = sz.surface === 'driving_range' ? '#a3e635' : sz.surface === 'water' ? '#60a5fa' : '#f97316';
        drawDot(c.x, c.z, dotColor, sz.surface === 'driving_range' ? 6 : 5, isSel && sel.pointIndex === undefined);
        if (sz.surface === 'driving_range') {
          const at = this.worldToScreen(c.x, c.z);
          ctx.font = 'bold 12px system-ui';
          ctx.fillStyle = '#ecfccb';
          ctx.fillText('Driving Range', at.sx + 9, at.sy - 8);
        }
      }
      if (isSel) {
        sz.contour.forEach((pt, pi) => {
          drawDot(pt.x, pt.z, '#fed7aa', 4.5, sel.pointIndex === pi);
        });
      }
    });

    if (coast && (sel?.kind === 'coastline' || this.zoom < 1.6)) {
      coast.landPolygons.forEach((poly, pi) => {
        poly.forEach((vp, vi) => {
          drawDot(vp.x, vp.z, '#7dd3fc', 4, sel?.kind === 'coastline' && sel.polyIndex === pi && sel.pointIndex === vi);
        });
      });
    }

    if (sel?.kind === 'coastline' && sel.beach) {
      coast?.beachContours?.[sel.polyIndex]?.forEach((point, i) =>
        drawDot(point.x, point.z, '#fde68a', 5, sel.pointIndex === i)
      );
    }
    if (sel?.kind === 'obStrip') {
      const area = this.hole.obStrips?.[sel.index];
      if (area) {
        const corner = this.worldToScreen(area.x - area.rx, area.z - area.rz);
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 2;
        ctx.strokeRect(corner.sx, corner.sy, area.rx * 2 * this.zoom, area.rz * 2 * this.zoom);
        drawDot(area.x, area.z, '#fb923c', 5, true);
      }
    }

    // Elevation pins (course + active hole + active green)
    const drawElevationPins = (scope: 'course' | 'hole' | 'green', list: ElevationNode[] | undefined) => {
      if (!list) return;
      list.forEach((n, idx) => {
        const sp = this.worldToScreen(n.x, n.z);
        const isSel = sel?.kind === 'elevationNode' && sel.scope === scope && sel.index === idx;
        ctx.save();
        ctx.strokeStyle = n.deltaY >= 0 ? 'rgba(249, 115, 22, 0.5)' : 'rgba(56, 189, 248, 0.5)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = isSel ? 2 : 1.2;
        ctx.beginPath();
        ctx.arc(sp.sx, sp.sy, n.radius * this.zoom, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        drawDot(n.x, n.z, n.deltaY >= 0 ? '#f97316' : '#0ea5e9', 6, isSel);
      });
    };
    drawElevationPins('course', this.course.elevationNodes);
    drawElevationPins('hole', h.elevationNodes);
    drawElevationPins('green', h.green.elevationNodes);

    if (h.fairwayContours) {
      h.fairwayContours.forEach((poly, pi) => {
        poly.forEach((vp, vi) =>
          drawDot(vp.x, vp.z, '#67e8f9', 4, sel?.kind === 'fairwayContour' && sel.polyIndex === pi && sel.pointIndex === vi)
        );
        const c = getPolyCenter(poly);
        drawDot(c.x, c.z, '#06b6d4', 5.5, sel?.kind === 'fairwayContour' && sel.polyIndex === pi && sel.pointIndex === undefined);
      });
    }
    h.fairwayPath.forEach((fp, i) =>
      drawDot(fp.x, fp.z, '#a3e635', 6, sel?.kind === 'fairway' && sel.index === i)
    );
    if (sel?.kind === 'teeMen' || sel?.kind === 'teeWomen') {
      const tee = h[sel.kind];
      const screen = this.worldToScreen(tee.x, tee.z);
      ctx.beginPath();
      ctx.ellipse(screen.sx, screen.sy, (tee.rx ?? 4.8) * this.zoom, (tee.rz ?? 3.6) * this.zoom, 0, 0, 2 * Math.PI);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    drawDot(h.teeMen.x, h.teeMen.z, '#facc15', 7, sel?.kind === 'teeMen');
    drawDot(h.teeWomen.x, h.teeWomen.z, '#f87171', 7, sel?.kind === 'teeWomen');
    if (h.green.contour) {
      h.green.contour.forEach((gp, gi) =>
        drawDot(gp.x, gp.z, '#bbf7d0', 4.5, sel?.kind === 'green' && sel.pointIndex === gi)
      );
    }
    drawDot(h.green.x, h.green.z, '#22c55e', 6, sel?.kind === 'green' && sel.pointIndex === undefined);
    const pin = getPinPosition(h);
    drawDot(pin.x, pin.z, '#ef4444', 5, sel?.kind === 'pin');

    h.bunkers.forEach((b, bi) => {
      const pts = ensureContour(b);
      pts.forEach((p, pi) =>
        drawDot(p.x, p.z, '#fef08a', 4.5, sel?.kind === 'bunker' && sel.index === bi && sel.pointIndex === pi)
      );
      drawDot(b.x, b.z, '#f59e0b', 5.5, sel?.kind === 'bunker' && sel.index === bi && sel.pointIndex === undefined);
    });

    h.water.forEach((w, wi) => {
      const pts = ensureContour(w);
      pts.forEach((p, pi) =>
        drawDot(p.x, p.z, '#93c5fd', 4.5, sel?.kind === 'water' && sel.index === wi && sel.pointIndex === pi)
      );
      drawDot(w.x, w.z, '#38bdf8', 5.5, sel?.kind === 'water' && sel.index === wi && sel.pointIndex === undefined);
    });

    h.trees.forEach((t, ti) =>
      drawDot(t.x, t.z, '#86efac', 4.5, sel?.kind === 'tree' && sel.index === ti)
    );
  }

  private populateFeatureSelector(): void {
    const h = this.hole;
    const env = this.course.environment;
    const hole: Feature[] = [
      { label: 'Back tee', selection: { kind: 'teeMen' }, center: h.teeMen },
      { label: 'Forward tee', selection: { kind: 'teeWomen' }, center: h.teeWomen },
      { label: 'Green', selection: { kind: 'green' }, center: h.green },
      { label: 'Pin', selection: { kind: 'pin' }, center: getPinPosition(h) },
    ];
    h.fairwayContours?.forEach((poly, polyIndex) => hole.push({ label: `Fairway area ${polyIndex + 1}`,
      selection: { kind: 'fairwayContour', polyIndex }, center: getPolyCenter(poly) }));
    h.fairwayPath.forEach((center, index) => hole.push({ label: `Fairway node ${index + 1}`,
      selection: { kind: 'fairway', index }, center }));
    h.bunkers.forEach((center, index) => hole.push({ label: `Bunker ${index + 1}`, selection: { kind: 'bunker', index }, center }));
    h.water.forEach((center, index) => hole.push({ label: `Water ${index + 1}`, selection: { kind: 'water', index }, center }));
    h.obStrips?.forEach((center, index) => hole.push({ label: `OB strip ${index + 1}`, selection: { kind: 'obStrip', index }, center }));
    h.trees.forEach((center, index) => hole.push({ label: `${center.kind === 'bush' ? 'Bush' : 'Tree'} ${index + 1}`,
      selection: { kind: 'tree', index }, center }));

    const course: Feature[] = [];
    this.course.environment?.paths?.forEach((path, index) => course.push({
      label: 'Weg ' + (index + 1), selection: { kind: 'path', index }, center: getPolyCenter(path.points)
    }));
    this.course.sharedZones?.forEach((zone, index) => course.push({
      label: zone.id, selection: { kind: 'sharedZone', index }, center: getPolyCenter(zone.contour)
    }));
    this.course.structures?.forEach((center, index) => course.push({
      label: center.id ?? center.kind, selection: { kind: 'structure', index }, center
    }));
    this.course.trees?.forEach((center, index) => course.push({
      label: `Course vegetation ${index + 1}`, selection: { kind: 'courseTree', index }, center
    }));
    for (const [kind, label] of [['raceTrack', 'Inner track'], ['outerTrack', 'Outer track'],
      ['parkOuterOval', 'Park boundary'], ['perimeterTrees', 'Perimeter trees']] as const) {
      const shape = env?.[kind];
      if (shape) course.push({ label, selection: { kind }, center: { x: shape.centerX, z: shape.centerZ } });
    }
    if (env?.referenceOverlays?.length) {
      course.push({ label: 'Reference alignment', selection: { kind: 'reference' }, center: { x: this.camX, z: this.camZ } });
    }
    env?.coastline?.landPolygons.forEach((poly, polyIndex) => course.push({ label: `Coastline ${polyIndex + 1}`,
      selection: { kind: 'coastline', polyIndex }, center: getPolyCenter(poly) }));
    env?.coastline?.beachContours?.forEach((poly, polyIndex) => course.push({ label: `Beach ${polyIndex + 1}`,
      selection: { kind: 'coastline', polyIndex, beach: true }, center: getPolyCenter(poly) }));
    const elevation: Feature[] = [];
    for (const [scope, list] of [['course', this.course.elevationNodes], ['hole', h.elevationNodes],
      ['green', h.green.elevationNodes]] as const) {
      list?.forEach((center, index) => elevation.push({ label: `${scope} height pin ${index + 1}`,
        selection: { kind: 'elevationNode', scope, index }, center }));
    }

    this.features.clear();
    this.featureSelect.replaceChildren(new Option('Select…', ''));
    for (const [label, group] of [[`Hole ${h.number}`, hole], ['Course', course], ['Elevation', elevation]] as const) {
      if (!group.length) continue;
      const options = document.createElement('optgroup');
      options.label = label;
      for (const entry of group) {
        const key = featureKey(entry.selection);
        this.features.set(key, entry);
        options.append(new Option(entry.label, key));
      }
      this.featureSelect.add(options);
    }
    const key = featureKey(this.selection);
    this.featureSelect.value = this.features.has(key) ? key : '';
    document.querySelector<HTMLButtonElement>('#btn-focus-feature')!.disabled = !this.featureSelect.value;
  }

  private renderInspector(): void {
    this.populateFeatureSelector();
    const sel = this.selection;
    const h = this.hole;
    this.structureSelect.replaceChildren(new Option('Select…', ''));
    (this.course.structures ?? []).forEach((item, i) => this.structureSelect.add(new Option(item.id ?? item.kind, String(i))));
    this.structureSelect.value = sel?.kind === 'structure' ? String(sel.index) : '';
    this.roughSelect.replaceChildren(new Option('Select…', ''));
    (this.course.sharedZones ?? []).forEach((zone, i) => {
      if (
        zone.surface !== 'deep_rough' &&
        zone.surface !== 'ob' &&
        zone.surface !== 'forest' &&
        zone.surface !== 'driving_range'
      ) return;
      this.roughSelect.add(new Option(zone.surface === 'driving_range' ? `Range: ${zone.id}` : zone.id, String(i)));
    });
    if (sel?.kind === 'sharedZone') this.roughSelect.value = String(sel.index);
    this.inspectorEl.innerHTML = '';
    if (!sel) {
      this.inspectorEl.innerHTML = '<h2>No Selection</h2><p>Click a tee, fairway, height pin, bunker, green, coast point, or tree on the map.</p>';
      return;
    }

    const title = document.createElement('h2');
    this.inspectorEl.appendChild(title);

    const addNumber = (label: string, value: number, step: number, onChange: (v: number) => void) => {
      const row = document.createElement('label');
      row.className = 'field';
      row.innerHTML = `<span>${label}</span>`;
      const input = document.createElement('input');
      input.type = 'number';
      input.step = String(step);
      input.value = String(value);
      input.addEventListener('change', () => {
        if (!Number.isFinite(input.valueAsNumber)) { input.value = String(value); return; }
        onChange(input.valueAsNumber);
        this.sync3DAndUI('Updated parameter');
      });
      row.appendChild(input);
      this.inspectorEl.appendChild(row);
    };

    const addPosition = (point: Vec2, label = '', onChange?: (axis: keyof Vec2, distance: number) => void) => {
      for (const axis of ['x', 'z'] as const) {
        addNumber(`${label}${axis.toUpperCase()} (m)`, point[axis], .1, value => {
          const distance = value - point[axis];
          point[axis] = value;
          onChange?.(axis, distance);
        });
      }
    };
    const addContourControls = (points: Vec2[], selection: VertexSelection, changed: () => void, closed = true) => {
      const row = document.createElement('label');
      row.className = 'field';
      row.append('Vertex');
      const picker = document.createElement('select');
      picker.setAttribute('aria-label', 'Contour vertex');
      picker.add(new Option('Whole feature', ''));
      points.forEach((_, i) => picker.add(new Option(String(i + 1), String(i))));
      picker.value = selection.pointIndex === undefined ? '' : String(selection.pointIndex);
      picker.addEventListener('change', () => {
        selection.pointIndex = picker.value === '' ? undefined : Number(picker.value);
        this.renderInspector();
        this.drawMap();
      });
      row.append(picker);
      this.inspectorEl.appendChild(row);
      const vertex = selection.pointIndex === undefined ? undefined : points[selection.pointIndex];
      if (vertex) addPosition(vertex, 'Vertex ', changed);
      const buttons = document.createElement('div');
      buttons.className = 'btn-row';
      const insert = document.createElement('button');
      insert.textContent = 'Insert vertex';
      insert.disabled = points.length < 2;
      insert.onclick = () => {
        const index = Math.min(selection.pointIndex ?? 0, points.length - (closed ? 1 : 2));
        const first = points[index], second = points[(index + 1) % points.length];
        points.splice(index + 1, 0, { x: (first.x + second.x) / 2, z: (first.z + second.z) / 2 });
        selection.pointIndex = index + 1;
        changed();
        this.sync3DAndUI('Inserted vertex');
      };
      const remove = document.createElement('button');
      remove.textContent = 'Remove vertex';
      remove.disabled = !vertex || points.length <= (closed ? 3 : 2);
      remove.onclick = () => {
        points.splice(selection.pointIndex!, 1);
        selection.pointIndex = undefined;
        changed();
        this.sync3DAndUI('Removed vertex');
      };
      buttons.append(insert, remove);
      this.inspectorEl.appendChild(buttons);
    };
    const addPolygonPosition = (points: Vec2[], changed: () => void) => {
      addPosition(getPolyCenter(points), 'Center ', (axis, distance) => {
        movePointGroup(points, axis, distance);
        changed();
      });
    };
    const addZonePosition = (zone: BunkerZone | WaterZone | GreenSpec) => {
      addPosition(zone, 'Center ', (axis, distance) => {
        if (zone.contour) {
          movePointGroup(zone.contour, axis, distance);
          invalidateContourCache(zone.contour);
        }
        if ('elevationNodes' in zone) movePointGroup(zone.elevationNodes ?? [], axis, distance);
      });
    };

    if (sel.kind === 'raceTrack' || sel.kind === 'outerTrack') {
      const track = this.course.environment?.[sel.kind];
      if (!track) return;
      title.textContent = sel.kind === 'raceTrack' ? 'Inner Race Track' : 'Outer Race Track';
      addNumber('Center X (m)', track.centerX, 1, v => { track.centerX = v; });
      addNumber('Center Z (m)', track.centerZ, 1, v => { track.centerZ = v; });
      addNumber('Straight half-length (m)', track.straightHalfLen, 1, v => { track.straightHalfLen = Math.max(0, v); });
      addNumber('Curve radius (m)', track.radius, 1, v => { track.radius = Math.max(track.halfWidth + 1, v); });
      addNumber('Track half-width (m)', track.halfWidth, .25, v => { track.halfWidth = Math.max(.25, Math.min(track.radius - .25, v)); });
      const outerTrack = this.course.environment?.outerTrack;
      if (sel.kind === 'outerTrack' && outerTrack) {
        const stretchPercent = Math.round((outerTrack.eastCurveScale ?? 1) * 10000) / 100;
        addNumber('East curve stretch (%)', stretchPercent, 1, value => {
          outerTrack.eastCurveScale = Math.max(50, Math.min(175, value)) / 100;
        });
      }
    } else if (sel.kind === 'structure' && this.course.structures?.[sel.index]) {
      const item = this.course.structures[sel.index];
      title.textContent = item.id ?? item.kind;
      addPosition(item, '', (axis, distance) => movePointGroup(item.points ?? [], axis, distance));
      if (item.points?.length) addContourControls(item.points, sel, () => {}, false);
      if (item.kind === 'abschlaghaus_arc') {
        addNumber('Arc radius (m)', item.radius ?? 64, .5, value => { item.radius = Math.max(1, value); });
      }
      if (item.kind === 'clubhouse' || item.kind === 'lodge') {
        addNumber('Width (m)', item.width ?? (item.kind === 'lodge' ? 46 : 16), .5, value => { item.width = Math.max(1, value); });
        addNumber('Depth (m)', item.depth ?? (item.kind === 'lodge' ? 22 : 38), .5, value => { item.depth = Math.max(1, value); });
        addNumber('Height (m)', item.height ?? 9, .5, value => { item.height = Math.max(1, value); });
      }
      if (item.kind !== 'seawall' && item.kind !== 'practice_flag' && item.kind !== 'abschlaghaus_arc') {
        const yaw = item.yaw ?? (item.kind === 'greenkeeper' ? .28 : 0);
        addNumber('Rotation (degrees)', Math.round(yaw * 1800 / Math.PI) / 10, 1, v => { item.yaw = v * Math.PI / 180; });
      }
    } else if (sel.kind === 'obStrip' && h.obStrips?.[sel.index]) {
      const area = h.obStrips[sel.index];
      title.textContent = `OB strip ${sel.index + 1}`;
      addPosition(area);
      addNumber('Half width (m)', area.rx, .5, value => { area.rx = Math.max(.25, value); });
      addNumber('Half depth (m)', area.rz, .5, value => { area.rz = Math.max(.25, value); });
    } else if (sel.kind === 'parkOuterOval' || sel.kind === 'perimeterTrees') {
      const shape = this.course.environment?.[sel.kind];
      if (!shape) return;
      title.textContent = sel.kind === 'parkOuterOval' ? 'Park boundary' : 'Perimeter trees';
      addNumber('Center X (m)', shape.centerX, .5, value => { shape.centerX = value; });
      addNumber('Center Z (m)', shape.centerZ, .5, value => { shape.centerZ = value; });
      addNumber('Straight half-length (m)', shape.straightHalfLen, 1, value => { shape.straightHalfLen = Math.max(0, value); });
      if ('radius' in shape) {
        addNumber('Radius (m)', shape.radius, .5, value => { shape.radius = Math.max(1, value); });
      } else {
        addNumber('Inner radius (m)', shape.radiusMin, .5, value => { shape.radiusMin = Math.max(1, Math.min(value, shape.radiusMax)); });
        addNumber('Outer radius (m)', shape.radiusMax, .5, value => { shape.radiusMax = Math.max(shape.radiusMin, value); });
        addNumber('Tree count', shape.count, 1, value => { shape.count = Math.max(0, Math.min(1000, Math.round(value))); });
      }
    } else if (sel.kind === 'reference') {
      title.textContent = 'Reference alignment';
      const overlay = this.course.environment?.referenceOverlays?.find(entry => entry.id === this.overlayId);
      if (!overlay) {
        this.inspectorEl.append('Choose a reference image above the map.');
        return;
      }
      addNumber('Origin X (m)', overlay.originX, .5, value => { overlay.originX = value; });
      addNumber('Origin Z (m)', overlay.originZ, .5, value => { overlay.originZ = value; });
      addNumber('Scale X', overlay.scaleX, .005, value => { overlay.scaleX = Math.max(.001, value); });
      addNumber('Scale Z', overlay.scaleZ, .005, value => { overlay.scaleZ = Math.max(.001, value); });
      addNumber('Rotation (degrees)', overlay.rotationRad * 180 / Math.PI, .1, value => { overlay.rotationRad = value * Math.PI / 180; });
    } else if (sel.kind === 'path' && this.course.environment?.paths) {
      const paths = this.course.environment.paths;
      const path = paths[sel.index];
      title.textContent = 'Weg ' + (sel.index + 1) + (path.width >= 6 ? ' · Asphalt' : ' · Kies');
      addNumber('Breite (m)', path.width, .25, value => { path.width = Math.max(1, Math.min(20, value)); });
      addPolygonPosition(path.points, () => {});
      addContourControls(path.points, sel, () => {}, false);
      const remove = document.createElement('button');
      remove.textContent = 'Weg löschen';
      remove.onclick = () => {
        paths.splice(sel.index, 1);
        this.selection = null;
        this.sync3DAndUI('Weg gelöscht');
      };
      this.inspectorEl.appendChild(remove);
    } else if (sel.kind === 'sharedZone' && this.course.sharedZones?.[sel.index]) {
      const sz = this.course.sharedZones[sel.index];
      title.textContent = `${sz.surface === 'forest' ? 'Wald (Kulisse)' : sz.woodland ? 'Wald (Aus)' : sz.surface === 'deep_rough' ? 'Deep Rough (OB)' : sz.surface} (${sz.contour.length} pts)`;
      const surfRow = document.createElement('label');
      surfRow.className = 'field';
      surfRow.innerHTML = '<span>Surface</span>';
      const surfSel = document.createElement('select');
      surfSel.innerHTML =
        '<option value="forest">Wald (Kulisse)</option><option value="woodland">Wald (Aus)</option><option value="deep_rough">Deep Rough (OB)</option><option value="ob">OB</option><option value="water">Water</option><option value="green">Green</option><option value="fairway">Fairway</option><option value="driving_range">Driving Range</option><option value="bunker">Bunker</option>';
      surfSel.value = sz.woodland ? 'woodland' : sz.surface;
      surfSel.addEventListener('change', () => {
        if (surfSel.value === 'woodland') {
          sz.surface = 'deep_rough';
          sz.woodland = true;
        } else {
          delete sz.woodland;
          sz.surface = surfSel.value as typeof sz.surface;
        }
        this.sync3DAndUI('Updated zone surface');
      });
      surfRow.appendChild(surfSel);
      this.inspectorEl.appendChild(surfRow);

      const changed = () => invalidateContourCache(sz.contour);
      addPolygonPosition(sz.contour, changed);
      addContourControls(sz.contour, sel, changed);
      if (sz.surface === 'water') addNumber('Depth (m)', sz.depth ?? .35, .05, value => { sz.depth = Math.max(.15, value); });

      const scalePoly = (factor: number) => {
        const c = getPolyCenter(sz.contour);
        for (const p of sz.contour) {
          p.x = Number((c.x + (p.x - c.x) * factor).toFixed(1));
          p.z = Number((c.z + (p.z - c.z) * factor).toFixed(1));
        }
        invalidateContourCache(sz.contour);
        this.sync3DAndUI('Resized zone');
      };

      const row = document.createElement('div');
      row.className = 'btn-row';
      const shrinkBtn = document.createElement('button');
      shrinkBtn.textContent = '-10% Size';
      shrinkBtn.addEventListener('click', () => scalePoly(0.9));
      const growBtn = document.createElement('button');
      growBtn.textContent = '+10% Size';
      growBtn.addEventListener('click', () => scalePoly(1.1));
      const delZone = document.createElement('button');
      delZone.className = 'danger';
      delZone.textContent = 'Delete Zone';
      delZone.addEventListener('click', () => {
        this.course.sharedZones!.splice(sel.index, 1);
        this.selection = null;
        this.sync3DAndUI('Deleted shared zone');
      });
      row.append(shrinkBtn, growBtn, delZone);
      this.inspectorEl.appendChild(row);
    } else if (sel.kind === 'coastline' && this.course.environment?.coastline) {
      const coast = this.course.environment.coastline;
      const poly = (sel.beach ? coast.beachContours : coast.landPolygons)?.[sel.polyIndex];
      title.textContent = sel.beach ? 'Beach contour' : 'Coastline contour';
      if (!sel.beach) {
        addNumber('Sea level (m)', coast.seaLevelY, .5, v => {
          coast.seaLevelY = v;
          invalidateCoastlineCache(coast);
        });
        addNumber('Cliff height (m)', coast.cliffHeightM, 1, v => { coast.cliffHeightM = Math.max(1, v); });
        addNumber('Cliff blend (m)', coast.cliffTransitionM, 1, v => { coast.cliffTransitionM = Math.max(6, v); });
      }
      if (poly) {
        const changed = () => {
          invalidateContourCache(poly);
          invalidateCoastlineCache(coast);
        };
        addPolygonPosition(poly, changed);
        addContourControls(poly, sel, changed);
      }
    } else if (sel.kind === 'elevationNode') {
      const list = this.getElevationList(sel.scope);
      const node = list[sel.index];
      if (node) {
        title.textContent = `Height Pin (${sel.scope} #${sel.index + 1})`;
        addPosition(node);
        addNumber('Höhe ± (m)', node.deltaY, sel.scope === 'green' ? 0.01 : 0.1, (v) => (node.deltaY = v));
        addNumber('Radius (m)', node.radius, 2, (v) => (node.radius = Math.max(2, v)));
        const shapeRow = document.createElement('label');
        shapeRow.className = 'field';
        shapeRow.innerHTML = '<span>Shape</span>';
        const shapeSel = document.createElement('select');
        shapeSel.innerHTML = '<option value="smooth">Smooth</option><option value="plateau">Plateau</option><option value="ridge">Ridge</option>';
        shapeSel.value = node.shape ?? 'smooth';
        shapeSel.addEventListener('change', () => {
          node.shape = shapeSel.value as 'smooth' | 'plateau' | 'ridge';
          this.sync3DAndUI('Updated height shape');
        });
        shapeRow.appendChild(shapeSel);
        this.inspectorEl.appendChild(shapeRow);
        addNumber('Aspect', node.aspect ?? 1, 0.2, (v) => (node.aspect = Math.max(0.3, v)));
        addNumber('Rotation (rad)', node.rotation ?? 0, 0.1, (v) => (node.rotation = v));
        const delBtn = document.createElement('button');
        delBtn.className = 'danger';
        delBtn.textContent = 'Delete Pin';
        delBtn.addEventListener('click', () => {
          list.splice(sel.index, 1);
          this.selection = null;
          this.sync3DAndUI('Deleted elevation pin');
        });
        this.inspectorEl.appendChild(delBtn);
      }
    } else if (sel.kind === 'green') {
      title.textContent = h.green.contour
        ? `Hole ${h.number} Green (${h.green.contour.length} pts)`
        : `Hole ${h.number} Green`;
      addZonePosition(h.green);
      const reading = document.createElement('strong');
      reading.textContent = 'Fahne · ' + this.measurement(getPinPosition(h));
      this.inspectorEl.appendChild(reading);
      if (this.course.heightmap && h.green.terrainWeight === undefined) {
        const grade = document.createElement('button');
        grade.textContent = 'Grün glätten und Höhe bearbeiten';
        grade.onclick = () => {
          h.green.terrainWeight = .04;
          h.green.elevation = .1;
          this.sync3DAndUI('Grün geglättet');
        };
        this.inspectorEl.appendChild(grade);
      } else {
        addNumber('Anhebung (m)', h.green.elevation, .01, v => h.green.elevation = v);
        if (this.course.heightmap) {
          addNumber('Restrelief (%)', Number((100 * h.green.terrainWeight!).toFixed(2)), 1,
            v => h.green.terrainWeight = Math.max(0, Math.min(1, v / 100)));
          const tip = document.createElement('small');
          tip.textContent = '0 % ergibt eine geneigte Ebene, 100 % erhält das Gelände. Höhenpunkte wirken zusätzlich.';
          this.inspectorEl.appendChild(tip);
        }
      }
      addNumber('Radius X (m)', h.green.rx, 0.5, (v) => (h.green.rx = Math.max(4, v)));
      addNumber('Radius Z (m)', h.green.rz, 0.5, (v) => (h.green.rz = Math.max(4, v)));
      addNumber('Anstieg Ost (%)', Number((100 * h.green.slopeX).toFixed(3)), .1, v => h.green.slopeX = v / 100);
      addNumber('Anstieg Süd (%)', Number((100 * h.green.slopeZ).toFixed(3)), .1, v => h.green.slopeZ = v / 100);
      const row = document.createElement('div');
      row.className = 'btn-row';
      if (!h.green.contour) {
        const makeCustom = document.createElement('button');
        makeCustom.textContent = 'Enable Custom Shape';
        makeCustom.addEventListener('click', () => {
          ensureZoneContour(h.green);
          this.sync3DAndUI('Enabled green contour');
        });
        row.appendChild(makeCustom);
      } else {
        const points = h.green.contour;
        addContourControls(points, sel, () => {
          invalidateContourCache(points);
          updateBoundsFromContour(h.green);
        });
      }
      this.inspectorEl.appendChild(row);
    } else if (sel.kind === 'fairwayContour' && h.fairwayContours) {
      const poly = h.fairwayContours[sel.polyIndex];
      title.textContent = `Fairway-Fläche #${sel.polyIndex + 1} (${poly?.length ?? 0} Pkt.)`;
      if (poly) {
        const changed = () => invalidateContourCache(poly);
        addPolygonPosition(poly, changed);
        addContourControls(poly, sel, changed);
        const row = document.createElement('div');
        row.className = 'btn-row';
        const delPoly = document.createElement('button');
        delPoly.className = 'danger';
        delPoly.textContent = h.fairwayContours.length > 1 ? 'Fairway-Fläche löschen' : 'Auf Spine zurücksetzen';
        delPoly.addEventListener('click', () => {
          if (!h.fairwayContours) return;
          if (h.fairwayContours.length > 1) {
            h.fairwayContours.splice(sel.polyIndex, 1);
            this.selection = { kind: 'fairwayContour', polyIndex: Math.max(0, sel.polyIndex - 1) };
            this.sync3DAndUI(`Deleted fairway area #${sel.polyIndex + 1}`);
          } else {
            h.fairwayContours = undefined;
            this.selection = null;
            this.sync3DAndUI('Reset fairway to spine path');
          }
        });
        row.appendChild(delPoly);
        this.inspectorEl.appendChild(row);
      }
    } else if (sel.kind === 'fairway') {
      const fp = h.fairwayPath[sel.index];
      title.textContent = `Fairway Node #${sel.index + 1}`;
      addNumber('Half Width (m)', fp.halfWidth, 0.5, (v) => (fp.halfWidth = Math.max(4, v)));
      addNumber('X (m)', fp.x, 1, (v) => (fp.x = v));
      addNumber('Z (m)', fp.z, 1, (v) => (fp.z = v));
    } else if (sel.kind === 'bunker') {
      const b = h.bunkers[sel.index];
      const pts = ensureContour(b);
      title.textContent = `Bunker #${sel.index + 1} (${pts.length} pts)`;
      addZonePosition(b);
      addContourControls(pts, sel, () => {
        invalidateContourCache(pts);
        updateBoundsFromContour(b);
      });
      addNumber('Depth', b.depth ?? 0.72, 0.05, (v) => (b.depth = Math.max(0.1, v)));
      const row = document.createElement('div');
      row.className = 'btn-row';
      const delZone = document.createElement('button');
      delZone.className = 'danger';
      delZone.textContent = 'Delete Bunker';
      delZone.addEventListener('click', () => {
        h.bunkers.splice(sel.index, 1);
        this.selection = null;
        this.sync3DAndUI('Deleted bunker');
      });
      row.append(delZone);
      this.inspectorEl.appendChild(row);
    } else if (sel.kind === 'water') {
      const w = h.water[sel.index];
      const pts = ensureContour(w);
      title.textContent = `Water Hazard #${sel.index + 1} (${pts.length} pts)`;
      addZonePosition(w);
      addContourControls(pts, sel, () => {
        invalidateContourCache(pts);
        updateBoundsFromContour(w);
      });
      addNumber('Depth', w.depth ?? 0.35, 0.05, (v) => (w.depth = Math.max(0.1, v)));
      const delZone = document.createElement('button');
      delZone.className = 'danger';
      delZone.textContent = 'Delete Water';
      delZone.addEventListener('click', () => {
        h.water.splice(sel.index, 1);
        this.selection = null;
        this.sync3DAndUI('Deleted water hazard');
      });
      this.inspectorEl.appendChild(delZone);
    } else if (sel.kind === 'tree' || sel.kind === 'courseTree') {
      const list = sel.kind === 'courseTree' ? (this.course.trees ?? []) : h.trees;
      const t = list[sel.index];
      if (t) {
        title.textContent = `${t.kind === 'bush' ? 'Bush' : 'Tree'} #${sel.index + 1}`;
        addPosition(t);
        const kindRow = document.createElement('label');
        kindRow.className = 'field';
        kindRow.innerHTML = '<span>Kind</span>';
        const kindSel = document.createElement('select');
        kindSel.innerHTML =
          '<option value="deciduous">Deciduous</option><option value="pine">Pine</option><option value="cypress">Cypress</option><option value="poplar">Poplar</option><option value="bush">Bush</option>';
        kindSel.value = t.kind ?? 'deciduous';
        kindSel.addEventListener('change', () => {
          t.kind = kindSel.value as 'deciduous' | 'pine' | 'cypress' | 'poplar' | 'bush';
          this.sync3DAndUI('Updated vegetation kind');
        });
        kindRow.appendChild(kindSel);
        this.inspectorEl.appendChild(kindRow);
        addNumber('Scale', t.scale ?? 1, 0.05, (v) => (t.scale = Math.max(0.35, v)));
        const delBtn = document.createElement('button');
        delBtn.className = 'danger';
        delBtn.textContent = t.kind === 'bush' ? 'Delete Bush' : 'Delete Tree';
        delBtn.addEventListener('click', () => {
          list.splice(sel.index, 1);
          this.selection = null;
          this.sync3DAndUI('Deleted vegetation');
        });
        this.inspectorEl.appendChild(delBtn);
      }
    } else if (sel.kind === 'teeMen' || sel.kind === 'teeWomen' || sel.kind === 'pin') {
      title.textContent = sel.kind === 'pin' ? 'Hole Pin' : sel.kind === 'teeMen' ? 'Men Tee' : 'Women Tee';
      const pt = sel.kind === 'pin' ? getPinPosition(h) : sel.kind === 'teeMen' ? h.teeMen : h.teeWomen;
      addPosition(pt, '', axis => {
        if (sel.kind === 'pin') h.green.pinOffset[axis] = pt[axis] - h.green[axis];
      });
      if (sel.kind !== 'pin') {
        const tee = h[sel.kind];
        addNumber('Radius X (m)', tee.rx ?? 4.8, .25, value => { tee.rx = Math.max(.5, value); });
        addNumber('Radius Z (m)', tee.rz ?? 3.6, .25, value => { tee.rz = Math.max(.5, value); });
      }
    }
  }

  private handleResize(): void {
    const mw = this.mapCanvas.clientWidth || 800;
    const mh = this.mapCanvas.clientHeight || 600;
    this.mapCanvas.width = mw;
    this.mapCanvas.height = mh;
    this.drawMap();

    const pw = this.previewCanvas.clientWidth || 380;
    const ph = this.previewCanvas.clientHeight || 240;
    this.camera.aspect = pw / ph;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(pw, ph, false);
    this.previewDirty = true;
  }

  private lastPreviewFocus: Vec2 | null = null;
  private loop = (): void => {
    requestAnimationFrame(this.loop);
    const g = this.previewFocus ?? this.hole.green;
    if (g !== this.lastPreviewFocus) {
      this.lastPreviewFocus = g;
      this.previewDirty = true;
    }
    if (!this.previewDirty) return;
    this.previewDirty = false;
    const focusY = sampleMacroTerrainHeight(g.x, g.z);
    this.camera.position.set(
      g.x + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
      focusY + Math.sin(this.orbitPitch) * this.orbitDist,
      g.z + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist
    );
    this.camera.lookAt(g.x, focusY, g.z);
    this.renderer.render(this.scene, this.camera);
  };
}

new CourseEditorApp();
