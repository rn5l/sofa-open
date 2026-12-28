import {
  getPinPosition,
  isFieldAssetId,
  resolveZoneAssetId,
  type CourseDefinition,
  type GameQuality,
  type HoleDefinition
} from '@golf2/golf-core';
import { CourseCullGuards } from '../../scene/builders/CourseCullGuards';
import { evaluateZoneVegetation, type CullMode } from '../../scene/builders/AreaAssetBuilder';
import { getPolyCenter, type ValidationIssue } from './types';

/**
 * Live validation reusing the exact same `CourseCullGuards` and sampling rules
 * as 3D rendering, so swallowed zones and tree overlaps are caught immediately.
 */
export function validateCourseForEditor(
  course: CourseDefinition,
  activeHole: HoleDefinition,
  quality: GameQuality,
  cullMode: CullMode
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const guards = new CourseCullGuards(course);
  const pin = getPinPosition(activeHole);
  const route = [activeHole.teeMen, activeHole.teeWomen, ...activeHole.fairwayPath, pin];

  // 1. Hole metadata checks
  for (const h of course.holes) {
    if (!h.name || !h.name.trim()) {
      issues.push({
        severity: 'error',
        code: 'hole-name-missing',
        message: `Loch ${h.number}: Name fehlt.`,
        at: h.green
      });
    }
    if (!Number.isFinite(h.distanceMen) || h.distanceMen <= 0 || !Number.isFinite(h.distanceWomen) || h.distanceWomen <= 0) {
      issues.push({
        severity: 'error',
        code: 'hole-distance-missing',
        message: `Loch ${h.number}: Längenangabe (Herren/Damen) fehlt oder ist 0.`,
        at: h.teeMen
      });
    }
  }

  // 2. SharedZone duplicate IDs, broken contours & swallowed vegetation zones
  const seenIds = new Map<string, number>();
  (course.sharedZones ?? []).forEach((sz, index) => {
    const prev = seenIds.get(sz.id);
    if (prev !== undefined) {
      issues.push({
        severity: 'error',
        code: 'duplicate-zone-id',
        message: `Doppelte Zonen-ID „${sz.id}“ (Zone #${prev + 1} & #${index + 1}).`,
        at: getPolyCenter(sz.contour),
        selection: { kind: 'sharedZone', index }
      });
    } else {
      seenIds.set(sz.id, index);
    }
    if (sz.contour.length < 3) {
      issues.push({
        severity: 'error',
        code: 'invalid-zone-contour',
        message: `Zone „${sz.id}“ hat weniger als 3 Konturpunkte.`,
        at: sz.contour[0],
        selection: { kind: 'sharedZone', index }
      });
      return;
    }
    const assetId = resolveZoneAssetId(sz, course);
    if (isFieldAssetId(assetId) || assetId === 'play_surface' || assetId === 'water_pond') {
      return;
    }
    // Check course-wide first to catch genuinely swallowed zones vs distance-culled ones
    const fullReport = evaluateZoneVegetation(sz, course, route, quality, 'course-wide', guards);
    if (fullReport.totalCount === 0) {
      issues.push({
        severity: 'warning',
        code: 'swallowed-zone',
        message:
          fullReport.blockedByBufferCount > 0
            ? `Zone „${sz.id}“ erzeugt 0 Elemente (${fullReport.blockedByBufferCount}× durch Spielflächen-/Wegpuffer verdeckt).`
            : `Zone „${sz.id}“ ist zu schmal/klein und erzeugt 0 Elemente.`,
        at: getPolyCenter(sz.contour),
        selection: { kind: 'sharedZone', index }
      });
    } else if (cullMode === 'active-hole') {
      const holeReport = evaluateZoneVegetation(sz, course, route, quality, 'active-hole', guards);
      if (holeReport.culledByDistance) {
        issues.push({
          severity: 'info',
          code: 'culled-in-tv',
          message: `Zone „${sz.id}“ liegt außerhalb der aktuellen ${quality === 'tv' ? 'TV-' : ''}Sichtweite (im Editor-Modus sichtbar).`,
          at: getPolyCenter(sz.contour),
          selection: { kind: 'sharedZone', index }
        });
      }
    }
  });

  // 3. Invalid paths
  (course.environment?.paths ?? []).forEach((path, index) => {
    if (path.points.length < 2) {
      issues.push({
        severity: 'error',
        code: 'invalid-path',
        message: `Weg ${index + 1} hat weniger als 2 Punkte.`,
        at: path.points[0],
        selection: { kind: 'path', index }
      });
    }
  });

  // 4. Individual trees/bushes overlapping play surfaces or paths
  activeHole.trees.forEach((t, index) => {
    if (guards.isOnPlaySurface(t.x, t.z, 6.0)) {
      issues.push({
        severity: 'warning',
        code: 'tree-on-play-surface',
        message: `Loch ${activeHole.number}: ${t.kind === 'bush' ? 'Busch' : 'Baum'} #${index + 1} steht auf Fairway, Grün, Bunker oder Abschlag.`,
        at: { x: t.x, z: t.z },
        selection: { kind: 'tree', index }
      });
    } else if (guards.isOnPath(t.x, t.z, 1.0)) {
      issues.push({
        severity: 'warning',
        code: 'tree-on-path',
        message: `Loch ${activeHole.number}: ${t.kind === 'bush' ? 'Busch' : 'Baum'} #${index + 1} steht auf einem Weg.`,
        at: { x: t.x, z: t.z },
        selection: { kind: 'tree', index }
      });
    }
  });
  (course.trees ?? []).forEach((t, index) => {
    if (guards.isOnPlaySurface(t.x, t.z, 6.0)) {
      issues.push({
        severity: 'warning',
        code: 'course-tree-on-play-surface',
        message: `Platz-Vegetation #${index + 1} steht auf Fairway, Grün, Bunker oder Abschlag.`,
        at: { x: t.x, z: t.z },
        selection: { kind: 'courseTree', index }
      });
    } else if (guards.isOnPath(t.x, t.z, 1.0)) {
      issues.push({
        severity: 'warning',
        code: 'course-tree-on-path',
        message: `Platz-Vegetation #${index + 1} steht auf einem Weg.`,
        at: { x: t.x, z: t.z },
        selection: { kind: 'courseTree', index }
      });
    }
  });

  return issues;
}
