import type {
  AssetParamKey,
  CourseDefinition,
  SharedSurfaceZone,
  SharedZoneSurface,
  StructureEntity,
  TreeSpot
} from '../types/golf';

export type AssetCategory = 'area' | 'point' | 'linear';

export interface AssetParamDef {
  key: AssetParamKey;
  labelDe: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
}

export interface AssetTvBudget {
  maxDistM: number;
  gridSpacingTvM?: number;
  gridSpacingHighM?: number;
  maxInstancesTv?: number;
}

export interface AssetDefinition {
  id: string;
  labelDe: string;
  category: AssetCategory;
  groupDe: string;
  defaultSurface?: SharedZoneSurface;
  allowedSurfaces?: SharedZoneSurface[];
  params: AssetParamDef[];
  tvBudget: AssetTvBudget;
  /** Optional path for future Blender glTF/GLB overrides. */
  glbUrl?: string;
  /** Short German hint shown inside the editor inspector. */
  hintDe?: string;
  /** Optional backing field for legacy StructureEntity / TreeSpot serialization. */
  structureKind?: StructureEntity['kind'];
  treeKind?: NonNullable<TreeSpot['kind']>;
  /** Optional default colours for terrain-hugging field meshes. */
  fieldColors?: { base: string; stripe: string };
}

const SURFACE_LABELS_DE: Record<SharedZoneSurface, string> = {
  kulisse: 'Kulisse (rein optisch)',
  forest: 'Kulisse (Wald-Legacy)',
  fairway: 'Fairway (spielbar)',
  green: 'Grün (spielbar)',
  bunker: 'Bunker (Sand)',
  water: 'Wasserhindernis',
  driving_range: 'Driving Range',
  deep_rough: 'Deep Rough (Aus/Strafe)',
  ob: 'Aus (OB)'
};

export function getSurfaceLabelDe(surface: SharedZoneSurface): string {
  return SURFACE_LABELS_DE[surface] ?? surface;
}

const PARAM_DENSITY_AREA: AssetParamDef = {
  key: 'density',
  labelDe: 'Dichte',
  min: 0.25,
  max: 2.5,
  step: 0.05,
  defaultValue: 1,
  unit: '×'
};

const PARAM_HEIGHT_SCALE: AssetParamDef = {
  key: 'heightScale',
  labelDe: 'Höhe',
  min: 0.4,
  max: 2.2,
  step: 0.05,
  defaultValue: 1,
  unit: '×'
};

const PARAM_BLOOM_RATIO: AssetParamDef = {
  key: 'bloomRatio',
  labelDe: 'Blütenanteil',
  min: 0,
  max: 1,
  step: 0.02,
  defaultValue: 0.52
};

const PARAM_SCALE_POINT: AssetParamDef = {
  key: 'scale',
  labelDe: 'Skalierung',
  min: 0.35,
  max: 3.0,
  step: 0.05,
  defaultValue: 1,
  unit: '×'
};

const PARAM_YAW: AssetParamDef = {
  key: 'yaw',
  labelDe: 'Drehung',
  min: -180,
  max: 180,
  step: 1,
  defaultValue: 0,
  unit: '°'
};

const PARAM_WIDTH_PATH: AssetParamDef = {
  key: 'width',
  labelDe: 'Breite',
  min: 1,
  max: 20,
  step: 0.25,
  defaultValue: 3,
  unit: 'm'
};

const PARAM_DEPTH_WATER: AssetParamDef = {
  key: 'depth',
  labelDe: 'Tiefe',
  min: 0.15,
  max: 4,
  step: 0.05,
  defaultValue: 0.35,
  unit: 'm'
};

const VEG_SURFACES: SharedZoneSurface[] = ['kulisse', 'deep_rough', 'ob', 'forest'];

export const ASSET_REGISTRY: AssetDefinition[] = [
  // ---- AREA ASSETS ----
  {
    id: 'woodland_summer',
    labelDe: 'Laub-/Mischwald',
    category: 'area',
    groupDe: 'Vegetation',
    defaultSurface: 'kulisse',
    allowedSurfaces: VEG_SURFACES,
    params: [PARAM_DENSITY_AREA, PARAM_HEIGHT_SCALE],
    tvBudget: { maxDistM: 200, gridSpacingTvM: 9, gridSpacingHighM: 7 },
    hintDe: 'Geschlossener Sommerwald mit optimierter Krone im TV-Modus.'
  },
  {
    id: 'woodland_pine',
    labelDe: 'Kiefern- & Küstenwald',
    category: 'area',
    groupDe: 'Vegetation',
    defaultSurface: 'kulisse',
    allowedSurfaces: VEG_SURFACES,
    params: [PARAM_DENSITY_AREA, PARAM_HEIGHT_SCALE],
    tvBudget: { maxDistM: 220, gridSpacingTvM: 9, gridSpacingHighM: 7 },
    hintDe: 'Dichtere Küsten-/Kiefernbestände (z. B. Morsum Wäldchen).'
  },
  {
    id: 'shrub_hedge_coastal',
    labelDe: 'Küsten-Knick / Büsche',
    category: 'area',
    groupDe: 'Vegetation',
    defaultSurface: 'kulisse',
    allowedSurfaces: VEG_SURFACES,
    params: [PARAM_DENSITY_AREA, PARAM_HEIGHT_SCALE],
    tvBudget: { maxDistM: 260, gridSpacingTvM: 7.5, gridSpacingHighM: 5.2 },
    hintDe: 'Niedrige Küstenbüsche mit Fallback-Sampling für schmale Hecken.'
  },
  {
    id: 'shrub_hedge_hydrangea',
    labelDe: 'Küsten-Büsche mit Hortensien',
    category: 'area',
    groupDe: 'Vegetation',
    defaultSurface: 'kulisse',
    allowedSurfaces: VEG_SURFACES,
    params: [PARAM_DENSITY_AREA, PARAM_HEIGHT_SCALE, PARAM_BLOOM_RATIO],
    tvBudget: { maxDistM: 260, gridSpacingTvM: 7.5, gridSpacingHighM: 5.2 },
    hintDe: 'Grüne Küsten-Knick-Hecken mit pink/lila/weißen Hortensienblüten.'
  },
  {
    id: 'dune_fescue',
    labelDe: 'Dünen- & Fescue-Gras',
    category: 'area',
    groupDe: 'Vegetation',
    defaultSurface: 'deep_rough',
    allowedSurfaces: VEG_SURFACES,
    params: [PARAM_DENSITY_AREA, PARAM_HEIGHT_SCALE],
    tvBudget: { maxDistM: 150, maxInstancesTv: 40 },
    hintDe: 'Goldene Dünen-Grasbüschel (ohne gestreute Bodenblüten).'
  },
  {
    id: 'rough_tufts',
    labelDe: 'Deep-Rough-Grasbüschel',
    category: 'area',
    groupDe: 'Vegetation',
    defaultSurface: 'deep_rough',
    allowedSurfaces: VEG_SURFACES,
    params: [PARAM_DENSITY_AREA, PARAM_HEIGHT_SCALE],
    tvBudget: { maxDistM: 150, maxInstancesTv: 26 }
  },
  {
    id: 'field_grain',
    labelDe: 'Getreidefeld (gemäht)',
    category: 'area',
    groupDe: 'Felder & Küste',
    defaultSurface: 'kulisse',
    allowedSurfaces: ['kulisse', 'ob'],
    params: [{ key: 'seed', labelDe: 'Farbvariante', min: 0, max: 1, step: 1, defaultValue: 0 }],
    tvBudget: { maxDistM: 1200 },
    fieldColors: { base: '#b49e60', stripe: '#a38d52' },
    hintDe: 'Dem Gelände angepasstes 18-m-Raster ohne Flackern.'
  },
  {
    id: 'field_hay',
    labelDe: 'Heufeld (trocken)',
    category: 'area',
    groupDe: 'Felder & Küste',
    defaultSurface: 'kulisse',
    allowedSurfaces: ['kulisse', 'ob'],
    params: [],
    tvBudget: { maxDistM: 1200 },
    fieldColors: { base: '#8f814e', stripe: '#7f7244' }
  },
  {
    id: 'field_meadow',
    labelDe: 'Weide / Wiese',
    category: 'area',
    groupDe: 'Felder & Küste',
    defaultSurface: 'kulisse',
    allowedSurfaces: ['kulisse', 'ob'],
    params: [],
    tvBudget: { maxDistM: 1200 },
    fieldColors: { base: '#58693f', stripe: '#4e5e37' }
  },
  {
    id: 'field_marsh',
    labelDe: 'Salzwiese / Marsch',
    category: 'area',
    groupDe: 'Felder & Küste',
    defaultSurface: 'kulisse',
    allowedSurfaces: ['kulisse', 'ob'],
    params: [],
    tvBudget: { maxDistM: 1200 },
    fieldColors: { base: '#4a5c39', stripe: '#415132' }
  },
  {
    id: 'water_pond',
    labelDe: 'Teich / Wasserfläche',
    category: 'area',
    groupDe: 'Spielflächen',
    defaultSurface: 'water',
    allowedSurfaces: ['water'],
    params: [PARAM_DEPTH_WATER],
    tvBudget: { maxDistM: 1200 }
  },
  {
    id: 'play_surface',
    labelDe: 'Spielfläche (ohne Bewuchs)',
    category: 'area',
    groupDe: 'Spielflächen',
    defaultSurface: 'fairway',
    allowedSurfaces: ['fairway', 'green', 'bunker', 'driving_range', 'ob'],
    params: [],
    tvBudget: { maxDistM: 1200 }
  },

  // ---- POINT ASSETS: INDIVIDUAL TREES & SHRUBS ----
  {
    id: 'tree_deciduous',
    labelDe: 'Laubbaum (Einzel)',
    category: 'point',
    groupDe: 'Vegetation',
    treeKind: 'deciduous',
    params: [PARAM_SCALE_POINT],
    tvBudget: { maxDistM: 600 }
  },
  {
    id: 'tree_pine',
    labelDe: 'Kiefer (Einzel)',
    category: 'point',
    groupDe: 'Vegetation',
    treeKind: 'pine',
    params: [PARAM_SCALE_POINT],
    tvBudget: { maxDistM: 600 }
  },
  {
    id: 'tree_cypress',
    labelDe: 'Zypresse (Einzel)',
    category: 'point',
    groupDe: 'Vegetation',
    treeKind: 'cypress',
    params: [PARAM_SCALE_POINT],
    tvBudget: { maxDistM: 600 }
  },
  {
    id: 'tree_poplar',
    labelDe: 'Pappel (Einzel)',
    category: 'point',
    groupDe: 'Vegetation',
    treeKind: 'poplar',
    params: [PARAM_SCALE_POINT],
    tvBudget: { maxDistM: 600 }
  },
  {
    id: 'shrub_single',
    labelDe: 'Einzelbusch',
    category: 'point',
    groupDe: 'Vegetation',
    treeKind: 'bush',
    params: [PARAM_SCALE_POINT],
    tvBudget: { maxDistM: 400 }
  },

  // ---- POINT ASSETS: STRUCTURES ----
  {
    id: 'morsum_clubhouse',
    labelDe: 'Friesisches Reetdach-Clubhaus',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'morsum_clubhouse',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'norderney_clubhouse',
    labelDe: 'Norderney Clubhaus (Dünen)',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'norderney_clubhouse',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1600 }
  },
  {
    id: 'norderney_lighthouse',
    labelDe: 'Großer Norderneyer Leuchtturm',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'norderney_lighthouse',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 2800 }
  },
  {
    id: 'norderney_shelter',
    labelDe: 'Dünen-Schutzhütte (Norderney)',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'norderney_shelter',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1200 }
  },
  {
    id: 'dune_stairs',
    labelDe: 'Dünen-Holztreppe',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'dune_stairs',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 900 }
  },
  {
    id: 'caravan',
    labelDe: 'Wohnmobil / Mobilheim',
    category: 'point',
    groupDe: 'Sport & Deko',
    structureKind: 'caravan',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1400 }
  },
  {
    id: 'runway',
    labelDe: 'Flugplatz-Landebahn',
    category: 'point',
    groupDe: 'Sport & Deko',
    structureKind: 'runway',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 2200 }
  },
  {
    id: 'sylt_clubhouse',
    labelDe: 'Sylt Clubhaus',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'sylt_clubhouse',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'clubhouse',
    labelDe: 'Clubhaus (klassisch)',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'clubhouse',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'lodge',
    labelDe: 'Lodge',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'lodge',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'grandstand',
    labelDe: 'Tribüne',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'grandstand',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'abschlaghaus_arc',
    labelDe: 'Abschlaghaus (Bogen)',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'abschlaghaus_arc',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'pavilion',
    labelDe: 'Pavillon',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'pavilion',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'greenkeeper',
    labelDe: 'Greenkeeper-Halle',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'greenkeeper',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'sylt_shelter',
    labelDe: 'Schutzhütte (Sylt)',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'sylt_shelter',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1200 }
  },
  {
    id: 'sylt_hangar',
    labelDe: 'Hangar (Sylt)',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'sylt_hangar',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'lighthouse',
    labelDe: 'Leuchtturm',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'lighthouse',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 2500 }
  },
  {
    id: 'brick_bridge',
    labelDe: 'Backsteinbrücke',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'brick_bridge',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1200 }
  },
  {
    id: 'westerwinkel_castle',
    labelDe: 'Schloss Westerwinkel',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'westerwinkel_castle',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 2200 },
    hintDe: '4-Flügel-Wasserschloss mit Terrakotta-Dächern & Welschen Hauben.'
  },
  {
    id: 'westerwinkel_bailey',
    labelDe: 'Vorburg / Verwaltung',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'westerwinkel_bailey',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 2000 },
    hintDe: 'L-förmige Vorburg mit Torhaus, Schieferdächern & 2 Ecktürmen.'
  },
  {
    id: 'westerwinkel_clubhouse',
    labelDe: 'Clubhaus (Westerwinkel)',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'westerwinkel_clubhouse',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 },
    hintDe: 'Westfälisches Backstein-Clubhaus mit Ziegeldach & Terrasse.'
  },
  {
    id: 'westerwinkel_office',
    labelDe: 'Büro / Sekretariat (Westerwinkel)',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'westerwinkel_office',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 },
    hintDe: 'Westfälisches Fachwerkhaus mit Gauben & Außentreppe.'
  },
  {
    id: 'westerwinkel_halfway',
    labelDe: 'Halfway House / Hütte (Westerwinkel)',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'westerwinkel_halfway',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1200 },
    hintDe: 'Westfälische Fachwerk-Schutzhütte mit rotem Ziegeldach.'
  },
  {
    id: 'stone_bridge',
    labelDe: 'Steinbrücke (Gräfte)',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'stone_bridge',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 },
    hintDe: 'Historische Bogenbrücke aus Sandstein mit Pfeilern.'
  },
  {
    id: 'flower_bed',
    labelDe: 'Hortensien-Beet',
    category: 'point',
    groupDe: 'Dekoration',
    structureKind: 'flower_bed',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 700 }
  },
  {
    id: 'tunnel',
    labelDe: 'Tunnelportal',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'tunnel',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1200 }
  },
  {
    id: 'sea_rock',
    labelDe: 'Küstenfelsen',
    category: 'point',
    groupDe: 'Felder & Küste',
    structureKind: 'sea_rock',
    params: [PARAM_SCALE_POINT],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'villa',
    labelDe: 'Küsten-Villa',
    category: 'point',
    groupDe: 'Bauwerke',
    structureKind: 'villa',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'tennis_court',
    labelDe: 'Tennisplatz',
    category: 'point',
    groupDe: 'Sport & Deko',
    structureKind: 'tennis_court',
    params: [PARAM_SCALE_POINT, PARAM_YAW],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'practice_flag',
    labelDe: 'Übungsfahne',
    category: 'point',
    groupDe: 'Sport & Deko',
    structureKind: 'practice_flag',
    params: [],
    tvBudget: { maxDistM: 600 }
  },

  // ---- LINEAR ASSETS ----
  {
    id: 'path_gravel',
    labelDe: 'Kiesweg (hell)',
    category: 'linear',
    groupDe: 'Wege & Kanten',
    params: [{ ...PARAM_WIDTH_PATH, defaultValue: 3 }],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'path_dark_gravel',
    labelDe: 'Schotterweg (dunkel)',
    category: 'linear',
    groupDe: 'Wege & Kanten',
    params: [{ ...PARAM_WIDTH_PATH, defaultValue: 4.5 }],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'path_asphalt',
    labelDe: 'Asphaltstraße',
    category: 'linear',
    groupDe: 'Wege & Kanten',
    params: [{ ...PARAM_WIDTH_PATH, defaultValue: 6.5 }],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'path_sand',
    labelDe: 'Sandweg',
    category: 'linear',
    groupDe: 'Wege & Kanten',
    params: [{ ...PARAM_WIDTH_PATH, defaultValue: 2.6 }],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'seawall',
    labelDe: 'Ufermauer / Deichkante',
    category: 'linear',
    groupDe: 'Wege & Kanten',
    structureKind: 'seawall',
    params: [],
    tvBudget: { maxDistM: 1500 }
  },
  {
    id: 'pier',
    labelDe: 'Seebrücke / Steg',
    category: 'linear',
    groupDe: 'Wege & Kanten',
    structureKind: 'pier',
    params: [],
    tvBudget: { maxDistM: 1500 }
  }
];

const ASSET_BY_ID = new Map<string, AssetDefinition>(ASSET_REGISTRY.map((a) => [a.id, a]));

export function getAssetDef(id: string | undefined): AssetDefinition | undefined {
  return id ? ASSET_BY_ID.get(id) : undefined;
}

export function listAssetsByCategory(category: AssetCategory): AssetDefinition[] {
  return ASSET_REGISTRY.filter((a) => a.category === category);
}

export function getAssetParamValue(
  zone: { assetParams?: Partial<Record<AssetParamKey, number>> },
  asset: AssetDefinition,
  key: AssetParamKey
): number {
  const custom = zone.assetParams?.[key];
  if (typeof custom === 'number' && Number.isFinite(custom)) return custom;
  return asset.params.find((p) => p.key === key)?.defaultValue ?? 1;
}

/**
 * Resolves the effective visual asset ID for any SharedSurfaceZone, keeping legacy
 * courses without explicit `asset` fields 100% backwards compatible.
 */
export function resolveZoneAssetId(zone: SharedSurfaceZone, course: Pick<CourseDefinition, 'id'>): string {
  if (zone.asset && ASSET_BY_ID.has(zone.asset)) return zone.asset;
  if (zone.surface === 'water') return 'water_pond';
  if (
    zone.surface === 'fairway' ||
    zone.surface === 'green' ||
    zone.surface === 'bunker' ||
    zone.surface === 'driving_range'
  ) {
    return 'play_surface';
  }
  const isSylt = course.id === 'sylt';
  const isMorsum = course.id === 'morsum';
  const isNorderney = course.id === 'norderney';
  if (zone.surface === 'forest' || zone.woodland) {
    if (isMorsum) {
      let cx = 0;
      let cz = 0;
      for (const p of zone.contour) {
        cx += p.x;
        cz += p.z;
      }
      const n = Math.max(1, zone.contour.length);
      cx /= n;
      cz /= n;
      const isBigWood =
        zone.id === 'morsum-wald-ne' ||
        zone.id === 'morsum-copse-h9-h10' ||
        zone.id === 'morsum-copse-h2-h4' ||
        (cx > 230 && cz < -140);
      return isBigWood ? 'woodland_pine' : 'shrub_hedge_hydrangea';
    }
    if (isNorderney) return 'woodland_pine';
    if (isSylt) return 'shrub_hedge_coastal';
    return 'woodland_summer';
  }
  if (zone.surface === 'deep_rough' && (isSylt || isMorsum || isNorderney)) {
    return 'dune_fescue';
  }
  if (zone.surface === 'deep_rough' || zone.surface === 'ob') {
    return 'rough_tufts';
  }
  return 'play_surface';
}

export function isFieldAssetId(assetId: string): boolean {
  return Boolean(ASSET_BY_ID.get(assetId)?.fieldColors);
}

export function isWoodlandAssetId(assetId: string): boolean {
  return assetId === 'woodland_summer' || assetId === 'woodland_pine';
}

export function isShrubAssetId(assetId: string): boolean {
  return assetId === 'shrub_hedge_coastal' || assetId === 'shrub_hedge_hydrangea';
}

export function isTuftAssetId(assetId: string): boolean {
  return assetId === 'dune_fescue' || assetId === 'rough_tufts';
}

export function isVegetationSurface(surface: SharedZoneSurface): boolean {
  return surface === 'forest' || surface === 'kulisse' || surface === 'deep_rough' || surface === 'ob';
}
