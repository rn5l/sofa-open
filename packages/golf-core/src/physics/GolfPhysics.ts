import * as THREE from 'three';
import { getScaledClubSpec, swingLimit } from '../course/clubs';
import {
  getActiveCourse,
  getActiveHoles
} from '../course/courseRegistry';
import {
  getPinPosition,
  sampleHoleTerrain,
  sampleMacroTerrainHeight,
  sampleTerrainNormal
} from '../course/terrain';
import type {
  ClubSpec,
  HoleDefinition,
  PlayerSkillProfile,
  ShotCommand,
  SpinMode,
  SurfaceType,
  TreeCollider
} from '../types/golf';

export interface BallState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  angularVel: THREE.Vector3;
  moving: boolean;
  holedOut: boolean;
  hazard: 'none' | 'water' | 'ob';
  surface: SurfaceType;
  maxHeight: number;
  carryDistance: number;
  firstBounceDone: boolean;
  treeHitCooldown: number;
  pendingTime: number;
  exitingCup: boolean;
  spinMode: SpinMode;
}

export interface PhysicsStepEvent {
  type: 'bounce' | 'tree' | 'water' | 'ob' | 'cup' | 'lipout' | 'stop';
  surface?: SurfaceType;
  speed?: number;
}

// Physical constants adapted from jcole/golf-shot-simulation
const GRAVITY = 9.81;
const BALL_MASS = 0.0459; // kg
const BALL_DIAMETER = 0.04267; // m
const CROSS_AREA = (Math.PI * BALL_DIAMETER * BALL_DIAMETER) / 4;
const AIR_DENSITY = 1.2041; // kg/m^3
const LIFT_COEFF = 0.0000105;
const SPIN_DECAY_PER_SEC = 0.055;

const BALL_RADIUS = 0.042;
const CUP_RADIUS = 0.108;
const PHYSICS_DT = 1 / 180;

export function createInitialBallState(hole: HoleDefinition, posX: number, posZ: number): BallState {
  const { height, surface } = sampleHoleTerrain(hole, posX, posZ);
  return {
    pos: new THREE.Vector3(posX, height + BALL_RADIUS, posZ),
    vel: new THREE.Vector3(),
    angularVel: new THREE.Vector3(),
    moving: false,
    holedOut: false,
    hazard: 'none',
    surface,
    maxHeight: 0,
    carryDistance: 0,
    firstBounceDone: false,
    treeHitCooldown: 0,
    pendingTime: 0,
    exitingCup: false,
    spinMode: 'normal'
  };
}

function buildInitialAngularVelocity(
  club: ClubSpec,
  aimYawRad: number,
  faceAngleDeg: number,
  power: number,
  spinMode: SpinMode = 'normal',
  startSurface: SurfaceType = 'fairway'
): THREE.Vector3 {
  if (club.isPutter) return new THREE.Vector3();

  // Backspin axis perpendicular to aimYawRad in horizontal plane so (omega x v) points +Y
  const backX = -Math.cos(aimYawRad);
  const backZ = Math.sin(aimYawRad);

  // Tilt spin axis around vertical based on face angle (positive face -> fade/slice right)
  const spinTiltRad = THREE.MathUtils.degToRad(faceAngleDeg * club.spinSensitivity * 2.35);
  const axis = new THREE.Vector3(
    backX * Math.cos(spinTiltRad),
    -Math.sin(spinTiltRad),
    backZ * Math.cos(spinTiltRad)
  ).normalize();

  // Keep airborne Magnus lift balanced across spin modes; full spin-mode bite/release applies on ground bounce
  const airSpinMult =
    spinMode === 'roll' ? (club.loftDeg < 20 ? 0.96 : 0.88) : spinMode === 'bite' ? 1.08 : 1.0;
  const lieSpinMult = startSurface === 'rough' ? 0.85 : startSurface === 'bunker' ? 0.78 : 1.0;
  const rpm = club.backspin * (0.45 + 0.55 * power) * airSpinMult * lieSpinMult;
  const radPerSec = (rpm * 2 * Math.PI) / 60;
  return axis.multiplyScalar(radPerSec);
}

export function resolveEffectiveSpinMode(club: ClubSpec, spinMode: SpinMode): SpinMode {
  if (club.isPutter) return 'normal';
  if (club.loftDeg < 20 && spinMode === 'bite') return 'normal';
  return spinMode;
}

function computeLaunchAngleDeg(club: ClubSpec, spinMode: SpinMode): number {
  if (club.isPutter) return 0;
  const effSpin = resolveEffectiveSpinMode(club, spinMode);
  const spinLaunchAdj =
    club.loftDeg >= 20
      ? effSpin === 'roll'
        ? -2.5
        : effSpin === 'bite'
          ? 3.0
          : 0
      : effSpin === 'roll'
        ? -1.5
        : 0;
  return Math.max(4, Math.min(54, club.launchAngleDeg + spinLaunchAdj));
}

function computeLaunchParams(
  hole: HoleDefinition,
  posX: number,
  posZ: number,
  club: ClubSpec,
  aimYawRad: number,
  shot: ShotCommand,
  effectiveMaxMeters?: number,
  profile?: PlayerSkillProfile,
  knownStartSurface?: SurfaceType
): {
  vel: THREE.Vector3;
  angularVel: THREE.Vector3;
  startSurface: SurfaceType;
  isPutter: boolean;
  effectiveSpin: SpinMode;
} {
  const scaledClub = getScaledClubSpec(club, profile);
  const spinMode = resolveEffectiveSpinMode(scaledClub, shot.spinMode ?? 'normal');
  const startSurface = knownStartSurface ?? sampleHoleTerrain(hole, posX, posZ).surface;
  const limit = swingLimit(startSurface, scaledClub);
  // Full 0..100% power is always available even from rough/bunker.
  // Up to `limit` (e.g. 75% rough, 50% bunker), shots fly reliably straight (1x deviation).
  // Pushing past `limit` progressively amplifies face deviation and resulting spin/curve.
  const power = THREE.MathUtils.clamp(shot.power, 0.05, 1);
  const excess = Math.max(0, power - limit);
  const overRatio = limit < 1 ? excess / (1 - limit) : 0;
  // A dead-straight strike (faceAngleDeg === 0) stays straight even at 100%.
  const overFaceMult =
    1 + (overRatio * 0.8 + overRatio * overRatio * 1.6) * (startSurface === 'bunker' ? 1.35 : 1.0);
  const face = shot.faceAngleDeg * overFaceMult;
  const hasExplicitSpin = shot.sideSpin !== undefined;
  const spinAngleDeg = hasExplicitSpin
    ? (THREE.MathUtils.clamp(shot.sideSpin!, -1, 1) * 16 + shot.faceAngleDeg * 0.15) * overFaceMult
    : face;
  const missPenalty = 1 - Math.abs(shot.sweetSpot) * 0.08;

  const spinSpeedMult = spinMode === 'bite' ? 0.96 : 1.0;

  let finalSpeed: number;
  if (scaledClub.isPutter) {
    const maxRange = effectiveMaxMeters ?? scaledClub.nominalMeters;
    const greenMaxSpeed = Math.sqrt(2 * 0.78 * maxRange);
    const offGreenBoost =
      startSurface === 'green' ? 1.0 : startSurface === 'fringe' ? 1.18 : 1.45;
    finalSpeed = greenMaxSpeed * power * offGreenBoost;
  } else if (scaledClub.isChip) {
    const maxRange = effectiveMaxMeters ?? scaledClub.nominalMeters;
    const chipMaxSpeed = scaledClub.launchSpeed * Math.sqrt(maxRange / scaledClub.nominalMeters);
    finalSpeed = chipMaxSpeed * power * missPenalty * spinSpeedMult;
  } else {
    const speed = scaledClub.launchSpeed * (0.18 + 0.82 * power);
    finalSpeed = speed * missPenalty * spinSpeedMult;
  }

  const totalYaw =
    aimYawRad -
    THREE.MathUtils.degToRad(face * (scaledClub.isPutter ? 0.35 : hasExplicitSpin ? 0.28 : 0.14));
  const loftRad = THREE.MathUtils.degToRad(computeLaunchAngleDeg(scaledClub, spinMode));

  const horizSpeed = finalSpeed * Math.cos(loftRad);
  const vertSpeed = scaledClub.isPutter ? 0 : finalSpeed * Math.sin(loftRad);

  return {
    vel: new THREE.Vector3(Math.sin(totalYaw) * horizSpeed, vertSpeed, Math.cos(totalYaw) * horizSpeed),
    angularVel: buildInitialAngularVelocity(
      scaledClub,
      totalYaw,
      spinAngleDeg,
      power,
      spinMode,
      startSurface
    ),
    startSurface,
    isPutter: Boolean(scaledClub.isPutter),
    effectiveSpin: spinMode
  };
}

export function launchBall(
  state: BallState,
  hole: HoleDefinition,
  club: ClubSpec,
  aimYawRad: number,
  shot: ShotCommand,
  effectiveMaxMeters?: number,
  profile?: PlayerSkillProfile
): void {
  const params = computeLaunchParams(
    hole,
    state.pos.x,
    state.pos.z,
    club,
    aimYawRad,
    shot,
    effectiveMaxMeters,
    profile,
    state.surface
  );

  state.vel.copy(params.vel);
  state.angularVel.copy(params.angularVel);
  state.moving = true;
  state.holedOut = false;
  state.hazard = 'none';
  state.maxHeight = state.pos.y;
  state.carryDistance = 0;
  state.firstBounceDone = params.isPutter;
  state.treeHitCooldown = 0;
  state.pendingTime = 0;
  state.exitingCup = false;
  state.spinMode = params.effectiveSpin;
}

const _relVel = new THREE.Vector3();
const _magnus = new THREE.Vector3();

function applyAirForces(
  vel: THREE.Vector3,
  angularVel: THREE.Vector3,
  windVec: THREE.Vector2,
  dt: number
): void {
  // Amplify wind coupling slightly so 1.2–5.6 m/s gusts noticeably move full shots.
  _relVel.set(vel.x - windVec.x * 1.75, vel.y, vel.z - windVec.y * 1.75);
  const speed = _relVel.length();

  if (speed > 0.2) {
    // Reynolds-adjusted dimpled golf ball drag coefficient
    const cd = 0.23 * Math.min(1.6, Math.max(0.85, 22 / speed));
    const dragDecel = (0.5 * cd * AIR_DENSITY * CROSS_AREA * speed) / BALL_MASS;
    vel.addScaledVector(_relVel, -dragDecel * dt);

    // 3D Magnus lift & curve: (omega x v_rel) * liftCoeff / mass
    _magnus.crossVectors(angularVel, _relVel).multiplyScalar(LIFT_COEFF / BALL_MASS);
    // Clamp upward Magnus so high-spin wedges stay realistic
    if (_magnus.y > 5.8) _magnus.y = 5.8;
    vel.addScaledVector(_magnus, dt);
  }

  vel.y -= GRAVITY * dt;
  angularVel.multiplyScalar(Math.max(0, 1 - SPIN_DECAY_PER_SEC * dt));
}

function buildFallbackTreeColliders(hole: HoleDefinition): TreeCollider[] {
  const out: TreeCollider[] = [];
  const pin = getPinPosition(hole);
  const tees = [hole.teeMen, hole.teeWomen];

  const isVisibleOnHole = (x: number, z: number, kind: TreeCollider['kind']) => {
    const pinClear = kind === 'bush' ? 12 : 18;
    if (Math.hypot(x - pin.x, z - pin.z) < pinClear) return false;
    for (const tee of tees) {
      const dx = pin.x - tee.x;
      const dz = pin.z - tee.z;
      const sightLen = Math.hypot(dx, dz) || 1;
      const dirX = dx / sightLen;
      const dirZ = dz / sightLen;
      const relX = x - tee.x;
      const relZ = z - tee.z;
      const proj = relX * dirX + relZ * dirZ;
      const perp = Math.abs(-relX * dirZ + relZ * dirX);
      const sightMax = kind === 'bush' ? 16 : Math.min(54, sightLen * 0.55);
      const perpMin = kind === 'bush' ? 6 : 12;
      if (proj > -8 && proj < sightMax && perp < perpMin) return false;
    }
    return true;
  };

  const resolveKind = (raw: string | undefined, idx: number): TreeCollider['kind'] => {
    if (raw === 'bush') return 'bush';
    if (raw === 'cypress') return 'cypress';
    if (raw === 'pine') return 'pine';
    if (raw === 'poplar' || (raw === 'deciduous' && idx % 4 === 0)) return 'poplar';
    return 'broadleaf';
  };

  const pushTrees = (
    list: Array<{ x: number; z: number; scale?: number; kind?: string }>,
    baseTreeH: number
  ) => {
    list.forEach((t, idx) => {
      const kind = resolveKind(t.kind, idx);
      if (!isVisibleOnHole(t.x, t.z, kind)) return;
      const height = kind === 'bush' ? (t.scale ?? 1) * 2.1 : (t.scale ?? 1) * baseTreeH;
      out.push({
        x: t.x,
        z: t.z,
        baseY: sampleMacroTerrainHeight(t.x, t.z),
        height,
        kind
      });
    });
  };

  pushTrees(hole.trees, 14.5);
  pushTrees(getActiveCourse().trees ?? [], 14.2);
  for (const h of getActiveHoles()) {
    if (h.number === hole.number) continue;
    pushTrees(h.trees, 14.2);
  }
  return out;
}

function applyTreeCollisions(
  state: BallState,
  trees: TreeCollider[],
  events: PhysicsStepEvent[]
): void {
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    const maxR = t.kind === 'bush' ? t.height * 0.65 : t.height * 0.3;
    const dx = state.pos.x - t.x;
    const dz = state.pos.z - t.z;
    if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) continue;

    const relY = state.pos.y - t.baseY;
    if (relY < -0.2 || relY > t.height * 1.04) continue;

    const distXZ = Math.hypot(dx, dz);

    if (t.kind === 'bush') {
      const frac = THREE.MathUtils.clamp((relY / Math.max(0.4, t.height)) * 0.9 + 0.1, 0.1, 0.95);
      const bushR = Math.max(t.height * 0.35, t.height * 0.58 * Math.sin(frac * Math.PI));
      if (distXZ < bushR && state.treeHitCooldown <= 0) {
        state.vel.x *= 0.35;
        state.vel.z *= 0.35;
        state.vel.y = Math.min(state.vel.y * 0.3, -0.8);
        state.angularVel.multiplyScalar(0.35);
        state.treeHitCooldown = 0.22;
        events.push({ type: 'tree', speed: state.vel.length() });
      }
      continue;
    }

    // Solid trunk collision (both airborne and ground roll)
    const trunkR = Math.max(0.32, t.height * 0.036);
    if (relY < t.height * 0.46 && distXZ < trunkR) {
      const nx = dx / (distXZ || 1);
      const nz = dz / (distXZ || 1);
      state.pos.x = t.x + nx * (trunkR + 0.05);
      state.pos.z = t.z + nz * (trunkR + 0.05);
      const dotXZ = state.vel.x * nx + state.vel.z * nz;
      if (dotXZ < 0) {
        state.vel.x -= 1.55 * dotXZ * nx;
        state.vel.z -= 1.55 * dotXZ * nz;
      } else {
        state.vel.x = -state.vel.x * 0.5 + nx * 1.5;
        state.vel.z = -state.vel.z * 0.5 + nz * 1.5;
      }
      state.vel.y *= 0.6;
      state.treeHitCooldown = 0.12;
      events.push({ type: 'tree', speed: state.vel.length() });
      continue;
    }

    // Canopy foliage knockdown
    if (relY >= t.height * 0.28 && relY <= t.height * 1.02 && state.treeHitCooldown <= 0) {
      const f = (relY - t.height * 0.28) / Math.max(0.5, t.height * 0.74);
      let canopyR: number;
      if (t.kind === 'pine') {
        canopyR = t.height * 0.26 * (1 - f * 0.78);
      } else if (t.kind === 'poplar') {
        canopyR = t.height * 0.14 * (1 - f * 0.52);
      } else {
        canopyR = t.height * 0.28 * Math.sin(THREE.MathUtils.clamp(f, 0.08, 0.95) * Math.PI);
      }
      if (distXZ < canopyR) {
        const nx = dx / (distXZ || 1);
        const nz = dz / (distXZ || 1);
        state.vel.x = state.vel.x * 0.38 + nx * 1.2;
        state.vel.z = state.vel.z * 0.38 + nz * 1.2;
        state.vel.y = Math.min(state.vel.y * 0.35, -2.0);
        state.angularVel.multiplyScalar(0.3);
        state.treeHitCooldown = 0.24;
        events.push({ type: 'tree', speed: state.vel.length() });
      }
    }
  }
}

// Paths overlay rough in the terrain shader. Keep the underlying lie for
// club selection and the Cast protocol, and resolve contact per physics step.
type Contact = SurfaceType | 'gravel' | 'asphalt';

export function hitsPath(path: { width: number; points: { x: number; z: number }[] },
  x: number, z: number, minRadius = 0): boolean {
  const radius = Math.max(path.width / 2, minRadius);
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1], b = path.points[i];
    if (x < Math.min(a.x, b.x) - radius || x > Math.max(a.x, b.x) + radius ||
        z < Math.min(a.z, b.z) - radius || z > Math.max(a.z, b.z) + radius) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    if ((x - a.x - t * dx) ** 2 + (z - a.z - t * dz) ** 2 <= radius * radius) return true;
  }
  return false;
}

function contact(surface: SurfaceType, pos: THREE.Vector3): Contact {
  const paths = getActiveCourse().environment?.paths;
  if (surface === 'rough' && paths) {
    for (let i = paths.length - 1; i >= 0; i--) {
      if (hitsPath(paths[i], pos.x, pos.z)) return paths[i].width >= 6 ? 'asphalt' : 'gravel';
    }
  }
  return surface;
}

function isPlayableTurf(surface: Contact): boolean {
  return surface === 'green' || surface === 'fringe' || surface === 'fairway' || surface === 'tee';
}

function getSpinRollFrictionMult(surface: SurfaceType, spinMode: SpinMode): number {
  if (!isPlayableTurf(surface)) return 1.0;
  return spinMode === 'roll' ? 0.93 : spinMode === 'bite' ? 1.08 : 1.0;
}

function computePostBounceHorizSpeed(
  vHoriz: number,
  impactSpeed: number,
  spinRpm: number,
  surface: Contact,
  spinMode: SpinMode
): number {
  const surfaceGrip = getSurfaceSpinGrip(surface);
  const baseDamp = getSurfaceBounceDamp(surface);
  const playable = isPlayableTurf(surface);
  const effDamp = playable
    ? spinMode === 'roll'
      ? Math.min(0.78, baseDamp + 0.06)
      : spinMode === 'bite'
        ? Math.max(0.40, baseDamp - 0.08)
        : baseDamp
    : baseDamp;
  const landingSpinMult = playable ? (spinMode === 'roll' ? 0.55 : spinMode === 'bite' ? 1.85 : 1.0) : 1.0;
  const effSpinRpm = spinRpm * landingSpinMult;
  const steepness = Math.min(1.3, impactSpeed / Math.max(2.0, vHoriz));
  const brake = (effSpinRpm / 10000) * surfaceGrip * (0.45 + 0.55 * steepness) * 7.5;
  const nextHoriz = vHoriz * effDamp - brake;
  if (surface === 'green') {
    return effSpinRpm > 8500 ? Math.max(-1.6, nextHoriz) : Math.max(0.25, nextHoriz);
  }
  return Math.max(0.15, nextHoriz);
}

export function stepBallPhysics(
  state: BallState,
  hole: HoleDefinition,
  windVec: THREE.Vector2,
  dt: number,
  startPos: THREE.Vector3,
  ignoreTrees = false,
  collidableTrees?: TreeCollider[]
): PhysicsStepEvent[] {
  if (!state.moving) return [];

  const events: PhysicsStepEvent[] = [];
  const subDt = PHYSICS_DT;
  state.pendingTime += dt;
  const subSteps = Math.floor((state.pendingTime + 1e-10) / subDt);
  state.pendingTime -= subSteps * subDt;
  if (!subSteps) return events;
  const pin = getPinPosition(hole);
  const trees = ignoreTrees ? null : (collidableTrees ?? buildFallbackTreeColliders(hole));

  for (let s = 0; s < subSteps; s++) {
    if (!state.moving) break;
    state.treeHitCooldown = Math.max(0, state.treeHitCooldown - subDt);

    const terrain = sampleHoleTerrain(hole, state.pos.x, state.pos.z);
    state.surface = terrain.surface;
    const groundY = terrain.height + BALL_RADIUS;
    const airborne =
      state.pos.y > groundY + 0.001 || Math.abs(state.vel.y) > 0.05 || !state.firstBounceDone;

    if (airborne) {
      applyAirForces(state.vel, state.angularVel, windVec, subDt);
      state.pos.addScaledVector(state.vel, subDt);
      state.maxHeight = Math.max(state.maxHeight, state.pos.y);

      if (trees) {
        applyTreeCollisions(state, trees, events);
      }
    } else {
      // Ground rolling & slope physics
      state.pos.y = groundY;
      const normal = sampleTerrainNormal(hole, state.pos.x, state.pos.z);

      state.vel.x += normal.nx * GRAVITY * 0.71 * subDt;
      state.vel.z += normal.nz * GRAVITY * 0.71 * subDt;

      const friction =
        getSurfaceFriction(contact(terrain.surface, state.pos)) * getSpinRollFrictionMult(terrain.surface, state.spinMode);
      const speedXZ = Math.hypot(state.vel.x, state.vel.z);
      if (speedXZ > 0.001) {
        const drop = Math.min(speedXZ, friction * subDt);
        const scale = (speedXZ - drop) / speedXZ;
        state.vel.x *= scale;
        state.vel.z *= scale;
      }

      state.pos.x += state.vel.x * subDt;
      state.pos.z += state.vel.z * subDt;

      state.vel.y = 0;

      if (trees) {
        applyTreeCollisions(state, trees, events);
      }
    }

    const postTerrain = sampleHoleTerrain(hole, state.pos.x, state.pos.z);
    state.surface = postTerrain.surface;
    const postGroundY = postTerrain.height + BALL_RADIUS;
    if (!airborne) state.pos.y = postGroundY;

    if (airborne && state.pos.y <= postGroundY + 0.001) {
      const normal = sampleTerrainNormal(hole, state.pos.x, state.pos.z);
      const dot = state.vel.x * normal.nx + state.vel.y * normal.ny + state.vel.z * normal.nz;

      if (dot < 0 || !state.firstBounceDone) {
        if (!state.firstBounceDone) {
          state.firstBounceDone = true;
          state.carryDistance = Math.hypot(state.pos.x - startPos.x, state.pos.z - startPos.z);
        }

        if (postTerrain.surface === 'water') {
          state.moving = false;
          state.hazard = 'water';
          events.push({ type: 'water' });
          break;
        }
        if (postTerrain.surface === 'ob') {
          state.moving = false;
          state.hazard = 'ob';
          events.push({ type: 'ob' });
          break;
        }

        const impactSpeed = Math.max(Math.abs(state.vel.y), Math.abs(Math.min(0, dot)));
        const ground = contact(postTerrain.surface, state.pos);
        const restitution = getSurfaceRestitution(ground);

        state.pos.y = postGroundY;
        if (dot < 0) {
          state.vel.x -= (1 + restitution) * dot * normal.nx;
          state.vel.y -= (1 + restitution) * dot * normal.ny;
          state.vel.z -= (1 + restitution) * dot * normal.nz;
        }

        // Tangential backspin bite / release on bounce
        const vHoriz = Math.hypot(state.vel.x, state.vel.z);
        if (vHoriz > 0.05) {
          const hx = state.vel.x / vHoriz;
          const hz = state.vel.z / vHoriz;
          const spinRpm = (Math.hypot(state.angularVel.x, state.angularVel.z) * 60) / (2 * Math.PI);
          const nextHoriz = computePostBounceHorizSpeed(
            vHoriz,
            impactSpeed,
            spinRpm,
            ground,
            state.spinMode
          );
          state.vel.x = hx * nextHoriz;
          state.vel.z = hz * nextHoriz;
        }
        state.angularVel.multiplyScalar(0.32);

        const vNormalAfter =
          state.vel.x * normal.nx + state.vel.y * normal.ny + state.vel.z * normal.nz;
        if (vNormalAfter < 0.55) {
          state.vel.x -= vNormalAfter * normal.nx;
          state.vel.z -= vNormalAfter * normal.nz;
          state.vel.y = 0;
          state.pos.y = postGroundY;
        } else {
          state.pos.y = postGroundY + 0.004;
        }

        events.push({ type: 'bounce', surface: postTerrain.surface, speed: impactSpeed });
      } else {
        // Grazing a steep downslope while moving parallel/away: keep ball cleanly above terrain
        state.pos.y = postGroundY + 0.002;
      }
    }

    // Check hazard ONLY when touching/rolling on the ground (never while flying over a lake!)
    const touchingGround = state.pos.y <= postGroundY + 0.04;
    if (touchingGround && (postTerrain.surface === 'water' || postTerrain.surface === 'ob') && !state.firstBounceDone) {
      state.firstBounceDone = true;
      state.carryDistance = Math.hypot(state.pos.x - startPos.x, state.pos.z - startPos.z);
    }
    if (touchingGround && postTerrain.surface === 'water') {
      state.moving = false;
      state.hazard = 'water';
      events.push({ type: 'water' });
      break;
    }
    if (touchingGround && postTerrain.surface === 'ob') {
      state.moving = false;
      state.hazard = 'ob';
      events.push({ type: 'ob' });
      break;
    }

    // Cup capture
    const distToPin = Math.hypot(state.pos.x - pin.x, state.pos.z - pin.z);
    const heightAboveGreen = state.pos.y - postGroundY;
    const rollSpeed = Math.hypot(state.vel.x, state.vel.z);

    // Resolve a rim contact once, even if the ball takes several ticks to cross the cup.
    if (distToPin > CUP_RADIUS + 0.005) state.exitingCup = false;
    if (!state.exitingCup && distToPin <= CUP_RADIUS && heightAboveGreen < 0.08) {
      const offset = Math.abs((state.pos.x - pin.x) * state.vel.z -
        (state.pos.z - pin.z) * state.vel.x) / Math.max(rollSpeed, 0.001);
      const edge = Math.min(1, offset / CUP_RADIUS);
      if (rollSpeed <= 3.15 * Math.sqrt(1 - 0.97 * edge * edge)) {
        state.pos.set(pin.x, postTerrain.height - 0.06, pin.z);
        state.vel.set(0, 0, 0);
        state.moving = false;
        state.holedOut = true;
        events.push({ type: 'cup' });
        break;
      } else {
        state.exitingCup = true;
        const vx = state.vel.x;
        const vz = state.vel.z;
        const side = Math.sign((state.pos.x - pin.x) * vz - (state.pos.z - pin.z) * vx);
        const turn = side * edge * 0.45;
        state.vel.x = vx * 0.64 + vz * turn;
        state.vel.z = vz * 0.64 - vx * turn;
        events.push({ type: 'lipout' });
      }
    }

    if (state.pos.y <= postGroundY + 0.02 && rollSpeed < 0.08 && Math.abs(state.vel.y) < 0.1) {
      const normal = sampleTerrainNormal(hole, state.pos.x, state.pos.z);
      const slopePull = Math.hypot(normal.nx, normal.nz) * GRAVITY * 0.71;
      const surfFriction = getSurfaceFriction(contact(postTerrain.surface, state.pos));
      if (slopePull < surfFriction * 0.92 || rollSpeed < 0.035) {
        state.vel.set(0, 0, 0);
        state.moving = false;
        events.push({ type: 'stop' });
        break;
      }
    }
  }

  return events;
}

function getSurfaceRestitution(surface: Contact): number {
  switch (surface) {
    case 'asphalt': return .43;
    case 'gravel': return .36;
    case 'green':
    case 'fringe':
      return 0.27;
    case 'fairway':
    case 'tee':
      return 0.33;
    case 'track':
      return 0.37;
    case 'rough':
      return 0.23;
    case 'bunker':
      return 0.05;
    default:
      return 0.25;
  }
}

function getSurfaceSpinGrip(surface: Contact): number {
  switch (surface) {
    case 'asphalt': return .16;
    case 'gravel': return .24;
    case 'green':
      return 1.0;
    case 'fringe':
      return 0.75;
    case 'fairway':
    case 'tee':
      return 0.62;
    case 'track':
      return 0.35;
    case 'rough':
      return 0.25;
    case 'bunker':
      return 0.15;
    default:
      return 0.4;
  }
}

function getSurfaceBounceDamp(surface: Contact): number {
  switch (surface) {
    case 'asphalt': return .81;
    case 'gravel': return .74;
    case 'bunker':
      return 0.18;
    case 'rough':
      return 0.56;
    case 'green':
      return 0.68;
    case 'fringe':
      return 0.67;
    case 'fairway':
    case 'tee':
      return 0.72;
    case 'track':
      return 0.72;
    default:
      return 0.66;
  }
}

function getSurfaceFriction(surface: Contact): number {
  switch (surface) {
    case 'asphalt': return 2.1;
    case 'gravel': return 3.1;
    case 'green':
      return 0.78;
    case 'fringe':
      return 1.9;
    case 'fairway':
    case 'tee':
      return 3.8;
    case 'track':
      return 4.0;
    case 'rough':
      return 5.2;
    case 'bunker':
      return 15.0;
    default:
      return 5.0;
  }
}

/** Short trajectory guide for aiming (uses real aerodynamic physics without wind) */
export function computeAimGuidePoints(
  hole: HoleDefinition,
  startPos: THREE.Vector3,
  club: ClubSpec,
  aimYawRad: number,
  effectiveMaxMeters = club.nominalMeters
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const dirX = Math.sin(aimYawRad);
  const dirZ = Math.cos(aimYawRad);

  if (club.isPutter) {
    const startSurf = sampleHoleTerrain(hole, startPos.x, startPos.z).surface;
    const offGreenBoost = startSurf === 'green' ? 1.0 : startSurf === 'fringe' ? 1.18 : 1.45;
    const speed = Math.sqrt(2 * 0.62 * effectiveMaxMeters) * 0.6 * offGreenBoost;
    const pos = startPos.clone();
    const vel = new THREE.Vector3(dirX * speed, 0, dirZ * speed);
    const stepDt = 0.08;
    for (let i = 0; i < 36; i++) {
      const t = sampleHoleTerrain(hole, pos.x, pos.z);
      pts.push(new THREE.Vector3(pos.x, t.height + 0.06, pos.z));
      const normal = sampleTerrainNormal(hole, pos.x, pos.z);
      vel.x += normal.nx * GRAVITY * 1.15 * stepDt;
      vel.z += normal.nz * GRAVITY * 1.15 * stepDt;
      const spd = Math.hypot(vel.x, vel.z);
      if (spd < 0.12) break;
      const fric = getSurfaceFriction(contact(t.surface, pos));
      const scale = Math.max(0, spd - fric * stepDt) / spd;
      vel.x *= scale;
      vel.z *= scale;
      pos.x += vel.x * stepDt;
      pos.z += vel.z * stepDt;
    }
    return pts;
  }

  const loftRad = THREE.MathUtils.degToRad(computeLaunchAngleDeg(club, 'normal'));
  const speed = club.launchSpeed * 0.92;
  const pos = startPos.clone();
  const vel = new THREE.Vector3(
    dirX * speed * Math.cos(loftRad),
    speed * Math.sin(loftRad),
    dirZ * speed * Math.cos(loftRad)
  );
  const angVel = buildInitialAngularVelocity(club, aimYawRad, 0, 0.9, 'normal', 'fairway');
  const zeroWind = new THREE.Vector2(0, 0);

  for (let i = 0; i < 24; i++) {
    pts.push(pos.clone());
    applyAirForces(vel, angVel, zeroWind, 0.065);
    pos.addScaledVector(vel, 0.065);
    const groundY = sampleHoleTerrain(hole, pos.x, pos.z).height + 0.05;
    if (pos.y <= groundY) {
      pos.y = groundY;
      pts.push(pos.clone());
      break;
    }
  }
  return pts;
}

export interface ShotPreviewResult {
  carryPoints: THREE.Vector3[];
  rollPoints: THREE.Vector3[];
  carryPos: THREE.Vector3;
  finalPos: THREE.Vector3;
  carryDist: number;
  totalDist: number;
  maxHeight: number;
}

const ZERO_WIND = new THREE.Vector2(0, 0);

/**
 * Simulates a zero-wind aerodynamic shot from startPos to obtain exact carry and rollout paths.
 */
export function simulateShotPreview(
  hole: HoleDefinition,
  startPos: THREE.Vector3,
  club: ClubSpec,
  aimYawRad: number,
  power: number,
  spinMode: SpinMode = 'normal',
  effectiveMaxMeters?: number,
  profile?: PlayerSkillProfile
): ShotPreviewResult {
  const simState = createInitialBallState(hole, startPos.x, startPos.z);
  simState.pos.copy(startPos);

  launchBall(
    simState,
    hole,
    club,
    aimYawRad,
    { power, faceAngleDeg: 0, sweetSpot: 0, spinMode, source: 'keyboard' },
    effectiveMaxMeters,
    profile
  );

  const carryPoints: THREE.Vector3[] = [];
  const rollPoints: THREE.Vector3[] = [];
  const carryPos = startPos.clone();
  let carryRecorded = Boolean(club.isPutter);

  if (club.isPutter) {
    rollPoints.push(startPos.clone());
  } else {
    carryPoints.push(startPos.clone());
  }

  const stepDt = 1 / 30;
  for (let step = 0; step < 240 && simState.moving; step++) {
    stepBallPhysics(simState, hole, ZERO_WIND, stepDt, startPos, true);

    if (!carryRecorded && simState.firstBounceDone) {
      carryRecorded = true;
      carryPos.copy(simState.pos);
      carryPoints.push(carryPos.clone());
      rollPoints.push(carryPos.clone());
    } else if (!carryRecorded) {
      if (step % 2 === 0 || !simState.moving) {
        carryPoints.push(simState.pos.clone());
      }
    } else {
      const last = rollPoints[rollPoints.length - 1];
      if (!last || last.distanceToSquared(simState.pos) > 0.25 || !simState.moving) {
        rollPoints.push(simState.pos.clone());
      }
    }
  }

  if (!carryRecorded) {
    carryPos.copy(simState.pos);
    carryPoints.push(carryPos.clone());
  }

  const carryDist = club.isPutter ? 0 : Math.hypot(carryPos.x - startPos.x, carryPos.z - startPos.z);
  const totalDist = Math.hypot(simState.pos.x - startPos.x, simState.pos.z - startPos.z);

  return {
    carryPoints,
    rollPoints,
    carryPos,
    finalPos: simState.pos.clone(),
    carryDist,
    totalDist,
    maxHeight: simState.maxHeight - startPos.y
  };
}

/**
 * Fast airborne-only carry integration + closed-form rollout estimator for responsive aiming & meter markers.
 * Integrates only until first ground contact using macro terrain heights, then estimates rollout analytically.
 */
export function computeFastShotEstimate(
  hole: HoleDefinition,
  startPos: THREE.Vector3,
  club: ClubSpec,
  aimYawRad: number,
  power: number,
  spinMode: SpinMode = 'normal',
  effectiveMaxMeters?: number,
  profile?: PlayerSkillProfile,
  knownStartSurface?: SurfaceType,
  wind: THREE.Vector2 = ZERO_WIND
): ShotPreviewResult {
  const dirX = Math.sin(aimYawRad);
  const dirZ = Math.cos(aimYawRad);

  if (club.isPutter) {
    const maxRange = effectiveMaxMeters ?? club.nominalMeters;
    const estDist = maxRange * Math.min(1, power) ** 2;
    const endX = startPos.x + dirX * estDist;
    const endZ = startPos.z + dirZ * estDist;
    const endPos = new THREE.Vector3(endX, sampleMacroTerrainHeight(endX, endZ) + BALL_RADIUS, endZ);
    return {
      carryPoints: [],
      rollPoints: [startPos.clone(), endPos],
      carryPos: startPos.clone(),
      finalPos: endPos,
      carryDist: 0,
      totalDist: estDist,
      maxHeight: 0
    };
  }

  const params = computeLaunchParams(
    hole,
    startPos.x,
    startPos.z,
    club,
    aimYawRad,
    { power, faceAngleDeg: 0, sweetSpot: 0, spinMode, source: 'keyboard' },
    effectiveMaxMeters,
    profile,
    knownStartSurface
  );

  const pos = startPos.clone();
  const prevPos = startPos.clone();
  const vel = params.vel;
  const angVel = params.angularVel;
  const carryPoints: THREE.Vector3[] = [startPos.clone()];
  let carryPos = startPos.clone();
  let maxY = startPos.y;
  // Same flight ticks as live play. Sample terrain sparsely while clear of
  // the ground and replay only the last interval at full contact precision.
  const seaLevel = getActiveCourse().environment?.coastline?.seaLevelY ?? -Infinity;
  const prevVel = vel.clone();
  const prevSpin = angVel.clone();
  const advance = () => {
    applyAirForces(vel, angVel, wind, PHYSICS_DT);
    pos.addScaledVector(vel, PHYSICS_DT);
  };
  for (let step = 0; step < 216; step++) {
    prevPos.copy(pos);
    prevVel.copy(vel);
    prevSpin.copy(angVel);
    for (let tick = 0; tick < 10; tick++) advance();
    maxY = Math.max(maxY, pos.y);
    const ground = Math.max(seaLevel, sampleMacroTerrainHeight(pos.x, pos.z)) + BALL_RADIUS;
    // Also enter exact 180-Hz replay when descending close to ground so narrow ridges/creek banks are never skipped.
    if (pos.y <= ground + 0.04 || (vel.y < 0 && pos.y <= ground + 3.0)) {
      pos.copy(prevPos);
      vel.copy(prevVel);
      angVel.copy(prevSpin);
      let landed = false;
      for (let tick = 0; tick < 10; tick++) {
        advance();
        const terrain = sampleHoleTerrain(hole, pos.x, pos.z);
        const y = terrain.height + BALL_RADIUS;
        const hazard = terrain.surface === 'water' || terrain.surface === 'ob';
        if (pos.y <= y + (hazard ? 0.04 : 0.001)) {
          pos.y = y;
          landed = true;
          break;
        }
      }
      if (landed) {
        carryPoints.push(pos.clone());
        break;
      }
    }
    carryPoints.push(pos.clone());
  }
  carryPos.copy(pos);

  const carryDist = Math.hypot(carryPos.x - startPos.x, carryPos.z - startPos.z);
  const landTerrain = sampleHoleTerrain(hole, carryPos.x, carryPos.z);

  const effSpin = params.effectiveSpin;
  let estRollDist = 0;
  if (landTerrain.surface !== 'water' && landTerrain.surface !== 'ob') {
    const vHoriz = Math.hypot(vel.x, vel.z);
    const impactSpeed = Math.abs(vel.y);
    const spinRpm = (Math.hypot(angVel.x, angVel.z) * 60) / (2 * Math.PI);
    const ground = contact(landTerrain.surface, carryPos);
    const restitution = getSurfaceRestitution(ground);
    const friction =
      getSurfaceFriction(ground) *
      getSpinRollFrictionMult(landTerrain.surface, effSpin);

    let nextHoriz = computePostBounceHorizSpeed(
      vHoriz,
      impactSpeed,
      spinRpm,
      ground,
      effSpin
    );

    // Account for secondary bounce damping (chips & wedges routinely take a 2nd hop above 0.35 m/s)
    const reboundVy = impactSpeed * restitution;
    if (reboundVy >= 0.35 && nextHoriz > 0.25) {
      nextHoriz = computePostBounceHorizSpeed(
        nextHoriz,
        reboundVy,
        spinRpm * 0.32,
        ground,
        effSpin
      );
    }

    const hopBoost = 1 + restitution * 0.25;
    estRollDist =
      nextHoriz >= 0
        ? (nextHoriz * nextHoriz * hopBoost) / (2 * friction)
        : -(nextHoriz * nextHoriz) / (2 * friction);
    if (landTerrain.surface === 'bunker') {
      estRollDist *= 0.35;
    }
    estRollDist = THREE.MathUtils.clamp(estRollDist, -2.5, 60);
  }

  const rollPoints: THREE.Vector3[] = [];
  const rollSegs = 4;
  for (let i = 0; i <= rollSegs; i++) {
    const d = (estRollDist * i) / rollSegs;
    const rx = carryPos.x + dirX * d;
    const rz = carryPos.z + dirZ * d;
    rollPoints.push(new THREE.Vector3(rx, sampleMacroTerrainHeight(rx, rz) + BALL_RADIUS, rz));
  }
  const finalPos = rollPoints[rollPoints.length - 1].clone();
  const totalDist = Math.max(0, carryDist + estRollDist);

  return {
    carryPoints,
    rollPoints,
    carryPos,
    finalPos,
    carryDist,
    totalDist,
    maxHeight: maxY - startPos.y
  };
}

export interface PinPowerMarkers {
  carryPower: number | null;
  totalPower: number | null;
  fullCarryDist: number;
  fullTotalDist: number;
}

function solvePowerForDistance(
  evalAtPower: (p: number) => number,
  targetDist: number,
  fullDist: number,
  limit: number
): number | null {
  if (!Number.isFinite(targetDist) || targetDist <= 0.2) return 0.05;
  if (fullDist < targetDist * 0.99) return null;
  if (evalAtPower(0.05) >= targetDist) return 0.05;

  let lo = 0.05;
  let hi = limit;
  for (let iter = 0; iter < 8; iter++) {
    const mid = (lo + hi) * 0.5;
    if (evalAtPower(mid) < targetDist) lo = mid;
    else hi = mid;
  }
  return THREE.MathUtils.clamp((lo + hi) * 0.5, 0.05, 1.0);
}

/**
 * Solves swing powers for the Carry (first ground touch) and Total Rollout meter markers
 * using the fast airborne + closed-form roll estimator.
 */
export function solvePinPowerMarkers(
  hole: HoleDefinition,
  startPos: THREE.Vector3,
  club: ClubSpec,
  aimYawRad: number,
  targetDist: number,
  spinMode: SpinMode = 'normal',
  effectiveMaxMeters?: number,
  profile?: PlayerSkillProfile,
  knownStartSurface?: SurfaceType,
  wind: THREE.Vector2 = ZERO_WIND
): PinPowerMarkers {
  const startSurface = knownStartSurface ?? sampleHoleTerrain(hole, startPos.x, startPos.z).surface;
  if (club.isPutter) {
    const maxRange = effectiveMaxMeters ?? club.nominalMeters;
    const totalPower =
      targetDist <= maxRange * 1.01
        ? THREE.MathUtils.clamp(Math.sqrt(Math.max(0, targetDist) / Math.max(0.5, maxRange)), 0.05, 1.0)
        : null;
    return {
      carryPower: null,
      totalPower,
      fullCarryDist: 0,
      fullTotalDist: maxRange
    };
  }

  const fullSim = computeFastShotEstimate(
    hole,
    startPos,
    club,
    aimYawRad,
    1,
    spinMode,
    effectiveMaxMeters,
    profile,
    startSurface,
    wind
  );

  const totalPower = solvePowerForDistance(
    (p) =>
      computeFastShotEstimate(
        hole,
        startPos,
        club,
        aimYawRad,
        p,
        spinMode,
        effectiveMaxMeters,
        profile,
        startSurface,
        wind
      ).totalDist,
    targetDist,
    fullSim.totalDist, 1
  );

  const carryPower = solvePowerForDistance(
    (p) =>
      computeFastShotEstimate(
        hole,
        startPos,
        club,
        aimYawRad,
        p,
        spinMode,
        effectiveMaxMeters,
        profile,
        startSurface,
        wind
      ).carryDist,
    targetDist,
    fullSim.carryDist, 1
  );

  return {
    carryPower,
    totalPower,
    fullCarryDist: fullSim.carryDist,
    fullTotalDist: fullSim.totalDist
  };
}
