import * as THREE from 'three';
import {
  getAssetDef,
  getAssetParamValue,
  isFieldAssetId,
  isShrubAssetId,
  isTuftAssetId,
  isVegetationSurface,
  isWoodlandAssetId,
  pointInPolygon,
  resolveZoneAssetId,
  sampleOrganicContour,
  type CourseDefinition,
  type GameQuality,
  type SharedSurfaceZone,
  type Vec2
} from '@golf2/golf-core';
import { WoodlandGrid } from '../SummerWood';
import { createDeepRoughTuftGeo } from '../SceneryAssets';
import { CourseCullGuards, distanceToRouteSq } from './CourseCullGuards';

export type CullMode = 'active-hole' | 'course-wide';

export interface ZoneInstanceReport {
  zoneId: string;
  assetId: string;
  woodlandCount: number;
  shrubCount: number;
  bloomCount: number;
  tuftCount: number;
  totalCount: number;
  blockedByBufferCount: number;
  culledByDistance: boolean;
  usedFallbackSample: boolean;
}

export interface BuildAreaVegetationOptions {
  course: CourseDefinition;
  route: Vec2[];
  quality: GameQuality;
  cullMode: CullMode;
  isNordic: boolean;
  roughAccentHex: string;
  treeTopHex: string;
  sampleHeight: (x: number, z: number) => number;
  guards?: CourseCullGuards;
  group: THREE.Group;
  onGrassTile?: (tile: { mesh: THREE.InstancedMesh; cx: number; cz: number }) => void;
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

function computeZoneBounds(pts: Vec2[]): { cx: number; cz: number; rx: number; rz: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return {
    cx: (minX + maxX) * 0.5,
    cz: (minZ + maxZ) * 0.5,
    rx: Math.max(1, (maxX - minX) * 0.5),
    rz: Math.max(1, (maxZ - minZ) * 0.5)
  };
}

function clipPolyRect(src: Vec2[], x0: number, z0: number, x1: number, z1: number): Vec2[] {
  const clipEdge = (pts: Vec2[], inside: (p: Vec2) => boolean, intersect: (a: Vec2, b: Vec2) => Vec2): Vec2[] => {
    const out: Vec2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i];
      const prev = pts[(i + pts.length - 1) % pts.length];
      const ci = inside(cur);
      const pi = inside(prev);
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
}

/**
 * Fallback sampler for narrow hedgerows / strips (3–5 m wide) that fall between
 * world-aligned lattice points. Samples centroid + midpoints between opposite edges.
 */
function sampleNarrowFallbackPoints(contour: Vec2[], smooth: Vec2[], spacing: number): Vec2[] {
  const candidates: Vec2[] = [];
  let cx = 0;
  let cz = 0;
  for (const p of contour) {
    cx += p.x;
    cz += p.z;
  }
  const n = Math.max(1, contour.length);
  cx /= n;
  cz /= n;
  if (pointInPolygon(cx, cz, smooth)) {
    candidates.push({ x: cx, z: cz });
  }
  for (let i = 0; i < smooth.length; i++) {
    const a = smooth[i];
    const b = smooth[(i + 1) % smooth.length];
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    for (const sign of [1, -1]) {
      const ix = mx + nx * sign * 0.8;
      const iz = mz + nz * sign * 0.8;
      if (pointInPolygon(ix, iz, smooth)) {
        candidates.push({ x: ix, z: iz });
        break;
      }
    }
  }
  // Thin out candidates so fallback stays compact
  const minDistSq = (spacing * 0.55) ** 2;
  const result: Vec2[] = [];
  for (const c of candidates) {
    if (result.every((r) => (r.x - c.x) ** 2 + (r.z - c.z) ** 2 >= minDistSq)) {
      result.push(c);
    }
  }
  return result;
}

/**
 * Renders terrain-conformed `field_*` shared zones using an 18 m Sutherland-Hodgman
 * clipped grid with `polygonOffset` (zero Z-fighting on hills and dikes).
 */
export function buildCourseFieldsMesh(
  course: CourseDefinition,
  isNordic: boolean,
  tv: boolean,
  sampleHeight: (x: number, z: number) => number
): THREE.Mesh | null {
  const fieldZones = (course.sharedZones ?? []).filter(
    (sz) => sz.contour.length >= 3 && isFieldAssetId(resolveZoneAssetId(sz, course))
  );
  if (fieldZones.length === 0) return null;

  const step = 18;
  const posArr: number[] = [];
  const colArr: number[] = [];
  const cTmp = new THREE.Color();

  for (const sz of fieldZones) {
    const asset = getAssetDef(resolveZoneAssetId(sz, course));
    if (!asset?.fieldColors) continue;
    const poly = sz.contour;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const cA = new THREE.Color(isNordic ? '#7c8277' : asset.fieldColors.base);
    const cB = new THREE.Color(isNordic ? '#6f756b' : asset.fieldColors.stripe);
    const addVert = (vx: number, vz: number) => {
      posArr.push(vx, sampleHeight(vx, vz) + 0.14, vz);
      const t = 0.5 + 0.5 * Math.sin(vx * 0.22 + vz * 0.08);
      cTmp.copy(cA).lerp(cB, t);
      colArr.push(cTmp.r, cTmp.g, cTmp.b);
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
  if (posArr.length === 0) return null;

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
  mesh.name = 'CourseFields';
  mesh.receiveShadow = !tv;
  return mesh;
}

/**
 * Pure simulation pass used by `buildZoneVegetation` AND `EditorValidation` so
 * live editor instance counts and swallowed-zone warnings match 3D rendering 1:1.
 */
export function evaluateZoneVegetation(
  sz: SharedSurfaceZone,
  course: CourseDefinition,
  route: Vec2[],
  quality: GameQuality,
  cullMode: CullMode,
  guards: CourseCullGuards
): ZoneInstanceReport {
  const assetId = resolveZoneAssetId(sz, course);
  const report: ZoneInstanceReport = {
    zoneId: sz.id,
    assetId,
    woodlandCount: 0,
    shrubCount: 0,
    bloomCount: 0,
    tuftCount: 0,
    totalCount: 0,
    blockedByBufferCount: 0,
    culledByDistance: false,
    usedFallbackSample: false
  };
  if (sz.contour.length < 3 || isFieldAssetId(assetId) || assetId === 'play_surface' || assetId === 'water_pond') {
    return report;
  }
  const assetDef = getAssetDef(assetId);
  const isFast = quality !== 'high';
  const smooth = sampleOrganicContour(sz.contour, 4);
  const stats = computeZoneBounds(smooth);
  const density = assetDef ? getAssetParamValue(sz, assetDef, 'density') : 1;

  if (isShrubAssetId(assetId)) {
    const reach = cullMode === 'course-wide' ? Infinity : isFast ? 260 : 420;
    if (
      reach !== Infinity &&
      distanceToRouteSq(stats.cx, stats.cz, route) > (reach + Math.hypot(stats.rx, stats.rz)) ** 2
    ) {
      report.culledByDistance = true;
      return report;
    }
    const baseSpacing = isFast ? 7.5 : 5.2;
    const spacing = Math.max(2.6, baseSpacing / Math.sqrt(Math.max(0.25, density)));
    let placed = 0;
    for (let i = Math.floor((stats.cx - stats.rx) / spacing); i * spacing < stats.cx + stats.rx; i++) {
      for (let j = Math.floor((stats.cz - stats.rz) / spacing); j * spacing < stats.cz + stats.rz; j++) {
        const random = mulberry32((i * 73856093) ^ (j * 19349663));
        const x = (i + 0.15 + random() * 0.7) * spacing;
        const z = (j + 0.15 + random() * 0.7) * spacing;
        if (!pointInPolygon(x, z, smooth)) continue;
        if (guards.isBlocked(x, z, 9.5, 3.0)) {
          report.blockedByBufferCount++;
          continue;
        }
        placed++;
      }
    }
    if (placed === 0) {
      const fallback = sampleNarrowFallbackPoints(sz.contour, smooth, spacing);
      for (const pt of fallback) {
        if (guards.isBlocked(pt.x, pt.z, 9.5, 3.0)) {
          report.blockedByBufferCount++;
          continue;
        }
        placed++;
      }
      if (placed > 0) report.usedFallbackSample = true;
    }
    report.shrubCount = placed;
    report.totalCount = placed;
    if (assetId === 'shrub_hedge_hydrangea' && assetDef) {
      const bloomRatio = getAssetParamValue(sz, assetDef, 'bloomRatio');
      report.bloomCount = Math.round(placed * bloomRatio * (isFast ? 2 : 3));
    }
    return report;
  }

  if (isWoodlandAssetId(assetId)) {
    const reach = cullMode === 'course-wide' ? Infinity : isFast ? 200 : 320;
    if (
      reach !== Infinity &&
      distanceToRouteSq(stats.cx, stats.cz, route) > (reach + Math.hypot(stats.rx, stats.rz)) ** 2
    ) {
      report.culledByDistance = true;
      return report;
    }
    const baseSpacing = isFast ? 9 : 7;
    const spacing = Math.max(4.0, baseSpacing / Math.sqrt(Math.max(0.25, density)));
    let placed = 0;
    for (let i = Math.floor((stats.cx - stats.rx) / spacing); i * spacing < stats.cx + stats.rx; i++) {
      for (let j = Math.floor((stats.cz - stats.rz) / spacing); j * spacing < stats.cz + stats.rz; j++) {
        const random = mulberry32((i * 73856093) ^ (j * 19349663));
        const x = (i + 0.2 + random() * 0.6) * spacing;
        const z = (j + 0.2 + random() * 0.6) * spacing;
        if (reach !== Infinity && distanceToRouteSq(x, z, route) > reach * reach) continue;
        if (!pointInPolygon(x, z, smooth)) continue;
        if (guards.isBlocked(x, z, 14.0, 3.0)) {
          report.blockedByBufferCount++;
          continue;
        }
        placed++;
      }
    }
    if (placed === 0) {
      const fallback = sampleNarrowFallbackPoints(sz.contour, smooth, spacing);
      for (const pt of fallback) {
        if (guards.isBlocked(pt.x, pt.z, 14.0, 3.0)) {
          report.blockedByBufferCount++;
          continue;
        }
        placed++;
      }
      if (placed > 0) report.usedFallbackSample = true;
    }
    report.woodlandCount = placed;
    report.totalCount = placed;
    return report;
  }

  if (isTuftAssetId(assetId)) {
    const maxZoneDistSq = 150 * 150;
    if (cullMode !== 'course-wide' && isFast && distanceToRouteSq(stats.cx, stats.cz, route) > maxZoneDistSq) {
      report.culledByDistance = true;
      return report;
    }
    const isDune = assetId === 'dune_fescue';
    const areaApprox = Math.max(100, stats.rx * stats.rz * 4 * 0.65);
    const baseTarget =
      quality === 'tv'
        ? Math.min(isDune ? 40 : 26, Math.max(8, Math.round(areaApprox / (isDune ? 72 : 115))))
        : quality === 'medium'
          ? Math.min(isDune ? 90 : 52, Math.max(14, Math.round(areaApprox / (isDune ? 34 : 65))))
          : Math.min(isDune ? 210 : 130, Math.max(24, Math.round(areaApprox / (isDune ? 14 : 26))));
    const targetCount = Math.max(4, Math.round(baseTarget * density));
    const minX = stats.cx - stats.rx;
    const minZ = stats.cz - stats.rz;
    const rnd = mulberry32(sz.id.length * 9973 + 4242);
    let placed = 0;
    let attempts = 0;
    while (placed < targetCount && attempts < targetCount * 6) {
      attempts++;
      const wx = minX + rnd() * (stats.rx * 2);
      const wz = minZ + rnd() * (stats.rz * 2);
      if (!pointInPolygon(wx, wz, smooth)) continue;
      if (guards.isBlocked(wx, wz, 7.0, 1.8)) {
        report.blockedByBufferCount++;
        continue;
      }
      placed++;
    }
    report.tuftCount = placed;
    report.totalCount = placed;
  }

  return report;
}

export function buildAreaVegetation(opts: BuildAreaVegetationOptions): void {
  const { course, route, quality, cullMode, isNordic, roughAccentHex, treeTopHex, sampleHeight, group, onGrassTile } = opts;
  const zones = (course.sharedZones ?? []).filter(
    (sz) => sz.contour.length >= 3 && isVegetationSurface(sz.surface)
  );
  if (zones.length === 0) return;

  const isFast = quality !== 'high';
  const guards = opts.guards ?? new CourseCullGuards(course);
  const woodland = new WoodlandGrid();
  const shrubs: Array<{ x: number; y: number; z: number; rx: number; h: number; rz: number; yaw: number; colIdx: number; bloomRatio: number }> = [];
  const duneTufts: Array<{ x: number; y: number; z: number; scale: number; yaw: number; tint: number }> = [];
  const roughTufts: Array<{ x: number; y: number; z: number; scale: number; yaw: number; tint: number }> = [];
  const rnd = mulberry32(4242);

  for (const sz of zones) {
    const assetId = resolveZoneAssetId(sz, course);
    if (isFieldAssetId(assetId) || assetId === 'play_surface' || assetId === 'water_pond') continue;

    const assetDef = getAssetDef(assetId);
    const density = assetDef ? getAssetParamValue(sz, assetDef, 'density') : 1;
    const heightScale = assetDef ? getAssetParamValue(sz, assetDef, 'heightScale') : 1;
    const bloomRatio =
      assetId === 'shrub_hedge_hydrangea' && assetDef
        ? getAssetParamValue(sz, assetDef, 'bloomRatio')
        : 0;
    const smooth = sampleOrganicContour(sz.contour, 4);
    const stats = computeZoneBounds(smooth);

    if (isShrubAssetId(assetId)) {
      const reach = cullMode === 'course-wide' ? Infinity : isFast ? 260 : 420;
      if (
        reach !== Infinity &&
        distanceToRouteSq(stats.cx, stats.cz, route) > (reach + Math.hypot(stats.rx, stats.rz)) ** 2
      ) {
        continue;
      }
      const baseSpacing = isFast ? 7.5 : 5.2;
      const spacing = Math.max(2.6, baseSpacing / Math.sqrt(Math.max(0.25, density)));
      let placed = 0;
      const pushShrub = (x: number, z: number, random: () => number) => {
        const isTall = random() > 0.84;
        shrubs.push({
          x,
          y: sampleHeight(x, z),
          z,
          rx: isTall ? 2.6 + random() * 1.4 : 2.2 + random() * 2.1,
          h: (isTall ? 3.8 + random() * 2.2 : 1.5 + random() * 1.9) * heightScale,
          rz: isTall ? 2.4 + random() * 1.4 : 2.0 + random() * 1.9,
          yaw: random() * Math.PI * 2,
          colIdx: Math.floor(random() * 5),
          bloomRatio
        });
        placed++;
      };
      for (let i = Math.floor((stats.cx - stats.rx) / spacing); i * spacing < stats.cx + stats.rx; i++) {
        for (let j = Math.floor((stats.cz - stats.rz) / spacing); j * spacing < stats.cz + stats.rz; j++) {
          const random = mulberry32((i * 73856093) ^ (j * 19349663));
          const x = (i + 0.15 + random() * 0.7) * spacing;
          const z = (j + 0.15 + random() * 0.7) * spacing;
          if (!pointInPolygon(x, z, smooth)) continue;
          if (guards.isBlocked(x, z, 9.5, 3.0)) continue;
          pushShrub(x, z, random);
        }
      }
      if (placed === 0) {
        const fallback = sampleNarrowFallbackPoints(sz.contour, smooth, spacing);
        fallback.forEach((pt, idx) => {
          if (guards.isBlocked(pt.x, pt.z, 9.5, 3.0)) return;
          pushShrub(pt.x, pt.z, mulberry32(idx * 7919 + sz.id.length * 313));
        });
      }
      continue;
    }

    if (isWoodlandAssetId(assetId)) {
      const reach = cullMode === 'course-wide' ? Infinity : isFast ? 200 : 320;
      if (
        reach !== Infinity &&
        distanceToRouteSq(stats.cx, stats.cz, route) > (reach + Math.hypot(stats.rx, stats.rz)) ** 2
      ) {
        continue;
      }
      const baseSpacing = isFast ? 9 : 7;
      const spacing = Math.max(4.0, baseSpacing / Math.sqrt(Math.max(0.25, density)));
      let placed = 0;
      for (let i = Math.floor((stats.cx - stats.rx) / spacing); i * spacing < stats.cx + stats.rx; i++) {
        for (let j = Math.floor((stats.cz - stats.rz) / spacing); j * spacing < stats.cz + stats.rz; j++) {
          const random = mulberry32((i * 73856093) ^ (j * 19349663));
          const x = (i + 0.2 + random() * 0.6) * spacing;
          const z = (j + 0.2 + random() * 0.6) * spacing;
          const distanceSq = distanceToRouteSq(x, z, route);
          if (reach !== Infinity && distanceSq > reach * reach) continue;
          if (!pointInPolygon(x, z, smooth)) continue;
          if (guards.isBlocked(x, z, 14.0, 3.0)) continue;
          woodland.add(
            i,
            j,
            { x, z, y: sampleHeight(x, z), seed: random() },
            cullMode === 'course-wide' ? false : distanceSq <= (isFast ? 40 : 100) ** 2
          );
          placed++;
        }
      }
      if (placed === 0) {
        const fallback = sampleNarrowFallbackPoints(sz.contour, smooth, spacing);
        fallback.forEach((pt, idx) => {
          if (guards.isBlocked(pt.x, pt.z, 14.0, 3.0)) return;
          woodland.add(
            9000 + idx,
            sz.id.length * 17 + idx,
            { x: pt.x, z: pt.z, y: sampleHeight(pt.x, pt.z), seed: mulberry32(idx * 2719)() },
            false
          );
        });
      }
      continue;
    }

    if (isTuftAssetId(assetId)) {
      const maxZoneDistSq = 150 * 150;
      if (cullMode !== 'course-wide' && isFast && distanceToRouteSq(stats.cx, stats.cz, route) > maxZoneDistSq) {
        continue;
      }
      const isDune = assetId === 'dune_fescue' && !isNordic;
      const targetList = isDune ? duneTufts : roughTufts;
      const areaApprox = Math.max(100, stats.rx * stats.rz * 4 * 0.65);
      const baseTarget =
        quality === 'tv'
          ? Math.min(isDune ? 40 : 26, Math.max(8, Math.round(areaApprox / (isDune ? 72 : 115))))
          : quality === 'medium'
            ? Math.min(isDune ? 90 : 52, Math.max(14, Math.round(areaApprox / (isDune ? 34 : 65))))
            : Math.min(isDune ? 210 : 130, Math.max(24, Math.round(areaApprox / (isDune ? 14 : 26))));
      const targetCount = Math.max(4, Math.round(baseTarget * density));
      const minX = stats.cx - stats.rx;
      const minZ = stats.cz - stats.rz;
      let placed = 0;
      let attempts = 0;
      while (placed < targetCount && attempts < targetCount * 6) {
        attempts++;
        const wx = minX + rnd() * (stats.rx * 2);
        const wz = minZ + rnd() * (stats.rz * 2);
        if (!pointInPolygon(wx, wz, smooth)) continue;
        if (guards.isBlocked(wx, wz, 7.0, 1.8)) continue;
        targetList.push({
          x: wx,
          y: sampleHeight(wx, wz),
          z: wz,
          scale: (0.85 + rnd() * 0.65) * heightScale,
          yaw: rnd() * Math.PI * 2,
          tint: 0.78 + rnd() * 0.34
        });
        placed++;
      }
    }
  }

  woodland.build(group, !isFast, course.id === 'dortmund');

  if (shrubs.length > 0) {
    const sGeo = new THREE.DodecahedronGeometry(1.0, 0);
    const sMat = isFast
      ? new THREE.MeshLambertMaterial({ color: '#ffffff' })
      : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.93, metalness: 0.0 });
    const sMesh = new THREE.InstancedMesh(sGeo, sMat, shrubs.length);
    sMesh.receiveShadow = !isFast;
    sMesh.castShadow = !isFast;
    const sDummy = new THREE.Object3D();
    const sCol = new THREE.Color();
    const palette = isNordic
      ? ['#475b4d', '#586c5c', '#6c7e70', '#3d4f43', '#52634e']
      : ['#2e4a25', '#44632c', '#62794c', '#3a5528', '#5c6b32'];
    shrubs.forEach((s, idx) => {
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
    group.add(sMesh);

    if (!isNordic) {
      const blooms: Array<{ x: number; y: number; z: number; s: number; colIdx: number }> = [];
      const bRnd = mulberry32(8191);
      for (const s of shrubs) {
        if (s.bloomRatio <= 0 || bRnd() > s.bloomRatio) continue;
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
        group.add(bMesh);
      }
    }
  }

  const emitTuftBatch = (
    tufts: typeof duneTufts,
    isDune: boolean
  ) => {
    if (tufts.length === 0) return;
    const tuftGeo = createDeepRoughTuftGeo(
      isDune ? '#bfa452' : roughAccentHex,
      isDune ? '#e6d285' : treeTopHex,
      isFast
    );
    const tuftMat = isFast
      ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0 });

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
          t.scale * (isDune ? 1.42 : 1.15),
          t.scale * (isDune ? 1.28 : 1.1),
          t.scale * (isDune ? 1.42 : 1.15)
        );
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        const dry = Math.sin(t.x * 0.26 + t.z * 0.13);
        if (isDune) {
          c.setRGB(t.tint * (1.16 + dry * 0.10), t.tint * (1.03 + dry * 0.08), t.tint * (0.64 - dry * 0.08));
        } else {
          c.setRGB(t.tint * (1.1 + dry * 0.25), t.tint, t.tint * (0.95 - dry * 0.16));
        }
        mesh.setColorAt(idx, c);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
      onGrassTile?.({ mesh, cx: sumX / list.length, cz: sumZ / list.length });
    }
  };

  emitTuftBatch(duneTufts, true);
  emitTuftBatch(roughTufts, false);
}
