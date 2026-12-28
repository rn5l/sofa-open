import type { Vec2 } from '@golf2/golf-core';

export function computePolylineLengthM(points: Vec2[], closed = false): number {
  if (points.length < 2) return 0;
  let total = 0;
  const limit = closed ? points.length : points.length - 1;
  for (let i = 0; i < limit; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return total;
}

export function computePolygonAreaM2(points: Vec2[]): number {
  if (points.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.z - b.x * a.z;
  }
  return Math.abs(area) * 0.5;
}

export function formatDraftMetrics(points: Vec2[], closed: boolean): string {
  if (points.length === 0) return '';
  if (closed && points.length >= 3) {
    const area = computePolygonAreaM2(points);
    const perim = computePolylineLengthM(points, true);
    return `${points.length} Pkt. · ${Math.round(area).toLocaleString('de-DE')} m² · Umfang ${Math.round(perim)} m`;
  }
  const len = computePolylineLengthM(points, false);
  return `${points.length} Pkt. · Länge ${Math.round(len)} m`;
}

/**
 * Finds the closest segment index for inserting a new vertex directly on an edge.
 */
export function findClosestSegmentInsertIndex(
  points: Vec2[],
  wx: number,
  wz: number,
  closed: boolean,
  maxDistWorld: number
): { insertIndex: number; point: Vec2; dist: number } | null {
  if (points.length < 2) return null;
  let bestDist = maxDistWorld;
  let bestIdx = -1;
  let bestPt: Vec2 | null = null;
  const limit = closed ? points.length : points.length - 1;
  for (let i = 0; i < limit; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 1e-4) continue;
    const t = Math.max(0.08, Math.min(0.92, ((wx - a.x) * vx + (wz - a.z) * vz) / lenSq));
    const px = a.x + t * vx;
    const pz = a.z + t * vz;
    const d = Math.hypot(wx - px, wz - pz);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i + 1;
      bestPt = { x: Number(px.toFixed(1)), z: Number(pz.toFixed(1)) };
    }
  }
  if (bestIdx < 0 || !bestPt) return null;
  return { insertIndex: bestIdx, point: bestPt, dist: bestDist };
}

function pointToSegDist(p: Vec2, a: Vec2, b: Vec2): number {
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const l2 = vx * vx + vz * vz;
  if (l2 < 1e-6) return Math.hypot(p.x - a.x, p.z - a.z);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / l2));
  return Math.hypot(p.x - (a.x + t * vx), p.z - (a.z + t * vz));
}

function rdp(points: Vec2[], eps: number): Vec2[] {
  if (points.length <= 2) return points;
  let maxDist = -1;
  let idx = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToSegDist(points[i], points[0], points[points.length - 1]);
    if (d > maxDist) {
      maxDist = d;
      idx = i;
    }
  }
  if (maxDist > eps) {
    const left = rdp(points.slice(0, idx + 1), eps);
    const right = rdp(points.slice(idx), eps);
    return [...left.slice(0, -1), ...right];
  }
  return [points[0], points[points.length - 1]];
}

export function simplifyContour(points: Vec2[], toleranceM = 1.6, closed = true): Vec2[] {
  const minPts = closed ? 3 : 2;
  if (points.length <= minPts) return points;
  const simplified = rdp(closed ? [...points, points[0]] : points, toleranceM);
  const result = closed ? simplified.slice(0, -1) : simplified;
  return result.length >= minPts ? result : points;
}

export function smoothContour(points: Vec2[], closed = true): Vec2[] {
  if (points.length < 3) return points;
  const out: Vec2[] = [];
  if (!closed) out.push({ ...points[0] });
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    out.push({
      x: Number((a.x * 0.75 + b.x * 0.25).toFixed(1)),
      z: Number((a.z * 0.75 + b.z * 0.25).toFixed(1))
    });
    out.push({
      x: Number((a.x * 0.25 + b.x * 0.75).toFixed(1)),
      z: Number((a.z * 0.25 + b.z * 0.75).toFixed(1))
    });
  }
  if (!closed) out.push({ ...points[points.length - 1] });
  return out;
}

export function roundPt(x: number, z: number): Vec2 {
  return { x: Number(x.toFixed(1)), z: Number(z.toFixed(1)) };
}
