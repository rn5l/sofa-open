import * as THREE from 'three';
import type { Vec2 } from '@golf2/golf-core';

export interface PathDefinition {
  width: number;
  points: Vec2[];
}

export interface BuildPathsOptions {
  paths: PathDefinition[];
  sampleHeight: (x: number, z: number) => number;
  tv: boolean;
  vergeColorTop: string;
  vergeColorBottom: string;
}

type PathKind = 'asphaltWide' | 'asphaltNarrow' | 'gravel';

interface CrossSection {
  x: number;
  z: number;
  nx: number;
  nz: number;
  v: number;
  centerY: number;
  slope: number;
}

const MAX_CROSS_SLOPE = 0.045; // Max ~4.5% (2.6 deg) lateral tilt so roads never look crooked on hillsides
const MIN_SKIRT_WIDTH = 0.85;
const MAX_SKIRT_WIDTH = 5.2;

let cachedAsphaltWideTex: THREE.CanvasTexture | null = null;
let cachedAsphaltNarrowTex: THREE.CanvasTexture | null = null;
let cachedGravelTex: THREE.CanvasTexture | null = null;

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

function makeAsphaltTexture(withCenterLine: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(withCenterLine ? 88421 : 88422);

  // Slate-charcoal asphalt base (slightly lifted so sunlit aggregate & shadows read cleanly)
  ctx.fillStyle = '#4e545b';
  ctx.fillRect(0, 0, size, size);

  // Subtle weathered wheel-track darkening along both lanes
  for (const laneU of [0.28, 0.72]) {
    const gx = laneU * size;
    const grad = ctx.createLinearGradient(gx - 34, 0, gx + 34, 0);
    grad.addColorStop(0, 'rgba(30,34,38,0)');
    grad.addColorStop(0.5, 'rgba(26,30,34,0.18)');
    grad.addColorStop(1, 'rgba(30,34,38,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(gx - 34, 0, 68, size);
  }

  // Tileable mineral aggregate grain (multi-scale speckles wrapped vertically)
  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n1 = (rng() - 0.5) * 20;
      const n2 = rng() > 0.94 ? (rng() > 0.45 ? 18 : -16) : 0;
      const d = n1 + n2;
      data[idx] = Math.max(0, Math.min(255, data[idx] + d));
      data[idx + 1] = Math.max(0, Math.min(255, data[idx + 1] + d));
      data[idx + 2] = Math.max(0, Math.min(255, data[idx + 2] + d));
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle longitudinal asphalt rolling seams
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fillRect(size * 0.495, 0, 2, size);

  // Crisp light stone/concrete curb shoulders along both edges
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : size - 15;
    ctx.fillStyle = '#aeb3b0';
    ctx.fillRect(x0, 0, 15, size);
    // Subtle dark inner lip shadow separating asphalt from edge kerb
    ctx.fillStyle = 'rgba(22,25,28,0.42)';
    ctx.fillRect(side === 0 ? 15 : size - 18, 0, 3, size);
    // Fine edge stone speckle
    for (let i = 0; i < 160; i++) {
      const sx = x0 + rng() * 15;
      const sy = rng() * size;
      const shade = rng() > 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(60,65,62,0.18)';
      ctx.fillStyle = shade;
      ctx.fillRect(sx, sy, 2, 2);
    }
  }

  // Optional subtle worn dashed center line on wide roads (>= 6.5 m)
  if (withCenterLine) {
    ctx.fillStyle = 'rgba(226,229,224,0.72)';
    ctx.fillRect(size * 0.5 - 3, 28, 6, 98);
    ctx.fillRect(size * 0.5 - 3, 182, 6, 62);
    // Slight wear speckles so line looks painted onto asphalt rather than sterile UI
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = 'rgba(72,78,84,0.35)';
      ctx.fillRect(size * 0.5 - 3 + rng() * 6, rng() * size, 1.5, 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.userData.ownTexture = false;
  return tex;
}

function makeGravelTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(77319);

  // Warm compacted limestone / light concrete cart-path base
  ctx.fillStyle = '#c4baa6';
  ctx.fillRect(0, 0, size, size);

  // Subtle compacted cart wheel tracks
  for (const laneU of [0.30, 0.70]) {
    const gx = laneU * size;
    const grad = ctx.createLinearGradient(gx - 28, 0, gx + 28, 0);
    grad.addColorStop(0, 'rgba(130,118,98,0)');
    grad.addColorStop(0.5, 'rgba(128,116,94,0.16)');
    grad.addColorStop(1, 'rgba(130,118,98,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(gx - 28, 0, 56, size);
  }

  // Fine mineral grain
  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const d = (rng() - 0.5) * 24;
      data[idx] = Math.max(0, Math.min(255, data[idx] + d));
      data[idx + 1] = Math.max(0, Math.min(255, data[idx + 1] + d * 0.96));
      data[idx + 2] = Math.max(0, Math.min(255, data[idx + 2] + d * 0.9));
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle pebble flecks (wrapped vertically for seamless tiling)
  for (let i = 0; i < 650; i++) {
    const px = 14 + rng() * (size - 28);
    const py = rng() * size;
    const r = 0.8 + rng() * 1.9;
    ctx.fillStyle =
      rng() > 0.5 ? 'rgba(242,236,222,0.45)' : 'rgba(126,114,92,0.34)';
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

  // Crisp compacted earth/stone edging along both sides so path pops neatly from grass
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : size - 16;
    const grad = ctx.createLinearGradient(
      side === 0 ? 0 : size,
      0,
      side === 0 ? 18 : size - 18,
      0
    );
    grad.addColorStop(0, '#7c745f');
    grad.addColorStop(0.55, '#9d927b');
    grad.addColorStop(1, 'rgba(184,174,154,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(side === 0 ? 0 : size - 18, 0, 18, size);
    void x0;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.userData.ownTexture = false;
  return tex;
}

function getRoadTexture(kind: PathKind, anisotropy: number): THREE.CanvasTexture {
  if (kind === 'asphaltWide') {
    if (!cachedAsphaltWideTex) cachedAsphaltWideTex = makeAsphaltTexture(true);
    cachedAsphaltWideTex.anisotropy = anisotropy;
    return cachedAsphaltWideTex;
  }
  if (kind === 'asphaltNarrow') {
    if (!cachedAsphaltNarrowTex) cachedAsphaltNarrowTex = makeAsphaltTexture(false);
    cachedAsphaltNarrowTex.anisotropy = anisotropy;
    return cachedAsphaltNarrowTex;
  }
  if (!cachedGravelTex) cachedGravelTex = makeGravelTexture();
  cachedGravelTex.anisotropy = anisotropy;
  return cachedGravelTex;
}

function resampleCatmullRom(rawPts: Vec2[], stepM: number): Vec2[] {
  const pts: Vec2[] = [];
  for (const p of rawPts) {
    if (!pts.length || Math.hypot(p.x - pts[pts.length - 1].x, p.z - pts[pts.length - 1].z) >= 0.6) {
      pts.push({ x: p.x, z: p.z });
    }
  }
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
    const sub = Math.max(1, Math.round(segLen / stepM));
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
    asphaltWide: { positions: [], uvs: [], indices: [] },
    asphaltNarrow: { positions: [], uvs: [], indices: [] },
    gravel: { positions: [], uvs: [], indices: [] },
  };
  const skirtAcc: SkirtAccumulator = { positions: [], colors: [], indices: [] };

  const colTop = new THREE.Color(opts.vergeColorTop).multiplyScalar(0.84);
  const colBottom = new THREE.Color(opts.vergeColorBottom);

  const stepM = tv ? 4.4 : 2.6;
  const crossSteps = 4; // 5 vertices across width -> crisp smooth road crown & accurate leveling

  for (const path of paths) {
    const width = Math.max(1.5, path.width || 2.6);
    const hw = width * 0.5;
    const kind: PathKind =
      width >= 6.5 ? 'asphaltWide' : width >= 5.2 ? 'asphaltNarrow' : 'gravel';
    const lift = kind === 'asphaltWide' ? 0.095 : kind === 'asphaltNarrow' ? 0.08 : 0.065;
    const crown = kind === 'gravel' ? 0.015 : 0.035;
    const vScale = kind === 'gravel' ? 1 / 4.5 : 1 / 8.0;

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
      const slope = THREE.MathUtils.clamp((hL - hR) / width, -MAX_CROSS_SLOPE, MAX_CROSS_SLOPE);
      rawSlopes.push(slope);
      rawCenters.push(Math.max(hC, 0.5 * (hL + hR)));
    }

    const slopes = smoothArray(rawSlopes, 2);
    const smoothedCenters = smoothArray(rawCenters, 2);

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

    // 4. Append natural grassy embankment / shoulder skirts on both sides (zero floating downhill edges!)
    for (const side of [-1, 1]) {
      const sBase = skirtAcc.positions.length / 3;
      for (let i = 0; i < sections.length; i++) {
        const sec = sections[i];
        const edgeOff = side * hw;
        const ex = sec.x + sec.nx * edgeOff;
        const ez = sec.z + sec.nz * edgeOff;
        const ey = sec.centerY + sec.slope * edgeOff - 0.015;
        const groundEdge = sampleHeight(ex, ez);
        const drop = Math.max(0, Math.min(6.0, ey - groundEdge));
        const skirtW = THREE.MathUtils.clamp(MIN_SKIRT_WIDTH + drop * 2.15, MIN_SKIRT_WIDTH, MAX_SKIRT_WIDTH);
        const outOff = side * (hw + skirtW);
        const ox = sec.x + sec.nx * outOff;
        const oz = sec.z + sec.nz * outOff;
        const oy = sampleHeight(ox, oz) - 0.14;

        skirtAcc.positions.push(ex, ey, ez, ox, oy, oz);
        skirtAcc.colors.push(
          colTop.r, colTop.g, colTop.b,
          colBottom.r, colBottom.g, colBottom.b
        );
        if (i > 0) {
          const p0 = sBase + (i - 1) * 2;
          const p1 = sBase + i * 2;
          if (side > 0) {
            skirtAcc.indices.push(p0, p0 + 1, p1, p0 + 1, p1 + 1, p1);
          } else {
            skirtAcc.indices.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
          }
        }
      }
    }
  }

  // Build final merged embankment skirt mesh (1 draw call for all paths)
  const skirtGeo = buildSkirtGeometry(skirtAcc);
  if (skirtGeo) {
    const skirtMat = tv
      ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.96,
          metalness: 0.0,
          side: THREE.DoubleSide,
        });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.receiveShadow = true;
    skirtMesh.castShadow = false;
    group.add(skirtMesh);
  }

  // Build final merged road/path surface meshes (max 3 draw calls total across entire course)
  const anisotropy = tv ? 4 : 8;
  for (const kind of ['gravel', 'asphaltNarrow', 'asphaltWide'] as const) {
    const geo = buildFinalGeometry(accumulators[kind]);
    if (!geo) continue;
    const map = getRoadTexture(kind, anisotropy);
    const mat = tv
      ? new THREE.MeshLambertMaterial({
          map,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
          side: THREE.DoubleSide,
        })
      : new THREE.MeshStandardMaterial({
          map,
          roughness: kind === 'gravel' ? 0.96 : 0.88,
          metalness: 0.0,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
          side: THREE.DoubleSide,
        });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    group.add(mesh);
  }

  return group;
}
