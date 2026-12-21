import * as THREE from 'three';
import type { AvatarStyle, ClubSpec, GameQuality } from '@golf2/golf-core';
import type { AvatarConfig } from '../GolferAvatar';
import { getClothNormalMap } from '../../scene/ProceduralPBRTextures';
import { batch, line, loft, oval, part, type Colors } from './model';
import { gripHands } from './equipment';

const swingAxis = new THREE.Vector3(0, -0.50, -0.866).normalize();
const shoulderCenter = new THREE.Vector3(0, 1.31, 0.16);
const address = new THREE.Vector3(-0.09, 0.835, 0.39);
const SHAFT_REACH = 0.53;
const SHAFT_DROP = 0.793;

export const tourProBallDistance = address.z + SHAFT_REACH + 0.080;

// Bone indices inside the 17-bone comic skeleton.
const B_HIPS = 0;
const B_SPINE = 1;
const B_CHEST = 2;
const B_NECK = 3;
const B_HEAD = 4;
const B_PONY_BASE = 5;
const B_PONY_TIP = 6;
const B_ARM_L = 7;
const B_ELB_L = 8;
const B_ARM_R = 9;
const B_ELB_R = 10;
const B_THIGH_L = 11;
const B_KNEE_L = 12;
const B_THIGH_R = 14;
const B_KNEE_R = 15;

function smooth01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function createProPalette(quality: GameQuality): Colors {
  let cloth: THREE.Texture | null = null;
  if (quality === 'high' && typeof document !== 'undefined') {
    try {
      cloth = getClothNormalMap();
    } catch {
      cloth = null;
    }
  }
  const mk = (
    color: string,
    opts: { metalness?: number; roughness?: number; normal?: THREE.Texture | null; normalScale?: number } = {},
  ) =>
    new THREE.MeshStandardMaterial({
      color,
      metalness: opts.metalness ?? 0,
      roughness: opts.roughness ?? 0.68,
      normalMap: opts.normal ?? null,
      normalScale: opts.normal ? new THREE.Vector2(opts.normalScale ?? 0.12, opts.normalScale ?? 0.12) : undefined,
    });
  return {
    skin: mk('#ffc394', { roughness: 0.56 }),
    rose: mk('#da805e', { roughness: 0.60 }),
    hair: mk('#412622', { roughness: 0.54 }),
    brow: mk('#2d1b18', { roughness: 0.62 }),
    dark: mk('#1e1518', { roughness: 0.38 }),
    shoes: mk('#fffaf4', { roughness: 0.38 }),
    glove: mk('#fffaf4', { roughness: 0.50 }),
    seam: mk('#148683', { roughness: 0.80 }),
    white: mk('#fffaf4', { roughness: 0.56 }),
    iris: mk('#6a442d', { roughness: 0.24 }),
    cap: mk('#ff7022', { roughness: 0.78, normal: cloth, normalScale: 0.10 }),
    trim: mk('#b63f14', { roughness: 0.70 }),
    polo: mk('#22a6b3', { roughness: 0.82, normal: cloth, normalScale: 0.14 }),
    body: mk('#f7fbff', { roughness: 0.80, normal: cloth, normalScale: 0.13 }),
    pants: mk('#2c3f5e', { roughness: 0.76, normal: cloth, normalScale: 0.12 }),
    belt: mk('#172338', { roughness: 0.48 }),
    steel: mk('#dce6ee', { metalness: 0.82, roughness: 0.22 }),
    graphite: mk('#23334a', { metalness: 0.28, roughness: 0.28 }),
    rubber: mk('#141c28', { roughness: 0.88 }),
  };
}

// ---------- Seamless Welded Skinned Loft Builder ----------

interface SkinnedRing {
  cx: number;
  cy: number;
  cz: number;
  ux: number;
  uy: number;
  uz: number;
  vx: number;
  vy: number;
  vz: number;
  ru: number;
  rv: number;
  pleatAmp?: number;
  pleats?: number;
  bones: [number, number, number, number];
  weights: [number, number, number, number];
}

interface Bucket {
  pos: number[];
  norm: number[];
  idx: number[];
  skinIdx: number[];
  skinW: number[];
  uv: number[];
}

class SkinnedBodyBuilder {
  private buckets: Bucket[];
  private readonly matCount: number;
  constructor(matCount: number) {
    this.matCount = matCount;
    this.buckets = Array.from({ length: matCount }, () => ({
      pos: [],
      norm: [],
      idx: [],
      skinIdx: [],
      skinW: [],
      uv: [],
    }));
  }

  /**
   * Appends a continuous loft whose bands may switch material cleanly
   * while sharing exact ring positions and averaged smooth normals.
   */
  public addLoft(
    rings: SkinnedRing[],
    bandMaterials: number[],
    segs: number,
    opts: { capStart?: boolean; capEnd?: boolean } = {},
  ) {
    const rows = rings.length;
    const gridPos: THREE.Vector3[][] = [];
    const gridOut: THREE.Vector3[][] = [];
    const gridNorm: THREE.Vector3[][] = [];

    for (let r = 0; r < rows; r++) {
      const sp = rings[r];
      const pRow: THREE.Vector3[] = [];
      const oRow: THREE.Vector3[] = [];
      const nRow: THREE.Vector3[] = [];
      const pleatAmp = sp.pleatAmp ?? 0;
      const pleats = sp.pleats ?? 10;
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const wave = pleatAmp ? 1 + pleatAmp * Math.cos(a * pleats) : 1;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ox = sp.ux * ca * sp.ru + sp.vx * sa * sp.rv;
        const oy = sp.uy * ca * sp.ru + sp.vy * sa * sp.rv;
        const oz = sp.uz * ca * sp.ru + sp.vz * sa * sp.rv;
        pRow.push(new THREE.Vector3(sp.cx + ox * wave, sp.cy + oy * wave, sp.cz + oz * wave));
        const out = new THREE.Vector3(
          sp.ux * (ca / Math.max(0.005, sp.ru)) + sp.vx * (sa / Math.max(0.005, sp.rv)),
          sp.uy * (ca / Math.max(0.005, sp.ru)) + sp.vy * (sa / Math.max(0.005, sp.rv)),
          sp.uz * (ca / Math.max(0.005, sp.ru)) + sp.vz * (sa / Math.max(0.005, sp.rv)),
        ).normalize();
        oRow.push(out);
        nRow.push(new THREE.Vector3());
      }
      gridPos.push(pRow);
      gridOut.push(oRow);
      gridNorm.push(nRow);
    }

    const e1 = gridPos[0][1].clone().sub(gridPos[0][0]);
    const e2 = gridPos[1][0].clone().sub(gridPos[0][0]);
    const testN = new THREE.Vector3().crossVectors(e1, e2);
    const flip = testN.dot(gridOut[0][0]) < 0;

    // Accumulate area-weighted smooth normals across ALL bands so color splits stay 100% seamless!
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();
    const fn = new THREE.Vector3();
    for (let r = 0; r < rows - 1; r++) {
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        const p00 = gridPos[r][s];
        const p01 = gridPos[r][sn];
        const p10 = gridPos[r + 1][s];
        if (!flip) {
          tmpA.subVectors(p01, p00);
          tmpB.subVectors(p10, p00);
        } else {
          tmpA.subVectors(p10, p00);
          tmpB.subVectors(p01, p00);
        }
        fn.crossVectors(tmpA, tmpB);
        gridNorm[r][s].add(fn);
        gridNorm[r][sn].add(fn);
        gridNorm[r + 1][s].add(fn);
        gridNorm[r + 1][sn].add(fn);
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let s = 0; s < segs; s++) {
        if (gridNorm[r][s].lengthSq() > 1e-10) gridNorm[r][s].normalize();
        else gridNorm[r][s].copy(gridOut[r][s]);
      }
    }

    const pushVert = (b: Bucket, p: THREE.Vector3, n: THREE.Vector3, sp: SkinnedRing, u: number, v: number) => {
      const i = b.pos.length / 3;
      b.pos.push(p.x, p.y, p.z);
      b.norm.push(n.x, n.y, n.z);
      b.uv.push(u, v);
      b.skinIdx.push(sp.bones[0], sp.bones[1], sp.bones[2], sp.bones[3]);
      b.skinW.push(sp.weights[0], sp.weights[1], sp.weights[2], sp.weights[3]);
      return i;
    };

    for (let r = 0; r < rows - 1; r++) {
      const matI = bandMaterials[Math.min(r, bandMaterials.length - 1)];
      const b = this.buckets[matI];
      const spA = rings[r];
      const spB = rings[r + 1];
      const vA = r / Math.max(1, rows - 1);
      const vB = (r + 1) / Math.max(1, rows - 1);
      const rowA: number[] = [];
      const rowB: number[] = [];
      for (let s = 0; s < segs; s++) {
        rowA.push(pushVert(b, gridPos[r][s], gridNorm[r][s], spA, s / segs, vA));
        rowB.push(pushVert(b, gridPos[r + 1][s], gridNorm[r + 1][s], spB, s / segs, vB));
      }
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        if (!flip) {
          b.idx.push(rowA[s], rowA[sn], rowB[s], rowB[s], rowA[sn], rowB[sn]);
        } else {
          b.idx.push(rowA[s], rowB[s], rowA[sn], rowA[sn], rowB[s], rowB[sn]);
        }
      }
    }

    const addCap = (rIdx: number, matI: number, invertCap: boolean) => {
      const sp = rings[rIdx];
      const b = this.buckets[matI];
      const center = new THREE.Vector3(sp.cx, sp.cy, sp.cz);
      const n = new THREE.Vector3().subVectors(gridPos[rIdx][0], center).cross(
        new THREE.Vector3().subVectors(gridPos[rIdx][Math.floor(segs / 4)], center),
      ).normalize();
      if (invertCap) n.negate();
      const ci = pushVert(b, center, n, sp, 0.5, 0.5);
      const ringIdx: number[] = [];
      for (let s = 0; s < segs; s++) {
        ringIdx.push(pushVert(b, gridPos[rIdx][s], n, sp, s / segs, 0));
      }
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        if (invertCap) b.idx.push(ci, ringIdx[s], ringIdx[sn]);
        else b.idx.push(ci, ringIdx[sn], ringIdx[s]);
      }
    };
    if (opts.capStart) addCap(0, bandMaterials[0], !flip);
    if (opts.capEnd) addCap(rows - 1, bandMaterials[Math.min(rows - 2, bandMaterials.length - 1)], flip);
  }

  public build(materials: THREE.Material[], skeleton: THREE.Skeleton): THREE.SkinnedMesh {
    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const skinIdx: number[] = [];
    const skinW: number[] = [];
    const indices: number[] = [];
    const geo = new THREE.BufferGeometry();
    let indexOffset = 0;
    let vertOffset = 0;
    for (let m = 0; m < this.matCount; m++) {
      const b = this.buckets[m];
      if (b.idx.length === 0) continue;
      const vCount = b.pos.length / 3;
      pos.push(...b.pos);
      norm.push(...b.norm);
      uv.push(...b.uv);
      skinIdx.push(...b.skinIdx);
      skinW.push(...b.skinW);
      for (let i = 0; i < b.idx.length; i++) indices.push(b.idx[i] + vertOffset);
      geo.addGroup(indexOffset, b.idx.length, m);
      indexOffset += b.idx.length;
      vertOffset += vCount;
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
    geo.setIndex(indices);
    const mesh = new THREE.SkinnedMesh(geo, materials);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.bind(skeleton);
    return mesh;
  }
}

function vRing(
  y: number,
  rx: number,
  rz: number,
  zOff: number,
  bA: number,
  wA: number,
  bB = B_HIPS,
  wB = 0,
  xOff = 0,
  pleatAmp = 0,
): SkinnedRing {
  return {
    cx: xOff,
    cy: y,
    cz: zOff,
    ux: 1,
    uy: 0,
    uz: 0,
    vx: 0,
    vy: 0,
    vz: 1,
    ru: rx,
    rv: rz,
    pleatAmp,
    pleats: 10,
    bones: [bA, bB, 0, 0],
    weights: [wA, wB, 0, 0],
  };
}

function buildSkeleton(isFemale: boolean) {
  const shX = isFemale ? 0.162 : 0.184;
  const hipX = isFemale ? 0.098 : 0.094;
  const thighLen = 0.41;
  const calfLen = 0.40;
  const upperArmLen = 0.275;
  const forearmLen = 0.265;

  const hips = new THREE.Bone();
  hips.position.set(0, 0.86, 0);
  const spine = new THREE.Bone();
  spine.position.set(0, 0.06, 0);
  hips.add(spine);
  const chest = new THREE.Bone();
  chest.position.set(0, 0.22, 0);
  spine.add(chest);
  const neck = new THREE.Bone();
  neck.position.set(0, 0.23, 0.008);
  chest.add(neck);
  const head = new THREE.Bone();
  head.position.set(0, 0.19, 0.024);
  neck.add(head);

  const ponytailBase = new THREE.Bone();
  ponytailBase.position.set(0, 0.046, -0.194);
  head.add(ponytailBase);
  const ponytailTip = new THREE.Bone();
  ponytailTip.position.set(0, -0.155, -0.088);
  ponytailBase.add(ponytailTip);

  const upperArmL = new THREE.Bone();
  upperArmL.position.set(shX, 0.185, 0);
  chest.add(upperArmL);
  const lowerArmL = new THREE.Bone();
  lowerArmL.position.set(upperArmLen, 0, 0);
  upperArmL.add(lowerArmL);

  const upperArmR = new THREE.Bone();
  upperArmR.position.set(-shX, 0.185, 0);
  chest.add(upperArmR);
  const lowerArmR = new THREE.Bone();
  lowerArmR.position.set(-upperArmLen, 0, 0);
  upperArmR.add(lowerArmR);

  const thighL = new THREE.Bone();
  thighL.position.set(hipX, -0.01, 0);
  hips.add(thighL);
  const kneeL = new THREE.Bone();
  kneeL.position.set(0, -thighLen, 0);
  thighL.add(kneeL);
  const footL = new THREE.Bone();
  footL.position.set(0, -calfLen, 0);
  kneeL.add(footL);

  const thighR = new THREE.Bone();
  thighR.position.set(-hipX, -0.01, 0);
  hips.add(thighR);
  const kneeR = new THREE.Bone();
  kneeR.position.set(0, -thighLen, 0);
  thighR.add(kneeR);
  const footR = new THREE.Bone();
  footR.position.set(0, -calfLen, 0);
  kneeR.add(footR);

  const bones = [
    hips, spine, chest, neck, head, ponytailBase, ponytailTip,
    upperArmL, lowerArmL, upperArmR, lowerArmR,
    thighL, kneeL, footL, thighR, kneeR, footR,
  ];
  return {
    bones, hips, spine, chest, neck, head, ponytailBase, ponytailTip,
    upperArmL, lowerArmL, upperArmR, lowerArmR,
    thighL, kneeL, footL, thighR, kneeR, footR,
    shX, hipX, thighLen, calfLen, upperArmLen, forearmLen,
  };
}

function buildUnifiedBodyMesh(
  c: Colors,
  quality: GameQuality,
  rig: ReturnType<typeof buildSkeleton>,
  isFemale: boolean,
  bottomMode: 'long' | 'short' | 'skirt',
): THREE.SkinnedMesh {
  const mats = [c.body, c.polo, c.pants, c.belt, c.skin, c.white, c.hair];
  const M_BODY = 0;
  const M_POLO = 1;
  const M_PANTS = 2;
  const M_BELT = 3;
  const M_SKIN = 4;
  const M_WHITE = 5;
  const M_HAIR = 6;

  const segs = quality === 'tv' ? 16 : quality === 'medium' ? 22 : 28;
  const armSegs = quality === 'tv' ? 10 : quality === 'medium' ? 14 : 16;
  const legSegs = quality === 'tv' ? 12 : quality === 'medium' ? 16 : 20;
  const skirtSegs = quality === 'tv' ? 20 : quality === 'medium' ? 28 : 36;

  const sb = new SkinnedBodyBuilder(mats.length);

  // --- 1. Seamless Continuous Pelvis → Belt → Waist → Polo → Shoulders → Neck ---
  if (isFemale) {
    sb.addLoft(
      [
        vRing(0.76, 0.088, 0.086, -0.004, B_HIPS, 1.0),
        vRing(0.81, 0.174, 0.130, -0.008, B_HIPS, 1.0),
        vRing(0.86, 0.180, 0.134, -0.006, B_HIPS, 1.0),
        vRing(0.90, 0.166, 0.122, -0.002, B_HIPS, 0.9, B_SPINE, 0.1),
        vRing(0.935, 0.148, 0.110, 0.0, B_HIPS, 0.72, B_SPINE, 0.28),
        vRing(0.938, 0.150, 0.112, 0.0, B_HIPS, 0.70, B_SPINE, 0.30),
        vRing(0.99, 0.132, 0.100, 0.0, B_HIPS, 0.38, B_SPINE, 0.62),
        vRing(1.06, 0.122, 0.094, 0.002, B_SPINE, 0.85, B_CHEST, 0.15),
        vRing(1.13, 0.138, 0.104, 0.006, B_SPINE, 0.35, B_CHEST, 0.65),
        vRing(1.185, 0.156, 0.116, 0.010, B_CHEST, 0.92, B_SPINE, 0.08),
        vRing(1.235, 0.164, 0.130, 0.020, B_CHEST, 1.0),
        vRing(1.280, 0.166, 0.136, 0.024, B_CHEST, 1.0),
        vRing(1.326, 0.166, 0.122, 0.014, B_CHEST, 0.95, B_NECK, 0.05),
        vRing(1.362, 0.140, 0.102, 0.008, B_CHEST, 0.78, B_NECK, 0.22),
        vRing(1.388, 0.072, 0.070, 0.008, B_CHEST, 0.32, B_NECK, 0.68),
        vRing(1.392, 0.054, 0.056, 0.008, B_NECK, 0.90, B_CHEST, 0.10),
        vRing(1.52, 0.052, 0.055, 0.016, B_NECK, 0.35, B_HEAD, 0.65),
      ],
      [
        M_PANTS, M_PANTS, M_PANTS, M_BELT, M_BELT,
        M_BODY, M_BODY, M_BODY, M_BODY,
        M_POLO, M_POLO, M_POLO, M_POLO, M_POLO,
        M_SKIN, M_SKIN,
      ],
      segs,
      { capStart: true, capEnd: true },
    );
  } else {
    sb.addLoft(
      [
        vRing(0.76, 0.088, 0.086, 0.0, B_HIPS, 1.0),
        vRing(0.81, 0.162, 0.118, 0.0, B_HIPS, 1.0),
        vRing(0.86, 0.168, 0.124, 0.0, B_HIPS, 1.0),
        vRing(0.90, 0.166, 0.122, 0.0, B_HIPS, 0.9, B_SPINE, 0.1),
        vRing(0.935, 0.160, 0.118, 0.0, B_HIPS, 0.72, B_SPINE, 0.28),
        vRing(0.938, 0.160, 0.118, 0.0, B_HIPS, 0.70, B_SPINE, 0.30),
        vRing(1.01, 0.156, 0.116, 0.002, B_HIPS, 0.32, B_SPINE, 0.68),
        vRing(1.10, 0.160, 0.120, 0.006, B_SPINE, 0.65, B_CHEST, 0.35),
        vRing(1.185, 0.172, 0.128, 0.009, B_CHEST, 0.92, B_SPINE, 0.08),
        vRing(1.245, 0.184, 0.134, 0.012, B_CHEST, 1.0),
        vRing(1.298, 0.190, 0.132, 0.010, B_CHEST, 1.0),
        vRing(1.345, 0.182, 0.120, 0.008, B_CHEST, 0.94, B_NECK, 0.06),
        vRing(1.372, 0.148, 0.104, 0.008, B_CHEST, 0.76, B_NECK, 0.24),
        vRing(1.392, 0.080, 0.078, 0.008, B_CHEST, 0.30, B_NECK, 0.70),
        vRing(1.396, 0.060, 0.062, 0.008, B_NECK, 0.90, B_CHEST, 0.10),
        vRing(1.52, 0.058, 0.060, 0.016, B_NECK, 0.35, B_HEAD, 0.65),
      ],
      [
        M_PANTS, M_PANTS, M_PANTS, M_BELT, M_BELT,
        M_BODY, M_BODY, M_BODY,
        M_POLO, M_POLO, M_POLO, M_POLO, M_POLO,
        M_SKIN, M_SKIN,
      ],
      segs,
      { capStart: true, capEnd: true },
    );
  }

  // --- 2. Optional Pleated A-line Skort (clears inner pelvis back AND bent thighs in all poses) ---
  if (bottomMode === 'skirt') {
    sb.addLoft(
      [
        vRing(0.522, 0.276, 0.184, 0.062, B_HIPS, 1.0, B_HIPS, 0, 0, 0.042),
        vRing(0.537, 0.272, 0.181, 0.058, B_HIPS, 1.0, B_HIPS, 0, 0, 0.041),
        vRing(0.553, 0.268, 0.178, 0.054, B_HIPS, 1.0, B_HIPS, 0, 0, 0.040),
        vRing(0.650, 0.248, 0.168, 0.040, B_HIPS, 1.0, B_HIPS, 0, 0, 0.028),
        vRing(0.760, 0.222, 0.158, 0.014, B_HIPS, 1.0, B_HIPS, 0, 0, 0.014),
        vRing(0.865, 0.194, 0.148, -0.008, B_HIPS, 1.0),
        vRing(0.928, 0.152, 0.114, 0.0, B_HIPS, 0.85, B_SPINE, 0.15),
      ],
      [M_PANTS, M_WHITE, M_PANTS, M_PANTS, M_PANTS, M_PANTS],
      skirtSegs,
      { capStart: true, capEnd: false },
    );
  }

  // --- 3. Seamless Sleeved Arms (deltoid tucked into torso → crisp cuff → elbow → wrist) ---
  for (const side of [1, -1] as const) {
    const bU = side > 0 ? B_ARM_L : B_ARM_R;
    const bL = side > 0 ? B_ELB_L : B_ELB_R;
    const shX = rig.shX;
    const uLen = rig.upperArmLen;
    const fLen = rig.forearmLen;
    const y = 0.86 + 0.06 + 0.22 + 0.185;
    const ar = isFemale ? 0.82 : 1.0;

    const stations: Array<[dx: number, ry: number, rz: number, wC: number, wU: number, wL: number]> = [
      [-0.048, 0.056 * ar, 0.058 * ar, 0.92, 0.08, 0],
      [-0.004, 0.066 * ar, 0.068 * ar, 0.58, 0.42, 0],
      [0.036, 0.069 * ar, 0.071 * ar, 0.18, 0.82, 0],
      [0.105, 0.066 * ar, 0.068 * ar, 0, 1.0, 0],
      [0.154, 0.059 * ar, 0.061 * ar, 0, 1.0, 0],
      [0.170, 0.055 * ar, 0.057 * ar, 0, 1.0, 0],
      [0.176, 0.050 * ar, 0.051 * ar, 0, 1.0, 0],
      [uLen - 0.052, 0.046 * ar, 0.047 * ar, 0, 0.92, 0.08],
      [uLen - 0.014, 0.045 * ar, 0.045 * ar, 0, 0.65, 0.35],
      [uLen + 0.018, 0.044 * ar, 0.044 * ar, 0, 0.35, 0.65],
      [uLen + 0.056, 0.045 * ar, 0.045 * ar, 0, 0.08, 0.92],
      [uLen + fLen * 0.48, 0.041 * ar, 0.040 * ar, 0, 0, 1.0],
      [uLen + fLen * 0.82, 0.031 * ar, 0.029 * ar, 0, 0, 1.0],
      [uLen + fLen, 0.026 * ar, 0.025 * ar, 0, 0, 1.0],
    ];
    const rings: SkinnedRing[] = stations.map(([dx, ry, rz, wC, wU, wL]) => ({
      cx: side * (shX + dx),
      cy: y,
      cz: 0,
      ux: 0,
      uy: 1,
      uz: 0,
      vx: 0,
      vy: 0,
      vz: 1,
      ru: ry,
      rv: rz,
      bones: [B_CHEST, bU, bL, 0],
      weights: [wC, wU, wL, 0],
    }));
    const armMats = [
      M_POLO, M_POLO, M_POLO, M_POLO,
      M_BODY, M_BODY,
      M_SKIN, M_SKIN, M_SKIN, M_SKIN, M_SKIN, M_SKIN, M_SKIN,
    ];
    sb.addLoft(rings, armMats, armSegs, { capStart: true, capEnd: true });
  }

  // --- 4. Seamless Continuous Legs (hip → thigh → smooth knee bend → calf → sock → ankle) ---
  for (const side of [1, -1] as const) {
    const bT = side > 0 ? B_THIGH_L : B_THIGH_R;
    const bK = side > 0 ? B_KNEE_L : B_KNEE_R;
    const hx = side * rig.hipX;
    const f = isFemale ? 0.87 : 1.0;

    if (bottomMode === 'long') {
      const rings: SkinnedRing[] = [
        vRing(0.068, 0.064 * f, 0.070 * f, 0.008, bK, 1.0, B_HIPS, 0, hx),
        vRing(0.115, 0.069 * f, 0.074 * f, 0.004, bK, 1.0, B_HIPS, 0, hx),
        vRing(0.240, 0.068 * f, 0.073 * f, 0.0, bK, 1.0, B_HIPS, 0, hx),
        vRing(0.390, 0.072 * f, 0.078 * f, 0.0, bK, 0.88, bT, 0.12, hx),
        vRing(0.445, 0.075 * f, 0.080 * f, 0.0, bK, 0.55, bT, 0.45, hx),
        vRing(0.495, 0.078 * f, 0.084 * f, 0.0, bT, 0.86, bK, 0.14, hx),
        vRing(0.650, 0.088 * f, 0.095 * f, 0.0, bT, 1.0, B_HIPS, 0, hx),
        vRing(0.795, 0.092 * (isFemale ? 1.02 : 1.0), 0.106 * (isFemale ? 1.02 : 1.0), 0.0, bT, 0.72, B_HIPS, 0.28, hx),
        vRing(0.875, 0.082 * f, 0.098 * f, 0.0, B_HIPS, 0.82, bT, 0.18, hx),
      ];
      sb.addLoft(rings, Array(rings.length - 1).fill(M_PANTS), legSegs, { capStart: true, capEnd: true });
    } else {
      const sockTop = bottomMode === 'skirt' ? 0.138 : 0.165;
      const rings: SkinnedRing[] = [
        vRing(0.065, 0.044 * f, 0.048 * f, 0.002, bK, 1.0, B_HIPS, 0, hx),
        vRing(sockTop, 0.044 * f, 0.049 * f, 0.0, bK, 1.0, B_HIPS, 0, hx),
        vRing(sockTop + 0.006, 0.039 * f, 0.044 * f, 0.0, bK, 1.0, B_HIPS, 0, hx),
        vRing(0.280, 0.056 * f, 0.062 * f, -0.006, bK, 1.0, B_HIPS, 0, hx),
        vRing(0.390, 0.054 * f, 0.059 * f, 0.0, bK, 0.86, bT, 0.14, hx),
        vRing(0.450, 0.056 * f, 0.061 * f, 0.006, bK, 0.50, bT, 0.50, hx),
        vRing(0.515, 0.063 * f, 0.067 * f, 0.002, bT, 0.88, bK, 0.12, hx),
        ...(bottomMode === 'short'
          ? [
              vRing(0.530, 0.082 * f, 0.086 * f, 0.0, bT, 0.96, bK, 0.04, hx),
              vRing(0.670, 0.089 * f, 0.095 * f, 0.0, bT, 1.0, B_HIPS, 0, hx),
              vRing(0.795, 0.092 * f, 0.104 * f, 0.0, bT, 0.72, B_HIPS, 0.28, hx),
              vRing(0.875, 0.082 * f, 0.096 * f, 0.0, B_HIPS, 0.82, bT, 0.18, hx),
            ]
          : [
              vRing(0.640, 0.072 * f, 0.078 * f, 0.0, bT, 1.0, B_HIPS, 0, hx),
              vRing(0.795, 0.080 * f, 0.088 * f, 0.0, bT, 0.72, B_HIPS, 0.28, hx),
            ]),
      ];
      const legMats = [
        M_WHITE, M_SKIN, M_SKIN, M_SKIN, M_SKIN, M_SKIN,
        ...(bottomMode === 'short' ? [M_PANTS, M_PANTS, M_PANTS, M_PANTS] : [M_SKIN, M_SKIN]),
      ];
      sb.addLoft(rings, legMats, legSegs, { capStart: true, capEnd: true });
    }
  }

  // --- 5. Secondary-Motion Skinned Ponytail (Female) ---
  if (isFemale) {
    const pSegs = quality === 'tv' ? 10 : quality === 'medium' ? 14 : 18;
    const pBaseY = 0.86 + 0.06 + 0.22 + 0.23 + 0.19 + 0.046;
    const pBaseZ = 0.008 + 0.024 - 0.194;
    const pStations: Array<[y: number, z: number, rx: number, rz: number, wBase: number, wTip: number]> = [
      [pBaseY + 0.006, pBaseZ + 0.004, 0.026, 0.026, 1.0, 0.0],
      [pBaseY + 0.014, pBaseZ - 0.036, 0.044, 0.038, 0.92, 0.08],
      [pBaseY - 0.028, pBaseZ - 0.086, 0.064, 0.056, 0.74, 0.26],
      [pBaseY - 0.098, pBaseZ - 0.104, 0.068, 0.058, 0.48, 0.52],
      [pBaseY - 0.178, pBaseZ - 0.090, 0.058, 0.048, 0.24, 0.76],
      [pBaseY - 0.252, pBaseZ - 0.098, 0.044, 0.036, 0.08, 0.92],
      [pBaseY - 0.312, pBaseZ - 0.078, 0.026, 0.022, 0.0, 1.0],
      [pBaseY - 0.356, pBaseZ - 0.056, 0.010, 0.009, 0.0, 1.0],
    ];
    const pRings: SkinnedRing[] = pStations.map(([cy, cz, rx, rz, wB, wT], j) => {
      const prev = pStations[Math.max(0, j - 1)];
      const next = pStations[Math.min(pStations.length - 1, j + 1)];
      const ty = next[0] - prev[0];
      const tz = next[1] - prev[1];
      const len = Math.hypot(ty, tz) || 1;
      return {
        cx: 0, cy, cz,
        ux: 1, uy: 0, uz: 0,
        vx: 0, vy: -tz / len, vz: ty / len,
        ru: rx, rv: rz,
        bones: [B_PONY_BASE, B_PONY_TIP, 0, 0],
        weights: [wB, wT, 0, 0],
      };
    });
    sb.addLoft(pRings, Array(pRings.length - 1).fill(M_HAIR), pSegs, { capStart: true, capEnd: true });
  }

  rig.hips.updateMatrixWorld(true);
  return sb.build(mats, new THREE.Skeleton(rig.bones));
}

function attachComicHeadDetails(
  headBone: THREE.Bone,
  c: Colors,
  isFemale: boolean,
  headScale: number,
) {
  const h = new THREE.Group();
  h.scale.setScalar(headScale);
  headBone.add(h);

  const capGroup = part(h);
  const visorGroup = part(h);
  const hairCrown = part(h);

  // Beloved comic Tour-Classic head proportions — clean & NO cheek blush!
  if (isFemale) {
    loft(
      h,
      c.skin,
      [
        [-0.168, 0.024, 0.036, 0.038],
        [-0.158, 0.066, 0.082, 0.030],
        [-0.132, 0.104, 0.116, 0.016],
        [-0.095, 0.132, 0.140, 0.008],
        [-0.046, 0.149, 0.154],
        [0.030, 0.156, 0.160],
        [0.120, 0.136, 0.138],
        [0.160, 0.088, 0.088],
      ],
      36,
    );
    // Single smooth continuous rear hair dome (no horizontal ear-to-ear crease!).
    loft(
      h,
      c.hair,
      [
        [-0.112, 0.078, 0.068, -0.098],
        [-0.065, 0.128, 0.114, -0.072],
        [-0.010, 0.156, 0.140, -0.048],
        [0.055, 0.166, 0.156, -0.036],
        [0.120, 0.154, 0.148, -0.028],
        [0.168, 0.114, 0.116, -0.022],
        [0.194, 0.058, 0.066, -0.018],
      ],
      32,
    );
    // Scrunchie positioned neatly below visor band line so zero intersection.
    oval(h, c.cap, 0, 0.046, -0.192, 0.034, 0.028, 0.024);
    for (const s of [-1, 1]) {
      line(h, c.cap, 0.009, [s * 0.011, 0.034, -0.208], [s * 0.032, -0.008, -0.218], [s * 0.042, -0.046, -0.210]);
      line(h, c.hair, 0.018, [s * 0.130, 0.068, 0.050], [s * 0.144, 0.010, 0.042], [s * 0.136, -0.044, 0.032]);
      oval(h, c.white, s * 0.160, -0.078, 0.008, 0.012, 0.012, 0.012);
    }
    // Smooth layered crown & softly swept side bangs for visor / capless.
    oval(hairCrown, c.hair, -0.040, 0.150, 0.024, 0.118, 0.058, 0.120).rotation.set(-0.18, -0.22, 0.22);
    oval(hairCrown, c.hair, 0.050, 0.144, 0.034, 0.106, 0.052, 0.110).rotation.set(-0.22, 0.24, -0.24);
    line(hairCrown, c.hair, 0.030, [-0.076, 0.134, 0.114], [-0.004, 0.126, 0.142], [0.082, 0.098, 0.132], [0.134, 0.052, 0.078]);
    line(hairCrown, c.hair, 0.024, [-0.042, 0.136, 0.112], [-0.108, 0.102, 0.112], [-0.138, 0.055, 0.068]);
  } else {
    loft(
      h,
      c.skin,
      [
        [-0.170, 0.032, 0.048, 0.038],
        [-0.160, 0.082, 0.098, 0.028],
        [-0.136, 0.116, 0.126, 0.016],
        [-0.100, 0.140, 0.146, 0.008],
        [-0.048, 0.154, 0.158],
        [0.030, 0.160, 0.162],
        [0.120, 0.140, 0.140],
        [0.160, 0.090, 0.090],
      ],
      36,
    );
    // Smooth continuous male rear hair extending down to a natural tapered nape!
    loft(
      h,
      c.hair,
      [
        [-0.122, 0.072, 0.064, -0.096],
        [-0.078, 0.118, 0.104, -0.074],
        [-0.024, 0.152, 0.138, -0.052],
        [0.048, 0.164, 0.156, -0.036],
        [0.118, 0.152, 0.148, -0.026],
        [0.168, 0.114, 0.118, -0.018],
        [0.194, 0.060, 0.068, -0.012],
      ],
      32,
    );
    for (const s of [-1, 1]) {
      oval(h, c.hair, s * 0.150, 0.020, 0.024, 0.018, 0.070, 0.056).rotation.x = 0.25;
    }
    oval(hairCrown, c.hair, -0.020, 0.152, 0.056, 0.118, 0.054, 0.098).rotation.x = -0.22;
    oval(hairCrown, c.hair, 0.046, 0.144, 0.072, 0.084, 0.044, 0.072).rotation.set(-0.28, 0.25, -0.20);
  }

  for (const s of [-1, 1]) {
    oval(h, c.skin, s * 0.154, -0.038, 0, 0.033, 0.048, 0.028);
    oval(h, c.rose, s * 0.166, -0.038, 0.019, 0.013, 0.025, 0.008);
    const eye = part(h, s * 0.066, -0.022, 0.140);
    eye.rotation.y = s * 0.40;
    oval(eye, c.dark, 0, 0.005, 0, 0.036, 0.045, 0.013);
    oval(eye, c.white, 0, 0, 0.002, 0.035, 0.042, 0.014);
    oval(eye, c.iris, -s * 0.003, 0.001, 0.012, 0.022, 0.033, 0.009);
    oval(eye, c.dark, -s * 0.003, 0.004, 0.016, 0.017, 0.027, 0.007);
    oval(eye, c.white, -0.008, 0.016, 0.023, 0.006, 0.007, 0.003);
    oval(eye, c.white, 0.007, -0.008, 0.023, 0.0025, 0.0025, 0.001);
    if (isFemale) {
      line(eye, c.brow, 0.0038, [-s * 0.036, 0.062, 0.007], [s * 0.004, 0.076, 0.009], [s * 0.035, 0.060, -0.002]);
      line(eye, c.dark, 0.0034, [-s * 0.031, 0.028, 0.010], [0, 0.043, 0.013], [s * 0.039, 0.038, 0.006]);
      line(eye, c.dark, 0.0024, [s * 0.030, 0.030, 0.009], [s * 0.044, 0.043, 0.003]);
    } else {
      line(eye, c.brow, 0.0062, [-s * 0.037, 0.060, 0.007], [0, 0.070, 0.009], [s * 0.036, 0.060, -0.002]);
    }
  }
  oval(h, c.skin, 0, -0.068, 0.151, 0.016, 0.014, 0.017);
  if (isFemale) {
    line(h, c.rose, 0.0048, [-0.035, -0.104, 0.145], [0, -0.114, 0.150], [0.035, -0.104, 0.145]);
  } else {
    line(h, c.brow, 0.0028, [-0.040, -0.105, 0.148], [0, -0.114, 0.152], [0.040, -0.105, 0.148]);
  }

  loft(
    capGroup,
    c.cap,
    [
      [0.072, 0.178, 0.192, -0.009],
      [0.076, 0.182, 0.196, -0.009],
      [0.142, 0.175, 0.188, -0.010],
      [0.188, 0.158, 0.171, -0.012],
      [0.222, 0.128, 0.142, -0.015],
      [0.248, 0.080, 0.098, -0.016],
      [0.260, 0.032, 0.044, -0.016],
    ],
    36,
  );
  oval(capGroup, c.cap, 0, 0.260, -0.016, 0.022, 0.012, 0.022);
  for (let i = 0; i < 6 && c.trim.userData.quality === 'high'; i++) {
    const a = (i * Math.PI) / 3;
    const seam = part(capGroup, 0, 0, -0.01);
    seam.rotation.y = a;
    seam.scale.z = 1 - 0.08 * Math.sin(a) ** 2;
    line(seam, c.trim, 0.0016, [0, 0.072, 0.195], [0, 0.141, 0.188], [0, 0.188, 0.170], [0, 0.223, 0.140], [0, 0.249, 0.095], [0, 0.260, 0.018]);
  }
  // Snug-fitting athletic visor band clearing the hair crown cleanly above the scrunchie.
  loft(visorGroup, c.cap, [[0.082, 0.165, 0.177, -0.014], [0.122, 0.162, 0.173, -0.014]], 34);
  loft(visorGroup, c.trim, [[0.120, 0.163, 0.174, -0.014], [0.127, 0.161, 0.172, -0.014]], 34);
  for (const parent of [capGroup, visorGroup]) {
    for (let i = 0; i < 2; i++) {
      const brim = oval(parent, i ? c.cap : c.trim, 0, 0.094 + i * 0.005, 0.15, 0.168, 0.009, 0.138);
      const p = brim.geometry.attributes.position;
      for (let j = 0; j < p.count; j++) p.setY(j, p.getY(j) - 4.5 * p.getX(j) ** 2 - 1.6 * p.getZ(j));
      brim.geometry.computeVertexNormals();
    }
  }
  batch(h);
  return { capGroup, visorGroup, hairCrown };
}

function attachChestCollar(chestBone: THREE.Bone, c: Colors, isFemale: boolean) {
  const g = part(chestBone, 0, 0.23, 0.008);
  loft(g, c.polo, [
    [-0.005, isFemale ? 0.092 : 0.100, isFemale ? 0.092 : 0.100],
    [0.040, isFemale ? 0.068 : 0.074, isFemale ? 0.072 : 0.078],
  ]);
  for (const s of [-1, 1]) {
    const collar = loft(g, c.polo, [
      [-0.056, 0.003, 0.006, isFemale ? 0.118 : 0.128, s * 0.062],
      [-0.012, 0.042, 0.016, isFemale ? 0.102 : 0.110, s * 0.046],
      [0.032, 0.026, 0.018, isFemale ? 0.070 : 0.076, s * 0.052],
    ]);
    collar.rotation.x = 0.01;
    line(
      g,
      c.seam,
      0.002,
      [s * 0.007, -0.010, isFemale ? 0.122 : 0.132],
      [s * 0.062, -0.056, isFemale ? 0.126 : 0.136],
      [s * 0.088, -0.008, isFemale ? 0.102 : 0.110],
      [s * 0.070, 0.030, isFemale ? 0.078 : 0.084],
    );
    oval(g, c.white, 0, -0.068 + s * 0.016, isFemale ? 0.124 : 0.131, 0.0065, 0.0065, 0.0035);
  }
  if (!isFemale) {
    line(
      g,
      c.seam,
      0.0018,
      [0.048, -0.105, 0.122],
      [0.048, -0.160, 0.118],
      [0.082, -0.178, 0.106],
      [0.112, -0.160, 0.094],
      [0.112, -0.105, 0.102],
      [0.048, -0.105, 0.122],
    );
  }
  batch(g);
}

function attachBeltBuckle(hipsBone: THREE.Bone, c: Colors, isFemale: boolean) {
  const g = part(hipsBone, 0, 0.058, isFemale ? 0.116 : 0.124);
  oval(g, c.steel, 0, 0, 0, isFemale ? 0.026 : 0.036, isFemale ? 0.015 : 0.020, 0.006);
  batch(g);
}

function attachShoe(footBone: THREE.Bone, c: Colors, side: number, isFemale: boolean) {
  const shoe = part(footBone, 0, -0.04, 0.042);
  shoe.scale.setScalar(isFemale ? 0.90 : 1.0);
  shoe.rotation.y = side * 0.14;
  loft(shoe, c.rubber, [[0, 0.058, 0.126, 0.044], [0.012, 0.064, 0.135, 0.044], [0.021, 0.064, 0.135, 0.044]], 20);
  loft(shoe, c.cap, [[0.019, 0.065, 0.136, 0.044], [0.029, 0.065, 0.136, 0.044]], 20);
  loft(shoe, c.shoes, [[0.027, 0.064, 0.136, 0.044], [0.052, 0.063, 0.132, 0.041], [0.072, 0.058, 0.114, 0.026], [0.100, 0.050, 0.072, -0.008], [0.109, 0.046, 0.064, -0.010]], 20);
  for (const t of [-1, 1]) {
    line(shoe, c.cap, 0.007, [t * 0.062, 0.040, 0.062], [t * 0.058, 0.065, 0.036], [t * 0.050, 0.089, 0.004]);
  }
  if (c.steel.userData.quality !== 'tv') {
    for (let j = 0; j < 3; j++) {
      line(shoe, c.graphite, 0.003, [-0.024, 0.098 - j * 0.007, 0.054 + j * 0.020], [0, 0.108 - j * 0.008, 0.054 + j * 0.020], [0.024, 0.098 - j * 0.007, 0.054 + j * 0.020]);
    }
  }
  batch(shoe);
}

function buildProEquipment(root: THREE.Group, c: Colors, isFemale: boolean) {
  const pivot = part(root);
  const handle = part(pivot);
  handle.rotation.x = -Math.atan2(SHAFT_REACH, SHAFT_DROP);
  const length = Math.hypot(SHAFT_REACH, SHAFT_DROP);

  loft(handle, c.steel, [[-length, 0.0066, 0.0066], [-0.125, 0.0094, 0.0094]], 12);
  loft(handle, c.graphite, [[-0.74, 0.0076, 0.0076], [-0.135, 0.0106, 0.0106]], 12);
  loft(handle, c.rubber, [[-0.172, 0.0142, 0.0142], [-0.080, 0.0168, 0.0168], [0.092, 0.0188, 0.0188], [0.106, 0.0202, 0.0202], [0.111, 0.0175, 0.0175]], 16);
  for (const y of [-0.165, -0.155, 0.096]) {
    loft(handle, c.cap, [[y, 0.0195, 0.0195], [y + 0.0045, 0.0195, 0.0195]], 16);
  }
  loft(handle, c.rubber, [[-length - 0.009, 0.0135, 0.0135], [-length + 0.052, 0.0105, 0.0105]], 12);
  loft(handle, c.steel, [[-length + 0.048, 0.0108, 0.0108], [-length + 0.057, 0.0104, 0.0104]], 12);

  const wrists = gripHands(handle, c, {
    handScale: isFemale ? 0.86 : 1.0,
    proDetail: true,
    metal: c.steel,
    accent: c.cap,
  }).map((w) => w.applyEuler(handle.rotation));

  const heads = part(handle, 0, -length);
  heads.rotation.x = -handle.rotation.x;
  const wood = part(heads),
    iron = part(heads),
    putter = part(heads);

  loft(wood, c.graphite, [[-0.037, 0.046, 0.056, 0.054, -0.034], [-0.026, 0.060, 0.073, 0.054, -0.033], [0.006, 0.067, 0.080, 0.054, -0.036], [0.032, 0.054, 0.070, 0.054, -0.034], [0.043, 0.031, 0.041, 0.054, -0.029]]);
  oval(wood, c.steel, 0.023, 0, 0.054, 0.012, 0.034, 0.069);
  line(wood, c.cap, 0.003, [-0.088, 0.018, 0.009], [-0.098, 0.015, 0.054], [-0.086, 0.018, 0.102]);
  line(wood, c.white, 0.003, [-0.049, 0.043, 0.054], [-0.012, 0.041, 0.054]);
  loft(iron, c.steel, [[-0.036, 0.022, 0.070, 0.054, 0.009], [-0.029, 0.026, 0.077, 0.054, 0.009], [0.025, 0.012, 0.074, 0.054, -0.005], [0.032, 0.009, 0.064, 0.054, -0.009]]);
  oval(iron, c.graphite, -0.017, -0.004, 0.058, 0.009, 0.019, 0.055);
  oval(iron, c.cap, -0.026, -0.004, 0.058, 0.002, 0.006, 0.02);
  loft(putter, c.graphite, [[-0.035, 0.030, 0.084, 0.054], [-0.027, 0.033, 0.090, 0.054], [0.009, 0.033, 0.090, 0.054], [0.014, 0.029, 0.084, 0.054]]);
  oval(putter, c.steel, 0.029, -0.011, 0.054, 0.006, 0.025, 0.088);
  line(putter, c.white, 0.003, [-0.025, 0.015, 0.054], [0.026, 0.015, 0.054]);
  for (const head of [iron, wood]) {
    for (let i = -2; i <= 2; i++) {
      const x = head === iron ? 0.026 - i * 0.004 : 0.035;
      line(head, c.graphite, 0.0013, [x, i * 0.008, 0.018], [x, i * 0.008, 0.09]);
    }
  }
  batch(pivot);
  return { pivot, wrists, wood, iron, putter, heads };
}

export class TourProGolfer {
  public readonly root = new THREE.Group();
  private readonly colors: Colors;
  private readonly quality: GameQuality;
  private rigHolder = new THREE.Group();
  private rig!: ReturnType<typeof buildSkeleton>;
  private headDetails!: ReturnType<typeof attachComicHeadDetails>;
  private club!: ReturnType<typeof buildProEquipment>;
  private openPalms: THREE.Group[] = [];

  public groundDelta = 0;
  private lean = 0.38;
  private headScale = 1;
  private isFemale = false;
  private bottomMode: 'long' | 'short' | 'skirt' = 'long';
  private activeClubKind: 'wood' | 'iron' | 'putter' = 'wood';
  private woodScale = new THREE.Vector3(1, 1, 1);

  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpC = new THREE.Vector3();
  private readonly tmpD = new THREE.Vector3();
  private readonly tmpE = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpInv = new THREE.Quaternion();

  constructor(config: AvatarConfig, quality: GameQuality = 'high') {
    this.quality = quality;
    this.colors = createProPalette(quality);
    for (const m of Object.values(this.colors)) m.userData.quality = quality;
    this.root.add(this.rigHolder);
    this.configure(config, true);
    this.pose(0, 0);
  }

  private disposeRig() {
    this.rigHolder.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) mesh.geometry?.dispose();
    });
    while (this.rigHolder.children.length > 0) this.rigHolder.remove(this.rigHolder.children[0]);
    this.openPalms = [];
  }

  private buildVariant(config: AvatarConfig) {
    this.disposeRig();
    const isFemale = config.gender === 'female';
    const bottomMode: 'long' | 'short' | 'skirt' = (config.skirt ?? isFemale)
      ? 'skirt'
      : config.shorts
        ? 'short'
        : 'long';
    this.isFemale = isFemale;
    this.bottomMode = bottomMode;
    this.headScale = config.headScale;

    this.rig = buildSkeleton(isFemale);
    const bodyMesh = buildUnifiedBodyMesh(this.colors, this.quality, this.rig, isFemale, bottomMode);
    bodyMesh.add(this.rig.hips);
    this.rigHolder.add(bodyMesh);

    attachChestCollar(this.rig.chest, this.colors, isFemale);
    attachBeltBuckle(this.rig.hips, this.colors, isFemale);
    this.headDetails = attachComicHeadDetails(this.rig.head, this.colors, isFemale, config.headScale);
    attachShoe(this.rig.footL, this.colors, 1, isFemale);
    attachShoe(this.rig.footR, this.colors, -1, isFemale);

    for (const [parent, side] of [
      [this.rig.lowerArmL, 1],
      [this.rig.lowerArmR, -1],
    ] as const) {
      const palm = part(parent, side * this.rig.forearmLen, 0, 0);
      oval(palm, this.colors.skin, side * 0.030, 0, 0, 0.044, 0.017, 0.032);
      for (let i = 0; i < 4; i++)
        oval(palm, this.colors.skin, side * (0.072 - 0.004 * Math.abs(i - 1)), 0, (i - 1.5) * 0.0155, 0.036, 0.009, 0.0085);
      oval(palm, this.colors.skin, side * 0.036, -0.009, 0.033, 0.030, 0.010, 0.010).rotation.z = side * -0.42;
      batch(palm);
      palm.visible = false;
      this.openPalms.push(palm);
    }

    this.club = buildProEquipment(this.rigHolder, this.colors, isFemale);
    this.applyClubVisibility();
  }

  public configure(config: AvatarConfig, forceRebuild = false) {
    const isFemale = config.gender === 'female';
    const bottomMode: 'long' | 'short' | 'skirt' = (config.skirt ?? isFemale)
      ? 'skirt'
      : config.shorts
        ? 'short'
        : 'long';
    const needsRebuild =
      forceRebuild ||
      !this.rig ||
      isFemale !== this.isFemale ||
      bottomMode !== this.bottomMode ||
      Math.abs(config.headScale - this.headScale) > 0.001;
    if (needsRebuild) this.buildVariant(config);

    const c = this.colors,
      colors = config.colors;
    const headwear = config.headwear ?? (config.visor ? 'visor' : 'cap');
    this.headDetails.capGroup.visible = headwear === 'cap';
    this.headDetails.visorGroup.visible = headwear === 'visor';
    this.headDetails.hairCrown.visible = headwear !== 'cap';

    c.cap.color.set(colors.cap);
    c.trim.color.copy(c.cap.color).multiplyScalar(0.52);
    c.polo.color.set(colors.shirt);
    c.seam.color.copy(c.polo.color).multiplyScalar(0.46);
    c.body.color.set(colors.panel ?? '#f7fbff');
    c.pants.color.set(colors.pants);
    c.hair.color.set(colors.hair ?? (isFemale ? '#a6824e' : '#412622'));
    c.brow.color.copy(c.hair.color).multiplyScalar(0.68);
    c.skin.color.set(colors.skin);
    c.rose.color.copy(c.skin.color).multiply(new THREE.Color('#dfaa96'));
    c.glove.color.set(colors.glove);
    c.shoes.color.set(colors.shoes);

    this.lean = THREE.MathUtils.degToRad(config.stanceLeanDeg);
    this.setStyle(config.style);
  }

  public grip(target: THREE.Vector3) {
    return this.club.pivot.getWorldPosition(target);
  }

  public setStyle(style: AvatarStyle) {
    for (const m of Object.values(this.colors)) {
      m.transparent = style === 'translucent';
      m.opacity = m.transparent ? 0.72 : 1;
      m.needsUpdate = true;
    }
  }

  private applyClubVisibility() {
    if (!this.club) return;
    this.club.wood.visible = this.activeClubKind === 'wood';
    this.club.putter.visible = this.activeClubKind === 'putter';
    this.club.iron.visible = this.activeClubKind === 'iron';
    this.club.wood.scale.copy(this.woodScale);
  }

  public setClubVisual(club: ClubSpec) {
    this.activeClubKind =
      club.id === 'driver' || club.id === '3w' ? 'wood' : club.isPutter ? 'putter' : 'iron';
    this.woodScale.set(1, club.id === '3w' ? 0.86 : 1, club.id === '3w' ? 0.91 : 1);
    this.applyClubVisibility();
  }

  private solveTwoBoneIK(
    upperBone: THREE.Bone,
    lowerBone: THREE.Bone,
    bindAxisX: number,
    l1: number,
    l2: number,
    targetLocal: THREE.Vector3,
    poleLocal: THREE.Vector3,
    holderWorldQ: THREE.Quaternion,
  ) {
    const parent = upperBone.parent!;
    parent.updateWorldMatrix(true, false);
    const shLocal = this.rigHolder.worldToLocal(upperBone.getWorldPosition(this.tmpA));
    const diff = this.tmpB.subVectors(targetLocal, shLocal);
    const rawD = diff.length();
    const d = Math.max(Math.abs(l1 - l2) + 0.018, Math.min(l1 + l2 - 0.008, rawD));
    const dir = rawD > 1e-5 ? diff.divideScalar(rawD) : this.tmpB.set(0, -1, 0);
    const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const h = l1 * Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const ortho = this.tmpC.copy(poleLocal).addScaledVector(dir, -poleLocal.dot(dir));
    if (ortho.lengthSq() < 1e-6) ortho.set(0, 0, -1);
    ortho.normalize();
    const elbowLocal = this.tmpD.copy(shLocal).addScaledVector(dir, l1 * cosA).addScaledVector(ortho, h);
    const wristLocal = this.tmpE.copy(shLocal).addScaledVector(dir, d);

    // Transform local direction vectors into parent-bone local space via holderWorldQ.
    const parentInv = parent.getWorldQuaternion(this.tmpInv).invert().multiply(holderWorldQ);
    const bindDir = new THREE.Vector3(bindAxisX, 0, 0);
    const upperDir = elbowLocal.clone().sub(shLocal).normalize().applyQuaternion(parentInv);
    upperBone.quaternion.setFromUnitVectors(bindDir, upperDir);
    upperBone.updateWorldMatrix(true, false);

    const upperInv = upperBone.getWorldQuaternion(this.tmpInv).invert().multiply(holderWorldQ);
    const lowerDir = wristLocal.clone().sub(elbowLocal).normalize().applyQuaternion(upperInv);
    lowerBone.quaternion.setFromUnitVectors(bindDir, lowerDir);
  }

  private solveLegIK(
    thighBone: THREE.Bone,
    kneeBone: THREE.Bone,
    footBone: THREE.Bone,
    l1: number,
    l2: number,
    ankleLocal: THREE.Vector3,
    kneePoleLocal: THREE.Vector3,
    footPitch: number,
    holderWorldQ: THREE.Quaternion,
  ) {
    const parent = thighBone.parent!;
    parent.updateWorldMatrix(true, false);
    const hipLocal = this.rigHolder.worldToLocal(thighBone.getWorldPosition(this.tmpA));
    const diff = this.tmpB.subVectors(ankleLocal, hipLocal);
    const rawD = diff.length();
    const d = Math.max(Math.abs(l1 - l2) + 0.02, Math.min(l1 + l2 - 0.008, rawD));
    const dir = rawD > 1e-5 ? diff.divideScalar(rawD) : this.tmpB.set(0, -1, 0);
    const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const h = l1 * Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const ortho = this.tmpC.copy(kneePoleLocal).addScaledVector(dir, -kneePoleLocal.dot(dir));
    if (ortho.lengthSq() < 1e-6) ortho.set(0, 0, 1);
    ortho.normalize();
    const kneeLocal = this.tmpD.copy(hipLocal).addScaledVector(dir, l1 * cosA).addScaledVector(ortho, h);
    const anklePos = this.tmpE.copy(hipLocal).addScaledVector(dir, d);

    const parentInv = parent.getWorldQuaternion(this.tmpInv).invert().multiply(holderWorldQ);
    const downDir = new THREE.Vector3(0, -1, 0);
    const thighDir = kneeLocal.clone().sub(hipLocal).normalize().applyQuaternion(parentInv);
    thighBone.quaternion.setFromUnitVectors(downDir, thighDir);
    thighBone.updateWorldMatrix(true, false);

    const thighInv = thighBone.getWorldQuaternion(this.tmpInv).invert().multiply(holderWorldQ);
    const calfDir = anklePos.clone().sub(kneeLocal).normalize().applyQuaternion(thighInv);
    kneeBone.quaternion.setFromUnitVectors(downDir, calfDir);
    kneeBone.updateWorldMatrix(true, false);

    const kneeInv = kneeBone.getWorldQuaternion(this.tmpInv).invert().multiply(holderWorldQ);
    const localFoot = this.tmpQ.setFromEuler(new THREE.Euler(footPitch, 0, 0));
    footBone.quaternion.copy(kneeInv).multiply(localFoot);
  }

  public reference() {
    const r = this.rig;
    r.hips.position.set(0, 0.86, 0);
    r.hips.rotation.set(0, 0, 0);
    r.spine.rotation.set(0, 0, 0);
    r.chest.rotation.set(0, 0, 0);
    r.neck.rotation.set(0, 0, 0);
    r.head.rotation.set(0, 0, 0);
    r.ponytailBase.rotation.set(0, 0, 0);
    r.ponytailTip.rotation.set(0, 0, 0);
    r.upperArmL.quaternion.identity();
    r.lowerArmL.quaternion.identity();
    r.upperArmR.quaternion.identity();
    r.lowerArmR.quaternion.identity();
    r.thighL.quaternion.identity();
    r.kneeL.quaternion.identity();
    r.footL.quaternion.identity();
    r.thighR.quaternion.identity();
    r.kneeR.quaternion.identity();
    r.footR.quaternion.identity();
    this.club.pivot.visible = false;
    this.openPalms.forEach((p) => (p.visible = true));
  }

  public pose(phase: number, faceAngleDeg: number, breathe = 0) {
    const r = this.rig;
    this.club.pivot.visible = true;
    this.openPalms.forEach((p) => (p.visible = false));

    const isPutter = this.activeClubKind === 'putter';
    const rawPose = phase < 0 ? -phase : phase <= 0.14 ? 0 : -(phase - 0.14) / 0.86;
    const p = isPutter ? rawPose * 0.2 : rawPose;
    const backT = phase < 0 ? smooth01(-phase) : 0;
    const fwdT = phase > 0.14 ? smooth01((phase - 0.14) / 0.86) : 0;
    const impactBump = Math.exp(-Math.pow((phase - 0.14) / 0.16, 2));
    const full = isPutter ? 0.12 : 1.0;

    // Live kinetic chain: pelvis turn + weight shift → spine hinge → chest coil → steady head → whip ponytail!
    const hipYaw = (-0.52 * backT + 0.30 * impactBump + 0.96 * fwdT) * full;
    const weightX = (-0.032 * backT + 0.042 * impactBump + 0.062 * fwdT) * full;
    const hipY = 0.842 - 0.014 * backT * full - 0.010 * impactBump * full + 0.022 * fwdT * full;
    r.hips.position.set(weightX, hipY, -0.018 * (1 - fwdT * full));
    r.hips.rotation.set(0.05 * (1 - 0.7 * fwdT * full), hipYaw, 0.03 * (fwdT - backT) * full);

    const hinge = this.lean * (1 - 0.56 * fwdT * full) + breathe * 0.14;
    r.spine.rotation.set(hinge * 0.45, (p * -0.40 - hipYaw * 0.30) * full, -p * 0.06 * full);
    r.chest.rotation.set(hinge * 0.55, (p * -0.78 - hipYaw * 0.35) * full, -p * 0.10 * full);

    const headLook = isPutter ? 0 : fwdT * 0.88;
    r.neck.rotation.set(-hinge * 0.25, -hipYaw * 0.35 + p * 0.48 * full + headLook * 0.24, 0.03 * p * full);
    r.head.rotation.set(0.08 - breathe * 0.14 - headLook * 0.12, p * 0.30 * full + headLook * 0.32, 0.02 * p * full);

    const ponyWhip = (-0.28 * backT + 0.22 * impactBump + 0.34 * fwdT) * full;
    r.ponytailBase.rotation.set(0.08 + 0.18 * (backT + fwdT) * full + breathe * 0.6, ponyWhip, 0.16 * (fwdT - backT) * full);
    r.ponytailTip.rotation.set(0.10 + 0.16 * fwdT * full, ponyWhip * 0.65, 0.12 * (fwdT - backT) * full);

    // Ensure rigHolder world transform is current so all IK runs consistently in rigHolder-local space.
    this.rigHolder.updateMatrixWorld(true);
    const holderWorldQ = this.rigHolder.getWorldQuaternion(new THREE.Quaternion());

    // Foot-pinned 2-bone leg IK: trail heel lifts gracefully onto the toe at finish!
    const stanceHalf = isPutter ? 0.145 : this.isFemale ? 0.155 : 0.165;
    const ankleL = new THREE.Vector3(stanceHalf, 0.04, 0.048);
    const heelLift = isPutter ? 0 : fwdT;
    const ankleR = new THREE.Vector3(-stanceHalf, 0.04 + 0.068 * heelLift, 0.048 + 0.034 * heelLift);
    const kneePoleL = new THREE.Vector3(0.18, 0.05, 1.0);
    const kneePoleR = new THREE.Vector3(-0.18 + 0.38 * heelLift, 0.05, 1.0);

    this.solveLegIK(r.thighL, r.kneeL, r.footL, r.thighLen, r.calfLen, ankleL, kneePoleL, 0, holderWorldQ);
    this.solveLegIK(r.thighR, r.kneeR, r.footR, r.thighLen, r.calfLen, ankleR, kneePoleR, 0.62 * heelLift, holderWorldQ);

    // Place club along inclined swing plane, wrapping high behind the lead shoulder at Finish.
    const { pivot, wrists, heads } = this.club;
    pivot.position
      .copy(address)
      .sub(shoulderCenter)
      .applyAxisAngle(swingAxis, p * 1.72)
      .add(shoulderCenter);
    pivot.position.y += this.groundDelta + 0.013 + 0.092 * p * p + (isPutter ? 0 : 0.16 * fwdT);
    pivot.position.z += 0.20 * p * p - (isPutter ? 0 : 0.14 * fwdT);
    const contact = THREE.MathUtils.clamp(phase / 0.14, 0, 1);
    pivot.position.x += contact * (this.club.iron.visible ? 0.021 : 0.013) + (isPutter ? 0 : 0.08 * fwdT);
    if (isPutter) pivot.position.y += 0.01;
    pivot.quaternion.setFromAxisAngle(swingAxis, p * (isPutter ? 1.72 : 2.74 + 0.34 * fwdT));
    heads.rotation.y = THREE.MathUtils.degToRad(faceAngleDeg);

    r.chest.updateWorldMatrix(true, false);
    const maxReach = r.upperArmLen + r.forearmLen - 0.008;
    const shL = this.rigHolder.worldToLocal(r.upperArmL.getWorldPosition(new THREE.Vector3()));
    const shR = this.rigHolder.worldToLocal(r.upperArmR.getWorldPosition(new THREE.Vector3()));
    const wTargets = wrists.map((w) => w.clone().applyQuaternion(pivot.quaternion).add(pivot.position));
    for (const [sh, wt] of [
      [shL, wTargets[0]],
      [shR, wTargets[1]],
    ] as const) {
      const reach = new THREE.Vector3().subVectors(wt, sh);
      const extra = Math.max(0, reach.length() - maxReach) * THREE.MathUtils.smoothstep(Math.abs(p), 0, 0.36);
      if (extra > 0) {
        reach.normalize().multiplyScalar(-extra);
        pivot.position.add(reach);
        wTargets[0].add(reach);
        wTargets[1].add(reach);
      }
    }

    this.solveTwoBoneIK(r.upperArmL, r.lowerArmL, 1, r.upperArmLen, r.forearmLen, wTargets[0], new THREE.Vector3(0.75, -0.52, -0.70), holderWorldQ);
    this.solveTwoBoneIK(r.upperArmR, r.lowerArmR, -1, r.upperArmLen, r.forearmLen, wTargets[1], new THREE.Vector3(-0.75, -0.52, -0.70), holderWorldQ);
  }
}
