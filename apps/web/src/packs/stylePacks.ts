import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AvatarPresetId } from '../avatar/GolferAvatar';

export type StylePackId = 'golden-hour' | 'sunlit' | 'nordic';
export type CourseThemeId = StylePackId;
export type HudThemeId = 'clubhouse' | 'sunlit' | 'nordic';
export type TeePlatformStyle = 'turf-terrace' | 'sunlit-mound' | 'concrete-plinth';
export type WaterPackStyle = 'mirror-reflector' | 'turquoise-sparkle';
export type TreePackStyle = 'clubhouse-conifer' | 'sunlit-lush' | 'nordic-sculptural';
export type SceneryStyle = TreePackStyle | 'clubhouse-pines' | 'diorama-lush' | 'minimal-faceted';
export type MinimapLayout = 'landscape' | 'portrait';

export interface MinimapStyleConfig {
  layout: MinimapLayout;
  /** Compact frameless floating outline/card vs rounded cutout */
  lineArtOnly?: boolean;
  bg: string;
  border: string;
  rough: string;
  fairway: string;
  green: string;
  bunker: string;
  water: string;
  line: string;
  pin: string;
  strokeOutline?: string;
}

export interface ShotArcStyleConfig {
  color: string;
  opacity: number;
  baseWidth: number;
  ringColor: string;
  ringGlow: boolean;
}

export interface StylePackPalette {
  rough: string;
  roughAccent: string;
  fairwayA: string;
  fairwayB: string;
  greenA: string;
  greenB: string;
  tee: string;
  bunker: string;
  bunkerEdge: string;
  water: string;
  waterShallow: string;
  sandTrack: string;
  rail: string;
  clubhouseWall: string;
  clubhouseRoof: string;
  trunk: string;
  treeTop: string;
  treeBottom: string;
  pineTop: string;
  pineBottom: string;
  aimRibbon: string;
  targetRing: string;
  trail: string;
  flag: string;
  teePlatformSide: string;
  teePlatformTop: string;
}

export interface StylePackLighting {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  fogDensity?: number;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  exposure: number;
  clouds: boolean;
  sunDiscColor: string;
  horizonWarmth: number;
  azimuthDeg: number;
}

export interface OptionalPackAssets {
  pineGlb?: string;
  broadleafGlb?: string;
  clubhouseGlb?: string;
  golferGlb?: string;
  treeTextureUrl?: string;
  terrainDetailUrl?: string;
}

export interface StylePackDefinition {
  id: StylePackId;
  name: string;
  subtitle: string;
  defaultHud: HudThemeId;
  defaultAvatarPreset: AvatarPresetId;
  sceneryStyle: TreePackStyle;
  teePlatform: TeePlatformStyle;
  waterStyle: WaterPackStyle;
  terrainNormalStrength: number;
  terrainRoughnessBase: number;
  palette: StylePackPalette;
  lighting: StylePackLighting;
  shotArc: ShotArcStyleConfig;
  minimap: MinimapStyleConfig;
  optionalAssets?: OptionalPackAssets;
}

export type ThemeDefinition = StylePackDefinition;

export const STYLE_PACKS: Record<StylePackId, StylePackDefinition> = {
  'golden-hour': {
    id: 'golden-hour',
    name: 'Golden-Hour Clubhouse',
    subtitle: 'Warm dusk broadcast sun, mowed stripes, dark pine silhouettes & mirror pond',
    defaultHud: 'clubhouse',
    defaultAvatarPreset: 'switch-clean',
    sceneryStyle: 'clubhouse-conifer',
    teePlatform: 'turf-terrace',
    waterStyle: 'mirror-reflector',
    terrainNormalStrength: 0.065,
    terrainRoughnessBase: 0.84,
    palette: {
      rough: '#385626',
      roughAccent: '#2e471e',
      fairwayA: '#547f2e',
      fairwayB: '#629036',
      greenA: '#6b943c',
      greenB: '#77a243',
      tee: '#5e8834',
      bunker: '#e0b975',
      bunkerEdge: '#a27e46',
      water: '#9aa793',
      waterShallow: '#485942',
      sandTrack: '#ccb892',
      rail: '#f1eee4',
      clubhouseWall: '#ede5d4',
      clubhouseRoof: '#4a3d33',
      trunk: '#4d3a28',
      treeTop: '#7c9744',
      treeBottom: '#344a22',
      pineTop: '#6d883a',
      pineBottom: '#2d401e',
      aimRibbon: '#e2eb76',
      targetRing: '#e2eb76',
      trail: '#f0e28c',
      flag: '#f4efe2',
      teePlatformSide: '#4a5f2a',
      teePlatformTop: '#648535'
    },
    lighting: {
      skyTop: '#7e9bb3',
      skyMid: '#dfcca2',
      skyHorizon: '#f2dba6',
      fogColor: '#ebd7aa',
      fogNear: 185,
      fogFar: 1050,
      fogDensity: 0.00145,
      sunColor: '#ffd68a',
      sunIntensity: 2.65,
      sunPos: [250, 108, -110],
      hemiSky: '#f8e3ba',
      hemiGround: '#4a5c2c',
      hemiIntensity: 1.2,
      exposure: 1.08,
      clouds: false,
      sunDiscColor: '#fff2cf',
      horizonWarmth: 0.92,
      azimuthDeg: 58
    },
    shotArc: {
      color: '#e2eb76',
      opacity: 0.72,
      baseWidth: 0.44,
      ringColor: '#e2eb76',
      ringGlow: false
    },
    minimap: {
      layout: 'landscape',
      bg: 'rgba(20, 32, 22, 0.72)',
      border: 'rgba(182, 214, 78, 0.34)',
      rough: '#233621',
      fairway: '#5f8433',
      green: '#8bc34a',
      bunker: '#d9b574',
      water: '#243a40',
      line: '#edf5a8',
      pin: '#ffffff'
    },
    optionalAssets: {
      pineGlb: './assets/trees/PineTree_1.glb',
      broadleafGlb: './assets/trees/CommonTree_1.glb',
      golferGlb: './assets/characters/Casual.glb'
    }
  },
  sunlit: {
    id: 'sunlit',
    name: 'Sunlit Resort',
    subtitle: 'Crisp blue skies, lush sculpted oaks, turquoise water & athletic resort UI',
    defaultHud: 'sunlit',
    defaultAvatarPreset: 'tour',
    sceneryStyle: 'sunlit-lush',
    teePlatform: 'sunlit-mound',
    waterStyle: 'turquoise-sparkle',
    terrainNormalStrength: 0.05,
    terrainRoughnessBase: 0.88,
    palette: {
      rough: '#569c39',
      roughAccent: '#48882e',
      fairwayA: '#7bc44c',
      fairwayB: '#85cf54',
      greenA: '#8ed85c',
      greenB: '#98e066',
      tee: '#83cc52',
      bunker: '#f0dfa9',
      bunkerEdge: '#d9c484',
      water: '#259fd1',
      waterShallow: '#6bd8ee',
      sandTrack: '#e3d7be',
      rail: '#ffffff',
      clubhouseWall: '#f7f8fa',
      clubhouseRoof: '#4a647a',
      trunk: '#6e492e',
      treeTop: '#6ec748',
      treeBottom: '#2d7a2c',
      pineTop: '#4da843',
      pineBottom: '#236629',
      aimRibbon: '#ffe04b',
      targetRing: '#3ce6ff',
      trail: '#fff4a3',
      flag: '#e13b35',
      teePlatformSide: '#4a8c32',
      teePlatformTop: '#83cc52'
    },
    lighting: {
      skyTop: '#2a7dd8',
      skyMid: '#7dc6f5',
      skyHorizon: '#d8f0ff',
      fogColor: '#bfe3fb',
      fogNear: 250,
      fogFar: 1120,
      sunColor: '#fff9ea',
      sunIntensity: 2.25,
      sunPos: [185, 270, 150],
      hemiSky: '#a8dcff',
      hemiGround: '#548e37',
      hemiIntensity: 1.18,
      exposure: 1.05,
      clouds: true,
      sunDiscColor: '#ffffff',
      horizonWarmth: 0.12,
      azimuthDeg: 35
    },
    shotArc: {
      color: '#ffdd47',
      opacity: 0.78,
      baseWidth: 0.56,
      ringColor: '#38e8ff',
      ringGlow: true
    },
    minimap: {
      layout: 'portrait',
      bg: 'transparent',
      border: '#ffffff',
      rough: '#428735',
      fairway: '#7dc94c',
      green: '#9fe366',
      bunker: '#f2e0aa',
      water: '#3bb5e5',
      line: '#ffe04b',
      pin: '#e13b35',
      strokeOutline: 'rgba(255, 255, 255, 0.94)'
    },
    optionalAssets: {
      pineGlb: './assets/trees/PineTree_2.glb',
      broadleafGlb: './assets/trees/CommonTree_3.glb',
      golferGlb: './assets/characters/Beach.glb'
    }
  },
  nordic: {
    id: 'nordic',
    name: 'Nordic Architectural Minimal',
    subtitle: 'Architectural sage greens, grass tees, matte trees & frosted silhouette',
    defaultHud: 'nordic',
    defaultAvatarPreset: 'minimal-silhouette',
    sceneryStyle: 'nordic-sculptural',
    teePlatform: 'turf-terrace',
    waterStyle: 'mirror-reflector',
    terrainNormalStrength: 0.025,
    terrainRoughnessBase: 0.94,
    palette: {
      rough: '#7d9379',
      roughAccent: '#738970',
      fairwayA: '#9eb295',
      fairwayB: '#a6ba9d',
      greenA: '#b4c6a9',
      greenB: '#bccdb2',
      tee: '#a8bba0',
      bunker: '#f4efe6',
      bunkerEdge: '#dad5cb',
      water: '#92a3b0',
      waterShallow: '#7c8d9b',
      sandTrack: '#e4e0d8',
      rail: '#f0efe9',
      clubhouseWall: '#efeee9',
      clubhouseRoof: '#8a9199',
      trunk: '#7a746a',
      treeTop: '#c4cdbb',
      treeBottom: '#7e8f7b',
      pineTop: '#b7c2b0',
      pineBottom: '#738470',
      aimRibbon: '#ffffff',
      targetRing: '#ffffff',
      trail: '#ffffff',
      flag: '#ffffff',
      teePlatformSide: '#869a81',
      teePlatformTop: '#a8bba0'
    },
    lighting: {
      skyTop: '#cad5df',
      skyMid: '#e6e4de',
      skyHorizon: '#f4dcd1',
      fogColor: '#e4e3de',
      fogNear: 205,
      fogFar: 980,
      sunColor: '#ffe7d9',
      sunIntensity: 1.85,
      sunPos: [215, 118, 90],
      hemiSky: '#ebeef2',
      hemiGround: '#758272',
      hemiIntensity: 1.26,
      exposure: 1.0,
      clouds: false,
      sunDiscColor: '#fff5ec',
      horizonWarmth: 0.42,
      azimuthDeg: 72
    },
    shotArc: {
      color: '#ffffff',
      opacity: 0.72,
      baseWidth: 0.48,
      ringColor: '#ffffff',
      ringGlow: false
    },
    minimap: {
      layout: 'landscape',
      lineArtOnly: true,
      bg: 'transparent',
      border: '#2c3a44',
      rough: 'transparent',
      fairway: 'rgba(44, 58, 68, 0.08)',
      green: 'rgba(44, 58, 68, 0.14)',
      bunker: 'transparent',
      water: 'rgba(44, 58, 68, 0.12)',
      line: '#2c3a44',
      pin: '#2c3a44'
    },
    optionalAssets: {
      pineGlb: './assets/trees/SimpleTree_2.glb',
      broadleafGlb: './assets/trees/SimpleTree_1.glb',
      golferGlb: './assets/characters/Casual.glb'
    }
  }
};

export function resolveStylePack(id?: string | null): StylePackDefinition {
  if (id === 'sunlit' || id === 'nordic' || id === 'golden-hour') {
    return STYLE_PACKS[id];
  }
  return STYLE_PACKS['golden-hour'];
}

const gltfLoader = new GLTFLoader();
const glbCache = new Map<string, Promise<THREE.Group | null>>();

/**
 * Drop-in optional `.glb` loader for exchangeable style-pack assets.
 * Returns a cloned scene group when an optional asset URL is provided and loads cleanly,
 * or `null` so procedural pack builders render smoothly as fallback.
 */
export async function loadPackGlbAsset(url?: string): Promise<THREE.Group | null> {
  if (!url) return null;
  let pending = glbCache.get(url);
  if (!pending) {
    pending = new Promise<THREE.Group | null>((resolve) => {
      gltfLoader.load(
        url,
        (gltf) => {
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });
          resolve(gltf.scene);
        },
        undefined,
        () => resolve(null)
      );
    });
    glbCache.set(url, pending);
  }
  const loaded = await pending;
  return loaded ? loaded.clone(true) : null;
}

export function createThemedSkyDomeTexture(theme: StylePackDefinition): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const l = theme.lighting;
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0.0, l.skyTop);
  grad.addColorStop(0.38, l.skyMid);
  grad.addColorStop(0.68, l.skyHorizon);
  grad.addColorStop(1.0, l.fogColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (l.horizonWarmth > 0.08) {
    const cx = canvas.width * (0.28 + (l.azimuthDeg / 360) * 0.44);
    const cy = canvas.height * 0.56;
    const rad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 240);
    rad.addColorStop(0.0, l.sunDiscColor);
    rad.addColorStop(0.28, `${l.skyHorizon}aa`);
    rad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.globalAlpha = Math.min(0.88, l.horizonWarmth * 0.72);
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createAtmosphericSkyMaterial(
  theme: StylePackDefinition,
  sunDirection: THREE.Vector3
): THREE.ShaderMaterial {
  const l = theme.lighting;
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDirection.clone().normalize() },
      uSkyTop: { value: new THREE.Color(l.skyTop) },
      uSkyMid: { value: new THREE.Color(l.skyMid) },
      uSkyHorizon: { value: new THREE.Color(l.skyHorizon) },
      uFogColor: { value: new THREE.Color(l.fogColor) },
      uSunColor: { value: new THREE.Color(l.sunDiscColor) },
      uHorizonWarmth: { value: l.horizonWarmth }
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyMid;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFogColor;
      uniform vec3 uSunColor;
      uniform float uHorizonWarmth;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float y = clamp(dir.y, -0.25, 1.0);
        vec3 base = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.28, max(0.0, y)));
        base = mix(base, uSkyTop, smoothstep(0.24, 0.85, max(0.0, y)));
        if (y < 0.0) {
          base = mix(uSkyHorizon, uFogColor, smoothstep(0.0, -0.22, y));
        }

        float sunAmt = max(0.0, dot(dir, uSunDir));
        float horizonMask = 1.0 - smoothstep(0.02, 0.56, abs(dir.y));
        float s2 = sunAmt * sunAmt;
        float bloom = s2 * s2 * s2 * 0.34 * uHorizonWarmth * (0.45 + 0.55 * horizonMask);
        float disc = smoothstep(0.9991, 0.99985, sunAmt) * (0.48 + 0.52 * uHorizonWarmth);
        float h1 = 1.0 - min(abs(dir.y), 1.0);
        float h2 = h1 * h1;
        float haze = h2 * h2 * 0.22 * uHorizonWarmth;

        vec3 col = base + uSunColor * (bloom + disc) + uSkyHorizon * haze;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}
