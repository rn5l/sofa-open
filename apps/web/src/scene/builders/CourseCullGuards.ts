import { pointInPolygon, type CourseDefinition, type Vec2 } from '@golf2/golf-core';

interface AabbPoly {
  pts: Vec2[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface PathSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function makeAabbPoly(pts: Vec2[]): AabbPoly {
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
  return { pts, minX, maxX, minZ, maxZ };
}

function segDistSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
  const ex = px - (ax + t * vx);
  const ez = pz - (az + t * vz);
  return ex * ex + ez * ez;
}

/**
 * Shared AABB-accelerated exclusion guard used by BOTH 3D vegetation builders
 * and the course editor's live validation (`EditorValidation`).
 */
export class CourseCullGuards {
  private readonly tees: Vec2[] = [];
  private readonly playPolys: AabbPoly[] = [];
  private readonly pathSegs: PathSegment[] = [];

  constructor(course: CourseDefinition) {
    for (const h of course.holes) {
      this.tees.push(h.teeMen, h.teeWomen);
      if (h.green.contour && h.green.contour.length >= 3) {
        this.playPolys.push(makeAabbPoly(h.green.contour));
      }
      for (const fc of h.fairwayContours ?? []) {
        if (fc.length >= 3) this.playPolys.push(makeAabbPoly(fc));
      }
      for (const b of h.bunkers) {
        if (b.contour && b.contour.length >= 3) {
          this.playPolys.push(makeAabbPoly(b.contour));
        }
      }
    }
    for (const path of course.environment?.paths ?? []) {
      const hw = (path.width ?? 3) * 0.5;
      const pts = path.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        this.pathSegs.push({
          ax: a.x,
          az: a.z,
          bx: b.x,
          bz: b.z,
          halfWidth: hw,
          minX: Math.min(a.x, b.x) - hw,
          maxX: Math.max(a.x, b.x) + hw,
          minZ: Math.min(a.z, b.z) - hw,
          maxZ: Math.max(a.z, b.z) + hw
        });
      }
    }
  }

  public isOnPath(px: number, pz: number, pad: number): boolean {
    for (let i = 0; i < this.pathSegs.length; i++) {
      const s = this.pathSegs[i];
      if (px < s.minX - pad || px > s.maxX + pad || pz < s.minZ - pad || pz > s.maxZ + pad) continue;
      const r = s.halfWidth + pad;
      if (segDistSq(px, pz, s.ax, s.az, s.bx, s.bz) < r * r) return true;
    }
    return false;
  }

  public isOnPlaySurface(px: number, pz: number, teePad = 6.5): boolean {
    const teePadSq = teePad * teePad;
    for (let i = 0; i < this.tees.length; i++) {
      const t = this.tees[i];
      const dx = px - t.x;
      const dz = pz - t.z;
      if (dx * dx + dz * dz < teePadSq) return true;
    }
    for (let i = 0; i < this.playPolys.length; i++) {
      const p = this.playPolys[i];
      if (px < p.minX || px > p.maxX || pz < p.minZ || pz > p.maxZ) continue;
      if (pointInPolygon(px, pz, p.pts)) return true;
    }
    return false;
  }

  public isBlocked(px: number, pz: number, teePad: number, pathPad: number): boolean {
    return this.isOnPlaySurface(px, pz, teePad) || this.isOnPath(px, pz, pathPad);
  }
}

export function distanceToRouteSq(x: number, z: number, route: Vec2[]): number {
  let bestSq = Infinity;
  for (let i = 0; i < route.length - 1; i++) {
    const d2 = segDistSq(x, z, route[i].x, route[i].z, route[i + 1].x, route[i + 1].z);
    if (d2 < bestSq) bestSq = d2;
  }
  return bestSq;
}
