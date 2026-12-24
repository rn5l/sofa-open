import { isRoundLength, nextPlayer, roundSequence, validSave, type RoundSave } from './roundSave';
import './styles/main.css';
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import savedGolfer from './avatar/avatarConfig.json';
import { AVATAR_PRESETS, DEFAULT_FEMALE_OUTFIT, DEFAULT_MALE_OUTFIT, GolferAvatar, type AvatarConfig, type AvatarGender } from './avatar/GolferAvatar';
import { SoundEngine } from './audio/SoundEngine';
import {
  CLUB_BAG,
  canPlayClub,
  swingLimit,
  computeFastShotEstimate,
  createInitialBallState,
  DEFAULT_PLAYER_PROFILE,
  getActiveCourse,
  getActiveHoles,
  getAvailableCourses,
  getEffectiveClubMaxMeters,
  getHazardReason,
  getPinPosition,
  getScaledClubSpec,
  getTeePosition,
  launchBall,
  resolveClubId,
  resolveEffectiveSpinMode,
  sampleHoleTerrain,
  selectRecommendedClubIndex,
  setActiveCourse, playableCourse,
  solvePinPowerMarkers,
  stepBallPhysics,
  swingEventToShotCommand,
  type AvatarStyle,
  type BallState,
  type CastShotPayload,
  type GameQuality,
  type HoleDefinition,
  type PinPowerMarkers,
  type PlayerSkillProfile,
  type ShotCommand,
  type SpinMode,
  type SwingPreviewState,
  type TeeBoxCategory,
  type TreeCollider
} from '@golf2/golf-core';
import { SwingInputManager } from './input/SwingInputManager';
import { ImpactParticles } from './scene/ImpactParticles';
import { CourseBuilder } from './scene/CourseBuilder';
import { resolveAddressCamera } from './scene/AddressCamera';
import { createBallDimpleTexture } from './scene/ProceduralTextures';
import {
  createAtmosphericSkyMaterial,
  resolveCourseTheme,
  type CourseThemeId,
  type ThemeDefinition
} from './scene/themes';
import { MinimapRenderer } from './ui/MinimapRenderer';
import {
  formatRelativeToPar,
  getScoreLabel,
  holeLabel,
  renderScorecardTable,
  type PlayerRoundState,
  stableford
} from './ui/ScorecardView';

const PLAYER_COLORS = ['#38bdf8', '#f472b6', '#fbbf24', '#34d399', '#fb923c', '#a78bfa', '#f87171', '#a3e635'];
const PLAYER_COLOR_NAMES = ['Blau', 'Rosa', 'Gelb', 'Türkis', 'Orange', 'Violett', 'Rot', 'Grün'];
const HANDICAP_STORAGE_KEY = 'golf2.handicap';
const DESKTOP_PLAYERS_STORAGE_KEY = 'golf2.desktopPlayers';
declare const __LOCAL_TOOLS__: boolean;
const LOCAL_TOOLS_ENABLED = typeof __LOCAL_TOOLS__ === 'boolean' && __LOCAL_TOOLS__;

interface DesktopPlayerDraft {
  name: string;
  color: string;
  handicap: number;
  tee: TeeBoxCategory;
}

function sanitizePlayers(raw: unknown): DesktopPlayerDraft[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const result: DesktopPlayerDraft[] = [];
  for (let i = 0; i < Math.min(PLAYER_COLORS.length, raw.length); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 18) : '';
    const color =
      typeof item.color === 'string' && /^#[0-9a-f]{6}$/i.test(item.color)
        ? item.color
        : PLAYER_COLORS[i % PLAYER_COLORS.length];
    const hcpNum = Number(item.handicap);
    const handicap = Number.isFinite(hcpNum) ? Math.max(0, Math.min(54, Math.round(hcpNum))) : DEFAULT_PLAYER_PROFILE.handicap;
    const tee: TeeBoxCategory = item.tee === 'women' ? 'women' : 'men';
    result.push({ name, color, handicap, tee });
  }
  return result.length > 0 ? result : null;
}

function loadSavedDesktopPlayers(): DesktopPlayerDraft[] | null {
  try {
    const raw = window.localStorage.getItem(DESKTOP_PLAYERS_STORAGE_KEY);
    if (!raw) return null;
    return sanitizePlayers(JSON.parse(raw));
  } catch {
    return null;
  }
}

function saveDesktopPlayers(players: DesktopPlayerDraft[]): void {
  try {
    window.localStorage.setItem(DESKTOP_PLAYERS_STORAGE_KEY, JSON.stringify(players));
    if (players[0]) window.localStorage.setItem(HANDICAP_STORAGE_KEY, String(players[0].handicap));
  } catch {
    // Ignore storage access errors in restricted frames
  }
}

function loadSavedHandicap(): number {
  try {
    const raw = window.localStorage.getItem(HANDICAP_STORAGE_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return Math.max(0, Math.min(54, Math.round(parsed)));
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return DEFAULT_PLAYER_PROFILE.handicap;
}

type CameraMode = 'address' | 'green' | 'flyover';

interface ActivePlayerShotState {
  playerIdx: number;
  ball: BallState;
  strokes: number;
  holedOut: boolean;
  lastSafePos: THREE.Vector3;
}

class GolfGameApp {
  private readonly canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(44, 1, 0.2, 3000);
  private readonly hemiLight = new THREE.HemisphereLight('#ffe3b8', '#243d32', 0.95);
  private readonly sunLight = new THREE.DirectionalLight('#ffcf86', 2.1);
  private skyMesh!: THREE.Mesh;

  private readonly courseBuilder: CourseBuilder;
  private readonly avatar: GolferAvatar;
  private readonly impact = new ImpactParticles();
  private readonly sound = new SoundEngine();
  private musicAutoUnlocked = false;
  private readonly minimap = new MinimapRenderer(
    document.getElementById('minimap-canvas') as HTMLCanvasElement
  );
  private readonly swingInput: SwingInputManager;

  // Ball, tee peg, ground blob shadow, and pre-allocated flight guides
  private readonly ballVisualRadius = 0.052;
  private readonly ballMesh: THREE.Mesh;
  private readonly teePegMesh: THREE.Mesh;
  private readonly ballShadow: THREE.Mesh;
  private readonly aimLine: LineSegments2;
  private readonly targetRing: THREE.Mesh;
  private readonly maxTrailPoints = 120;
  private readonly trailPositions = new Float32Array(120 * 3);
  private readonly trailLine: THREE.Line;
  private trailPointCount = 0;
  private readonly lastTrailPoint = new THREE.Vector3();

  // Game configuration & round state
  private cupRimY = 0;
  private cupDrop = 0;
  private readonly practiceLie: string | null;
  private readonly tvMode: boolean;
  private readonly benchMode: boolean;
  private readonly tvFpsCap: number;
  private readonly tvMaxHeight: number;
  private readonly tvResExplicit: boolean;
  private readonly antialiasEnabled: boolean;
  private readonly shadowRes: number;
  private readonly tvShadowMode: 'off' | 'basic' | 'vsm' | 'soft';
  private activeTheme: ThemeDefinition;
  private avatarManualOverride = false;
  private quality: GameQuality = 'high';
  private avatarStyle: AvatarStyle = 'solid';
  private teeCategory: TeeBoxCategory = 'men';
  private playerCount = 1;
  private customColors: string[] = [];
  private customHandicaps: number[] = [];
  private customTees: TeeBoxCategory[] = [];
  private customPlayerNames: string[] = [];
  private players: PlayerRoundState[] = [];
  // Index into the scorecard, not the physical hole number.
  private activeHoleIdx = 0;
  private roundHoles = getActiveHoles();
  private customRound = false;
  private holeStates: ActivePlayerShotState[] = [];
  private currentTurnIdx = 0; // index into holeStates

  // Shot state
  private clubIdx = 0;
  private spinMode: SpinMode = 'normal';
  private playerProfile: PlayerSkillProfile = { handicap: loadSavedHandicap() };
  private cachedMarkersKey = '';
  private cachedMarkers: PinPowerMarkers | null = null;
  private landingPoint: THREE.Vector3 | null = null;
  private flightTime = 0;
  private shotResultTimer = 0;
  private readonly flightReadout = document.getElementById('flight-readout')!;
  private readonly flightDistance = document.getElementById('flight-distance')!;
  private readonly powerBar = document.getElementById('tv-power')!;
  private readonly swingCurve = document.getElementById('tv-swing-curve')!;
  private readonly swingTip = document.getElementById('tv-swing-tip')!;
  private readonly swingPowerText = document.getElementById('tv-swing-power')!;
  private readonly swingModeText = document.getElementById('tv-swing-mode')!;
  private readonly swingDirectionText = document.getElementById('tv-swing-direction')!;
  private readonly swingSpinText = document.getElementById('tv-swing-spin')!;
  private swingMeterTimer = 0;
  private practiceResultShown = false;
  private avatarBaseConfig!: AvatarConfig;
  private avatarOutfitColor: string | null = null;
  private avatarGender: AvatarGender = 'male';
  private readonly result = document.getElementById('shot-result')!;
  private readonly resultDistance = document.getElementById('shot-result-distance')!;
  private readonly resultCarryRoll = document.getElementById('shot-result-carry-roll')!;
  private readonly resultCarry = document.getElementById('shot-result-carry')!;
  private readonly resultRoll = document.getElementById('shot-result-roll')!;
  private readonly resultRemaining = document.getElementById('shot-result-remaining')!;
  private readonly range = document.getElementById('tv-range')!;
  private lastFlightUpdate = -1;
  private turnId = 0;
  private gridOverride: boolean | undefined;
  private gridEnabled(): boolean {
    return this.gridOverride ?? this.currentShotState.ball.surface === 'green';
  }
  private toggleGrid(value?: boolean): void {
    this.gridOverride = value ?? !this.gridEnabled();
    this.updateHUD();
  }

  private followYaw = 0;
  private returnOrbit?: { elapsed: number; yaw: number; sweep?: number; radius: number; height: number; look: THREE.Vector3 };
  private aimYawRad = 0;
  private pinBaseYawRad = 0;
  private windAngleRad = 0.6;
  private windSpeed = 2.4;
  private windVec = new THREE.Vector2();
  private cameraMode: CameraMode = 'address';

  private shotInProgress = false;
  private shotStartPos = new THREE.Vector3();
  private flyoverAngle = 0;
  private cameraTargetPos = new THREE.Vector3();
  private cameraLookAt = new THREE.Vector3();
  private currentLookAt = new THREE.Vector3();
  private readonly cachedCameraDesired = new THREE.Vector3();
  private readonly cachedCameraResolved = new THREE.Vector3();
  private readonly cachedAvatarSight = new THREE.Vector3();
  private readonly cameraAvatarSight = new THREE.Vector3();
  private readonly cameraBallSight = new THREE.Vector3();
  private cachedCameraTrees?: readonly TreeCollider[];
  private cachedCameraTurn = -1;
  private cameraAdjusted = false;
  private readonly cameraGroundHeight = (x: number, z: number) => this.courseBuilder.sampleRenderedHeight(x, z);
  private calloutTimer = 0;
  private pendingResetTimer = 0;
  private canvasOrbitYawOffset = 0;
  private cameraZoomOffset = 0;
  private cameraHeightOffset = 0;

  // TV Cast & benchmark telemetry
  private pendingCastRequest: { token: number; mode: 'golfPreview' | 'golfGame' } | null = null;
  private shotFrames = 0;
  private shotStartWallMs = 0;
  private nextTvFrameMs = 0;
  private lastBenchDomMs = 0;
  private readonly benchSizeVec = new THREE.Vector2();
  private benchFrameCount = 0;
  private benchCpuTotalMs = 0;
  private benchEl: HTMLDivElement | null = null;
  private tvHintEl: HTMLDivElement | null = null;
  private sunDirection = new THREE.Vector3(0.75, 0.25, 0.55).normalize();
  private holeSunAzimuthRad = 0.55;
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;

  // Timing
  private lastFrameMs = performance.now();
  private elapsedSec = 0;
  private readonly menuDialog = document.getElementById('menu-dialog') as HTMLDialogElement | null;
  private readonly scorecardDialog = document.getElementById('scorecard-dialog') as HTMLDialogElement | null;
  private draftPlayers: DesktopPlayerDraft[] = [];
  private isDialogOpen(): boolean {
    return Boolean(this.menuDialog?.open || this.scorecardDialog?.open);
  }
  private keysPressed = new Set<string>();

  constructor() {
    const params = new URLSearchParams(window.location.search);
    this.tvMode = params.get('tv') === '1';
    this.practiceLie = this.tvMode ? null : params.get('lie');
    this.benchMode = params.get('bench') === '1';
    this.tvFpsCap = this.tvMode && params.get('fps') === '30' ? 30 : 60;
    const qualityParam = params.get('quality');
    const parsedQuality: GameQuality | null =
      qualityParam === 'high'
        ? 'high'
        : qualityParam === 'medium'
          ? 'medium'
          : qualityParam === 'low' || qualityParam === 'tv'
            ? 'tv'
            : null;
    if (this.tvMode) {
      this.quality = parsedQuality ?? 'medium';
      document.documentElement.classList.add('is-tv-mode');
      document.body.classList.add('tv-mode');
    } else {
      this.quality = parsedQuality ?? 'high';
    }
    this.installTvOverlays();
    const useHighGraphics = this.quality === 'high';

    const rawRes = params.get('res');
    const resParam = rawRes !== null && rawRes !== '' ? Number(rawRes) : NaN;
    this.tvResExplicit = Number.isFinite(resParam) && resParam >= 360;
    this.tvMaxHeight = this.tvResExplicit
      ? Math.min(1080, Math.round(resParam))
      : this.quality === 'tv'
        ? 720
        : 1080;

    const shadowsParam = params.get('shadows');
    if (shadowsParam === '0' || shadowsParam === 'off') {
      this.tvShadowMode = 'off';
    } else if (shadowsParam === 'basic') {
      this.tvShadowMode = 'basic';
    } else if (shadowsParam === 'vsm') {
      this.tvShadowMode = 'vsm';
    } else if (shadowsParam === 'soft' || shadowsParam === '1') {
      this.tvShadowMode = 'soft';
    } else {
      this.tvShadowMode = useHighGraphics ? 'soft' : 'vsm';
    }

    const aaParam = params.get('aa');
    if (aaParam === '1' || aaParam === 'true') {
      this.antialiasEnabled = true;
    } else if (aaParam === '0' || aaParam === 'false') {
      this.antialiasEnabled = false;
    } else {
      this.antialiasEnabled = useHighGraphics;
    }
    this.shadowRes = this.quality === 'tv' ? 1024 : 2048;

    this.activeTheme = resolveCourseTheme(params.get('theme') ?? 'sunlit');

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: this.antialiasEnabled,
      stencil: false,
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.activeTheme.lighting.exposure;
    this.renderer.shadowMap.enabled = this.tvShadowMode !== 'off';
    this.renderer.shadowMap.type =
      this.tvShadowMode === 'basic'
        ? THREE.BasicShadowMap
        : this.tvShadowMode === 'vsm'
          ? THREE.VSMShadowMap
          : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    if (useHighGraphics) {
      this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
      this.pmremGenerator.compileEquirectangularShader();
    }

    this.setupLightingAndSky();

    this.courseBuilder = new CourseBuilder(this.scene, this.activeTheme, this.renderer);
    this.courseBuilder.setOnAssetsReady(() => this.requestShadowMapUpdate());
    const initialAvatar = AVATAR_PRESETS[this.tvMode && this.activeTheme.id === 'golden-hour' ? 'tour-pro' : this.activeTheme.defaultAvatarPreset];
    this.avatar = new GolferAvatar(initialAvatar.style, this.quality, initialAvatar);
    this.avatarBaseConfig = this.avatar.getConfig();
    this.scene.add(this.avatar.root);

    // Golf ball (proportioned to sit cleanly atop turf / tee peg without half-burying) + tee peg + shadow
    const ballTex = createBallDimpleTexture();
    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(this.ballVisualRadius, 16, 14),
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: ballTex,
        roughness: 0.35,
        metalness: 0.0
      })
    );
    this.ballMesh.castShadow = useHighGraphics;
    this.scene.add(this.ballMesh);

    this.teePegMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.006, 0.048, 8),
      new THREE.MeshStandardMaterial({ color: '#eadcb4', roughness: 0.65 })
    );
    this.teePegMesh.castShadow = useHighGraphics;
    this.scene.add(this.teePegMesh);

    this.ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 12),
      new THREE.MeshBasicMaterial({
        color: '#0b1c12',
        transparent: true,
        opacity: 0.42,
        depthWrite: false
      })
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.ballShadow, this.impact.points);

    // A narrow screen-space trajectory with one reused instanced segment buffer.
    // The fast solver produces at most 217 carry samples.
    const aimGeometry = new LineSegmentsGeometry();
    aimGeometry.setPositions(new Float32Array(256 * 6));
    (aimGeometry.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.setUsage(THREE.DynamicDrawUsage);
    aimGeometry.instanceCount = 0;
    const aimMaterial = new LineMaterial({
      color: this.activeTheme.shotArc.color,
      linewidth: 5.4,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      toneMapped: false
    });
    // Feather the edges without MSAA; trim overlapping segment caps to avoid bright joints.
    aimMaterial.fragmentShader = aimMaterial.fragmentShader.replace('float alpha = opacity;', `
      if (abs(vUv.y) > 1.0) discard;
      float alpha = opacity * (1.0 - smoothstep(0.58, 1.0, abs(vUv.x)));
    `);
    this.aimLine = new LineSegments2(aimGeometry, aimMaterial);
    this.aimLine.frustumCulled = false;
    this.scene.add(this.aimLine);

    // Thin carry landing marker without a separate transparent glow mesh.
    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.76, 1, 32),
      new THREE.MeshBasicMaterial({
        color: this.activeTheme.shotArc.ringColor,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false
      })
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.scene.add(this.targetRing);

    // Pre-allocated shot flight trail (zero GC/GPU allocations in flight)
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3).setUsage(THREE.DynamicDrawUsage));
    trailGeo.setDrawRange(0, 0);
    this.trailLine = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({
        color: this.activeTheme.palette.trail,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        toneMapped: false
      })
    );
    this.trailLine.frustumCulled = false;
    this.scene.add(this.trailLine);

    // Swing Controller (Drag + 3-Click)
    this.swingInput = new SwingInputManager(
      {
        onModeChange: (mode) => {
          document.getElementById('mode-drag-btn')?.classList.toggle('is-active', mode === 'drag');
          document.getElementById('mode-click-btn')?.classList.toggle('is-active', mode === 'click');
        },
        onPreviewUpdate: (preview) => this.handleSwingPreview(preview),
        onShotCommit: (shot) => this.executeShot(shot)
      },
      {
        wrap: document.getElementById('click-meter-wrap')!,
        fill: document.getElementById('click-meter-fill')!,
        target: document.getElementById('click-meter-target')!,
        cursor: document.getElementById('click-meter-cursor')!,
        button: document.getElementById('btn-click-swing') as HTMLButtonElement,
        prompt: document.getElementById('swing-prompt')!,
        stats: document.getElementById('swing-stats')!
      },
      {
        wrap: document.getElementById('drag-swing-wrap')!,
        pad: document.getElementById('drag-swing-pad')!,
        arc: document.getElementById('drag-power-arc')!,
        handle: document.getElementById('drag-handle')!,
        prompt: document.getElementById('swing-prompt')!,
        stats: document.getElementById('swing-stats')!
      }
    );

    setActiveCourse('dortmund');
    this.syncCourseSelectorOptions();

    if (!this.tvMode) {
      const savedPlayers = loadSavedDesktopPlayers();
      if (savedPlayers) {
        this.applyPlayerRoster(savedPlayers);
      }
    }

    for (const el of document.querySelectorAll<HTMLElement>('[data-local-only]')) {
      if (LOCAL_TOOLS_ENABLED && !this.tvMode) {
        el.hidden = false;
      } else {
        el.remove();
      }
    }

    this.applyQualitySettings();
    this.applyTheme(this.activeTheme.id, true);
    this.courseBuilder.buildUnifiedCourseWorld(this.quality);
    this.bindUIEvents();
    this.syncHandicapUI();
    this.installDialogFallbacks();
    this.installCastBridge();
    this.handleResize();

    window.addEventListener('resize', () => this.handleResize());

    const requestedCourse = playableCourse(params.get('course'));
    if (requestedCourse) {
      setActiveCourse(requestedCourse.id);
      this.courseBuilder.rebuild('tv');
    }
    document.title = `Sofa Open · ${getActiveCourse().name}`;
    const initialHoleParam = Number(params.get('hole') || '1');
    const holes = getActiveHoles();
    const startIdx = Math.max(0, Math.min(holes.length - 1, initialHoleParam - 1));
    this.startNewRound(startIdx);
    void this.finishInitialSetup();
  }

  private async finishInitialSetup(): Promise<void> {
    await this.courseBuilder.waitForInitialAssets(3500);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    this.courseBuilder.update(0, { x: this.windVec.x, z: this.windVec.y }, this.windSpeed, this.camera.position);
    this.avatar.update(0.016, 0);
    this.requestShadowMapUpdate();
    this.skyMesh?.position.copy(this.camera.position);
    this.renderer.compile(this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
    this.lastFrameMs = performance.now();
    this.nextTvFrameMs = 0;

    const overlay = document.getElementById('pack-loading-overlay');
    if (overlay && overlay.classList.contains('is-initial')) {
      overlay.classList.add('is-fading');
      window.setTimeout(() => {
        if (overlay.classList.contains('is-initial')) {
          overlay.hidden = true;
          overlay.classList.remove('is-initial', 'is-fading');
        }
      }, 260);
    }

    this.postToCastParent({ type: 'ready', ...this.getTelemetry() });
    requestAnimationFrame(this.loop);
  }

  private warmRenderCurrentScene(): void {
    this.courseBuilder.update(
      this.elapsedSec,
      { x: this.windVec.x, z: this.windVec.y },
      this.windSpeed,
      this.camera.position
    );
    this.requestShadowMapUpdate();
    this.skyMesh?.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  private setupLightingAndSky(): void {
    this.scene.background = new THREE.Color(this.activeTheme.lighting.skyHorizon);
    this.scene.fog =
      this.activeTheme.id === 'golden-hour'
        ? new THREE.FogExp2(this.activeTheme.lighting.fogColor, 0.00185)
        : new THREE.Fog(
            this.activeTheme.lighting.fogColor,
            this.activeTheme.lighting.fogNear,
            this.activeTheme.lighting.fogFar
          );

    const skyGeo = this.tvMode
      ? new THREE.SphereGeometry(2800, 16, 10)
      : new THREE.SphereGeometry(2800, 32, 20);
    this.sunDirection.set(...this.activeTheme.lighting.sunPos).normalize();
    const skyMat = createAtmosphericSkyMaterial(this.activeTheme, this.sunDirection);
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    // Keep sky sphere centered on camera without frustum culling clipping the dome.
    this.skyMesh.frustumCulled = false;
    // Render opaque sky after terrain/trees/buildings so hardware Early-Z skips occluded sky pixels.
    this.skyMesh.renderOrder = 999;
    this.scene.add(this.skyMesh);

    this.scene.add(this.hemiLight);

    this.sunLight.castShadow = this.tvShadowMode !== 'off';
    const useHighGraphics = this.quality === 'high';
    this.sunLight.shadow.mapSize.set(this.shadowRes, this.shadowRes);
    if (this.tvShadowMode === 'vsm') {
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.02;
      this.sunLight.shadow.radius = 2.5;
      this.sunLight.shadow.blurSamples = 6;
    } else {
      this.sunLight.shadow.bias = -0.00035;
      this.sunLight.shadow.normalBias = useHighGraphics ? 0.04 : 0.05;
    }
    const halfSpan = this.quality === 'high' ? 125 : this.quality === 'medium' ? 95 : 80;
    this.sunLight.shadow.camera.left = -halfSpan;
    this.sunLight.shadow.camera.right = halfSpan;
    this.sunLight.shadow.camera.top = halfSpan;
    this.sunLight.shadow.camera.bottom = -halfSpan;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = useHighGraphics ? 520 : 440;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  private requestShadowMapUpdate(): void {
    if (!this.renderer.shadowMap.autoUpdate && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private updateEnvironmentIBL(): void {
    if (!this.pmremGenerator) {
      this.scene.environment = null;
      return;
    }
    const envScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(40, 24, 14);
    const domeMat = createAtmosphericSkyMaterial(this.activeTheme, this.sunDirection);
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    const groundMat = new THREE.MeshBasicMaterial({
      color: this.activeTheme.lighting.hemiGround,
      side: THREE.BackSide
    });
    const groundGeo = new THREE.SphereGeometry(38, 16, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
    envScene.add(new THREE.Mesh(groundGeo, groundMat));

    const nextRT = this.pmremGenerator.fromScene(envScene, 0.04);
    this.envRT?.dispose();
    this.envRT = nextRT;
    this.scene.environment = nextRT.texture;
    (this.scene as unknown as { environmentIntensity?: number }).environmentIntensity =
      this.activeTheme.id === 'golden-hour' ? 0.68 : 0.42;

    domeGeo.dispose();
    (domeMat as THREE.Material & { map?: THREE.Texture | null }).map?.dispose();
    domeMat.dispose();
    groundGeo.dispose();
    groundMat.dispose();
  }

  private updateSunShadowFocus(focusX: number, focusZ: number): void {
    let sx: number;
    let sy: number;
    let sz: number;
    if (this.activeTheme.id === 'golden-hour') {
      const dist = 200;
      sx = Math.sin(this.holeSunAzimuthRad) * dist;
      sy = this.tvMode ? 77 : 48;
      sz = Math.cos(this.holeSunAzimuthRad) * dist;
    } else {
      [sx, sy, sz] = this.activeTheme.lighting.sunPos;
    }
    this.sunDirection.set(sx, sy, sz).normalize();
    const focusY = this.courseBuilder ? this.courseBuilder.sampleRenderedHeight(focusX, focusZ) : 0;
    this.sunLight.target.position.set(focusX, focusY, focusZ);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.position.set(focusX + sx, focusY + sy, focusZ + sz);

    const skyMat = this.skyMesh.material as THREE.ShaderMaterial;
    if (skyMat.uniforms?.uSunDir) {
      skyMat.uniforms.uSunDir.value.copy(this.sunDirection);
    }
    this.courseBuilder?.setSunDirection(this.sunDirection);
    this.requestShadowMapUpdate();
  }

  private switchStylePackWithOverlay(themeId: CourseThemeId): void {
    const overlay = document.getElementById('pack-loading-overlay');
    const titleEl = document.getElementById('pack-loading-title');
    const subEl = document.getElementById('pack-loading-sub');
    if (titleEl) titleEl.textContent = 'Ansicht wird aktualisiert …';
    if (subEl) {
      subEl.textContent = '';
      subEl.hidden = true;
    }
    if (overlay) {
      overlay.classList.remove('is-initial', 'is-fading');
      overlay.hidden = false;
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        try {
          this.applyTheme(themeId);
        } finally {
          if (overlay) overlay.hidden = true;
        }
      });
    });
  }

  private applyTheme(themeId: CourseThemeId, skipRebuild = false): void {
    const theme = resolveCourseTheme(themeId);
    this.activeTheme = theme;
    document.documentElement.dataset.theme = theme.id;
    const eveningTV = this.tvMode && theme.id === 'golden-hour';
    this.renderer.toneMappingExposure = eveningTV ? 1.17 : theme.lighting.exposure;

    this.scene.background = new THREE.Color(theme.lighting.skyHorizon);
    this.scene.fog =
      theme.id === 'golden-hour'
        ? new THREE.FogExp2(theme.lighting.fogColor, theme.lighting.fogDensity ?? 0.0017)
        : new THREE.Fog(theme.lighting.fogColor, theme.lighting.fogNear, theme.lighting.fogFar);

    const oldSkyMat = this.skyMesh.material as THREE.Material & { map?: THREE.Texture | null };
    oldSkyMat.map?.dispose();
    oldSkyMat.dispose();
    this.skyMesh.material = createAtmosphericSkyMaterial(theme, this.sunDirection);

    this.hemiLight.color.set(theme.lighting.hemiSky);
    this.hemiLight.groundColor.set(eveningTV ? '#879363' : theme.lighting.hemiGround);
    this.hemiLight.intensity = (eveningTV ? 1.57 : theme.lighting.hemiIntensity) * (this.pmremGenerator ? 1.0 : 1.22);

    this.sunLight.color.set(theme.lighting.sunColor);
    this.sunLight.intensity = theme.lighting.sunIntensity;
    if (this.holeStates.length > 0) {
      const p = this.currentShotState.ball.pos;
      const dirX = Math.sin(this.aimYawRad);
      const dirZ = Math.cos(this.aimYawRad);
      this.updateSunShadowFocus(p.x + dirX * 32, p.z + dirZ * 32);
    } else {
      this.sunLight.position.set(...theme.lighting.sunPos);
      this.sunDirection.set(...theme.lighting.sunPos).normalize();
    }

    this.aimLine.material.color.set(theme.shotArc.color);
    (this.targetRing.material as THREE.MeshBasicMaterial).color.set(theme.shotArc.ringColor);
    (this.trailLine.material as THREE.LineBasicMaterial).color.set(theme.palette.trail);

    if (!this.avatarManualOverride) {
      const avatarPreset = eveningTV ? 'tour-pro' : theme.defaultAvatarPreset;
      const preset = savedGolfer.preset === avatarPreset
        ? savedGolfer as AvatarConfig : AVATAR_PRESETS[avatarPreset];
      this.avatarStyle = preset.style;
      this.applyBaseAvatarConfig(preset);
    }

    if (!skipRebuild) {
      this.courseBuilder.setTheme(theme);
      this.courseBuilder.setSunDirection(this.sunDirection);
      this.updateAimVisuals();
      this.updateHUD();
    }
    this.updateEnvironmentIBL();
    this.requestShadowMapUpdate();

    const themeSel = document.getElementById('select-theme') as HTMLSelectElement | null;
    if (themeSel) themeSel.value = theme.id;
    const avatarSel = document.getElementById('select-avatar-style') as HTMLSelectElement | null;
    if (avatarSel && !this.avatarManualOverride) {
      avatarSel.value =
        theme.defaultAvatarPreset === 'tour-pro' || theme.defaultAvatarPreset === 'tour'
          ? theme.defaultAvatarPreset
          : this.avatarStyle;
    }
  }

  private applyQualitySettings(): void {
    const dprCap = this.quality === 'high' ? 1.5 : 1.0;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    this.renderer.setPixelRatio(dpr);
  }

  private installDialogFallbacks(): void {
    // Per Modern Web Guidance: fallback light-dismiss where closedBy isn't supported yet
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
        let pressedOutside = false;
        const isOutside = (e: PointerEvent) => {
          const r = dialog.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = isOutside(e);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && isOutside(e)) dialog.close();
        });
      }
    }
  }

  private applyPlayerRoster(roster: DesktopPlayerDraft[]): void {
    this.playerCount = Math.max(1, Math.min(PLAYER_COLORS.length, roster.length));
    this.customPlayerNames = roster.map((p) => p.name.trim());
    this.customColors = roster.map((p) => p.color);
    this.customHandicaps = roster.map((p) => p.handicap);
    this.customTees = roster.map((p) => p.tee);
    this.teeCategory = roster[0]?.tee ?? 'men';
    this.playerProfile = {
      handicap: roster[0]?.handicap ?? this.playerProfile.handicap,
      tee: this.teeCategory
    };
  }

  private getCurrentRosterDraft(): DesktopPlayerDraft[] {
    return Array.from({ length: Math.max(1, this.playerCount) }, (_, idx) => ({
      name: this.customPlayerNames[idx] ?? '',
      color: this.customColors[idx] ?? PLAYER_COLORS[idx % PLAYER_COLORS.length],
      handicap: this.customHandicaps[idx] ?? this.playerProfile.handicap,
      tee: this.customTees[idx] ?? this.teeCategory
    }));
  }

  private renderDesktopPlayersEditor(): void {
    const listEl = document.getElementById('desktop-players-list');
    const countEl = document.getElementById('desktop-player-count');
    const addBtn = document.getElementById('btn-add-player') as HTMLButtonElement | null;
    if (!listEl) return;
    if (countEl) countEl.textContent = String(this.draftPlayers.length);
    if (addBtn) addBtn.disabled = this.draftPlayers.length >= PLAYER_COLORS.length;

    listEl.replaceChildren();
    this.draftPlayers.forEach((player, idx) => {
      const row = document.createElement('div');
      row.className = 'player-editor-row';

      const colorBtn = document.createElement('button');
      colorBtn.type = 'button';
      colorBtn.className = 'player-color-btn';
      colorBtn.style.background = player.color;
      colorBtn.title = `Farbe wechseln (${PLAYER_COLOR_NAMES[Math.max(0, PLAYER_COLORS.indexOf(player.color))] ?? 'Farbe'})`;
      colorBtn.setAttribute('aria-label', `Trikotfarbe für Spieler ${idx + 1} wechseln`);
      colorBtn.addEventListener('click', () => {
        const curIdx = PLAYER_COLORS.findIndex((c) => c.toLowerCase() === player.color.toLowerCase());
        player.color = PLAYER_COLORS[(curIdx + 1) % PLAYER_COLORS.length];
        colorBtn.style.background = player.color;
        const name = PLAYER_COLOR_NAMES[(curIdx + 1) % PLAYER_COLORS.length];
        colorBtn.title = `Farbe wechseln (${name})`;
      });

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'player-name-input';
      nameInput.maxLength = 18;
      nameInput.value = player.name;
      nameInput.placeholder = `Spieler ${idx + 1}`;
      nameInput.setAttribute('aria-label', `Name für Spieler ${idx + 1}`);
      nameInput.addEventListener('input', () => {
        player.name = nameInput.value;
      });

      const teeGroup = document.createElement('div');
      teeGroup.className = 'player-tee-group';
      teeGroup.setAttribute('role', 'group');
      teeGroup.setAttribute('aria-label', `Abschlag für Spieler ${idx + 1}`);

      const makeTeeBtn = (tee: TeeBoxCategory, label: string, dotColor: string) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `player-tee-btn${player.tee === tee ? ' is-active' : ''}`;
        const dot = document.createElement('span');
        dot.className = 'tee-dot';
        dot.style.background = dotColor;
        btn.append(dot, document.createTextNode(label));
        btn.addEventListener('click', () => {
          player.tee = tee;
          this.renderDesktopPlayersEditor();
          this.updateDraftHandicapPreview();
        });
        return btn;
      };
      teeGroup.append(makeTeeBtn('men', 'Mann', '#eab308'), makeTeeBtn('women', 'Frau', '#ef4444'));

      const hcpLabel = document.createElement('label');
      hcpLabel.className = 'player-hcp-wrap';
      hcpLabel.title = 'Handicap (0–54)';
      const hcpText = document.createElement('span');
      hcpText.textContent = 'HCP';
      const hcpSelect = document.createElement('select');
      hcpSelect.setAttribute('aria-label', `Handicap für Spieler ${idx + 1}`);
      for (let h = 0; h <= 54; h++) {
        hcpSelect.add(new Option(String(h), String(h)));
      }
      hcpSelect.value = String(player.handicap);
      hcpSelect.addEventListener('change', () => {
        player.handicap = Math.max(0, Math.min(54, Math.round(Number(hcpSelect.value) || 0)));
        this.updateDraftHandicapPreview();
      });
      hcpLabel.append(hcpText, hcpSelect);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'player-remove-btn';
      removeBtn.textContent = '×';
      removeBtn.title = `Spieler ${idx + 1} entfernen`;
      removeBtn.setAttribute('aria-label', `Spieler ${idx + 1} entfernen`);
      removeBtn.disabled = this.draftPlayers.length <= 1;
      removeBtn.addEventListener('click', () => {
        if (this.draftPlayers.length <= 1) return;
        this.draftPlayers.splice(idx, 1);
        this.renderDesktopPlayersEditor();
        this.updateDraftHandicapPreview();
      });

      const topLine = document.createElement('div');
      topLine.className = 'player-row-top';
      topLine.append(colorBtn, nameInput, removeBtn);

      const bottomLine = document.createElement('div');
      bottomLine.className = 'player-row-bottom';
      bottomLine.append(teeGroup, hcpLabel);

      row.append(topLine, bottomLine);
      listEl.appendChild(row);
    });
  }

  private updateDraftHandicapPreview(): void {
    const previewEl = document.getElementById('handicap-preview');
    const first = this.draftPlayers[0];
    if (!previewEl || !first) return;
    const profile: PlayerSkillProfile = { handicap: first.handicap, tee: first.tee };
    const ids = ['driver', '7i', 'pw', 'lw'];
    const parts = ids
      .map((id) => CLUB_BAG.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => `${c.shortName} ${getScaledClubSpec(c, profile).nominalMeters} m`);
    const prefix = this.draftPlayers.length > 1 ? `${first.name.trim() || 'Spieler 1'}: ` : '';
    previewEl.textContent = prefix + parts.join(' · ');
  }

  private openMenuDialog(): void {
    const qualitySel = document.getElementById('select-quality') as HTMLSelectElement | null;
    if (qualitySel) qualitySel.value = this.quality;
    const themeSel = document.getElementById('select-theme') as HTMLSelectElement | null;
    if (themeSel) themeSel.value = this.activeTheme.id;
    const soundChk = document.getElementById('toggle-sound') as HTMLInputElement | null;
    if (soundChk) soundChk.checked = this.sound.enabled;
    const musicChk = document.getElementById('toggle-music') as HTMLInputElement | null;
    if (musicChk) musicChk.checked = this.sound.isMusicEnabled();
    const lengthSel = document.getElementById('select-round-length') as HTMLSelectElement | null;
    if (lengthSel) {
      const len = this.roundHoles.length;
      lengthSel.value = isRoundLength(len) ? String(len) : getActiveCourse().id === 'dortmund' ? '9' : '18';
    }
    this.draftPlayers = this.getCurrentRosterDraft();
    this.renderDesktopPlayersEditor();
    this.updateDraftHandicapPreview();
    this.syncCourseSelectorOptions();
    this.menuDialog?.showModal();
  }

  private bindUIEvents(): void {
    const menuDialog = this.menuDialog;
    const scorecardDialog = this.scorecardDialog;

    document.getElementById('btn-menu')?.addEventListener('click', () => {
      this.openMenuDialog();
    });

    document.getElementById('btn-add-player')?.addEventListener('click', () => {
      if (this.draftPlayers.length >= PLAYER_COLORS.length) return;
      const used = new Set(this.draftPlayers.map((p) => p.color.toLowerCase()));
      const nextColor =
        PLAYER_COLORS.find((c) => !used.has(c.toLowerCase())) ??
        PLAYER_COLORS[this.draftPlayers.length % PLAYER_COLORS.length];
      this.draftPlayers.push({
        name: '',
        color: nextColor,
        handicap: DEFAULT_PLAYER_PROFILE.handicap,
        tee: 'men'
      });
      this.renderDesktopPlayersEditor();
      this.updateDraftHandicapPreview();
    });

    for (const closeBtn of document.querySelectorAll<HTMLElement>('[data-close-dialog]')) {
      closeBtn.addEventListener('click', () => {
        const id = closeBtn.getAttribute('data-close-dialog');
        if (id) (document.getElementById(id) as HTMLDialogElement | null)?.close();
      });
    }

    document.getElementById('mode-drag-btn')?.addEventListener('click', () => this.swingInput.setMode('drag'));
    document.getElementById('mode-click-btn')?.addEventListener('click', () => this.swingInput.setMode('click'));

    document.getElementById('btn-club-prev')?.addEventListener('click', () => this.stepClub(1));
    document.getElementById('btn-club-next')?.addEventListener('click', () => this.stepClub(-1));

    for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-spin]')) {
      btn.addEventListener('click', () => {
        const spin = btn.dataset.spin as SpinMode | undefined;
        const club = CLUB_BAG[this.clubIdx];
        if (spin === 'bite' && club.loftDeg < 20) return;
        if (spin === 'roll' || spin === 'normal' || spin === 'bite') {
          this.setSpinMode(spin);
        }
      });
    }

    document.getElementById('btn-aim-left')?.addEventListener('click', () => this.adjustAim(0.045));
    document.getElementById('btn-aim-right')?.addEventListener('click', () => this.adjustAim(-0.045));

    document.getElementById('btn-green-grid')?.addEventListener('click', () => {
      this.toggleGrid();
    });

    document.getElementById('btn-flyover')?.addEventListener('click', () => this.cycleCameraMode());
    document.getElementById('toggle-music')?.addEventListener('change', (e) => {
      this.sound.setMusic((e.target as HTMLInputElement).checked);
    });

    const openScorecard = () => {
      this.refreshScorecard();
      if (menuDialog?.open) menuDialog.close();
      scorecardDialog?.showModal();
    };
    document.getElementById('btn-scorecard')?.addEventListener('click', openScorecard);
    document.getElementById('btn-view-card')?.addEventListener('click', openScorecard);

    document.getElementById('btn-next-hole')?.addEventListener('click', () => {
      if (this.customRound && this.activeHoleIdx + 1 === this.roundHoles.length) {
        this.startNewRound(this.roundHoles[0].number - 1, undefined, this.roundHoles.length);
        return;
      }
      const next = (this.activeHoleIdx + 1) % this.roundHoles.length;
      this.loadHole(next);
    });

    const courseSel = document.getElementById('select-course') as HTMLSelectElement | null;
    courseSel?.addEventListener('change', () => {
      const nextCourse = playableCourse(courseSel.value) ?? getActiveCourse();
      this.syncHoleOptions(nextCourse);
      const lengthSel = document.getElementById('select-round-length') as HTMLSelectElement | null;
      if (lengthSel) {
        lengthSel.value = nextCourse.id === 'dortmund' ? '9' : '18';
      }
    });

    document.getElementById('btn-apply-new-round')?.addEventListener('click', () => {
      const holeSel = document.getElementById('select-start-hole') as HTMLSelectElement;
      const lengthSel = document.getElementById('select-round-length') as HTMLSelectElement | null;
      const qualitySel = document.getElementById('select-quality') as HTMLSelectElement;
      const avatarSel = document.getElementById('select-avatar-style') as HTMLSelectElement;
      const themeSel = document.getElementById('select-theme') as HTMLSelectElement | null;
      const soundChk = document.getElementById('toggle-sound') as HTMLInputElement;
      const musicChk = document.getElementById('toggle-music') as HTMLInputElement | null;

      const selectedHole = Number(holeSel.value);
      const parsedLength = Number(lengthSel?.value);
      const roundLength = isRoundLength(parsedLength) ? parsedLength : undefined;
      const prevCourseId = getActiveCourse().id;
      const requestedCourseId = courseSel?.value ?? prevCourseId;
      const courseChanged = requestedCourseId !== prevCourseId;
      if (courseChanged) {
        setActiveCourse(requestedCourseId);
        this.syncCourseSelectorOptions();
      }

      const prevQuality = this.quality;
      const nextThemeId = (themeSel?.value as CourseThemeId | undefined) ?? this.activeTheme.id;
      const nextTheme = resolveCourseTheme(nextThemeId);
      const nextAvatarStyle = avatarSel.value as AvatarStyle | 'tour' | 'tour-pro';
      const themeChanged = nextThemeId !== this.activeTheme.id;

      const roster = this.draftPlayers.length > 0 ? this.draftPlayers : this.getCurrentRosterDraft();
      const cleanRoster = roster.map((p, idx) => ({
        name: p.name.trim().slice(0, 18),
        color: p.color || PLAYER_COLORS[idx % PLAYER_COLORS.length],
        handicap: Math.max(0, Math.min(54, Math.round(p.handicap))),
        tee: p.tee
      }));
      this.applyPlayerRoster(cleanRoster);
      saveDesktopPlayers(cleanRoster);
      this.cachedMarkers = null;
      this.quality = this.tvMode ? this.quality : qualitySel.value as GameQuality;
      this.sound.enabled = soundChk.checked;
      if (musicChk) this.sound.setMusic(musicChk.checked);

      const packAvatar = AVATAR_PRESETS[nextTheme.defaultAvatarPreset];
      if (nextAvatarStyle === 'tour-pro') {
        const pro = AVATAR_PRESETS['tour-pro'];
        this.avatarManualOverride = true;
        this.avatarStyle = pro.style;
        this.applyBaseAvatarConfig(pro);
      } else if (nextAvatarStyle === 'tour') {
        const tour = savedGolfer.preset === 'tour' ? savedGolfer as AvatarConfig : AVATAR_PRESETS.tour;
        this.avatarManualOverride = true;
        this.avatarStyle = tour.style;
        this.applyBaseAvatarConfig(tour);
      } else {
        this.avatarManualOverride = !themeChanged && nextAvatarStyle !== packAvatar.style;
        this.avatarStyle = this.avatarManualOverride ? nextAvatarStyle : packAvatar.style;
        if (this.avatarManualOverride) {
          this.applyBaseAvatarConfig({ ...packAvatar, style: this.avatarStyle });
        }
      }

      this.applyQualitySettings();
      this.courseBuilder.setTeeCategory(this.teeCategory);
      if (prevQuality !== this.quality || courseChanged) {
        this.courseBuilder.buildUnifiedCourseWorld(this.quality);
      }
      if (themeChanged) {
        this.switchStylePackWithOverlay(nextThemeId);
      } else if (themeSel) {
        this.applyTheme(nextThemeId);
      }

      menuDialog?.close();
      const holes = getActiveHoles();
      const targetIdx = Math.max(0, Math.min(holes.length - 1, selectedHole - 1));
      const useCustomRound = roundLength !== undefined && roundLength !== holes.length;
      this.startNewRound(targetIdx, undefined, useCustomRound ? roundLength : undefined);
    });

    // Canvas horizontal drag for quick aiming / camera glance
    let canvasDrag = false;
    let lastX = 0;
    this.canvas.addEventListener('pointerdown', (e) => {
      canvasDrag = true;
      lastX = e.clientX;
    });
    window.addEventListener('pointermove', (e) => {
      if (!canvasDrag || this.shotInProgress) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      this.adjustAim(-dx * (CLUB_BAG[this.clubIdx].isPutter ? 0.0015 : 0.0045));
    });
    window.addEventListener('pointerup', () => {
      canvasDrag = false;
    });

    // Mouse wheel zoom
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.tvMode || this.isDialogOpen()) return;
        e.preventDefault();
        this.adjustCameraZoom(e.deltaY * 0.004);
      },
      { passive: false }
    );

    // Menu camera sliders & reset
    const camZoomInput = document.getElementById('range-cam-zoom') as HTMLInputElement | null;
    camZoomInput?.addEventListener('input', () => {
      this.cameraZoomOffset = Math.max(-1.6, Math.min(5.5, Number(camZoomInput.value)));
      this.syncCameraControlsUI();
    });
    const camHeightInput = document.getElementById('range-cam-height') as HTMLInputElement | null;
    camHeightInput?.addEventListener('input', () => {
      this.cameraHeightOffset = Math.max(-1.1, Math.min(4.5, Number(camHeightInput.value)));
      this.syncCameraControlsUI();
    });
    document.getElementById('btn-reset-cam')?.addEventListener('click', () => {
      this.resetCameraOffsets();
    });

    const clubPill = document.getElementById('hud-club-pill');
    if (clubPill) {
      clubPill.style.cursor = 'pointer';
      clubPill.title = 'Click or press ↑/↓ (Q/E) to switch club';
      clubPill.addEventListener('click', () => this.stepClub(1));
    }

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'SELECT' || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (this.isDialogOpen()) return;

      this.keysPressed.add(e.code);

      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) {
        e.preventDefault();
        if (!e.repeat) {
          const direction = e.code === 'ArrowLeft' || e.code === 'KeyA' ? 1 : -1;
          this.adjustAim(direction * (CLUB_BAG[this.clubIdx].isPutter ? 0.28 : 1.1) / 60);
        }
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        this.stepClub(-1);
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        this.stepClub(1);
      } else if (e.code === 'Space') {
        e.preventDefault();
        this.swingInput.handleSpacebar();
      } else if (e.code === 'KeyQ') {
        this.stepClub(1);
      } else if (e.code === 'KeyE') {
        this.stepClub(-1);
      } else if (e.code === 'Equal' || e.code === 'NumpadAdd' || e.code === 'KeyX' || e.key === '+') {
        this.adjustCameraZoom(-0.45);
      } else if (e.code === 'Minus' || e.code === 'NumpadSubtract' || e.code === 'KeyZ' || e.key === '-') {
        this.adjustCameraZoom(0.45);
      } else if (e.code === 'KeyR' || e.code === 'Digit0') {
        this.resetCameraOffsets(true);
      } else if (e.code === 'KeyV') {
        this.cycleCameraMode();
      } else if (e.code === 'KeyG') {
        this.toggleGrid();
      } else if (e.code === 'KeyC') {
        const club = CLUB_BAG[this.clubIdx];
        if (club.isPutter) return;
        const order: SpinMode[] = club.loftDeg < 20 ? ['roll', 'normal'] : ['roll', 'normal', 'bite'];
        const next = order[(order.indexOf(this.spinMode) + 1) % order.length];
        this.setSpinMode(next);
      } else if (e.code === 'KeyM') {
        this.openMenuDialog();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysPressed.delete(e.code);
    });
    window.addEventListener('blur', () => this.keysPressed.clear());
  }

  private syncCourseSelectorOptions(): void {
    const course = getActiveCourse();
    document.title = `Sofa Open · ${course.name}`;
    const menuTitle = document.getElementById('menu-course-title');
    if (menuTitle) menuTitle.textContent = course.name;
    const scorecardTitle = document.getElementById('scorecard-title');
    if (scorecardTitle) scorecardTitle.textContent = `Scorecard — ${course.name}`;

    const courseSel = document.getElementById('select-course') as HTMLSelectElement | null;
    if (courseSel) {
      courseSel.innerHTML = '';
      for (const c of getAvailableCourses()) {
        if (!playableCourse(c.id) || c.holesCount === 0) continue;
        courseSel.add(new Option(`${c.name} (${c.holesCount} Löcher)`, c.id));
      }
      courseSel.value = course.id;
    }

    this.syncHoleOptions(course);
  }

  private syncHoleOptions(course: ReturnType<typeof getActiveCourse>): void {
    const holeSel = document.getElementById('select-start-hole') as HTMLSelectElement | null;
    if (holeSel) {
      holeSel.innerHTML = '';
      for (const h of course.holes) {
        holeSel.add(new Option(`Loch ${holeLabel(h)} — Par ${h.par} (${h.distanceMen} m)`, String(h.number)));
      }
      holeSel.value = String(getActiveCourse().id === course.id ? this.activeHole.number : 1);
    }
  }

  private get activeHole(): HoleDefinition {
    return this.roundHoles[this.activeHoleIdx];
  }

  private get currentShotState(): ActivePlayerShotState {
    return this.holeStates[this.currentTurnIdx];
  }

  private startNewRound(startHoleIdx: number, save?: RoundSave, length?: number): void {
    window.clearTimeout(this.pendingResetTimer);
    if (getActiveCourse().id === 'castrop') {
      length ??= 18;
    }
    this.sound.setCourse(getActiveCourse().id);
    if (this.musicAutoUnlocked !== true) {
      this.musicAutoUnlocked = true;
      const unlockAudio = () => this.sound.unlock();
      window.addEventListener('pointerdown', unlockAudio, { passive: true });
      window.addEventListener('keydown', unlockAudio, { passive: true });
    }
    this.customRound = length !== undefined;
    this.roundHoles = length
      ? roundSequence(getActiveHoles(), startHoleIdx + 1, length)
      : getActiveHoles();
    const holes = this.roundHoles;
    this.players = save?.players ?? Array.from({ length: this.playerCount }, (_, idx) => ({
      name: this.customPlayerNames[idx]?.trim() || `Spieler ${idx + 1}`,
      handicap: this.customHandicaps[idx] ?? this.playerProfile.handicap,
      tee: this.customTees[idx] ?? this.teeCategory,
      color: this.customColors[idx] ?? PLAYER_COLORS[idx % PLAYER_COLORS.length],
      scores: holes.map(() => null)
    }));
    document.documentElement.classList.remove('has-last-shot');
    document.getElementById('hud-last-dist')!.textContent = '—';
    document.getElementById('hud-last-shape')!.textContent = '—';
    this.loadHole(this.customRound ? (save?.roundHole ?? 1) - 1 : startHoleIdx, save);
  }

  private loadHole(holeIdx: number, save?: RoundSave): void {
    window.clearTimeout(this.pendingResetTimer);
    window.clearTimeout(this.shotResultTimer);
    this.result.hidden = true;
    this.flightReadout.hidden = true;
    this.impact.points.visible = false;
    this.activeHoleIdx = holeIdx;
    const hole = this.activeHole;
    const hcCard = document.getElementById('hole-complete-card')!;
    hcCard.hidden = true;

    this.courseBuilder.setTeeCategory(this.teeCategory);
    this.courseBuilder.setActiveHole(hole);

    // Center shadow frustum over active hole with dramatic diagonal hole sun alignment
    const tee = getTeePosition(hole, this.teeCategory);
    const pin = getPinPosition(hole);
    this.pinBaseYawRad = Math.atan2(pin.x - tee.x, pin.z - tee.z);
    this.holeSunAzimuthRad = this.pinBaseYawRad + 1.05;
    this.updateSunShadowFocus(tee.x * 0.7 + pin.x * 0.3, tee.z * 0.7 + pin.z * 0.3);

    // Generate breezy Dortmund racecourse wind
    this.windAngleRad = save?.wind ?? Math.random() * Math.PI * 2;
    this.windSpeed = save?.speed ?? Number((1.2 + Math.random() * 4.4).toFixed(1));
    this.windVec.set(
      Math.sin(this.windAngleRad) * this.windSpeed,
      Math.cos(this.windAngleRad) * this.windSpeed
    );

    this.cupDrop = 0;
    // Desktop practice starts on real terrain, searching outwards from the flag.
    let practiceStart: { x: number; z: number } | undefined;
    if (!save && this.practiceLie && ['rough', 'bunker', 'fairway', 'green'].includes(this.practiceLie)) {
      for (let r = this.practiceLie === 'green' ? 1 : 12; r <= 110 && !practiceStart; r++) {
        for (let i = 0; i < 96; i++) {
          const angle = this.pinBaseYawRad + i * Math.PI / 48;
          const x = pin.x - Math.sin(angle) * r;
          const z = pin.z - Math.cos(angle) * r;
          if (sampleHoleTerrain(hole, x, z).surface === this.practiceLie) {
            practiceStart = { x, z };
            break;
          }
        }
      }
    }

    // Initialize each player's ball on their own tee (men = yellow, women = red)
    this.holeStates = this.players.map((player, idx) => {
      const playerTee = player.tee ?? this.teeCategory;
      const pTee = practiceStart ?? getTeePosition(hole, playerTee);
      const ball = createInitialBallState(hole, pTee.x, pTee.z);
      const teeHeight = sampleHoleTerrain(hole, pTee.x, pTee.z, playerTee).height;
      ball.pos.y = teeHeight + 0.042;
      const saved = save?.balls[idx];
      if (saved) {
        ball.pos.set(saved.x, saved.y, saved.z);
        ball.surface = saved.surface;
        ball.holedOut = saved.holed;
      }
      return {
        playerIdx: idx,
        ball,
        strokes: saved?.strokes ?? 0,
        holedOut: ball.holedOut,
        lastSafePos: ball.pos.clone()
      };
    });

    this.currentTurnIdx = 0;
    if (save && this.holeStates.every(s => s.holedOut)) this.turnId++;
    this.shotInProgress = false;
    this.cameraMode = 'address';
    this.clearTrail();

    this.prepareNextTurn();
    this.snapCameraImmediate();
    this.requestShadowMapUpdate();
    this.showCallout(`LOCH ${holeLabel(hole)} • PAR ${hole.par}`, 'default', 1800);
  }

  private applyBaseAvatarConfig(config: AvatarConfig): void {
    this.avatarBaseConfig = config;
    this.avatarOutfitColor = null;
    this.applyPlayerAvatar(true);
  }

  private applyPlayerAvatar(force = false): void {
    const state = this.holeStates[this.currentTurnIdx];
    const activePlayer = state ? this.players[state.playerIdx] : undefined;
    const color = (this.players.length > 1 || this.customColors.length) && activePlayer ? activePlayer.color ?? null : null;
    const tee: TeeBoxCategory = activePlayer?.tee ?? this.teeCategory;
    const gender: AvatarGender = tee === 'women' ? 'female' : 'male';
    if (!force && color === this.avatarOutfitColor && gender === this.avatarGender) return;
    this.avatarOutfitColor = color;
    this.avatarGender = gender;
    const base = this.avatarBaseConfig;
    const genderOutfit = gender === 'female' ? DEFAULT_FEMALE_OUTFIT : DEFAULT_MALE_OUTFIT;
    const mergedColors = base.preset === 'tour-pro'
      ? { ...genderOutfit, skin: base.colors.skin }
      : { ...base.colors, ...(gender === 'female' ? { hair: DEFAULT_FEMALE_OUTFIT.hair, pants: DEFAULT_FEMALE_OUTFIT.pants } : {}) };
    this.avatar.applyConfig(color ? {
      ...base,
      gender,
      colors: { ...mergedColors, shirt: color, cap: color }
    } : {
      ...base,
      gender,
      colors: mergedColors
    });
  }

  private prepareNextTurn(): void {
    const hole = this.activeHole;
    const pin = getPinPosition(hole);

    const { bestIdx, maxDist } = nextPlayer(this.holeStates, pin);
    if (bestIdx === -1) {
      this.onHoleFinished();
      return;
    }

    this.currentTurnIdx = bestIdx;
    const activePlayer = this.players[bestIdx];
    const activeTee: TeeBoxCategory = activePlayer.tee ?? this.teeCategory;
    this.teeCategory = activeTee;
    this.courseBuilder.setTeeCategory(activeTee);
    if (this.customHandicaps.length) {
      this.playerProfile = { handicap: activePlayer.handicap, tee: activeTee };
      this.syncHandicapUI();
    } else {
      this.playerProfile = { ...this.playerProfile, tee: activeTee };
    }
    this.turnId++;
    this.gridOverride = undefined;
    this.hideSwingMeter();
    this.practiceResultShown = false;
    this.applyPlayerAvatar();
    if (this.tvHintEl) this.tvHintEl.hidden = true;
    document.body.classList.remove('in-flight', 'finished');
    this.flightReadout.hidden = true;
    const state = this.currentShotState;
    state.lastSafePos.copy(state.ball.pos);

    const ballGroundY = Math.max(
      sampleHoleTerrain(hole, state.ball.pos.x, state.ball.pos.z, this.teeCategory).height,
      this.courseBuilder.sampleRenderedHeight(state.ball.pos.x, state.ball.pos.z)
    );
    this.ballShadow.position.set(state.ball.pos.x, ballGroundY + 0.02, state.ball.pos.z);
    this.ballShadow.scale.setScalar(1);
    (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = 0.42;
    this.ballShadow.visible = true;

    this.aimYawRad = Math.atan2(pin.x - state.ball.pos.x, pin.z - state.ball.pos.z);
    this.canvasOrbitYawOffset = 0;

    const dirX = Math.sin(this.aimYawRad);
    const dirZ = Math.cos(this.aimYawRad);
    this.updateSunShadowFocus(state.ball.pos.x + dirX * 32, state.ball.pos.z + dirZ * 32);
    if (this.activeTheme.id === 'golden-hour') {
      this.updateEnvironmentIBL();
      this.requestShadowMapUpdate();
    }

    const isOnGreen = state.ball.surface === 'green';
    const isInBunker = state.ball.surface === 'bunker';
    this.clubIdx = selectRecommendedClubIndex(
      maxDist,
      isOnGreen,
      isInBunker,
      state.ball.surface,
      this.playerProfile,
      state.strokes
    );
    this.setSpinMode('normal', true);
    this.cachedMarkers = null;

    this.syncVisualBallPosition(state, ballGroundY);
    this.ballMesh.visible = true;

    this.avatar.root.visible = true;
    this.avatar.setClubVisual(CLUB_BAG[this.clubIdx]);
    this.alignAvatarToBall(state.ball.pos, ballGroundY);
    this.avatar.resetToIdle();

    this.swingInput.setEnabled(true);
    this.updateAimVisuals();
    this.updateHUD();
    this.requestShadowMapUpdate();
  }

  private hideSwingMeter(): void {
    window.clearTimeout(this.swingMeterTimer);
    if (!this.tvMode || !this.currentShotState) {
      this.powerBar.hidden = true;
      return;
    }
    // Keep the left swing bar visible at address with the active lie limit shown.
    this.showSwingMeter(0, 0, 0, 'SCHWUNG');
  }

  private showSwingMeter(power: number, face: number, spin: number, mode: string): void {
    if (!this.tvMode || !this.currentShotState) return;
    window.clearTimeout(this.swingMeterTimer);
    this.powerBar.hidden = false;
    const strength = Number.isFinite(power) ? THREE.MathUtils.clamp(power, 0, 1) : 0;
    const faceDeg = Number.isFinite(face) ? THREE.MathUtils.clamp(face, -25, 25) : 0;
    const direction = faceDeg / 25;
    const club = CLUB_BAG[this.clubIdx];
    const shortGame = Boolean(club.isPutter || club.isChip);
    this.swingSpinText.hidden = shortGame;
    const sideSpin = !shortGame && Number.isFinite(spin) ? THREE.MathUtils.clamp(spin, -1, 1) : 0;
    const endY = 222 - 200 * strength;
    const endX = 64 + (direction * 20 + sideSpin * 30) * strength;
    const controlX = 64 + direction * 20 * strength;
    this.swingCurve.setAttribute('d', `M64 222 Q${controlX} ${(222 + endY) / 2} ${endX} ${endY}`);
    this.swingTip.setAttribute('cx', String(endX));
    this.swingTip.setAttribute('cy', String(endY));
    const over = strength > swingLimit(this.currentShotState.ball.surface, club);
    this.swingModeText.textContent = over ? 'ÜBERZOGEN' : mode;
    this.swingPowerText.style.color = over ? '#ff7968' : '';
    this.swingPowerText.textContent = `${Math.round(strength * 100)} %`;
    this.swingDirectionText.textContent = Math.abs(faceDeg) < 0.5 ? 'Geradeaus' : `${Math.abs(faceDeg).toFixed(1)}° ${faceDeg < 0 ? 'links' : 'rechts'}`;
    this.swingSpinText.textContent = Math.abs(sideSpin) < 0.005 ? 'Spin neutral' : `${sideSpin < 0 ? 'Hook' : 'Slice'} ${Math.round(Math.abs(sideSpin) * 100)} %`;
  }

  private swingPreviewActive = false;

  private handleSwingPreview(preview: SwingPreviewState, spin = 0, practice = false): void {
    if (this.shotInProgress) return;
    if (preview.active || this.swingPreviewActive) this.avatar.setLiveBackswing(preview.backswing, THREE.MathUtils.clamp(preview.faceAngleDeg, -18, 18));
    if (this.quality === 'high' && (preview.active || this.swingPreviewActive)) this.requestShadowMapUpdate();
    this.swingPreviewActive = preview.active;
    if (preview.active) {
      this.showSwingMeter(preview.backswing, preview.faceAngleDeg, spin, practice ? 'PROBESCHWUNG' : 'LIVE-SCHWUNG');
    } else {
      this.hideSwingMeter();
    }
  }

  private executeShot(shot: ShotCommand, measured?: CastShotPayload): void {
    if (this.shotInProgress) return;
    const state = this.currentShotState;
    const club = CLUB_BAG[this.clubIdx];

    this.shotInProgress = true;
    this.avatar.root.visible = true;
    window.clearTimeout(this.shotResultTimer);
    this.result.hidden = true;
    this.flightReadout.hidden = true;
    this.practiceResultShown = false;
    this.showSwingMeter(shot.power, measured?.deviationDeg ?? shot.faceAngleDeg, measured?.sideSpin ?? 0, 'SCHLAG');
    this.swingMeterTimer = window.setTimeout(() => this.hideSwingMeter(), 1800);
    this.lastFlightUpdate = -1;
    this.swingInput.setEnabled(false);
    this.aimLine.visible = false;
    this.targetRing.visible = false;
    this.cameraMode = 'address';

    this.shotStartPos.copy(state.ball.pos);
    this.shotFrames = 0;
    this.flightTime = 0;
    this.followYaw = this.aimYawRad;
    this.returnOrbit = undefined;
    this.shotStartWallMs = performance.now();
    this.clearTrail();
    this.appendTrailPoint(state.ball.pos);

    state.strokes += 1;
    this.updateHUD();

    const pin = getPinPosition(this.activeHole);
    const distToPin = Math.hypot(state.ball.pos.x - pin.x, state.ball.pos.z - pin.z);
    const effectiveMax = getEffectiveClubMaxMeters(
      club,
      distToPin,
      state.ball.surface,
      this.playerProfile
    );
    const activeSpin = shot.spinMode ?? this.spinMode;

    this.avatar.triggerSwing(
      shot.power,
      shot.faceAngleDeg,
      () => {
        // Ball impact!
        document.body.classList.add('in-flight');
        this.courseBuilder.setGreenGridVisible(false);
        this.teePegMesh.visible = false;
        const sand = state.ball.surface === 'bunker';
        this.sound.playClubHit(shot.power, club, sand, shot.sweetSpot);
        if (!club.isPutter && (sand || state.ball.surface === 'rough' || state.ball.surface === 'fairway')) {
          this.impact.emit(this.ballMesh.position, sand ? 'bunker' : 'grass', this.aimYawRad, shot.power);
        }
        launchBall(
          state.ball,
          this.activeHole,
          club,
          this.aimYawRad,
          { ...shot, spinMode: activeSpin },
          effectiveMax,
          this.playerProfile
        );

        const shapeEl = document.getElementById('hud-last-shape')!;
        if (shot.power > swingLimit(state.ball.surface, club) && swingLimit(state.ball.surface, club) < 1) {
          shapeEl.textContent = 'Überzogen';
          this.showCallout('ÜBERZOGEN', 'hazard', 1100);
        } else if (club.isPutter || club.isChip) shapeEl.textContent = club.isPutter ? 'Putt' : 'Chip';
        else {
          const curveVal = shot.sideSpin !== undefined ? shot.sideSpin : shot.faceAngleDeg / 16;
          if (Math.abs(curveVal) < 0.12) shapeEl.textContent = 'Gerade';
          else if (curveVal < 0) shapeEl.textContent = 'Draw / Hook';
          else shapeEl.textContent = 'Fade / Slice';
        }
      }
    );
  }

  private alignAvatarToBall(ballPos: THREE.Vector3, knownGroundY?: number): void {
    const renderedBallGroundY =
      knownGroundY ?? this.courseBuilder.sampleRenderedHeight(ballPos.x, ballPos.z);
    const effectiveBallY = Math.max(ballPos.y, renderedBallGroundY + 0.042);
    const stance = this.avatar.getStancePosition(ballPos, this.aimYawRad);
    const stanceGroundY = this.courseBuilder.sampleRenderedHeight(stance.x, stance.z);
    this.avatar.alignToShot(
      new THREE.Vector3(ballPos.x, effectiveBallY, ballPos.z),
      this.aimYawRad,
      stanceGroundY,
      this.teePegMesh.visible ? 0.036 : 0
    );
    if (this.quality === 'high') this.requestShadowMapUpdate();
  }

  private clubAllowed(index: number): boolean {
    const state = this.currentShotState;
    return index >= 0 && canPlayClub(CLUB_BAG[index], state.ball.surface, state.strokes);
  }

  private stepClub(delta: number): void {
    if (this.shotInProgress) return;
    do {
      this.clubIdx = (this.clubIdx + delta + CLUB_BAG.length) % CLUB_BAG.length;
    } while (!this.clubAllowed(this.clubIdx));
    const club = CLUB_BAG[this.clubIdx];
    const spin = resolveEffectiveSpinMode(club, this.spinMode);
    if (spin !== this.spinMode) this.setSpinMode(spin, true);
    this.avatar.setClubVisual(club);
    this.syncVisualBallPosition(this.currentShotState);
    this.alignAvatarToBall(this.currentShotState.ball.pos);
    this.updateAimVisuals();
    this.updateHUD();
  }

  private syncVisualBallPosition(state: ActivePlayerShotState, knownGroundY?: number): void {
    const club = CLUB_BAG[this.clubIdx];
    const groundY =
      knownGroundY ?? this.courseBuilder.sampleRenderedHeight(state.ball.pos.x, state.ball.pos.z);
    const onTeePeg = !this.shotInProgress && state.ball.surface === 'tee' && !club.isPutter;
    this.teePegMesh.visible = onTeePeg;
    if (onTeePeg) {
      this.teePegMesh.position.set(state.ball.pos.x, groundY + 0.022, state.ball.pos.z);
    }
    const visualY = Math.max(state.ball.pos.y, groundY + 0.042);
    this.ballMesh.position.set(
      state.ball.pos.x,
      visualY + (this.ballVisualRadius - 0.042) + (onTeePeg ? 0.036 : 0),
      state.ball.pos.z
    );
  }

  private adjustAim(deltaRad: number): void {
    if (this.shotInProgress) return;
    this.aimYawRad += deltaRad;
    this.alignAvatarToBall(this.currentShotState.ball.pos);
    this.updateAimVisuals();
    this.updateDirectionHUD();
  }

  private cycleCameraMode(): void {
    if (this.shotInProgress) return;
    const order: CameraMode[] = ['address', 'green', 'flyover'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
    this.avatar.root.visible = next === 'address';
    this.updateHUD();
  }

  private setSpinMode(mode: SpinMode, silent = false): void {
    this.spinMode = resolveEffectiveSpinMode(CLUB_BAG[this.clubIdx], mode);
    this.cachedMarkers = null;
    for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-spin]')) {
      btn.classList.toggle('is-active', btn.dataset.spin === this.spinMode);
    }
    if (!silent && !this.shotInProgress && this.holeStates.length > 0) {
      this.updateAimVisuals();
      this.updateHUD();
    }
  }

  private syncHandicapUI(): void {
    const hcp = this.playerProfile.handicap;
    const input = document.getElementById('range-handicap') as HTMLInputElement | null;
    if (input) input.value = String(hcp);
    const valEl = document.getElementById('val-handicap');
    if (valEl) valEl.textContent = `HCP ${hcp}`;
    const previewEl = document.getElementById('handicap-preview');
    if (previewEl) {
      const ids = ['driver', '7i', 'pw', 'lw'];
      const parts = ids
        .map((id) => CLUB_BAG.find((c) => c.id === id))
        .filter((c): c is NonNullable<typeof c> => Boolean(c))
        .map((c) => `${c.shortName} ${getScaledClubSpec(c, this.playerProfile).nominalMeters} m`);
      previewEl.textContent = parts.join(' · ');
    }
  }

  private getPinMarkers(distToPin: number, effectiveMax: number): PinPowerMarkers {
    const state = this.currentShotState;
    const club = CLUB_BAG[this.clubIdx];
    const key = [
      this.activeHole.number,
      state.ball.pos.x.toFixed(2),
      state.ball.pos.z.toFixed(2),
      club.id,
      this.spinMode,
      this.playerProfile.handicap,
      Math.round(distToPin * 10),
      effectiveMax
    ].join('|');
    if (this.cachedMarkers && this.cachedMarkersKey === key) {
      return this.cachedMarkers;
    }
    const pin = getPinPosition(this.activeHole);
    const pinYawRad = Math.atan2(pin.x - state.ball.pos.x, pin.z - state.ball.pos.z);
    this.cachedMarkersKey = key;
    this.cachedMarkers = solvePinPowerMarkers(
      this.activeHole,
      state.ball.pos,
      club,
      pinYawRad,
      distToPin,
      this.spinMode,
      effectiveMax,
      this.playerProfile,
      state.ball.surface,
      this.windVec
    );
    return this.cachedMarkers;
  }

  private updateAimVisuals(): void {
    const state = this.currentShotState;
    const club = CLUB_BAG[this.clubIdx];
    const pin = getPinPosition(this.activeHole);
    const distToPin = Math.hypot(state.ball.pos.x - pin.x, state.ball.pos.z - pin.z);
    const effectiveMax = getEffectiveClubMaxMeters(
      club,
      distToPin,
      state.ball.surface,
      this.playerProfile
    );

    const geometry = this.aimLine.geometry;
    const starts = geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute;
    const ends = geometry.attributes.instanceEnd as THREE.InterleavedBufferAttribute;
    let pointCount = 0;
    const addPoint = (x: number, y: number, z: number): void => {
      if (pointCount > 0) ends.setXYZ(pointCount - 1, x, y, z);
      starts.setXYZ(pointCount, x, y, z);
      pointCount++;
    };
    let simCarryPos: THREE.Vector3 | null = null;
    let simCarryDist = 0;


    if (club.isPutter) {
      // Straight putting guide line (no physics simulation needed)
      const straightLen = Math.min(effectiveMax, Math.max(4, distToPin * 1.15));
      const dirX = Math.sin(this.aimYawRad);
      const dirZ = Math.cos(this.aimYawRad);
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const d = (straightLen * i) / steps;
        const px = state.ball.pos.x + dirX * d;
        const pz = state.ball.pos.z + dirZ * d;
        const py = this.courseBuilder.sampleRenderedHeight(px, pz) + 0.06;
        addPoint(px, py, pz);
      }
    } else {
      const sim = computeFastShotEstimate(
        this.activeHole,
        state.ball.pos,
        club,
        this.aimYawRad,
        1,
        this.spinMode,
        effectiveMax,
        this.playerProfile,
        state.ball.surface,
        this.windVec
      );
      simCarryPos = sim.carryPos;
      simCarryDist = sim.carryDist;


      for (let idx = 0; idx < sim.carryPoints.length; idx++) {
        const p = sim.carryPoints[idx];
        const groundH = this.courseBuilder.sampleRenderedHeight(p.x, p.z);
        const minOffset = idx === 0 ? 0.04 : 0.05;
        addPoint(p.x, Math.max(p.y, groundH + minOffset), p.z);
      }
      if (pointCount < 2) {
        const end = sim.carryPos;
        addPoint(end.x,
          Math.max(end.y, this.courseBuilder.sampleRenderedHeight(end.x, end.z) + 0.06), end.z);
      }
    }


    geometry.instanceCount = Math.max(0, pointCount - 1);
    starts.data.needsUpdate = true;
    this.aimLine.visible = !this.shotInProgress;

    if (!this.shotInProgress && !club.isPutter && simCarryPos) {
      this.landingPoint = simCarryPos;
      const carryGroundY = this.courseBuilder.sampleRenderedHeight(simCarryPos.x, simCarryPos.z);
      const ringScale = Math.max(0.85, Math.min(4, simCarryDist / 48));
      this.targetRing.scale.setScalar(ringScale);
      this.targetRing.position.set(simCarryPos.x, Math.max(simCarryPos.y, carryGroundY) + 0.06, simCarryPos.z);
      this.targetRing.visible = true;
    } else {
      this.landingPoint = null;
      this.targetRing.visible = false;
    }

  }

  private clearTrail(): void {
    this.trailPointCount = 0;
    this.trailLine.geometry.setDrawRange(0, 0);
  }

  private appendTrailPoint(point: THREE.Vector3): void {
    if (this.trailPointCount > 0 && this.lastTrailPoint.distanceToSquared(point) <= 0.65 * 0.65) return;
    if (this.trailPointCount === this.maxTrailPoints) {
      this.trailPositions.copyWithin(0, 3);
      this.trailPointCount--;
    }
    const offset = this.trailPointCount++ * 3;
    this.trailPositions[offset] = point.x;
    this.trailPositions[offset + 1] = point.y;
    this.trailPositions[offset + 2] = point.z;
    this.lastTrailPoint.copy(point);
    this.trailLine.geometry.attributes.position.needsUpdate = true;
    this.trailLine.geometry.setDrawRange(0, this.trailPointCount);
  }

  private showCallout(text: string, variant: 'default' | 'gold' | 'hazard' = 'default', durationMs = 2000): void {
    const el = document.getElementById('hud-callout')!;
    el.textContent = text;
    el.hidden = false;
    el.className = 'hud-callout';
    if (variant === 'gold') el.classList.add('is-gold');
    if (variant === 'hazard') el.classList.add('is-hazard');
    window.clearTimeout(this.calloutTimer);
    this.calloutTimer = window.setTimeout(() => {
      el.hidden = true;
    }, durationMs);
  }

  private onShotSettled(): void {
    const state = this.currentShotState;
    const hole = this.activeHole;
    const pin = getPinPosition(hole);
    const distMoved = Math.hypot(
      state.ball.pos.x - this.shotStartPos.x,
      state.ball.pos.z - this.shotStartPos.z
    );
    document.body.classList.remove('in-flight');
    this.flightReadout.hidden = true;
    this.clearTrail();
    if (!state.ball.holedOut && state.ball.hazard === 'none') {
      const remaining = Math.hypot(state.ball.pos.x - pin.x, state.ball.pos.z - pin.z);
      const fmt = (v: number) => v.toFixed(v < 10 ? 2 : 1).replace('.', ',') + ' m';
      const carry = state.ball.carryDistance;
      this.resultDistance.textContent = fmt(distMoved);
      this.resultCarryRoll.hidden = carry <= 0;
      this.resultCarry.textContent = fmt(carry);
      this.resultRoll.textContent = fmt(distMoved - carry);
      this.resultRemaining.hidden = this.players.length <= 1;
      this.resultRemaining.textContent = `Rest ${fmt(remaining)}`;
      this.result.hidden = false;
      window.clearTimeout(this.shotResultTimer);
      this.shotResultTimer = window.setTimeout(() => { this.result.hidden = true; }, 2200);
    }
    document.documentElement.classList.add('has-last-shot');
    document.getElementById('hud-last-dist')!.textContent = `${Math.round(distMoved)} m`;

    if (state.ball.holedOut) {
      state.holedOut = true;
      this.players[state.playerIdx].scores[this.activeHoleIdx] = state.strokes;
      const res = getScoreLabel(state.strokes, hole.par);
      this.sound.playCupRattle();
      this.sound.playFanfare(state.strokes <= hole.par);
      this.showCallout(state.strokes > 1 && distMoved > 12 ? `CHIP IN! ${res.label}` : res.label, 'gold', 2400);
      this.shotInProgress = false;
      this.completeCastShotIfPending({ scoreLabel: res.label });
      this.pendingResetTimer = window.setTimeout(() => {
        this.prepareNextTurn();
        const holeFinished = this.holeStates.every((s) => s.holedOut);
        if (!holeFinished) {
          this.postToCastParent({ type: 'turn', ...this.getTelemetry(true) });
          if (this.players.length > 1) {
            this.showCallout(`${this.players[this.currentShotState.playerIdx].name.toUpperCase()} IST DRAN`, 'default', 1600);
          }
        }
      }, 1700);
      return;
    }

    const prevPlayerIdx = state.playerIdx;
    const distToPin = Math.hypot(state.ball.pos.x - pin.x, state.ball.pos.z - pin.z);
    let hazard: 'water' | 'ob' | undefined;
    let specialCalloutShown = false;

    if (state.ball.hazard === 'water' || state.ball.hazard === 'ob') {
      hazard = state.ball.hazard;
      if (hazard === 'water') {
        this.sound.playWaterSplash();
        this.impact.emit(state.ball.pos, 'water', 0, 1);
        this.ballMesh.visible = this.ballShadow.visible = false;
      }
      const reason =
        hazard === 'water' ? 'water' : (getHazardReason(hole, state.ball.pos.x, state.ball.pos.z) ?? 'ob');
      const reasonMsg =
        reason === 'water'
          ? 'WASSER · +1 Strafschlag'
          : reason === 'deep_rough'
            ? 'UNSPIELBAR · +1 Strafschlag'
            : reason === 'track'
              ? 'RENNBAHN · +1 Strafschlag'
              : 'AUS · +1 Strafschlag';
      this.showCallout(reasonMsg, 'hazard', 2400);

      const settledState = state;
      const settledHole = hole;
      const settledHazard = hazard;
      const settledPrevPlayerIdx = prevPlayerIdx;
      window.clearTimeout(this.pendingResetTimer);
      this.pendingResetTimer = window.setTimeout(() => {
        if (this.activeHole !== settledHole) return;
        settledState.strokes += 1;
        settledState.ball = createInitialBallState(
          settledHole,
          settledState.lastSafePos.x,
          settledState.lastSafePos.z
        );
        this.shotInProgress = false;
        this.prepareNextTurn();
        if (this.players.length > 1 && this.currentShotState.playerIdx !== settledPrevPlayerIdx) {
          this.showCallout(
            `${this.players[this.currentShotState.playerIdx].name.toUpperCase()} IST DRAN`,
            'default',
            1600
          );
        }
        this.completeCastShotIfPending({ hazard: settledHazard });
      }, 1650);
      return;
    } else {
      if (state.ball.surface === 'green' && distMoved > 28) {
        this.showCallout(distToPin < 3.5 ? 'STARKE ANNÄHERUNG!' : 'AUF DEM GRÜN!', 'default', 1800);
        specialCalloutShown = true;
      } else if (distMoved > 150 && state.ball.surface === 'fairway') {
        this.showCallout('GUTER SCHLAG!', 'default', 1500);
        specialCalloutShown = true;
      }
    }

    this.shotInProgress = false;
    this.prepareNextTurn();
    // A linear camera move to the opposite side would pass through the ball.
    if (this.currentShotState === state && distToPin < 36) {
      const dx = this.camera.position.x - state.ball.pos.x;
      const dz = this.camera.position.z - state.ball.pos.z;
      const yaw = Math.atan2(dx, dz);
      if (Math.cos(yaw - this.aimYawRad) > 0) {
        this.returnOrbit = { elapsed: 0, yaw, radius: Math.hypot(dx, dz),
          height: this.camera.position.y, look: this.currentLookAt.clone() };
      }
    }
    if ((!specialCalloutShown || this.tvMode) && this.players.length > 1 && this.currentShotState.playerIdx !== prevPlayerIdx) {
      this.showCallout(`${this.players[this.currentShotState.playerIdx].name.toUpperCase()} IST DRAN`, 'default', 1600);
    }
    this.completeCastShotIfPending(hazard ? { hazard } : {});
  }

  private onHoleFinished(): void {
    const hole = this.activeHole;
    document.body.classList.add('finished');
    this.courseBuilder.setGreenGridVisible(false);
    const p0 = this.players[0];
    const strokes = p0.scores[this.activeHoleIdx] ?? this.holeStates[0].strokes;
    const { label } = getScoreLabel(strokes, hole.par);

    let totalDiff = 0;
    const holes = this.roundHoles;
    p0.scores.forEach((s, idx) => {
      if (s !== null && holes[idx]) totalDiff += s - holes[idx].par;
    });

    const isSolo = this.players.length === 1;
    document.getElementById('hc-result-label')!.textContent = isSolo ? label : 'LOCH BEENDET';
    document.getElementById('hc-title')!.textContent = `Loch ${holeLabel(hole)} beendet`;
    document.getElementById('hc-summary')!.textContent =
      isSolo
        ? `${strokes} Schläge · Gesamt ${formatRelativeToPar(totalDiff)}`
        : this.players.map((p, idx) => `${p.name}: ${p.scores[this.activeHoleIdx] ?? this.holeStates[idx].strokes}`).join(' · ');

    const nextBtn = document.getElementById('btn-next-hole')!;
    nextBtn.textContent = this.activeHoleIdx === holes.length - 1 ? 'Erneut spielen' : 'Nächstes Loch';

    document.getElementById('hole-complete-card')!.hidden = false;
    this.postToCastParent({ type: 'holeComplete', scoreLabel: label, ...this.getTelemetry(true) });
  }

  private refreshScorecard(): void {
    const table = document.getElementById('scorecard-table') as HTMLTableElement;
    renderScorecardTable(table, this.players, this.teeCategory, this.activeHoleIdx, this.roundHoles);
  }

  private updatePinDistance(distance: number): void {
    this.range.textContent = distance < 1
      ? `${Math.round(distance * 100)} cm`
      : `${distance.toFixed(distance < 10 ? 2 : 0).replace('.', ',')} m`;
  }

  private updateHUD(): void {
    const hole = this.activeHole;
    const state = this.currentShotState;
    const player = this.players[state.playerIdx];
    const club = CLUB_BAG[this.clubIdx];
    const pin = getPinPosition(hole);
    const distToPin = Math.hypot(state.ball.pos.x - pin.x, state.ball.pos.z - pin.z);
    const displayDist = distToPin < 1 ? Math.round(distToPin * 100) : distToPin.toFixed(distToPin < 10 ? 1 : 0);
    const unit = distToPin < 1 ? 'cm' : 'm';
    document.body.classList.toggle('putting', !!club.isPutter);
    this.updatePinDistance(distToPin);
    const holeDist = this.teeCategory === 'women' ? hole.distanceWomen : hole.distanceMen;

    const progress = this.customRound ? ` · ${this.activeHoleIdx + 1}/${this.roundHoles.length}` : '';
    const holePillText = document.getElementById('hud-hole-pill-text');
    if (holePillText) {
      holePillText.textContent = `LOCH ${holeLabel(hole)} · PAR ${hole.par} · ${holeDist} m${progress}`;
    }
    const numEl = document.getElementById('hud-hole-num');
    if (numEl) numEl.textContent = holeLabel(hole);
    const parEl = document.getElementById('hud-hole-par');
    if (parEl) parEl.textContent = String(hole.par);
    const distEl = document.getElementById('hud-hole-dist');
    if (distEl) distEl.textContent = String(holeDist);
    const nameEl = document.getElementById('hud-hole-name');
    if (nameEl) nameEl.textContent = hole.name;

    const playerPill = document.getElementById('hud-player-pill');
    if (playerPill) {
      playerPill.hidden = false;
    }
    const hudRoot = document.getElementById('hud-root');
    if (hudRoot) hudRoot.dataset.multiplayer = String(this.players.length > 1);

    const pNameEl = document.getElementById('hud-player-name');
    if (pNameEl) pNameEl.textContent = player.name;
    const dot = document.getElementById('hud-player-dot') as HTMLElement | null;
    if (dot) dot.style.background = player.color;
    const strokeEl = document.getElementById('hud-stroke-num');
    if (strokeEl) strokeEl.textContent = String(state.strokes + (this.shotInProgress ? 0 : 1));

    let relDiff = 0;
    const holes = this.roundHoles;
    player.scores.forEach((s, idx) => {
      if (s !== null && holes[idx]) relDiff += s - holes[idx].par;
    });
    const scoreEl = document.getElementById('hud-total-score');
    if (scoreEl) scoreEl.textContent = formatRelativeToPar(relDiff);

    const effectiveMax = getEffectiveClubMaxMeters(
      club,
      distToPin,
      state.ball.surface,
      this.playerProfile
    );
    const clubNameEl = document.getElementById('hud-club-name');
    if (clubNameEl) clubNameEl.textContent = club.name.replace('Iron', 'Eisen').replace('Wood', 'Holz');
    const clubMaxEl = document.getElementById('hud-club-max');
    const limit = swingLimit(state.ball.surface, club);
    const warning = limit < 1 ? ` · Sicher bis ${Math.round(limit * 100)} %` : '';
    if (clubMaxEl) clubMaxEl.textContent = `${effectiveMax} m${warning}`;
    document.getElementById('drag-risk')!.style.height = `${100 * (1 - limit)}%`;
    document.getElementById('click-risk')!.style.width = `${86 * (1 - limit)}%`;
    document.getElementById('tv-risk')!.setAttribute('height', String(200 * (1 - limit)));
    if (this.tvMode && !this.shotInProgress && !this.swingPreviewActive && !this.practiceResultShown) {
      this.showSwingMeter(0, 0, 0, 'SCHWUNG');
    }
    const clubDescEl = document.getElementById('hud-club-desc');
    if (clubDescEl) {
      clubDescEl.textContent = club.isPutter
        ? `${club.description} • Pin at ${displayDist} ${unit}`
        : club.description;
    }

    const tvSpin = document.getElementById('tv-spin-mode');
    if (tvSpin) {
      tvSpin.hidden = Boolean(club.isPutter || club.isChip);
      tvSpin.textContent = this.spinMode === 'roll' ? 'Roll' : this.spinMode === 'bite' ? 'Bite' : 'Normal';
    }
    const spinPill = document.getElementById('hud-spin-pill');
    if (spinPill) spinPill.hidden = Boolean(club.isPutter || club.isChip);
    const biteBtn = document.querySelector<HTMLButtonElement>('[data-spin="bite"]');
    if (biteBtn) biteBtn.hidden = club.loftDeg < 20;


    const isShortGame = Boolean(club.isPutter || club.isChip || (distToPin < 35 && club.loftDeg >= 50));
    this.swingInput.setSoftTouchMode(isShortGame, limit < 1 || !!club.isChip);

    // Dual physics-solved pin guides: Orange = Carry (first touch), Cyan = Rollout stop
    const markers = this.getPinMarkers(distToPin, effectiveMax);
    const orangePower = club.isPutter ? markers.totalPower : club.isChip ? null : markers.carryPower;
    const rollPower = club.isPutter ? null : markers.totalPower;
    if (this.tvMode && !this.shotInProgress) {
      const stop = club.isPutter || club.isChip || orangePower === null;
      const target = stop ? markers.totalPower : orangePower;
      const label = document.getElementById('tv-pin-power')!;
      label.hidden = target === null;
      label.textContent = target === null ? '' : `${stop ? 'Stopp' : 'Flug'} ≈ ${Math.round(target * 100)} %`;
      const line = document.getElementById('tv-swing-target')!;
      if (target === null) line.removeAttribute('d');
      else line.setAttribute('d', `M30 ${222 - 200 * target} H98`);
    }

    const clickPinEl = document.getElementById('click-meter-pin');
    const dragPinEl = document.getElementById('drag-pin-line');
    if (clickPinEl && dragPinEl) {
      if (orangePower !== null) {
        const clamped = Math.max(0.05, Math.min(0.99, orangePower));
        clickPinEl.style.left = `${(0.14 + clamped * 0.86) * 100}%`;
        clickPinEl.style.opacity = '1';
        dragPinEl.style.insetBlockEnd = `${Math.round(clamped * 100)}%`;
        dragPinEl.style.opacity = '1';
      } else {
        clickPinEl.style.opacity = '0';
        dragPinEl.style.opacity = '0';
      }
    }

    const clickRollEl = document.getElementById('click-meter-roll');
    const dragRollEl = document.getElementById('drag-roll-line');
    if (clickRollEl && dragRollEl) {
      if (rollPower !== null) {
        const clamped = Math.max(0.05, Math.min(0.99, rollPower));
        clickRollEl.style.left = `${(0.14 + clamped * 0.86) * 100}%`;
        clickRollEl.style.opacity = '1';
        dragRollEl.style.insetBlockEnd = `${Math.round(clamped * 100)}%`;
        dragRollEl.style.opacity = '1';
      } else {
        clickRollEl.style.opacity = '0';
        dragRollEl.style.opacity = '0';
      }
    }

    // Lie & pin distance
    const lieChip = document.getElementById('hud-lie-chip');
    if (lieChip) {
      const surfaceLabel = state.ball.surface.toUpperCase();
      lieChip.textContent = ({green:'GRÜN', tee:'ABSCHLAG', fringe:'VORGRÜN', water:'WASSER', ob:'AUS'} as Record<string,string>)[state.ball.surface] ?? surfaceLabel;
      lieChip.className = `lie-chip ${state.ball.surface}`;
    }
    const pinDistEl = document.getElementById('hud-pin-dist');
    if (pinDistEl) pinDistEl.textContent = String(displayDist);
    document.getElementById('hud-pin-unit')!.textContent = unit;

    // Green slope grid auto-activates on green or via manual toggle
    const gridActive = this.gridEnabled();
    this.courseBuilder.setGreenGridVisible(gridActive);
    document.getElementById('btn-green-grid')?.classList.toggle('is-active', gridActive);
    const puttHintEl = document.getElementById('hud-putt-hint');
    if (puttHintEl) {
      puttHintEl.hidden = !gridActive || this.shotInProgress;
      if (!puttHintEl.hidden) {
        const rise = sampleHoleTerrain(hole, pin.x, pin.z).height -
          sampleHoleTerrain(hole, state.ball.pos.x, state.ball.pos.z).height;
        const cm = Math.round(rise * 100);
        const grade = rise * 100 / Math.max(0.1, distToPin);
        puttHintEl.querySelector('.pin-rise')!.textContent = 'Pin ' + (cm > 0 ? '+' : '') +
          cm + ' cm · ' + grade.toFixed(1) + '%';
      }
    }

    const camBtn = document.getElementById('btn-flyover');
    if (camBtn) {
      camBtn.textContent =
        this.cameraMode === 'address' ? 'Kamera: Schlag' : this.cameraMode === 'green' ? 'Kamera: Grün' : 'Kamera: Flug';
    }

    this.updateDirectionHUD();
  }

  private updateDirectionHUD(): void {
    const hole = this.activeHole;
    const state = this.currentShotState;
    const club = CLUB_BAG[this.clubIdx];
    const pin = getPinPosition(hole);
    const effectiveMax = getEffectiveClubMaxMeters(club,
      Math.hypot(state.ball.pos.x - pin.x, state.ball.pos.z - pin.z), state.ball.surface, this.playerProfile);
    // Relative wind angle compared to aim direction
    const relWind = this.windAngleRad - this.aimYawRad;
    const windArrow = document.getElementById('hud-wind-arrow') as HTMLElement | null;
    if (windArrow) windArrow.style.transform = `rotate(${-relWind}rad)`;
    const windSpeedEl = document.getElementById('hud-wind-speed');
    if (windSpeedEl) {
      windSpeedEl.textContent = `${this.windSpeed.toFixed(1).replace('.', ',')} m/s`;
    }

    this.minimap.render(hole, this.teeCategory, state.ball.pos.x, state.ball.pos.z,
      this.aimYawRad, effectiveMax, club.isPutter ? null : this.landingPoint);
  }

  private snapCameraImmediate(): void {
    this.updateCamera(0.016, true);
  }

  private avoidAddressOcclusion(ballPos: THREE.Vector3): void {
    const trees = this.courseBuilder.getCollidableTrees();
    this.cameraAvatarSight.copy(this.avatar.root.position);
    this.cameraAvatarSight.y += 1.05;
    if (this.cachedCameraTurn !== this.turnId || this.cachedCameraTrees !== trees ||
        this.cachedCameraDesired.distanceToSquared(this.cameraTargetPos) > 0.0004 ||
        this.cachedAvatarSight.distanceToSquared(this.cameraAvatarSight) > 0.0004) {
      this.cachedCameraTurn = this.turnId;
      this.cachedCameraTrees = trees;
      this.cachedCameraDesired.copy(this.cameraTargetPos);
      this.cachedAvatarSight.copy(this.cameraAvatarSight);
      this.cameraBallSight.copy(ballPos);
      this.cameraBallSight.y += 0.12;
      this.cameraAdjusted = resolveAddressCamera(this.cameraTargetPos, this.cameraBallSight,
        this.cameraAvatarSight, trees, this.cachedCameraResolved, this.cameraGroundHeight);
    }
    if (!this.cameraAdjusted) return;
    this.cameraTargetPos.copy(this.cachedCameraResolved);
    // A closer or side-facing fallback must frame the golfer, not the distant fairway.
    this.cameraLookAt.copy(this.cameraAvatarSight).lerp(this.cameraBallSight, 0.2);
    this.cameraLookAt.x += Math.sin(this.aimYawRad) * 0.55;
    this.cameraLookAt.z += Math.cos(this.aimYawRad) * 0.55;
  }

  private updateCamera(dt: number, immediate = false): void {
    const hole = this.activeHole;
    const state = this.currentShotState;
    const pin = getPinPosition(hole);
    const ballPos = state.ball.pos;
    let fallbackView = false;
    if (immediate || this.cameraMode !== 'address') this.returnOrbit = undefined;
    if (state.holedOut && !immediate) return;

    if (this.shotInProgress && (state.ball.moving || state.ball.hazard !== 'none')) {
      const speed = Math.hypot(state.ball.vel.x, state.ball.vel.z);
      // Track the flight direction gradually, then retain it through bounce and rollout.
      if (!state.ball.firstBounceDone && speed > 2) {
        const delta = Math.atan2(state.ball.vel.x, state.ball.vel.z) - this.followYaw;
        this.followYaw += THREE.MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -dt, dt);
      }
      const vx = Math.sin(this.followYaw);
      const vz = Math.cos(this.followYaw);

      const dxPin = pin.x - ballPos.x;
      const dzPin = pin.z - ballPos.z;
      const distToPin = Math.hypot(dxPin, dzPin);

      if (CLUB_BAG[this.clubIdx].isPutter) {
        // Keep the original axis through the cup so a near miss never flips the view.
        const x = Math.sin(this.aimYawRad);
        const z = Math.cos(this.aimYawRad);
        const span = Math.min(12, distToPin);
        this.cameraTargetPos.set(ballPos.x - x * 4.1, ballPos.y + 2.15 + span * 0.13, ballPos.z - z * 4.1);
        this.cameraLookAt.set(ballPos.x + x * 1.25, ballPos.y, ballPos.z + z * 1.25);
      } else {
        // No camera mode switch at the green edge. The pin can influence framing,
        // never the heading, and gradually leaves the frame after an overshoot.
        const near = 1 - THREE.MathUtils.smoothstep(distToPin, 8, 40);
        const ahead = dxPin * vx + dzPin * vz;
        const focus = near * THREE.MathUtils.smoothstep(ahead, -7, 3);
        const descent = state.ball.firstBounceDone ? 0 : THREE.MathUtils.smoothstep(-state.ball.vel.y, 0, 12);
        const back = 8.5 + descent * 2 - near;
        const up = 3.4 + descent * 1.8 + near * 0.9;
        this.cameraTargetPos.set(ballPos.x - vx * back, ballPos.y + up, ballPos.z - vz * back);
        const follow = THREE.MathUtils.smoothstep(this.flightTime, 0.12, 0.65);
        this.cameraTargetPos.lerp(this.camera.position, 1 - follow);
        const lead = (1 - near) * 6 + near * 0.6;
        this.cameraLookAt.set(ballPos.x + vx * lead + dxPin * focus * 0.16,
          ballPos.y + 0.4 - descent * 2.8, ballPos.z + vz * lead + dzPin * focus * 0.16);
      }
    } else if (this.cameraMode === 'green') {
      const dirX = Math.sin(this.aimYawRad);
      const dirZ = Math.cos(this.aimYawRad);
      const pinY = this.courseBuilder.sampleRenderedHeight(pin.x, pin.z);
      const camX = pin.x - dirX * 16;
      const camZ = pin.z - dirZ * 16;
      const camY = Math.max(pinY + 11, this.courseBuilder.sampleRenderedHeight(camX, camZ) + 6);
      this.cameraTargetPos.set(camX, camY, camZ);
      this.cameraLookAt.set(pin.x, pinY + 0.3, pin.z);
    } else if (this.cameraMode === 'flyover') {
      this.flyoverAngle += 0.45 * dt;
      const cx = (ballPos.x + pin.x) * 0.5;
      const cz = (ballPos.z + pin.z) * 0.5;
      const midY = this.courseBuilder.sampleRenderedHeight(cx, cz);
      const span = Math.max(45, Math.hypot(pin.x - ballPos.x, pin.z - ballPos.z) * 0.55);
      const camX = cx + Math.cos(this.flyoverAngle) * span;
      const camZ = cz + Math.sin(this.flyoverAngle) * span;
      const camY = Math.max(midY + 28 + span * 0.25, this.courseBuilder.sampleRenderedHeight(camX, camZ) + 18);
      this.cameraTargetPos.set(camX, camY, camZ);
      this.cameraLookAt.set(cx, midY + 0.5, cz);
    } else {
      // 3/4 behind-the-shoulder diorama address camera: frames golfer comfortably above bottom edge
      const yaw = this.aimYawRad + this.canvasOrbitYawOffset;
      const dirX = Math.sin(yaw);
      const dirZ = Math.cos(yaw);
      const leftX = dirZ;
      const leftZ = -dirX;
      const isPutting = CLUB_BAG[this.clubIdx].isPutter;
      const baseBack = isPutting ? 4.35 : 6.2;
      const baseUp = isPutting ? 2.3 : 3.05;
      const offsetScale = isPutting ? 0.65 : 1.0;
      const back = Math.max(2.6, baseBack + this.cameraZoomOffset * offsetScale);
      const up = Math.max(1.15, baseUp + this.cameraHeightOffset * offsetScale);
      const side = isPutting ? 0.35 : 0.72;
      const posH = Math.max(0, this.cameraHeightOffset);
      const lookAhead = isPutting ? 3.8 : Math.max(9.0, 20.0 - posH * 1.8);
      const lookY = (isPutting ? -0.35 : -0.32) - this.cameraHeightOffset * 0.72;
      this.cameraTargetPos.set(
        ballPos.x - dirX * back + leftX * side,
        ballPos.y + up,
        ballPos.z - dirZ * back + leftZ * side
      );
      this.cameraLookAt.set(
        ballPos.x + dirX * lookAhead + leftX * (isPutting ? 0.0 : 0.14),
        ballPos.y + lookY,
        ballPos.z + dirZ * lookAhead + leftZ * (isPutting ? 0.0 : 0.14)
      );
      if (!this.returnOrbit) {
        this.avoidAddressOcclusion(ballPos);
        fallbackView = this.cameraAdjusted;
      }
    }

    const orbit = this.returnOrbit;
    if (orbit) {
      orbit.elapsed += dt;
      const t = THREE.MathUtils.smoothstep(orbit.elapsed, 0.32, 1.65);
      const dx = this.cameraTargetPos.x - ballPos.x;
      const dz = this.cameraTargetPos.z - ballPos.z;
      const delta = Math.atan2(dx, dz) - orbit.yaw;
      // Unwrap around the previous sweep when the player aims across ±π.
      const change = delta - (orbit.sweep ?? 0);
      orbit.sweep = (orbit.sweep ?? 0) + Math.atan2(Math.sin(change), Math.cos(change));
      const yaw = orbit.yaw + orbit.sweep * t;
      const radius = THREE.MathUtils.lerp(orbit.radius, Math.hypot(dx, dz), t);
      this.cameraTargetPos.set(ballPos.x + Math.sin(yaw) * radius,
        THREE.MathUtils.lerp(orbit.height, this.cameraTargetPos.y, t) + Math.sin(Math.PI * t) * 1.5,
        ballPos.z + Math.cos(yaw) * radius);
      this.cameraLookAt.lerp(orbit.look, 1 - t);
      if (t >= 1) this.returnOrbit = undefined;
    }

    const camSpeed = this.shotInProgress ? 6.5 : 5.5;
    const damp = immediate ? 1 : 1 - Math.exp(-camSpeed * dt);
    this.camera.position.lerp(this.cameraTargetPos, damp);
    this.currentLookAt.lerp(this.cameraLookAt, damp);
    this.camera.lookAt(this.currentLookAt);
    // A very close emergency camera widens its view so the head and ball stay visible.
    const fov = fallbackView ? THREE.MathUtils.clamp(
      THREE.MathUtils.radToDeg(2 * Math.atan2(1.35, this.cameraTargetPos.distanceTo(this.cameraLookAt))),
      44, 75) : 44;
    if (Math.abs(this.camera.fov - fov) > 0.1) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.skyMesh?.position.copy(this.camera.position);
  }

  private adjustCameraZoom(delta: number): void {
    this.cameraZoomOffset = Math.max(-1.6, Math.min(5.5, this.cameraZoomOffset + delta));
    this.syncCameraControlsUI();
  }

  private adjustCameraHeight(delta: number): void {
    this.cameraHeightOffset = Math.max(-1.1, Math.min(4.5, this.cameraHeightOffset + delta));
    this.syncCameraControlsUI();
  }

  private resetCameraOffsets(announce = false): void {
    this.cameraZoomOffset = 0;
    this.cameraHeightOffset = 0;
    this.canvasOrbitYawOffset = 0;
    this.syncCameraControlsUI();
    if (announce) {
      this.showCallout('Camera Reset', 'default', 1100);
    }
  }

  private syncCameraControlsUI(): void {
    const zoomInput = document.getElementById('range-cam-zoom') as HTMLInputElement | null;
    if (zoomInput) zoomInput.value = this.cameraZoomOffset.toFixed(1);
    const zoomVal = document.getElementById('val-cam-zoom');
    if (zoomVal) zoomVal.textContent = `${this.cameraZoomOffset >= 0 ? '+' : ''}${this.cameraZoomOffset.toFixed(1)} m`;

    const heightInput = document.getElementById('range-cam-height') as HTMLInputElement | null;
    if (heightInput) heightInput.value = this.cameraHeightOffset.toFixed(1);
    const heightVal = document.getElementById('val-cam-height');
    if (heightVal) heightVal.textContent = `${this.cameraHeightOffset >= 0 ? '+' : ''}${this.cameraHeightOffset.toFixed(1)} m`;
  }

  private handleResize(): void {
    const cssW = this.canvas.clientWidth || window.innerWidth;
    const cssH = this.canvas.clientHeight || window.innerHeight;
    this.camera.aspect = cssW / cssH;
    this.camera.updateProjectionMatrix();
    if (this.tvMode) {
      const maxH = this.tvMaxHeight;
      const maxW = Math.round((maxH * 16) / 9);
      const scale = Math.min(maxW / cssW, maxH / cssH);
      const bufW = Math.max(320, Math.round(cssW * scale));
      const bufH = Math.max(180, Math.round(cssH * scale));
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(bufW, bufH, false);
    } else {
      this.renderer.setSize(cssW, cssH, false);
    }
  }

  private installTvOverlays(): void {
    if (this.tvMode) {
      const hint = document.createElement('div');
      hint.id = 'tv-hint-banner';
      hint.className = 'tv-hint-banner';
      hint.hidden = true;
      document.body.appendChild(hint);
      this.tvHintEl = hint;

      const showTvError = (msg: string) => {
        hint.textContent = `TV Error: ${msg}`;
        hint.hidden = false;
      };
      window.addEventListener('error', (ev) => showTvError(ev.message || 'Runtime error'));
      window.addEventListener('unhandledrejection', (ev) => showTvError(String(ev.reason || 'Unhandled rejection')));
    }
    if (this.benchMode) {
      const bench = document.getElementById('bench-stats') as HTMLDivElement | null;
      if (bench) {
        bench.hidden = false;
        this.benchEl = bench;
      }
    }
  }

  private postToCastParent(payload: Record<string, unknown>): void {
    if (window.parent === window) return;
    window.parent.postMessage(
      { source: 'swingclub-golf', engine: 'three', ...payload },
      window.location.origin
    );
  }

  private saveRound(): RoundSave {
    return {
      version: 1, course: getActiveCourse().id, hole: this.activeHole.number,
      ...(this.customRound ? {
        roundStart: this.roundHoles[0].number, roundLength: this.roundHoles.length,
        roundHole: this.activeHoleIdx + 1
      } : {}),
      tee: this.teeCategory, wind: this.windAngleRad, speed: this.windSpeed,
      players: this.players,
      balls: this.holeStates.map(({ ball, strokes, holedOut }) => ({
        x: ball.pos.x, y: ball.pos.y, z: ball.pos.z, surface: ball.surface, strokes, holed: holedOut
      }))
    };
  }

  private getTelemetry(checkpoint = false): Record<string, unknown> {
    const hole = this.activeHole;
    const holes = this.roundHoles;
    const state = this.currentShotState;
    const pin = getPinPosition(hole);
    const dist = Math.hypot(state.ball.pos.x - pin.x, state.ball.pos.z - pin.z);
    const club = CLUB_BAG[this.clubIdx];
    const effectiveMaxM = getEffectiveClubMaxMeters(
      club,
      dist,
      state.ball.surface,
      this.playerProfile
    );
    const holeComplete = this.holeStates.length > 0 && this.holeStates.every((s) => s.holedOut);
    const roundComplete = holeComplete && this.activeHoleIdx === holes.length - 1;

    const playersSummary = this.players.map((p, idx) => {
      let playedPar = 0;
      let playedStrokes = 0;
      p.scores.forEach((s, hIdx) => {
        if (s !== null && holes[hIdx]) {
          playedPar += holes[hIdx].par;
          playedStrokes += s;
        }
      });
      const st = this.holeStates[idx];
      return {
        name: p.name,
        color: p.color,
        handicap: p.handicap,
        tee: p.tee ?? this.teeCategory,
        stableford: stableford(p, holes),
        holeStrokes: st?.strokes ?? 0,
        holed: Boolean(st?.holedOut),
        totalStrokes: playedStrokes,
        scores: p.scores,
        relPar: playedStrokes > 0 ? formatRelativeToPar(playedStrokes - playedPar) : 'E'
      };
    });

    const activePlayerSummary = playersSummary[state.playerIdx];
    const readyForShot = !this.shotInProgress && !state.holedOut && !holeComplete;
    const guide = readyForShot ? this.getPinMarkers(dist, effectiveMaxM) : null;
    const scorecardDialog = document.getElementById('scorecard-dialog') as HTMLDialogElement | null;
    const bufSize = this.renderer.getSize(new THREE.Vector2());

    return {
      hole: hole.number,
      checkpoint: checkpoint && (readyForShot || holeComplete) ? this.saveRound() : undefined,
      holeCount: holes.length,
      roundStart: holes[0].number,
      roundHole: this.activeHoleIdx + 1,
      courseHoleCount: getActiveHoles().length,
      courseId: getActiveCourse().id,
      courseName: getActiveCourse().name,
      holeName: hole.name,
      par: hole.par,
      lie: state.ball.surface,
      distance: Number(dist.toFixed(2)),
      turnId: this.turnId,
      readyForShot,
      inFlight: this.shotInProgress,
      aimOffsetDeg: (Math.atan2(pin.x - state.ball.pos.x, pin.z - state.ball.pos.z) - this.aimYawRad) * 180 / Math.PI,
      carryPower: guide?.carryPower ?? null,
      totalPower: guide?.totalPower ?? null,
      carryDistance: guide?.fullCarryDist ?? null,
      totalDistance: guide?.fullTotalDist ?? null,
      elevationDelta: sampleHoleTerrain(hole, pin.x, pin.z).height - sampleHoleTerrain(hole, state.ball.pos.x, state.ball.pos.z).height,
      windRelativeDeg: (this.aimYawRad - this.windAngleRad) * 180 / Math.PI,
      clubId: club.id,
      clubName: club.name,
      effectiveMaxM,
      spinMode: this.spinMode,
      handicap: this.playerProfile.handicap,
      strokes: state.strokes,
      holed: state.holedOut,
      holeComplete,
      roundComplete,
      playerIdx: state.playerIdx,
      playerCount: this.players.length,
      playerName: this.players[state.playerIdx]?.name ?? 'Player 1',
      playerColor: this.players[state.playerIdx]?.color ?? PLAYER_COLORS[0],
      playerRelPar: activePlayerSummary?.relPar ?? 'E',
      players: playersSummary,
      cameraMode: this.cameraMode,
      greenGrid: this.gridEnabled(),
      scorecardOpen: Boolean(scorecardDialog?.open),
      tee: this.teeCategory,
      bufW: bufSize.x,
      bufH: bufSize.y,
      cssW: this.canvas.clientWidth || window.innerWidth,
      cssH: this.canvas.clientHeight || window.innerHeight,
      dpr: Number((window.devicePixelRatio || 1).toFixed(2)),
      quality: this.quality === 'tv' ? 'low' : this.quality,
      antialias: this.antialiasEnabled,
      shadows: this.renderer.shadowMap.enabled,
      shadowMode: this.tvShadowMode,
      shadowRes: this.shadowRes,
      fpsCap: this.tvFpsCap,
      windSpeed: Number(this.windSpeed.toFixed(1)),
      windDeg: Math.round(((this.windAngleRad * 180) / Math.PI + 360) % 360)
    };
  }

  private completeCastShotIfPending(extra: Record<string, unknown> = {}): void {
    const pending = this.pendingCastRequest;
    if (!pending) return;
    this.pendingCastRequest = null;
    const ms = Math.max(1, Math.round(performance.now() - this.shotStartWallMs));
    this.postToCastParent({
      request: pending.token,
      type: 'complete',
      frames: Math.max(1, this.shotFrames),
      milliseconds: ms,
      ...extra,
      ...this.getTelemetry(true)
    });
  }

  private closeScorecardDialog(): void {
    const sc = document.getElementById('scorecard-dialog') as HTMLDialogElement | null;
    if (sc?.open) sc.close();
  }

  private installCastBridge(): void {
    window.addEventListener('message', (event) => {
      if (event.origin !== window.location.origin) return;
      const msg = event.data as Record<string, unknown> | null;
      if (!msg || typeof msg !== 'object') return;
      const command = typeof msg.command === 'string' ? msg.command : null;
      const token = typeof msg.request === 'number' ? msg.request : 0;
      const mode: 'golfPreview' | 'golfGame' = msg.mode === 'golfGame' ? 'golfGame' : 'golfPreview';
      if (!command) return;

      if (typeof msg.theme === 'string' && msg.theme !== this.activeTheme.id) {
        this.applyTheme(msg.theme as CourseThemeId);
      }

      if (command === 'music') {
        if (typeof msg.music === 'boolean') this.sound.setMusic(msg.music);
        return;
      }

      if (command === 'resume') {
        this.postToCastParent({ request: token, type: 'snapshot', ...this.getTelemetry(true) });
        return;
      }

      if (command === 'reset' || command === 'start' || command === 'selectHole') {
        this.closeScorecardDialog();
        const holeNum =
          typeof msg.hole === 'number'
            ? msg.hole
            : command === 'reset' && mode === 'golfPreview'
              ? 8
              : this.activeHole.number;
        const save = command === 'start' ? msg.checkpoint : undefined;
        const savedId = save && typeof save === 'object' && 'course' in save ? save.course : undefined;
        const prevCourseId = getActiveCourse().id;
        const requested =
          command === 'start' || (command === 'reset' && mode === 'golfPreview' && msg.course !== undefined)
            ? playableCourse(savedId ?? msg.course ?? 'dortmund')
            : getActiveCourse();
        if (!requested || (save !== undefined && !validSave(save, requested.id, requested.holes.length))) {
          this.postToCastParent({ request: token, type: 'invalidSave' });
          return;
        }
        const courseSwitched = requested.id !== prevCourseId;
        if (courseSwitched) {
          setActiveCourse(requested.id);
          const subEl = document.getElementById('pack-loading-sub');
          if (subEl) {
            subEl.textContent = requested.name;
            subEl.hidden = false;
          }
          this.syncCourseSelectorOptions();
          this.courseBuilder.buildUnifiedCourseWorld(this.quality);
        }
        if (typeof msg.players === 'number') {
          this.playerCount = Math.max(1, Math.min(PLAYER_COLORS.length, Math.round(msg.players)));
        }
        if (command === 'start') {
          const values = (v: unknown): unknown[] => Array.isArray(v) ? v.slice(0, this.playerCount) : [];
          this.customPlayerNames = values(msg.playerNames)
            .map(n => typeof n === 'string' ? n.trim().slice(0, 18) : '');
          this.customColors = values(msg.playerColors)
            .map((c, i) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : PLAYER_COLORS[i]);
          this.customHandicaps = values(msg.playerHandicaps)
            .map(h => typeof h === 'number' && Number.isFinite(h)
              ? Math.max(0, Math.min(54, Math.round(h))) : DEFAULT_PLAYER_PROFILE.handicap);
          this.customTees = values(msg.playerTees)
            .map(t => t === 'women' ? 'women' : 'men');
        }
        if (msg.tee === 'men' || msg.tee === 'women') {
          this.teeCategory = msg.tee;
        }
        if (typeof msg.handicap === 'number' && Number.isFinite(msg.handicap)) {
          this.playerProfile = {
            ...this.playerProfile,
            handicap: Math.max(0, Math.min(54, Math.round(msg.handicap)))
          };
          this.syncHandicapUI();
        }
        const holeIdx = Math.max(0, Math.min(getActiveHoles().length - 1, holeNum - 1));
        if (command === 'start') {
          if (save) {
            this.playerCount = save.players.length;
            this.customHandicaps = save.players.map(p => p.handicap);
            this.customTees = save.players.map(p => p.tee ?? save.tee);
            this.customColors = save.players.map(p => p.color);
            this.customPlayerNames = save.players.map(p => p.name);
            this.teeCategory = save.tee;
          }
          const length = save ? save.roundLength : isRoundLength(msg.roundLength) ? msg.roundLength : undefined;
          this.startNewRound(save ? (save.roundStart ?? save.hole) - 1 : holeIdx, save, length);
          if (typeof msg.music === 'boolean') this.sound.setMusic(msg.music);
        } else if (courseSwitched) {
          this.startNewRound(holeIdx);
        } else {
          const lap = Math.floor(this.activeHoleIdx / getActiveHoles().length);
          const slot = this.roundHoles.findIndex((h, i) => h.number === holeIdx + 1 &&
            Math.floor(i / getActiveHoles().length) === lap);
          this.loadHole(slot < 0 ? this.activeHoleIdx : slot);
        }
        this.pinBaseYawRad = this.aimYawRad;
        this.warmRenderCurrentScene();
        this.postToCastParent({
          request: token,
          type: command === 'reset' ? 'reset' : 'state',
          ...this.getTelemetry(true)
        });
        return;
      }

      if (command === 'nextHole') {
        if (this.customRound && this.activeHoleIdx + 1 >= this.roundHoles.length) {
          this.postToCastParent({ request: token, type: 'state', ...this.getTelemetry(true) });
          return;
        }
        this.closeScorecardDialog();
        const nextIdx = (this.activeHoleIdx + 1) % this.roundHoles.length;
        this.loadHole(nextIdx);
        this.pinBaseYawRad = this.aimYawRad;
        this.warmRenderCurrentScene();
        this.postToCastParent({ request: token, type: 'state', ...this.getTelemetry(true) });
        return;
      }

      if (command === 'camera') {
        if (!this.shotInProgress) {
          if (msg.cameraMode === 'address' || msg.cameraMode === 'green' || msg.cameraMode === 'flyover') {
            this.cameraMode = msg.cameraMode;
            this.avatar.root.visible = this.cameraMode === 'address';
            this.updateHUD();
          } else {
            this.cycleCameraMode();
          }
        }
        this.postToCastParent({ request: token, type: 'state', ...this.getTelemetry() });
        return;
      }

      if (command === 'greenGrid') {
        this.toggleGrid(typeof msg.greenGrid === 'boolean' ? msg.greenGrid : undefined);
        this.postToCastParent({ request: token, type: 'state', ...this.getTelemetry() });
        return;
      }

      if (command === 'scorecard') {
        const sc = document.getElementById('scorecard-dialog') as HTMLDialogElement | null;
        const shouldOpen = typeof msg.scorecard === 'boolean' ? msg.scorecard : !sc?.open;
        if (shouldOpen) {
          this.refreshScorecard();
          if (sc && !sc.open) sc.showModal();
        } else if (sc?.open) {
          sc.close();
        }
        this.postToCastParent({ request: token, type: 'state', ...this.getTelemetry() });
        return;
      }

      if (command === 'state') {
        if (!this.shotInProgress && !this.currentShotState.holedOut &&
            (typeof msg.turnId !== 'number' || msg.turnId === this.turnId)) {
          // Live swing packets often repeat every other field. Only update the
          // expensive guides if the actual shot setup changed.
          const prevClub = this.clubIdx;
          const prevSpin = this.spinMode;
          const prevHandicap = this.playerProfile.handicap;
          const prevYaw = this.aimYawRad;
          if (typeof msg.clubId === 'string') {
            const mapped = resolveClubId(msg.clubId);
            const idx = CLUB_BAG.findIndex((c) => c.id === mapped);
            if (this.clubAllowed(idx) && idx !== this.clubIdx) {
              this.clubIdx = idx;
              const spin = resolveEffectiveSpinMode(CLUB_BAG[this.clubIdx], this.spinMode);
              if (spin !== this.spinMode) this.setSpinMode(spin, true);
              this.avatar.setClubVisual(CLUB_BAG[this.clubIdx]);
            }
          }
          if (msg.spinMode === 'roll' || msg.spinMode === 'normal' || msg.spinMode === 'bite') {
            const clampedSpin = resolveEffectiveSpinMode(CLUB_BAG[this.clubIdx], msg.spinMode);
            if (clampedSpin !== this.spinMode) this.setSpinMode(clampedSpin, true);
          }
          if (typeof msg.handicap === 'number' && Number.isFinite(msg.handicap)) {
            this.playerProfile = {
              ...this.playerProfile,
              handicap: Math.max(0, Math.min(54, Math.round(msg.handicap)))
            };
            if (prevHandicap !== this.playerProfile.handicap) this.syncHandicapUI();
          }
          if (typeof msg.aimOffsetDeg === 'number' && Number.isFinite(msg.aimOffsetDeg)) {
            const state = this.currentShotState;
            const pin = getPinPosition(this.activeHole);
            this.pinBaseYawRad = Math.atan2(pin.x - state.ball.pos.x, pin.z - state.ball.pos.z);
            this.aimYawRad = this.pinBaseYawRad - (msg.aimOffsetDeg * Math.PI) / 180;
            if (prevYaw !== this.aimYawRad) this.alignAvatarToBall(state.ball.pos);
          }
          const faceDeg = typeof msg.liveFaceDeg === 'number' && Number.isFinite(msg.liveFaceDeg)
            ? THREE.MathUtils.clamp(msg.liveFaceDeg, -25, 25) : 0;
          const spin = typeof msg.liveSideSpin === 'number' && Number.isFinite(msg.liveSideSpin)
            ? THREE.MathUtils.clamp(msg.liveSideSpin, -1, 1) : 0;
          if (typeof msg.liveBackswing === 'number' && Number.isFinite(msg.liveBackswing)) {
            const power = THREE.MathUtils.clamp(msg.liveBackswing, 0, 1);
            if (msg.practiceSwing === 'result') {
              if (!this.practiceResultShown) {
                this.avatar.triggerSwing(power, THREE.MathUtils.clamp(faceDeg * .65 + spin * 10, -18, 18), () => {});
                this.practiceResultShown = true;
              }
              this.showSwingMeter(power, faceDeg, spin, 'PROBESCHWUNG');
            } else {
              this.practiceResultShown = false;
              this.handleSwingPreview({ active: true, backswing: power, faceAngleDeg: faceDeg }, spin, msg.practiceSwing === 'active');
            }
          } else if (msg.liveBackswing === null) {
            this.practiceResultShown = false;
            this.handleSwingPreview({ active: false, backswing: 0, faceAngleDeg: 0 });
          }
          if (prevClub !== this.clubIdx || prevSpin !== this.spinMode || prevHandicap !== this.playerProfile.handicap) {
            this.updateAimVisuals();
            this.updateHUD();
          } else if (prevYaw !== this.aimYawRad) {
            this.updateAimVisuals();
            this.updateDirectionHUD();
          }
        }
        if (this.tvHintEl) {
          const hintText = typeof msg.hint === 'string' ? msg.hint.trim() : '';
          this.tvHintEl.textContent = hintText;
          this.tvHintEl.hidden = !hintText || hintText === 'Bereit für den Schlag' || hintText.endsWith('ist dran');
        }
        this.postToCastParent({ request: token, type: 'state', ...this.getTelemetry() });
        return;
      }

      if (command === 'shot') {
        if (this.shotInProgress || this.currentShotState.holedOut ||
            (typeof msg.turnId === 'number' && msg.turnId !== this.turnId)) {
          this.postToCastParent({ request: token, type: 'busy' });
          return;
        }
        const shotPayload = msg.shot as CastShotPayload | undefined;
        if (!shotPayload || typeof shotPayload.power !== 'number') {
          this.postToCastParent({ request: token, type: 'invalid' });
          return;
        }
        if (typeof shotPayload.club === 'string') {
          const mapped = resolveClubId(shotPayload.club);
          const idx = CLUB_BAG.findIndex((c) => c.id === mapped);
          if (this.clubAllowed(idx)) {
            this.clubIdx = idx;
            this.avatar.setClubVisual(CLUB_BAG[this.clubIdx]);
          }
        }
        const requestedSpin = shotPayload.spinMode;
        const validSpin = requestedSpin === 'roll' || requestedSpin === 'normal' || requestedSpin === 'bite';
        const effectiveSpin = resolveEffectiveSpinMode(CLUB_BAG[this.clubIdx], validSpin ? requestedSpin : this.spinMode);
        if (effectiveSpin !== this.spinMode) this.setSpinMode(effectiveSpin, true);
        this.closeScorecardDialog();
        if (typeof msg.aimOffsetDeg === 'number' && Number.isFinite(msg.aimOffsetDeg)) {
          const pin = getPinPosition(this.activeHole);
          const ball = this.currentShotState.ball.pos;
          this.aimYawRad = Math.atan2(pin.x - ball.x, pin.z - ball.z) - THREE.MathUtils.degToRad(msg.aimOffsetDeg);
          this.alignAvatarToBall(ball);
        }
        this.pendingCastRequest = { token, mode };
        this.postToCastParent({ request: token, type: 'started' });
        this.executeShot(swingEventToShotCommand({ ...shotPayload, spinMode: effectiveSpin }), shotPayload);
      }
    });
  }

  private loop = (nowMs: number): void => {
    requestAnimationFrame(this.loop);

    // TV frame pacing: default to 30 fps on receivers, with explicit 60 fps opt-in
    if (this.tvMode) {
      const intervalMs = 1000 / this.tvFpsCap;
      if (nowMs + 1 < this.nextTvFrameMs) return;
      // Track a deadline to absorb small rAF timing jitter without running
      // at 120 Hz on faster displays or trying to catch up after a long stall.
      this.nextTvFrameMs = Math.max(this.nextTvFrameMs + intervalMs, nowMs + intervalMs - 1);
    }
    const frameStartMs = this.benchEl ? performance.now() : 0;
    const rawDeltaMs = Math.max(1, nowMs - this.lastFrameMs);
    const dt = Math.min(0.05, rawDeltaMs / 1000);
    this.lastFrameMs = nowMs;
    this.elapsedSec += dt;

    // Continuous keyboard aiming & camera height adjustment
    if (!this.shotInProgress && this.keysPressed.size > 0 && !this.isDialogOpen()) {
      const aimStep = (CLUB_BAG[this.clubIdx].isPutter ? 0.28 : 1.1) * dt;
      if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) {
        this.adjustAim(aimStep);
      }
      if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) {
        this.adjustAim(-aimStep);
      }
      if (this.keysPressed.has('KeyW')) {
        this.adjustCameraHeight(2.4 * dt);
      }
      if (this.keysPressed.has('KeyS')) {
        this.adjustCameraHeight(-2.4 * dt);
      }
    }

    const state = this.currentShotState;
    if (this.shotInProgress) {
      this.shotFrames += 1;
      if (
        state.ball.moving &&
        !this.avatar.getIsSwinging() &&
        this.avatar.root.visible &&
        state.ball.pos.distanceToSquared(this.shotStartPos) > 196
      ) {
        this.avatar.root.visible = false;
        if (this.quality === 'high') this.requestShadowMapUpdate();
      }
    }
    if (this.avatar.root.visible) {
      this.avatar.update(dt, this.elapsedSec);
      if (this.quality === 'high' && this.avatar.getIsSwinging()) {
        this.requestShadowMapUpdate();
      }
    }

    if (this.cupDrop > 0) {
      this.cupDrop = Math.max(0, this.cupDrop - dt);
      const t = 1 - this.cupDrop / 0.26;
      this.ballMesh.position.y = this.cupRimY + this.ballVisualRadius - 0.18 * t * t;
      if (!this.cupDrop) {
        this.ballMesh.visible = false;
        this.onShotSettled();
      }
    } else if (this.shotInProgress && state.ball.moving) {
      const events = stepBallPhysics(
        state.ball,
        this.activeHole,
        this.windVec,
        dt,
        this.shotStartPos,
        false,
        this.courseBuilder.getCollidableTrees()
      );
      const groundH = this.courseBuilder.sampleRenderedHeight(state.ball.pos.x, state.ball.pos.z);
      const visualBallY = Math.max(state.ball.pos.y, groundH + 0.042);
      this.ballMesh.position.set(
        state.ball.pos.x,
        visualBallY + (this.ballVisualRadius - 0.042),
        state.ball.pos.z
      );
      const alt = Math.max(0, visualBallY - groundH);
      this.ballShadow.position.set(state.ball.pos.x, groundH + 0.02, state.ball.pos.z);
      this.ballShadow.scale.setScalar(Math.min(2.6, 1 + alt * 0.08));
      (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = 0.42 / (1 + alt * 0.14);
      this.flightTime += dt;
      if (this.flightTime - this.lastFlightUpdate >= 0.125) {
        this.lastFlightUpdate = this.flightTime;
        const pos = state.ball.pos;
        const meters = Math.hypot(pos.x - this.shotStartPos.x, pos.z - this.shotStartPos.z);
        this.flightDistance.textContent = meters.toLocaleString('de-DE', {maximumFractionDigits: 1}) + ' m';
        this.flightReadout.hidden = false;
        const pin = getPinPosition(this.activeHole);
        this.updatePinDistance(Math.hypot(pos.x - pin.x, pos.z - pin.z));
        if (this.tvMode) this.minimap.render(this.activeHole, this.teeCategory, pos.x, pos.z, this.aimYawRad, 0);
      }
      if (state.ball.holedOut) {
        this.cupDrop = 0.26;
        this.cupRimY = groundH;
        this.clearTrail();
        this.ballShadow.visible = false;
      }

      if (!state.ball.holedOut) this.appendTrailPoint(state.ball.pos);

      for (const ev of events) {
        if (ev.type === 'bounce' && ev.speed && ev.speed > 1.2) {
          this.sound.playBounce(ev.speed, ev.surface === 'bunker');
        } else if (ev.type === 'tree') {
          this.sound.playBounce(6, false);
        } else if (ev.type === 'lipout') {
          this.sound.playCupRattle();
          this.showCallout('AM RAND VORBEI!', 'hazard', 1100);
        }
      }

      if (!state.ball.moving && !state.ball.holedOut) {
        this.onShotSettled();
      }
    }

    this.impact.update(dt);
    this.courseBuilder.update(
      this.elapsedSec,
      { x: this.windVec.x, z: this.windVec.y },
      this.windSpeed,
      this.camera.position
    );

    this.updateCamera(dt);
    if (this.tvMode) {
      // Maintain a readable ball during the initial camera hold at low receiver resolutions.
      const distance = this.camera.position.distanceTo(this.ballMesh.position);
      const pixelHeight = this.canvas.height * this.camera.projectionMatrix.elements[5];
      const minScale = 5 * distance / (this.ballVisualRadius * pixelHeight);
      this.ballMesh.scale.setScalar(state.ball.moving ? THREE.MathUtils.clamp(minScale, 1, 4) : 1);
    }
    this.renderer.render(this.scene, this.camera);

    if (this.benchEl) {
      if (!this.lastBenchDomMs) this.lastBenchDomMs = nowMs - rawDeltaMs;
      this.benchFrameCount += 1;
      this.benchCpuTotalMs += performance.now() - frameStartMs;
      const windowMs = nowMs - this.lastBenchDomMs;
      if (windowMs >= 1000) {
        const fps = this.benchFrameCount * 1000 / windowMs;
        const cpuMs = this.benchCpuTotalMs / this.benchFrameCount;
        this.lastBenchDomMs = nowMs;
        this.benchFrameCount = 0;
        this.benchCpuTotalMs = 0;
        const size = this.renderer.getDrawingBufferSize(this.benchSizeVec);
        const stats = this.renderer.info.render;
        const qLabel = (this.quality === 'tv' ? 'low' : this.quality).toUpperCase();
        this.benchEl.textContent =
          `${fps.toFixed(1)} fps · ${cpuMs.toFixed(1)} ms CPU · ${size.x}×${size.y} · ${stats.calls} draws · ${Math.round(stats.triangles / 1000)}k tris · ${this.tvMode ? `TV/${qLabel}` : qLabel}`;
      }
    }
  };
}

new GolfGameApp();
