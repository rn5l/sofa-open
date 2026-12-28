import * as THREE from 'three';
import { WoodlandGrid } from './SummerWood';
import { neighbourhood } from './Neighbourhood';
import {
  buildCoastalVillaBatch,
  buildTennisCourtsBatch,
  coastalPier,
  coastalSeaRock,
  dortmundGrandstand,
  morsumBrickBridge,
  morsumClubhouse,
  morsumFlowerBed,
  PaintedParts,
  syltClubhouse,
  syltHangar,
  syltLighthouse,
  syltShelter
} from './CourseArchitecture';
import { buildCoursePaths } from './PathNetwork';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import {
  getActiveCourse,
  getActiveHoles,
  getOvalPoint,
  getPinPosition,
  getTeePosition,
  ovalNormalizedRadius,
  pointInPolygon,
  pondWaterLevel,
  RACE_TRACK,
  sampleMacroTerrainHeight,
  sampleOrganicContour,
  type CourseBounds,
  type GameQuality,
  type HoleDefinition,
  type StructureEntity,
  type TeeBox,
  type TeeBoxCategory,
  type TreeCollider,
  type Vec2
} from '@golf2/golf-core';
import { STYLE_PACKS, type StylePackDefinition } from '../packs/stylePacks';
import { getGrassNormalMap, getGrassRoughnessMap } from './ProceduralPBRTextures';
import {
  arePackTreesLoaded,
  buildDistantTreelineSilhouettes,
  buildSkyCloudsGroup,
  buildThemedTreesGroup,
  createDeepRoughTuftGeo,
  preloadPackTreeAssets,
  type TreeInstanceInput
} from './SceneryAssets';

interface SplatBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface SdfPolygon {
  pts: Vec2[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function buildSdfPolygon(
  x: number,
  z: number,
  rx: number,
  rz: number,
  rot: number,
  contour?: Vec2[]
): SdfPolygon {
  const pts: Vec2[] = [];
  if (contour && contour.length >= 3) {
    pts.push(...sampleOrganicContour(contour, 6));
  } else {
    const segs = 40;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const lx = Math.cos(a) * rx;
      const lz = Math.sin(a) * rz;
      pts.push({ x: x + lx * c - lz * s, z: z + lx * s + lz * c });
    }
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const pt of pts) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.z < minZ) minZ = pt.z;
    if (pt.z > maxZ) maxZ = pt.z;
  }
  return { pts, minX, maxX, minZ, maxZ };
}

function sdPolygonMeters(px: number, pz: number, poly: SdfPolygon, cullMargin: number): number {
  if (
    px < poly.minX - cullMargin ||
    px > poly.maxX + cullMargin ||
    pz < poly.minZ - cullMargin ||
    pz > poly.maxZ + cullMargin
  ) {
    return -cullMargin;
  }
  const pts = poly.pts;
  const n = pts.length;
  let minDistSq = Infinity;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = pts[j].x;
    const az = pts[j].z;
    const bx = pts[i].x;
    const bz = pts[i].z;

    if ((az > pz) !== (bz > pz) && px < ((bx - ax) * (pz - az)) / (bz - az) + ax) {
      inside = !inside;
    }

    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz;
    let t = lenSq > 1e-6 ? ((px - ax) * vx + (pz - az) * vz) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const dx = px - (ax + vx * t);
    const dz = pz - (az + vz * t);
    const dSq = dx * dx + dz * dz;
    if (dSq < minDistSq) minDistSq = dSq;
  }
  const dist = Math.sqrt(minDistSq);
  return inside ? dist : -dist;
}

function sampleCatmullRomSpine(
  pts: Array<{ x: number; z: number; halfWidth: number }>,
  stepsPerSeg = 4
): Array<{ x: number; z: number; halfWidth: number }> {
  if (pts.length <= 2) return pts.slice();
  const out: Array<{ x: number; z: number; halfWidth: number }> = [];
  const get = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    for (let s = 0; s < stepsPerSeg; s++) {
      const t = s / stepsPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const catmull = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({
        x: catmull(p0.x, p1.x, p2.x, p3.x),
        z: catmull(p0.z, p1.z, p2.z, p3.z),
        halfWidth: Math.max(4, catmull(p0.halfWidth, p1.halfWidth, p2.halfWidth, p3.halfWidth))
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function buildFairwayPolygon(
  pts: Array<{ x: number; z: number; halfWidth: number }>
): SdfPolygon {
  const spine = sampleCatmullRomSpine(pts, 6);
  const polyPts: Vec2[] = [];
  const n = spine.length;
  const normals: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(n - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    normals.push({ x: -tz / len, z: tx / len });
  }

  // Left boundary forward
  for (let i = 0; i < n; i++) {
    polyPts.push({
      x: spine[i].x + normals[i].x * spine[i].halfWidth,
      z: spine[i].z + normals[i].z * spine[i].halfWidth
    });
  }

  // Rounded cap around end of fairway
  const endPt = spine[n - 1];
  const endN = normals[n - 1];
  const endStartAng = Math.atan2(endN.z, endN.x);
  for (let s = 1; s < 8; s++) {
    const a = endStartAng - (s / 8) * Math.PI;
    polyPts.push({
      x: endPt.x + Math.cos(a) * endPt.halfWidth,
      z: endPt.z + Math.sin(a) * endPt.halfWidth
    });
  }

  // Right boundary backward
  for (let i = n - 1; i >= 0; i--) {
    polyPts.push({
      x: spine[i].x - normals[i].x * spine[i].halfWidth,
      z: spine[i].z - normals[i].z * spine[i].halfWidth
    });
  }

  // Rounded cap around start of fairway
  const startPt = spine[0];
  const startN = normals[0];
  const startAng = Math.atan2(-startN.z, -startN.x);
  for (let s = 1; s < 8; s++) {
    const a = startAng - (s / 8) * Math.PI;
    polyPts.push({
      x: startPt.x + Math.cos(a) * startPt.halfWidth,
      z: startPt.z + Math.sin(a) * startPt.halfWidth
    });
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const pt of polyPts) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.z < minZ) minZ = pt.z;
    if (pt.z > maxZ) maxZ = pt.z;
  }
  return { pts: polyPts, minX, maxX, minZ, maxZ };
}

function buildHoleFairwayPolygons(hole: HoleDefinition): SdfPolygon[] {
  if (hole.fairwayContours && hole.fairwayContours.length > 0) {
    const polys = hole.fairwayContours
      .filter((c) => c.length >= 3)
      .map((c) => buildSdfPolygon(0, 0, 1, 1, 0, c));
    if (polys.length > 0) return polys;
  }
  return [buildFairwayPolygon(hole.fairwayPath)];
}

// Keep the pixel budget roughly fixed and use square world-space texels
// on long holes. Limit the aspect ratio for device texture limits.
function holeResolution(bounds: SplatBounds, side: number) {
  const scale = THREE.MathUtils.clamp(Math.sqrt(
    (bounds.maxX - bounds.minX) / (bounds.maxZ - bounds.minZ)), .5, 2);
  return { width: Math.round(side * scale), height: Math.round(side / scale) };
}

function getCourseWorldBounds(): SplatBounds {
  return getActiveCourse().environment?.bounds ?? {
    minX: -440,
    maxX: 640,
    minZ: -250,
    maxZ: 250
  };
}

function computeContourZoneStats(contour: Vec2[]): { cx: number; cz: number; rx: number; rz: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of contour) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return {
    cx: (minX + maxX) * 0.5,
    cz: (minZ + maxZ) * 0.5,
    rx: Math.max(2, (maxX - minX) * 0.5),
    rz: Math.max(2, (maxZ - minZ) * 0.5)
  };
}

export function buildFocusAxisCoords(
  worldMin: number,
  worldMax: number,
  focusMin: number,
  focusMax: number,
  segments: number,
  focusFraction = 0.68
): Float32Array {
  const coords = new Float32Array(segments + 1);
  const fMin = Math.max(worldMin + 12, focusMin);
  const fMax = Math.min(worldMax - 12, focusMax);

  if (fMax <= fMin + 10 || segments < 12) {
    for (let i = 0; i <= segments; i++) {
      coords[i] = worldMin + ((worldMax - worldMin) * i) / segments;
    }
    coords[0] = worldMin;
    coords[segments] = worldMax;
    return coords;
  }

  const nFocus = Math.max(8, Math.min(segments - 4, Math.round(segments * focusFraction)));
  const nOut = segments - nFocus;
  const leftSpan = Math.max(0, fMin - worldMin);
  const rightSpan = Math.max(0, worldMax - fMax);
  const totalOutSpan = Math.max(1e-6, leftSpan + rightSpan);

  let nLeft = Math.round((nOut * leftSpan) / totalOutSpan);
  let nRight = nOut - nLeft;
  if (nOut >= 8) {
    if (nLeft < 4) {
      nLeft = 4;
      nRight = nOut - nLeft;
    } else if (nRight < 4) {
      nRight = 4;
      nLeft = nOut - nRight;
    }
  }

  for (let i = 0; i < nLeft; i++) {
    coords[i] = worldMin + (leftSpan * i) / Math.max(1, nLeft);
  }
  for (let i = 0; i <= nFocus; i++) {
    coords[nLeft + i] = fMin + ((fMax - fMin) * i) / nFocus;
  }
  for (let i = 1; i <= nRight; i++) {
    coords[nLeft + nFocus + i] = fMax + (rightSpan * i) / Math.max(1, nRight);
  }
  coords[0] = worldMin;
  coords[segments] = worldMax;
  return coords;
}

function findGridSpanIndex(arr: Float32Array, val: number): number {
  const maxIdx = arr.length - 2;
  if (val <= arr[0]) return 0;
  if (val >= arr[maxIdx + 1]) return maxIdx;
  let lo = 0;
  let hi = maxIdx;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (arr[mid] <= val) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function disposeGroupResources(group: THREE.Group): void {
  const disposableGeos = new Set<THREE.BufferGeometry>();
  const disposableMats = new Set<THREE.Material>();
  group.traverse((obj) => {
    const maybeReflector = obj as unknown as { dispose?: () => void; isMesh?: boolean };
    if (typeof maybeReflector.dispose === 'function' && !(obj as THREE.Mesh).isMesh) {
      maybeReflector.dispose();
    }
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      if (typeof maybeReflector.dispose === 'function') {
        maybeReflector.dispose();
      }
      if (mesh.geometry) disposableGeos.add(mesh.geometry);
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m) disposableMats.add(m);
      }
    }
  });
  for (const g of disposableGeos) g.dispose();
  for (const m of disposableMats) {
    const std = m as THREE.MeshStandardMaterial;
    if (std.map && std.map.userData?.ownTexture) std.map.dispose();
    if (std.normalMap && std.normalMap.userData?.ownTexture) std.normalMap.dispose();
    if (std.roughnessMap && std.roughnessMap.userData?.ownTexture) std.roughnessMap.dispose();
    const splatTex = m.userData?.splatTex as THREE.Texture | undefined;
    if (splatTex && splatTex.userData?.ownTexture) splatTex.dispose();
    const deepRoughTex = m.userData?.deepRoughTex as THREE.Texture | undefined;
    if (deepRoughTex && deepRoughTex.userData?.ownTexture) deepRoughTex.dispose();
    const sdfTex = m.userData?.sdfTex as THREE.Texture | undefined;
    if (sdfTex && sdfTex.userData?.ownTexture) sdfTex.dispose();
    m.dispose();
  }
  while (group.children.length > 0) {
    group.remove(group.children[0]);
  }
}

export class CourseBuilder {
  private readonly scene: THREE.Scene;
  private readonly worldGroup = new THREE.Group();
  private readonly backdropGroup = new THREE.Group();
  private readonly backdropTreesGroup = new THREE.Group();
  private readonly activeHoleGroup = new THREE.Group();
  private readonly activeTreesGroup = new THREE.Group();
  private readonly cloudsGroup = new THREE.Group();
  private activeHole: HoleDefinition | null = null;
  private teeCategory: TeeBoxCategory = 'men';
  private quality: GameQuality = 'high';
  private theme: StylePackDefinition;
  private sunDirection = new THREE.Vector3(240, 110, -110).normalize();
  private lastBackdropTrees: TreeInstanceInput[] = [];
  private lastActiveTrees: TreeInstanceInput[] = [];
  private lastNearActiveTrees: TreeInstanceInput[] = [];
  private lastFarActiveTrees: TreeInstanceInput[] = [];
  private grassTileMeshes: Array<{ mesh: THREE.InstancedMesh; cx: number; cz: number }> = [];
  private collidableTrees: TreeCollider[] = [];
  private treeLoadToken = 0;
  private pendingTreeLoadPromise: Promise<void> | null = null;
  private onAssetsReady?: () => void;
  private lastFlagUpdateSec = -1;

  private flagClothMesh: THREE.Mesh | null = null;
  private activeTeeBag: THREE.Group | null = null;
  private greenGridMesh: THREE.Group | null = null;
  private greenGridVisible = false;
  private roughCache?: { course: ReturnType<typeof getActiveCourse>; texture: THREE.DataTexture };
  private coastalSlopeCache?: {
    course: ReturnType<typeof getActiveCourse>;
    texture: THREE.DataTexture;
    minY: number;
    spanY: number;
  };
  private readonly renderer?: THREE.WebGLRenderer;
  private worldAlbedoCache?: {
    course: ReturnType<typeof getActiveCourse>;
    themeId: string;
    quality: GameQuality;
    target: THREE.WebGLRenderTarget;
  };
  private activeAlbedoTarget?: THREE.WebGLRenderTarget;
  private sparkleWaterUniforms: Array<{ uTime: { value: number } }> = [];
  private terrainGrid: {
    xs: Float32Array;
    zs: Float32Array;
    ys: Float32Array;
    cols: number;
    rows: number;
  } | null = null;

  constructor(
    scene: THREE.Scene,
    initialTheme: StylePackDefinition = STYLE_PACKS['golden-hour'],
    renderer?: THREE.WebGLRenderer
  ) {
    this.scene = scene;
    this.theme = initialTheme;
    this.renderer = renderer;
    this.sunDirection.set(...this.theme.lighting.sunPos).normalize();
    this.scene.add(this.worldGroup);
    this.worldGroup.add(this.backdropGroup);
    this.worldGroup.add(this.backdropTreesGroup);
    this.worldGroup.add(this.activeHoleGroup);
    this.worldGroup.add(this.activeTreesGroup);
    this.worldGroup.add(this.cloudsGroup);
  }

  public getCollidableTrees(): TreeCollider[] {
    return this.collidableTrees;
  }

  private rebuildCollidableTrees(): void {
    const out: TreeCollider[] = [];
    for (const t of this.lastActiveTrees) {
      out.push({ x: t.x, z: t.z, baseY: t.y, height: t.height, kind: t.kind });
    }
    for (const t of this.lastBackdropTrees) {
      out.push({ x: t.x, z: t.z, baseY: t.y, height: t.height, kind: t.kind });
    }
    this.collidableTrees = out;
  }

  private ensurePackTreesLoaded(): void {
    if (arePackTreesLoaded(this.theme, this.quality)) return;
    const expectedThemeId = this.theme.id;
    const expectedQuality = this.quality;
    const token = ++this.treeLoadToken;
    const loadPromise = preloadPackTreeAssets(this.theme, this.quality)
      .then(() => {
        if (token !== this.treeLoadToken || this.theme.id !== expectedThemeId || this.quality !== expectedQuality) {
          return;
        }
        if (this.lastBackdropTrees.length > 0 && this.quality === 'high') {
          disposeGroupResources(this.backdropTreesGroup);
          this.backdropTreesGroup.add(
            buildThemedTreesGroup(this.lastBackdropTrees, this.theme, { quality: 'high', isBackdrop: true })
          );
        }
        if (this.lastActiveTrees.length > 0) {
          disposeGroupResources(this.activeTreesGroup);
          if (this.quality === 'medium') {
            this.activeTreesGroup.add(
              buildThemedTreesGroup(this.lastNearActiveTrees, this.theme, { quality: 'medium', isBackdrop: false }),
              buildThemedTreesGroup(this.lastFarActiveTrees, this.theme, { quality: 'tv', isBackdrop: true })
            );
          } else if (this.quality === 'high') {
            this.activeTreesGroup.add(
              buildThemedTreesGroup(this.lastNearActiveTrees, this.theme, { quality: 'high', isBackdrop: false }),
              buildThemedTreesGroup(this.lastFarActiveTrees, this.theme, { quality: 'high', isBackdrop: true })
            );
          } else {
            this.activeTreesGroup.add(
              buildThemedTreesGroup(this.lastActiveTrees, this.theme, { quality: this.quality, isBackdrop: false })
            );
          }
        }
        this.onAssetsReady?.();
      })
      .finally(() => {
        if (this.pendingTreeLoadPromise === loadPromise) {
          this.pendingTreeLoadPromise = null;
        }
      });
    this.pendingTreeLoadPromise = loadPromise;
  }

  public async waitForInitialAssets(timeoutMs = 3500): Promise<void> {
    const pending = this.pendingTreeLoadPromise;
    if (!pending) return;
    await Promise.race([
      pending,
      new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs))
    ]);
  }

  public setOnAssetsReady(cb: () => void): void {
    this.onAssetsReady = cb;
  }

  private makeCourseMat(params: {
    color: string;
    roughness?: number;
    metalness?: number;
    emissive?: string;
    emissiveIntensity?: number;
    side?: THREE.Side;
  }): THREE.Material {
    if (this.quality !== 'high') {
      return new THREE.MeshLambertMaterial({
        color: params.color,
        emissive: params.emissive ?? 0x000000,
        emissiveIntensity: params.emissiveIntensity ?? 1,
        side: params.side ?? THREE.FrontSide
      });
    }
    return new THREE.MeshStandardMaterial({
      color: params.color,
      roughness: params.roughness ?? 0.72,
      metalness: params.metalness ?? 0.02,
      emissive: params.emissive ?? 0x000000,
      emissiveIntensity: params.emissiveIntensity ?? 1,
      side: params.side ?? THREE.FrontSide
    });
  }

  public getTheme(): StylePackDefinition {
    return this.theme;
  }

  public setSunDirection(dir: THREE.Vector3): void {
    this.sunDirection.copy(dir).normalize();
  }

  public setTeeCategory(tee: TeeBoxCategory): void {
    if (this.teeCategory === tee) return;
    this.teeCategory = tee;
    if (this.activeHole) {
      this.positionActiveTeeBag(this.activeHole);
    }
  }

  private computeTeeDirection(tee: Vec2, hole: HoleDefinition): Vec2 {
    const target = hole.fairwayPath.length >= 2 ? hole.fairwayPath[1] : getPinPosition(hole);
    const dx = target.x - tee.x;
    const dz = target.z - tee.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) {
      const pin = getPinPosition(hole);
      const pdx = pin.x - tee.x;
      const pdz = pin.z - tee.z;
      const plen = Math.hypot(pdx, pdz) || 1;
      return { x: pdx / plen, z: pdz / plen };
    }
    return { x: dx / len, z: dz / len };
  }

  private positionActiveTeeBag(hole: HoleDefinition): void {
    if (!this.activeTeeBag) return;
    const tee = getTeePosition(hole, this.teeCategory);
    const dir = this.computeTeeDirection(tee, hole);
    const rightX = -dir.z;
    const rightZ = dir.x;
    const bx = tee.x - dir.x * 1.85 + rightX * 3.1;
    const bz = tee.z - dir.z * 1.85 + rightZ * 3.1;
    const by = this.sampleRenderedHeight(bx, bz);
    this.activeTeeBag.position.set(bx, by, bz);
    this.activeTeeBag.rotation.y = Math.atan2(dir.x, dir.z) + 0.42;
  }

  public setTheme(theme: StylePackDefinition): void {
    this.theme = theme;
    this.rebuild(this.quality);
    if (this.activeHole) {
      this.buildActiveHoleWorld(this.activeHole);
    }
  }

  public rebuild(quality: GameQuality = this.quality): void {
    this.buildUnifiedCourseWorld(quality);
  }

  public buildUnifiedCourseWorld(quality: GameQuality): void {
    this.roughCache?.texture.dispose();
    this.roughCache = undefined;
    this.coastalSlopeCache?.texture.dispose();
    this.coastalSlopeCache = undefined;
    this.worldAlbedoCache?.target.dispose();
    this.worldAlbedoCache = undefined;
    this.quality = quality;
    this.buildBackdrop();
  }

  public setActiveHole(hole: HoleDefinition): void {
    this.activeHole = hole;
    this.buildActiveHoleWorld(hole);
  }

  public setGreenGridVisible(visible: boolean): void {
    this.greenGridVisible = visible;
    if (visible && !this.greenGridMesh && this.activeHole) this.buildGreenSlopeGrid(this.activeHole);
    if (this.greenGridMesh) this.greenGridMesh.visible = visible;
  }

  public sampleRenderedHeight(x: number, z: number): number {
    const grid = this.terrainGrid;
    if (!grid) return sampleMacroTerrainHeight(x, z);
    const { xs, zs, ys, cols } = grid;
    const ix = findGridSpanIndex(xs, x);
    const iz = findGridSpanIndex(zs, z);
    const u = Math.max(0, Math.min(1, (x - xs[ix]) / Math.max(1e-6, xs[ix + 1] - xs[ix])));
    const v = Math.max(0, Math.min(1, (z - zs[iz]) / Math.max(1e-6, zs[iz + 1] - zs[iz])));

    const h00 = ys[iz * cols + ix];
    const h10 = ys[iz * cols + ix + 1];
    const h01 = ys[(iz + 1) * cols + ix];
    const h11 = ys[(iz + 1) * cols + ix + 1];

    if (u + v <= 1) {
      return h00 + u * (h10 - h00) + v * (h01 - h00);
    }
    return h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
  }

  public sampleRenderedNormal(x: number, z: number): THREE.Vector3 {
    const eps = 0.15;
    const hL = this.sampleRenderedHeight(x - eps, z);
    const hR = this.sampleRenderedHeight(x + eps, z);
    const hD = this.sampleRenderedHeight(x, z - eps);
    const hU = this.sampleRenderedHeight(x, z + eps);
    const dx = (hR - hL) / (2 * eps);
    const dz = (hU - hD) / (2 * eps);
    return new THREE.Vector3(-dx, 1, -dz).normalize();
  }

  public update(
    timeSec: number,
    windVec: { x: number; z: number },
    _windSpeedMps = 4,
    cameraPos?: THREE.Vector3
  ): void {
    for (const u of this.sparkleWaterUniforms) {
      u.uTime.value = timeSec;
    }

    if (cameraPos && this.grassTileMeshes.length > 0) {
      const maxDist = this.quality === 'high' ? 260 : 185;
      const maxDistSq = maxDist * maxDist;
      for (const tile of this.grassTileMeshes) {
        const dx = tile.cx - cameraPos.x;
        const dz = tile.cz - cameraPos.z;
        tile.mesh.visible = dx * dx + dz * dz <= maxDistSq;
      }
    }

    if (this.flagClothMesh) {
      this.flagClothMesh.rotation.y = -Math.atan2(windVec.z, windVec.x);
      if (this.quality !== 'high' && Math.abs(timeSec - this.lastFlagUpdateSec) < 0.1) {
        return;
      }
      this.lastFlagUpdateSec = timeSec;
      const pos = this.flagClothMesh.geometry.attributes.position as THREE.BufferAttribute;
      const windMag = Math.hypot(windVec.x, windVec.z);
      const flutter = 0.04 + windMag * 0.014;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const factor = Math.max(0, x / 1.15);
        pos.setZ(
          i,
          Math.sin(timeSec * (4.2 + windMag * 0.4) - factor * 5.0 + y * 2.5) * flutter * factor
        );
      }
      pos.needsUpdate = true;
      if (this.quality === 'high') {
        this.flagClothMesh.geometry.computeVertexNormals();
      }
    }
  }

  // -------------------- Backdrop (Rails, Floodlights, Driving Range, Clubhouse, Perimeter Trees, Clouds) --------------------

  private buildBackdrop(): void {
    disposeGroupResources(this.backdropGroup);
    disposeGroupResources(this.cloudsGroup);

    const p = this.theme.palette;
    const isNordic = this.theme.id === 'nordic';
    const course = getActiveCourse();
    const env = course.environment;
    const bounds: CourseBounds = getCourseWorldBounds();
    const spanX = bounds.maxX - bounds.minX;
    const spanZ = bounds.maxZ - bounds.minZ;
    const midX = (bounds.minX + bounds.maxX) * 0.5;
    const midZ = (bounds.minZ + bounds.maxZ) * 0.5;
    const isCoastal = env?.backdrop === 'coastal-links';

    if (isCoastal && env?.coastline) {
      // Full-horizon animated Pacific / Carmel Bay Ocean Plane
      const oceanUniforms = {
        uTime: { value: 0 },
        uDeepOcean: { value: new THREE.Color(isNordic ? '#56758c' : env.coastline.oceanColor ?? '#123e59') },
        uShallowOcean: { value: new THREE.Color(isNordic ? '#82a3b8' : env.coastline.shallowColor ?? '#287a8c') },
        uSkyHorizon: { value: new THREE.Color(this.theme.lighting.skyHorizon) }
      };
      this.sparkleWaterUniforms.push(oceanUniforms);
      const oceanGeo = new THREE.PlaneGeometry(4800, 4800);
      oceanGeo.rotateX(-Math.PI / 2);
      const isFastOcean = this.quality !== 'high';
      const oceanMat = new THREE.ShaderMaterial({
        uniforms: oceanUniforms,
        vertexShader: `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: isFastOcean
          ? `
            uniform float uTime;
            uniform vec3 uDeepOcean;
            uniform vec3 uShallowOcean;
            uniform vec3 uSkyHorizon;
            varying vec3 vWorldPos;
            void main() {
              vec2 p = vWorldPos.xz;
              float w1 = sin(dot(p, vec2(0.032, 0.019)) + uTime * 1.1);
              float w2 = sin(dot(p, vec2(-0.021, 0.044)) - uTime * 0.85);
              float swell = (w1 * 0.58 + w2 * 0.42) * 0.5 + 0.5;
              float distFade = smoothstep(550.0, 2200.0, length(p));
              float bayGlow = 1.0 - smoothstep(180.0, 1150.0, length(p - vec2(120.0, 180.0)));
              vec3 waterCol = mix(uDeepOcean, uShallowOcean, 0.25 + bayGlow * 0.65);
              waterCol += vec3(0.16, 0.28, 0.34) * swell * 0.20;
              waterCol = mix(waterCol, uSkyHorizon, distFade * 0.72);
              gl_FragColor = vec4(waterCol, 1.0);
            }
          `
          : `
            uniform float uTime;
            uniform vec3 uDeepOcean;
            uniform vec3 uShallowOcean;
            uniform vec3 uSkyHorizon;
            varying vec3 vWorldPos;
            void main() {
              vec2 p = vWorldPos.xz;
              // Rotated organic swell harmonics (avoids visible checkerboard dot grid)
              float w1 = sin(dot(p, vec2(0.032, 0.019)) + uTime * 1.1);
              float w2 = sin(dot(p, vec2(-0.021, 0.044)) - uTime * 0.85);
              float w3 = sin(dot(p, vec2(0.068, -0.052)) + uTime * 1.35);
              float w4 = sin(dot(p, vec2(0.015, -0.088)) - uTime * 0.95);
              float swell = (w1 * 0.36 + w2 * 0.28 + w3 * 0.20 + w4 * 0.16) * 0.5 + 0.5;
              float crest = smoothstep(0.76, 0.98, swell);
              float distFade = smoothstep(550.0, 2200.0, length(p));
              float bayGlow = 1.0 - smoothstep(180.0, 1150.0, length(p - vec2(120.0, 180.0)));
              vec3 waterCol = mix(uDeepOcean, uShallowOcean, 0.25 + bayGlow * 0.65);
              waterCol += vec3(0.14, 0.26, 0.32) * swell * 0.18 + vec3(0.45, 0.56, 0.60) * crest * 0.20;
              waterCol = mix(waterCol, uSkyHorizon, distFade * 0.72);
              gl_FragColor = vec4(waterCol, 1.0);
            }
          `
      });
      const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
      oceanMesh.position.set(midX, env.coastline.seaLevelY, midZ);
      // Draw after opaque terrain so Early-Z skips all ocean fragments occluded by land
      oceanMesh.renderOrder = 2;
      this.backdropGroup.add(oceanMesh);
    } else {
      // Seamless outer horizon slabs bordering the terrain mesh rectangle
      const outerMat = this.makeCourseMat({
        color: p.roughAccent,
        roughness: this.theme.terrainRoughnessBase + 0.08,
        metalness: 0.0
      });
      const addOuterSlab = (cx: number, cz: number, w: number, d: number) => {
        const geo = new THREE.PlaneGeometry(w, d);
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, outerMat);
        mesh.position.set(cx, env?.baseElevation ?? 0, cz);
        mesh.receiveShadow = false;
        this.backdropGroup.add(mesh);
      };
      const tW = spanX + 280;
      const tD = spanZ + 280;
      const slabW = 1400;
      addOuterSlab(midX - tW * 0.5 - slabW * 0.5, midZ, slabW, tD + slabW * 2);
      addOuterSlab(midX + tW * 0.5 + slabW * 0.5, midZ, slabW, tD + slabW * 2);
      addOuterSlab(midX, midZ - tD * 0.5 - slabW * 0.5, tW, slabW);
      addOuterSlab(midX, midZ + tD * 0.5 + slabW * 0.5, tW, slabW);
    }

    if (env?.raceTrack && !isNordic) this.addTrackFloodlights();

    // Declarative course structures + perimeter treeline + horizon hills
    this.buildLandmarks(midX, midZ, spanX, spanZ);
    if (course.id === 'dortmund' || course.id === 'castrop') {
      this.backdropGroup.add(neighbourhood(course.id));
    }

    // Stylized puffy clouds (Sunlit Resort)
    if (this.theme.lighting.clouds) {
      const cloudMinRadius = Math.max(580, Math.hypot(spanX * 0.5, spanZ * 0.5) + 80);
      this.cloudsGroup.add(
        buildSkyCloudsGroup(this.theme, midX, midZ, this.quality, cloudMinRadius, env?.baseElevation ?? 0)
      );
    }
  }

  private addTrackRails(
    centerX: number,
    straightHalfLen: number,
    radius: number,
    railHeight: number,
    segments: number,
    centerZ = 0
  ): void {
    const sample = (t: number) => {
      const { x, z } = getOvalPoint(t, centerX, straightHalfLen, radius, centerZ);
      return new THREE.Vector3(x, this.sampleRenderedHeight(x, z), z);
    };
    const pts = [sample(0)];
    // Extra supports only where a long straight span would cut through a bank.
    const span = (start: number, end: number, b: THREE.Vector3, depth: number) => {
      const a = pts[pts.length - 1];
      const mid = (start + end) / 2;
      const m = sample(mid);
      if (depth < 3 && Math.abs(m.y - (a.y + b.y) / 2) > railHeight * 0.18) {
        span(start, mid, m, depth + 1);
        span(mid, end, b, depth + 1);
      } else {
        pts.push(b);
      }
    };
    for (let i = 1; i <= segments; i++) {
      span((i - 1) / segments, i / segments, i === segments ? pts[0] : sample(i / segments), 0);
    }

    const railMat = this.makeCourseMat({
      color: this.theme.palette.rail,
      roughness: 0.72,
      metalness: 0.02
    });

    const postCount = pts.length - 1;
    const postGeo = new THREE.BoxGeometry(0.16, railHeight + 0.16, 0.16);
    const posts = new THREE.InstancedMesh(postGeo, railMat, postCount);
    posts.castShadow = this.theme.id !== 'nordic';
    posts.receiveShadow = this.quality === 'high';

    const barGeo = new THREE.BoxGeometry(0.14, 0.14, 1.0);
    const bars = new THREE.InstancedMesh(barGeo, railMat, postCount);
    bars.castShadow = this.theme.id !== 'nordic';

    const dummy = new THREE.Object3D();
    const forward = new THREE.Vector3(0, 0, 1);
    const delta = new THREE.Vector3();
    for (let i = 0; i < postCount; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      dummy.position.copy(a);
      dummy.position.y += railHeight / 2 - 0.08;
      dummy.quaternion.identity();
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      posts.setMatrixAt(i, dummy.matrix);

      delta.subVectors(b, a);
      dummy.position.copy(a).lerp(b, 0.5);
      dummy.position.y += railHeight - 0.09;
      dummy.scale.z = delta.length() + 0.04;
      dummy.quaternion.setFromUnitVectors(forward, delta.normalize());
      dummy.updateMatrix();
      bars.setMatrixAt(i, dummy.matrix);
    }
    posts.instanceMatrix.needsUpdate = true;
    bars.instanceMatrix.needsUpdate = true;
    this.activeHoleGroup.add(posts, bars);
  }

  /** Racecourse floodlight masts around Dortmund Galopprennbahn track perimeter. */
  private addTrackFloodlights(): void {
    const mastMat = this.makeCourseMat({ color: '#c4ccd2', roughness: 0.55, metalness: 0.35 });
    const headMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mastCount = 16;
    const poleGeo = new THREE.CylinderGeometry(0.115, 0.18, 13.5, 8);
    const lights = new PaintedParts();
    lights.box('#343d43', 0, 0, 0, 2.85, 0.96, 0.52);
    for (const x of [-0.92, 0, 0.92]) {
      lights.box(this.theme.id === 'golden-hour' ? '#ffe2ad' : '#f7fbff', x, 0, 0.3, 0.74, 0.72, 0.16);
    }
    const armGeo = lights.geometry();

    const dummy = new THREE.Object3D();
    const placed: Array<{ x: number; z: number; y: number; yaw: number }> = [];
    for (let i = 0; i < mastCount; i++) {
      const t = i / mastCount;
      const pt = getOvalPoint(
        t,
        RACE_TRACK.centerX,
        RACE_TRACK.straightHalfLen,
        RACE_TRACK.radius + RACE_TRACK.halfWidth + 3.2,
        RACE_TRACK.centerZ
      );
      // Skip masts on East curve directly between infield and Holes 3-5 East crescent
      if (pt.x > RACE_TRACK.centerX + RACE_TRACK.straightHalfLen + 20) continue;
      placed.push({
        x: pt.x,
        z: pt.z,
        y: sampleMacroTerrainHeight(pt.x, pt.z),
        yaw: Math.atan2(-pt.nx, -pt.nz)
      });
    }
    const actualPoles = new THREE.InstancedMesh(poleGeo, mastMat, placed.length);
    const actualArms = new THREE.InstancedMesh(armGeo, headMat, placed.length);
    placed.forEach((m, i) => {
      dummy.position.set(m.x, m.y + 6.75, m.z);
      dummy.rotation.set(0, m.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      actualPoles.setMatrixAt(i, dummy.matrix);

      dummy.position.set(m.x, m.y + 13.6, m.z);
      dummy.rotation.set(0.32, m.yaw, 0, 'YXZ');
      dummy.updateMatrix();
      actualArms.setMatrixAt(i, dummy.matrix);
    });
    actualPoles.instanceMatrix.needsUpdate = true;
    actualArms.instanceMatrix.needsUpdate = true;
    this.backdropGroup.add(actualPoles, actualArms);

  }

  private buildLandmarks(midX = 95, midZ = 0, spanX = 1080, spanZ = 500): void {
    const p = this.theme.palette;
    const isNordic = this.theme.id === 'nordic';
    const course = getActiveCourse();
    const env = course.environment;
    const isCoastal = env?.backdrop === 'coastal-links';

    const castLandmarkShadow = true;
    const receiveLandmarkShadow = this.quality === 'high';
    const wallMat = this.makeCourseMat({
      color: isCoastal ? '#efe4ce' : p.clubhouseWall,
      roughness: isNordic ? 0.92 : 0.78
    });
    const roofMat = this.makeCourseMat({
      color: isCoastal ? '#9f5639' : p.clubhouseRoof,
      roughness: isNordic ? 0.88 : 0.72
    });
    const glassMat = this.makeCourseMat({
      color: isNordic ? '#9ab0bf' : this.theme.id === 'golden-hour' ? '#ecc072' : '#65a8db',
      emissive: this.theme.id === 'golden-hour' ? '#d48d38' : '#000000',
      emissiveIntensity: this.theme.id === 'golden-hour' ? 0.42 : 0.0,
      roughness: 0.25,
      metalness: 0.15
    });
    const tv = this.quality !== 'high';
    const frame = '#36494a';
    const pane = this.theme.id === 'golden-hour' ? '#ab9672' : '#66858d';
    const practiceSpots: Array<[number, number]> = [];
    const villaBatch: Array<{ x: number; y: number; z: number; yaw: number; w: number; d: number; h: number }> = [];
    const courtBatch: Array<{ x: number; y: number; z: number; yaw: number; w: number; d: number }> = [];

    const buildStructure = (st: StructureEntity) => {
      if (st.kind === 'practice_flag') {
        practiceSpots.push([st.x, st.z]);
        return;
      }
      if (st.kind === 'grandstand') {
        const stand = dortmundGrandstand(this.quality !== 'high', this.theme.id === 'golden-hour');
        stand.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z), st.z);
        stand.rotation.y = st.yaw ?? 0;
        this.backdropGroup.add(stand);
      } else if (st.kind === 'abschlaghaus_arc') {
        const arcR = st.radius ?? 64;
        const bayCount = 7;
        for (let i = 0; i < bayCount; i++) {
          const a = -0.72 + (i / (bayCount - 1)) * 1.44;
          const bx = st.x + Math.cos(a) * arcR;
          const bz = st.z + Math.sin(a) * arcR;
          const bay = new THREE.Group();
          bay.position.set(bx, sampleMacroTerrainHeight(bx, bz), bz);
          bay.rotation.y = -a;
          const shelter = new PaintedParts();
          shelter.box(p.clubhouseWall, -2.9, 1.8, 0, 0.36, 4.2, 12.8);
          shelter.add(new THREE.BoxGeometry(8.8, 0.48, 13.4).rotateZ(-0.1), p.clubhouseRoof, 0.4, 4.1, 0);
          for (const z of [-6, -2, 2, 6]) shelter.box(frame, 3.9, 1.74, z, 0.18, 4, 0.18);
          for (const z of [-4, 0, 4]) {
            shelter.box(pane, -2.68, 2.2, z, 0.16, 1.95, 3.65);
            shelter.box('#436953', 1.8, 0.06, z, 3.3, 0.14, 2.5);
          }
          bay.add(shelter.mesh(tv));
          this.backdropGroup.add(bay);
        }
      } else if (st.kind === 'clubhouse' || st.kind === 'lodge') {
        const g = new THREE.Group();
        g.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z), st.z);
        g.rotation.y = st.yaw ?? 0;
        const w = st.width ?? (st.kind === 'lodge' ? 46 : 16);
        const d = st.depth ?? (st.kind === 'lodge' ? 22 : 38);
        const h = st.height ?? 9.0;
        const main = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
        main.position.set(0, h * 0.5, 0);
        main.castShadow = castLandmarkShadow;
        main.receiveShadow = receiveLandmarkShadow;
        const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 2.5, 2.2, d + 2.5), roofMat);
        roof.position.set(0, h + 1.0, 0);
        roof.castShadow = castLandmarkShadow;
        const pitch = new THREE.Mesh(new THREE.ConeGeometry(Math.min(w, d) * 0.72, 4.4, 4), roofMat);
        pitch.rotation.y = Math.PI / 4;
        pitch.scale.set(w >= d ? Math.max(1, w / Math.max(1, d)) * 0.9 : 0.95, 1.0, d > w ? (d / Math.max(1, w)) * 0.85 : 0.95);
        pitch.position.set(0, h + 3.8, 0);
        const glass = new THREE.Mesh(
          new THREE.BoxGeometry(st.kind === 'lodge' ? w * 0.72 : 0.9, 3.4, st.kind === 'lodge' ? 0.9 : d * 0.72),
          glassMat
        );
        glass.position.set(st.kind === 'lodge' ? 0 : w * 0.5 + 0.1, h * 0.52, st.kind === 'lodge' ? d * 0.5 + 0.1 : 0);
        const deck = new THREE.Mesh(
          new THREE.BoxGeometry(st.kind === 'lodge' ? w * 0.78 : 7.5, 0.8, st.kind === 'lodge' ? 8 : d * 0.74),
          wallMat
        );
        deck.position.set(st.kind === 'lodge' ? 0 : w * 0.5 + 2.8, 0.4, st.kind === 'lodge' ? d * 0.5 + 3.2 : 0);
        deck.receiveShadow = receiveLandmarkShadow;
        const trim = new PaintedParts();
        const lodge = st.kind === 'lodge';
        const span = (lodge ? w : d) * 0.72;
        for (let i = 0; i <= 8; i++) {
          const offset = (i / 8 - 0.5) * span;
          trim.box(frame, lodge ? offset : w / 2 + 0.56, h * 0.52, lodge ? d / 2 + 0.56 : offset, 0.22, 3.65, 0.22);
        }
        trim.box(p.clubhouseRoof, lodge ? 0 : w / 2 + 1, h * 0.52 + 1.9, lodge ? d / 2 + 1 : 0,
          lodge ? span + 1 : 2.2, 0.3, lodge ? 2.2 : span + 1);
        g.add(main, roof, pitch, glass, deck, trim.mesh(tv));
        this.backdropGroup.add(g);
      } else if (st.kind === 'pavilion') {
        const g = new THREE.Group();
        g.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z), st.z);
        g.rotation.y = st.yaw ?? 0;
        const pavilion = new PaintedParts();
        pavilion.box(p.clubhouseWall, 0, 3.1, 0, 34, 7.8, 10.5);
        pavilion.box(p.clubhouseRoof, 0, 7.35, 0, 36.5, 0.85, 13.2);
        for (const side of [-1, 1]) {
          for (let i = -3; i <= 3; i++) {
            pavilion.box(pane, i * 4.65, 3.9, side * 5.3, 4.25, 4.3, 0.2);
            pavilion.box(frame, i * 4.65, 3.9, side * 5.44, 0.13, 4.3, 0.16);
          }
        }
        g.add(pavilion.mesh(tv));
        this.backdropGroup.add(g);
      } else if (st.kind === 'greenkeeper') {
        const shed = new PaintedParts();
        shed.box(p.clubhouseWall, 0, 1.9, 0, 10, 5, 22);
        shed.box(p.clubhouseRoof, 0, 4.72, 0, 11.4, 0.72, 23.6);
        for (const z of [-7, 0, 7]) {
          shed.box('#475d55', 5.04, 1.72, z, 0.22, 3.55, 5.9);
          shed.box(pane, 5.19, 2.82, z, 0.14, 0.62, 5.3);
        }
        const building = shed.mesh(tv);
        building.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z), st.z);
        building.rotation.y = st.yaw ?? 0.28;
        this.backdropGroup.add(building);
      } else if (st.kind === 'tunnel') {
        const tunnel = new PaintedParts();
        tunnel.box('#222a2b', 0, 0.82, 0, 4.6, 2.2, 0.6);
        for (const x of [-2.46, 2.46]) tunnel.box('#918f85', x, 0.8, 0, 0.58, 2.4, 1.45);
        tunnel.box('#b2afa1', 0, 2, 0, 5.9, 0.44, 1.6);
        const portal = tunnel.mesh(tv);
        portal.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z), st.z);
        portal.rotation.y = st.yaw ?? 0;
        this.backdropGroup.add(portal);
      } else if (st.kind === 'seawall' && st.points && st.points.length >= 2) {
        const wallStone = this.makeCourseMat({ color: '#7a776d', roughness: 0.9 });
        const seaY = env?.coastline?.seaLevelY ?? 0;
        for (let i = 0; i < st.points.length - 1; i++) {
          const a = st.points[i];
          const b = st.points[i + 1];
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          if (len < 0.5) continue;
          const mx = (a.x + b.x) * 0.5;
          const mz = (a.z + b.z) * 0.5;
          const topY = Math.max(seaY + 2.2, sampleMacroTerrainHeight(mx, mz) + 0.55);
          const wallH = Math.max(2.6, topY - seaY + 1.0);
          const seg = new THREE.Mesh(new THREE.BoxGeometry(1.3, wallH, len + 0.4), wallStone);
          seg.position.set(mx, seaY + wallH * 0.5 - 0.6, mz);
          seg.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
          seg.castShadow = castLandmarkShadow;
          seg.receiveShadow = receiveLandmarkShadow;
          this.backdropGroup.add(seg);
        }
      } else if (st.kind === 'pier' && st.points && st.points.length >= 2) {
        const seaY = env?.coastline?.seaLevelY ?? 0;
        this.backdropGroup.add(coastalPier(st.points, seaY, tv));
      } else if (st.kind === 'sea_rock') {
        const seaY = env?.coastline?.seaLevelY ?? 0;
        const rock = coastalSeaRock(st.radius ?? 14, st.height ?? 5, st.x * 0.13 + st.z * 0.07, seaY, tv);
        rock.position.set(st.x, 0, st.z);
        this.backdropGroup.add(rock);
      } else if (st.kind === 'villa') {
        villaBatch.push({
          x: st.x,
          y: sampleMacroTerrainHeight(st.x, st.z),
          z: st.z,
          yaw: st.yaw ?? 0,
          w: st.width ?? 16,
          d: st.depth ?? 12,
          h: st.height ?? 6.2
        });
      } else if (st.kind === 'tennis_court') {
        courtBatch.push({
          x: st.x,
          y: sampleMacroTerrainHeight(st.x, st.z),
          z: st.z,
          yaw: st.yaw ?? 0,
          w: st.width ?? 18,
          d: st.depth ?? 34
        });
      } else if (st.kind === 'sylt_clubhouse') {
        const club = syltClubhouse(st.radius ?? 15.5, st.height ?? 5.2, tv);
        club.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z) - 0.25, st.z);
        club.rotation.y = st.yaw ?? 0;
        this.backdropGroup.add(club);
      } else if (st.kind === 'sylt_shelter') {
        const hut = syltShelter(tv);
        hut.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z) - 0.15, st.z);
        hut.rotation.y = st.yaw ?? 0;
        this.backdropGroup.add(hut);
      } else if (st.kind === 'sylt_hangar') {
        const hangar = syltHangar(st.width ?? 44, st.depth ?? 22, st.height ?? 9.5, tv);
        hangar.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z) - 0.3, st.z);
        hangar.rotation.y = st.yaw ?? 0;
        this.backdropGroup.add(hangar);
      } else if (st.kind === 'lighthouse') {
        const tower = syltLighthouse(st.height ?? 38, st.radius ?? 4.2, tv);
        tower.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z) - 0.4, st.z);
        this.backdropGroup.add(tower);
      } else if (st.kind === 'morsum_clubhouse') {
        const club = morsumClubhouse(tv);
        club.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z) - 0.15, st.z);
        club.rotation.y = st.yaw ?? 0;
        this.backdropGroup.add(club);
      } else if (st.kind === 'brick_bridge') {
        const bridge = morsumBrickBridge(st.width ?? 3.6, st.depth ?? 7.8, tv);
        bridge.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z) - 0.12, st.z);
        bridge.rotation.y = st.yaw ?? 0;
        this.backdropGroup.add(bridge);
      } else if (st.kind === 'flower_bed') {
        const bed = morsumFlowerBed(st.width ?? 6.5, st.depth ?? 4.2, st.x * 0.17 + st.z * 0.31, tv);
        bed.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z) - 0.08, st.z);
        bed.rotation.y = st.yaw ?? 0;
        this.backdropGroup.add(bed);
      }
    };

    for (const st of course.structures ?? []) {
      buildStructure(st);
    }
    if (villaBatch.length > 0) {
      this.backdropGroup.add(buildCoastalVillaBatch(villaBatch, tv));
    }
    if (courtBatch.length > 0) {
      this.backdropGroup.add(buildTennisCourtsBatch(courtBatch, tv));
    }

    if (practiceSpots.length > 0) {
      const pPoleGeo = new THREE.CylinderGeometry(0.018, 0.02, 2.2, 6);
      const pPoleMat = this.makeCourseMat({ color: '#eceee9', roughness: 0.5 });
      const pPoles = new THREE.InstancedMesh(pPoleGeo, pPoleMat, practiceSpots.length);
      const pFlagGeo = new THREE.PlaneGeometry(0.68, 0.4);
      pFlagGeo.translate(0.34, 0, 0);
      const pFlagMat = this.makeCourseMat({
        color: p.flag,
        side: THREE.DoubleSide,
        roughness: 0.72
      });
      const pFlags = new THREE.InstancedMesh(pFlagGeo, pFlagMat, practiceSpots.length);
      const pDummy = new THREE.Object3D();
      practiceSpots.forEach(([fx, fz], idx) => {
        const fy = sampleMacroTerrainHeight(fx, fz);
        pDummy.position.set(fx, fy + 1.1, fz);
        pDummy.rotation.set(0, 0, 0);
        pDummy.updateMatrix();
        pPoles.setMatrixAt(idx, pDummy.matrix);

        pDummy.position.set(fx, fy + 1.98, fz);
        pDummy.rotation.set(0, idx * 0.5, 0);
        pDummy.updateMatrix();
        pFlags.setMatrixAt(idx, pDummy.matrix);
      });
      pPoles.instanceMatrix.needsUpdate = true;
      pFlags.instanceMatrix.needsUpdate = true;
      this.backdropGroup.add(pPoles, pFlags);
    }

    if (!isCoastal) {
      // Soft rolling distant countryside hills skirt outside the course terrain bounds for parkland courses
      // On Sylt, keep coastal horizon LOW and bushy so BOTH the eastern Wadden Sea (Munkmarsch)
      // and the distant western North Sea shimmer across the low dune/shrub shoreline!
      const isSylt = course.id === 'sylt';
      const isMorsum = course.id === 'morsum';
      if (isMorsum) {
        // Real open agricultural fields (Sylter Felder) strictly outside village houses, railway, golf holes & Wadden Sea.
        // Subdivided terrain-conformed grid (18m step) with polygonOffset so hills/dikes NEVER clip or z-fight!
        const fieldDefs: Array<{ pts: Array<[number, number]>; col: string; stripe: string }> = [
          // SW golden harvested grain field (exact satellite footprint bottom-left of Uasterhörn & south of Gungwai)
          { pts: [[-518, 430], [-365, 422], [-348, 595], [-495, 595]], col: '#b49e60', stripe: '#a38d52' },
          // West meadow field south of Terpstich, west of Uasterhörn
          { pts: [[-585, 222], [-405, 185], [-380, 398], [-555, 412]], col: '#58693f', stripe: '#4e5e37' },
          // West pasture between Uasterhörn and village (stays strictly south of Zum Wäldchen & north of Terpstich)
          { pts: [[-515, -345], [-348, -365], [-398, -210], [-538, -250]], col: '#5c6e43', stripe: '#52623b' },
          // East harvested hay field east of NE Wäldchen (above Hole 6 green, exact satellite match!)
          { pts: [[568, -280], [692, -328], [698, -198], [585, -155]], col: '#8f814e', stripe: '#7f7244' },
          // SE salt-marsh pastures (Salzwiesen facing Wattenmeer)
          { pts: [[165, 155], [462, 18], [538, 208], [225, 360]], col: '#4a5c39', stripe: '#415132' },
        ];
        const step = 18;
        const posArr: number[] = [];
        const colArr: number[] = [];
        const cTmp = new THREE.Color();
        for (const fd of fieldDefs) {
          const poly = fd.pts.map(([x, z]) => ({ x, z }));
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const p of poly) {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.z < minZ) minZ = p.z;
            if (p.z > maxZ) maxZ = p.z;
          }
          const cA = new THREE.Color(isNordic ? '#7c8277' : fd.col);
          const cB = new THREE.Color(isNordic ? '#6f756b' : fd.stripe);
          const addVert = (vx: number, vz: number) => {
            posArr.push(vx, sampleMacroTerrainHeight(vx, vz) + 0.14, vz);
            const t = 0.5 + 0.5 * Math.sin(vx * 0.22 + vz * 0.08);
            cTmp.copy(cA).lerp(cB, t);
            colArr.push(cTmp.r, cTmp.g, cTmp.b);
          };
          const clipPolyRect = (src: Array<{ x: number; z: number }>, x0: number, z0: number, x1: number, z1: number) => {
            const clipEdge = (pts: Array<{ x: number; z: number }>, inside: (p: { x: number; z: number }) => boolean, intersect: (a: { x: number; z: number }, b: { x: number; z: number }) => { x: number; z: number }) => {
              const out: Array<{ x: number; z: number }> = [];
              for (let i = 0; i < pts.length; i++) {
                const cur = pts[i];
                const prev = pts[(i + pts.length - 1) % pts.length];
                const ci = inside(cur), pi = inside(prev);
                if (ci) {
                  if (!pi) out.push(intersect(prev, cur));
                  out.push(cur);
                } else if (pi) {
                  out.push(intersect(prev, cur));
                }
              }
              return out;
            };
            let res = src;
            res = clipEdge(res, (p) => p.x >= x0, (a, b) => ({ x: x0, z: a.z + (b.z - a.z) * ((x0 - a.x) / (b.x - a.x || 1)) }));
            res = clipEdge(res, (p) => p.x <= x1, (a, b) => ({ x: x1, z: a.z + (b.z - a.z) * ((x1 - a.x) / (b.x - a.x || 1)) }));
            res = clipEdge(res, (p) => p.z >= z0, (a, b) => ({ x: a.x + (b.x - a.x) * ((z0 - a.z) / (b.z - a.z || 1)), z: z0 }));
            res = clipEdge(res, (p) => p.z <= z1, (a, b) => ({ x: a.x + (b.x - a.x) * ((z1 - a.z) / (b.z - a.z || 1)), z: z1 }));
            return res;
          };
          for (let gx = minX; gx < maxX; gx += step) {
            for (let gz = minZ; gz < maxZ; gz += step) {
              const clipped = clipPolyRect(poly, gx, gz, Math.min(maxX, gx + step), Math.min(maxZ, gz + step));
              if (clipped.length < 3) continue;
              for (let k = 1; k < clipped.length - 1; k++) {
                addVert(clipped[0].x, clipped[0].z);
                addVert(clipped[k + 1].x, clipped[k + 1].z);
                addVert(clipped[k].x, clipped[k].z);
              }
            }
          }
        }
        if (posArr.length > 0) {
          const fGeo = new THREE.BufferGeometry();
          fGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
          fGeo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
          fGeo.computeVertexNormals();
          const mat = tv
            ? new THREE.MeshLambertMaterial({
                vertexColors: true,
                polygonOffset: true,
                polygonOffsetFactor: -2,
                polygonOffsetUnits: -2
              })
            : new THREE.MeshStandardMaterial({
                vertexColors: true,
                roughness: 0.96,
                metalness: 0.0,
                polygonOffset: true,
                polygonOffsetFactor: -2,
                polygonOffsetUnits: -2
              });
          const mesh = new THREE.Mesh(fGeo, mat);
          mesh.receiveShadow = !tv;
          this.backdropGroup.add(mesh);
        }
      }
      if (isSylt) {
        const seaMat = new THREE.MeshBasicMaterial({ color: isNordic ? '#7c9cb3' : '#4a85a8', fog: true });
        // Wadden Sea / Munkmarsch bay (EAST — ~550 m past east road!)
        const eastSeaGeo = new THREE.PlaneGeometry(3600, 1800);
        eastSeaGeo.rotateX(-Math.PI / 2);
        const eastSea = new THREE.Mesh(eastSeaGeo, seaMat);
        eastSea.position.set(midX + 1850, (env?.baseElevation ?? 0) - 0.8, midZ);
        eastSea.rotation.y = Math.PI * 0.5;
        this.backdropGroup.add(eastSea);
        // Distant North Sea (WEST — ~1.5 km+ behind western dunes!)
        const westSeaGeo = new THREE.PlaneGeometry(3600, 1600);
        westSeaGeo.rotateX(-Math.PI / 2);
        const westSea = new THREE.Mesh(westSeaGeo, seaMat);
        westSea.position.set(midX - 2100, (env?.baseElevation ?? 0) - 0.6, midZ - 120);
        westSea.rotation.y = Math.PI * 0.5;
        this.backdropGroup.add(westSea);

        // Authentic weathered-wood Sylt Koppelzaun (continuous mitered post-and-rail fence)
        // Only 2 InstancedMesh draw calls (zero clone() allocations, rails match exact 3D slope!)
        const coursePaths = env?.paths ?? [];
        const fenceSpecs: Array<{ idx: number; side: number; minX?: number }> = [
          { idx: 0, side: 1 },           // Grünweg (course-facing south edge)
          { idx: 2, side: 1 },           // East road (course-facing west edge)
          { idx: 3, side: 1, minX: -20 } // Pond path -> SE road (south/field side, clear of Clubhouse!)
        ];
        const postTransforms: Array<{ x: number; y: number; z: number; yaw: number; tiltX: number; tiltZ: number; shade: number }> = [];
        const railSegments: Array<{ ax: number; ay: number; az: number; bx: number; by: number; bz: number; shade: number }> = [];
        const frnd = mulberry32(55123);
        const stepM = tv ? 4.4 : 3.0;

        for (const spec of fenceSpecs) {
          const fp = coursePaths[spec.idx];
          if (!fp || !fp.points || fp.points.length < 2) continue;
          const raw = fp.points;
          const offsetDist = (fp.width ?? 3) * 0.5 + 1.35;

          // Compute continuous mitered shoulder polyline (zero corner breaks!)
          const mitered: Array<{ x: number; z: number }> = [];
          for (let i = 0; i < raw.length; i++) {
            const pPrev = raw[Math.max(0, i - 1)];
            const pCurr = raw[i];
            const pNext = raw[Math.min(raw.length - 1, i + 1)];
            let t0x = pCurr.x - pPrev.x;
            let t0z = pCurr.z - pPrev.z;
            const l0 = Math.hypot(t0x, t0z);
            let t1x = pNext.x - pCurr.x;
            let t1z = pNext.z - pCurr.z;
            const l1 = Math.hypot(t1x, t1z);
            if (l0 > 1e-3) { t0x /= l0; t0z /= l0; } else { t0x = t1x / (l1 || 1); t0z = t1z / (l1 || 1); }
            if (l1 > 1e-3) { t1x /= l1; t1z /= l1; } else { t1x = t0x; t1z = t0z; }
            const n0x = -t0z * spec.side;
            const n0z = t0x * spec.side;
            const n1x = -t1z * spec.side;
            const n1z = t1x * spec.side;
            let mx = n0x + n1x;
            let mz = n0z + n1z;
            const ml = Math.hypot(mx, mz);
            if (ml < 1e-3) {
              mx = n0x;
              mz = n0z;
            } else {
              mx /= ml;
              mz /= ml;
              const cosHalf = Math.max(0.45, mx * n0x + mz * n0z);
              const scale = Math.min(2.0, 1.0 / cosHalf);
              mx *= scale;
              mz *= scale;
            }
            mitered.push({ x: pCurr.x + mx * offsetDist, z: pCurr.z + mz * offsetDist });
          }

          // Resample uniformly along arc length so post spacing is even across curves
          const chain: Array<{ x: number; y: number; z: number }> = [];
          let carry = 0;
          for (let i = 0; i < mitered.length - 1; i++) {
            const a = mitered[i];
            const b = mitered[i + 1];
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const segLen = Math.hypot(dx, dz);
            if (segLen < 0.25) continue;
            let d = carry;
            while (d <= segLen) {
              const t = d / segLen;
              const px = a.x + dx * t;
              const pz = a.z + dz * t;
              if (spec.minX == null || px >= spec.minX) {
                chain.push({ x: px, y: sampleMacroTerrainHeight(px, pz), z: pz });
              } else if (chain.length >= 2) {
                break;
              }
              d += stepM;
            }
            carry = d - segLen;
          }
          // Ensure final endpoint connects cleanly
          const lastM = mitered[mitered.length - 1];
          if (chain.length > 0 && (spec.minX == null || lastM.x >= spec.minX)) {
            const prev = chain[chain.length - 1];
            if (Math.hypot(lastM.x - prev.x, lastM.z - prev.z) > 1.0) {
              chain.push({ x: lastM.x, y: sampleMacroTerrainHeight(lastM.x, lastM.z), z: lastM.z });
            }
          }

          for (let i = 0; i < chain.length; i++) {
            const p = chain[i];
            postTransforms.push({
              x: p.x,
              y: p.y,
              z: p.z,
              yaw: frnd() * Math.PI * 2,
              tiltX: (frnd() - 0.5) * 0.045,
              tiltZ: (frnd() - 0.5) * 0.045,
              shade: Math.floor(frnd() * 4)
            });
            if (i < chain.length - 1) {
              const q = chain[i + 1];
              if (Math.hypot(q.x - p.x, q.z - p.z) <= stepM * 1.9) {
                railSegments.push({ ax: p.x, ay: p.y, az: p.z, bx: q.x, by: q.y, bz: q.z, shade: Math.floor(frnd() * 4) });
              }
            }
          }
        }

        if (postTransforms.length > 0) {
          const woodPalette = ['#9c8c73', '#ad9e84', '#8e7e67', '#b8aa91'];
          const woodMat = tv
            ? new THREE.MeshLambertMaterial({ color: '#ffffff' })
            : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0.0 });
          const postGeo = new THREE.CylinderGeometry(0.068, 0.088, 1.32, 6);
          const postMesh = new THREE.InstancedMesh(postGeo, woodMat, postTransforms.length);
          postMesh.castShadow = !tv;
          postMesh.receiveShadow = !tv;
          const fd = new THREE.Object3D();
          const fc = new THREE.Color();
          postTransforms.forEach((pt, idx) => {
            // Embedded -0.32 m underground, rising +1.00 m above ground
            fd.position.set(pt.x, pt.y + 0.34, pt.z);
            fd.rotation.set(pt.tiltX, pt.yaw, pt.tiltZ);
            fd.scale.set(1, 1, 1);
            fd.updateMatrix();
            postMesh.setMatrixAt(idx, fd.matrix);
            fc.set(woodPalette[pt.shade]);
            postMesh.setColorAt(idx, fc);
          });
          postMesh.instanceMatrix.needsUpdate = true;
          if (postMesh.instanceColor) postMesh.instanceColor.needsUpdate = true;
          this.backdropGroup.add(postMesh);

          if (railSegments.length > 0) {
            const railGeo = new THREE.CylinderGeometry(0.036, 0.040, 1.0, 5);
            const railMesh = new THREE.InstancedMesh(railGeo, woodMat, railSegments.length * 2);
            railMesh.castShadow = !tv;
            railMesh.receiveShadow = !tv;
            const up = new THREE.Vector3(0, 1, 0);
            const dir = new THREE.Vector3();
            const quat = new THREE.Quaternion();
            const railHeights = [0.44, 0.80];
            let ri = 0;
            for (const seg of railSegments) {
              const vx = seg.bx - seg.ax;
              const vy = seg.by - seg.ay;
              const vz = seg.bz - seg.az;
              const len = Math.hypot(vx, vy, vz);
              if (len < 0.2) continue;
              dir.set(vx / len, vy / len, vz / len);
              quat.setFromUnitVectors(up, dir);
              fc.set(woodPalette[(seg.shade + 1) % woodPalette.length]);
              for (const rh of railHeights) {
                fd.position.set((seg.ax + seg.bx) * 0.5, (seg.ay + seg.by) * 0.5 + rh, (seg.az + seg.bz) * 0.5);
                fd.quaternion.copy(quat);
                // Slight overlap (+0.12 m) embeds rails cleanly inside both adjacent posts
                fd.scale.set(1, len + 0.12, 1);
                fd.updateMatrix();
                railMesh.setMatrixAt(ri, fd.matrix);
                railMesh.setColorAt(ri, fc);
                ri++;
              }
            }
            railMesh.count = ri;
            railMesh.instanceMatrix.needsUpdate = true;
            if (railMesh.instanceColor) railMesh.instanceColor.needsUpdate = true;
            this.backdropGroup.add(railMesh);
          }
        }

        // Bushy coastal heath/shrub belt outside Sylt's outer roads (replaces plain flat green background!)
        const shrubGeo = new THREE.DodecahedronGeometry(1.0, 0);
        const shrubMat = tv
          ? new THREE.MeshLambertMaterial({ color: '#ffffff' })
          : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.94, metalness: 0.0 });
        const rimCount = tv ? 160 : 280;
        const rimShrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, rimCount);
        const srnd = mulberry32(90210);
        const sdummy = new THREE.Object3D();
        const scol = new THREE.Color();
        const sPalette = ['#39542b', '#4d6731', '#65784d', '#2e4724', '#5c6a34'];
        for (let i = 0; i < rimCount; i++) {
          const ang = (i / rimCount) * Math.PI * 2 + (srnd() - 0.5) * 0.06;
          const distScale = 1.04 + srnd() * 0.46;
          const rx = (spanX * 0.5 + 35) * distScale;
          const rz = (spanZ * 0.5 + 35) * distScale;
          const sx = midX + Math.cos(ang) * rx;
          const sz = midZ + Math.sin(ang) * rz;
          const sy = sampleMacroTerrainHeight(sx, sz);
          const rad = 3.2 + srnd() * 6.5;
          const h = 1.8 + srnd() * 3.6;
          sdummy.position.set(sx, sy + h * 0.36, sz);
          sdummy.rotation.set(srnd() * 0.3, srnd() * Math.PI * 2, srnd() * 0.3);
          sdummy.scale.set(rad, h, rad * (0.75 + srnd() * 0.5));
          sdummy.updateMatrix();
          rimShrubs.setMatrixAt(i, sdummy.matrix);
          scol.set(sPalette[Math.floor(srnd() * sPalette.length)]);
          rimShrubs.setColorAt(i, scol);
        }
        rimShrubs.instanceMatrix.needsUpdate = true;
        if (rimShrubs.instanceColor) rimShrubs.instanceColor.needsUpdate = true;
        this.backdropGroup.add(rimShrubs);
      }
      const baseY = env?.baseElevation ?? 0;
      const halfW = spanX * 0.5 + 140;
      const halfD = spanZ * 0.5 + 140;
      const hillSegs = 96;
      const hillInnerRx = Math.max(560, halfW * 1.12);
      const hillInnerRz = Math.max(403, halfD * 1.12);
      const hillOuterRx = hillInnerRx + 320;
      const hillOuterRz = hillInnerRz + 260;
      const hScale = Math.min(1.6, Math.max(1.0, halfW / 680));
      // The eastern valley lies more than 30 m below the central datum.
      // Sink the start of the hill ring below it to avoid a floating horizon.
      const hillFoot = course.id === 'castrop' ? baseY - 44 : isSylt ? baseY - 18 : baseY - 1.5;
      const hillPos: number[] = [];
      const hillIdx: number[] = [];
      for (let i = 0; i <= hillSegs; i++) {
        const a = (i / hillSegs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const wave = isSylt
          // Low coastal dune/heath skirt (~0.5–4.5 m) so east Wadden Sea & west North Sea stay visible!
          ? 1.8 + 1.4 * Math.sin(a * 4.0 + 0.6) + 0.9 * Math.cos(a * 7.0)
          : 11.5 +
            6.5 * Math.sin(a * 3.0 + 0.8) +
            4.2 * Math.cos(a * 5.0 - 1.2) +
            2.5 * Math.sin(a * 9.0);
        const h = (isNordic ? wave * 0.55 : wave) * (isSylt ? 1.0 : hScale);
        hillPos.push(midX + ca * hillInnerRx, hillFoot, midZ + sa * hillInnerRz);
        hillPos.push(midX + ca * hillOuterRx, baseY + h, midZ + sa * hillOuterRz);
        if (i < hillSegs) {
          const b = i * 2;
          hillIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }
      }
      const hillGeo = new THREE.BufferGeometry();
      hillGeo.setAttribute('position', new THREE.Float32BufferAttribute(hillPos, 3));
      hillGeo.setIndex(hillIdx);
      hillGeo.computeVertexNormals();
      const hillMat = new THREE.MeshLambertMaterial({
        color: isNordic ? '#9cb0a5' : p.roughAccent,
        fog: true
      });
      const hillMesh = new THREE.Mesh(hillGeo, hillMat);
      this.backdropGroup.add(hillMesh);
    }

    // Perimeter treeline (configured per course via environment.perimeterTrees)
    const bgTrees: TreeInstanceInput[] = [];
    const ptSpec = env?.perimeterTrees;
    if (ptSpec) {
      const rnd = mulberry32(8421);
      const total = isNordic ? Math.round(ptSpec.count * 0.55) : this.quality === 'tv' ? Math.round(ptSpec.count * 0.7) : ptSpec.count;
      const holes = getActiveHoles();
      const isClearOfHoles = (px: number, pz: number) => {
        if (env?.raceTrack) {
          const rt = env.raceTrack;
          const tNorm = ovalNormalizedRadius(px, pz, rt.centerX, rt.straightHalfLen, rt.radius, rt.centerZ);
          if (Math.abs(tNorm - 1) * rt.radius < rt.halfWidth + 5) return false;
        }
        for (const h of holes) {
          if (Math.hypot(px - h.teeMen.x, pz - h.teeMen.z) < 24) return false;
          if (Math.hypot(px - h.teeWomen.x, pz - h.teeWomen.z) < 20) return false;
          if (Math.hypot(px - h.green.x, pz - h.green.z) < Math.max(h.green.rx, h.green.rz) + 16) return false;
          for (const b of h.bunkers) {
            if (Math.hypot(px - b.x, pz - b.z) < Math.max(b.rx, b.rz) + 8) return false;
          }
          for (const fp of h.fairwayPath) {
            if (Math.hypot(px - fp.x, pz - fp.z) < fp.halfWidth + 14) return false;
          }
          if (h.fairwayContours) {
            for (const poly of h.fairwayContours) {
              for (const vp of poly) {
                if (Math.hypot(px - vp.x, pz - vp.z) < 15) return false;
              }
            }
          }
        }
        return true;
      };
      for (let i = 0; i < total; i++) {
        const t = (i / total + (rnd() - 0.5) * 0.008 + 1) % 1;
        const rad = ptSpec.radiusMin + rnd() * (ptSpec.radiusMax - ptSpec.radiusMin);
        const pt = getOvalPoint(t, ptSpec.centerX, ptSpec.straightHalfLen, rad, ptSpec.centerZ);
        if (!isClearOfHoles(pt.x, pt.z)) continue;
        const kindPick = rnd();
        const baseH = isNordic ? 14 : 18;
        bgTrees.push({
          x: pt.x,
          z: pt.z,
          y: sampleMacroTerrainHeight(pt.x, pt.z),
          height: baseH + rnd() * 13,
          seed: i * 19.3 + 1.1,
          kind: kindPick < 0.44 ? 'pine' : kindPick < 0.78 ? 'broadleaf' : 'poplar'
        });
      }
      if (env?.backdrop === 'racecourse-park') {
        for (let i = 0; i < (isNordic ? 18 : 34); i++) {
          const ex = 495 + rnd() * 72;
          const ez = -148 + rnd() * 296;
          if (!isClearOfHoles(ex, ez)) continue;
          const kindPick = rnd();
          bgTrees.push({
            x: ex,
            z: ez,
            y: sampleMacroTerrainHeight(ex, ez),
            height: (isNordic ? 14 : 18) + rnd() * 12,
            seed: 500 + i * 13.7,
            kind: kindPick < 0.48 ? 'pine' : 'broadleaf'
          });
        }
      }
    }
    this.lastBackdropTrees = bgTrees;
    this.rebuildCollidableTrees();
    disposeGroupResources(this.backdropTreesGroup);
    this.backdropTreesGroup.add(
      this.quality !== 'high'
        ? buildDistantTreelineSilhouettes(bgTrees, this.theme)
        : buildThemedTreesGroup(bgTrees, this.theme, { quality: 'high', isBackdrop: true })
    );
    this.ensurePackTreesLoaded();
  }

  // -------------------- Full 9-Hole Dortmund Splat Terrain + Active Features --------------------

  /**
   * Bakes an authentic full-park RGBA splat map (all 9 Dortmund holes + Driving Range + active tee pad)
   * with `flipY = false` so Canvas Y matches +Z coordinates accurately across every hole.
   */
  private bakeFullCourseSplatMap(bounds: SplatBounds, excludeHoleNumber?: number): THREE.DataTexture {
    const width = this.quality === 'tv' ? 1024 : 2048;
    const height = this.quality === 'tv' ? 512 : 1024;
    const chCanvas = document.createElement('canvas');
    chCanvas.width = width;
    chCanvas.height = height;
    const cctx = chCanvas.getContext('2d');
    if (!cctx) return new THREE.DataTexture(new Uint8Array(width * height * 4), width, height, THREE.RGBAFormat);

    const spanX = bounds.maxX - bounds.minX;
    const spanZ = bounds.maxZ - bounds.minZ;
    const pxPerMeterX = width / spanX;
    const pxPerMeterZ = height / spanZ;
    const pxPerMeter = (pxPerMeterX + pxPerMeterZ) * 0.5;
    const toPxX = (wx: number) => (wx - bounds.minX) * pxPerMeterX;
    const toPxY = (wz: number) => (wz - bounds.minZ) * pxPerMeterZ;

    const readChannelAlpha = (): Uint8ClampedArray => {
      const data = cctx.getImageData(0, 0, width, height).data;
      const out = new Uint8ClampedArray(width * height);
      for (let i = 0, j = 3; i < out.length; i++, j += 4) {
        out[i] = data[j];
      }
      return out;
    };

    const fillZone = (
      x: number,
      z: number,
      rx: number,
      rz: number,
      rot: number,
      contour?: Vec2[],
      scale = 1
    ) => {
      cctx.beginPath();
      if (contour && contour.length >= 3) {
        const sampled = sampleOrganicContour(contour, 4);
        sampled.forEach((pt, idx) => {
          const sx = x + (pt.x - x) * scale;
          const sz = z + (pt.z - z) * scale;
          if (idx === 0) cctx.moveTo(toPxX(sx), toPxY(sz));
          else cctx.lineTo(toPxX(sx), toPxY(sz));
        });
        cctx.closePath();
      } else {
        cctx.ellipse(
          toPxX(x),
          toPxY(z),
          rx * scale * pxPerMeterX,
          rz * scale * pxPerMeterZ,
          rot,
          0,
          Math.PI * 2
        );
      }
      cctx.fill();
    };

    // --- Channel R: Neighboring Fairways + Driving Range turf (active hole rendered via crisp DataTexture SDF) ---
    cctx.clearRect(0, 0, width, height);
    cctx.save();
    cctx.filter = `blur(${Math.max(1.8, 1.3 * pxPerMeter).toFixed(1)}px)`;
    cctx.fillStyle = '#ffffff';

    const course = getActiveCourse();
    const holes = course.holes;
    const sharedZones = course.sharedZones ?? [];

    const fillPolygon = (contour: Vec2[]) => {
      if (contour.length < 3) return;
      const sampled = sampleOrganicContour(contour, 4);
      cctx.beginPath();
      sampled.forEach((pt, idx) => {
        if (idx === 0) cctx.moveTo(toPxX(pt.x), toPxY(pt.z));
        else cctx.lineTo(toPxX(pt.x), toPxY(pt.z));
      });
      cctx.closePath();
      cctx.fill();
    };

    for (const h of holes) {
      if (h.number === excludeHoleNumber) continue;
      if (h.fairwayContours && h.fairwayContours.length > 0) {
        for (const poly of h.fairwayContours) {
          fillPolygon(poly);
        }
        continue;
      }
      const pts = h.fairwayPath;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        cctx.beginPath();
        cctx.moveTo(toPxX(a.x + nx * a.halfWidth), toPxY(a.z + nz * a.halfWidth));
        cctx.lineTo(toPxX(b.x + nx * b.halfWidth), toPxY(b.z + nz * b.halfWidth));
        cctx.lineTo(toPxX(b.x - nx * b.halfWidth), toPxY(b.z - nz * b.halfWidth));
        cctx.lineTo(toPxX(a.x - nx * a.halfWidth), toPxY(a.z - nz * a.halfWidth));
        cctx.closePath();
        cctx.fill();

        for (const end of [a, b]) {
          cctx.beginPath();
          cctx.arc(toPxX(end.x), toPxY(end.z), end.halfWidth * pxPerMeter, 0, Math.PI * 2);
          cctx.fill();
        }
      }
    }

    // Course-level shared fairway & driving range turf zones
    for (const sz of sharedZones) {
      if (sz.surface === 'driving_range') {
        cctx.fillStyle = 'rgba(255,255,255,0.68)';
        fillPolygon(sz.contour);
      } else if (sz.surface === 'fairway') {
        cctx.fillStyle = '#ffffff';
        fillPolygon(sz.contour);
      }
    }

    cctx.restore();
    const rChan = readChannelAlpha();

    // --- Channel G: Neighboring Greens (255) & Fringes (145) + Shared Practice Greens ---
    cctx.clearRect(0, 0, width, height);
    cctx.save();
    cctx.filter = `blur(${Math.max(.35, .18 * pxPerMeter).toFixed(1)}px)`;

    for (const h of holes) {
      if (h.number === excludeHoleNumber) continue;
      const g = h.green;
      cctx.fillStyle = 'rgba(255,255,255,0.56)';
      fillZone(g.x, g.z, g.rx, g.rz, g.rotation ?? 0, g.contour, 1.18);
      cctx.fillStyle = 'rgba(255,255,255,1.0)';
      fillZone(g.x, g.z, g.rx, g.rz, g.rotation ?? 0, g.contour, 1.0);
    }

    cctx.fillStyle = 'rgba(255,255,255,0.88)';
    for (const sz of sharedZones) {
      if (sz.surface === 'green') fillPolygon(sz.contour);
    }

    cctx.restore();
    const gChan = readChannelAlpha();

    // --- Channel B: Neighboring Holes' & Shared Sculpted Bunkers ---
    cctx.clearRect(0, 0, width, height);
    cctx.save();
    cctx.filter = `blur(${Math.max(.35, .15 * pxPerMeter).toFixed(1)}px)`;
    cctx.fillStyle = '#ffffff';
    for (const h of holes) {
      if (h.number === excludeHoleNumber) continue;
      for (const b of h.bunkers) {
        fillZone(b.x, b.z, b.rx, b.rz, b.rotation ?? 0, b.contour, 1.0);
      }
    }
    for (const sz of sharedZones) {
      if (sz.surface === 'bunker') fillPolygon(sz.contour);
    }
    cctx.restore();
    const bChan = readChannelAlpha();

    // --- Channel A: Neighboring Holes' & Shared Water Basins ---
    cctx.clearRect(0, 0, width, height);
    cctx.save();
    cctx.filter = `blur(${Math.max(1.2, 0.65 * pxPerMeter).toFixed(1)}px)`;
    cctx.fillStyle = '#ffffff';
    for (const h of holes) {
      if (h.number === excludeHoleNumber) continue;
      for (const w of h.water) {
        fillZone(w.x, w.z, w.rx, w.rz, w.rotation ?? 0, w.contour, 1.02);
      }
    }
    for (const sz of sharedZones) {
      if (sz.surface === 'water') fillPolygon(sz.contour);
    }
    cctx.restore();
    const aChan = readChannelAlpha();

    const outData = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      outData[i * 4] = rChan[i];
      outData[i * 4 + 1] = gChan[i];
      outData[i * 4 + 2] = bChan[i];
      outData[i * 4 + 3] = Math.max(1, aChan[i]);
    }

    // Use DataTexture instead of Canvas2D putImageData so low A values never premultiply-crush RGB precision!
    const tex = new THREE.DataTexture(outData, width, height, THREE.RGBAFormat);
    tex.flipY = false; // Row 0 = minZ (-Z -> +Z)
    tex.colorSpace = THREE.NoColorSpace;
    tex.premultiplyAlpha = false;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.userData.ownTexture = true;
    tex.needsUpdate = true;
    return tex;
  }

  private bakeDeepRoughMap(bounds: SplatBounds): THREE.DataTexture {
    const width = this.quality === 'tv' ? 512 : 1024;
    const height = width / 2;
    const zones = (getActiveCourse().sharedZones ?? []).filter(
      (sz) => (sz.surface === 'deep_rough' || sz.surface === 'ob') && sz.contour.length >= 3
    );
    if (!zones.length) {
      const empty = new Uint8Array(4);
      const tex = new THREE.DataTexture(empty, 1, 1, THREE.RGBAFormat);
      tex.colorSpace = THREE.NoColorSpace;
      tex.userData.ownTexture = true;
      tex.needsUpdate = true;
      return tex;
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);

    const spanX = bounds.maxX - bounds.minX;
    const spanZ = bounds.maxZ - bounds.minZ;
    const pxPerMeterX = width / spanX;
    const pxPerMeterZ = height / spanZ;
    const pxPerMeter = (pxPerMeterX + pxPerMeterZ) * 0.5;
    const toPxX = (wx: number) => (wx - bounds.minX) * pxPerMeterX;
    const toPxY = (wz: number) => (wz - bounds.minZ) * pxPerMeterZ;

    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.filter = `blur(${Math.max(1.5, 1.4 * pxPerMeter).toFixed(1)}px)`;
    ctx.fillStyle = '#ffffff';
    for (const sz of zones) {
      const sampled = sampleOrganicContour(sz.contour, 4);
      ctx.beginPath();
      sampled.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(toPxX(pt.x), toPxY(pt.z));
        else ctx.lineTo(toPxX(pt.x), toPxY(pt.z));
      });
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const img = ctx.getImageData(0, 0, width, height).data;
    const out = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const a = img[i * 4 + 3];
      out[i * 4] = a;
      out[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(out, width, height, THREE.RGBAFormat);
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.premultiplyAlpha = false;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.userData.ownTexture = true;
    tex.needsUpdate = true;
    return tex;
  }

  private computeActiveBounds(hole: HoleDefinition): SplatBounds {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    const grow = (x: number, z: number, p = 0) => {
      if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(p)) return;
      minX = Math.min(minX, x - p);
      maxX = Math.max(maxX, x + p);
      minZ = Math.min(minZ, z - p);
      maxZ = Math.max(maxZ, z + p);
    };
    grow(hole.teeMen.x, hole.teeMen.z, 22);
    grow(hole.teeWomen.x, hole.teeWomen.z, 22);
    for (const pt of hole.fairwayPath) grow(pt.x, pt.z, pt.halfWidth + 24);
    if (hole.fairwayContours) {
      for (const poly of hole.fairwayContours) {
        for (const pt of poly) grow(pt.x, pt.z, 22);
      }
    }
    grow(hole.green.x, hole.green.z, Math.max(hole.green.rx, hole.green.rz) + 28);
    if (hole.green.contour) {
      for (const pt of hole.green.contour) grow(pt.x, pt.z, 28);
    }
    for (const b of hole.bunkers) {
      grow(b.x, b.z, Math.max(b.rx, b.rz) + 20);
      if (b.contour) {
        for (const pt of b.contour) grow(pt.x, pt.z, 20);
      }
    }
    for (const w of hole.water) {
      grow(w.x, w.z, Math.max(w.rx, w.rz) + 22);
      if (w.contour) {
        for (const pt of w.contour) grow(pt.x, pt.z, 22);
      }
    }

    const pad = 26;
    return {
      minX: minX - pad,
      maxX: maxX + pad,
      minZ: minZ - pad,
      maxZ: maxZ + pad
    };
  }

  /**
   * Computes a pixel-free exact continuous analytic 2D Signed Distance Field around the active hole:
   * - R: Smooth Organic Fairway SDF (6 m range)
   * - G: Smooth Organic Green SDF (5 m range; fringe automatically spans -1.8..0 m)
   * - B: Sculpted Bunkers SDF (4 m range; also drives smooth concave shaded lip)
   * - A: Water Basins SDF (4 m range, >= 1, including shared nearby ponds from any hole)
   */
  private bakeActiveHoleSdfMap(hole: HoleDefinition, bounds: SplatBounds): THREE.DataTexture {
    const { width, height } = holeResolution(bounds, this.quality === 'tv' ? 192 : 320);
    const d = new Uint8Array(width * height * 4);

    const spanX = bounds.maxX - bounds.minX;
    const spanZ = bounds.maxZ - bounds.minZ;

    const fwPolys = buildHoleFairwayPolygons(hole);
    const greenPoly = buildSdfPolygon(
      hole.green.x,
      hole.green.z,
      hole.green.rx,
      hole.green.rz,
      hole.green.rotation ?? 0,
      hole.green.contour
    );
    const bunkerPolys = hole.bunkers.map((b) =>
      buildSdfPolygon(b.x, b.z, b.rx, b.rz, b.rotation ?? 0, b.contour)
    );
    const waterPolys: SdfPolygon[] = [];
    const course = getActiveCourse();
    for (const sz of course.sharedZones ?? []) {
      if (sz.surface === 'water' && sz.contour.length >= 3) {
        const zb = computeContourZoneStats(sz.contour);
        if (
          zb.cx + zb.rx + 24 >= bounds.minX &&
          zb.cx - zb.rx - 24 <= bounds.maxX &&
          zb.cz + zb.rz + 24 >= bounds.minZ &&
          zb.cz - zb.rz - 24 <= bounds.maxZ
        ) {
          waterPolys.push(buildSdfPolygon(zb.cx, zb.cz, zb.rx, zb.rz, 0, sz.contour));
        }
      }
    }
    for (const h of course.holes) {
      for (const w of h.water) {
        if (
          w.x + w.rx + 24 >= bounds.minX &&
          w.x - w.rx - 24 <= bounds.maxX &&
          w.z + w.rz + 24 >= bounds.minZ &&
          w.z - w.rz - 24 <= bounds.maxZ
        ) {
          waterPolys.push(buildSdfPolygon(w.x, w.z, w.rx, w.rz, w.rotation ?? 0, w.contour));
        }
      }
    }

    const encSdf = (sdMeters: number, rangeM: number, minByte = 0): number => {
      const norm = 0.5 + sdMeters / rangeM;
      const clamped = norm < 0 ? 0 : norm > 1 ? 1 : norm;
      const val = Math.round(clamped * 255);
      return val < minByte ? minByte : val;
    };

    for (let py = 0; py < height; py++) {
      const wz = bounds.minZ + ((py + 0.5) / height) * spanZ;
      for (let px = 0; px < width; px++) {
        const wx = bounds.minX + ((px + 0.5) / width) * spanX;
        const idx = (py * width + px) * 4;

        // R: Smooth closed spline/contour fairway SDF (zero segment-joint ripples)
        let fwDist = -7.0;
        for (let i = 0; i < fwPolys.length; i++) {
          const sd = sdPolygonMeters(wx, wz, fwPolys[i], 7.0);
          if (sd > fwDist) fwDist = sd;
        }
        d[idx] = encSdf(fwDist, 6.0);

        // G: Green SDF
        const grDist = sdPolygonMeters(wx, wz, greenPoly, 6.0);
        d[idx + 1] = encSdf(grDist, 5.0);

        // B: Bunkers SDF
        let bkDist = -6.0;
        for (let i = 0; i < bunkerPolys.length; i++) {
          const sd = sdPolygonMeters(wx, wz, bunkerPolys[i], 5.0);
          if (sd > bkDist) bkDist = sd;
        }
        d[idx + 2] = encSdf(bkDist, 4.0);

        // A: Water SDF
        let wtDist = -6.0;
        for (let i = 0; i < waterPolys.length; i++) {
          const sd = sdPolygonMeters(wx, wz, waterPolys[i], 5.0);
          if (sd > wtDist) wtDist = sd;
        }
        d[idx + 3] = encSdf(wtDist, 4.0, 1);
      }
    }

    // Use DataTexture so A=1 outside water never Canvas-premultiplies & crushes R/G/B SDF channels!
    const tex = new THREE.DataTexture(d, width, height, THREE.RGBAFormat);
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.premultiplyAlpha = false;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.userData.ownTexture = true;
    tex.needsUpdate = true;
    return tex;
  }

  private bakeCoastalHeightSlopeMap(bounds: SplatBounds): {
    texture: THREE.DataTexture;
    minY: number;
    spanY: number;
  } {
    const course = getActiveCourse();
    if (this.coastalSlopeCache?.course === course) {
      return this.coastalSlopeCache;
    }
    this.coastalSlopeCache?.texture.dispose();

    const w = 512;
    const h = 384;
    const spanX = bounds.maxX - bounds.minX;
    const spanZ = bounds.maxZ - bounds.minZ;
    const heights = new Float32Array(w * h);
    let minY = Infinity;
    let maxY = -Infinity;

    for (let iy = 0; iy < h; iy++) {
      const z = bounds.minZ + ((iy + 0.5) / h) * spanZ;
      for (let ix = 0; ix < w; ix++) {
        const x = bounds.minX + ((ix + 0.5) / w) * spanX;
        const y = sampleMacroTerrainHeight(x, z);
        heights[iy * w + ix] = y;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    const spanY = Math.max(1.0, maxY - minY);
    const data = new Uint8Array(w * h * 4);
    const dxStep = (spanX / w) * 2;
    const dzStep = (spanZ / h) * 2;

    for (let iy = 0; iy < h; iy++) {
      const y0 = Math.max(0, iy - 1);
      const y1 = Math.min(h - 1, iy + 1);
      for (let ix = 0; ix < w; ix++) {
        const x0 = Math.max(0, ix - 1);
        const x1 = Math.min(w - 1, ix + 1);
        const idx = iy * w + ix;
        const hNorm = (heights[idx] - minY) / spanY;
        const gx = (heights[iy * w + x1] - heights[iy * w + x0]) / dxStep;
        const gz = (heights[y1 * w + ix] - heights[y0 * w + ix]) / dzStep;
        const ny = 1.0 / Math.hypot(gx, 1.0, gz);
        const slope = Math.max(0.0, Math.min(1.0, 1.0 - ny));
        const p = idx * 4;
        data[p] = Math.round(Math.max(0, Math.min(255, hNorm * 255)));
        data[p + 1] = Math.round(slope * 255);
        data[p + 2] = 0;
        data[p + 3] = 255;
      }
    }

    const texture = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    texture.flipY = false; // Row 0 = minZ (-Z -> +Z)
    texture.colorSpace = THREE.NoColorSpace;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.userData.ownTexture = false;
    texture.needsUpdate = true;
    this.coastalSlopeCache = { course, texture, minY, spanY };
    return this.coastalSlopeCache;
  }

  private bakeAlbedoTarget(
    width: number,
    height: number,
    bakeBounds: SplatBounds,
    uniforms: Record<string, THREE.IUniform>,
    declarationsGlsl: string,
    bodyGlsl: string,
    useActiveSdf: boolean
  ): THREE.WebGLRenderTarget {
    const renderer = this.renderer!;
    const target = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
      stencilBuffer: false
    });
    const bakeScene = new THREE.Scene();
    const bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const bakeGeo = new THREE.PlaneGeometry(2, 2);
    const bakeMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        ...uniforms,
        uBakeBounds: {
          value: new THREE.Vector4(
            bakeBounds.minX,
            bakeBounds.minZ,
            bakeBounds.maxX - bakeBounds.minX,
            bakeBounds.maxZ - bakeBounds.minZ
          )
        },
        uUseActiveSdf: { value: useActiveSdf ? 1.0 : 0.0 }
      },
      vertexShader: `
        varying vec2 vBakeUv;
        void main() {
          vBakeUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vBakeUv;
        uniform vec4 uBakeBounds;
        uniform float uUseActiveSdf;
        uniform sampler2D uCoastalHeightSlopeMap;
        uniform vec2 uCoastalHeightRange;
        ${declarationsGlsl}
        void main() {
          vec2 xz = uBakeBounds.xy + vBakeUv * uBakeBounds.zw;
          vec2 _hsUv = clamp((xz - uBounds.xy) / uBounds.zw, vec2(0.001), vec2(0.999));
          vec2 _hs = texture2D(uCoastalHeightSlopeMap, _hsUv).rg;
          float _bakedY = uHasCoastalCliffs > 0.5 ? (uCoastalHeightRange.x + _hs.r * uCoastalHeightRange.y) : 0.0;
          float _bakedNy = uHasCoastalCliffs > 0.5 ? clamp(1.0 - _hs.g, 0.0, 1.0) : 1.0;
          vec3 vWorldPos = vec3(xz.x, _bakedY, xz.y);
          vec3 vWorldNormal = vec3(0.0, _bakedNy, 0.0);
          ${bodyGlsl}
          gl_FragColor = vec4(sqrt(clamp(surfCol, 0.0, 1.0)), 1.0);
        }
      `
    });
    bakeScene.add(new THREE.Mesh(bakeGeo, bakeMat));

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevToneMapping = renderer.toneMapping;
    const prevShadowsEnabled = renderer.shadowMap.enabled;
    const prevShadowsAutoUpdate = renderer.shadowMap.autoUpdate;

    renderer.autoClear = true;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(target);
    renderer.render(bakeScene, bakeCam);

    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
    renderer.toneMapping = prevToneMapping;
    renderer.shadowMap.enabled = prevShadowsEnabled;
    renderer.shadowMap.autoUpdate = prevShadowsAutoUpdate;

    bakeGeo.dispose();
    bakeMat.dispose();
    return target;
  }

  private createSplatTerrainMaterial(
    splatTex: THREE.Texture,
    deepRoughTex: THREE.Texture,
    bounds: SplatBounds,
    sdfTex: THREE.Texture,
    activeBounds: SplatBounds,
    holeDir: Vec2,
    teeMen: TeeBox,
    menDir: Vec2,
    teeWomen: TeeBox,
    womenDir: Vec2
  ): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
    const p = this.theme.palette;
    const isTv = this.quality === 'tv';
    const isFast = this.quality !== 'high';
    const useDetailedTerrainGlsl = !isTv;
    const course = getActiveCourse();
    const env = course.environment;
    const hasCoastalCliffs = env?.backdrop === 'coastal-links' && Boolean(env.coastline);

    const rt = env?.raceTrack ?? RACE_TRACK;
    const ot = env?.outerTrack;
    const sunLenXZ = Math.hypot(this.sunDirection.x, this.sunDirection.z) || 1;
    const terrainUniforms: Record<string, THREE.IUniform> = {
      uSplatMap: { value: splatTex },
      uDeepRoughMap: { value: deepRoughTex },
      uBounds: {
        value: new THREE.Vector4(bounds.minX, bounds.minZ, bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ)
      },
      uActiveSdfMap: { value: sdfTex },
      uActiveBounds: {
        value: new THREE.Vector4(
          activeBounds.minX,
          activeBounds.minZ,
          activeBounds.maxX - activeBounds.minX,
          activeBounds.maxZ - activeBounds.minZ
        )
      },
      uHoleDir: { value: new THREE.Vector2(holeDir.x, holeDir.z) },
      uHolePerp: { value: new THREE.Vector2(-holeDir.z, holeDir.x) },
      uTeePosMen: { value: new THREE.Vector2(teeMen.x, teeMen.z) },
      uTeeDirMen: { value: new THREE.Vector2(menDir.x, menDir.z) },
      uTeePerpMen: { value: new THREE.Vector2(-menDir.z, menDir.x) },
      uTeeRadiiMen: {
        value:
          teeMen.rx !== undefined || teeMen.rz !== undefined
            ? new THREE.Vector2(teeMen.rx ?? 4.8, teeMen.rz ?? 3.6)
            : new THREE.Vector2(0, 0)
      },
      uTeePosWomen: { value: new THREE.Vector2(teeWomen.x, teeWomen.z) },
      uTeeDirWomen: { value: new THREE.Vector2(womenDir.x, womenDir.z) },
      uTeePerpWomen: { value: new THREE.Vector2(-womenDir.z, womenDir.x) },
      uTeeRadiiWomen: {
        value:
          teeWomen.rx !== undefined || teeWomen.rz !== undefined
            ? new THREE.Vector2(teeWomen.rx ?? 4.8, teeWomen.rz ?? 3.6)
            : new THREE.Vector2(0, 0)
      },
      uSunDirXZ: {
        value: new THREE.Vector2(this.sunDirection.x / sunLenXZ, this.sunDirection.z / sunLenXZ)
      },
      uHasSandyShore: { value: this.theme.id === 'sunlit' ? 1.0 : 0.0 },
      uColSandyShore: { value: new THREE.Color('#e8dec0') },
      uColRough: {
        value: new THREE.Color(
          course.id === 'sylt' && this.theme.id !== 'nordic'
            ? (this.theme.id === 'golden-hour' ? '#acb057' : '#9ab057')
            : course.id === 'morsum' && this.theme.id !== 'nordic'
              ? (this.theme.id === 'golden-hour' ? '#6c8541' : '#5e7a3b')
              : p.rough
        )
      },
      uColRoughAccent: {
        value: new THREE.Color(
          course.id === 'sylt' && this.theme.id !== 'nordic'
            ? (this.theme.id === 'golden-hour' ? '#939646' : '#83984a')
            : course.id === 'morsum' && this.theme.id !== 'nordic'
              ? (this.theme.id === 'golden-hour' ? '#566d32' : '#4a642e')
              : p.roughAccent
        )
      },
      uIsSyltDunes: {
        value: (course.id === 'sylt' || course.id === 'morsum') && this.theme.id !== 'nordic' ? 1.0 : 0.0
      },
      uColFairwayA: { value: new THREE.Color(p.fairwayA) },
      uColFairwayB: { value: new THREE.Color(p.fairwayB) },
      uColGreenA: { value: new THREE.Color(p.greenA) },
      uColGreenB: { value: new THREE.Color(p.greenB) },
      uColBunker: { value: new THREE.Color(p.bunker) },
      uColBunkerEdge: { value: new THREE.Color(p.bunkerEdge) },
      uColWaterBed: { value: new THREE.Color(p.waterShallow) },
      uColSandTrack: { value: new THREE.Color(p.sandTrack) },
      uHasRaceTrack: { value: env?.raceTrack ? 1.0 : 0.0 },
      uRaceTrack: {
        value: new THREE.Vector4(rt.centerX, rt.straightHalfLen, rt.radius, rt.halfWidth)
      },
      uRaceTrackZ: { value: rt.centerZ },
      uHasOuterTrack: { value: ot ? 1.0 : 0.0 },
      uOuterTrack: {
        value: ot
          ? new THREE.Vector4(ot.centerX, ot.straightHalfLen, ot.radius, ot.halfWidth)
          : new THREE.Vector4(0, 200, 180, 2.5)
      },
      uOuterTrackZ: { value: ot?.centerZ ?? 0.0 },
      uOuterTrackEastScale: { value: ot?.eastCurveScale ?? 1.0 },
      uHasCoastalCliffs: { value: hasCoastalCliffs ? 1.0 : 0.0 },
      uSeaLevelY: { value: env?.coastline?.seaLevelY ?? 0.0 },
      uColCliffRock: { value: new THREE.Color(this.theme.id === 'nordic' ? '#7a7c82' : '#736455') },
      uColBeachSand: { value: new THREE.Color(this.theme.id === 'nordic' ? '#d4d0c8' : '#e4d5af') },
      uStripeStrength: {
        value: this.theme.id === 'nordic' ? 0.34 : 1.0
      }
    };

    const noiseFunctionsGlsl = useDetailedTerrainGlsl
      ? `
          float golfHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }

          float golfNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(golfHash(i), golfHash(i + vec2(1.0, 0.0)), u.x),
              mix(golfHash(i + vec2(0.0, 1.0)), golfHash(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }

          float golfFbm(vec2 p) {
            float v = 0.0;
            v += 0.55 * golfNoise(p);
            v += 0.30 * golfNoise(p * 2.13 + vec2(17.3, 9.2));
            v += 0.15 * golfNoise(p * 4.41 + vec2(-11.4, 23.7));
            return v;
          }
          `
      : `
          float golfHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }

          float golfNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(golfHash(i), golfHash(i + vec2(1.0, 0.0)), u.x),
              mix(golfHash(i + vec2(0.0, 1.0)), golfHash(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }
          `;

    const roughAndSandGlsl = useDetailedTerrainGlsl
      ? `
          float macroN = golfFbm(xz * 0.021);
          float microN = golfFbm(xz * 0.14);
          vec3 roughCol = mix(uColRoughAccent, uColRough, smoothstep(0.26, 0.78, macroN));
          roughCol *= (0.96 + 0.055 * microN);
          float deepRoughMask = smoothstep(0.18, 0.62, groundMap.r) * inBounds;
          float wildTuft = golfFbm(xz * 0.38);
          vec3 stdDeepRoughCol = uColRoughAccent * (0.48 + 0.16 * wildTuft) + vec3(0.02, 0.03, 0.0) * wildTuft;
          vec3 duneGrassA = vec3(0.30, 0.26, 0.065);
          vec3 duneGrassB = vec3(0.60, 0.46, 0.145);
          vec3 duneOlive = vec3(0.12, 0.17, 0.035);
          vec3 syltDuneCol = mix(duneGrassA, duneGrassB, smoothstep(0.22, 0.80, wildTuft * 0.7 + microN * 0.3));
          syltDuneCol = mix(syltDuneCol, duneOlive, smoothstep(0.62, 0.88, macroN) * 0.36);
          vec3 deepRoughCol = mix(stdDeepRoughCol, syltDuneCol, uIsSyltDunes);
          roughCol = mix(roughCol, deepRoughCol, deepRoughMask * 0.94);
          `
      : `
          float macroN = golfNoise(xz * 0.045);
          float microN = 0.5 + 0.5 * sin(xz.x * 0.65) * sin(xz.y * 0.65);
          vec3 roughCol = mix(uColRoughAccent, uColRough, smoothstep(0.24, 0.78, macroN));
          roughCol *= (0.96 + 0.05 * microN);
          float deepRoughMask = smoothstep(0.18, 0.62, groundMap.r) * inBounds;
          vec3 stdDeepRoughCol = uColRoughAccent * (0.48 + 0.14 * microN) + vec3(0.02, 0.03, 0.0) * microN;
          vec3 syltDuneCol = mix(vec3(0.30, 0.26, 0.065), vec3(0.58, 0.44, 0.14), 0.5 * microN + 0.5 * macroN);
          vec3 deepRoughCol = mix(stdDeepRoughCol, syltDuneCol, uIsSyltDunes);
          roughCol = mix(roughCol, deepRoughCol, deepRoughMask * 0.94);
          `;

    const cliffNoiseExpr = useDetailedTerrainGlsl
      ? 'golfFbm(vec2(xz.x * 0.05 + xz.y * 0.05, vWorldPos.y * 0.44))'
      : 'macroN';
    const bunkerGlsl = useDetailedTerrainGlsl
      ? `
          float sdfSunB = texture2D(
            uActiveSdfMap,
            clamp(sdfUv + uSunDirXZ * (2.2 / uActiveBounds.zw), vec2(0.002), vec2(0.998))
          ).b;
          float bunkerInnerShadow = smoothstep(0.56, 0.30, sdfSunB) * inSdf;
          vec3 sandCol = uColBunker * (0.94 + 0.10 * golfNoise(xz * 0.45));
          sandCol *= (1.0 - bunkerInnerShadow * (0.28 + 0.18 * uIsSyltDunes));
          `
      : `
          float bunkerInnerShadow = smoothstep(0.62, 0.48, sdf.b) * inSdf;
          vec3 sandCol = uColBunker * (0.95 + 0.07 * microN);
          sandCol *= (1.0 - bunkerInnerShadow * 0.22);
          `;

    const declarationsGlsl = `
          uniform sampler2D uSplatMap;
          uniform sampler2D uDeepRoughMap;
          uniform vec4 uBounds;
          uniform sampler2D uActiveSdfMap;
          uniform vec4 uActiveBounds;
          uniform vec2 uHoleDir;
          uniform vec2 uHolePerp;
          uniform vec2 uTeePosMen;
          uniform vec2 uTeeDirMen;
          uniform vec2 uTeePerpMen;
          uniform vec2 uTeeRadiiMen;
          uniform vec2 uTeePosWomen;
          uniform vec2 uTeeDirWomen;
          uniform vec2 uTeePerpWomen;
          uniform vec2 uTeeRadiiWomen;
          uniform vec2 uSunDirXZ;
          uniform float uHasSandyShore;
          uniform vec3 uColSandyShore;
          uniform vec3 uColRough;
          uniform vec3 uColRoughAccent;
          uniform float uIsSyltDunes;
          uniform vec3 uColFairwayA;
          uniform vec3 uColFairwayB;
          uniform vec3 uColGreenA;
          uniform vec3 uColGreenB;
          uniform vec3 uColBunker;
          uniform vec3 uColBunkerEdge;
          uniform vec3 uColWaterBed;
          uniform vec3 uColSandTrack;
          uniform float uHasRaceTrack;
          uniform vec4 uRaceTrack;
          uniform float uRaceTrackZ;
          uniform float uHasOuterTrack;
          uniform vec4 uOuterTrack;
          uniform float uOuterTrackZ;
          uniform float uOuterTrackEastScale;
          uniform float uHasCoastalCliffs;
          uniform float uSeaLevelY;
          uniform vec3 uColCliffRock;
          uniform vec3 uColBeachSand;
          uniform float uStripeStrength;

          ${noiseFunctionsGlsl}

          float ovalBandMask(vec2 xz, vec4 ov, float cz, float eastCurveScale) {
            float relX = xz.x - ov.x;
            float dx = max(0.0, abs(relX) - ov.y) / (relX > ov.y ? eastCurveScale : 1.0);
            float d = length(vec2(dx, xz.y - cz));
            return 1.0 - smoothstep(ov.w * 0.72, ov.w * 1.08, abs(d - ov.z));
          }

          float roundedTeeSdf(vec2 xz, vec2 center, vec2 fwd, vec2 right) {
            vec2 rel = xz - (center + fwd * 0.7);
            vec2 p = vec2(dot(rel, fwd), dot(rel, right));
            vec2 halfSize = vec2(4.4, 3.3);
            vec2 q = abs(p) - halfSize;
            return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 1.1;
          }
    `;

    const buildBodyGlsl = (bakeMode: boolean) => `
          vec2 splatUv = (xz - uBounds.xy) / uBounds.zw;
          float inBounds =
            step(0.0, splatUv.x) * step(splatUv.x, 1.0) *
            step(0.0, splatUv.y) * step(splatUv.y, 1.0);
          vec4 sp = texture2D(uSplatMap, clamp(splatUv, vec2(0.001), vec2(0.999))) * inBounds;

          vec2 sdfUv = (xz - uActiveBounds.xy) / uActiveBounds.zw;
          float inSdf =
            smoothstep(0.0, 0.03, sdfUv.x) * (1.0 - smoothstep(0.97, 1.0, sdfUv.x)) *
            smoothstep(0.0, 0.03, sdfUv.y) * (1.0 - smoothstep(0.97, 1.0, sdfUv.y))${bakeMode ? ' * uUseActiveSdf' : ''};
          vec4 sdf = texture2D(uActiveSdfMap, clamp(sdfUv, vec2(0.002), vec2(0.998)));

          float sdfFw = smoothstep(0.455, 0.535, sdf.r);
          // Bake only the background here. Resolve the active edges after filtering.
          float edgeWeight = ${bakeMode ? '0.0' : 'inSdf'};
          float sdfGreen = smoothstep(0.492, 0.508, sdf.g);
          float sdfFringe = smoothstep(0.292, 0.328, sdf.g);
          float sdfBunker = smoothstep(0.49, 0.51, sdf.b);
          float sdfBunkerLip = smoothstep(0.435, 0.49, sdf.b) * (1.0 - smoothstep(0.51, 0.565, sdf.b));
          float sdfWater = smoothstep(0.495, 0.545, sdf.a);

          float teeSdfMen = uTeeRadiiMen.x > 0.0
            ? (length((xz - uTeePosMen) / uTeeRadiiMen) - 1.0) * min(uTeeRadiiMen.x, uTeeRadiiMen.y)
            : roundedTeeSdf(xz, uTeePosMen, uTeeDirMen, uTeePerpMen);
          float teeSdfWomen = uTeeRadiiWomen.x > 0.0
            ? (length((xz - uTeePosWomen) / uTeeRadiiWomen) - 1.0) * min(uTeeRadiiWomen.x, uTeeRadiiWomen.y)
            : roundedTeeSdf(xz, uTeePosWomen, uTeeDirWomen, uTeePerpWomen);
          float teeSdfVal = min(teeSdfMen, teeSdfWomen);
          float analyticTeeMask = (1.0 - smoothstep(-0.35, 0.75, teeSdfVal))${bakeMode ? ' * uUseActiveSdf' : ''};
          float teeRimShade = (smoothstep(-0.25, 0.28, teeSdfVal) * (1.0 - smoothstep(0.28, 0.78, teeSdfVal)))${bakeMode ? ' * uUseActiveSdf' : ''};
          float fairwayMask = max(max(smoothstep(0.18, 0.72, sp.r), sdfFw * inSdf), analyticTeeMask);
          float fringeMask = max(smoothstep(0.34, 0.46, sp.g), sdfFringe * edgeWeight);
          float greenMask = max(smoothstep(0.74, 0.84, sp.g), sdfGreen * edgeWeight);
          float bunkerMask = max(smoothstep(0.42, 0.54, sp.b), sdfBunker * edgeWeight);
          float bunkerLip = max(smoothstep(0.32, 0.47, sp.b) * (1.0 - smoothstep(0.51, 0.64, sp.b)), sdfBunkerLip * edgeWeight);
          float waterBedMask = max(smoothstep(0.20, 0.74, sp.a), sdfWater * inSdf);

          // Soft velvety park rough variation + unplayable deep rough islands
          vec3 groundMap = texture2D(uDeepRoughMap, clamp(splatUv, vec2(0.001), vec2(0.999))).rgb;
          ${roughAndSandGlsl}

          // Mowed broadcast stripes aligned to the active hole axis (+ crisp tee deck stripes)
          float along = dot(xz, uHoleDir);
          float across = dot(xz, uHolePerp);
          float fwStripe = 0.5 + 0.5 * sin((along * 0.65 + across * 0.35) * 0.9);
          float grStripe = 0.5 + 0.5 * sin((along * 0.8 - across * 0.55) * 2.1);
          float teeStripe = 0.5 + 0.5 * sin(across * 2.15);

          vec3 fairwayCol = mix(uColFairwayA, uColFairwayB, mix(0.5, smoothstep(0.24, 0.76, fwStripe), uStripeStrength));
          vec3 teeDeckCol = mix(uColFairwayA * 0.94, uColFairwayB * 1.06, mix(0.5, smoothstep(0.22, 0.78, teeStripe), uStripeStrength));
          fairwayCol = mix(fairwayCol, teeDeckCol, analyticTeeMask * 0.85);
          fairwayCol *= (0.98 + 0.03 * microN);
          fairwayCol *= (1.0 - teeRimShade * 0.16);

          vec3 greenCol = mix(uColGreenA, uColGreenB, mix(0.5, smoothstep(0.2, 0.8, grStripe), uStripeStrength));
          vec3 fringeCol = mix(uColFairwayB, uColGreenA, 0.38);

          vec3 surfCol = mix(roughCol, fairwayCol, fairwayMask);
          surfCol = mix(surfCol, fringeCol, fringeMask);
          surfCol = mix(surfCol, greenCol, greenMask);

          // Optional Dortmund Galopprennbahn sand race track + narrow outer perimeter path
          if (uHasRaceTrack > 0.5) {
            float trackMask = ovalBandMask(xz, uRaceTrack, uRaceTrackZ, 1.0);
            trackMask *= (1.0 - max(fairwayMask, fringeMask));
            vec3 trackCol = uColSandTrack * (0.95 + 0.09 * microN);
            surfCol = mix(surfCol, trackCol, trackMask);
          }
          if (uHasOuterTrack > 0.5) {
            float outerMask = ovalBandMask(xz, uOuterTrack, uOuterTrackZ, uOuterTrackEastScale);
            outerMask *= (1.0 - max(fairwayMask, fringeMask));
            vec3 outerCol = uColSandTrack * (0.88 + 0.08 * microN);
            surfCol = mix(surfCol, outerCol, outerMask * 0.92);
          }

          // Coastal cliff rock strata & golden sandy beaches conformed cleanly to USGS terrain
          if (uHasCoastalCliffs > 0.5) {
            float slope = 1.0 - clamp(vWorldNormal.y, 0.0, 1.0);
            float nearCoast = smoothstep(uSeaLevelY + 3.2, uSeaLevelY + 0.15, vWorldPos.y);
            float beachMask = (1.0 - smoothstep(0.06, 0.22, slope)) * nearCoast * (1.0 - max(fairwayMask, greenMask));
            vec3 beachCol = mix(vec3(0.76, 0.68, 0.50), vec3(0.92, 0.85, 0.68), smoothstep(uSeaLevelY + 0.1, uSeaLevelY + 1.6, vWorldPos.y));
            beachCol *= (0.94 + 0.08 * microN);
            surfCol = mix(surfCol, beachCol, beachMask * 0.94);

            float steepCliff = smoothstep(0.065, 0.22, slope);
            float lowShoreRock = smoothstep(uSeaLevelY + 3.6, uSeaLevelY - 0.6, vWorldPos.y) * smoothstep(0.035, 0.11, slope);
            float rockMask = clamp(steepCliff + lowShoreRock, 0.0, 1.0);
            rockMask *= (1.0 - max(fairwayMask, greenMask));
            float strata = 0.72 + 0.36 * ${cliffNoiseExpr};
            float wetZone = smoothstep(uSeaLevelY + 3.8, uSeaLevelY + 0.4, vWorldPos.y);
            vec3 sandstone = vec3(0.79, 0.66, 0.46) * strata;
            vec3 darkGranite = vec3(0.25, 0.24, 0.22) * (0.85 + 0.22 * microN);
            vec3 cliffCol = mix(mix(uColCliffRock * strata, sandstone, 0.68), darkGranite, wetZone * 0.82);
            surfCol = mix(surfCol, cliffCol, rockMask * 0.96);
          }

          // Sunlit sandy shoreline collar outside pond water (softened so steep banks stay lush green)
          float shoreSandMask = mix(0.0, smoothstep(0.36, 0.50, sdf.a) * (1.0 - sdfWater), inSdf) * uHasSandyShore;
          surfCol = mix(surfCol, uColSandyShore, shoreSandMask * 0.48);

          // Concave sand bunkers & directional sculpted turf lip shadow
          ${bunkerGlsl}
          surfCol = mix(surfCol, uColBunkerEdge, bunkerLip * 0.72);
          surfCol = mix(surfCol, sandCol, bunkerMask);

          // Water pond bed darkening beneath reflective / turquoise water planes
          surfCol = mix(surfCol, uColWaterBed, waterBedMask * 0.86);
    `;

    // Cache the background albedo for ALL courses (including coastal cliffs via precomputed height/slope map).
    if (this.renderer) {
      const coastalData = hasCoastalCliffs ? this.bakeCoastalHeightSlopeMap(bounds) : null;
      const bakeUniforms: Record<string, THREE.IUniform> = {
        ...terrainUniforms,
        uCoastalHeightSlopeMap: { value: coastalData?.texture ?? deepRoughTex },
        uCoastalHeightRange: { value: new THREE.Vector2(coastalData?.minY ?? 0, coastalData?.spanY ?? 1) }
      };
      const bakeBody = buildBodyGlsl(true);
      if (
        this.worldAlbedoCache?.course !== course ||
        this.worldAlbedoCache.themeId !== this.theme.id ||
        this.worldAlbedoCache.quality !== this.quality
      ) {
        this.worldAlbedoCache?.target.dispose();
        // The per-hole splat deliberately omits the active hole. The persistent
        // world texture must include every hole so previous holes stay visible.
        const worldSplat = this.bakeFullCourseSplatMap(bounds);
        const worldUniforms = {
          ...bakeUniforms,
          uSplatMap: { value: worldSplat },
          uHoleDir: { value: new THREE.Vector2(0, 1) },
          uHolePerp: { value: new THREE.Vector2(1, 0) }
        };
        const worldW = this.quality === 'high' ? 2048 : 1024;
        const worldH = this.quality === 'high' ? 1024 : 512;
        const worldTarget = this.bakeAlbedoTarget(worldW, worldH, bounds, worldUniforms, declarationsGlsl, bakeBody, false);
        worldSplat.dispose();
        this.worldAlbedoCache = { course, themeId: this.theme.id, quality: this.quality, target: worldTarget };
      }
      this.activeAlbedoTarget?.dispose();
      const activeRes = this.quality === 'high' ? 2048 : this.quality === 'medium' ? 1536 : 1024;
      const resolution = holeResolution(activeBounds, activeRes);
      const activeTarget = this.bakeAlbedoTarget(
        resolution.width,
        resolution.height,
        activeBounds,
        bakeUniforms,
        declarationsGlsl,
        bakeBody,
        true
      );
      activeTarget.texture.anisotropy = Math.min(
        this.quality === 'high' ? 8 : 4,
        this.renderer.capabilities.getMaxAnisotropy()
      );
      this.activeAlbedoTarget = activeTarget;

      splatTex.dispose();

      const worldTex = this.worldAlbedoCache.target.texture;
      const activeTex = activeTarget.texture;
      let bakedMat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
      if (isFast) {
        bakedMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
        bakedMat.customProgramCacheKey = () => 'golf-tv-baked-terrain-v1';
      } else {
        const normalMap = getGrassNormalMap().clone();
        normalMap.repeat.set(140, 82);
        normalMap.userData.ownTexture = true;
        normalMap.needsUpdate = true;
        const roughnessMap = getGrassRoughnessMap().clone();
        roughnessMap.repeat.set(140, 82);
        roughnessMap.userData.ownTexture = true;
        roughnessMap.needsUpdate = true;

        bakedMat = new THREE.MeshStandardMaterial({
          color: '#ffffff',
          normalMap,
          normalScale: new THREE.Vector2(this.theme.terrainNormalStrength, this.theme.terrainNormalStrength),
          roughnessMap,
          roughness: this.theme.terrainRoughnessBase,
          metalness: 0.0
        });
        bakedMat.customProgramCacheKey = () => 'golf-high-baked-terrain-v1';
      }
      bakedMat.userData.sdfTex = sdfTex;
      bakedMat.onBeforeCompile = (shader) => {
        for (const key of ['uActiveSdfMap', 'uColFairwayB', 'uColGreenA', 'uColGreenB',
          'uColBunker', 'uColBunkerEdge', 'uStripeStrength']) shader.uniforms[key] = terrainUniforms[key];
        shader.uniforms.uStripeAxis = { value: new THREE.Vector2(
          .8 * holeDir.x + .55 * holeDir.z, .8 * holeDir.z - .55 * holeDir.x
        ).multiplyScalar(2.1) };
        shader.uniforms.uWorldAlbedoMap = { value: worldTex };
        shader.uniforms.uActiveAlbedoMap = { value: activeTex };
        shader.uniforms.uWorldBounds = {
          value: new THREE.Vector4(bounds.minX, bounds.minZ, bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ)
        };
        shader.uniforms.uActiveBounds = {
          value: new THREE.Vector4(
            activeBounds.minX,
            activeBounds.minZ,
            activeBounds.maxX - activeBounds.minX,
            activeBounds.maxZ - activeBounds.minZ
          )
        };
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            '#include <common>\nuniform vec4 uWorldBounds;\nuniform vec4 uActiveBounds;\nvarying vec2 vWorldUv;\nvarying vec2 vActiveUv;'
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vec2 _wXz = (modelMatrix * vec4(transformed, 1.0)).xz;
            vWorldUv = (_wXz - uWorldBounds.xy) / uWorldBounds.zw;
            vActiveUv = (_wXz - uActiveBounds.xy) / uActiveBounds.zw;`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform sampler2D uWorldAlbedoMap, uActiveAlbedoMap, uActiveSdfMap;
            uniform vec3 uColFairwayB, uColGreenA, uColGreenB, uColBunker, uColBunkerEdge;
            uniform vec4 uActiveBounds;
            uniform vec2 uStripeAxis;
            uniform float uStripeStrength;
            varying vec2 vWorldUv, vActiveUv;`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            vec2 aIn = step(vec2(0.003), vActiveUv) * step(vActiveUv, vec2(0.997));
            vec3 baked = (aIn.x * aIn.y > 0.5)
              ? texture2D(uActiveAlbedoMap, vActiveUv).rgb
              : texture2D(uWorldAlbedoMap, clamp(vWorldUv, vec2(0.001), vec2(0.999))).rgb;
            vec3 turf = baked * baked;
            // Keep the edge approximately one screen pixel wide at a distance.
            vec2 field = texture2D(uActiveSdfMap, vActiveUv).gb * aIn.x * aIn.y;
            vec2 aa = clamp(.65 * fwidth(field), vec2(.008, .01), vec2(.15));
            if (field.x > .15) {
              float fringe = smoothstep(.31 - aa.x, .31 + aa.x, field.x);
              float green = smoothstep(.5 - aa.x, .5 + aa.x, field.x);
              float phase = dot(uActiveBounds.xy + vActiveUv * uActiveBounds.zw, uStripeAxis);
              float stripe = smoothstep(.2, .8, .5 + .5 * sin(phase));
              turf = mix(turf, mix(uColFairwayB, uColGreenA, .38), fringe);
              turf = mix(turf, mix(uColGreenA, uColGreenB, mix(.5, stripe, uStripeStrength)), green);
            }
            if (field.y > .3) {
              float sand = smoothstep(.5 - aa.y, .5 + aa.y, field.y);
              float lip = smoothstep(.43 - aa.y, .49 + aa.y, field.y);
              turf = mix(turf, uColBunkerEdge, .72 * lip);
              turf = mix(turf, uColBunker * (.76 + .22 * smoothstep(.5, .65, field.y)), sand);
            }
            diffuseColor.rgb *= turf;`
          );
      };
      return bakedMat;
    }

    let mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
    if (isFast) {
      mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    } else {
      const normalMap = getGrassNormalMap().clone();
      normalMap.repeat.set(140, 82);
      normalMap.userData.ownTexture = true;
      normalMap.needsUpdate = true;
      const roughnessMap = getGrassRoughnessMap().clone();
      roughnessMap.repeat.set(140, 82);
      roughnessMap.userData.ownTexture = true;
      roughnessMap.needsUpdate = true;

      mat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        normalMap,
        normalScale: new THREE.Vector2(this.theme.terrainNormalStrength, this.theme.terrainNormalStrength),
        roughnessMap,
        roughness: this.theme.terrainRoughnessBase,
        metalness: 0.0
      });
    }
    mat.userData.splatTex = splatTex;
    mat.userData.deepRoughTex = deepRoughTex;
    mat.userData.sdfTex = sdfTex;

    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, terrainUniforms);

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;\nvarying vec3 vWorldNormal;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWorldNormal = normalize(mat3(modelMatrix) * objectNormal);'
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `
          #include <common>
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          ${declarationsGlsl}
          `
        )
        .replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          vec2 xz = vWorldPos.xz;
          ${buildBodyGlsl(false)}
          diffuseColor.rgb *= surfCol;
          `
        );
    };
    return mat;
  }

  private buildActiveHoleWorld(hole: HoleDefinition): void {
    disposeGroupResources(this.activeHoleGroup);
    this.activeAlbedoTarget?.dispose();
    this.activeAlbedoTarget = undefined;
    this.grassTileMeshes = [];
    this.flagClothMesh = null;
    this.activeTeeBag = null;
    this.greenGridMesh = null;
    this.sparkleWaterUniforms = [];
    this.terrainGrid = null;

    const menDir = this.computeTeeDirection(hole.teeMen, hole);
    const womenDir = this.computeTeeDirection(hole.teeWomen, hole);
    const pin = getPinPosition(hole);
    const worldBounds = getCourseWorldBounds();
    const splatTex = this.bakeFullCourseSplatMap(worldBounds, hole.number);
    const course = getActiveCourse();
    // Game runtime uses immutable course data; editors (without renderer) rebuild maps live.
    if (this.renderer && this.roughCache?.course !== course) {
      this.roughCache?.texture.dispose();
      const texture = this.bakeDeepRoughMap(worldBounds);
      texture.userData.ownTexture = false;
      this.roughCache = { course, texture };
    }
    const deepRoughTex = this.roughCache?.texture ?? this.bakeDeepRoughMap(worldBounds);
    const activeBounds = this.computeActiveBounds(hole);
    const sdfTex = this.bakeActiveHoleSdfMap(hole, activeBounds);

    const dx = pin.x - hole.teeMen.x;
    const dz = pin.z - hole.teeMen.z;
    const dLen = Math.hypot(dx, dz) || 1;
    const holeDir: Vec2 = { x: dx / dLen, z: dz / dLen };

    const tW = worldBounds.maxX - worldBounds.minX + 240;
    const tD = worldBounds.maxZ - worldBounds.minZ + 240;
    const midX = (worldBounds.minX + worldBounds.maxX) * 0.5;
    const midZ = (worldBounds.minZ + worldBounds.maxZ) * 0.5;
    const worldMinX = midX - tW * 0.5;
    const worldMaxX = midX + tW * 0.5;
    const worldMinZ = midZ - tD * 0.5;
    const worldMaxZ = midZ + tD * 0.5;

    const segX = this.quality === 'tv' ? 110 : this.quality === 'medium' ? 160 : 320;
    const segZ = this.quality === 'tv' ? 80 : this.quality === 'medium' ? 115 : 230;
    const xs = buildFocusAxisCoords(worldMinX, worldMaxX, activeBounds.minX, activeBounds.maxX, segX);
    const zs = buildFocusAxisCoords(worldMinZ, worldMaxZ, activeBounds.minZ, activeBounds.maxZ, segZ);

    // Connect the last strip to the flat horizon slabs at 140 m beyond
    // the boundary. Keep all interior samples and the playing surface intact.
    const joinHorizon = course.id === 'dortmund' || course.id === 'castrop';
    if (joinHorizon) {
      xs[0] -= 20;
      xs[segX] += 20;
      zs[0] -= 20;
      zs[segZ] += 20;
    }
    const terrainGeo = new THREE.PlaneGeometry(tW, tD, segX, segZ);
    terrainGeo.rotateX(-Math.PI / 2);
    terrainGeo.translate(midX, 0, midZ);

    const cols = segX + 1;
    const rows = segZ + 1;
    const ys = new Float32Array(cols * rows);
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    const uv = terrainGeo.attributes.uv as THREE.BufferAttribute;
    for (let iy = 0; iy < rows; iy++) {
      const wz = zs[iy];
      const vCoord = 1 - (wz - worldMinZ) / tD;
      for (let ix = 0; ix < cols; ix++) {
        const idx = iy * cols + ix;
        const wx = xs[ix];
        const border = ix === 0 || ix === segX || iy === 0 || iy === segZ;
        const wy = joinHorizon && border ? course.environment?.baseElevation ?? 0 : sampleMacroTerrainHeight(wx, wz);
        ys[idx] = wy;
        pos.setXYZ(idx, wx, wy, wz);
        uv.setXY(idx, (wx - worldMinX) / tW, vCoord);
      }
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    terrainGeo.computeVertexNormals();
    terrainGeo.computeBoundingBox();
    terrainGeo.computeBoundingSphere();
    this.terrainGrid = { xs, zs, ys, cols, rows };

    // The focus grid changes for each hole and quality level.
    const track = getActiveCourse().environment?.raceTrack;
    if (track) {
      const railH = this.theme.id === 'nordic' ? 0.45 : 1.02;
      for (const side of [-1, 1]) {
        const radius = track.radius + side * (track.halfWidth + 0.6);
        this.addTrackRails(track.centerX, track.straightHalfLen, radius, railH, side < 0 ? 152 : 164, track.centerZ);
      }
    }

    const terrainMat = this.createSplatTerrainMaterial(
      splatTex,
      deepRoughTex,
      worldBounds,
      sdfTex,
      activeBounds,
      holeDir,
      hole.teeMen,
      menDir,
      hole.teeWomen,
      womenDir
    );
    // Cut the opening in both baked and procedural turf. Interpolate local
    // offsets to preserve precision on mobile GPUs with large world coordinates.
    const cupCenter = getPinPosition(hole);
    const compileTerrain = terrainMat.onBeforeCompile.bind(terrainMat);
    terrainMat.onBeforeCompile = (shader, renderer) => {
      compileTerrain(shader, renderer);
      shader.uniforms.uCup = { value: new THREE.Vector2(cupCenter.x, cupCenter.z) };
      shader.vertexShader = 'uniform vec2 uCup; varying vec2 vCupOffset;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          vCupOffset = (modelMatrix * vec4(transformed, 1.0)).xz - uCup;`);
      shader.fragmentShader = 'varying vec2 vCupOffset;\n' +
        shader.fragmentShader.replace('#include <color_fragment>', `
          if (dot(vCupOffset, vCupOffset) < 0.011236) discard;
          #include <color_fragment>`);
    };
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.activeHoleGroup.add(terrainMesh);

    // Crisp 3D textured & cross-slope-leveled roads and cart paths (max 4 draw calls)
    const coursePaths = course.environment?.paths ?? [];
    if (coursePaths.length > 0) {
      const roadGroup = buildCoursePaths({
        paths: coursePaths,
        sampleHeight: (x, z) => this.sampleRenderedHeight(x, z),
        tv: this.quality !== 'high',
        vergeColorTop: this.theme.palette.roughAccent,
        vergeColorBottom: this.theme.palette.rough,
      });
      this.activeHoleGroup.add(roadGroup);
    }

    // Water ponds across all holes (active hole uses planar Reflector / sparkling turquoise; neighboring holes use fast tinted mirrors)
    this.buildAllWaterPonds(hole);

    // Permanent grounded grass tee markers (yellow men / red women) & bag at active tee
    this.buildTeeDetails(hole);

    // Active green cup + flag, distant pins on other 8 holes, and optional green slope grid
    this.buildActivePins(hole);
    this.buildSecondaryPins(hole);
    if (this.greenGridVisible) this.buildGreenSlopeGrid(hole);

    // Auto-scattered tall wild grass tufts inside deep_rough OB meadows (distance-culled for TV/Medium)
    this.buildZoneVegetation(hole);

    // Full Dortmund infield trees & bushes across all 9 holes
    this.buildCourseTrees(hole);
  }

  private distanceToHoleCorridorSq(x: number, z: number, route: Vec2[]): number {
    let minSq = Infinity;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1];
      const b = route[i];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const px = x - a.x;
      const pz = z - a.z;
      const t = THREE.MathUtils.clamp((px * dx + pz * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const ex = px - t * dx;
      const ez = pz - t * dz;
      const dSq = ex * ex + ez * ez;
      if (dSq < minSq) minSq = dSq;
    }
    return minSq;
  }

  private buildZoneVegetation(hole: HoleDefinition): void {
    const zones = (getActiveCourse().sharedZones ?? []).filter(
      (sz) => (sz.surface === 'forest' || sz.surface === 'deep_rough' || sz.surface === 'ob') && sz.contour.length >= 3
    );
    if (zones.length === 0) return;

    const isFast = this.quality !== 'high';
    const pin = getPinPosition(hole);
    const route: Vec2[] = [hole.teeMen, hole.teeWomen, ...hole.fairwayPath, pin];
    const maxZoneDistSq = 150 * 150;

    const tufts: Array<{ x: number; y: number; z: number; scale: number; yaw: number; tint: number }> = [];
    const syltShrubs: Array<{ x: number; y: number; z: number; rx: number; h: number; rz: number; yaw: number; colIdx: number }> = [];
    const isSyltCourse = getActiveCourse().id === 'sylt';
    const isMorsumCourse = getActiveCourse().id === 'morsum';
    const course = getActiveCourse();
    const allPaths = course.environment?.paths ?? [];
    const segDistSq = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number => {
      const vx = bx - ax;
      const vz = bz - az;
      const l2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
      const ex = px - (ax + t * vx);
      const ez = pz - (az + t * vz);
      return ex * ex + ez * ez;
    };
    const isOnPath = (px: number, pz: number, pad: number): boolean => {
      for (const path of allPaths) {
        const pts = path.points;
        const r = (path.width ?? 3) * 0.5 + pad;
        const r2 = r * r;
        for (let k = 0; k < pts.length - 1; k++) {
          if (segDistSq(px, pz, pts[k].x, pts[k].z, pts[k + 1].x, pts[k + 1].z) < r2) return true;
        }
      }
      return false;
    };
    const isOnPlaySurface = (px: number, pz: number, teePad = 6.5): boolean => {
      for (const h of course.holes) {
        if (Math.hypot(px - h.teeMen.x, pz - h.teeMen.z) < teePad) return true;
        if (Math.hypot(px - h.teeWomen.x, pz - h.teeWomen.z) < teePad) return true;
        if (h.green.contour && h.green.contour.length >= 3 && pointInPolygon(px, pz, h.green.contour)) return true;
        for (const fc of h.fairwayContours ?? []) {
          if (fc.length >= 3 && pointInPolygon(px, pz, fc)) return true;
        }
        for (const b of h.bunkers) {
          if (b.contour && b.contour.length >= 3 && pointInPolygon(px, pz, b.contour)) return true;
        }
      }
      return false;
    };
    const woodland = new WoodlandGrid();
    const rnd = mulberry32(4242);
    for (const sz of zones) {
      const smooth = sampleOrganicContour(sz.contour, 4);
      const stats = computeContourZoneStats(smooth);
      if (sz.surface === 'forest' || sz.woodland) {
        // On Sylt (and Morsum hedgerow Knicks outside NE Wäldchen & main pine copses), render low coastal shrubs!
        const morsumBigWoods = isMorsumCourse && (
          sz.id === 'morsum-wald-ne' ||
          sz.id === 'morsum-copse-h9-h10' ||
          sz.id === 'morsum-copse-h2-h4' ||
          (stats.cx > 230 && stats.cz < -140)
        );
        if (isSyltCourse || (isMorsumCourse && !morsumBigWoods)) {
          const reach = isFast ? 260 : 420;
          if (this.distanceToHoleCorridorSq(stats.cx, stats.cz, route) >
              (reach + Math.hypot(stats.rx, stats.rz)) ** 2) continue;
          const spacing = isFast ? 7.5 : 5.2;
          for (let i = Math.floor((stats.cx - stats.rx) / spacing); i * spacing < stats.cx + stats.rx; i++) {
            for (let j = Math.floor((stats.cz - stats.rz) / spacing); j * spacing < stats.cz + stats.rz; j++) {
              const random = mulberry32((i * 73856093) ^ (j * 19349663));
              const x = (i + 0.15 + random() * 0.7) * spacing;
              const z = (j + 0.15 + random() * 0.7) * spacing;
              if (!pointInPolygon(x, z, smooth)) continue;
              if (isOnPlaySurface(x, z, 9.5) || isOnPath(x, z, 3.0)) continue;
              const isTall = random() > 0.84;
              syltShrubs.push({
                x,
                y: this.sampleRenderedHeight(x, z),
                z,
                rx: isTall ? 2.6 + random() * 1.4 : 2.2 + random() * 2.1,
                h: isTall ? 3.8 + random() * 2.2 : 1.5 + random() * 1.9,
                rz: isTall ? 2.4 + random() * 1.4 : 2.0 + random() * 1.9,
                yaw: random() * Math.PI * 2,
                colIdx: Math.floor(random() * 5)
              });
            }
          }
          continue;
        }
        // Jitter a world-aligned lattice. Cull individual sites so even a
        // large forest with its centre far from the hole has a visible edge.
        const reach = isFast ? 200 : 320;
        if (this.distanceToHoleCorridorSq(stats.cx, stats.cz, route) >
            (reach + Math.hypot(stats.rx, stats.rz)) ** 2) continue;
        const spacing = isFast ? 9 : 7;
        for (let i = Math.floor((stats.cx - stats.rx) / spacing); i * spacing < stats.cx + stats.rx; i++) {
          for (let j = Math.floor((stats.cz - stats.rz) / spacing); j * spacing < stats.cz + stats.rz; j++) {
            const random = mulberry32((i * 73856093) ^ (j * 19349663));
            const x = (i + .2 + random() * .6) * spacing;
            const z = (j + .2 + random() * .6) * spacing;
            const distanceSq = this.distanceToHoleCorridorSq(x, z, route);
            if (distanceSq > reach * reach || !pointInPolygon(x, z, smooth)) continue;
            if (isOnPlaySurface(x, z, 14.0) || isOnPath(x, z, 3.0)) continue;
            woodland.add(i, j, { x, z, y: this.sampleRenderedHeight(x, z), seed: random() },
              distanceSq <= (isFast ? 40 : 100) ** 2);
          }
        }
        continue;
      }
      if (isFast && this.distanceToHoleCorridorSq(stats.cx, stats.cz, route) > maxZoneDistSq) {
        continue;
      }
      const minX = stats.cx - stats.rx;
      const maxX = stats.cx + stats.rx;
      const minZ = stats.cz - stats.rz;
      const maxZ = stats.cz + stats.rz;
      const areaApprox = Math.max(100, (maxX - minX) * (maxZ - minZ) * 0.65);
      const isSyltZone = (getActiveCourse().id === 'sylt' || getActiveCourse().id === 'morsum') && sz.surface === 'deep_rough';
      const targetCount =
        this.quality === 'tv'
          ? Math.min(isSyltZone ? 40 : 26, Math.max(8, Math.round(areaApprox / (isSyltZone ? 72 : 115))))
          : this.quality === 'medium'
            ? Math.min(isSyltZone ? 90 : 52, Math.max(14, Math.round(areaApprox / (isSyltZone ? 34 : 65))))
            : Math.min(isSyltZone ? 210 : 130, Math.max(24, Math.round(areaApprox / (isSyltZone ? 14 : 26))));

      let placed = 0;
      let attempts = 0;
      while (placed < targetCount && attempts < targetCount * 6) {
        attempts++;
        const wx = minX + rnd() * (maxX - minX);
        const wz = minZ + rnd() * (maxZ - minZ);
        if (!pointInPolygon(wx, wz, smooth)) continue;
        if (isOnPlaySurface(wx, wz, 7.0) || isOnPath(wx, wz, 1.8)) continue;
        tufts.push({
          x: wx,
          y: this.sampleRenderedHeight(wx, wz),
          z: wz,
          scale: 0.85 + rnd() * 0.65,
          yaw: rnd() * Math.PI * 2,
          tint: 0.78 + rnd() * 0.34
        });
        placed++;
      }
    }

    woodland.build(this.activeHoleGroup, !isFast, getActiveCourse().id === 'dortmund');
    if (syltShrubs.length > 0) {
      const sGeo = new THREE.DodecahedronGeometry(1.0, 0);
      const sMat = isFast
        ? new THREE.MeshLambertMaterial({ color: '#ffffff' })
        : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.93, metalness: 0.0 });
      const sMesh = new THREE.InstancedMesh(sGeo, sMat, syltShrubs.length);
      sMesh.receiveShadow = !isFast;
      sMesh.castShadow = !isFast;
      const sDummy = new THREE.Object3D();
      const sCol = new THREE.Color();
      const palette = this.theme.id === 'nordic'
        ? ['#475b4d', '#586c5c', '#6c7e70', '#3d4f43', '#52634e']
        : ['#2e4a25', '#44632c', '#62794c', '#3a5528', '#5c6b32'];
      syltShrubs.forEach((s, idx) => {
        sDummy.position.set(s.x, s.y + s.h * 0.35, s.z);
        sDummy.rotation.set(0.15, s.yaw, 0.08);
        sDummy.scale.set(s.rx, s.h, s.rz);
        sDummy.updateMatrix();
        sMesh.setMatrixAt(idx, sDummy.matrix);
        sCol.set(palette[s.colIdx]);
        sMesh.setColorAt(idx, sCol);
      });
      sMesh.instanceMatrix.needsUpdate = true;
      if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
      sMesh.computeBoundingSphere();
      this.activeHoleGroup.add(sMesh);

      // Morsum signature: lush Hortensien (hydrangea) blossoms clinging directly onto green coastal bushes!
      if (isMorsumCourse && this.theme.id !== 'nordic') {
        const blooms: Array<{ x: number; y: number; z: number; s: number; colIdx: number }> = [];
        const bRnd = mulberry32(8191);
        for (const s of syltShrubs) {
          if (bRnd() > 0.52) continue;
          const heads = isFast ? 2 : 3;
          for (let k = 0; k < heads; k++) {
            const ang = bRnd() * Math.PI * 2;
            const rOff = s.rx * (0.45 + bRnd() * 0.42);
            blooms.push({
              x: s.x + Math.cos(ang) * rOff,
              y: s.y + s.h * (0.55 + bRnd() * 0.42),
              z: s.z + Math.sin(ang) * rOff,
              s: 0.48 + bRnd() * 0.34,
              colIdx: Math.floor(bRnd() * 6)
            });
          }
        }
        if (blooms.length > 0) {
          const bGeo = new THREE.DodecahedronGeometry(1.0, 0);
          const bMat = isFast
            ? new THREE.MeshLambertMaterial({ color: '#ffffff' })
            : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 });
          const bMesh = new THREE.InstancedMesh(bGeo, bMat, blooms.length);
          const bDummy = new THREE.Object3D();
          const bCol = new THREE.Color();
          const bPal = ['#d4336f', '#e76898', '#f5ebf0', '#9c62b0', '#bf3b68', '#eda0c2'];
          blooms.forEach((b, idx) => {
            bDummy.position.set(b.x, b.y, b.z);
            bDummy.scale.set(b.s * 1.15, b.s * 0.9, b.s * 1.15);
            bDummy.rotation.set(0, idx * 0.7, 0);
            bDummy.updateMatrix();
            bMesh.setMatrixAt(idx, bDummy.matrix);
            bCol.set(bPal[b.colIdx]);
            bMesh.setColorAt(idx, bCol);
          });
          bMesh.instanceMatrix.needsUpdate = true;
          if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true;
          bMesh.computeBoundingSphere();
          this.activeHoleGroup.add(bMesh);
        }
      }
    }
    if (tufts.length === 0) return;
    const isSyltDunes = (getActiveCourse().id === 'sylt' || getActiveCourse().id === 'morsum') && this.theme.id !== 'nordic';
    const tuftGeo = createDeepRoughTuftGeo(
      isSyltDunes ? '#bfa452' : this.theme.palette.roughAccent,
      isSyltDunes ? '#e6d285' : this.theme.palette.treeTop,
      isFast
    );
    const tuftMat = isFast
      ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.92,
          metalness: 0.0
        });

    const buckets = new Map<string, typeof tufts>();
    const cellSize = 90;
    for (const t of tufts) {
      const key = `${Math.floor(t.x / cellSize)}_${Math.floor(t.z / cellSize)}`;
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(t);
    }

    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    for (const list of buckets.values()) {
      const mesh = new THREE.InstancedMesh(tuftGeo, tuftMat, list.length);
      mesh.receiveShadow = !isFast;
      mesh.castShadow = false;
      mesh.frustumCulled = true;
      let sumX = 0;
      let sumZ = 0;
      list.forEach((t, idx) => {
        sumX += t.x;
        sumZ += t.z;
        dummy.position.set(t.x, t.y - 0.05, t.z);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.set(
          t.scale * (isSyltDunes ? 1.42 : 1.15),
          t.scale * (isSyltDunes ? 1.28 : 1.1),
          t.scale * (isSyltDunes ? 1.42 : 1.15)
        );
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        const dry = Math.sin(t.x * 0.26 + t.z * 0.13);
        if (isSyltDunes) {
          c.setRGB(t.tint * (1.16 + dry * 0.10), t.tint * (1.03 + dry * 0.08), t.tint * (0.64 - dry * 0.08));
        } else {
          c.setRGB(t.tint * (1.1 + dry * 0.25), t.tint, t.tint * (0.95 - dry * 0.16));
        }
        mesh.setColorAt(idx, c);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.activeHoleGroup.add(mesh);
      this.grassTileMeshes.push({ mesh, cx: sumX / list.length, cz: sumZ / list.length });
    }
    // Keep Morsum dunes clean golden coastal fescue (blossoms belong on green bushes/Hortensien, not scattered across dunes).
  }

  private buildAllWaterPonds(activeHole: HoleDefinition): void {
    const p = this.theme.palette;
    const isNordic = this.theme.id === 'nordic';
    const activeTee = getTeePosition(activeHole, this.teeCategory);
    const course = getActiveCourse();

    const pondEntries: Array<{
      holeNum?: number;
      x: number;
      z: number;
      rx: number;
      rz: number;
      rotation?: number;
      contour?: Vec2[];
    }> = [];

    for (const sz of course.sharedZones ?? []) {
      if (sz.surface === 'water' && sz.contour.length >= 3) {
        const st = computeContourZoneStats(sz.contour);
        pondEntries.push({ x: st.cx, z: st.cz, rx: st.rx, rz: st.rz, contour: sz.contour });
      }
    }
    for (const h of course.holes) {
      for (const w of h.water) {
        const bounds = w.contour && w.contour.length >= 3 ? computeContourZoneStats(w.contour) : null;
        pondEntries.push({
          holeNum: h.number, ...w,
          ...(bounds ? { x: bounds.cx, z: bounds.cz, rx: bounds.rx, rz: bounds.rz } : {}),
        });
      }
    }

    for (const w of pondEntries) {
      const isNearActive =
        w.holeNum === activeHole.number ||
        Math.hypot(w.x - activeHole.green.x, w.z - activeHole.green.z) < 120 ||
        Math.hypot(w.x - activeTee.x, w.z - activeTee.z) < 120;
      const shape = new THREE.Shape();
      if (w.contour && w.contour.length >= 3) {
        const sampled = sampleOrganicContour(w.contour, 6);
        // Compute signed area so outward edge normal points outside regardless of CW/CCW contour winding
        let area2 = 0;
        for (let i = 0; i < sampled.length; i++) {
          const a = sampled[i];
          const b = sampled[(i + 1) % sampled.length];
          area2 += a.x * b.z - b.x * a.z;
        }
        const windSign = area2 >= 0 ? 1 : -1;
        sampled.forEach((pt, idx) => {
          const prev = sampled[(idx - 1 + sampled.length) % sampled.length];
          const next = sampled[(idx + 1) % sampled.length];
          const e1x = pt.x - prev.x, e1z = pt.z - prev.z;
          const e2x = next.x - pt.x, e2z = next.z - pt.z;
          const l1 = Math.hypot(e1x, e1z) || 1;
          const l2 = Math.hypot(e2x, e2z) || 1;
          // Right-hand outward normal for CCW (x,z) area2>0 is (dz, -dx)
          const n1x = (e1z / l1) * windSign, n1z = (-e1x / l1) * windSign;
          const n2x = (e2z / l2) * windSign, n2z = (-e2x / l2) * windSign;
          let ox = n1x + n2x, oz = n1z + n2z;
          const ol = Math.hypot(ox, oz) || 1;
          ox /= ol;
          oz /= ol;
          // Tuck shoreline slightly under the continuous curved bank to eliminate diagonal mesh sawtooth
          const pad = Math.min(0.85, Math.min(l1, l2) * 0.25);
          const sx = pt.x + ox * pad - w.x;
          const sy = -(pt.z + oz * pad - w.z);
          if (idx === 0) shape.moveTo(sx, sy);
          else shape.lineTo(sx, sy);
        });
        shape.closePath();
      } else {
        const segs = 48;
        const wRot = w.rotation ?? 0;
        const padX = w.rx + 0.7;
        const padZ = w.rz + 0.7;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const lx = Math.cos(a) * padX;
          const lz = Math.sin(a) * padZ;
          const rx = lx * Math.cos(wRot) - lz * Math.sin(wRot);
          const rz = lx * Math.sin(wRot) + lz * Math.cos(wRot);
          if (i === 0) shape.moveTo(rx, -rz);
          else shape.lineTo(rx, -rz);
        }
        shape.closePath();
      }

      const geo = new THREE.ShapeGeometry(shape);
      const waterY = pondWaterLevel(w.x, w.z);

      if (isNearActive && this.theme.waterStyle === 'mirror-reflector' && this.quality === 'high') {
        const rtSize = 512;
        const reflector = new Reflector(geo, {
          clipBias: 0.003,
          textureWidth: rtSize,
          textureHeight: rtSize,
          color: p.water
        });
        const rMat = reflector.material as THREE.ShaderMaterial;
        rMat.uniforms.uDeepWater = { value: new THREE.Color(isNordic ? '#6d879b' : '#14201a') };
        rMat.uniforms.uSkySheen = { value: new THREE.Color(this.theme.lighting.skyHorizon) };
        rMat.uniforms.uFresnelBase = { value: isNordic ? 0.36 : 0.24 };
        rMat.vertexShader = `
          uniform mat4 textureMatrix;
          varying vec4 vUv;
          varying vec3 vWorldPos;
          #include <common>
          #include <logdepthbuf_pars_vertex>
          void main() {
            vUv = textureMatrix * vec4( position, 1.0 );
            vWorldPos = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
            #include <logdepthbuf_vertex>
          }
        `;
        rMat.fragmentShader = `
          uniform vec3 uDeepWater;
          uniform vec3 uSkySheen;
          uniform float uFresnelBase;
          uniform sampler2D tDiffuse;
          varying vec4 vUv;
          varying vec3 vWorldPos;
          #include <logdepthbuf_pars_fragment>
          void main() {
            #include <logdepthbuf_fragment>
            vec3 viewDir = normalize( cameraPosition - vWorldPos );
            float fresnel = clamp( uFresnelBase + (1.0 - uFresnelBase) * pow( 1.0 - max( viewDir.y, 0.0 ), 2.2 ), 0.0, 0.96 );
            vec3 refl = texture2DProj( tDiffuse, vUv ).rgb;
            vec3 reflCol = mix( refl, uSkySheen, 0.14 );
            vec3 finalCol = mix( uDeepWater, reflCol, fresnel );
            gl_FragColor = vec4( finalCol, 1.0 );
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `;
        rMat.needsUpdate = true;
        reflector.rotation.x = -Math.PI / 2;
        reflector.position.set(w.x, waterY, w.z);
        this.activeHoleGroup.add(reflector);
      } else if (this.theme.waterStyle === 'mirror-reflector' && this.quality !== 'high') {
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uDeepWater: { value: new THREE.Color(isNordic ? '#6d879b' : '#1b2c22') },
            uSkySheen: { value: new THREE.Color(this.theme.lighting.skyHorizon) },
            uWaterTint: { value: new THREE.Color(p.water) },
            uFresnelBase: { value: isNordic ? 0.36 : 0.26 }
          },
          vertexShader: `
            varying vec3 vWorldPos;
            void main() {
              vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform vec3 uDeepWater;
            uniform vec3 uSkySheen;
            uniform vec3 uWaterTint;
            uniform float uFresnelBase;
            varying vec3 vWorldPos;
            void main() {
              vec3 viewDir = normalize(cameraPosition - vWorldPos);
              float fresnel = clamp(uFresnelBase + (1.0 - uFresnelBase) * pow(1.0 - max(viewDir.y, 0.0), 2.2), 0.0, 0.94);
              vec3 reflCol = mix(uWaterTint, uSkySheen, 0.62);
              vec3 finalCol = mix(uDeepWater, reflCol, fresnel);
              gl_FragColor = vec4(finalCol, 1.0);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }
          `
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(w.x, waterY, w.z);
        this.activeHoleGroup.add(mesh);
      } else if (this.theme.waterStyle === 'turquoise-sparkle') {
        const uniforms = {
          uTime: { value: 0 },
          uDeepColor: { value: new THREE.Color(p.water) },
          uShallowColor: { value: new THREE.Color(p.waterShallow) },
          uRadii: { value: new THREE.Vector2(Math.max(4, w.rx), Math.max(4, w.rz)) }
        };
        this.sparkleWaterUniforms.push(uniforms);
        const mat = new THREE.ShaderMaterial({
          uniforms,
          vertexShader: `
            varying vec2 vLocal;
            void main() {
              vLocal = vec2(position.x, -position.y);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform float uTime;
            uniform vec3 uDeepColor;
            uniform vec3 uShallowColor;
            uniform vec2 uRadii;
            varying vec2 vLocal;
            void main() {
              float rad = clamp(length(vLocal / uRadii), 0.0, 1.15);
              float shoreRim = smoothstep(0.62, 1.02, rad);
              float w1 = sin(dot(vLocal, vec2(0.18, 0.09)) + uTime * 1.15);
              float w2 = sin(dot(vLocal, vec2(-0.11, 0.24)) - uTime * 0.9);
              float w3 = sin(dot(vLocal, vec2(0.31, -0.22)) + uTime * 1.4);
              float ripple = (w1 * 0.45 + w2 * 0.35 + w3 * 0.20) * 0.5 + 0.5;
              float shimmer = smoothstep(0.76, 0.98, ripple);
              vec3 col = mix(uDeepColor, uShallowColor, 0.22 + 0.54 * shoreRim + 0.14 * ripple);
              col += vec3(0.38, 0.48, 0.54) * shimmer * 0.26;
              gl_FragColor = vec4(col, 1.0);
            }
          `
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(w.x, waterY, w.z);
        this.activeHoleGroup.add(mesh);
      } else {
        const mat = new THREE.MeshStandardMaterial({
          color: p.water,
          roughness: isNordic ? 0.18 : 0.12,
          metalness: 0.45
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(w.x, waterY, w.z);
        this.activeHoleGroup.add(mesh);
      }
    }
  }

  private buildTeeDetails(hole: HoleDefinition): void {
    const isNordic = this.theme.id === 'nordic';
    const isTv = this.quality !== 'high';
    const teeSpecs: Array<{ tee: TeeBox; dir: Vec2; color: string }> = [
      { tee: hole.teeMen, dir: this.computeTeeDirection(hole.teeMen, hole), color: isNordic ? '#f0d45a' : '#eab308' },
      { tee: hole.teeWomen, dir: this.computeTeeDirection(hole.teeWomen, hole), color: '#d65148' }
    ];

    for (const spec of teeSpecs) {
      const markerMat = this.makeCourseMat({ color: spec.color, roughness: 0.45 });
      const rightX = -spec.dir.z;
      const rightZ = spec.dir.x;
      for (const side of [-2.2, 2.2]) {
        const mx = spec.tee.x - spec.dir.x * 0.45 + rightX * side;
        const mz = spec.tee.z - spec.dir.z * 0.45 + rightZ * side;
        const my = this.sampleRenderedHeight(mx, mz);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.087, 0.105, 12), markerMat);
        m.position.set(mx, my + 0.042, mz);
        m.castShadow = true;
        this.activeHoleGroup.add(m);
      }
    }

    if (!isNordic) {
      const bag = this.createGolfStandBag();
      bag.scale.setScalar(0.84);
      this.activeTeeBag = bag;
      this.positionActiveTeeBag(hole);
      this.activeHoleGroup.add(bag);

      // Fine wispy multi-blade grass collar blending both tee decks naturally into rough (single draw call)
      const perTee = isTv ? 30 : 210;
      const tuftCount = perTee * teeSpecs.length;
      const bw = 0.022;
      const bh = 0.15;
      const posArr = new Float32Array([
        // Blade 1 tilted left
        -bw, 0, 0,   bw, 0, 0,   -0.025, bh, 0.018,
        // Blade 2 tilted right
        -bw * 0.8, 0, 0.015,   bw * 0.8, 0, -0.015,   0.028, bh * 0.92, -0.015,
        // Blade 3 upright cross
         0, 0, -bw,  0, 0, bw,   0.01, bh * 1.05, 0.022
      ]);
      const p = this.theme.palette;
      const cBot = new THREE.Color(p.rough);
      const cTop = new THREE.Color(p.fairwayB);
      const colArr = new Float32Array([
        cBot.r, cBot.g, cBot.b,  cBot.r, cBot.g, cBot.b,  cTop.r, cTop.g, cTop.b,
        cBot.r, cBot.g, cBot.b,  cBot.r, cBot.g, cBot.b,  cTop.r, cTop.g, cTop.b,
        cBot.r, cBot.g, cBot.b,  cBot.r, cBot.g, cBot.b,  cTop.r, cTop.g, cTop.b
      ]);
      const tuftGeo = new THREE.BufferGeometry();
      tuftGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      tuftGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      tuftGeo.computeVertexNormals();
      const tuftMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide
      });
      const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
      tufts.receiveShadow = !isTv;

      const tuftRnd = mulberry32(4109);
      const dummy = new THREE.Object3D();
      let instanceIdx = 0;
      const teeCourse = getActiveCourse();
      for (const spec of teeSpecs) {
        const rightX = -spec.dir.z;
        const rightZ = spec.dir.x;
        const centerX = spec.tee.x + spec.dir.x * 0.7;
        const centerZ = spec.tee.z + spec.dir.z * 0.7;
        for (let i = 0; i < perTee; i++) {
          let localFwd: number;
          let localSide: number;
          const rimPick = tuftRnd();
          if (rimPick < 0.5) {
            localFwd = 5.45 + tuftRnd() * 0.95;
            localSide = (tuftRnd() - 0.5) * 9.4;
          } else if (rimPick < 0.75) {
            localFwd = -3.4 + tuftRnd() * 9.2;
            localSide = -4.38 - tuftRnd() * 0.85;
          } else {
            localFwd = -3.4 + tuftRnd() * 9.2;
            localSide = 4.38 + tuftRnd() * 0.85;
          }
          const tx = centerX + spec.dir.x * localFwd + rightX * localSide;
          const tz = centerZ + spec.dir.z * localFwd + rightZ * localSide;
          const ty = this.sampleRenderedHeight(tx, tz);
          const onFairway = teeCourse.holes.some((h) =>
            (h.fairwayContours ?? []).some((fc) => fc.length >= 3 && pointInPolygon(tx, tz, fc))
          );
          if (onFairway) {
            dummy.position.set(tx, ty - 10, tz);
            dummy.scale.set(0.001, 0.001, 0.001);
            dummy.updateMatrix();
            tufts.setMatrixAt(instanceIdx++, dummy.matrix);
            continue;
          }
          const s = 0.72 + tuftRnd() * 0.65;
          dummy.position.set(tx, ty - 0.02, tz);
          dummy.rotation.set(0, tuftRnd() * Math.PI * 2, 0);
          dummy.scale.set(s * (0.9 + tuftRnd() * 0.3), s, s * (0.9 + tuftRnd() * 0.3));
          dummy.updateMatrix();
          tufts.setMatrixAt(instanceIdx++, dummy.matrix);
        }
      }
      tufts.instanceMatrix.needsUpdate = true;
      this.activeHoleGroup.add(tufts);
    }
  }

  private createGolfStandBag(): THREE.Group {
    const bag = new THREE.Group();
    const parts = new PaintedParts();
    const metal = '#b7c8d1';
    const accent = this.theme.id === 'golden-hour' ? '#cb7041' : '#328877';
    parts.add(new THREE.CylinderGeometry(0.14, 0.11, 0.86, 12), '#20303b', 0, 0.48, 0);
    for (const y of [0.07, 0.88]) {
      parts.add(new THREE.CylinderGeometry(0.15, 0.15, 0.055, 12), accent, 0, y, 0);
    }
    parts.box('#eee9dc', 0, 0.36, 0.09, 0.16, 0.42, 0.16);
    parts.box(accent, 0, 0.51, 0.175, 0.16, 0.045, 0.02);
    for (let i = 0; i < 6; i++) {
      const x = Math.cos(i * Math.PI / 3) * 0.085;
      const z = Math.sin(i * Math.PI / 3) * 0.085;
      const len = 0.39 - i * 0.035;
      parts.add(new THREE.CylinderGeometry(0.008, 0.008, len, 6), metal, x, 0.91 + len / 2, z);
      parts.box(i < 2 ? accent : metal, x * 1.22, 0.91 + len, z, 0.085, 0.045, 0.055);
    }
    for (const side of [-1, 1]) {
      parts.add(new THREE.CylinderGeometry(0.012, 0.01, 0.95, 6).rotateX(0.52).rotateZ(side * 0.14),
        metal, side * 0.12, 0.32, -0.22);
    }
    const model = parts.mesh(this.quality !== 'high');
    model.rotation.x = 0.24;
    bag.add(model);
    return bag;
  }

  private buildActivePins(hole: HoleDefinition): void {
    const pin = getPinPosition(hole);
    const groundY = this.sampleRenderedHeight(pin.x, pin.z);
    const normal = this.sampleRenderedNormal(pin.x, pin.z);

    // Slope-aligned cup + liner with polygonOffset so it never clips into curved/sloped greens
    const cupGroup = new THREE.Group();
    cupGroup.position.set(pin.x, groundY + 0.008, pin.z);
    cupGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);

    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(0.104, 0.101, 0.2, 32, 1, true),
      new THREE.MeshLambertMaterial({ color: '#596056', side: THREE.BackSide })
    );
    wall.position.y = -0.1;
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(0.104, 32),
      new THREE.MeshBasicMaterial({ color: '#0d1216' })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.199;
    cupGroup.add(wall, floor);

    const cupLiner = new THREE.Mesh(
      new THREE.RingGeometry(0.102, 0.118, 24),
      new THREE.MeshBasicMaterial({
        color: '#f3f4f6',
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4
      })
    );
    cupLiner.rotation.x = -Math.PI / 2;
    cupLiner.position.y = 0.002;
    cupLiner.renderOrder = 5;
    cupGroup.add(cupLiner);
    this.activeHoleGroup.add(cupGroup);

    const pinParts = new PaintedParts();
    for (let i = 0; i < 5; i++) {
      pinParts.add(new THREE.CylinderGeometry(0.024, 0.024, 0.51, 8, 1, true),
        i % 2 ? '#273b3f' : '#f5f6f2', 0, (i - 2) * 0.51, 0);
    }
    pinParts.add(new THREE.SphereGeometry(0.045, 8, 5), '#fff4da', 0, 1.275, 0);
    const pole = pinParts.mesh(this.quality !== 'high');
    pole.position.set(pin.x, groundY + 1.275, pin.z);
    pole.castShadow = true;
    this.activeHoleGroup.add(pole);

    const flagGeo = new THREE.PlaneGeometry(0.95, 0.56, 8, 3);
    flagGeo.translate(0.475, 0, 0);
    const flagMat = this.makeCourseMat({
      color: this.theme.palette.flag,
      side: THREE.DoubleSide,
      roughness: 0.68
    });
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(pin.x, groundY + 2.22, pin.z);
    flag.castShadow = true;
    this.flagClothMesh = flag;
    this.activeHoleGroup.add(flag);
  }

  private buildSecondaryPins(activeHole: HoleDefinition): void {
    const others = getActiveHoles().filter((h) => h.number !== activeHole.number);
    if (others.length === 0) return;

    const poleGeo = new THREE.CylinderGeometry(0.02, 0.022, 2.4, 6);
    const poleMat = this.makeCourseMat({ color: '#eceee9', roughness: 0.5 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, others.length);

    const cupGeo = new THREE.CircleGeometry(0.102, 14);
    cupGeo.rotateX(-Math.PI / 2);
    const cupMat = new THREE.MeshBasicMaterial({
      color: '#10161a',
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    });
    const cups = new THREE.InstancedMesh(cupGeo, cupMat, others.length);

    const flagGeo = new THREE.PlaneGeometry(0.76, 0.45);
    flagGeo.translate(0.38, 0, 0);
    const flagMat = this.makeCourseMat({
      color: this.theme.id === 'sunlit' ? '#f59e0b' : this.theme.palette.flag,
      side: THREE.DoubleSide,
      roughness: 0.72
    });
    const flags = new THREE.InstancedMesh(flagGeo, flagMat, others.length);

    const dummy = new THREE.Object3D();
    others.forEach((h, idx) => {
      const pin = getPinPosition(h);
      const y = this.sampleRenderedHeight(pin.x, pin.z);
      dummy.position.set(pin.x, y + 0.015, pin.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      cups.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(pin.x, y + 1.2, pin.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(pin.x, y + 2.15, pin.z);
      dummy.rotation.set(0, idx * 0.45, 0);
      dummy.updateMatrix();
      flags.setMatrixAt(idx, dummy.matrix);
    });
    cups.instanceMatrix.needsUpdate = true;
    poles.instanceMatrix.needsUpdate = true;
    flags.instanceMatrix.needsUpdate = true;
    this.activeHoleGroup.add(cups, poles, flags);
  }

  private buildGreenSlopeGrid(hole: HoleDefinition): void {
    const grid = new THREE.Group();
    const g = hole.green;
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: this.theme.id === 'nordic' ? 0.55 : 0.64
    });
    const contourPoly = g.contour && g.contour.length >= 3 ? sampleOrganicContour(g.contour, 4) : null;
    const isInsideGreen = (wx: number, wz: number, lx: number, lz: number) => {
      if (contourPoly) return pointInPolygon(wx, wz, contourPoly);
      return (lx * lx) / (g.rx * g.rx) + (lz * lz) / (g.rz * g.rz) <= 0.94;
    };
    const points: number[] = [];
    const colors: number[] = [];
    const sin = Math.sin(g.rotation ?? 0);
    const cos = Math.cos(g.rotation ?? 0);
    // Compare each vertex with the cup, regardless of viewing direction.
    const pin = getPinPosition(hole);
    const pinHeight = sampleMacroTerrainHeight(pin.x, pin.z);
    const low = new THREE.Color('#56d8ff');
    const level = new THREE.Color('#f3fff2');
    const high = new THREE.Color('#ff9b48');
    const color = new THREE.Color();
    lineMat.depthWrite = false;
    lineMat.toneMapped = false;
    // One batch for both grid axes. Break lines at concave edges.
    for (const alongX of [true, false]) {
      const across = alongX ? g.rz : g.rx;
      const along = alongX ? g.rx : g.rz;
      for (let row = -across; row <= across; row += 2.4) {
        let prev: number[] | undefined;
        for (let j = 0; j <= 2 * along; j++) {
          const x = alongX ? j - along : row;
          const z = alongX ? row : j - along;
          const wx = g.x + x * cos - z * sin;
          const wz = g.z + x * sin + z * cos;
          if (!isInsideGreen(wx, wz, x, z)) {
            prev = undefined;
            continue;
          }
          const h = sampleMacroTerrainHeight(wx, wz);
          const y = Math.max(h, this.sampleRenderedHeight(wx, wz)) + 0.035;
          const relative = h - pinHeight;
          color.copy(level).lerp(relative < 0 ? low : high,
            THREE.MathUtils.smoothstep(Math.abs(relative), 0.005, 0.14));
          if (prev) {
            points.push(prev[0], prev[1], prev[2], wx, y, wz);
            colors.push(prev[3], prev[4], prev[5], color.r, color.g, color.b);
          }
          prev = [wx, y, wz, color.r, color.g, color.b];
        }
      }
    }
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    lines.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    grid.add(new THREE.LineSegments(lines, lineMat));
    grid.visible = this.greenGridVisible;
    this.greenGridMesh = grid;
    this.activeHoleGroup.add(grid);
  }

  private buildCourseTrees(hole: HoleDefinition): void {
    const pin = getPinPosition(hole);
    const trees: TreeInstanceInput[] = [];
    const seen = new Set<string>();

    // Protect sightlines from BOTH men's and women's tees toward the fairway/pin
    const sightlines = [hole.teeMen, hole.teeWomen].map((t) => {
      const d = this.computeTeeDirection(t, hole);
      const len = Math.hypot(pin.x - t.x, pin.z - t.z) || 1;
      return { tee: t, dirX: d.x, dirZ: d.z, sightLen: len };
    });

    const addTree = (x: number, z: number, height: number, seed: number, kind: TreeInstanceInput['kind']) => {
      const key = `${kind === 'bush' ? 'b' : 't'}_${Math.round(x * 0.45)}_${Math.round(z * 0.45)}`;
      if (seen.has(key)) return;
      seen.add(key);

      const perpMin = kind === 'bush' ? 6 : 12;
      const pinClear = kind === 'bush' ? 12 : 18;
      for (const s of sightlines) {
        const relX = x - s.tee.x;
        const relZ = z - s.tee.z;
        const proj = relX * s.dirX + relZ * s.dirZ;
        const perp = Math.abs(-relX * s.dirZ + relZ * s.dirX);
        const sightMax = kind === 'bush' ? 16 : Math.min(54, s.sightLen * 0.55);
        if (proj > -8 && proj < sightMax && perp < perpMin) return;
      }
      if (Math.hypot(x - pin.x, z - pin.z) < pinClear) return;

      trees.push({
        x,
        z,
        y: this.sampleRenderedHeight(x, z),
        height,
        seed,
        kind
      });
    };

    const resolveKind = (raw: string | undefined, idx: number): TreeInstanceInput['kind'] => {
      if (raw === 'bush') return 'bush';
      if (raw === 'cypress') return 'cypress';
      if (raw === 'pine') return 'pine';
      if (raw === 'poplar' || (raw === 'deciduous' && idx % 4 === 0)) return 'poplar';
      return 'broadleaf';
    };

    const isSyltTreeCourse = getActiveCourse().id === 'sylt' || getActiveCourse().id === 'morsum';
    const resolveHeight = (kind: TreeInstanceInput['kind'], scale: number | undefined, baseTreeH: number): number => {
      if (isSyltTreeCourse) {
        return kind === 'bush' ? (scale ?? 1) * 2.8 : (scale ?? 1) * 8.2;
      }
      return kind === 'bush' ? (scale ?? 1) * 2.1 : (scale ?? 1) * baseTreeH;
    };

    // Active hole authored trees & bushes
    hole.trees.forEach((t, idx) => {
      const k = resolveKind(t.kind, idx);
      addTree(t.x, t.z, resolveHeight(k, t.scale, 14.5), hole.number * 100 + idx * 7.3, k);
    });

    // Course-level backdrop trees & bushes + vegetation from all other holes
    const course = getActiveCourse();
    (course.trees ?? []).forEach((t, idx) => {
      const k = resolveKind(t.kind, idx);
      addTree(t.x, t.z, resolveHeight(k, t.scale, 14.2), 9000 + idx * 9.7, k);
    });
    for (const h of course.holes) {
      if (h.number === hole.number) continue;
      h.trees.forEach((t, idx) => {
        const k = resolveKind(t.kind, idx);
        addTree(t.x, t.z, resolveHeight(k, t.scale, 14.2), h.number * 100 + idx * 11.1, k);
      });
    }

    this.lastActiveTrees = trees;
    this.rebuildCollidableTrees();
    this.rebuildActiveTrees(hole, trees);
    this.ensurePackTreesLoaded();
  }

  private rebuildActiveTrees(hole: HoleDefinition, trees: TreeInstanceInput[]): void {
    disposeGroupResources(this.activeTreesGroup);
    const pin = getPinPosition(hole);
    const route: Vec2[] = [hole.teeMen, hole.teeWomen, ...hole.fairwayPath, pin];
    const isFast = this.quality !== 'high';
    const woodlandReachSq = (isFast ? 200 : 320) ** 2;
    const hideWoodlandTreesBeyondSq = (isFast ? 35 : 70) ** 2;
    const woodlandZones = (getActiveCourse().sharedZones ?? [])
      .filter((sz) => (sz.surface === 'forest' || sz.woodland) && sz.contour.length >= 3)
      .map((sz) => {
        const smooth = sampleOrganicContour(sz.contour, 4);
        const stats = computeContourZoneStats(smooth);
        return { smooth, minX: stats.cx - stats.rx, maxX: stats.cx + stats.rx, minZ: stats.cz - stats.rz, maxZ: stats.cz + stats.rz };
      });
    const isInsideWoodland = (x: number, z: number): boolean => {
      for (const wz of woodlandZones) {
        if (x < wz.minX || x > wz.maxX || z < wz.minZ || z > wz.maxZ) continue;
        if (pointInPolygon(x, z, wz.smooth)) return true;
      }
      return false;
    };
    if (this.quality === 'tv' || this.quality === 'medium') {
      // Classify once per hole, keeping the full collision set even for distant trees.
      const radiusSq = (this.quality === 'medium' ? 65 : 55) ** 2;
      const near: TreeInstanceInput[] = [];
      const far: TreeInstanceInput[] = [];
      // The separate collision set stays complete. Skip remote course trees
      // beyond the foreground and treeline on Castrop's 1.9 km-wide map.
      const farLimit = getActiveCourse().id === 'castrop' ? 600 ** 2 : Infinity;
      for (const tree of trees) {
        const distance = this.distanceToHoleCorridorSq(tree.x, tree.z, route);
        if (distance > farLimit) continue;
        // Skip duplicate tree meshes already covered by SummerWood canopy (keep foreground & collisions intact).
        if (distance > hideWoodlandTreesBeyondSq && distance <= woodlandReachSq && isInsideWoodland(tree.x, tree.z)) {
          continue;
        }
        (distance < radiusSq ? near : far).push(tree);
      }
      this.lastNearActiveTrees = near;
      this.lastFarActiveTrees = far;
      this.activeTreesGroup.add(
        buildThemedTreesGroup(near, this.theme, { quality: this.quality, isBackdrop: false }),
        buildThemedTreesGroup(far, this.theme, { quality: 'tv', isBackdrop: true })
      );
    } else {
      // Keep full .glb geometry everywhere in high, but disable shadows on trees outside the ±125 m shadow frustum.
      const radiusSq = 135 * 135;
      const near: TreeInstanceInput[] = [];
      const far: TreeInstanceInput[] = [];
      for (const tree of trees) {
        const distance = this.distanceToHoleCorridorSq(tree.x, tree.z, route);
        if (distance > hideWoodlandTreesBeyondSq && distance <= woodlandReachSq && isInsideWoodland(tree.x, tree.z)) {
          continue;
        }
        (distance < radiusSq ? near : far).push(tree);
      }
      this.lastNearActiveTrees = near;
      this.lastFarActiveTrees = far;
      this.activeTreesGroup.add(
        buildThemedTreesGroup(near, this.theme, { quality: 'high', isBackdrop: false }),
        buildThemedTreesGroup(far, this.theme, { quality: 'high', isBackdrop: true })
      );
    }
  }
}
