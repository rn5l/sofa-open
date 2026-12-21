import { gripHands } from './tour/equipment';
import { batch } from './tour/model';
import { TourGolfer, ballDistance } from './tour/TourGolfer';
import { TourProGolfer, tourProBallDistance } from './tour/TourProGolfer';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CLUB_BAG, type AvatarStyle, type ClubSpec, type GameQuality } from '@golf2/golf-core';
import { getClothNormalMap } from '../scene/ProceduralPBRTextures';
import savedAvatarConfig from './avatarConfig.json';

export type AvatarPresetId = 'tour' | 'tour-pro' | 'switch-clean' | 'clubhouse' | 'universal-base' | 'blender-stylized' | 'wii-classic' | 'sunlit-sporty' | 'minimal-silhouette';
export type AvatarGender = 'male' | 'female';
export type AvatarHeadwear = 'cap' | 'visor' | 'none';

export const DEFAULT_MALE_HAIR = '#3e2720';
export const DEFAULT_FEMALE_HAIR = '#a6824e';

export const DEFAULT_MALE_OUTFIT = {
  shirt: '#1f4d45',
  panel: '#f8fafc',
  pants: '#c9beaa',
  cap: '#e86f3a',
  skin: '#ffc394',
  hair: DEFAULT_MALE_HAIR,
  glove: '#fafaf8',
  shoes: '#fafaf8'
};

export const DEFAULT_FEMALE_OUTFIT = {
  shirt: '#e05a6d',
  panel: '#f9fbfd',
  pants: '#21324d',
  cap: '#f8fafc',
  skin: '#ffc394',
  hair: DEFAULT_FEMALE_HAIR,
  glove: '#fbfbfa',
  shoes: '#fbfbfa'
};

export interface AvatarConfig {
  preset: AvatarPresetId;
  gender?: AvatarGender;
  heightScale: number;
  headScale: number;
  torsoWidth: number;
  shoulderWidth: number;
  armThickness: number;
  stanceLeanDeg: number;
  style: AvatarStyle;
  shorts?: boolean;
  skirt?: boolean;
  visor?: boolean;
  headwear?: AvatarHeadwear;
  colors: {
    shirt: string;
    panel?: string;
    pants: string;
    cap: string;
    skin: string;
    shoes: string;
    glove: string;
    hair?: string;
  };
}

const BASE_MESH_PRESET: Omit<AvatarConfig, 'preset'> = {
  heightScale: 1, headScale: 1, torsoWidth: 1, shoulderWidth: 1, armThickness: 1,
  stanceLeanDeg: 20,
  style: 'solid',
  colors: { shirt: '#457585', pants: '#536459', cap: '#e9e9d8', skin: '#bd8161',
    shoes: '#ede8dc', glove: '#fff2d6' }
};

export const AVATAR_PRESETS: Record<AvatarPresetId, AvatarConfig> = {
  'tour-pro': {
    preset: 'tour-pro',
    heightScale: 1,
    headScale: 1,
    torsoWidth: 1,
    shoulderWidth: 1,
    armThickness: 1,
    stanceLeanDeg: 22,
    style: 'solid',
    shorts: false,
    headwear: 'cap',
    colors: { ...DEFAULT_MALE_OUTFIT }
  },
  tour: {
    "preset": "tour",
    "heightScale": 1,
    "headScale": 1,
    "torsoWidth": 1,
    "shoulderWidth": 1,
    "armThickness": 1,
    "stanceLeanDeg": 22,
    "style": "solid",
    "shorts": false,
    "colors": {
      "shirt": "#30c4c4",
      "panel": "#f7fbff",
      "pants": "#334869",
      "cap": "#ff7022",
      "skin": "#ffc394",
      "hair": "#412622",
      "glove": "#fffaf4",
      "shoes": "#fffaf4"
    }
  },
  'switch-clean': {
    preset: 'switch-clean',
    heightScale: 1.0,
    headScale: 1.0,
    torsoWidth: 1.0,
    shoulderWidth: 1.04,
    armThickness: 1.0,
    stanceLeanDeg: 22,
    style: 'solid',
    shorts: false,
    visor: false,
    colors: {
      shirt: '#225634',
      pants: '#dfd5ba',
      cap: '#f5f4ee',
      skin: '#efc29c',
      shoes: '#f8fafc',
      glove: '#f8fafc',
      hair: '#3d2c1e'
    }
  },
  'universal-base': {
    preset: 'universal-base',
    ...BASE_MESH_PRESET,
  },
  'blender-stylized': {
    ...BASE_MESH_PRESET,
    preset: 'blender-stylized',
  },
  clubhouse: {
    preset: 'clubhouse',
    heightScale: 1.0,
    headScale: 1.07,
    torsoWidth: 0.94,
    shoulderWidth: 1.08,
    armThickness: 0.93,
    stanceLeanDeg: 20,
    style: 'solid',
    shorts: false,
    visor: false,
    colors: {
      shirt: '#4281c4',
      pants: '#cbb18a',
      cap: '#f4e8d0',
      skin: '#bd8161',
      shoes: '#ede8dc',
      glove: '#fff2d6',
      hair: '#382b29'
    }
  },
  'sunlit-sporty': {
    preset: 'sunlit-sporty',
    heightScale: 1.0,
    headScale: 1.02,
    torsoWidth: 1.02,
    shoulderWidth: 1.06,
    armThickness: 1.02,
    stanceLeanDeg: 22,
    style: 'solid',
    shorts: false,
    visor: true,
    colors: {
      shirt: '#f7f9fc',
      pants: '#1e2d48',
      cap: '#ffffff',
      skin: '#ebb288',
      shoes: '#ffffff',
      glove: '#ffffff',
      hair: '#4a3525'
    }
  },
  'wii-classic': {
    preset: 'wii-classic',
    heightScale: 0.96,
    headScale: 1.22,
    torsoWidth: 0.94,
    shoulderWidth: 0.94,
    armThickness: 0.94,
    stanceLeanDeg: 20,
    style: 'solid',
    shorts: false,
    visor: false,
    colors: {
      shirt: '#2271b3',
      pants: '#d8d5cc',
      cap: '#e5484d',
      skin: '#f4c7a3',
      shoes: '#2b323b',
      glove: '#ffffff',
      hair: '#36271d'
    }
  },
  'minimal-silhouette': {
    preset: 'minimal-silhouette',
    heightScale: 1.04,
    headScale: 0.95,
    torsoWidth: 0.98,
    shoulderWidth: 1.04,
    armThickness: 0.98,
    stanceLeanDeg: 21,
    style: 'translucent',
    shorts: false,
    visor: false,
    colors: {
      shirt: '#eef3f6',
      pants: '#eef3f6',
      cap: '#eef3f6',
      skin: '#eef3f6',
      shoes: '#dfe7ec',
      glove: '#eef3f6',
      hair: '#eef3f6'
    }
  }
};

function cloneAvatarConfig(config: AvatarConfig): AvatarConfig {
  return {
    ...config,
    colors: { ...config.colors }
  };
}

function normalizeConfig(raw: Partial<AvatarConfig> | undefined): AvatarConfig {
  const base = AVATAR_PRESETS['switch-clean'];
  if (!raw) return cloneAvatarConfig(base);
  const preset = raw.preset && raw.preset in AVATAR_PRESETS ? raw.preset : base.preset;
  const presetCfg = AVATAR_PRESETS[preset];
  const visor = raw.visor ?? presetCfg.visor ?? false;
  const headwear: AvatarHeadwear = raw.headwear ?? presetCfg.headwear ?? (visor ? 'visor' : 'cap');
  return {
    preset,
    heightScale: raw.heightScale ?? presetCfg.heightScale,
    headScale: raw.headScale ?? presetCfg.headScale,
    torsoWidth: raw.torsoWidth ?? presetCfg.torsoWidth,
    shoulderWidth: raw.shoulderWidth ?? presetCfg.shoulderWidth,
    armThickness: raw.armThickness ?? presetCfg.armThickness,
    stanceLeanDeg: raw.stanceLeanDeg ?? presetCfg.stanceLeanDeg,
    gender: raw.gender ?? presetCfg.gender ?? 'male',
    style: raw.style ?? presetCfg.style,
    shorts: raw.shorts ?? presetCfg.shorts ?? false,
    skirt: raw.skirt ?? presetCfg.skirt,
    visor: headwear === 'visor',
    headwear,
    colors: {
      ...presetCfg.colors,
      ...(raw.colors ?? {})
    }
  };
}

// ---------- Cached CC0 Rigged Humanoid GLB Loader ----------

const charLoader = new GLTFLoader();
const charGlbPromises = new Map<string, Promise<THREE.Group | null>>();

function preloadCharacterGlb(url: string): Promise<THREE.Group | null> {
  let pending = charGlbPromises.get(url);
  if (!pending) {
    pending = new Promise<THREE.Group | null>((resolve) => {
      charLoader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        () => resolve(null)
      );
    });
    charGlbPromises.set(url, pending);
  }
  return pending;
}

function cloneSkinnedScene(src: THREE.Object3D): THREE.Group {
  const cloned = SkeletonUtils.clone(src) as THREE.Group;
  cloned.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.userData.sharedGeometry = true;
    }
    const sk = obj as THREE.SkinnedMesh;
    if (sk.isSkinnedMesh) {
      sk.frustumCulled = false;
    }
  });
  return cloned;
}

// ---------- Inclined Circular-Plane 5-Phase Golf Swing Biomechanics ----------

interface CircularSwingSample {
  hipYawDeg: number;      // + turns toward target (+X / lead side)
  chestYawDeg: number;    // total shoulder coil (+ toward target)
  spineLeanDeg: number;   // forward athletic hinge
  spineTiltDeg: number;   // side bend (+ toward trail shoulder)
  kneeFlexDeg: number;
  headCounterYawDeg: number;
  gripPos: THREE.Vector3; // Body-space grip center (+X target, +Y up, +Z toward ball)
  clubDir: THREE.Vector3; // Unit vector from grip down shaft toward clubhead
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function sampleSwingPose(phase: number, isPutter = false, stanceLeanDeg = 22): CircularSwingSample {
  const p = Math.max(-1, Math.min(1, phase));
  const absP = Math.abs(p);
  const leanOffset = stanceLeanDeg - 22;

  if (isPutter) {
    // Compact pendulum putting stroke: quiet hips & head, gentle shoulder rock, firm wrists
    const theta = p * THREE.MathUtils.degToRad(34);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const tiltRad = THREE.MathUtils.degToRad(26);
    const cosTilt = Math.cos(tiltRad);
    const sinTilt = Math.sin(tiltRad);
    const radX = 0.28;
    const radVert = 0.28;
    const gripPos = new THREE.Vector3(
      radX * sinT,
      1.18 - radVert * cosT * cosTilt,
      0.16 + radVert * cosT * sinTilt
    );
    const clubDir = new THREE.Vector3(sinT, -cosT * cosTilt - 0.12, cosT * sinTilt).normalize();
    return {
      hipYawDeg: 0,
      chestYawDeg: p * 12,
      spineLeanDeg: 33 + leanOffset,
      spineTiltDeg: 3,
      kneeFlexDeg: 20,
      headCounterYawDeg: 0,
      gripPos,
      clubDir
    };
  }

  // Spine & lower-body athletic coil along continuous curve
  const backT = p < 0 ? smoothstep01(-p) : 0;
  const fwdT = p > 0 ? smoothstep01(p) : 0;
  const impactBump = Math.exp(-Math.pow((p - 0.14) / 0.16, 2));

  const hipYawDeg =
    p < 0
      ? -40 * backT
      : p < 0.16
        ? 28 * smoothstep01(p / 0.16)
        : 28 + 48 * smoothstep01((p - 0.16) / 0.84);
  const chestYawDeg =
    p < 0
      ? -88 * backT
      : p < 0.16
        ? 14 * smoothstep01(p / 0.16)
        : 14 + 82 * smoothstep01((p - 0.16) / 0.84);

  const spineLeanDeg = (30 + leanOffset) * (1 - 0.62 * Math.pow(fwdT, 1.35)) - 2 * backT;
  const spineTiltDeg = 6 - 14 * backT + 8 * impactBump + 2 * fwdT;
  const kneeFlexDeg = 22 - 10 * Math.pow(fwdT, 1.2) + 2 * backT;
  const headCounterYawDeg = 72 * backT - 18 * Math.pow(fwdT, 1.15);

  // Continuous elliptical arc on inclined 34-deg swing plane centered near sternum
  const tiltRad = THREE.MathUtils.degToRad(34);
  const cosTilt = Math.cos(tiltRad);
  const sinTilt = Math.sin(tiltRad);
  const theta = p < 0 ? p * THREE.MathUtils.degToRad(132) : p * THREE.MathUtils.degToRad(142);

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const centerX = 0.0;
  const centerY = 1.24 + 0.05 * absP;
  const centerZ = 0.13;
  const radX = 0.305;
  const radVert = 0.29 + 0.05 * smoothstep01((absP - 0.35) / 0.65);

  const gripPos = new THREE.Vector3(
    centerX + radX * sinT,
    centerY - radVert * cosT * cosTilt,
    centerZ + radVert * cosT * sinTilt
  );

  // Unit radial & forward-tangent vectors inside inclined swing plane
  const uRad = new THREE.Vector3(sinT, -cosT * cosTilt, cosT * sinTilt).normalize();
  const uTan = new THREE.Vector3(cosT, sinT * cosTilt, -sinT * sinTilt).normalize();

  // Continuous wrist cock & release angle inside the swing plane:
  // +lag rotates trailward/up in backswing; -lag releases past vertical & wraps behind lead shoulder at finish
  let lagRad = 0.04;
  if (p < 0) {
    lagRad = 0.04 + 1.56 * Math.pow(-p, 1.15);
  } else if (p < 0.18) {
    lagRad = 0.04 + 0.14 * smoothstep01(p / 0.18); // Forward shaft lean lag into impact!
  } else {
    lagRad = 0.18 - 1.72 * smoothstep01((p - 0.18) / 0.82); // Smooth release wrapping over lead shoulder
  }

  const clubDir = uRad
    .clone()
    .multiplyScalar(Math.cos(lagRad))
    .addScaledVector(uTan, -Math.sin(lagRad));
  // Gentle downward lie settle at address/impact so driver sole meets tee height cleanly
  clubDir.y -= 0.14 * (1 - Math.min(1, absP * 1.5));
  clubDir.normalize();

  return {
    hipYawDeg,
    chestYawDeg,
    spineLeanDeg,
    spineTiltDeg,
    kneeFlexDeg,
    headCounterYawDeg,
    gripPos,
    clubDir
  };
}

// ---------- Fallback Welded Procedural Skeleton ----------

interface TubeRingSpec {
  center: THREE.Vector3;
  axisU: THREE.Vector3;
  axisV: THREE.Vector3;
  radiusU: number;
  radiusV: number;
  boneA: number;
  weightA: number;
  boneB: number;
  weightB: number;
}

function buildFallbackWeldedBody(cfg: AvatarConfig, isMinimal: boolean): {
  geometry: THREE.BufferGeometry;
  bones: {
    pelvis: THREE.Bone;
    spine: THREE.Bone;
    neck: THREE.Bone;
    shoulderL: THREE.Bone;
    elbowL: THREE.Bone;
    shoulderR: THREE.Bone;
    elbowR: THREE.Bone;
    hipL: THREE.Bone;
    kneeL: THREE.Bone;
    hipR: THREE.Bone;
    kneeR: THREE.Bone;
  };
  allBones: THREE.Bone[];
  anchors: {
    shoulderL: THREE.Vector3;
    shoulderR: THREE.Vector3;
    upperArmLen: number;
    forearmLen: number;
  };
} {
  const B_PELVIS = 0;
  const B_SPINE = 1;
  const B_NECK = 2;
  const B_SH_L = 3;
  const B_ELB_L = 4;
  const B_SH_R = 5;
  const B_ELB_R = 6;
  const B_HIP_L = 7;
  const B_KNEE_L = 8;
  const B_HIP_R = 9;
  const B_KNEE_R = 10;

  const pelvis = new THREE.Bone();
  pelvis.position.set(0, 0.87, 0);
  const spine = new THREE.Bone();
  spine.position.set(0, 0.06, 0);
  pelvis.add(spine);
  const neck = new THREE.Bone();
  neck.position.set(0, 0.49, 0.01);
  spine.add(neck);

  const shHalf = 0.184 * cfg.shoulderWidth;
  const upperArmLen = 0.275;
  const forearmLen = 0.255;

  const shoulderL = new THREE.Bone();
  shoulderL.position.set(shHalf, 0.42, 0.015);
  spine.add(shoulderL);
  const elbowL = new THREE.Bone();
  elbowL.position.set(upperArmLen, 0, 0);
  shoulderL.add(elbowL);

  const shoulderR = new THREE.Bone();
  shoulderR.position.set(-shHalf, 0.42, 0.015);
  spine.add(shoulderR);
  const elbowR = new THREE.Bone();
  elbowR.position.set(-upperArmLen, 0, 0);
  shoulderR.add(elbowR);

  const hipX = 0.095 * cfg.torsoWidth;
  const thighLen = 0.41;
  const calfLen = 0.41;

  const hipL = new THREE.Bone();
  hipL.position.set(hipX, -0.02, 0);
  pelvis.add(hipL);
  const kneeL = new THREE.Bone();
  kneeL.position.set(0, -thighLen, 0);
  hipL.add(kneeL);

  const hipR = new THREE.Bone();
  hipR.position.set(-hipX, -0.02, 0);
  pelvis.add(hipR);
  const kneeR = new THREE.Bone();
  kneeR.position.set(0, -thighLen, 0);
  hipR.add(kneeR);

  const allBones = [pelvis, spine, neck, shoulderL, elbowL, shoulderR, elbowR, hipL, kneeL, hipR, kneeR];
  const buckets: Array<{ pos: number[]; norm: number[]; skinIdx: number[]; skinW: number[] }> = [
    { pos: [], norm: [], skinIdx: [], skinW: [] },
    { pos: [], norm: [], skinIdx: [], skinW: [] },
    { pos: [], norm: [], skinIdx: [], skinW: [] },
    { pos: [], norm: [], skinIdx: [], skinW: [] }
  ];
  const radialSegs = 14;

  const appendLoftedTube = (rings: TubeRingSpec[], ringMatIndices: number[], capStart: boolean, capEnd: boolean) => {
    const ringVerts: THREE.Vector3[][] = [];
    const ringNorms: THREE.Vector3[][] = [];
    for (let r = 0; r < rings.length; r++) {
      const sp = rings[r];
      const vRow: THREE.Vector3[] = [];
      const nRow: THREE.Vector3[] = [];
      for (let s = 0; s < radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        nRow.push(new THREE.Vector3().addScaledVector(sp.axisU, ca / Math.max(0.01, sp.radiusU)).addScaledVector(sp.axisV, sa / Math.max(0.01, sp.radiusV)).normalize());
        vRow.push(sp.center.clone().addScaledVector(sp.axisU, ca * sp.radiusU).addScaledVector(sp.axisV, sa * sp.radiusV));
      }
      ringVerts.push(vRow);
      ringNorms.push(nRow);
    }

    const pushVert = (bIdx: number, p: THREE.Vector3, n: THREE.Vector3, sp: TubeRingSpec) => {
      const tb = isMinimal ? buckets[0] : buckets[bIdx];
      tb.pos.push(p.x, p.y, p.z);
      tb.norm.push(n.x, n.y, n.z);
      tb.skinIdx.push(sp.boneA, sp.boneB, 0, 0);
      tb.skinW.push(sp.weightA, sp.weightB, 0, 0);
    };

    for (let r = 0; r < rings.length - 1; r++) {
      const bIdx = ringMatIndices[r];
      const spA = rings[r];
      const spB = rings[r + 1];
      for (let s = 0; s < radialSegs; s++) {
        const sn = (s + 1) % radialSegs;
        pushVert(bIdx, ringVerts[r][s], ringNorms[r][s], spA);
        pushVert(bIdx, ringVerts[r + 1][s], ringNorms[r + 1][s], spB);
        pushVert(bIdx, ringVerts[r][sn], ringNorms[r][sn], spA);
        pushVert(bIdx, ringVerts[r][sn], ringNorms[r][sn], spA);
        pushVert(bIdx, ringVerts[r + 1][s], ringNorms[r + 1][s], spB);
        pushVert(bIdx, ringVerts[r + 1][sn], ringNorms[r + 1][sn], spB);
      }
    }
    if (capStart) {
      const sp = rings[0];
      const n = new THREE.Vector3().crossVectors(sp.axisV, sp.axisU).normalize();
      for (let s = 0; s < radialSegs; s++) {
        const sn = (s + 1) % radialSegs;
        pushVert(ringMatIndices[0], sp.center, n, sp);
        pushVert(ringMatIndices[0], ringVerts[0][s], n, sp);
        pushVert(ringMatIndices[0], ringVerts[0][sn], n, sp);
      }
    }
    if (capEnd) {
      const last = rings.length - 1;
      const sp = rings[last];
      const matI = ringMatIndices[Math.max(0, ringMatIndices.length - 1)];
      const n = new THREE.Vector3().crossVectors(sp.axisU, sp.axisV).normalize();
      for (let s = 0; s < radialSegs; s++) {
        const sn = (s + 1) % radialSegs;
        pushVert(matI, sp.center, n, sp);
        pushVert(matI, ringVerts[last][sn], n, sp);
        pushVert(matI, ringVerts[last][s], n, sp);
      }
    }
  };

  const ux = new THREE.Vector3(1, 0, 0);
  const uy = new THREE.Vector3(0, 1, 0);
  const uz = new THREE.Vector3(0, 0, 1);
  const tw = cfg.torsoWidth;
  const sw = cfg.shoulderWidth;
  appendLoftedTube([
    { center: new THREE.Vector3(0, 0.78, 0), axisU: ux, axisV: uz, radiusU: 0.145 * tw, radiusV: 0.108 * tw, boneA: B_PELVIS, weightA: 1, boneB: B_SPINE, weightB: 0 },
    { center: new THREE.Vector3(0, 0.94, 0), axisU: ux, axisV: uz, radiusU: 0.138 * tw, radiusV: 0.098 * tw, boneA: B_PELVIS, weightA: 0.3, boneB: B_SPINE, weightB: 0.7 },
    { center: new THREE.Vector3(0, 1.36, 0.012), axisU: ux, axisV: uz, radiusU: 0.186 * sw, radiusV: 0.115 * tw, boneA: B_SPINE, weightA: 0.95, boneB: B_NECK, weightB: 0.05 },
    { center: new THREE.Vector3(0, 1.445, 0.01), axisU: ux, axisV: uz, radiusU: 0.052, radiusV: 0.052, boneA: B_NECK, weightA: 0.8, boneB: B_SPINE, weightB: 0.2 }
  ], [1, 0, 0], true, true);

  const legSpec = (hx: number, bh: number, bk: number) => {
    const isShorts = Boolean(cfg.shorts);
    const kneeY = 0.85 - thighLen;
    const ankleY = kneeY - calfLen;
    appendLoftedTube([
      { center: new THREE.Vector3(hx, 0.85, 0), axisU: ux, axisV: uz, radiusU: 0.08 * tw, radiusV: 0.08 * tw, boneA: bh, weightA: 0.8, boneB: B_PELVIS, weightB: 0.2 },
      { center: new THREE.Vector3(hx, kneeY + 0.07, 0), axisU: ux, axisV: uz, radiusU: 0.068, radiusV: 0.068, boneA: bh, weightA: 0.9, boneB: bk, weightB: 0.1 },
      { center: new THREE.Vector3(hx, kneeY, 0.005), axisU: ux, axisV: uz, radiusU: isShorts ? 0.058 : 0.064, radiusV: isShorts ? 0.058 : 0.064, boneA: bh, weightA: 0.5, boneB: bk, weightB: 0.5 },
      { center: new THREE.Vector3(hx, ankleY, 0), axisU: ux, axisV: uz, radiusU: isShorts ? 0.042 : 0.054, radiusV: isShorts ? 0.042 : 0.054, boneA: bk, weightA: 1, boneB: bh, weightB: 0 }
    ], isShorts ? [1, 2, 2] : [1, 1, 1], true, true);
  };
  legSpec(hipX, B_HIP_L, B_KNEE_L);
  legSpec(-hipX, B_HIP_R, B_KNEE_R);

  const armSpec = (sign: number, bs: number, be: number) => {
    const axX = sign * shHalf;
    const elbX = axX + sign * upperArmLen;
    const wriX = elbX + sign * forearmLen;
    const uA = sign > 0 ? uy : uz;
    const vA = sign > 0 ? uz : uy;
    const ar = 0.044 * cfg.armThickness;
    appendLoftedTube([
      { center: new THREE.Vector3(axX, 1.35, 0.015), axisU: uA, axisV: vA, radiusU: ar * 1.32, radiusV: ar * 1.2, boneA: bs, weightA: 0.85, boneB: B_SPINE, weightB: 0.15 },
      { center: new THREE.Vector3(axX + sign * 0.15, 1.35, 0.015), axisU: uA, axisV: vA, radiusU: ar * 0.94, radiusV: ar * 0.92, boneA: bs, weightA: 1, boneB: be, weightB: 0 },
      { center: new THREE.Vector3(elbX, 1.35, 0.015), axisU: uA, axisV: vA, radiusU: ar * 0.84, radiusV: ar * 0.84, boneA: bs, weightA: 0.5, boneB: be, weightB: 0.5 },
      { center: new THREE.Vector3(wriX, 1.35, 0.015), axisU: uA, axisV: vA, radiusU: ar * 0.8, radiusV: ar * 0.72, boneA: be, weightA: 1, boneB: bs, weightB: 0 }
    ], [0, 2, 2], true, true);
  };
  armSpec(1, B_SH_L, B_ELB_L);
  armSpec(-1, B_SH_R, B_ELB_R);

  const posAll: number[] = [];
  const normAll: number[] = [];
  const idxAll: number[] = [];
  const wAll: number[] = [];
  const outGeo = new THREE.BufferGeometry();
  let vertStart = 0;
  for (let m = 0; m < buckets.length; m++) {
    const b = buckets[m];
    const count = b.pos.length / 3;
    if (count === 0) continue;
    posAll.push(...b.pos);
    normAll.push(...b.norm);
    idxAll.push(...b.skinIdx);
    wAll.push(...b.skinW);
    outGeo.addGroup(vertStart, count, isMinimal ? 0 : m);
    vertStart += count;
  }
  outGeo.setAttribute('position', new THREE.Float32BufferAttribute(posAll, 3));
  outGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normAll, 3));
  outGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idxAll, 4));
  outGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wAll, 4));

  return {
    geometry: outGeo,
    bones: { pelvis, spine, neck, shoulderL, elbowL, shoulderR, elbowR, hipL, kneeL, hipR, kneeR },
    allBones,
    anchors: { shoulderL: new THREE.Vector3(shHalf, 0.42, 0.015), shoulderR: new THREE.Vector3(-shHalf, 0.42, 0.015), upperArmLen, forearmLen }
  };
}

// ---------- Main GolferAvatar Controller (Rigged GLB Primary + Welded Fallback) ----------

interface LoadedGlbRig {
  root: THREE.Group;
  bones: Map<string, THREE.Bone>;
  restQuats: Map<string, THREE.Quaternion>;
  bodyRootQuat: THREE.Quaternion;
  baseRootY: number;
  restMinFootY: number;
  restPositions: Map<THREE.Bone, THREE.Vector3>;
  clubMount: THREE.Group;
  headAttach: THREE.Group;
  materials: {
    shirt: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
    pants: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
    skin: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
    shoe: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
    cap: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
    glove: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  };
}

export class GolferAvatar {
  public readonly root = new THREE.Group();
  private tour: TourGolfer | TourProGolfer | null = null;
  private tourBallDistance = ballDistance;
  public showReference(): void {
    if (!this.tour) return;
    this.setScrubPose(0);
    this.tour.reference();
  }
  private readonly body = new THREE.Group();
  private readonly fallbackGroup = new THREE.Group();
  private readonly glbHolder = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly clubGroup = new THREE.Group();

  // Fallback welded rig
  private fallbackClubAxis = new THREE.Group();
  private fallbackSkeleton: THREE.Skeleton | null = null;
  private fallbackBones!: ReturnType<typeof buildFallbackWeldedBody>['bones'];
  private fallbackAnchors = {
    shoulderL: new THREE.Vector3(0.19, 0.42, 0.015),
    shoulderR: new THREE.Vector3(-0.19, 0.42, 0.015),
    upperArmLen: 0.275,
    forearmLen: 0.255
  };

  // Active GLB rig
  private glbRig: LoadedGlbRig | null = null;
  private glbLoadToken = 0;
  private shaftVisual?: { shaft: THREE.Mesh; head: THREE.Group; length: number };
  private fallbackWrists: THREE.Vector3[] = [];
  private handFrames = new Map<string, { rotation: THREE.Quaternion; grip: THREE.Vector3 }>();

  private config: AvatarConfig;
  private quality: GameQuality;
  private isSwinging = false;
  private swingProgress = 0;
  private swingSpeed = 1;
  private swingPower = 0.85;
  private impactFired = false;
  private scrubPose: number | null = null;
  private liveBackswing = 0;
  private lastIdlePoseSec = -Infinity;
  private liveFaceDeg = 0;
  private lastPhase = 0;
  private lastFace = 0;
  private onImpactCb: (() => void) | null = null;
  private onFinishCb: (() => void) | null = null;
  private activeClub: ClubSpec | null = null;

  constructor(style: AvatarStyle = 'solid', quality: GameQuality = 'high', initial?: AvatarConfig) {
    this.quality = quality;
    this.config = normalizeConfig(initial ?? savedAvatarConfig as Partial<AvatarConfig>);
    this.config.style = style;
    this.root.add(this.body);
    this.body.add(this.fallbackGroup);
    this.body.add(this.glbHolder);
    this.rebuildAvatar();
  }

  public getIsSwinging(): boolean {
    return this.isSwinging;
  }

  private wrapGripFingers(rig: LoadedGlbRig): void {
    const shaftOrigin = rig.clubMount.getWorldPosition(new THREE.Vector3());
    const shaft = new THREE.Vector3(0, -1, 0)
      .applyQuaternion(rig.clubMount.getWorldQuaternion(new THREE.Quaternion()));
    const scale = rig.clubMount.getWorldScale(new THREE.Vector3()).y;
    // Use the narrow end of each grip as the contact radius, with room for finger pads.
    const padRadius = (this.activeClub?.isPutter ? 0.022 : 0.020) * scale;

    for (const side of ['L', 'R']) {
      for (const digit of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) {
        const thumb = digit === 'Thumb';
        const overlap = side === 'R' && digit === 'Pinky' && !this.activeClub?.isPutter;
        const radius = padRadius + (overlap ? 0.014 : thumb ? 0.004 : 0) * scale;
        const chain: THREE.Bone[] = [];
        for (const joint of [2, 3, 4]) {
          const key = digit + joint + side;
          const bone = rig.bones.get(key);
          if (!bone) break;
          bone.quaternion.copy(rig.restQuats.get(key)!);
          chain.push(bone);
        }
        // Some rigs begin at the thumb knuckle and omit the moving metacarpal.
        // Tuck its base towards the handle before curling the remaining joints.
        const base = chain[0];
        if (thumb && base?.parent) {
          const point = base.getWorldPosition(new THREE.Vector3());
          const radial = point.clone().sub(shaftOrigin);
          radial.addScaledVector(shaft, -radial.dot(shaft));
          const tuck = THREE.MathUtils.clamp(radial.length() - 0.057 * scale, 0, 0.026 * scale);
          point.sub(radial.setLength(tuck));
          base.position.copy(base.parent.worldToLocal(point));
        }
        let winding = 1;
        for (const [index, bone] of chain.entries()) {
          // The last child is a tip marker on both rigs.
          const child = chain[index + 1] ?? bone.children.find(node => node.name.endsWith('_end'));
          if (!child || !bone.parent) continue;
          const joint = bone.getWorldPosition(new THREE.Vector3());
          const segment = child.getWorldPosition(new THREE.Vector3()).sub(joint);
          const length = segment.length();
          if (length < 0.0001) continue;

          const radial = joint.sub(shaftOrigin);
          radial.addScaledVector(shaft, -radial.dot(shaft));
          const distance = radial.length();
          if (distance < 0.0001) continue;
          radial.divideScalar(distance);
          const tangent = shaft.clone().cross(radial);
          if (index === 0) winding = segment.dot(tangent) >= 0 ? 1 : -1;
          let target: THREE.Vector3;
          if (thumb) {
            // Lie along the grip once the pad reaches the surface.
            const correction = THREE.MathUtils.clamp((distance - radius) / length, -0.3, 0.85);
            target = shaft.clone().multiplyScalar(Math.sqrt(1 - correction * correction))
              .addScaledVector(radial, -correction);
          } else {
            const axial = overlap ? -0.23 : digit === 'Index' ? 0.16 : 0.02;
            const transverse = Math.sqrt(1 - axial * axial);
            const span = length * transverse;
            // Solve the chord to the grip surface. Keep winding in the same direction at each joint.
            const inward = THREE.MathUtils.clamp(
              (distance * distance + span * span - radius * radius) / (2 * distance * span),
              -0.25, 0.94
            );
            target = tangent.multiplyScalar(winding * transverse * Math.sqrt(1 - inward * inward))
              .addScaledVector(radial, -transverse * inward).addScaledVector(shaft, axial);
          }
          const parentInverse = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
          const turn = new THREE.Quaternion().setFromUnitVectors(
            segment.normalize().applyQuaternion(parentInverse), target.applyQuaternion(parentInverse)
          );
          // Limit joint correction so awkward poses cannot flip a digit backwards.
          const limit = thumb ? (index === 0 ? 1.65 : 1.18) : index === 0 ? 1.28 : 1.55;
          bone.quaternion.premultiply(new THREE.Quaternion().rotateTowards(turn, limit));
        }
      }
    }
  }

  public getGripCenter(target: THREE.Vector3): THREE.Vector3 {
    if (this.tour) return this.tour.grip(target);
    return this.clubGroup.localToWorld(target.set(0, -0.06, 0));
  }

  public getConfig(): AvatarConfig {
    return cloneAvatarConfig(this.config);
  }

  private effectiveHeightScale(): number {
    return this.config.heightScale * (this.config.gender === 'female' ? 0.94 : 1);
  }

  public getQuality(): GameQuality {
    return this.quality;
  }

  public setQuality(quality: GameQuality): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.rebuildAvatar();
  }

  public getStats(): { triangles: number; meshes: number } {
    let triangles = 0;
    let meshes = 0;
    this.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      let visible = true;
      let node: THREE.Object3D | null = m;
      while (node) {
        if (!node.visible) {
          visible = false;
          break;
        }
        node = node.parent;
      }
      if (!visible) return;
      meshes++;
      const idx = m.geometry.getIndex();
      const pos = m.geometry.getAttribute('position');
      triangles += Math.round((idx ? idx.count : pos ? pos.count : 0) / 3);
    });
    return { triangles, meshes };
  }

  public applyConfig(next: AvatarConfig): void {
    const prev = this.config;
    this.config = normalizeConfig(next);
    const isTour = this.config.preset === 'tour' || this.config.preset === 'tour-pro';
    if (this.tour && isTour && prev.preset === this.config.preset) {
      this.body.scale.setScalar(this.effectiveHeightScale());
      this.tour.configure(this.config);
      this.applyPose(this.lastPhase, this.lastFace);
      return;
    }
    const needsRebuild =
      !this.glbRig ||
      prev.preset !== this.config.preset ||
      prev.gender !== this.config.gender ||
      prev.shorts !== this.config.shorts ||
      prev.style !== this.config.style ||
      prev.visor !== this.config.visor ||
      prev.headwear !== this.config.headwear;
    if (needsRebuild) {
      this.rebuildAvatar();
      return;
    }
    this.applyGlbProportionsAndColors();
    this.applyPose(this.lastPhase, this.lastFace);
  }

  private applyGlbProportionsAndColors(): void {
    const c = this.config;
    this.body.scale.setScalar(this.effectiveHeightScale());
    const rig = this.glbRig;
    if (!rig) return;

    const b = rig.bones;
    const isFemale = c.gender === 'female';
    const tw = c.torsoWidth * (isFemale ? 0.90 : 1);
    const sw = c.shoulderWidth * (isFemale ? 0.88 : 1);
    const at = c.armThickness * (isFemale ? 0.86 : 1);
    const hs = c.headScale * (isFemale ? 1.03 : 1);

    b.get('Hips')?.scale.set(tw, 1, tw);
    b.get('Abdomen')?.scale.set(tw, 1, tw);
    b.get('Torso')?.scale.set(tw, 1, tw);
    b.get('Chest')?.scale.set(sw, 1, 0.5 + 0.5 * sw);
    const invTorso = 1 / Math.max(0.5, tw * sw);
    b.get('Neck')?.scale.set(invTorso, 1, invTorso);
    b.get('Head')?.scale.set(hs, hs, hs);

    for (const armName of ['UpperArmL', 'LowerArmL', 'UpperArmR', 'LowerArmR']) {
      b.get(armName)?.scale.set(at, 1, at);
    }
    const invArm = 1 / Math.max(0.5, at);
    b.get('HandL')?.scale.set(invArm, 1, invArm);
    b.get('HandR')?.scale.set(invArm, 1, invArm);

    const m = rig.materials;
    const isMinimal = c.style === 'translucent' || c.preset === 'minimal-silhouette';
    m.shirt.color.set(c.colors.shirt);
    if (!isMinimal) {
      m.pants.color.set(c.colors.pants);
      m.skin.color.set(c.colors.skin);
      m.shoe.color.set(c.colors.shoes);
      m.cap.color.set(c.colors.cap);
      m.glove.color.set(c.colors.glove);
    }
  }

  public setStyle(style: AvatarStyle): void {
    if (this.config.style === style) return;
    this.config.style = style;
    this.rebuildAvatar();
  }

  private createMat(
    hex: string,
    opts: { cloth?: boolean; metal?: boolean; roughness?: number } = {}
  ): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
    if (this.config.style === 'translucent') {
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        transparent: true,
        opacity: 0.74,
        depthWrite: true,
        roughness: 0.28,
        metalness: 0.04,
        emissive: '#ffffff',
        emissiveIntensity: 0.14
      });
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `
          float fresnelRim = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.0);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), fresnelRim * 0.48);
          gl_FragColor.a = clamp(0.66 + fresnelRim * 0.30, 0.0, 0.96);
          #include <dithering_fragment>
          `
        );
      };
      return mat;
    }
    if (this.quality !== 'high') {
      return new THREE.MeshLambertMaterial({ color: hex });
    }
    return new THREE.MeshStandardMaterial({
      color: hex,
      normalMap: opts.cloth ? getClothNormalMap() : null,
      normalScale: opts.cloth ? new THREE.Vector2(0.12, 0.12) : undefined,
      roughness: opts.metal ? 0.25 : opts.roughness ?? 0.68,
      metalness: opts.metal ? 0.78 : 0.02
    });
  }

  private disposeContainer(g: THREE.Object3D): void {
    g.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        if (!mesh.userData?.sharedGeometry) {
          mesh.geometry?.dispose();
        }
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else mesh.material?.dispose();
      }
    });
    while (g.children.length > 0) g.remove(g.children[0]);
  }

  private rebuildAvatar(): void {
    this.fallbackSkeleton?.dispose();
    this.fallbackSkeleton = null;
    this.disposeContainer(this.fallbackGroup);
    this.disposeContainer(this.glbHolder);
    this.headGroup.clear();
    this.clubGroup.clear();
    this.glbRig = null;

    this.body.scale.setScalar(this.effectiveHeightScale());
    this.tour = null;
    this.shaftVisual = undefined;
    if (this.config.preset === 'tour' || this.config.preset === 'tour-pro') {
      ++this.glbLoadToken;
      this.fallbackGroup.visible = true;
      if (this.config.preset === 'tour-pro') {
        this.tour = new TourProGolfer(this.config, this.quality);
        this.tourBallDistance = tourProBallDistance;
      } else {
        this.tour = new TourGolfer(this.config, this.quality);
        this.tourBallDistance = ballDistance;
      }
      this.fallbackGroup.add(this.tour.root);
      this.setClubVisual(this.activeClub ?? CLUB_BAG[0]);
      this.applyPose(this.lastPhase, this.lastFace);
      return;
    }
    this.buildFallbackAvatar();
    this.setClubVisual(this.activeClub ?? CLUB_BAG[0]);
    this.applyPose(this.lastPhase, this.lastFace);

    const characters: Partial<Record<AvatarPresetId, string>> = {
      'universal-base': 'Universal-Superhero-Male.glb',
      'blender-stylized': 'Blender-Stylized-Male.glb',
    };
    const character = characters[this.config.preset] ?? 'Casual.glb';
    const glbUrl = './assets/characters/' + character;
    const token = ++this.glbLoadToken;
    void preloadCharacterGlb(glbUrl).then((srcScene) => {
      if (!srcScene || token !== this.glbLoadToken) return;
      this.setupGlbRig(srcScene);
    });
  }

  private setupGlbRig(srcScene: THREE.Group): void {
    this.disposeContainer(this.glbHolder);
    const cloned = cloneSkinnedScene(srcScene);
    const universal = this.config.preset === 'universal-base';
    const baseMesh = universal || this.config.preset === 'blender-stylized';
    const torso: Record<string, string> = {
      pelvis: 'Hips', spine_01: 'Abdomen', spine_02: 'Torso', spine_03: 'Chest', neck_01: 'Neck'
    };
    const limbs: Record<string, string> = {
      clavicle: 'Shoulder', upperarm: 'UpperArm', lowerarm: 'LowerArm', hand: 'Hand',
      thigh: 'UpperLeg', calf: 'LowerLeg', foot: 'Foot'
    };
    if (universal) cloned.traverse(obj => {
      if (!(obj as THREE.Bone).isBone) return;
      const name = obj.name.toLowerCase();
      const limb = /^(clavicle|upperarm|lowerarm|hand|thigh|calf|foot)_([lr])$/.exec(name);
      const finger = /^(index|middle|ring|pinky|thumb)_0([1-4])(_leaf)?_([lr])$/.exec(name);
      obj.name = torso[name] ?? (limb ? limbs[limb[1]] + limb[2].toUpperCase()
        : finger ? finger[1][0].toUpperCase() + finger[1].slice(1) + (Number(Math.min(Number(finger[2]), 3)) + 1) + finger[4].toUpperCase() + (finger[3] ? '_end' : '')
        : obj.name);
    });

    // Measure ground-to-crown height and normalize cleanly in local space BEFORE adding to parent transform!
    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const rawH = Math.max(0.1, box.max.y - box.min.y);
    const normScale = 1.74 / rawH;
    cloned.scale.multiplyScalar(normScale);
    cloned.updateMatrixWorld(true);
    const normBox = new THREE.Box3().setFromObject(cloned);
    cloned.position.y -= normBox.min.y;
    cloned.updateMatrixWorld(true);

    this.glbHolder.add(cloned);
    this.glbHolder.updateMatrixWorld(true);

    const bones = new Map<string, THREE.Bone>();
    const restQuats = new Map<string, THREE.Quaternion>();
    cloned.traverse((obj) => {
      if ((obj as THREE.Bone).isBone && obj.name) {
        const cleanName = obj.name.replace(/\./g, '');
        bones.set(cleanName, obj as THREE.Bone);
        restQuats.set(cleanName, obj.quaternion.clone());
      }
    });

    this.handFrames.clear();
    for (const side of ['L', 'R']) {
      const hand = bones.get('Hand' + side);
      const index = bones.get('Index2' + side);
      const pinky = bones.get('Pinky2' + side);
      const middle = bones.get('Middle2' + side);
      if (!hand || !index || !pinky || !middle) continue;
      const local = (bone: THREE.Bone) => hand.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
      const knuckle = local(middle);
      const y = knuckle.clone().normalize();
      const across = local(index).sub(local(pinky));
      const z = across.cross(y).normalize();
      const x = y.clone().cross(z).normalize();
      if (z.lengthSq() < 0.9) continue;
      const worldScale = hand.getWorldScale(new THREE.Vector3());
      const bodyScale = this.glbHolder.getWorldScale(new THREE.Vector3());
      const grip = knuckle.multiply(worldScale.divide(bodyScale)).multiplyScalar(0.93);
      this.handFrames.set(side, {
        rotation: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)),
        grip
      });
    }

    // Customize materials cleanly to match AvatarConfig / Frosted Minimal Silhouette
    const c = this.config;
    const isMinimal = c.style === 'translucent' || c.preset === 'minimal-silhouette';
    const shirtMat = this.createMat(c.colors.shirt, { cloth: !isMinimal, roughness: 0.72 });
    const pantsMat = this.createMat(c.colors.pants, { cloth: !isMinimal, roughness: 0.76 });
    const skinMat = this.createMat(c.colors.skin, { roughness: 0.56 });
    const shoeMat = this.createMat(c.colors.shoes, { roughness: 0.45 });
    const beltMat = this.createMat('#182234', { roughness: 0.55 });
    const hairMat = this.createMat(c.colors.hair ?? '#3d2c1e', { roughness: 0.7 });
    const eyeMat = this.createMat('#1e242b', { roughness: 0.35 });
    const capMat = this.createMat(c.colors.cap, { cloth: !isMinimal, roughness: 0.56 });
    const gloveMat = this.createMat(c.colors.glove, { roughness: 0.48 });
    const invisibleMat = new THREE.MeshBasicMaterial({ visible: false });

    cloned.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = this.quality === 'high';

      if (baseMesh && !isMinimal) {
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(m => m.clone())
          : mesh.material.clone();
        return;
      }
      if (isMinimal) {
        mesh.material = shirtMat;
        return;
      }

      const mName = mesh.name.toLowerCase();
      if (c.preset === 'clubhouse' && mName.includes('body')) {
        // Casual.glb stores the rest mesh in Z-up coordinates.
        const position = mesh.geometry.getAttribute('position');
        const colors = new Float32Array(position.count * 3);
        for (let i = 0; i < position.count; i++) {
          const shoulder = THREE.MathUtils.smoothstep(position.getZ(i), 0.0138, 0.0146);
          colors.set([1 - shoulder * 0.72, 1 - shoulder * 0.60, 1 - shoulder * 0.40], i * 3);
        }
        mesh.geometry = mesh.geometry.clone();
        mesh.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        mesh.userData.sharedGeometry = false;
        shirtMat.vertexColors = true;
      }
      const mapSingleMat = (orig: THREE.Material): THREE.Material => {
        const n = (orig.name ?? '').toLowerCase();
        if (n.includes('earring')) return invisibleMat;
        if (n.includes('skin')) return skinMat;
        if (n.includes('hair') && c.preset === 'clubhouse') return invisibleMat;
        if (n.includes('hair') || n.includes('eyebrow')) return hairMat;
        if (n.includes('eye')) return eyeMat;
        if (mName.includes('legs')) {
          if (!c.shorts) return pantsMat; // Full-length tailored golf trousers
          return n === 'white' ? beltMat : n.includes('skin') ? skinMat : pantsMat;
        }
        if (mName.includes('feet') || n === 'white') return shoeMat;
        if (mName.includes('body')) return shirtMat;
        return shirtMat;
      };

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(mapSingleMat);
      } else if (mesh.material) {
        mesh.material = mapSingleMat(mesh.material);
      }
    });

    const restPositions = new Map<THREE.Bone, THREE.Vector3>();
    for (const side of ['L', 'R']) {
      const upper = bones.get('UpperArm' + side);
      if (upper) restPositions.set(upper, upper.position.clone());
      const thumb = bones.get('Thumb2' + side);
      if (thumb) restPositions.set(thumb, thumb.position.clone());
    }

    const pFootL = new THREE.Vector3();
    const pFootR = new THREE.Vector3();
    bones.get('FootL')?.getWorldPosition(pFootL);
    bones.get('FootR')?.getWorldPosition(pFootR);
    this.glbHolder.worldToLocal(pFootL);
    this.glbHolder.worldToLocal(pFootR);
    const restMinFootY = Math.min(pFootL.y, pFootR.y);

    // Mount cap / visor cleanly onto Head bone
    const headBone = bones.get('Head');
    const headAttach = new THREE.Group();
    if (headBone && !isMinimal && !baseMesh) {
      this.buildHeadwear(headAttach, true, capMat, hairMat);
      headBone.add(headAttach);
    }

    // Mount golf club cleanly in body coordinates at the active swing grip point
    const clubMount = new THREE.Group();
    this.glbHolder.add(clubMount);

    this.glbRig = {
      root: cloned,
      bones,
      restQuats,
      bodyRootQuat: cloned.quaternion.clone(),
      baseRootY: cloned.position.y,
      restMinFootY,
      restPositions,
      clubMount,
      headAttach,
      materials: {
        shirt: shirtMat,
        pants: pantsMat,
        skin: skinMat,
        shoe: shoeMat,
        cap: capMat,
        glove: gloveMat
      }
    };

    // Hide fallback welded mesh now that rigged GLB is ready & swap club into clubMount
    this.fallbackGroup.visible = false;
    this.applyGlbProportionsAndColors();
    this.setClubVisual(this.activeClub ?? CLUB_BAG[0]);
    this.applyPose(this.lastPhase, this.lastFace);
  }

  private buildHeadwear(
    target: THREE.Object3D,
    forGlb: boolean,
    sharedCapMat?: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial,
    sharedHairMat?: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial
  ): void {
    const c = this.config;
    const capMat = sharedCapMat ?? this.createMat(c.colors.cap, { cloth: true, roughness: 0.56 });
    const hairMat = sharedHairMat ?? this.createMat(c.colors.hair ?? '#3e2d20', { roughness: 0.72 });
    const s = forGlb ? 0.01 : 1.0; // Head bone sits inside 100x scaled armature in GLB!
    const g = new THREE.Group();
    g.scale.setScalar(s);
    if (forGlb) {
      g.position.set(0, 0.145 * s, 0.012 * s);
    }

    const headwear = c.headwear ?? (c.visor ? 'visor' : 'cap');
    if (headwear === 'none') {
      if (c.gender === 'female') {
        const tie = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), capMat);
        tie.scale.set(1.15, 0.9, 0.85);
        tie.position.set(0, 0.036, -0.132);
        const tailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.036, -0.134),
          new THREE.Vector3(0, 0.018, -0.175),
          new THREE.Vector3(0, -0.045, -0.190),
          new THREE.Vector3(0, -0.125, -0.172)
        ]);
        const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.030, 10, false), hairMat);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), hairMat);
        tip.scale.set(0.85, 1.3, 0.85);
        tip.position.set(0, -0.132, -0.170);
        g.add(tie, tail, tip);
        g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
        target.add(g);
      }
      return;
    }
    if (c.preset === 'clubhouse') {
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(0.137, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
        capMat
      );
      crown.scale.set(0.98, 0.79, 1.07);
      crown.position.set(0, 0.015, -0.003);
      const brimShape = new THREE.Shape();
      brimShape.moveTo(-0.109, 0.054);
      brimShape.quadraticCurveTo(-0.125, 0.19, 0, 0.195);
      brimShape.quadraticCurveTo(0.125, 0.19, 0.109, 0.054);
      brimShape.quadraticCurveTo(0, 0.09, -0.109, 0.054);
      const brimGeometry = new THREE.ExtrudeGeometry(brimShape, {
        depth: 0.012, bevelEnabled: false, curveSegments: 10
      });
      brimGeometry.rotateX(Math.PI / 2);
      const brim = new THREE.Mesh(brimGeometry, capMat);
      brim.position.set(0, 0.025, -0.018);
      brim.rotation.x = 0.12;
      g.add(crown, brim);
    } else if (c.visor) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(forGlb ? 0.13 : 0.118, forGlb ? 0.128 : 0.116, 0.036, 20), capMat);
      band.position.set(0, 0.04, 0.004);
      band.rotation.x = -0.1;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.134, 0.015, 18, 1, false, -0.95, 1.9), capMat);
      brim.position.set(0, 0.028, 0.072);
      brim.rotation.x = 0.16;
      g.add(band, brim);
    } else {
      const rCrown = forGlb ? 0.134 : 0.124;
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(rCrown, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
        capMat
      );
      crown.scale.set(0.95, 1.02, 1.04);
      crown.position.set(0, 0.015, -0.002);
      crown.rotation.x = -0.1;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.13, 0.015, 18, 1, false, -0.92, 1.84), capMat);
      brim.position.set(0, 0.032, 0.072);
      brim.rotation.x = 0.14;
      g.add(crown, brim);
    }
    if (c.gender === 'female') {
      const tie = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), capMat);
      tie.scale.set(1.15, 0.9, 0.85);
      tie.position.set(0, 0.036, -0.132);
      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.036, -0.134),
        new THREE.Vector3(0, 0.018, -0.175),
        new THREE.Vector3(0, -0.045, -0.190),
        new THREE.Vector3(0, -0.125, -0.172)
      ]);
      const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.030, 10, false), hairMat);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), hairMat);
      tip.scale.set(0.85, 1.3, 0.85);
      tip.position.set(0, -0.132, -0.170);
      g.add(tie, tail, tip);
    }
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    target.add(g);
  }

  private buildFallbackAvatar(): void {
    const c = this.config;
    const isMinimal = c.style === 'translucent' || c.preset === 'minimal-silhouette';

    const shirtMat = this.createMat(c.colors.shirt, { cloth: !isMinimal, roughness: 0.74 });
    const pantsMat = this.createMat(c.colors.pants, { cloth: !isMinimal, roughness: 0.76 });
    const skinMat = this.createMat(c.colors.skin, { roughness: 0.56 });
    const gloveMat = this.createMat(c.colors.glove, { roughness: 0.45 });
    const shoeMat = this.createMat(c.colors.shoes, { roughness: 0.44 });
    const soleMat = this.createMat(isMinimal ? '#d4dee5' : '#2a2e33', { roughness: 0.75 });
    const hairMat = this.createMat(c.colors.hair ?? '#3e2d20', { roughness: 0.72 });

    const built = buildFallbackWeldedBody(c, isMinimal);
    this.fallbackBones = built.bones;
    this.fallbackAnchors = built.anchors;

    const mats = isMinimal ? [shirtMat] : [shirtMat, pantsMat, skinMat, gloveMat];
    const skinnedMesh = new THREE.SkinnedMesh(built.geometry, mats);
    skinnedMesh.frustumCulled = false;
    skinnedMesh.castShadow = true;
    skinnedMesh.receiveShadow = this.quality === 'high';

    this.fallbackSkeleton = new THREE.Skeleton(built.allBones);
    skinnedMesh.add(this.fallbackBones.pelvis);
    skinnedMesh.bind(this.fallbackSkeleton);
    this.fallbackGroup.add(skinnedMesh);

    this.headGroup.position.set(0, 0.08, 0.005);
    this.headGroup.scale.setScalar(c.headScale);
    this.fallbackBones.neck.add(this.headGroup);

    const headGeo = new THREE.SphereGeometry(0.114, 20, 16);
    const headMesh = new THREE.Mesh(headGeo, isMinimal ? shirtMat : skinMat);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    if (!isMinimal) {
      const hairBack = new THREE.Mesh(
        new THREE.SphereGeometry(0.113, 18, 12, 0, Math.PI * 2, 0.85, Math.PI * 0.54),
        hairMat
      );
      hairBack.position.set(0, 0.015, -0.01);
      this.headGroup.add(hairBack);
      this.buildHeadwear(this.headGroup, false, undefined, hairMat);
    }

    for (const kneeBone of [this.fallbackBones.kneeL, this.fallbackBones.kneeR]) {
      const shoeUpper = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 10), isMinimal ? shirtMat : shoeMat);
      shoeUpper.scale.set(0.95, 0.68, 1.95);
      shoeUpper.position.set(0, -0.42, 0.048);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.018, 0.22), isMinimal ? shirtMat : soleMat);
      sole.position.set(0, -0.442, 0.048);
      kneeBone.add(shoeUpper, sole);
    }

    this.fallbackClubAxis = new THREE.Group();
    const hands = new THREE.Group();
    hands.position.y = -0.085;
    this.fallbackWrists = gripHands(hands, {
      skin: isMinimal ? shirtMat : skinMat, glove: isMinimal ? shirtMat : gloveMat, graphite: soleMat
    }).map(w => w.add(hands.position));
    batch(hands);
    this.fallbackClubAxis.add(hands);
    this.fallbackBones.spine.add(this.fallbackClubAxis);
    this.fallbackClubAxis.add(this.clubGroup);
    this.fallbackGroup.visible = true;
  }

  public setClubVisual(club: ClubSpec): void {
    this.activeClub = club;
    if (this.tour) {
      this.tour.setClubVisual(club);
      return;
    }
    this.disposeContainer(this.clubGroup);

    const isMinimal = this.config.style === 'translucent';

    // Materials
    const gripMat = this.createMat(isMinimal ? '#d4dee6' : '#1e2329', { roughness: 0.85 });
    const steelShaftMat = this.createMat(isMinimal ? '#dce6ed' : '#d2dbe2', { metal: !isMinimal, roughness: 0.22 });
    const graphiteShaftMat = this.createMat(isMinimal ? '#dce6ed' : '#232930', { metal: !isMinimal, roughness: 0.38 });
    const titaniumHeadMat = this.createMat(isMinimal ? '#cbd6de' : '#14181d', { metal: !isMinimal, roughness: 0.28 });
    const woodCrownMat = this.createMat(isMinimal ? '#cbd6de' : '#1a2936', { metal: !isMinimal, roughness: 0.32 });
    const facePlateMat = this.createMat(isMinimal ? '#e2ebf0' : '#d8e0e7', { metal: !isMinimal, roughness: 0.18 });
    const solePlateGoldMat = this.createMat(isMinimal ? '#d2dbe2' : '#c89d55', { metal: !isMinimal, roughness: 0.25 });
    const ironSteelMat = this.createMat(isMinimal ? '#cbd6de' : '#bcc8d2', { metal: !isMinimal, roughness: 0.26 });
    const wedgeRawMat = this.createMat(isMinimal ? '#cbd6de' : '#9caab4', { metal: !isMinimal, roughness: 0.35 });
    const putterMat = this.createMat(isMinimal ? '#cbd6de' : '#222830', { metal: !isMinimal, roughness: 0.3 });
    const putterAimMat = this.createMat('#ffffff', { roughness: 0.2 });

    const isWood = club.id === 'driver' || club.id === '3w' || club.id.includes('wood');
    const isDriver = club.id === 'driver';
    const isWedge = club.id === 'pw' || club.id === 'sw' || club.id === 'lw';
    const isIron = !isWood && !club.isPutter && !isWedge;

    // Shaft lengths tailored by category
    const shaftLen = club.isPutter
      ? 0.82
      : isDriver
        ? 1.08
        : isWood
          ? 1.02
          : isIron
            ? (club.id === '4i' ? 0.96 : club.id === '7i' ? 0.93 : 0.90)
            : isWedge
              ? (club.id === 'pw' ? 0.88 : club.id === 'sw' ? 0.86 : 0.84)
              : 0.88;

    // Grip
    const gripLen = club.isPutter ? 0.25 : 0.23;
    const gripTopR = club.isPutter ? 0.016 : 0.014;
    const gripBotR = club.isPutter ? 0.014 : 0.0115;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(gripTopR, gripBotR, gripLen, 12), gripMat);
    grip.position.y = -gripLen * 0.45;
    this.clubGroup.add(grip);

    // Shaft
    const shaftMat = isDriver || isWood ? graphiteShaftMat : steelShaftMat;
    const shaftTopR = 0.0072;
    const shaftBotR = 0.005;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(shaftTopR, shaftBotR, shaftLen, 10), shaftMat);
    shaft.position.y = -shaftLen * 0.5;
    shaft.castShadow = true;
    this.clubGroup.add(shaft);

    // Club Head Construction
    const headGroup = new THREE.Group();
    headGroup.position.set(0, -shaftLen, 0);
    this.shaftVisual = { shaft, head: headGroup, length: shaftLen };

    if (club.isPutter) {
      // Modern Mallet Putter with alignment stripe
      const hosel = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.035, 8), steelShaftMat);
      hosel.position.set(0.005, 0.012, 0);
      headGroup.add(hosel);

      const malletBody = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.026, 0.065), putterMat);
      malletBody.position.set(0.025, -0.013, 0.012);
      malletBody.castShadow = true;

      const malletFace = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.024, 0.005), facePlateMat);
      malletFace.position.set(0.025, -0.013, -0.021);

      // Contrast white alignment stripe
      const aimLine = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.003, 0.052), putterAimMat);
      aimLine.position.set(0.025, 0.001, 0.012);

      headGroup.add(malletBody, malletFace, aimLine);
    } else if (isDriver) {
      // 460cc Aerodynamic Bulbous Driver Head
      const hosel = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.006, 0.03, 8), titaniumHeadMat);
      hosel.position.set(0.004, 0.01, 0);
      headGroup.add(hosel);

      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.058, 20, 16), titaniumHeadMat);
      crown.scale.set(1.42, 0.72, 1.15);
      crown.position.set(0.046, -0.018, 0.032);
      crown.rotation.x = 0.08;
      crown.castShadow = true;

      // Titanium face plate with loft angle
      const face = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.046, 0.012), facePlateMat);
      face.position.set(0.044, -0.016, -0.018);
      face.rotation.x = THREE.MathUtils.degToRad(club.loftDeg * 0.75);

      // Carbon composite sole accent
      const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.006, 16), solePlateGoldMat);
      sole.scale.set(1.15, 1, 0.85);
      sole.position.set(0.046, -0.038, 0.03);

      headGroup.add(crown, face, sole);
    } else if (isWood) {
      // Fairway Wood: lower profile pear-shaped head
      const hosel = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.0055, 0.026, 8), woodCrownMat);
      hosel.position.set(0.003, 0.008, 0);
      headGroup.add(hosel);

      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.044, 18, 14), woodCrownMat);
      crown.scale.set(1.3, 0.62, 1.05);
      crown.position.set(0.036, -0.014, 0.022);
      crown.castShadow = true;

      const face = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.034, 0.01), facePlateMat);
      face.position.set(0.036, -0.012, -0.015);
      face.rotation.x = THREE.MathUtils.degToRad(club.loftDeg * 0.75);

      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.005, 0.035), solePlateGoldMat);
      sole.position.set(0.036, -0.028, 0.02);

      headGroup.add(crown, face, sole);
    } else if (isWedge) {
      // Teardrop Wedge with high loft angle and curved toe
      const hosel = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.0052, 0.032, 8), wedgeRawMat);
      hosel.position.set(0.002, 0.01, 0);
      headGroup.add(hosel);

      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.042, 0.016), wedgeRawMat);
      blade.position.set(0.036, -0.014, -0.002);
      blade.rotation.x = THREE.MathUtils.degToRad(club.loftDeg * 0.85);
      blade.rotation.y = 0.08;
      blade.castShadow = true;

      const milledFace = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.038, 0.003), facePlateMat);
      milledFace.position.set(0.036, -0.014, -0.011);
      milledFace.rotation.x = THREE.MathUtils.degToRad(club.loftDeg * 0.85);
      milledFace.rotation.y = 0.08;

      headGroup.add(blade, milledFace);
    } else {
      // Cavity Back Steel Irons (4I, 7I, 9I, Chipper)
      const hosel = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.0052, 0.028, 8), ironSteelMat);
      hosel.position.set(0.002, 0.009, 0);
      headGroup.add(hosel);

      const ironBlade = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.044, 0.018), ironSteelMat);
      ironBlade.position.set(0.038, -0.014, 0);
      ironBlade.rotation.x = THREE.MathUtils.degToRad(club.loftDeg * 0.8);
      ironBlade.castShadow = true;

      const ironFace = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.04, 0.003), facePlateMat);
      ironFace.position.set(0.038, -0.014, -0.009);
      ironFace.rotation.x = THREE.MathUtils.degToRad(club.loftDeg * 0.8);

      headGroup.add(ironBlade, ironFace);
    }

    this.clubGroup.add(headGroup);

    if (this.glbRig) {
      this.glbRig.clubMount.add(this.clubGroup);
    } else {
      this.fallbackClubAxis.add(this.clubGroup);
    }
  }

  public getStancePosition(ballPos: THREE.Vector3, aimYawRad: number): { x: number; z: number } {
    const dirX = Math.sin(aimYawRad);
    const dirZ = Math.cos(aimYawRad);
    const sideX = dirZ;
    const sideZ = -dirX;
    const stanceOffset = (this.tour ? this.tourBallDistance : this.activeClub?.isPutter ? 0.64 : 0.76) * this.effectiveHeightScale();
    return {
      x: ballPos.x + sideX * stanceOffset,
      z: ballPos.z + sideZ * stanceOffset
    };
  }

  public alignToShot(ballPos: THREE.Vector3, aimYawRad: number, stanceGroundY?: number, teeHeight = 0): void {
    const stance = this.getStancePosition(ballPos, aimYawRad);
    const baseY = ballPos.y - 0.042;
    const groundedY =
      stanceGroundY !== undefined
        ? Math.max(baseY - 0.25, Math.min(baseY + 0.35, stanceGroundY))
        : baseY;

    if (this.tour) this.tour.groundDelta = (baseY - groundedY + teeHeight) / this.effectiveHeightScale();
    this.root.position.set(stance.x, groundedY, stance.z);
    this.root.rotation.set(0, aimYawRad - Math.PI * 0.5, 0);
  }

  public setLiveBackswing(progress: number, faceAngleDeg = 0): void {
    if (this.isSwinging) return;
    const clubScale = this.activeClub?.isPutter ? 0.72 : 1.0;
    this.liveBackswing = Math.max(0, Math.min(1, progress)) * clubScale;
    this.liveFaceDeg = faceAngleDeg;
    this.applyPose(-this.liveBackswing, this.liveFaceDeg);
  }

  public setScrubPose(pose: number): void {
    this.isSwinging = false;
    this.scrubPose = pose;
    this.applyPose(pose, 0);
  }

  public triggerSwing(power: number, faceAngleDeg: number, onImpact: () => void, onFinish?: () => void): void {
    this.scrubPose = null;
    this.isSwinging = true;
    const rawPower = this.liveBackswing > 0.12 ? this.liveBackswing : power;
    const isPutter = Boolean(this.activeClub?.isPutter);
    const isWedge = !isPutter && Boolean(this.activeClub?.id === 'sw' || this.activeClub?.id === 'pw');
    this.swingPower = isPutter
      ? Math.max(0.24, Math.min(0.85, 0.22 + rawPower * 0.62))
      : isWedge
        ? Math.max(0.26, Math.min(1.0, 0.25 + rawPower * 0.75))
        : Math.max(0.26, Math.min(1.05, rawPower));
    // Start smoothly from top of backswing when Drag Swing already coiled back
    this.swingProgress = this.liveBackswing > 0.12 ? 0.42 : 0;
    this.swingSpeed = isPutter ? 1.25 + this.swingPower * 0.35 : 1.45 + this.swingPower * 0.55;
    this.impactFired = false;
    this.liveFaceDeg = faceAngleDeg;
    this.onImpactCb = onImpact;
    this.onFinishCb = onFinish ?? null;
  }

  public resetToIdle(): void {
    this.isSwinging = false;
    this.swingProgress = 0;
    this.liveBackswing = 0;
    this.scrubPose = null;
    this.applyPose(0, 0);
  }

  public update(dt: number, elapsedSec: number): void {
    if (this.scrubPose !== null) return;

    if (this.isSwinging) {
      this.swingProgress += dt * this.swingSpeed;
      const p = this.swingProgress;

      if (p < 0.42) {
        const k = p / 0.42;
        const ease = k * k * (3 - 2 * k);
        this.applyPose(-ease * this.swingPower, this.liveFaceDeg);
      } else if (p < 0.58) {
        const k = (p - 0.42) / 0.16;
        const accel = k * k * (1.8 - 0.8 * k);
        this.applyPose(-this.swingPower + (this.swingPower + (this.tour ? 0 : 0.14)) * accel, this.liveFaceDeg * (1 - k * 0.6));
      } else {
        if (!this.impactFired) {
          if (this.tour) this.applyPose(0.14, this.liveFaceDeg * 0.4);
          this.impactFired = true;
          this.onImpactCb?.();
        }
        const k = Math.min(1, (p - 0.58) / 0.46);
        const easeOut = 1 - Math.pow(1 - k, 2.4);
        const followSpan = this.activeClub?.isPutter ? 0.72 * this.swingPower : 0.86 * Math.min(1, this.swingPower + 0.1);
        this.applyPose(0.14 + easeOut * followSpan, 0);
      }

      if (p >= 1.25) {
        this.isSwinging = false;
        this.liveBackswing = 0;
        this.onFinishCb?.();
      }
      return;
    }

    if (this.liveBackswing <= 0.01) {
      // The subtle idle breathing does not need a full mesh/IK update at 60 Hz.
      if (this.quality !== 'high' && elapsedSec - this.lastIdlePoseSec < 1 / 15) return;
      this.lastIdlePoseSec = elapsedSec;
      const breath = Math.sin(elapsedSec * 2.1) * 0.012;
      if (this.tour) this.tour.pose(0, 0, breath);
      else this.applyPose(breath, 0);
    }
  }

  /** Rotate a GLB bone around desired body/glbHolder axes cleanly regardless of Blender bind orientation. */
  private rotateGlbBoneDelta(
    bone: THREE.Bone | undefined,
    restQuat: THREE.Quaternion | undefined,
    rxRad: number,
    ryRad: number,
    rzRad: number
  ): void {
    if (!bone || !restQuat) return;
    bone.quaternion.copy(restQuat);
    const parent = bone.parent;
    if (!parent) return;
    parent.updateWorldMatrix(true, false);
    const bodyWorldQuat = new THREE.Quaternion();
    this.glbHolder.getWorldQuaternion(bodyWorldQuat);
    const parentWorldQuat = new THREE.Quaternion();
    parent.getWorldQuaternion(parentWorldQuat);

    // Local parent offset -> delta in body space -> back to parent-local space
    const relToBody = parentWorldQuat.clone().invert().multiply(bodyWorldQuat);
    const deltaBody = new THREE.Quaternion().setFromEuler(new THREE.Euler(rxRad, ryRad, rzRad, 'YXZ'));
    const deltaLocal = relToBody.clone().multiply(deltaBody).multiply(relToBody.invert());
    bone.quaternion.copy(deltaLocal).multiply(restQuat);
  }

  /** Direct 2-bone IK on GLB bones in world space so hands clamp cleanly onto club handle. */
  private solveGlbArmIK(
    upperBone: THREE.Bone | undefined,
    lowerBone: THREE.Bone | undefined,
    handBone: THREE.Bone | undefined,
    targetBody: THREE.Vector3,
    poleDirBody: THREE.Vector3
  ): void {
    if (!upperBone || !lowerBone) return;
    this.glbHolder.updateMatrixWorld(true);

    const pSh = new THREE.Vector3();
    const pEl = new THREE.Vector3();
    const pHa = new THREE.Vector3();
    const tipBone = handBone ?? lowerBone.children[0];
    upperBone.getWorldPosition(pSh);
    lowerBone.getWorldPosition(pEl);
    (tipBone ? tipBone.getWorldPosition(pHa) : pHa.copy(pEl));
    this.glbHolder.worldToLocal(pSh);
    this.glbHolder.worldToLocal(pEl);
    this.glbHolder.worldToLocal(pHa);

    const diff = targetBody.clone().sub(pSh);
    const l1 = pSh.distanceTo(pEl);
    const l2 = pEl.distanceTo(pHa);
    if (l1 < 0.001 || l2 < 0.001) return;
    const maxReach = l1 + l2 - 0.003;
    const minReach = Math.abs(l1 - l2) + 0.02;
    const rawD = diff.length();
    const d = Math.max(minReach, Math.min(maxReach, rawD));
    const dir = rawD > 1e-5 ? diff.normalize() : new THREE.Vector3(0, -1, 0);

    const cosAngle = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    const h = l1 * Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));
    const proj = l1 * cosAngle;

    const ortho = poleDirBody.clone().addScaledVector(dir, -poleDirBody.dot(dir));
    if (ortho.lengthSq() < 1e-6) ortho.set(0, 0, -1);
    ortho.normalize();

    const desiredEl = pSh.clone().addScaledVector(dir, proj).addScaledVector(ortho, h);
    const desiredUpperDir = desiredEl.clone().sub(pSh).normalize();
    const curUpperDir = pEl.clone().sub(pSh).normalize();

    const bodyWorldQ = new THREE.Quaternion();
    this.glbHolder.getWorldQuaternion(bodyWorldQ);

    const applyWorldAim = (bone: THREE.Bone, fromBody: THREE.Vector3, toBody: THREE.Vector3) => {
      const fromW = fromBody.clone().applyQuaternion(bodyWorldQ).normalize();
      const toW = toBody.clone().applyQuaternion(bodyWorldQ).normalize();
      const qDeltaW = new THREE.Quaternion().setFromUnitVectors(fromW, toW);
      const pQ = new THREE.Quaternion();
      bone.parent?.getWorldQuaternion(pQ);
      const curW = new THREE.Quaternion();
      bone.getWorldQuaternion(curW);
      const targetW = qDeltaW.multiply(curW);
      bone.quaternion.copy(pQ.invert().multiply(targetW));
    };

    if (curUpperDir.lengthSq() > 0.5) {
      applyWorldAim(upperBone, curUpperDir, desiredUpperDir);
    }

    // Re-evaluate forearm after upper arm moves
    this.glbHolder.updateMatrixWorld(true);
    lowerBone.getWorldPosition(pEl);
    (tipBone ? tipBone.getWorldPosition(pHa) : pHa.copy(pEl));
    this.glbHolder.worldToLocal(pEl);
    this.glbHolder.worldToLocal(pHa);
    const curForeDir = pHa.clone().sub(pEl).normalize();
    const desiredWrist = pSh.clone().addScaledVector(dir, d);
    const desiredForeDir = desiredWrist.clone().sub(pEl).normalize();
    if (curForeDir.lengthSq() > 0.5) {
      applyWorldAim(lowerBone, curForeDir, desiredForeDir);
    }
  }

  private applyPose(phase: number, faceAngleDeg: number): void {
    this.lastPhase = phase;
    this.lastFace = faceAngleDeg;
    if (this.tour) {
      this.tour.pose(phase, faceAngleDeg);
      return;
    }

    const isPutter = Boolean(this.activeClub?.isPutter);
    const pose = sampleSwingPose(phase, isPutter, this.config.stanceLeanDeg);
    const faceRad = (faceAngleDeg * Math.PI) / 180;

    if (this.glbRig) {
      const rig = this.glbRig;
      const b = rig.bones;
      const rq = rig.restQuats;

      const hipYaw = THREE.MathUtils.degToRad(pose.hipYawDeg);
      const chestTotalYaw = THREE.MathUtils.degToRad(pose.chestYawDeg);
      const spineDeltaYaw = (chestTotalYaw - hipYaw) * 0.5;
      const leanRad = THREE.MathUtils.degToRad(pose.spineLeanDeg);
      const tiltRad = THREE.MathUtils.degToRad(pose.spineTiltDeg);
      const kneeRad = THREE.MathUtils.degToRad(pose.kneeFlexDeg);
      const headCounter = THREE.MathUtils.degToRad(pose.headCounterYawDeg);

      rig.restPositions.forEach((rest, bone) => bone.position.copy(rest));
      // Reset all posed bones to rest before applying hierarchical body-space deltas
      for (const name of ['Hips', 'Abdomen', 'Torso', 'Chest', 'Neck', 'Head', 'UpperLegL', 'LowerLegL', 'FootL', 'UpperLegR', 'LowerLegR', 'FootR', 'ShoulderL', 'UpperArmL', 'LowerArmL', 'HandL', 'ShoulderR', 'UpperArmR', 'LowerArmR', 'HandR']) {
        const bone = b.get(name);
        const q = rq.get(name);
        if (bone && q) bone.quaternion.copy(q);
      }

      this.rotateGlbBoneDelta(b.get('Hips'), rq.get('Hips'), 0, hipYaw, 0);
      this.rotateGlbBoneDelta(b.get('Abdomen'), rq.get('Abdomen'), leanRad * 0.45, spineDeltaYaw, tiltRad * 0.4);
      this.rotateGlbBoneDelta(b.get('Torso'), rq.get('Torso'), leanRad * 0.35, spineDeltaYaw * 0.6, tiltRad * 0.3);
      this.rotateGlbBoneDelta(b.get('Chest'), rq.get('Chest'), leanRad * 0.2, spineDeltaYaw * 0.4, tiltRad * 0.3);
      this.rotateGlbBoneDelta(b.get('Neck'), rq.get('Neck'), -leanRad * 0.35, headCounter * 0.5, -tiltRad * 0.4);
      this.rotateGlbBoneDelta(b.get('Head'), rq.get('Head'), -leanRad * 0.2, headCounter * 0.5, 0);

      // Forward shoulder protraction & natural relaxation so both hands reach the golf grip effortlessly
      const protract = Math.max(0.25, 1.0 - Math.abs(phase) * 0.55);
      this.rotateGlbBoneDelta(b.get('ShoulderL'), rq.get('ShoulderL'), 0, -0.28 * protract, -0.2 * protract);
      this.rotateGlbBoneDelta(b.get('ShoulderR'), rq.get('ShoulderR'), 0, 0.28 * protract, 0.2 * protract);

      // Athletic knee flex & ankle counter-rotation so shoe soles stay flat on turf
      this.rotateGlbBoneDelta(b.get('UpperLegL'), rq.get('UpperLegL'), -kneeRad * 0.65, 0, 0.04);
      this.rotateGlbBoneDelta(b.get('LowerLegL'), rq.get('LowerLegL'), kneeRad * 1.15, 0, 0);
      this.rotateGlbBoneDelta(b.get('FootL'), rq.get('FootL'), -kneeRad * 0.48, 0, 0);
      this.rotateGlbBoneDelta(b.get('UpperLegR'), rq.get('UpperLegR'), -kneeRad * 0.65, 0, -0.04);
      this.rotateGlbBoneDelta(b.get('LowerLegR'), rq.get('LowerLegR'), kneeRad * 1.15, 0, 0);
      this.rotateGlbBoneDelta(b.get('FootR'), rq.get('FootR'), -kneeRad * 0.48, 0, 0);

      // Dynamically ground lowest foot so knee flex / hip twist never makes the golfer float above grass!
      rig.root.position.y = rig.baseRootY;
      this.glbHolder.updateMatrixWorld(true);
      const liveFL = new THREE.Vector3();
      const liveFR = new THREE.Vector3();
      b.get('FootL')?.getWorldPosition(liveFL);
      b.get('FootR')?.getWorldPosition(liveFR);
      this.glbHolder.worldToLocal(liveFL);
      this.glbHolder.worldToLocal(liveFR);
      const liveMinFootY = Math.min(liveFL.y, liveFR.y);
      rig.root.position.y = rig.baseRootY - (liveMinFootY - rig.restMinFootY);
      this.glbHolder.updateMatrixWorld(true);

      // Orient club mount cleanly from body-space grip point & circular-plane shaft direction
      const shaftVec = pose.clubDir.clone();
      if (faceRad !== 0) {
        shaftVec.applyAxisAngle(new THREE.Vector3(0, 1, 0), faceRad * 0.28);
      }
      rig.clubMount.position.copy(pose.gripPos);
      rig.clubMount.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), shaftVec);

      // Use the swing plane normal so the hands do not flip as the shaft passes horizontal.
      const planeNormal = new THREE.Vector3(0, isPutter ? 0.44 : 0.56, 0.83).normalize();
      const sideAxis = planeNormal.cross(shaftVec).normalize();
      const around = shaftVec.clone().cross(sideAxis).normalize();
      const thickPalms = this.config.preset === 'blender-stylized' || this.config.preset === 'universal-base';
      const palmClearance = (thickPalms ? 0.030 : 0.023) + (isPutter ? 0.002 : 0);

      const handPose = (side: string, axialOffset: number, palmAngle: number, palmSide: number) => {
        const radial = sideAxis.clone().applyAxisAngle(shaftVec, palmAngle).multiplyScalar(palmSide);
        const fingers = around.clone().applyAxisAngle(shaftVec, palmAngle)
          .addScaledVector(shaftVec, isPutter ? 0.15 : 0.35).normalize();
        const width = shaftVec.clone().addScaledVector(fingers, -shaftVec.dot(fingers)).normalize();
        const normal = width.clone().cross(fingers).normalize();
        const orientation = new THREE.Quaternion().setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(width, fingers, normal)
        );
        const frame = this.handFrames.get(side);
        if (frame) orientation.multiply(frame.rotation.clone().invert());
        const offset = frame
          ? frame.grip.clone().applyQuaternion(orientation)
          : fingers.clone().multiplyScalar(0.055);
        const wrist = pose.gripPos.clone().addScaledVector(shaftVec, axialOffset)
          .addScaledVector(radial, palmClearance).sub(offset);
        return { wrist, orientation };
      };
      const lead = handPose('L', 0.051, 0.73, 1);
      const trail = handPose('R', isPutter ? 0.126 : 0.115, -0.75, -1);

      // Allow the shoulders to follow the hands. Beyond that range move the
      // entire handle, never either hand independently of the shaft.
      const limits = [];
      const shoulderTravel = 0.045;
      const bodyPoint = (bone: THREE.Bone) =>
        this.glbHolder.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
      for (const [side, target] of [['L', lead], ['R', trail]] as const) {
        const upper = b.get('UpperArm' + side);
        const lower = b.get('LowerArm' + side);
        const hand = b.get('Hand' + side);
        if (!upper || !lower || !hand) continue;
        const shoulder = bodyPoint(upper);
        const elbow = bodyPoint(lower);
        const reach = shoulder.distanceTo(elbow) + elbow.distanceTo(bodyPoint(hand)) - 0.004;
        limits.push({ upper, shoulder, reach, wrist: target.wrist });
      }
      const delta = new THREE.Vector3();
      for (let pass = 0; pass < 3; pass++) {
        for (const { shoulder, reach, wrist } of limits) {
          delta.subVectors(shoulder, wrist);
          const excess = delta.length() - reach - shoulderTravel;
          if (excess <= 0) continue;
          delta.setLength(excess);
          rig.clubMount.position.add(delta);
          lead.wrist.add(delta);
          trail.wrist.add(delta);
        }
      }
      // Fit the visible shaft to the original hosel at address and impact.
      // Keep the head's orientation, clubface and shot physics independent of arm reach.
      if (this.shaftVisual) {
        const { shaft, head, length } = this.shaftVisual;
        const lock = isPutter ? 1 : 1 - THREE.MathUtils.smoothstep(Math.abs(phase - 0.07), 0.1, 0.35);
        const end = delta.subVectors(pose.gripPos, rig.clubMount.position)
          .applyQuaternion(rig.clubMount.quaternion.clone().invert()).multiplyScalar(lock);
        end.y -= length;
        head.position.copy(end);
        shaft.position.copy(end).multiplyScalar(0.5);
        shaft.scale.y = end.length() / length;
        shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), end.normalize());
      }
      for (const { upper, shoulder, reach, wrist } of limits) {
        delta.subVectors(wrist, shoulder);
        const shift = delta.length() - reach;
        if (shift <= 0 || !upper.parent) continue;
        shoulder.add(delta.setLength(Math.min(shift, shoulderTravel)));
        upper.position.copy(upper.parent.worldToLocal(this.glbHolder.localToWorld(shoulder)));
      }

      // Phase-aware elbow poles keep lead arm extended through impact and trail elbow tucked
      const leftPole = new THREE.Vector3(0.45, -0.35 - Math.min(0.4, Math.max(0, -phase) * 0.3), -0.82);
      const rightPole = new THREE.Vector3(-0.48, -0.45 - Math.max(0, -phase) * 0.2, -0.78);

      this.solveGlbArmIK(
        b.get('UpperArmL'),
        b.get('LowerArmL'),
        b.get('HandL'),
        lead.wrist,
        leftPole
      );
      this.solveGlbArmIK(
        b.get('UpperArmR'),
        b.get('LowerArmR'),
        b.get('HandR'),
        trail.wrist,
        rightPole
      );

      this.glbHolder.updateMatrixWorld(true);
      const bodyRotation = this.glbHolder.getWorldQuaternion(new THREE.Quaternion());
      for (const [name, poseHand] of [['HandL', lead], ['HandR', trail]] as const) {
        const hand = b.get(name);
        if (!hand?.parent) continue;
        const inverseParent = hand.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
        hand.quaternion.copy(inverseParent.multiply(bodyRotation).multiply(poseHand.orientation));
      }
      this.wrapGripFingers(rig);
      return;
    }

    // Fallback welded procedural skeleton driven by same biomechanics
    const hipYaw = THREE.MathUtils.degToRad(pose.hipYawDeg);
    const chestYaw = THREE.MathUtils.degToRad(pose.chestYawDeg);
    const leanRad = THREE.MathUtils.degToRad(pose.spineLeanDeg);

    this.fallbackBones.pelvis.rotation.set(0.05, hipYaw, 0);
    this.fallbackBones.spine.rotation.set(leanRad, chestYaw - hipYaw, 0);
    this.fallbackBones.neck.rotation.set(-leanRad * 0.45, THREE.MathUtils.degToRad(pose.headCounterYawDeg), 0);

    const kRad = THREE.MathUtils.degToRad(pose.kneeFlexDeg);
    this.fallbackBones.hipL.rotation.set(-kRad * 0.7, 0.04, 0.05);
    this.fallbackBones.kneeL.rotation.set(kRad * 1.15, 0, 0);
    this.fallbackBones.hipR.rotation.set(-kRad * 0.7, -0.04, -0.05);
    this.fallbackBones.kneeR.rotation.set(kRad * 1.15, 0, 0);

    // Map body-space grip into spine local space for fallback skeleton
    const spineQuatInv = this.fallbackBones.pelvis.quaternion
      .clone()
      .multiply(this.fallbackBones.spine.quaternion)
      .invert();
    const localGrip = pose.gripPos
      .clone()
      .sub(new THREE.Vector3(0, 0.93, 0))
      .applyQuaternion(spineQuatInv);
    const localShaft = pose.clubDir.clone().applyQuaternion(spineQuatInv).normalize();

    this.fallbackClubAxis.position.copy(localGrip);
    this.fallbackClubAxis.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), localShaft);

    const [leftGrip, rightGrip] = this.fallbackWrists.map(w =>
      w.clone().applyQuaternion(this.fallbackClubAxis.quaternion).add(localGrip)
    );

    const solveFallbackArm = (shB: THREE.Bone, elB: THREE.Bone, axisX: number, shPos: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3) => {
      const l1 = this.fallbackAnchors.upperArmLen;
      const l2 = this.fallbackAnchors.forearmLen;
      const diff = target.clone().sub(shPos);
      const d = Math.max(Math.abs(l1 - l2) + 0.02, Math.min(l1 + l2 - 0.012, diff.length()));
      const dir = diff.lengthSq() > 1e-6 ? diff.normalize() : new THREE.Vector3(0, -1, 0);
      const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
      const h = l1 * Math.sqrt(Math.max(0, 1 - cosA * cosA));
      const ortho = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
      const elbow = shPos.clone().addScaledVector(dir, l1 * cosA).addScaledVector(ortho, h);
      const wrist = shPos.clone().addScaledVector(dir, d);

      const bindDir = new THREE.Vector3(axisX, 0, 0);
      const qU = new THREE.Quaternion().setFromUnitVectors(bindDir, elbow.clone().sub(shPos).normalize());
      shB.quaternion.copy(qU);
      const fLocal = wrist.clone().sub(elbow).normalize().applyQuaternion(qU.clone().invert());
      elB.quaternion.setFromUnitVectors(bindDir, fLocal);
    };

    solveFallbackArm(this.fallbackBones.shoulderL, this.fallbackBones.elbowL, 1, this.fallbackAnchors.shoulderL, leftGrip, new THREE.Vector3(0.5, -0.2, -0.8));
    solveFallbackArm(this.fallbackBones.shoulderR, this.fallbackBones.elbowR, -1, this.fallbackAnchors.shoulderR, rightGrip, new THREE.Vector3(-0.5, -0.2, -0.8));
  }
}
