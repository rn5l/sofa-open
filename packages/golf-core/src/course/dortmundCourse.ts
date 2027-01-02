import castropJson from './castrop.course.json';
import castropHeightmap from './castrop.heightmap.json';
import dortmundJson from './dortmund.course.json';
import dortmundHeightmap from './dortmund.heightmap.json';
import pebbleBeachJson from './pebble-beach.course.json';
import pebbleBeachHeightmap from './pebble-beach.heightmap.json';
import syltJson from './sylt.course.json';
import syltHeightmap from './sylt.heightmap.json';
import morsumJson from './morsum.course.json';
import morsumHeightmap from './morsum.heightmap.json';
import norderneyJson from './norderney.course.json';
import norderneyHeightmap from './norderney.heightmap.json';
import westerwinkelJson from './westerwinkel.course.json';
import westerwinkelHeightmap from './westerwinkel.heightmap.json';
import type {
  CoastlineSpec,
  CourseDefinition,
  CourseEnvironmentSpec,
  ElevationNode,
  HazardReason,
  HoleDefinition,
  RaceTrackSpec,
  SurfaceType,
  TeeBox,
  TeeBoxCategory,
  TerrainHeightmap,
  Vec2
} from '../types/golf';

const DEFAULT_RACE_TRACK: RaceTrackSpec = {
  centerX: 0,
  centerZ: 0,
  straightHalfLen: 206,
  radius: 138,
  halfWidth: 11.5
};

function createDefaultEnvironment(course: Partial<CourseDefinition>): CourseEnvironmentSpec {
  const track = course.environment?.raceTrack ?? course.raceTrack;
  return {
    backdrop: course.environment?.backdrop ?? 'racecourse-park',
    bounds: course.environment?.bounds ?? { minX: -440, maxX: 640, minZ: -250, maxZ: 250 },
    baseElevation: course.environment?.baseElevation ?? 0,
    undulationAmp: course.environment?.undulationAmp ?? 1.0,
    ...(course.environment?.verticalScale !== undefined ? { verticalScale: course.environment.verticalScale } : {}),
    ...(track ? { raceTrack: track } : {}),
    ...(course.environment?.outerTrack ? { outerTrack: course.environment.outerTrack } : {}),
    ...(course.environment?.parkOuterOval ? { parkOuterOval: course.environment.parkOuterOval } : {}),
    ...(course.environment?.coastline ? { coastline: course.environment.coastline } : {}),
    ...(course.environment?.perimeterTrees ? { perimeterTrees: course.environment.perimeterTrees } : {}),
    ...(course.environment?.playableBounds ? { playableBounds: course.environment.playableBounds } : {}),
    ...(course.environment?.paths ? { paths: course.environment.paths } : {}),
    ...(course.environment?.referenceOverlays ? { referenceOverlays: course.environment.referenceOverlays } : {})
  };
}

function ensureZoneBounds<T extends { x?: number; z?: number; rx?: number; rz?: number; contour?: Vec2[] }>(zone: T): T {
  const c = zone.contour;
  if (
    c &&
    c.length >= 3 &&
    (!Number.isFinite(zone.x) || !Number.isFinite(zone.z) || !Number.isFinite(zone.rx) || !Number.isFinite(zone.rz))
  ) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of c) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    return {
      ...zone,
      x: Number.isFinite(zone.x) ? zone.x : (minX + maxX) * 0.5,
      z: Number.isFinite(zone.z) ? zone.z : (minZ + maxZ) * 0.5,
      rx: Number.isFinite(zone.rx) ? zone.rx : Math.max(1.5, (maxX - minX) * 0.5),
      rz: Number.isFinite(zone.rz) ? zone.rz : Math.max(1.5, (maxZ - minZ) * 0.5)
    };
  }
  return zone;
}

function normalizeCourse(raw: CourseDefinition): CourseDefinition {
  const env = createDefaultEnvironment(raw);
  const holes = raw.holes.map((h) => ({
    ...h,
    green: ensureZoneBounds(h.green),
    bunkers: (h.bunkers ?? []).map((b) => ensureZoneBounds(b)),
    water: (h.water ?? []).map((w) => ensureZoneBounds(w))
  }));
  return {
    ...raw,
    id: raw.id || 'dortmund',
    name: raw.name || 'Golfrange Dortmund',
    location: raw.location || 'Dortmund-Wambel, Germany',
    par: raw.par || raw.holes.reduce((s, h) => s + h.par, 0),
    environment: env,
    ...(raw.heightmap ? { heightmap: raw.heightmap } : {}),
    elevationNodes: raw.elevationNodes ?? [],
    sharedZones: raw.sharedZones ?? [],
    structures: raw.structures ?? [],
    trees: raw.trees ?? [],
    holes
  };
}

const COURSE_REGISTRY: Record<string, CourseDefinition> = {
  dortmund: normalizeCourse({
    ...(dortmundJson as unknown as CourseDefinition),
    heightmap: dortmundHeightmap as TerrainHeightmap
  }),
  castrop: normalizeCourse({
    ...(castropJson as unknown as CourseDefinition),
    elevationNodes: [],
    heightmap: castropHeightmap as TerrainHeightmap
  }),
  'pebble-beach': normalizeCourse({
    ...(pebbleBeachJson as unknown as CourseDefinition),
    elevationNodes: [],
    heightmap: pebbleBeachHeightmap as TerrainHeightmap
  }),
  sylt: normalizeCourse({
    ...(syltJson as unknown as CourseDefinition),
    elevationNodes: [],
    heightmap: syltHeightmap as TerrainHeightmap
  }),
  morsum: normalizeCourse({
    ...(morsumJson as unknown as CourseDefinition),
    elevationNodes: [],
    heightmap: morsumHeightmap as TerrainHeightmap
  }),
  norderney: normalizeCourse({
    ...(norderneyJson as unknown as CourseDefinition),
    elevationNodes: [],
    heightmap: norderneyHeightmap as TerrainHeightmap
  }),
  westerwinkel: normalizeCourse({
    ...(westerwinkelJson as unknown as CourseDefinition),
    elevationNodes: [],
    heightmap: westerwinkelHeightmap as TerrainHeightmap
  })
};

let activeCourse: CourseDefinition = COURSE_REGISTRY.dortmund;

/** Mutable alias kept in sync with activeCourse.raceTrack for existing callers. */
export const RACE_TRACK: RaceTrackSpec = {
  ...(activeCourse.environment?.raceTrack ?? activeCourse.raceTrack ?? DEFAULT_RACE_TRACK)
};

/** Mutable alias kept for backwards compatibility with callers importing INNER_SAND_OVAL. */
export const INNER_SAND_OVAL: RaceTrackSpec = RACE_TRACK;

/** Active course's holes array (mutated in-place on course switch so legacy imports stay live). */
export const DORTMUND_HOLES: HoleDefinition[] = [...activeCourse.holes];

export function getAvailableCourses(): Array<{ id: string; name: string; location: string; holesCount: number; par: number }> {
  return Object.values(COURSE_REGISTRY).map((c) => ({
    id: c.id,
    name: c.name,
    location: c.location,
    holesCount: c.holes.length,
    par: c.par
  }));
}

export function playableCourse(id: unknown): CourseDefinition | undefined {
  if (typeof id !== 'string' || (id !== 'dortmund' && id !== 'castrop' && id !== 'pebble-beach' && id !== 'sylt' && id !== 'morsum' && id !== 'norderney' && id !== 'westerwinkel')) return;
  return COURSE_REGISTRY[id];
}

export function getActiveCourse(): CourseDefinition {
  return activeCourse;
}

export function getActiveHoles(): HoleDefinition[] {
  return activeCourse.holes;
}

export function setActiveCourseData(course: CourseDefinition): CourseDefinition {
  const normalized = normalizeCourse(course);
  COURSE_REGISTRY[normalized.id] = normalized;
  activeCourse = normalized;
  DORTMUND_HOLES.splice(0, DORTMUND_HOLES.length, ...normalized.holes);
  const nextTrack = normalized.environment?.raceTrack ?? normalized.raceTrack;
  if (nextTrack) {
    setRaceTrackConfig(nextTrack);
  }
  return activeCourse;
}

export function setActiveCourse(courseId: string): CourseDefinition {
  const found = COURSE_REGISTRY[courseId];
  if (!found) {
    return activeCourse;
  }
  return setActiveCourseData(found);
}

export function setDortmundHoles(holes: HoleDefinition[]): void {
  activeCourse.holes = holes;
  DORTMUND_HOLES.splice(0, DORTMUND_HOLES.length, ...holes);
}

export function getRaceTrackConfig(): RaceTrackSpec {
  return { ...RACE_TRACK };
}

export function setRaceTrackConfig(next: RaceTrackSpec): void {
  RACE_TRACK.centerX = next.centerX;
  RACE_TRACK.centerZ = next.centerZ;
  RACE_TRACK.straightHalfLen = Math.max(20, next.straightHalfLen);
  RACE_TRACK.radius = Math.max(40, next.radius);
  RACE_TRACK.halfWidth = Math.max(3, next.halfWidth);
  if (activeCourse.environment?.raceTrack) {
    activeCourse.environment.raceTrack = { ...RACE_TRACK };
  }
  if (activeCourse.raceTrack) {
    activeCourse.raceTrack = { ...RACE_TRACK };
  }
}

export function ovalNormalizedRadius(
  x: number,
  z: number,
  centerX: number,
  straightHalfLen: number,
  radius: number,
  centerZ = 0,
  eastCurveScale = 1
): number {
  const relX = x - centerX;
  const clampedX = Math.max(-straightHalfLen, Math.min(straightHalfLen, relX));
  const dx = (relX - clampedX) / (relX > straightHalfLen ? eastCurveScale : 1);
  return Math.hypot(dx, z - centerZ) / radius;
}

export function getOvalPoint(
  t: number,
  centerX: number,
  straightHalfLen: number,
  radius: number,
  centerZ = 0,
  eastCurveScale = 1
): { x: number; z: number; nx: number; nz: number } {
  const L = straightHalfLen * 2;
  const arc = Math.PI * radius;
  const total = 2 * L + 2 * arc;
  let d = ((t % 1) + 1) % 1 * total;

  if (d < L) {
    return { x: centerX - straightHalfLen + d, z: centerZ + radius, nx: 0, nz: 1 };
  }
  d -= L;
  if (d < arc) {
    const a = Math.PI / 2 - (d / arc) * Math.PI;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const normalX = cos / eastCurveScale;
    const normalLength = Math.hypot(normalX, sin);
    return {
      x: centerX + straightHalfLen + cos * radius * eastCurveScale,
      z: centerZ + sin * radius,
      nx: normalX / normalLength,
      nz: sin / normalLength
    };
  }
  d -= arc;
  if (d < L) {
    return { x: centerX + straightHalfLen - d, z: centerZ - radius, nx: 0, nz: -1 };
  }
  d -= L;
  const a = -Math.PI / 2 - (d / arc) * Math.PI;
  return {
    x: centerX - straightHalfLen + Math.cos(a) * radius,
    z: centerZ + Math.sin(a) * radius,
    nx: Math.cos(a),
    nz: Math.sin(a)
  };
}

const contourCache = new WeakMap<Vec2[], Vec2[]>();
// Only cache bounds for internal, immutable samples. Editor control points
// are mutable and the spline can extend beyond their bounding box.
const smoothBounds = new WeakMap<Vec2[], { minX: number; maxX: number; minZ: number; maxZ: number }>();

/** Closed Catmull-Rom spline sampling for smooth organic bunker/water/green/fairway shapes. */
export function sampleOrganicContour(pts: Vec2[], subdivisionsPerSeg = 4): Vec2[] {
  if (pts.length < 3) return pts;
  const out: Vec2[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < subdivisionsPerSeg; s++) {
      const t = s / subdivisionsPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      out.push({ x, z });
    }
  }
  return out;
}

function getCachedSmoothContour(pts: Vec2[]): Vec2[] {
  let cached = contourCache.get(pts);
  if (!cached) {
    cached = sampleOrganicContour(pts, 4);
    const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const p of cached) {
      bounds.minX = Math.min(bounds.minX, p.x);
      bounds.minZ = Math.min(bounds.minZ, p.z);
      bounds.maxX = Math.max(bounds.maxX, p.x);
      bounds.maxZ = Math.max(bounds.maxZ, p.z);
    }
    smoothBounds.set(cached, bounds);
    contourCache.set(pts, cached);
  }
  return cached;
}

export function invalidateContourCache(pts?: Vec2[]): void {
  if (pts) contourCache.delete(pts);
}

export function pointInPolygon(x: number, z: number, poly: Vec2[]): boolean {
  const b = smoothBounds.get(poly);
  if (b && (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ)) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function sdPolygonExact(px: number, pz: number, poly: Vec2[]): number {
  const n = poly.length;
  if (n < 3) return -999;
  let minDistSq = Infinity;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = poly[j].x;
    const az = poly[j].z;
    const bx = poly[i].x;
    const bz = poly[i].z;
    if ((az > pz) !== (bz > pz) && px < ((bx - ax) * (pz - az)) / (bz - az + 1e-12) + ax) {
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

function isInsideZone(
  x: number,
  z: number,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  rot: number | undefined,
  contour: Vec2[] | undefined,
  scale = 1
): boolean {
  if (contour && contour.length >= 3) {
    const smooth = getCachedSmoothContour(contour);
    if (scale === 1) {
      return pointInPolygon(x, z, smooth);
    }
    const sx = cx + (x - cx) / scale;
    const sz = cz + (z - cz) / scale;
    return pointInPolygon(sx, sz, smooth);
  }
  return ellipseDist(x, z, cx, cz, rx * scale, rz * scale, rot ?? 0) <= 1.0;
}

export function getTeePosition(hole: HoleDefinition, tee: TeeBoxCategory): TeeBox {
  return tee === 'women' ? hole.teeWomen : hole.teeMen;
}

export function getPinPosition(hole: HoleDefinition): Vec2 {
  return {
    x: hole.green.x + hole.green.pinOffset.x,
    z: hole.green.z + hole.green.pinOffset.z
  };
}

function pointToSegmentDistance(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { dist: number; t: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    return { dist: Math.hypot(px - ax, pz - az), t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const cx = ax + t * dx;
  const cz = az + t * dz;
  return { dist: Math.hypot(px - cx, pz - cz), t };
}

function ellipseDist(px: number, pz: number, cx: number, cz: number, rx: number, rz: number, rot = 0): number {
  const dx = px - cx;
  const dz = pz - cz;
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return Math.hypot(lx / Math.max(1, rx), lz / Math.max(1, rz));
}

function getZoneBounds(contour: Vec2[]): { cx: number; cz: number; rx: number; rz: number } {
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

export function evalElevationNode(x: number, z: number, node: ElevationNode): number {
  const radius = Math.max(1.5, node.radius);
  const dx = x - node.x;
  const dz = z - node.z;
  let normDist: number;
  if (node.shape === 'ridge' || (node.aspect && node.aspect !== 1)) {
    const rot = -(node.rotation ?? 0);
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const asp = Math.max(0.25, node.aspect ?? 2.2);
    normDist = Math.hypot(lx / (radius * asp), lz / radius);
  } else {
    normDist = Math.hypot(dx, dz) / radius;
  }
  if (normDist >= 1.0) return 0;

  if (node.shape === 'plateau') {
    if (normDist <= 0.45) return node.deltaY;
    const t = 1 - (normDist - 0.45) / 0.55;
    return node.deltaY * t * t * (3 - 2 * t);
  }
  const u = 1 - normDist;
  const smooth = u * u * (3 - 2 * u);
  return node.deltaY * smooth * smooth;
}

interface CoastlineSdfCache {
  minX: number;
  minZ: number;
  spanX: number;
  spanZ: number;
  cols: number;
  rows: number;
  data: Float32Array;
  polys: Vec2[][];
}

const coastlineCache = new WeakMap<CoastlineSpec, CoastlineSdfCache>();

export function invalidateCoastlineCache(coastline?: CoastlineSpec): void {
  if (coastline) coastlineCache.delete(coastline);
}

function getCoastlineGrid(coastline: CoastlineSpec): CoastlineSdfCache {
  let cached = coastlineCache.get(coastline);
  if (cached) return cached;
  const bounds = activeCourse.environment?.bounds ?? { minX: -560, maxX: 660, minZ: -520, maxZ: 520 };
  const pad = 40;
  const minX = bounds.minX - pad;
  const maxX = bounds.maxX + pad;
  const minZ = bounds.minZ - pad;
  const maxZ = bounds.maxZ + pad;
  const cols = 192;
  const rows = 192;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const polys = coastline.landPolygons.map((p) => (p.length >= 3 ? getCachedSmoothContour(p) : p));
  const data = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const wz = minZ + (r / (rows - 1)) * spanZ;
    for (let c = 0; c < cols; c++) {
      const wx = minX + (c / (cols - 1)) * spanX;
      let sd = -999;
      for (let i = 0; i < polys.length; i++) {
        const d = sdPolygonExact(wx, wz, polys[i]);
        if (d > sd) sd = d;
      }
      data[r * cols + c] = sd;
    }
  }
  cached = { minX, minZ, spanX, spanZ, cols, rows, data, polys };
  coastlineCache.set(coastline, cached);
  return cached;
}

export function sampleCoastlineSignedDistance(x: number, z: number, coastline: CoastlineSpec): number {
  const g = getCoastlineGrid(coastline);
  const fx = ((x - g.minX) / g.spanX) * (g.cols - 1);
  const fz = ((z - g.minZ) / g.spanZ) * (g.rows - 1);
  if (fx <= 0 || fx >= g.cols - 1 || fz <= 0 || fz >= g.rows - 1) {
    // Evaluate exact signed distance outside the inner SDF grid so coastlines
    // drawn beyond `environment.bounds` (e.g. Norderney island) stay continuous.
    let sd = -999;
    for (let i = 0; i < g.polys.length; i++) {
      const poly = g.polys[i];
      if (poly.length < 3) continue;
      const d = sdPolygonExact(x, z, poly);
      if (d > sd) sd = d;
    }
    return sd;
  }
  const c0 = Math.floor(fx);
  const r0 = Math.floor(fz);
  const tx = fx - c0;
  const tz = fz - r0;
  const i00 = r0 * g.cols + c0;
  const v00 = g.data[i00];
  const v10 = g.data[i00 + 1];
  const v01 = g.data[i00 + g.cols];
  const v11 = g.data[i00 + g.cols + 1];
  const a = v00 + (v10 - v00) * tx;
  const b = v01 + (v11 - v01) * tx;
  return a + (b - a) * tz;
}

const heightmapCache = new WeakMap<TerrainHeightmap, Float32Array>();

function decodeHeightmapGrid(hm: TerrainHeightmap): Float32Array {
  let cached = heightmapCache.get(hm);
  if (cached) return cached;

  const expected = hm.cols * hm.rows;
  const byteLen = expected * 2;
  let bytes: Uint8Array;
  const nodeBuffer = (globalThis as { Buffer?: { from(s: string, enc: string): Uint8Array } }).Buffer;
  if (typeof atob === 'function') {
    const bin = atob(hm.dataBase64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
  } else if (nodeBuffer) {
    bytes = nodeBuffer.from(hm.dataBase64, 'base64');
  } else {
    throw new Error('No base64 decoder available for TerrainHeightmap');
  }

  const out = new Float32Array(expected);
  const minY = hm.minY;
  const scaleY = hm.scaleY;
  if (hm.encoding === 'pred2d-varint') {
    const q = new Int32Array(expected);
    const cols = hm.cols;
    let pos = 0;
    const len = bytes.length;
    for (let idx = 0; idx < expected; idx++) {
      let u = 0;
      let shift = 0;
      while (pos < len) {
        const b = bytes[pos++];
        u |= (b & 0x7f) << shift;
        if ((b & 0x80) === 0) break;
        shift += 7;
      }
      const delta = (u >>> 1) ^ -(u & 1);
      const r = Math.floor(idx / cols);
      const c = idx - r * cols;
      const pred =
        r === 0 && c === 0
          ? 0
          : r === 0
            ? q[idx - 1]
            : c === 0
              ? q[idx - cols]
              : q[idx - 1] + q[idx - cols] - q[idx - cols - 1];
      const val = pred + delta;
      q[idx] = val;
      out[idx] = minY + val * scaleY;
    }
  } else {
    const count = Math.min(expected, Math.floor(Math.min(bytes.length, byteLen) / 2));
    for (let i = 0; i < count; i++) {
      const u16 = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
      out[i] = minY + u16 * scaleY;
    }
  }
  heightmapCache.set(hm, out);
  return out;
}

function sampleHeightmap(x: number, z: number, hm: TerrainHeightmap): number {
  const grid = decodeHeightmapGrid(hm);
  const spanX = Math.max(1e-6, hm.maxX - hm.minX);
  const spanZ = Math.max(1e-6, hm.maxZ - hm.minZ);
  let fx = ((x - hm.minX) / spanX) * (hm.cols - 1);
  let fz = ((z - hm.minZ) / spanZ) * (hm.rows - 1);
  if (fx < 0) fx = 0;
  else if (fx > hm.cols - 1) fx = hm.cols - 1;
  if (fz < 0) fz = 0;
  else if (fz > hm.rows - 1) fz = hm.rows - 1;

  const c0 = Math.floor(fx);
  const r0 = Math.floor(fz);
  const c1 = c0 + 1 < hm.cols ? c0 + 1 : c0;
  const r1 = r0 + 1 < hm.rows ? r0 + 1 : r0;
  const tx = fx - c0;
  const tz = fz - r0;

  const i00 = r0 * hm.cols + c0;
  const i10 = r0 * hm.cols + c1;
  const i01 = r1 * hm.cols + c0;
  const i11 = r1 * hm.cols + c1;

  const v00 = grid[i00];
  const v10 = grid[i10];
  const v01 = grid[i01];
  const v11 = grid[i11];
  const a = v00 + (v10 - v00) * tx;
  const b = v01 + (v11 - v01) * tx;
  const vScale = activeCourse.environment?.verticalScale ?? 1;
  return (a + (b - a) * tz) * vScale;
}

function sampleBaseUndulationHeight(x: number, z: number): number {
  const env = activeCourse.environment;
  if (activeCourse.heightmap) {
    let h = sampleHeightmap(x, z, activeCourse.heightmap);
    if (env?.coastline) {
      const sdLand = sampleCoastlineSignedDistance(x, z, env.coastline);
      const trans = Math.max(6, env.coastline.cliffTransitionM);
      const oceanY = env.coastline.seaLevelY - 4.5;
      if (env.coastline.cliffHeightM === 0) {
        // Real bare-earth DEM already encodes the exact cliff bluffs: keep land untouched
        // (sdLand >= 0 -> 100% DEM height) and drop smoothly to seabed only offshore.
        if (sdLand < 0) {
          const t = Math.max(0, Math.min(1, (sdLand + trans) / trans));
          const smoothDrop = t * t * (3 - 2 * t);
          h = oceanY + (h - oceanY) * smoothDrop;
        }
      } else {
        const t = Math.max(0, Math.min(1, (sdLand + trans * 0.35) / trans));
        const smoothCliff = t * t * (3 - 2 * t);
        const bluffY = h + env.coastline.cliffHeightM;
        h = oceanY + (bluffY - oceanY) * smoothCliff;
      }
    }
    return h;
  }

  const amp = env?.undulationAmp ?? 1.0;
  const baseElev = env?.baseElevation ?? 0;

  const rawBase =
    (0.72 * Math.sin(x * 0.013) * Math.cos(z * 0.015) +
      0.38 * Math.cos((x - z * 0.8) * 0.022) +
      0.18 * Math.sin((x + z) * 0.031)) *
    amp;

  let flatFactor = 0;
  const track = env?.raceTrack;
  if (track) {
    const trackNorm = ovalNormalizedRadius(x, z, track.centerX, track.straightHalfLen, track.radius, track.centerZ);
    const trackDist = Math.abs(trackNorm - 1) * track.radius;
    const trackZone = track.halfWidth + 10;
    if (trackDist < trackZone) {
      const b = 1 - trackDist / trackZone;
      flatFactor = Math.max(flatFactor, b * b * (3 - 2 * b));
    }
  }

  const outerOval = env?.parkOuterOval ?? (env?.backdrop === 'racecourse-park' ? { centerX: 88, centerZ: 0, straightHalfLen: 272, radius: 192 } : undefined);
  if (outerOval) {
    const parkOuter = ovalNormalizedRadius(
      x,
      z,
      outerOval.centerX,
      outerOval.straightHalfLen,
      outerOval.radius,
      outerOval.centerZ
    );
    if (parkOuter > 1.02) {
      const b = Math.min(1, (parkOuter - 1.02) / 0.08);
      flatFactor = Math.max(flatFactor, b * b * (3 - 2 * b));
    }
  }

  let h = baseElev + rawBase * (1 - flatFactor);

  // Coastal cliff rise from ocean floor across cliffTransitionM onto coastal bluffs
  if (env?.coastline) {
    const sdLand = sampleCoastlineSignedDistance(x, z, env.coastline);
    const trans = Math.max(6, env.coastline.cliffTransitionM);
    const t = Math.max(0, Math.min(1, (sdLand + trans * 0.35) / trans));
    const smoothCliff = t * t * (3 - 2 * t);
    const oceanY = env.coastline.seaLevelY - 4.5;
    const bluffY = h + env.coastline.cliffHeightM;
    h = oceanY + (bluffY - oceanY) * smoothCliff;
  }

  return h;
}

/** A level surface positioned relative to the surrounding terrain at the pond center. */
export function pondWaterLevel(x: number, z: number): number {
  let level = sampleBaseUndulationHeight(x, z);
  for (const node of activeCourse.elevationNodes ?? []) {
    level += evalElevationNode(x, z, node);
  }
  return level - 0.18;
}

function evalBunkerBowlDelta(
  x: number,
  z: number,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  rot: number,
  depth: number,
  contour?: Vec2[]
): number {
  const reach = Math.max(rx, rz) * 1.35 + 4;
  if (Math.abs(x - cx) > reach || Math.abs(z - cz) > reach) return 0;

  if (contour && contour.length >= 3) {
    const sd = sdPolygonExact(x, z, getCachedSmoothContour(contour));
    const lipMargin = 1.6;
    if (sd <= -lipMargin) return 0;
    const coreR = Math.max(2.0, Math.min(rx, rz) * 0.72);
    const u = Math.max(0, Math.min(1, (sd + lipMargin) / (coreR + lipMargin)));
    const s = u * u * (3 - 2 * u);
    return -s * 0.85 * depth;
  }

  const bd = ellipseDist(x, z, cx, cz, rx * 1.12, rz * 1.12, rot);
  if (bd < 1.0) {
    const bowl = Math.max(0, 1 - bd * bd);
    return -bowl * bowl * 0.85 * depth;
  }
  return 0;
}

// Match the unscaled rounded tee deck in CourseBuilder.roundedTeeSdf.
function teeDeckDistance(h: HoleDefinition, tee: TeeBox, x: number, z: number): number {
  const dx = x - tee.x, dz = z - tee.z;
  if (Math.abs(dx) > 13 || Math.abs(dz) > 13) return 99;
  const target = h.fairwayPath[1] ?? getPinPosition(h);
  const tx = target.x - tee.x, tz = target.z - tee.z;
  const len = Math.hypot(tx, tz) || 1;
  const a = Math.abs((dx * tx + dz * tz) / len - .7) - 4.4;
  const b = Math.abs((dz * tx - dx * tz) / len) - 3.3;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - 1.1;
}

let rawGreenTerrainPreview = false;

/** Editor-only A/B toggle to preview original un-flattened terrain beneath greens. */
export function setRawGreenTerrainPreview(enabled: boolean): void {
  rawGreenTerrainPreview = enabled;
}

export function getRawGreenTerrainPreview(): boolean {
  return rawGreenTerrainPreview;
}

/**
 * Smooth macro park height (used for the terrain mesh, Green Grid, camera, and ball physics).
 * Combines base terrain/coastline, course elevationNodes, water basins, bunker bowls, tees, greens,
 * and hole/green interior elevationNodes cleanly into one continuous surface.
 */
export function sampleMacroTerrainHeight(x: number, z: number): number {
  const baseHeight = sampleBaseUndulationHeight(x, z);
  let height = baseHeight;
  const env = activeCourse.environment;
  const isCoastal = env?.backdrop === 'coastal-links';
  const hasHeightmap = Boolean(activeCourse.heightmap);

  // 1. Course-wide terrain sculpting nodes (hills, coastal bluffs, valleys, ridges)
  if (activeCourse.elevationNodes) {
    for (const node of activeCourse.elevationNodes) {
      height += evalElevationNode(x, z, node);
    }
  }

  // 3. Bunkers (shared + holes), hole fairway/mound elevationNodes, tees, and greens with interior contours
  if (activeCourse.sharedZones) {
    for (const sz of activeCourse.sharedZones) {
      if (sz.surface === 'bunker' && sz.contour.length >= 3) {
        const zb = getZoneBounds(sz.contour);
        height += evalBunkerBowlDelta(x, z, zb.cx, zb.cz, zb.rx, zb.rz, 0, sz.depth ?? 0.65, sz.contour);
      }
    }
  }

  for (const h of activeCourse.holes) {
    if (h.elevationNodes) {
      for (const node of h.elevationNodes) {
        height += evalElevationNode(x, z, node);
      }
    }

    for (const b of h.bunkers) {
      height += evalBunkerBowlDelta(x, z, b.x, b.z, b.rx, b.rz, b.rotation ?? 0, b.depth ?? 0.65, b.contour);
    }

    // Green surface + tilt + interior elevationNodes (tiers, crowns, false fronts)
    const g = h.green;
    const gDist = ellipseDist(x, z, g.x, g.z, Math.max(6, g.rx), Math.max(6, g.rz), g.rotation ?? 0);
    if (!rawGreenTerrainPreview) {
      if (hasHeightmap && g.terrainWeight !== undefined) {
        // Grade only the DEM component. Retain the bunker cuts, terrain edits
        // and green pins, with a smooth transition beyond the actual fringe.
        const apron = 22;
        const radius = Math.max(g.rx, g.rz);
        if (Math.abs(x - g.x) < radius * 2 + apron && Math.abs(z - g.z) < radius * 2 + apron) {
          const distance = g.contour && g.contour.length >= 3
            ? -sdPolygonExact(x, z, getCachedSmoothContour(g.contour))
            : (gDist - 1) * Math.min(g.rx, g.rz);
          const t = Math.min(1, 1 - (distance - 1) / apron);
          if (t > 0) {
            const center = sampleBaseUndulationHeight(g.x, g.z);
            const tilt = (x - g.x) * g.slopeX + (z - g.z) * g.slopeZ;
            const weight = Math.max(0, Math.min(1, g.terrainWeight));
            height += t * t * (3 - 2 * t) * (g.elevation + tilt + (center - baseHeight) * (1 - weight));
          }
        }
      } else if (hasHeightmap) {
        if (gDist < 1.35) {
          const blend = Math.max(0, 1 - Math.max(0, gDist - 0.9) / 0.45);
          const smooth = blend * blend * (3 - 2 * blend);
          const localTilt = (x - g.x) * g.slopeX + (z - g.z) * g.slopeZ;
          height += (0.10 + 0.35 * localTilt) * smooth;
        }
      } else if (gDist < 1.9) {
        const blend = Math.max(0, 1 - Math.max(0, gDist - 1.05) / 0.85);
        const smooth = blend * blend * (3 - 2 * blend);
        const localTilt = (x - g.x) * g.slopeX + (z - g.z) * g.slopeZ;
        const greenBase = sampleBaseUndulationHeight(g.x, g.z) + sumCourseAndHoleNodes(g.x, g.z, h);
        const targetGreenY =
          (isCoastal ? greenBase + Math.max(0.25, g.elevation) : Math.max(0.75, greenBase + Math.max(0.35, g.elevation))) +
          localTilt;
        const flatten = g.terrainWeight !== undefined ? 1 - Math.max(0, Math.min(1, g.terrainWeight)) : 1;
        height = height * (1 - smooth * flatten) + targetGreenY * smooth * flatten;
      }
    }
    if (g.elevationNodes) {
      for (const node of g.elevationNodes) {
        height += evalElevationNode(x, z, node);
      }
    }
  }

  // Tee leveling pads run after greens so a tee next to a neighbouring green stays flat and embedded.
  for (const h of activeCourse.holes) {
    for (let i = 0; i < 2; i++) {
      const teeBox = i === 0 ? h.teeMen : h.teeWomen;
      const deck = activeCourse.id === 'castrop' && teeBox.rx == null && teeBox.rz == null;
      const falloff = deck
        ? (teeDeckDistance(h, teeBox, x, z) - .4) / 4.6
        : Math.hypot((x - teeBox.x) / (teeBox.rx ?? (i === 0 ? 5.8 : 5.4)),
            (z - teeBox.z) / (teeBox.rz ?? (i === 0 ? 4.8 : 4.4))) - .85;
      if (falloff < 1) {
        const blend = 1 - Math.max(0, falloff);
        const smooth = blend * blend * (3 - 2 * blend);
        const targetTeeY = sampleBaseUndulationHeight(teeBox.x, teeBox.z) + sumCourseAndHoleNodes(teeBox.x, teeBox.z, h);
        height = height * (1 - smooth) + targetTeeY * smooth;
      }
    }
  }

  // Cut ponds after the green and tee grading with a continuous S-curve bank so shorelines never step or sawtooth.
  const carvePond = (cx: number, cz: number, rx: number, rz: number, depth: number,
    rotation = 0, contour?: Vec2[]) => {
    // Wide/elongated creeks follow local valley elevation and carve a deeper channel so
    // coarse terrain triangles can never bridge over narrow bends (e.g. Sylt H18 creek).
    const isSlopedCreek = Math.max(rx, rz) > 45;
    const bankWidth = isSlopedCreek ? 4.4 : 3.2;
    const reach = Math.hypot(rx, rz) + bankWidth + 3;
    if (Math.abs(x - cx) > reach || Math.abs(z - cz) > reach) return;
    const signedDistance = contour && contour.length >= 3
      ? sdPolygonExact(x, z, getCachedSmoothContour(contour))
      : (1 - ellipseDist(x, z, cx, cz, rx, rz, rotation)) * Math.min(rx, rz);
    if (signedDistance < -bankWidth) return;
    const level = isSlopedCreek ? pondWaterLevel(x, z) : pondWaterLevel(cx, cz);
    const maxDepth = Math.max(0.15, depth);
    if (signedDistance >= 0) {
      const u = Math.min(1, signedDistance / 4.2);
      const smooth = u * u * (3 - 2 * u);
      const bed = level - (isSlopedCreek ? 0.42 : 0.04) - (maxDepth + 0.08) * smooth;
      height = Math.min(height, bed);
    } else {
      const t = 1 + signedDistance / bankWidth;
      const weight = t * t * (3 - 2 * t);
      const rimTarget = height < level + 0.08 ? level + 0.08 : level + 0.06 + (height - level) * 0.28;
      height = height * (1 - weight) + rimTarget * weight;
      // Continuous dip to meet the water surface cleanly below waterline at signedDistance === 0
      const dipStart = isSlopedCreek ? 0.55 : 0.65;
      if (t > dipStart) {
        const u2 = (t - dipStart) / (1 - dipStart);
        const w2 = u2 * u2 * (3 - 2 * u2);
        height = height * (1 - w2) + (level - (isSlopedCreek ? 0.34 : 0.04)) * w2;
      }
    }
  };

  for (const zone of activeCourse.sharedZones ?? []) {
    if (zone.surface !== 'water' || zone.contour.length < 3) continue;
    const { cx, cz, rx, rz } = getZoneBounds(zone.contour);
    carvePond(cx, cz, rx, rz, zone.depth ?? .35, 0, zone.contour);
  }
  for (const hole of activeCourse.holes) {
    for (const pond of hole.water) {
      const { cx, cz, rx, rz } = pond.contour && pond.contour.length >= 3
        ? getZoneBounds(pond.contour) : { cx: pond.x, cz: pond.z, rx: pond.rx, rz: pond.rz };
      carvePond(cx, cz, rx, rz, pond.depth ?? .35, pond.rotation, pond.contour);
    }
  }
  return height;
}

function sumCourseAndHoleNodes(x: number, z: number, hole: HoleDefinition): number {
  let sum = 0;
  if (activeCourse.elevationNodes) {
    for (const node of activeCourse.elevationNodes) {
      sum += evalElevationNode(x, z, node);
    }
  }
  if (hole.elevationNodes) {
    for (const node of hole.elevationNodes) {
      sum += evalElevationNode(x, z, node);
    }
  }
  return sum;
}

function classifyWorldSurface(
  x: number,
  z: number,
  height: number,
  activeHole?: HoleDefinition
): { height: number; surface: SurfaceType; hazardReason: HazardReason | null } {
  const env = activeCourse.environment;

  // Coastline ocean hazard check (Pebble Beach / coastal links)
  if (env?.coastline) {
    const sdLand = sampleCoastlineSignedDistance(x, z, env.coastline);
    if (sdLand < -0.5 || height <= env.coastline.seaLevelY + 0.05) {
      return { height: Math.max(height, env.coastline.seaLevelY), surface: 'water', hazardReason: 'water' };
    }
  }

  // Water hazards (shared zones + all holes)
  if (activeCourse.sharedZones) {
    for (const sz of activeCourse.sharedZones) {
      if (sz.surface === 'water' && sz.contour.length >= 3 && pointInPolygon(x, z, getCachedSmoothContour(sz.contour))) {
        return { height, surface: 'water', hazardReason: 'water' };
      }
    }
  }
  for (const h of activeCourse.holes) {
    for (const w of h.water) {
      if (isInsideZone(x, z, w.x, w.z, w.rx, w.rz, w.rotation, w.contour, 1)) {
        return { height, surface: 'water', hazardReason: 'water' };
      }
    }
  }

  let surface: SurfaceType = 'rough';

  // Greens & fringes (all holes + shared practice greens)
  for (const h of activeCourse.holes) {
    const g = h.green;
    if (isInsideZone(x, z, g.x, g.z, g.rx, g.rz, g.rotation, g.contour, 1)) {
      return { height, surface: 'green', hazardReason: null };
    }
    if (isInsideZone(x, z, g.x, g.z, g.rx, g.rz, g.rotation, g.contour, 1.18)) {
      surface = 'fringe';
    }
  }
  if (activeCourse.sharedZones) {
    for (const sz of activeCourse.sharedZones) {
      if (sz.surface === 'green' && sz.contour.length >= 3 && pointInPolygon(x, z, getCachedSmoothContour(sz.contour))) {
        return { height, surface: 'green', hazardReason: null };
      }
    }
  }

  // Bunkers (all holes + shared zones)
  for (const h of activeCourse.holes) {
    for (const b of h.bunkers) {
      if (isInsideZone(x, z, b.x, b.z, b.rx, b.rz, b.rotation, b.contour, 1)) {
        return { height, surface: 'bunker', hazardReason: null };
      }
    }
  }
  if (activeCourse.sharedZones) {
    for (const sz of activeCourse.sharedZones) {
      if (sz.surface === 'bunker' && sz.contour.length >= 3 && pointInPolygon(x, z, getCachedSmoothContour(sz.contour))) {
        return { height, surface: 'bunker', hazardReason: null };
      }
    }
  }

  // Tee boxes across all holes
  for (const h of activeCourse.holes) {
    for (let i = 0; i < 2; i++) {
      const tee = i === 0 ? h.teeMen : h.teeWomen;
      const td = activeCourse.id === 'castrop' && tee.rx == null && tee.rz == null
        ? 1 + teeDeckDistance(h, tee, x, z)
        : Math.hypot((x - tee.x) / (tee.rx ?? 4.8), (z - tee.z) / (tee.rz ?? 3.6));
      if (td <= 1.0) {
        return { height, surface: 'tee', hazardReason: null };
      }
    }
  }

  if (surface === 'fringe') {
    return { height, surface: 'fringe', hazardReason: null };
  }

  // Fairway corridors across all holes
  for (const h of activeCourse.holes) {
    if (h.fairwayContours && h.fairwayContours.length > 0) {
      for (const poly of h.fairwayContours) {
        if (poly.length >= 3 && pointInPolygon(x, z, getCachedSmoothContour(poly))) {
          return { height, surface: 'fairway', hazardReason: null };
        }
      }
      continue;
    }
    const pts = h.fairwayPath;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const { dist, t } = pointToSegmentDistance(x, z, a.x, a.z, b.x, b.z);
      const hw = a.halfWidth + (b.halfWidth - a.halfWidth) * t;
      if (dist <= hw) {
        return { height, surface: 'fairway', hazardReason: null };
      }
    }
  }

  // Shared fairway / driving_range surface zones
  if (activeCourse.sharedZones) {
    for (const sz of activeCourse.sharedZones) {
      if (
        (sz.surface === 'fairway' || sz.surface === 'driving_range') &&
        sz.contour.length >= 3 &&
        pointInPolygon(x, z, getCachedSmoothContour(sz.contour))
      ) {
        return { height, surface: 'fairway', hazardReason: null };
      }
    }
  }

  // Active hole OB strips
  if (activeHole?.obStrips) {
    for (const ob of activeHole.obStrips) {
      if (Math.abs(x - ob.x) <= ob.rx && Math.abs(z - ob.z) <= ob.rz) {
        return { height, surface: 'ob', hazardReason: 'ob' };
      }
    }
  }

  // Course-level deep rough / unplayable OB meadow zones
  if (activeCourse.sharedZones) {
    for (const sz of activeCourse.sharedZones) {
      if (
        (sz.surface === 'deep_rough' || sz.surface === 'ob') &&
        sz.contour.length >= 3 &&
        pointInPolygon(x, z, getCachedSmoothContour(sz.contour))
      ) {
        return {
          height,
          surface: 'ob',
          hazardReason: sz.surface === 'deep_rough' ? 'deep_rough' : 'ob'
        };
      }
    }
  }

  // Horse racecourse track, narrow outer perimeter track, & far outer boundary OB
  const track = env?.raceTrack;
  if (track) {
    const trackNorm = ovalNormalizedRadius(x, z, track.centerX, track.straightHalfLen, track.radius, track.centerZ);
    if (Math.abs(trackNorm - 1) * track.radius < track.halfWidth) {
      return { height, surface: 'ob', hazardReason: 'track' };
    }
  }
  const outerTrack = env?.outerTrack;
  if (outerTrack) {
    const outerNorm = ovalNormalizedRadius(
      x, z, outerTrack.centerX, outerTrack.straightHalfLen, outerTrack.radius,
      outerTrack.centerZ, outerTrack.eastCurveScale
    );
    if (Math.abs(outerNorm - 1) * outerTrack.radius < outerTrack.halfWidth) {
      return { height, surface: 'ob', hazardReason: 'track' };
    }
  }

  if (env?.playableBounds && env.playableBounds.length >= 3 && !pointInPolygon(x, z, env.playableBounds)) {
    return { height, surface: 'ob', hazardReason: 'ob' };
  }

  if (env?.parkOuterOval) {
    const parkOuter = ovalNormalizedRadius(
      x,
      z,
      env.parkOuterOval.centerX,
      env.parkOuterOval.straightHalfLen,
      env.parkOuterOval.radius,
      env.parkOuterOval.centerZ
    );
    if (parkOuter > 1.04) {
      return { height, surface: 'ob', hazardReason: 'ob' };
    }
  } else if (env?.bounds) {
    const b = env.bounds;
    if (x < b.minX + 10 || x > b.maxX - 10 || z < b.minZ + 10 || z > b.maxZ - 10) {
      return { height, surface: 'ob', hazardReason: 'ob' };
    }
  }

  return { height, surface: 'rough', hazardReason: null };
}

/**
 * Evaluates terrain elevation (meters) and surface type across the active unified park/links course.
 */
export function sampleWorldTerrain(
  x: number,
  z: number,
  activeHole?: HoleDefinition
): { height: number; surface: SurfaceType } {
  const height = sampleMacroTerrainHeight(x, z);
  const res = classifyWorldSurface(x, z, height, activeHole);
  return { height: res.height, surface: res.surface };
}

/**
 * Returns the specific hazard reason ('water', 'deep_rough', 'track', 'ob') at (x, z), or null if playable.
 */
export function getHazardReason(hole: HoleDefinition, x: number, z: number): HazardReason | null {
  const height = sampleMacroTerrainHeight(x, z);
  return classifyWorldSurface(x, z, height, hole).hazardReason;
}

export function sampleTeeDeckElevation(
  _x: number,
  _z: number,
  _hole: HoleDefinition,
  _teeCategory: TeeBoxCategory = 'men'
): number {
  return 0;
}

export function sampleHoleTerrain(
  hole: HoleDefinition,
  x: number,
  z: number,
  teeCategory: TeeBoxCategory = 'men'
): { height: number; surface: SurfaceType } {
  const base = sampleWorldTerrain(x, z, hole);
  return {
    height: base.height + sampleTeeDeckElevation(x, z, hole, teeCategory),
    surface: base.surface
  };
}

export function sampleTerrainNormal(hole: HoleDefinition, x: number, z: number): { nx: number; ny: number; nz: number } {
  const eps = 0.25;
  const hL = sampleHoleTerrain(hole, x - eps, z).height;
  const hR = sampleHoleTerrain(hole, x + eps, z).height;
  const hD = sampleHoleTerrain(hole, x, z - eps).height;
  const hU = sampleHoleTerrain(hole, x, z + eps).height;
  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  const len = Math.hypot(-dx, 1, -dz);
  return { nx: -dx / len, ny: 1 / len, nz: -dz / len };
}
