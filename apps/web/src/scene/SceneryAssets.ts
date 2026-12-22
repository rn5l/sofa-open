import * as THREE from 'three';
import type { GameQuality } from '@golf2/golf-core';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { StylePackDefinition, TreePackStyle } from '../packs/stylePacks';

export interface TreeBuildOptions {
  quality?: GameQuality;
  isBackdrop?: boolean;
}

export interface TreeInstanceInput {
  x: number;
  z: number;
  y: number;
  height: number;
  seed: number;
  kind: 'broadleaf' | 'pine' | 'poplar' | 'cypress' | 'bush';
}

interface ExtractedTreeModel {
  trunkGeo: THREE.BufferGeometry | null;
  leafGeo: THREE.BufferGeometry | null;
}

const treeGlbLoader = new GLTFLoader();
const treeGlbPromises = new Map<string, Promise<ExtractedTreeModel | null>>();
const treeGlbCache = new Map<string, ExtractedTreeModel>();

function seeded(seed: number): () => number {
  let s = (Math.floor(seed * 9973) + 1337) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/** Merge several indexed or non-indexed geometries into one non-indexed geometry. */
function mergeBufferGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const hasColors = nonIndexed.every((g) => Boolean(g.attributes.color));
  const colors = hasColors ? new Float32Array(totalVerts * 3) : null;

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const col = g.attributes.color;
    positions.set(pos.array as Float32Array, offset * 3);
    if (norm) normals.set(norm.array as Float32Array, offset * 3);
    if (uv) uvs.set(uv.array as Float32Array, offset * 2);
    if (colors && col) colors.set(col.array as Float32Array, offset * 3);
    offset += pos.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) {
    out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return out;
}

/** Colors vertices smoothly from bottom shade color to top highlight color. */
function colorizeVertical(
  geo: THREE.BufferGeometry,
  bottomHex: string,
  topHex: string,
  minY: number,
  maxY: number,
  mul = 1.0
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const cBot = new THREE.Color(bottomHex).multiplyScalar(mul);
  const cTop = new THREE.Color(topHex).multiplyScalar(mul);
  const cTmp = new THREE.Color();
  const span = Math.max(0.01, maxY - minY);

  for (let i = 0; i < count; i++) {
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, (y - minY) / span));
    cTmp.copy(cBot).lerp(cTop, Math.pow(t, 0.85));
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Extract clean single-group slice as non-indexed normalized geometry. */
function extractSliceGeo(
  src: THREE.BufferGeometry,
  worldMat: THREE.Matrix4,
  start: number,
  count: number
): THREE.BufferGeometry {
  const srcNonIdx = src.index ? src.toNonIndexed() : src;
  const posAttr = srcNonIdx.attributes.position as THREE.BufferAttribute;
  const normAttr = srcNonIdx.attributes.normal as THREE.BufferAttribute | undefined;
  const total = srcNonIdx.index ? srcNonIdx.index.count : posAttr.count;
  const actualCount = count === Infinity ? total - start : Math.min(count, total - start);

  const posOut = new Float32Array(actualCount * 3);
  const normOut = new Float32Array(actualCount * 3);
  const uvOut = new Float32Array(actualCount * 2);

  const normalMat = new THREE.Matrix3().getNormalMatrix(worldMat);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < actualCount; i++) {
    const idx = start + i;
    v.fromBufferAttribute(posAttr, idx).applyMatrix4(worldMat);
    posOut[i * 3] = v.x;
    posOut[i * 3 + 1] = v.y;
    posOut[i * 3 + 2] = v.z;

    if (normAttr) {
      n.fromBufferAttribute(normAttr, idx).applyMatrix3(normalMat).normalize();
    } else {
      n.set(0, 1, 0);
    }
    normOut[i * 3] = n.x;
    normOut[i * 3 + 1] = n.y;
    normOut[i * 3 + 2] = n.z;
  }

  if (srcNonIdx !== src) srcNonIdx.dispose();

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(posOut, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normOut, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvOut, 2));
  return out;
}

function loadTreeGlbCached(url: string): Promise<ExtractedTreeModel | null> {
  if (treeGlbCache.has(url)) return Promise.resolve(treeGlbCache.get(url)!);
  let pending = treeGlbPromises.get(url);
  if (!pending) {
    pending = new Promise<ExtractedTreeModel | null>((resolve) => {
      treeGlbLoader.load(
        url,
        (gltf) => {
          gltf.scene.updateMatrixWorld(true);
          const fullBox = new THREE.Box3().setFromObject(gltf.scene);
          const height = Math.max(0.05, fullBox.max.y - fullBox.min.y);
          const centerX = (fullBox.min.x + fullBox.max.x) * 0.5;
          const centerZ = (fullBox.min.z + fullBox.max.z) * 0.5;
          const normScale = 1.0 / height;

          const trunkGeos: THREE.BufferGeometry[] = [];
          const leafGeos: THREE.BufferGeometry[] = [];

          gltf.scene.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh || !mesh.geometry) return;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            const groups = mesh.geometry.groups.length > 0
              ? mesh.geometry.groups
              : [{ start: 0, count: Infinity, materialIndex: 0 }];

            const srcGeo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
            const totalVerts = srcGeo.attributes.position.count;

            for (const grp of groups) {
              const mat = mats[grp.materialIndex ?? 0];
              const mName = (mat?.name ?? '').toLowerCase();
              const isLeaf =
                mName.includes('green') ||
                mName.includes('leaf') ||
                mName.includes('leaves') ||
                mName.includes('foliage');

              const gCount = grp.count === Infinity ? totalVerts - grp.start : grp.count;
              const slice = extractSliceGeo(srcGeo, mesh.matrixWorld, grp.start, gCount);
              slice.translate(-centerX, -fullBox.min.y, -centerZ);
              slice.scale(normScale, normScale, normScale);
              if (isLeaf) leafGeos.push(slice);
              else trunkGeos.push(slice);
            }
            if (srcGeo !== mesh.geometry) srcGeo.dispose();
          });

          const model: ExtractedTreeModel = {
            trunkGeo: trunkGeos.length > 0 ? mergeBufferGeometries(trunkGeos) : null,
            leafGeo: leafGeos.length > 0 ? mergeBufferGeometries(leafGeos) : null
          };
          treeGlbCache.set(url, model);
          resolve(model);
        },
        undefined,
        () => resolve(null)
      );
    });
    treeGlbPromises.set(url, pending);
  }
  return pending;
}

/** Builds a lush multi-lobe low-poly stylized shrub/bush cluster normalized to unit height ~1m. */
function createBushGeo(bottomHex: string, topHex: string, lowPoly = false): THREE.BufferGeometry {
  const lobes = lowPoly
    ? [
        { x: -0.07, y: 0.42, z: 0.0, sx: 0.56, sy: 0.57, sz: 0.54 },
        { x: 0.34, y: 0.32, z: 0.14, sx: 0.44, sy: 0.36, sz: 0.44 },
        { x: -0.32, y: 0.34, z: -0.14, sx: 0.46, sy: 0.36, sz: 0.44 }
      ]
    : [
        { x: 0.0, y: 0.42, z: 0.0, sx: 0.62, sy: 0.46, sz: 0.62 },
        { x: 0.34, y: 0.32, z: 0.16, sx: 0.44, sy: 0.35, sz: 0.42 },
        { x: -0.32, y: 0.34, z: -0.14, sx: 0.46, sy: 0.36, sz: 0.44 },
        { x: 0.08, y: 0.30, z: -0.32, sx: 0.40, sy: 0.32, sz: 0.42 },
        { x: -0.14, y: 0.56, z: 0.14, sx: 0.38, sy: 0.32, sz: 0.38 }
      ];
  const geos: THREE.BufferGeometry[] = [];
  for (const l of lobes) {
    const g = new THREE.IcosahedronGeometry(1, lowPoly ? 0 : 1);
    g.scale(l.sx, l.sy, l.sz);
    g.translate(l.x, l.y, l.z);
    geos.push(g);
  }
  const merged = mergeBufferGeometries(geos);
  merged.computeVertexNormals();
  return colorizeVertical(merged, bottomHex, topHex, 0.0, 0.95);
}

/** Builds a splayed 3D tall wild-grass/sedge tuft geometry (~0.9m unit height) for deep rough OB areas. */
export function createDeepRoughTuftGeo(bottomHex: string, topHex: string, lowPoly = false): THREE.BufferGeometry {
  if (lowPoly) {
    const pos: number[] = [];
    const col: number[] = [];
    const cBot = new THREE.Color(bottomHex);
    const cTop = new THREE.Color(topHex);
    const blades = 5;
    for (let i = 0; i < blades; i++) {
      const a = (i / blades) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = -sa * 0.085;
      const pz = ca * 0.085;
      const ox = ca * 0.1;
      const oz = sa * 0.1;
      const h = 0.46 + (i % 3) * 0.16;
      const tipX = ox + ca * 0.22;
      const tipZ = oz + sa * 0.22;
      pos.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, tipX, h, tipZ);
      col.push(cBot.r, cBot.g, cBot.b, cBot.r, cBot.g, cBot.b, cTop.r, cTop.g, cTop.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }

  const blades = 7;
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + (i % 2) * 0.25;
    const tilt = 0.22 + (i % 3) * 0.11;
    const h = 0.68 + (i % 3) * 0.16;
    const g = new THREE.ConeGeometry(0.11, h, 4);
    g.translate(0, h * 0.5, 0);
    g.rotateZ(tilt);
    g.rotateY(a);
    g.translate(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
    geos.push(g);
  }
  const merged = mergeBufferGeometries(geos);
  merged.computeVertexNormals();
  return colorizeVertical(merged, bottomHex, topHex, 0.0, 0.95);
}

const PACK_TREE_URLS: Record<TreePackStyle, { pine: string[]; broadleaf: string[]; poplar: string[] }> = {
  // Replace leaning PineTree_3.glb with straight German conifers, oaks/beeches, and birches.
  'clubhouse-conifer': {
    pine: ['./assets/trees/PineTree_1.glb', './assets/trees/PineTree_2.glb'],
    broadleaf: ['./assets/trees/CommonTree_1.glb', './assets/trees/CommonTree_3.glb', './assets/trees/BirchTree_1.glb'],
    poplar: ['./assets/trees/BirchTree_1.glb', './assets/trees/CommonTree_3.glb']
  },
  'sunlit-lush': {
    pine: ['./assets/trees/PineTree_2.glb', './assets/trees/PineTree_1.glb'],
    broadleaf: ['./assets/trees/CommonTree_3.glb', './assets/trees/CommonTree_1.glb', './assets/trees/BirchTree_1.glb'],
    poplar: ['./assets/trees/BirchTree_1.glb', './assets/trees/CommonTree_3.glb']
  },
  'nordic-sculptural': {
    pine: ['./assets/trees/SimpleTree_2.glb'],
    broadleaf: ['./assets/trees/SimpleTree_1.glb'],
    poplar: ['./assets/trees/SimpleTree_3.glb']
  }
};

function normalizeTreeStyle(style: StylePackDefinition['sceneryStyle'] | string): TreePackStyle {
  if (style === 'clubhouse-pines' || style === 'clubhouse-conifer') return 'clubhouse-conifer';
  if (style === 'diorama-lush' || style === 'sunlit-lush') return 'sunlit-lush';
  return 'nordic-sculptural';
}

export function arePackTreesLoaded(
  theme: StylePackDefinition,
  quality: GameQuality = 'high'
): boolean {
  const style = normalizeTreeStyle(theme.sceneryStyle);
  if (quality === 'tv' || style === 'nordic-sculptural') return true;
  const spec = PACK_TREE_URLS[style];
  const all = [...spec.pine, ...spec.broadleaf, ...spec.poplar];
  return all.every((u) => treeGlbCache.has(u));
}

export async function preloadPackTreeAssets(
  theme: StylePackDefinition,
  quality: GameQuality = 'high'
): Promise<void> {
  const style = normalizeTreeStyle(theme.sceneryStyle);
  if (quality === 'tv' || style === 'nordic-sculptural') return;
  const spec = PACK_TREE_URLS[style];
  const uniqueUrls = Array.from(new Set([...spec.pine, ...spec.broadleaf, ...spec.poplar]));
  await Promise.all(uniqueUrls.map((u) => loadTreeGlbCached(u)));
}

// ---------- Procedural Architectural Nordic & Cold-Start Fallback Geometries ----------

function createNordicTrunkGeo(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.014, 0.026, 0.56, 7);
  g.translate(0, 0.28, 0);
  return g;
}

function createNordicCanopyGeo(kind: TreeInstanceInput['kind'], bottomHex: string, topHex: string): THREE.BufferGeometry {
  let g: THREE.BufferGeometry;
  if (kind === 'poplar') {
    g = new THREE.ConeGeometry(0.095, 0.66, 7, 1);
    g.translate(0, 0.58, 0);
  } else if (kind === 'pine') {
    g = new THREE.ConeGeometry(0.145, 0.56, 8, 1);
    g.translate(0, 0.56, 0);
  } else if (kind === 'cypress') {
    return createCypressCanopyGeo(bottomHex, topHex);
  } else {
    g = new THREE.DodecahedronGeometry(0.175, 0);
    g.scale(1.0, 1.25, 1.0);
    g.translate(0, 0.62, 0);
  }
  return colorizeVertical(g, bottomHex, topHex, 0.26, 0.94);
}

function createCypressTrunkGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Wind-swept leaning Monterey Cypress trunk + sculptural spreading limbs
  const base = new THREE.CylinderGeometry(0.03, 0.062, 0.34, 7);
  base.rotateZ(-0.14);
  base.translate(0.02, 0.16, 0);
  parts.push(base);

  const mid = new THREE.CylinderGeometry(0.022, 0.032, 0.34, 7);
  mid.rotateZ(-0.34);
  mid.translate(0.095, 0.44, 0.01);
  parts.push(mid);

  const limbL = new THREE.CylinderGeometry(0.011, 0.021, 0.34, 6);
  limbL.rotateZ(0.68);
  limbL.translate(-0.04, 0.56, 0.04);
  parts.push(limbL);

  const limbR = new THREE.CylinderGeometry(0.011, 0.02, 0.38, 6);
  limbR.rotateZ(-0.78);
  limbR.translate(0.21, 0.54, -0.02);
  parts.push(limbR);

  const limbF = new THREE.CylinderGeometry(0.009, 0.016, 0.24, 5);
  limbF.rotateX(0.58);
  limbF.translate(0.07, 0.58, 0.11);
  parts.push(limbF);
  return mergeBufferGeometries(parts);
}

function createCypressCanopyGeo(bottomHex: string, topHex: string): THREE.BufferGeometry {
  // Iconic layered flat bonsai-like Monterey Cypress foliage pads swept by ocean wind
  const pads: Array<[number, number, number, number, number, number]> = [
    [0.10, 0.72, 0.00, 0.31, 0.082, 0.24],
    [-0.16, 0.64, 0.07, 0.23, 0.070, 0.18],
    [0.32, 0.61, -0.04, 0.25, 0.072, 0.19],
    [0.02, 0.80, -0.03, 0.22, 0.068, 0.17],
    [0.10, 0.65, 0.19, 0.18, 0.058, 0.14],
    [-0.04, 0.60, -0.15, 0.17, 0.055, 0.14],
    [0.24, 0.70, 0.09, 0.16, 0.052, 0.13]
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (const [px, py, pz, sx, sy, sz] of pads) {
    const pad = new THREE.DodecahedronGeometry(1, 1);
    pad.scale(sx, sy, sz);
    pad.translate(px, py, pz);
    colorizeVertical(pad, bottomHex, topHex, 0.50, 0.88);
    parts.push(pad);
  }
  return mergeBufferGeometries(parts);
}

function createFallbackPineGeo(bottomHex: string, topHex: string): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const f = i / 3;
    const cone = new THREE.ConeGeometry(0.28 * (1 - f * 0.55) + 0.05, 0.28 - f * 0.06, 9, 1);
    cone.translate(0, 0.34 + f * 0.2, 0);
    colorizeVertical(cone, bottomHex, topHex, 0.2, 1.0);
    parts.push(cone);
  }
  return mergeBufferGeometries(parts);
}

function createFallbackBroadleafGeo(bottomHex: string, topHex: string): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.28, 1);
  g.translate(0, 0.62, 0);
  return colorizeVertical(g, bottomHex, topHex, 0.3, 0.95);
}

/** Vertex-stage spherical normal blending for rich sunlit canopy volume. */
function applyVertexSphericalNormals(mat: THREE.MeshStandardMaterial, blend = 0.55): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNormBlend = { value: blend };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uNormBlend;')
      .replace(
        '#include <beginnormal_vertex>',
        `
        #include <beginnormal_vertex>
        vec3 canopyRadial = normalize(position - vec3(0.0, 0.50, 0.0) + vec3(0.0001, 0.18, 0.0001));
        objectNormal = normalize(mix(objectNormal, canopyRadial, uNormBlend));
        `
      );
  };
}

/** Group world-space items into XZ grid tiles so Three.js frustum-culls off-screen clusters. */
function bucketBySpatialTile<T extends { x: number; z: number }>(items: T[], cellSize = 120): T[][] {
  if (items.length === 0) return [];
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const key = `${Math.floor(item.x / cellSize)}_${Math.floor(item.z / cellSize)}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(item);
  }
  return Array.from(buckets.values());
}

// One opaque, instanced mesh per species per spatial tile. Branches and crowns share the same transform.
function buildTvTrees(trees: TreeInstanceInput[], theme: StylePackDefinition, backdrop: boolean): THREE.Group {
  const group = new THREE.Group();
  if (trees.length === 0) return group;
  const p = theme.palette;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const geoByKind = new Map<TreeInstanceInput['kind'], THREE.BufferGeometry>();

  const getKindGeo = (kind: TreeInstanceInput['kind']): THREE.BufferGeometry => {
    const cached = geoByKind.get(kind);
    if (cached) return cached;
    const parts: THREE.BufferGeometry[] = [];
    const conifer = kind === 'pine' || kind === 'cypress';
    const bottom = conifer ? p.pineBottom : p.treeBottom;
    const top = conifer ? p.pineTop : p.treeTop;
    const limb = (start: THREE.Vector3, end: THREE.Vector3, radius: number) => {
      const axis = end.clone().sub(start);
      const mid = start.clone().lerp(end, 0.5);
      const g = new THREE.CylinderGeometry(radius * 0.55, radius, axis.length(), backdrop ? 5 : 7, 1, true);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()));
      g.translate(mid.x, mid.y, mid.z);
      parts.push(colorizeVertical(g, p.trunk, p.trunk, 0, 1));
    };
    const crown = (x: number, y: number, z: number, w: number, h: number, d: number, light = 1) => {
      const g = new THREE.IcosahedronGeometry(1, backdrop ? 0 : 1);
      g.scale(w, h, d).translate(x, y, z);
      parts.push(colorizeVertical(g, bottom, top, y - h, y + h, light));
    };
    if (kind === 'bush') {
      parts.push(createBushGeo(bottom, top, true));
    } else {
      limb(new THREE.Vector3(0, -0.035, 0), new THREE.Vector3(0, 0.66, 0), 0.037);
      if (kind === 'pine') {
        for (let i = 0; i < 3; i++) {
          const g = new THREE.ConeGeometry(0.255 - i * 0.048, 0.41, backdrop ? 7 : 10);
          g.rotateY(i * 0.42).translate(0, 0.435 + i * 0.18, 0);
          parts.push(colorizeVertical(g, bottom, top, 0.22 + i * 0.18, 0.65 + i * 0.18, 0.8 + i * 0.12));
        }
      } else if (kind === 'poplar') {
        crown(0, 0.54, 0, 0.16, 0.32, 0.14, 0.84);
        crown(0.022, 0.74, 0, 0.126, 0.27, 0.118);
      } else {
        const flat = kind === 'cypress';
        for (let i = 0; i < 3; i++) {
          const angle = i * Math.PI * 2 / 3;
          const x = Math.cos(angle) * 0.185;
          const z = Math.sin(angle) * 0.185;
          const y = 0.56 + i * 0.042;
          limb(new THREE.Vector3(0, 0.32 + i * 0.04, 0), new THREE.Vector3(x, y, z), 0.021);
          crown(x, y, z, 0.215, flat ? 0.109 : 0.21, 0.20, 0.81 + i * 0.07);
        }
        crown(0, 0.735, 0, 0.27, flat ? 0.128 : 0.27, 0.245, 1.08);
      }
    }
    const merged = mergeBufferGeometries(parts);
    geoByKind.set(kind, merged);
    return merged;
  };

  for (const kind of ['broadleaf', 'pine', 'poplar', 'cypress', 'bush'] as const) {
    const speciesTrees = trees.filter((t) => t.kind === kind);
    if (!speciesTrees.length) continue;
    const sharedGeo = getKindGeo(kind);
    const tiles = bucketBySpatialTile(speciesTrees, 120);
    for (const list of tiles) {
      const mesh = new THREE.InstancedMesh(sharedGeo, material, list.length);
      mesh.castShadow = !backdrop;
      mesh.receiveShadow = false;
      mesh.frustumCulled = true;
      mesh.name = 'TV ' + kind;
      list.forEach((t, i) => {
        const rnd = seeded(t.seed * 41.7);
        const width = t.height * (kind === 'bush' ? 1.32 : 1) * (0.82 + rnd() * 0.35);
        dummy.position.set(t.x, t.y - 0.06, t.z);
        dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
        dummy.scale.set(width, t.height * (0.94 + rnd() * 0.12), width * (0.86 + rnd() * 0.24));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        const warmth = rnd() - 0.5;
        mesh.setColorAt(i, tint.setRGB(1 + warmth * 0.35, 1, 1 - warmth * 0.32).multiplyScalar(0.89 + rnd() * 0.22));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return group;
}

/**
 * Ultra-lightweight static 3D perimeter treeline merged into frustum-culled 160m tiles.
 * Solid from both ground and flyover angles with zero shadow cost (~16-20 tris/tree).
 */
export function buildDistantTreelineSilhouettes(
  trees: TreeInstanceInput[],
  theme: StylePackDefinition
): THREE.Group {
  const group = new THREE.Group();
  if (trees.length === 0) return group;
  const p = theme.palette;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });

  const buildTemplate = (kind: TreeInstanceInput['kind']): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [];
    const conifer = kind === 'pine' || kind === 'cypress';
    const bottom = conifer ? p.pineBottom : p.treeBottom;
    const top = conifer ? p.pineTop : p.treeTop;
    if (kind !== 'bush') {
      const trunk = new THREE.CylinderGeometry(0.03, 0.045, 0.42, 4, 1, true);
      trunk.translate(0, 0.2, 0);
      parts.push(colorizeVertical(trunk, p.trunk, p.trunk, 0, 1));
    }
    if (conifer) {
      const c1 = new THREE.ConeGeometry(0.27, 0.5, 4);
      c1.translate(0, 0.46, 0);
      parts.push(colorizeVertical(c1, bottom, top, 0.21, 0.71, 0.86));
      const c2 = new THREE.ConeGeometry(0.19, 0.44, 4);
      c2.rotateY(Math.PI / 4).translate(0, 0.74, 0);
      parts.push(colorizeVertical(c2, bottom, top, 0.52, 0.96, 1.05));
    } else if (kind === 'poplar') {
      const crown = new THREE.CylinderGeometry(0.04, 0.16, 0.42, 5, 1, true);
      crown.translate(0, 0.76, 0);
      parts.push(colorizeVertical(crown, bottom, top, 0.55, 0.97, 1.02));
      const low = new THREE.CylinderGeometry(0.16, 0.07, 0.34, 5, 1, true);
      low.translate(0, 0.38, 0);
      parts.push(colorizeVertical(low, bottom, top, 0.21, 0.55, 0.84));
    } else {
      const crown = new THREE.OctahedronGeometry(0.29, 0);
      crown.scale(1.05, kind === 'bush' ? 0.65 : 1.0, 1.05);
      crown.translate(0, kind === 'bush' ? 0.19 : 0.64, 0);
      parts.push(colorizeVertical(crown, bottom, top, kind === 'bush' ? 0 : 0.35, kind === 'bush' ? 0.38 : 0.93));
    }
    return mergeBufferGeometries(parts);
  };

  const templates = new Map<TreeInstanceInput['kind'], THREE.BufferGeometry>();
  const getTemplate = (kind: TreeInstanceInput['kind']): THREE.BufferGeometry => {
    let geo = templates.get(kind);
    if (!geo) {
      geo = buildTemplate(kind);
      templates.set(kind, geo);
    }
    return geo;
  };

  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();

  const tiles = bucketBySpatialTile(trees, 160);
  for (const list of tiles) {
    let totalVerts = 0;
    for (const t of list) {
      totalVerts += getTemplate(t.kind).attributes.position.count;
    }
    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const colors = new Float32Array(totalVerts * 3);
    let offset = 0;

    for (const t of list) {
      const tpl = getTemplate(t.kind);
      const srcPos = tpl.attributes.position as THREE.BufferAttribute;
      const srcNorm = tpl.attributes.normal as THREE.BufferAttribute;
      const srcCol = tpl.attributes.color as THREE.BufferAttribute;
      const count = srcPos.count;

      const rnd = seeded(t.seed * 41.7);
      const width = t.height * (t.kind === 'bush' ? 1.32 : 1) * (0.85 + rnd() * 0.3);
      pos.set(t.x, t.y - 0.1, t.z);
      quat.setFromAxisAngle(up, rnd() * Math.PI * 2);
      scl.set(width, t.height * (0.94 + rnd() * 0.12), width * (0.86 + rnd() * 0.24));
      mat.compose(pos, quat, scl);

      const warmth = rnd() - 0.5;
      tint.setRGB(1 + warmth * 0.3, 1, 1 - warmth * 0.28).multiplyScalar(0.88 + rnd() * 0.2);

      for (let i = 0; i < count; i++) {
        const dst = (offset + i) * 3;
        const x = srcPos.getX(i);
        const y = srcPos.getY(i);
        const z = srcPos.getZ(i);
        const e = mat.elements;
        positions[dst] = e[0] * x + e[4] * y + e[8] * z + e[12];
        positions[dst + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        positions[dst + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];

        const nx = srcNorm.getX(i);
        const ny = srcNorm.getY(i);
        const nz = srcNorm.getZ(i);
        const rnx = e[0] * nx + e[4] * ny + e[8] * nz;
        const rny = e[1] * nx + e[5] * ny + e[9] * nz;
        const rnz = e[2] * nx + e[6] * ny + e[10] * nz;
        const nLen = Math.hypot(rnx, rny, rnz) || 1;
        normals[dst] = rnx / nLen;
        normals[dst + 1] = rny / nLen;
        normals[dst + 2] = rnz / nLen;

        colors[dst] = srcCol.getX(i) * tint.r;
        colors[dst + 1] = srcCol.getY(i) * tint.g;
        colors[dst + 2] = srcCol.getZ(i) * tint.b;
      }
      offset += count;
    }

    const tileGeo = new THREE.BufferGeometry();
    tileGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    tileGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    tileGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    tileGeo.computeBoundingSphere();

    const mesh = new THREE.Mesh(tileGeo, material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    mesh.name = 'Distant Treeline Tile';
    group.add(mesh);
  }

  for (const geo of templates.values()) geo.dispose();
  return group;
}

/**
 * Builds instanced trees from locally bundled CC0 Quaternius `.glb` assets when cached
 * (falling back cleanly to lightweight procedural cones/icosahedra if still loading).
 */
export function buildThemedTreesGroup(
  trees: TreeInstanceInput[],
  theme: StylePackDefinition,
  opts: TreeBuildOptions = {}
): THREE.Group {
  const group = new THREE.Group();
  if (trees.length === 0) return group;

  const isTv = opts.quality === 'tv';
  const isMedium = opts.quality === 'medium';
  const isBackdrop = Boolean(opts.isBackdrop);
  const treeStyle = normalizeTreeStyle(theme.sceneryStyle);
  const isClubhouse = treeStyle === 'clubhouse-conifer';
  const isNordic = treeStyle === 'nordic-sculptural';

  if (isTv) return buildTvTrees(trees, theme, isBackdrop);

  const trunkMat: THREE.Material = isMedium
    ? new THREE.MeshLambertMaterial({ color: theme.palette.trunk })
    : new THREE.MeshStandardMaterial({
        color: theme.palette.trunk,
        roughness: isNordic ? 0.94 : 0.88
      });

  const makeLeafMat = (): THREE.Material => {
    if (isMedium) {
      return new THREE.MeshLambertMaterial({
        vertexColors: true,
        emissive: isClubhouse ? '#2e4019' : isNordic ? '#000000' : '#1b4717',
        emissiveIntensity: isClubhouse ? 0.2 : isNordic ? 0.0 : 0.08
      });
    }
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: isNordic ? 0.94 : 0.78,
      metalness: 0.0,
      emissive: isClubhouse ? '#2e4019' : isNordic ? '#000000' : '#1b4717',
      emissiveIntensity: isClubhouse ? 0.25 : isNordic ? 0.0 : 0.12
    });
    if (!isNordic) applyVertexSphericalNormals(mat, 0.52);
    return mat;
  };

  const leafMatBroad = makeLeafMat();
  const leafMatPine = makeLeafMat();
  const castTreeShadow = !isBackdrop;
  const receiveTreeShadow = !isMedium && !isBackdrop;

  const dummy = new THREE.Object3D();
  const cInstance = new THREE.Color();

  // Architectural faceted silhouettes for Nordic Minimal theme
  if (isNordic) {
    const trunkTrees = trees.filter((t) => t.kind !== 'bush');
    if (trunkTrees.length > 0) {
      const trunkGeo = createNordicTrunkGeo();
      for (const tile of bucketBySpatialTile(trunkTrees, 120)) {
        const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, tile.length);
        trunkMesh.castShadow = castTreeShadow;
        trunkMesh.receiveShadow = receiveTreeShadow;
        trunkMesh.frustumCulled = true;
        tile.forEach((t, idx) => {
          const rnd = seeded(t.seed * 41.7);
          const wScale = t.height * (0.9 + rnd() * 0.18);
          const hScale = t.height * (0.94 + rnd() * 0.12);
          dummy.position.set(t.x, t.y - 0.1, t.z);
          dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
          dummy.scale.set(wScale, hScale, wScale);
          dummy.updateMatrix();
          trunkMesh.setMatrixAt(idx, dummy.matrix);
        });
        trunkMesh.instanceMatrix.needsUpdate = true;
        trunkMesh.computeBoundingSphere();
        group.add(trunkMesh);
      }
    }

    const byKind: Record<TreeInstanceInput['kind'], TreeInstanceInput[]> = {
      broadleaf: [],
      pine: [],
      poplar: [],
      cypress: [],
      bush: []
    };
    trees.forEach((t) => byKind[t.kind].push(t));

    for (const kind of ['broadleaf', 'pine', 'poplar', 'cypress', 'bush'] as const) {
      const allOfKind = byKind[kind];
      if (allOfKind.length === 0) continue;
      const isPine = kind === 'pine' || kind === 'cypress';
      const geo =
        kind === 'bush'
          ? createBushGeo(theme.palette.treeBottom, theme.palette.treeTop)
          : createNordicCanopyGeo(
              kind,
              isPine ? theme.palette.pineBottom : theme.palette.treeBottom,
              isPine ? theme.palette.pineTop : theme.palette.treeTop
            );
      for (const list of bucketBySpatialTile(allOfKind, 120)) {
        const mesh = new THREE.InstancedMesh(geo, isPine ? leafMatPine : leafMatBroad, list.length);
        mesh.castShadow = castTreeShadow;
        mesh.receiveShadow = receiveTreeShadow;
        mesh.frustumCulled = true;
        list.forEach((t, idx) => {
          const rnd = seeded(t.seed * 41.7);
          const wScale = t.height * (0.9 + rnd() * 0.18);
          const hScale = t.height * (0.94 + rnd() * 0.12);
          dummy.position.set(t.x, t.y - 0.1, t.z);
          dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
          dummy.scale.set(wScale, hScale, wScale);
          dummy.updateMatrix();
          mesh.setMatrixAt(idx, dummy.matrix);
          const tint = 0.94 + rnd() * 0.1;
          const warmth = rnd() - 0.5;
          cInstance.setRGB(tint * (1 + warmth * 0.32), tint, tint * (1 - warmth * 0.28));
          mesh.setColorAt(idx, cInstance);
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
    }
    return group;
  }

  const spec = PACK_TREE_URLS[treeStyle];

  // Lush low-poly bushes/shrubs (rendered across all themes & packs without external GLB)
  const bushes = trees.filter((t) => t.kind === 'bush');
  if (bushes.length > 0) {
    const bushGeo = createBushGeo(theme.palette.treeBottom, theme.palette.treeTop);
    for (const tile of bucketBySpatialTile(bushes, 120)) {
      const bushMesh = new THREE.InstancedMesh(bushGeo, leafMatBroad, tile.length);
      bushMesh.castShadow = castTreeShadow;
      bushMesh.receiveShadow = receiveTreeShadow;
      bushMesh.frustumCulled = true;
      tile.forEach((t, idx) => {
        const rnd = seeded(t.seed * 29.3);
        const wScale = t.height * (1.15 + rnd() * 0.45);
        const hScale = t.height * (0.85 + rnd() * 0.28);
        dummy.position.set(t.x, t.y - 0.06, t.z);
        dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
        dummy.scale.set(wScale, hScale, wScale);
        dummy.updateMatrix();
        bushMesh.setMatrixAt(idx, dummy.matrix);
        const tint = 0.85 + rnd() * 0.24;
        const warmth = rnd() - 0.5;
        cInstance.setRGB(tint * (1 + warmth * 0.32), tint, tint * (1 - warmth * 0.28));
        bushMesh.setColorAt(idx, cInstance);
      });
      bushMesh.instanceMatrix.needsUpdate = true;
      if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
      bushMesh.computeBoundingSphere();
      group.add(bushMesh);
    }
  }

  // Sculptural coastal Monterey Cypress (wind-swept procedural mesh across every non-Nordic pack)
  const cypressTrees = trees.filter((t) => t.kind === 'cypress');
  if (cypressTrees.length > 0) {
    const cyTrunkGeo = createCypressTrunkGeo();
    const cyLeafGeo = createCypressCanopyGeo(theme.palette.pineBottom, theme.palette.pineTop);
    for (const tile of bucketBySpatialTile(cypressTrees, 120)) {
      const cyTrunks = new THREE.InstancedMesh(cyTrunkGeo, trunkMat, tile.length);
      const cyLeaves = new THREE.InstancedMesh(cyLeafGeo, leafMatPine, tile.length);
      cyTrunks.castShadow = castTreeShadow;
      cyLeaves.castShadow = castTreeShadow;
      cyLeaves.receiveShadow = receiveTreeShadow;
      cyTrunks.frustumCulled = true;
      cyLeaves.frustumCulled = true;
      tile.forEach((t, idx) => {
        const rnd = seeded(t.seed * 37.1);
        const wScale = t.height * (0.92 + rnd() * 0.22);
        const hScale = t.height * (0.88 + rnd() * 0.18);
        dummy.position.set(t.x, t.y - 0.12, t.z);
        dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
        dummy.scale.set(wScale, hScale, wScale);
        dummy.updateMatrix();
        cyTrunks.setMatrixAt(idx, dummy.matrix);
        cyLeaves.setMatrixAt(idx, dummy.matrix);
        const tint = 0.88 + rnd() * 0.22;
        const warmth = rnd() - 0.5;
        cInstance.setRGB(tint * (1 + warmth * 0.32), tint, tint * (1 - warmth * 0.28));
        cyLeaves.setColorAt(idx, cInstance);
      });
      cyTrunks.instanceMatrix.needsUpdate = true;
      cyLeaves.instanceMatrix.needsUpdate = true;
      if (cyLeaves.instanceColor) cyLeaves.instanceColor.needsUpdate = true;
      cyTrunks.computeBoundingSphere();
      cyLeaves.computeBoundingSphere();
      group.add(cyTrunks, cyLeaves);
    }
  }

  // Bucket standard trees by resolved GLB variant URL
  const byUrl = new Map<string, { list: TreeInstanceInput[]; kind: TreeInstanceInput['kind'] }>();
  const glbTrees = trees.filter((t) => t.kind !== 'cypress' && t.kind !== 'bush');
  for (const t of glbTrees) {
    const glbKind = t.kind as keyof typeof spec;
    const variants = spec[glbKind];
    const url = variants[Math.abs(Math.floor(t.seed)) % variants.length];
    let entry = byUrl.get(url);
    if (!entry) {
      entry = { list: [], kind: t.kind };
      byUrl.set(url, entry);
    }
    entry.list.push(t);
  }

  let anyMissingGlb = false;
  for (const [url, { list: allForUrl, kind }] of byUrl) {
    const extracted = treeGlbCache.get(url);
    if (!extracted || !extracted.leafGeo) {
      anyMissingGlb = true;
      continue;
    }

    // Clone geometry once per variant so vertical gradient vertexColors match this pack's palette cleanly
    const leafGeo = extracted.leafGeo.clone();
    const isPine = kind === 'pine';
    colorizeVertical(
      leafGeo,
      isPine ? theme.palette.pineBottom : theme.palette.treeBottom,
      isPine ? theme.palette.pineTop : theme.palette.treeTop,
      0.16,
      1.0
    );

    for (const list of bucketBySpatialTile(allForUrl, 120)) {
      if (extracted.trunkGeo) {
        const trunkMesh = new THREE.InstancedMesh(extracted.trunkGeo, trunkMat, list.length);
        trunkMesh.castShadow = castTreeShadow;
        trunkMesh.receiveShadow = receiveTreeShadow;
        trunkMesh.frustumCulled = true;
        list.forEach((t, idx) => {
          const rnd = seeded(t.seed * 41.7);
          const wScale = t.height * (kind === 'poplar' ? 0.78 : 0.95) * (0.9 + rnd() * 0.2);
          const hScale = t.height * (0.94 + rnd() * 0.14);
          dummy.position.set(t.x, t.y - 0.12, t.z);
          dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
          dummy.scale.set(wScale, hScale, wScale);
          dummy.updateMatrix();
          trunkMesh.setMatrixAt(idx, dummy.matrix);
        });
        trunkMesh.instanceMatrix.needsUpdate = true;
        trunkMesh.computeBoundingSphere();
        group.add(trunkMesh);
      }

      const leafMesh = new THREE.InstancedMesh(leafGeo, isPine ? leafMatPine : leafMatBroad, list.length);
      leafMesh.castShadow = castTreeShadow;
      leafMesh.receiveShadow = receiveTreeShadow;
      leafMesh.frustumCulled = true;
      list.forEach((t, idx) => {
        const rnd = seeded(t.seed * 41.7);
        const wScale = t.height * (kind === 'poplar' ? 0.78 : 0.95) * (0.9 + rnd() * 0.2);
        const hScale = t.height * (0.94 + rnd() * 0.14);
        dummy.position.set(t.x, t.y - 0.12, t.z);
        dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
        dummy.scale.set(wScale, hScale, wScale);
        dummy.updateMatrix();
        leafMesh.setMatrixAt(idx, dummy.matrix);
        const tint = isNordic ? 0.95 + rnd() * 0.08 : 0.9 + rnd() * 0.2;
        const warmth = rnd() - 0.5;
        cInstance.setRGB(tint * (1 + warmth * 0.32), tint, tint * (1 - warmth * 0.28));
        leafMesh.setColorAt(idx, cInstance);
      });
      leafMesh.instanceMatrix.needsUpdate = true;
      if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
      leafMesh.computeBoundingSphere();
      group.add(leafMesh);
    }
  }

  // Fallback for any tree whose GLB is still loading on very first frame
  if (anyMissingGlb) {
    const fallbackList = glbTrees.filter((t) => {
      const glbKind = t.kind as keyof typeof spec;
      const variants = spec[glbKind];
      const url = variants[Math.abs(Math.floor(t.seed)) % variants.length];
      return !treeGlbCache.has(url);
    });
    if (fallbackList.length > 0) {
      if (isMedium) {
        group.add(buildTvTrees(fallbackList, theme, isBackdrop));
      } else {
        const trunkGeo = new THREE.CylinderGeometry(0.025, 0.05, 0.4, 7);
        trunkGeo.translate(0, 0.2, 0);
        const tMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, fallbackList.length);
        const pGeo = createFallbackPineGeo(theme.palette.pineBottom, theme.palette.pineTop);
        const bGeo = createFallbackBroadleafGeo(theme.palette.treeBottom, theme.palette.treeTop);
        const pines = fallbackList.filter((t) => t.kind === 'pine');
        const broads = fallbackList.filter((t) => t.kind !== 'pine');

        fallbackList.forEach((t, idx) => {
          dummy.position.set(t.x, t.y - 0.12, t.z);
          dummy.rotation.set(0, t.seed % 6.28, 0);
          dummy.scale.setScalar(t.height);
          dummy.updateMatrix();
          tMesh.setMatrixAt(idx, dummy.matrix);
        });
        tMesh.instanceMatrix.needsUpdate = true;
        tMesh.computeBoundingSphere();
        group.add(tMesh);

        const addFallbackCanopy = (arr: TreeInstanceInput[], geo: THREE.BufferGeometry, mat: THREE.Material) => {
          if (arr.length === 0) return;
          const m = new THREE.InstancedMesh(geo, mat, arr.length);
          arr.forEach((t, idx) => {
            dummy.position.set(t.x, t.y - 0.12, t.z);
            dummy.rotation.set(0, t.seed % 6.28, 0);
            dummy.scale.setScalar(t.height);
            dummy.updateMatrix();
            m.setMatrixAt(idx, dummy.matrix);
          });
          m.instanceMatrix.needsUpdate = true;
          m.computeBoundingSphere();
          group.add(m);
        };
        addFallbackCanopy(pines, pGeo, leafMatPine);
        addFallbackCanopy(broads, bGeo, leafMatBroad);
      }
    }
  }

  return group;
}

/**
 * Stylized layered cumulus clouds for Sunlit Resort.
 */
export function buildSkyCloudsGroup(
  theme: StylePackDefinition,
  centerX = 95,
  centerZ = 0,
  quality: GameQuality = 'high',
  minRadius = 580,
  baseElevation = 0
): THREE.Group {
  const group = new THREE.Group();
  if (!theme.lighting.clouds) return group;

  const mat = new THREE.MeshLambertMaterial({
    color: '#ffffff',
    emissive: '#eff8ff',
    emissiveIntensity: 0.55,
    fog: false
  });
  const sphere = new THREE.SphereGeometry(1, quality === 'high' ? 14 : 10, quality === 'high' ? 10 : 8);
  const rnd = seeded(5151);

  const count = 14;
  const puffs = [
    { ox: 0, oy: 4, oz: 0, rx: 28, ry: 16, rz: 12 },
    { ox: -22, oy: -1, oz: 2, rx: 20, ry: 12, rz: 10 },
    { ox: 23, oy: -2, oz: 2, rx: 21, ry: 12, rz: 10 },
    { ox: -10, oy: 9, oz: -2, rx: 17, ry: 13, rz: 10 },
    { ox: 12, oy: 7, oz: 1, rx: 16, ry: 12, rz: 10 }
  ];
  const mesh = new THREE.InstancedMesh(sphere, mat, count * puffs.length);
  mesh.frustumCulled = false;

  const cg = new THREE.Object3D();
  const puffObj = new THREE.Object3D();
  const worldMat = new THREE.Matrix4();
  let idx = 0;

  const radiusScale = Math.max(1, minRadius / 580);
  const radSpan = 160 * Math.min(1.5, radiusScale);
  const yScale = Math.min(1.65, radiusScale);
  const sizeScale = Math.min(1.5, 0.5 + 0.5 * radiusScale);

  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + (rnd() - 0.5) * 0.16;
    const rad = minRadius + rnd() * radSpan;
    const y = baseElevation + (52 + rnd() * 38) * yScale;
    const s = (1.15 + rnd() * 0.65) * sizeScale;

    cg.position.set(centerX + Math.cos(ang) * rad, y, centerZ + Math.sin(ang) * rad);
    cg.lookAt(centerX, y, centerZ);
    cg.updateMatrix();
    for (const p of puffs) {
      puffObj.position.set(p.ox * s, p.oy * s, p.oz * s);
      puffObj.scale.set(p.rx * s, p.ry * s, p.rz * s);
      puffObj.updateMatrix();
      worldMat.multiplyMatrices(cg.matrix, puffObj.matrix);
      mesh.setMatrixAt(idx++, worldMat);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  group.add(mesh);
  return group;
}
