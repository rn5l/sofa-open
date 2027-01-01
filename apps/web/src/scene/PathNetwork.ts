import * as THREE from 'three';
import type { PathFenceSide, PathSurfaceType, Vec2 } from '@golf2/golf-core';

export interface PathDefinition {
  width: number;
  points: Vec2[];
  surface?: PathSurfaceType;
  fence?: PathFenceSide;
  fenceMinX?: number;
}

export interface BuildPathsOptions {
  paths: PathDefinition[];
  sampleHeight: (x: number, z: number) => number;
  tv: boolean;
  vergeColorTop: string;
  vergeColorBottom: string;
}

type PathKind = 'darkGravel' | 'lightGravel' | 'asphalt' | 'sand';

interface CrossSection {
  x: number;
  z: number;
  nx: number;
  nz: number;
  v: number;
  centerY: number;
  slope: number;
}

const MAX_CROSS_SLOPE_ROAD = 0.075; // Wide roads stay calm (~4.3 deg) while hugging gentle slopes
const MAX_CROSS_SLOPE_CART = 0.145; // Narrow paths follow hillsides naturally (~8.2 deg)
const MAX_CROSS_SLOPE_SAND = 0.24; // Natural dune sand tracks conform tightly with no artificial green berm
const MIN_SKIRT_WIDTH = 1.1;
const MAX_SKIRT_WIDTH = 5.4;

let cachedDarkGravelTex: THREE.CanvasTexture | null = null;
let cachedLightGravelTex: THREE.CanvasTexture | null = null;
let cachedAsphaltTex: THREE.CanvasTexture | null = null;
let cachedSandTex: THREE.CanvasTexture | null = null;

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

function makeSurfaceTexture(variant: PathKind): THREE.CanvasTexture {
  const isDark = variant === 'darkGravel';
  const isAsphalt = variant === 'asphalt';
  const isSand = variant === 'sand';
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(isAsphalt ? 33117 : isSand ? 61209 : isDark ? 88421 : 77319);

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = isAsphalt ? '#43484c' : isSand ? '#d4c398' : isDark ? '#5c6063' : '#c4baa6';
  ctx.fillRect(0, 0, size, size);

  // Subtle compacted wheel tracks
  for (const laneU of [0.30, 0.70]) {
    const gx = laneU * size;
    const grad = ctx.createLinearGradient(gx - 30, 0, gx + 30, 0);
    if (isAsphalt) {
      grad.addColorStop(0, 'rgba(20,22,25,0)');
      grad.addColorStop(0.5, 'rgba(20,22,25,0.16)');
      grad.addColorStop(1, 'rgba(20,22,25,0)');
    } else if (isSand) {
      grad.addColorStop(0, 'rgba(155,134,94,0)');
      grad.addColorStop(0.5, 'rgba(155,134,94,0.18)');
      grad.addColorStop(1, 'rgba(155,134,94,0)');
    } else if (isDark) {
      grad.addColorStop(0, 'rgba(38,40,42,0)');
      grad.addColorStop(0.5, 'rgba(34,36,38,0.20)');
      grad.addColorStop(1, 'rgba(38,40,42,0)');
    } else {
      grad.addColorStop(0, 'rgba(130,118,98,0)');
      grad.addColorStop(0.5, 'rgba(128,116,94,0.16)');
      grad.addColorStop(1, 'rgba(130,118,98,0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(gx - 30, 0, 60, size);
  }

  // Fine mineral grain
  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  const amp = isAsphalt ? 16 : isSand ? 20 : isDark ? 26 : 24;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const d = (rng() - 0.5) * amp;
      data[idx] = Math.max(0, Math.min(255, data[idx] + d));
      data[idx + 1] = Math.max(0, Math.min(255, data[idx + 1] + d * (isDark || isAsphalt ? 0.99 : 0.96)));
      data[idx + 2] = Math.max(0, Math.min(255, data[idx + 2] + d * (isDark || isAsphalt ? 0.96 : 0.90)));
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle pebble flecks (wrapped vertically for seamless tiling)
  const pebbleCount = isAsphalt ? 380 : isSand ? 300 : isDark ? 820 : 650;
  for (let i = 0; i < pebbleCount; i++) {
    const px = 12 + rng() * (size - 24);
    const py = rng() * size;
    const r = (isAsphalt ? 0.5 : 0.7) + rng() * (isAsphalt ? 1.0 : 1.9);
    ctx.fillStyle = isAsphalt
      ? rng() > 0.5
        ? 'rgba(120,126,130,0.22)'
        : 'rgba(26,28,30,0.25)'
      : isSand
        ? rng() > 0.5
          ? 'rgba(246,236,204,0.38)'
          : 'rgba(156,134,92,0.28)'
        : isDark
          ? rng() > 0.5
            ? 'rgba(155,158,156,0.34)'
            : 'rgba(42,44,46,0.38)'
          : rng() > 0.5
            ? 'rgba(242,236,222,0.45)'
            : 'rgba(126,114,92,0.34)';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    if (py < 4) {
      ctx.beginPath();
      ctx.arc(px, py + size, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (py > size - 4) {
      ctx.beginPath();
      ctx.arc(px, py - size, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Soft natural edging along both sides so paths fuse seamlessly into surrounding dunes/grass
  if (isSand) {
    // Erase outer alpha softly so dune sand tracks melt right into the terrain with zero hard green border
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (const side of [0, 1]) {
      const grad = ctx.createLinearGradient(side === 0 ? 0 : size, 0, side === 0 ? 34 : size - 34, 0);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.45, 'rgba(0,0,0,0.52)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(side === 0 ? 0 : size - 34, 0, 34, size);
    }
    ctx.restore();
  } else {
    for (const side of [0, 1]) {
      const grad = ctx.createLinearGradient(side === 0 ? 0 : size, 0, side === 0 ? 22 : size - 22, 0);
      if (isAsphalt) {
        grad.addColorStop(0, 'rgba(66,76,58,0.68)');
        grad.addColorStop(0.45, 'rgba(72,76,78,0.55)');
        grad.addColorStop(1, 'rgba(67,72,76,0)');
      } else if (isDark) {
        grad.addColorStop(0, 'rgba(72,78,66,0.62)');
        grad.addColorStop(0.5, 'rgba(84,88,86,0.5)');
        grad.addColorStop(1, 'rgba(92,96,99,0)');
      } else {
        grad.addColorStop(0, 'rgba(138,132,108,0.42)');
        grad.addColorStop(0.5, 'rgba(168,158,134,0.36)');
        grad.addColorStop(1, 'rgba(196,186,166,0)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(side === 0 ? 0 : size - 22, 0, 22, size);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.userData.ownTexture = false;
  return tex;
}

function getRoadTexture(kind: PathKind, anisotropy: number): THREE.CanvasTexture {
  if (kind === 'asphalt') {
    if (!cachedAsphaltTex) cachedAsphaltTex = makeSurfaceTexture('asphalt');
    cachedAsphaltTex.anisotropy = anisotropy;
    return cachedAsphaltTex;
  }
  if (kind === 'sand') {
    if (!cachedSandTex) cachedSandTex = makeSurfaceTexture('sand');
    cachedSandTex.anisotropy = anisotropy;
    return cachedSandTex;
  }
  if (kind === 'darkGravel') {
    if (!cachedDarkGravelTex) cachedDarkGravelTex = makeSurfaceTexture('darkGravel');
    cachedDarkGravelTex.anisotropy = anisotropy;
    return cachedDarkGravelTex;
  }
  if (!cachedLightGravelTex) cachedLightGravelTex = makeSurfaceTexture('lightGravel');
  cachedLightGravelTex.anisotropy = anisotropy;
  return cachedLightGravelTex;
}

/** Round sharp corners (>~30°) before Catmull-Rom resampling so tight cart-path bends never fold or kink. */
function roundSharpCorners(rawPts: Vec2[]): Vec2[] {
  if (rawPts.length < 3) return rawPts;
  const out: Vec2[] = [{ x: rawPts[0].x, z: rawPts[0].z }];
  for (let i = 1; i < rawPts.length - 1; i++) {
    const a = rawPts[i - 1];
    const b = rawPts[i];
    const c = rawPts[i + 1];
    const ux = b.x - a.x;
    const uz = b.z - a.z;
    const vx = c.x - b.x;
    const vz = c.z - b.z;
    const lu = Math.hypot(ux, uz);
    const lv = Math.hypot(vx, vz);
    if (lu < 1.5 || lv < 1.5) {
      out.push({ x: b.x, z: b.z });
      continue;
    }
    const dot = (ux * vx + uz * vz) / (lu * lv);
    if (dot < 0.86) {
      // Turn > ~30°: replace sharp vertex with two chamfer points along incoming/outgoing legs
      const pull = Math.min(5.5, lu * 0.3, lv * 0.3);
      out.push({ x: b.x - (ux / lu) * pull, z: b.z - (uz / lu) * pull });
      out.push({ x: b.x + (vx / lv) * pull, z: b.z + (vz / lv) * pull });
    } else {
      out.push({ x: b.x, z: b.z });
    }
  }
  const last = rawPts[rawPts.length - 1];
  out.push({ x: last.x, z: last.z });
  return out;
}

function resampleCatmullRom(rawPts: Vec2[], stepM: number): Vec2[] {
  const deduped: Vec2[] = [];
  for (const p of rawPts) {
    if (!deduped.length || Math.hypot(p.x - deduped[deduped.length - 1].x, p.z - deduped[deduped.length - 1].z) >= 0.6) {
      deduped.push({ x: p.x, z: p.z });
    }
  }
  const pts = roundSharpCorners(deduped);
  if (pts.length < 2) return pts;
  if (pts.length === 2) {
    const a = pts[0];
    const b = pts[1];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(dist / stepM));
    const out: Vec2[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
    return out;
  }

  const out: Vec2[] = [];
  const get = (idx: number) => pts[Math.max(0, Math.min(pts.length - 1, idx))];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    const segLen = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    // Use denser sampling around bends so curves read smoothly on both desktop and TV
    const d1x = p1.x - p0.x, d1z = p1.z - p0.z;
    const d2x = p2.x - p1.x, d2z = p2.z - p1.z;
    const d3x = p3.x - p2.x, d3z = p3.z - p2.z;
    const dotA = (d1x * d2x + d1z * d2z) / ((Math.hypot(d1x, d1z) * Math.hypot(d2x, d2z)) || 1);
    const dotB = (d2x * d3x + d2z * d3z) / ((Math.hypot(d2x, d2z) * Math.hypot(d3x, d3z)) || 1);
    const localStep = Math.min(dotA, dotB) < 0.96 ? Math.max(1.3, stepM * 0.48) : stepM;
    const sub = Math.max(1, Math.round(segLen / localStep));
    for (let s = 0; s < sub; s++) {
      const t = s / sub;
      const t2 = t * t;
      const t3 = t2 * t;
      const cr = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({
        x: cr(p0.x, p1.x, p2.x, p3.x),
        z: cr(p0.z, p1.z, p2.z, p3.z),
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function smoothArray(values: number[], radius: number): number[] {
  const n = values.length;
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let wsum = 0;
    for (let k = -radius; k <= radius; k++) {
      const idx = Math.max(0, Math.min(n - 1, i + k));
      const w = radius + 1 - Math.abs(k);
      sum += values[idx] * w;
      wsum += w;
    }
    out[i] = sum / (wsum || 1);
  }
  return out;
}

interface MeshAccumulator {
  positions: number[];
  uvs: number[];
  indices: number[];
}

interface SkirtAccumulator {
  positions: number[];
  colors: number[];
  indices: number[];
}

function pushQuad(acc: MeshAccumulator, a: number, b: number, c: number, d: number): void {
  acc.indices.push(a, c, b, b, c, d);
}

function buildFinalGeometry(acc: MeshAccumulator): THREE.BufferGeometry | null {
  if (acc.indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uvs, 2));
  geo.setIndex(acc.indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildSkirtGeometry(acc: SkirtAccumulator): THREE.BufferGeometry | null {
  if (acc.indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.colors, 3));
  geo.setIndex(acc.indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function buildCoursePaths(opts: BuildPathsOptions): THREE.Group {
  const group = new THREE.Group();
  const { paths, sampleHeight, tv } = opts;
  if (!paths.length) return group;

  const accumulators: Record<PathKind, MeshAccumulator> = {
    darkGravel: { positions: [], uvs: [], indices: [] },
    lightGravel: { positions: [], uvs: [], indices: [] },
    asphalt: { positions: [], uvs: [], indices: [] },
    sand: { positions: [], uvs: [], indices: [] },
  };
  const skirtAcc: SkirtAccumulator = { positions: [], colors: [], indices: [] };

  const colTop = new THREE.Color(opts.vergeColorTop);
  const colBottom = new THREE.Color(opts.vergeColorBottom);
  const colMid = colTop.clone().lerp(colBottom, 0.55);

  const stepM = tv ? 3.5 : 2.0;
  const crossSteps = 4; // 5 vertices across width -> crisp smooth road crown & accurate leveling

  for (const path of paths) {
    const width = Math.max(1.5, path.width || 2.6);
    const hw = width * 0.5;
    const kind: PathKind =
      path.surface === 'asphalt'
        ? 'asphalt'
        : path.surface === 'sand'
          ? 'sand'
          : path.surface === 'dark_gravel'
            ? 'darkGravel'
            : path.surface === 'gravel'
              ? 'lightGravel'
              : width >= 5.2
                ? 'darkGravel'
                : 'lightGravel';
    const isRoad = kind === 'darkGravel' || kind === 'asphalt';
    const isSandPath = kind === 'sand';
    const maxCrossSlope = isRoad ? MAX_CROSS_SLOPE_ROAD : isSandPath ? MAX_CROSS_SLOPE_SAND : MAX_CROSS_SLOPE_CART;
    const lift = isRoad ? 0.036 : isSandPath ? 0.018 : 0.026;
    const crown = isRoad ? 0.016 : isSandPath ? 0.005 : 0.009;
    const vScale = isRoad ? 1 / 6.5 : 1 / 4.5;

    const spine = resampleCatmullRom(path.points, stepM);
    if (spine.length < 2) continue;

    // 1. Compute smoothed tangent normals, running distance v, and clamped cross-slope
    const normals: Array<{ nx: number; nz: number }> = [];
    const vs: number[] = [0];
    const rawSlopes: number[] = [];
    const rawCenters: number[] = [];
    const minCenters: number[] = [];

    for (let i = 0; i < spine.length; i++) {
      const prev = spine[Math.max(0, i - 1)];
      const next = spine[Math.min(spine.length - 1, i + 1)];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const tlen = Math.hypot(tx, tz) || 1;
      tx /= tlen;
      tz /= tlen;
      // Left normal = (-tz, tx)
      const nx = -tz;
      const nz = tx;
      normals.push({ nx, nz });
      if (i > 0) {
        vs.push(vs[i - 1] + Math.hypot(spine[i].x - spine[i - 1].x, spine[i].z - spine[i - 1].z));
      }

      const cx = spine[i].x;
      const cz = spine[i].z;
      const hC = sampleHeight(cx, cz);
      const hL = sampleHeight(cx + nx * hw, cz + nz * hw);
      const hR = sampleHeight(cx - nx * hw, cz - nz * hw);
      const slope = THREE.MathUtils.clamp((hL - hR) / width, -maxCrossSlope, maxCrossSlope);
      rawSlopes.push(slope);
      rawCenters.push(Math.max(hC, 0.5 * (hL + hR)));
    }

    const slopes = smoothArray(rawSlopes, 3);
    const smoothedCenters = smoothArray(rawCenters, 3);

    // Guarantee NO vertex across the leveled road surface dips below raw rendered terrain
    for (let i = 0; i < spine.length; i++) {
      const { x: cx, z: cz } = spine[i];
      const { nx, nz } = normals[i];
      const s = slopes[i];
      let neededCenter = -Infinity;
      for (let k = 0; k <= crossSteps; k++) {
        const u = k / crossSteps;
        const off = (0.5 - u) * width; // u=0 -> +hw (left), u=1 -> -hw (right)
        const cOff = (1 - (2 * u - 1) ** 2) * crown;
        const groundY = sampleHeight(cx + nx * off, cz + nz * off);
        neededCenter = Math.max(neededCenter, groundY - s * off - cOff);
      }
      minCenters.push(neededCenter);
    }

    const sections: CrossSection[] = spine.map((pt, i) => ({
      x: pt.x,
      z: pt.z,
      nx: normals[i].nx,
      nz: normals[i].nz,
      v: vs[i] * vScale,
      centerY: Math.max(smoothedCenters[i], minCenters[i]) + lift,
      slope: slopes[i],
    }));

    // 2. Append top surface ribbon strip (5 vertices wide, razor-sharp crisp edges)
    const acc = accumulators[kind];
    const baseVertex = acc.positions.length / 3;
    const rowStride = crossSteps + 1;

    for (let i = 0; i < sections.length; i++) {
      const sec = sections[i];
      for (let k = 0; k <= crossSteps; k++) {
        const u = k / crossSteps;
        const off = (0.5 - u) * width;
        const cOff = (1 - (2 * u - 1) ** 2) * crown;
        const vx = sec.x + sec.nx * off;
        const vz = sec.z + sec.nz * off;
        const vy = sec.centerY + sec.slope * off + cOff;
        acc.positions.push(vx, vy, vz);
        acc.uvs.push(u, sec.v);
      }
      if (i > 0) {
        const r0 = baseVertex + (i - 1) * rowStride;
        const r1 = baseVertex + i * rowStride;
        for (let k = 0; k < crossSteps; k++) {
          pushQuad(acc, r0 + k, r0 + k + 1, r1 + k, r1 + k + 1);
        }
      }
    }

    // 3. Append subtle semicircular endcaps on open ends so paths don't stop as blunt rectangles
    const capSegs = tv ? 4 : 6;
    const addEndCap = (sec: CrossSection, sign: number) => {
      const centerIdx = acc.positions.length / 3;
      acc.positions.push(sec.x, sec.centerY + crown, sec.z);
      acc.uvs.push(0.5, sec.v);
      // Forward tangent perpendicular to left normal (nx, nz): tx = nz, tz = -nx
      const tx = sec.nz * sign;
      const tz = -sec.nx * sign;
      const ringStart = acc.positions.length / 3;
      for (let s = 0; s <= capSegs; s++) {
        const ang = (s / capSegs) * Math.PI;
        const c = Math.cos(ang);
        const sn = Math.sin(ang);
        const offN = c * hw;
        const offT = sn * hw * 0.85;
        const px = sec.x + sec.nx * offN + tx * offT;
        const pz = sec.z + sec.nz * offN + tz * offT;
        const groundY = sampleHeight(px, pz);
        const py = Math.max(sec.centerY + sec.slope * offN, groundY + lift * 0.8);
        acc.positions.push(px, py, pz);
        acc.uvs.push(0.5 - c * 0.5, sec.v + offT * vScale * sign);
      }
      for (let s = 0; s < capSegs; s++) {
        const a = ringStart + s;
        const b = ringStart + s + 1;
        if (sign > 0) acc.indices.push(centerIdx, a, b);
        else acc.indices.push(centerIdx, b, a);
      }
    };
    addEndCap(sections[0], -1);
    addEndCap(sections[sections.length - 1], 1);

    // 4. Append smooth grassy shoulder berms for engineered roads/gravel paths.
    // Natural sand dune paths blend directly via soft alpha feathering (no green border strip).
    if (!isSandPath) for (const side of [-1, 1]) {
      const sBase = skirtAcc.positions.length / 3;
      for (let i = 0; i < sections.length; i++) {
        const sec = sections[i];
        const edgeOff = side * hw;
        const ex = sec.x + sec.nx * edgeOff;
        const ez = sec.z + sec.nz * edgeOff;
        const ey = sec.centerY + sec.slope * edgeOff - 0.018;
        const groundEdge = sampleHeight(ex, ez);
        const drop = Math.max(0, Math.min(5.0, ey - groundEdge));
        const skirtW = THREE.MathUtils.clamp(MIN_SKIRT_WIDTH + drop * 2.4, MIN_SKIRT_WIDTH, MAX_SKIRT_WIDTH);
        const midOff = side * (hw + skirtW * 0.44);
        const mx = sec.x + sec.nx * midOff;
        const mz = sec.z + sec.nz * midOff;
        const outOff = side * (hw + skirtW);
        const ox = sec.x + sec.nx * outOff;
        const oz = sec.z + sec.nz * outOff;
        const oy = sampleHeight(ox, oz) - 0.16;
        const my = Math.max(sampleHeight(mx, mz) - 0.02, ey * 0.62 + oy * 0.38);

        skirtAcc.positions.push(ex, ey, ez, mx, my, mz, ox, oy, oz);
        skirtAcc.colors.push(
          colTop.r, colTop.g, colTop.b,
          colMid.r, colMid.g, colMid.b,
          colBottom.r, colBottom.g, colBottom.b
        );
        if (i > 0) {
          const p0 = sBase + (i - 1) * 3;
          const p1 = sBase + i * 3;
          if (side > 0) {
            skirtAcc.indices.push(
              p0, p0 + 1, p1, p0 + 1, p1 + 1, p1,
              p0 + 1, p0 + 2, p1 + 1, p0 + 2, p1 + 2, p1 + 1
            );
          } else {
            skirtAcc.indices.push(
              p0, p1, p0 + 1, p0 + 1, p1, p1 + 1,
              p0 + 1, p1 + 1, p0 + 2, p0 + 2, p1 + 1, p1 + 2
            );
          }
        }
      }
    }
  }

  // Build final merged embankment skirt mesh (1 draw call for all paths)
  const skirtGeo = buildSkirtGeometry(skirtAcc);
  if (skirtGeo) {
    const skirtMat = tv
      ? new THREE.MeshLambertMaterial({
          vertexColors: true,
          side: THREE.FrontSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1
        })
      : new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.97,
          metalness: 0.0,
          side: THREE.FrontSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1
        });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.receiveShadow = true;
    skirtMesh.castShadow = false;
    group.add(skirtMesh);
  }

  // Build final merged path surface meshes (1 draw call per used surface type)
  const anisotropy = tv ? 4 : 8;
  for (const kind of ['lightGravel', 'darkGravel', 'asphalt', 'sand'] as const) {
    const geo = buildFinalGeometry(accumulators[kind]);
    if (!geo) continue;
    const map = getRoadTexture(kind, anisotropy);
    const isSandMat = kind === 'sand';
    const mat = tv
      ? new THREE.MeshLambertMaterial({
          map,
          transparent: isSandMat,
          depthWrite: !isSandMat,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
          side: THREE.FrontSide,
        })
      : new THREE.MeshStandardMaterial({
          map,
          transparent: isSandMat,
          depthWrite: !isSandMat,
          roughness: 0.96,
          metalness: 0.0,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
          side: THREE.FrontSide,
        });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    group.add(mesh);
  }

  return group;
}
