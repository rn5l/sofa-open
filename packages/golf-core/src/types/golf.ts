export type SurfaceType =
  | 'tee'
  | 'fairway'
  | 'rough'
  | 'bunker'
  | 'green'
  | 'fringe'
  | 'water'
  | 'ob'
  | 'track';

export type TeeBoxCategory = 'men' | 'women';

export type SwingControlMode = 'drag' | 'click';

export type GameQuality = 'tv' | 'medium' | 'high';

export type AvatarStyle = 'translucent' | 'solid';

export type SpinMode = 'roll' | 'normal' | 'bite';

export type HazardReason = 'water' | 'deep_rough' | 'track' | 'ob';

export interface TreeCollider {
  x: number;
  z: number;
  baseY: number;
  height: number;
  kind: 'broadleaf' | 'pine' | 'poplar' | 'cypress' | 'bush';
}

export interface PlayerSkillProfile {
  /** Golf handicap index: 0 (Scratch/Pro) .. 54 (Beginner) */
  handicap: number;
  /** Optional tee/gender category adjusting full-swing club distances */
  tee?: TeeBoxCategory;
  /** Future-ready: optional per-club nominal distance overrides in meters */
  clubOverrides?: Partial<Record<string, number>>;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface TeeBox extends Vec2 {
  rx?: number;
  rz?: number;
}

export interface RaceTrackSpec {
  centerX: number;
  centerZ: number;
  straightHalfLen: number;
  radius: number;
  halfWidth: number;
}

export interface ElevationNode {
  id?: string;
  x: number;
  z: number;
  deltaY: number;
  radius: number;
  shape?: 'smooth' | 'plateau' | 'ridge';
  rotation?: number;
  aspect?: number;
}

export interface CoastlineSpec {
  landPolygons: Vec2[][];
  seaLevelY: number;
  cliffHeightM: number;
  cliffTransitionM: number;
  beachContours?: Vec2[][];
  oceanColor?: string;
  shallowColor?: string;
}

export type SharedZoneSurface =
  | 'kulisse'
  | 'forest'
  | 'fairway'
  | 'green'
  | 'bunker'
  | 'water'
  | 'driving_range'
  | 'deep_rough'
  | 'ob';

export type AssetParamKey =
  | 'density'
  | 'heightScale'
  | 'width'
  | 'scale'
  | 'yaw'
  | 'seed'
  | 'edgeSoftness'
  | 'depth'
  | 'bloomRatio';

export type AssetParamValues = Partial<Record<AssetParamKey, number>>;

export interface SharedSurfaceZone {
  id: string;
  /** Optional tree cover for a deep-rough hazard. Standalone forest/kulisse is decorative. */
  woodland?: boolean;
  /** Physics/gameplay role. Visual appearance is controlled by `asset`. */
  surface: SharedZoneSurface;
  /** Optional visual asset ID from `ASSET_REGISTRY` (falls back deterministically when omitted). */
  asset?: string;
  /** Optional visual tuning parameters for the assigned `asset`. */
  assetParams?: AssetParamValues;
  contour: Vec2[];
  depth?: number;
  elevation?: number;
}

export interface StructureEntity {
  id?: string;
  kind:
    | 'grandstand'
    | 'abschlaghaus_arc'
    | 'clubhouse'
    | 'pavilion'
    | 'greenkeeper'
    | 'tunnel'
    | 'lodge'
    | 'seawall'
    | 'pier'
    | 'sea_rock'
    | 'villa'
    | 'tennis_court'
    | 'sylt_clubhouse'
    | 'sylt_shelter'
    | 'sylt_hangar'
    | 'morsum_clubhouse'
    | 'norderney_clubhouse'
    | 'norderney_lighthouse'
    | 'norderney_shelter'
    | 'westerwinkel_castle'
    | 'westerwinkel_bailey'
    | 'westerwinkel_clubhouse'
    | 'westerwinkel_office'
    | 'westerwinkel_halfway'
    | 'stone_bridge'
    | 'dune_stairs'
    | 'caravan'
    | 'runway'
    | 'brick_bridge'
    | 'flower_bed'
    | 'lighthouse'
    | 'practice_flag';
  x: number;
  z: number;
  yaw?: number;
  scale?: number;
  width?: number;
  depth?: number;
  height?: number;
  radius?: number;
  points?: Vec2[];
  /** Optional unified asset parameter overrides. */
  params?: AssetParamValues;
}

export interface CourseBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CourseOverlayCalibration {
  id: string;
  label: string;
  src: string;
  originX: number;
  originZ: number;
  scaleX: number;
  scaleZ: number;
  rotationRad: number;
  imgCenterX: number;
  imgCenterY: number;
}

export type PathSurfaceType = 'gravel' | 'dark_gravel' | 'asphalt' | 'sand';
export type PathFenceSide = 'none' | 'left' | 'right' | 'both';

export interface CoursePathSpec {
  width: number;
  points: Vec2[];
  /** Optional explicit surface material; falls back to `width >= 5.2 ? 'dark_gravel' : 'gravel'`. */
  surface?: PathSurfaceType;
  /** Optional wooden post-and-rail fence (Koppelzaun) along path edges. */
  fence?: PathFenceSide;
  /** Optional world-X start cutoff for legacy coastal fences. */
  fenceMinX?: number;
}

export interface CourseEnvironmentSpec {
  /** Centre lines in metres with optional explicit surface & fence settings. */
  paths?: CoursePathSpec[];
  backdrop: 'racecourse-park' | 'coastal-links' | 'parkland-hills';
  bounds: CourseBounds;
  baseElevation: number;
  undulationAmp: number;
  /** Optional runtime multiplier applied to heightmap elevations relative to 0 (default 1.0). */
  verticalScale?: number;
  raceTrack?: RaceTrackSpec;
  outerTrack?: RaceTrackSpec & { eastCurveScale?: number };
  parkOuterOval?: { centerX: number; centerZ: number; straightHalfLen: number; radius: number };
  /** Closed polygon defining the playable perimeter; outside is Out of Bounds. */
  playableBounds?: Vec2[];
  coastline?: CoastlineSpec;
  perimeterTrees?: {
    centerX: number;
    centerZ: number;
    straightHalfLen: number;
    radiusMin: number;
    radiusMax: number;
    count: number;
  };
  referenceOverlays?: CourseOverlayCalibration[];
}

export interface TerrainHeightmap {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cols: number;
  rows: number;
  minY: number;
  scaleY: number;
  refElevationNhn?: number;
  resolutionM?: number;
  source?: string;
  encoding?: 'u16' | 'pred2d-varint';
  /** Raster encoded as base64: either little-endian uint16 or 2D-predictor zigzag LEB128 varint */
  dataBase64: string;
}

export interface CourseDefinition {
  id: string;
  name: string;
  location: string;
  par: number;
  environment?: CourseEnvironmentSpec;
  heightmap?: TerrainHeightmap;
  raceTrack?: RaceTrackSpec;
  elevationNodes?: ElevationNode[];
  sharedZones?: SharedSurfaceZone[];
  structures?: StructureEntity[];
  trees?: TreeSpot[];
  holes: HoleDefinition[];
}

export type CourseDataFile = CourseDefinition;

export interface BunkerZone {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rotation?: number;
  depth?: number;
  contour?: Vec2[];
}

export interface WaterZone {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rotation?: number;
  depth?: number;
  contour?: Vec2[];
}

export interface TreeSpot {
  x: number;
  z: number;
  scale?: number;
  kind?: 'deciduous' | 'pine' | 'cypress' | 'poplar' | 'bush';
}

export interface GreenSpec {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rotation?: number;
  elevation: number;
  /** Fraction of the measured terrain retained beneath a graded green (0..1). */
  terrainWeight?: number;
  /** Subtle green tilt in X/Z for realistic putting breaks */
  slopeX: number;
  slopeZ: number;
  pinOffset: Vec2;
  contour?: Vec2[];
  elevationNodes?: ElevationNode[];
}

export interface HoleDefinition {
  number: number;
  name: string;
  par: number;
  strokeIndex: number;
  distanceMen: number;
  distanceWomen: number;
  description: string;
  teeMen: TeeBox;
  teeWomen: TeeBox;
  /** Polyline points from tee toward green defining fairway corridor */
  fairwayPath: Array<{ x: number; z: number; halfWidth: number }>;
  /** Optional closed polygon contours for organically sculpted/split fairways */
  fairwayContours?: Vec2[][];
  green: GreenSpec;
  bunkers: BunkerZone[];
  water: WaterZone[];
  trees: TreeSpot[];
  elevationNodes?: ElevationNode[];
  obStrips?: Array<{ x: number; z: number; rx: number; rz: number }>;
}

export interface ClubSpec {
  id: string;
  name: string;
  shortName: string;
  loftDeg: number;
  /** Calibrated launch angle at square strike in degrees */
  launchAngleDeg: number;
  /** Nominal full-swing carry+roll distance in meters */
  nominalMeters: number;
  /** Initial ball speed at 100% power in m/s */
  launchSpeed: number;
  /** Backspin rpm factor */
  backspin: number;
  /** Side-spin sensitivity from face angle */
  spinSensitivity: number;
  isPutter?: boolean;
  isChip?: boolean;
  description: string;
}

export interface ShotCommand {
  /** 0..1 normalized swing power */
  power: number;
  /** Degrees (-18 hook/draw to +18 slice/fade) */
  faceAngleDeg: number;
  /** Optional explicit side spin (-1 hook/draw to +1 slice/fade); decouples curve from start line. */
  sideSpin?: number;
  /** -1..+1 tempo / sweet-spot accuracy */
  sweetSpot: number;
  /** Optional spin intent ('roll' | 'normal' | 'bite') */
  spinMode?: SpinMode;
  /** Source tag for future phone/cast telemetry */
  source: 'mouse-drag' | 'three-click' | 'keyboard' | 'phone-imu';
}

export interface SwingPreviewState {
  /** 0..1 backswing progress for real-time golfer animation */
  backswing: number;
  /** Degrees for live clubface/twist preview */
  faceAngleDeg: number;
  active: boolean;
}

export interface SwingController {
  readonly mode: SwingControlMode;
  setEnabled(enabled: boolean): void;
  dispose(): void;
}
