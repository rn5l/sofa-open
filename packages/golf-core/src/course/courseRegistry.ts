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
  CourseDefinition,
  CourseEnvironmentSpec,
  HoleDefinition,
  RaceTrackSpec,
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

