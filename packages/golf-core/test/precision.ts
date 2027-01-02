import { strict as assert } from 'node:assert';
import { Vector2 } from 'three';
import {
  ASSET_REGISTRY, canPlayClub, getAssetDef, listAssetsByCategory, resolveZoneAssetId, swingLimit, CLUB_BAG, DEFAULT_PLAYER_PROFILE, computeFastShotEstimate, createInitialBallState,
  getHazardReason, hitsPath, getActiveCourse, getActiveHoles, getAvailableCourses, getClubDistanceScale, getEffectiveClubMaxMeters, getPinPosition, getScaledClubSpec,
  launchBall, sampleHoleTerrain, sampleMacroTerrainHeight, sampleTerrainNormal, selectRecommendedClubIndex, setActiveCourse, solvePinPowerMarkers, stepBallPhysics
} from '../src/index';

// Women tee club distance scaling: reduced on full swings (84-88%), unchanged on short game
for (const [clubId, expectedRatio] of [['driver', 0.84], ['7i', 0.86], ['pw', 0.88]] as const) {
  const club = CLUB_BAG.find(c => c.id === clubId)!;
  const menScale = getClubDistanceScale(club, { handicap: 18, tee: 'men' });
  const womenScale = getClubDistanceScale(club, { handicap: 18, tee: 'women' });
  assert.ok(Math.abs(womenScale / menScale - expectedRatio) < 1e-6, `${clubId} ratio mismatch`);
  assert.ok(getScaledClubSpec(club, { handicap: 18, tee: 'women' }).nominalMeters <
    getScaledClubSpec(club, { handicap: 18, tee: 'men' }).nominalMeters);
}
for (const shortId of ['pt', 'chip'] as const) {
  const club = CLUB_BAG.find(c => c.id === shortId)!;
  assert.equal(getClubDistanceScale(club, { handicap: 18, tee: 'women' }), 1.0);
}

setActiveCourse('dortmund');
const dortmundCourse = getActiveCourse();
assert.ok(dortmundCourse.heightmap, 'Dortmund DGM1 heightmap should be loaded');
assert.ok(dortmundCourse.heightmap.cols > 100 && dortmundCourse.heightmap.rows > 100);
assert.ok(
  sampleMacroTerrainHeight(0, 120) - sampleMacroTerrainHeight(0, -140) > 3.0,
  'Dortmund should preserve real south-to-north DGM1 drop'
);
for (const courseId of ['dortmund', 'castrop'] as const) {
  const c = setActiveCourse(courseId);
  for (const h of [c.holes[0], c.holes[Math.min(4, c.holes.length - 1)]]) {
    for (const teeBox of [h.teeMen, h.teeWomen]) {
      const y0 = sampleMacroTerrainHeight(teeBox.x, teeBox.z);
      for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
        assert.ok(Math.abs(sampleMacroTerrainHeight(teeBox.x + dx, teeBox.z + dz) - y0) < 0.05,
          `${courseId} hole ${h.number} tee should be flat inside 2 m`);
      }
    }
  }
}
setActiveCourse('dortmund');
const green = getActiveHoles()[0];
const pin = getPinPosition(green);
assert.equal(new Set(CLUB_BAG.map(c => c.id)).size, 14);
const driver = CLUB_BAG[0];
assert.ok(canPlayClub(driver, 'tee', 0));
assert.ok(!canPlayClub(driver, 'tee', 1));
assert.ok(!canPlayClub(driver, 'fairway', 0));
assert.ok(!canPlayClub(CLUB_BAG[1], 'bunker', 1));
assert.ok(canPlayClub(CLUB_BAG[1], 'rough', 1));
const chip = CLUB_BAG.find(c => c.isChip)!;
assert.equal(getEffectiveClubMaxMeters(chip, 4, 'fairway'), 26);
assert.equal(getEffectiveClubMaxMeters(chip, 21, 'fairway'), 26);
assert.equal(swingLimit('rough', chip), 1);
assert.equal(getEffectiveClubMaxMeters(chip, 21, 'rough'), 26);
assert.equal(swingLimit('bunker', chip), 0.5);
const iron = CLUB_BAG.find(c => c.id === '7i')!;
const teeBall = createInitialBallState(green, green.teeMen.x, green.teeMen.z);
const yaw = Math.atan2(pin.x - teeBall.pos.x, pin.z - teeBall.pos.z);
const fairCarry = computeFastShotEstimate(green, teeBall.pos, iron, yaw, 1, 'normal').carryDist;
const fairBall = createInitialBallState(green, green.teeMen.x, green.teeMen.z);
fairBall.surface = 'fairway';
launchBall(fairBall, green, iron, 0, { power: 0.75, faceAngleDeg: 1, sweetSpot: 0, source: 'keyboard' }, getEffectiveClubMaxMeters(iron, 40, 'fairway'));
for (const lie of ['rough', 'bunker'] as const) {
  const limit = swingLimit(lie);
  assert.equal(limit, lie === 'rough' ? 0.75 : 0.5);
  const max = getEffectiveClubMaxMeters(iron, 40, lie);
  assert.equal(max, getEffectiveClubMaxMeters(iron, 40, 'fairway'), `${lie} keeps full 100% nominal distance`);
  const guide = solvePinPowerMarkers(green, teeBall.pos, iron, yaw, 40, 'normal', max, undefined, lie);
  assert.ok(guide.carryPower && guide.carryPower <= 1);
  assert.ok(
    guide.fullCarryDist > fairCarry * 0.9 && guide.fullCarryDist <= fairCarry * 1.01,
    `${lie} full carry near fairway (${guide.fullCarryDist} vs ${fairCarry})`
  );
  assert.equal(CLUB_BAG[selectRecommendedClubIndex(300, false, lie === 'bunker', lie)].id,
    lie === 'rough' ? '3w' : '4i');
  const strike = (power: number, faceAngleDeg: number) => {
    const ball = createInitialBallState(green, green.teeMen.x, green.teeMen.z);
    ball.surface = lie;
    launchBall(ball, green, iron, 0, {power, faceAngleDeg, sweetSpot: 0, source: 'keyboard'}, max);
    return ball.vel;
  };
  const safe = strike(limit, 1);
  const mid = strike((limit + 1) / 2, 1);
  const over = strike(1, 1);
  const straightOver = strike(1, 0);
  if (lie === 'rough') {
    // At 75% in rough, deviation matches fairway (1.0x reliable straight swing)
    assert.ok(Math.abs(safe.x - fairBall.vel.x) < 1e-6, 'rough safe swing matches fairway accuracy');
  }
  assert.ok(over.length() > safe.length() * 1.05, `${lie} allows swinging harder than safe limit up to 100%`);
  assert.ok(Math.abs(straightOver.x) < 1e-6, `${lie} straight over-swing stays straight`);
  assert.ok(Math.abs(mid.x) > Math.abs(safe.x) && Math.abs(mid.x) < Math.abs(over.x), `${lie} scales smoothly`);
  assert.ok(Math.abs(over.x) > Math.abs(safe.x) * 2.5, `${lie} strongly amplifies deviation at 100%`);
  assert.ok(over.x * strike(1, -1).x < 0);
}

const putter = CLUB_BAG.find(c => c.isPutter)!;
const range = getEffectiveClubMaxMeters(putter, 3.4, 'green');
const start = createInitialBallState(green, pin.x, pin.z - 3.4).pos;
const marker = solvePinPowerMarkers(green, start, putter, 0, 3.4, 'normal', range);
assert.equal(range, 8);
assert.ok(Math.abs(range * marker.totalPower! ** 2 - 3.4) < 1e-6);
for (const speed of [1, 3.2, 4, 6, 9]) {
  const b = createInitialBallState(green, pin.x, pin.z - 0.15);
  const from = b.pos.clone();
  b.firstBounceDone = b.moving = true;
  b.vel.z = speed;
  const events = [];
  for (let i = 0; i < 12; i++) {
    events.push(...stepBallPhysics(b, green, new Vector2(), 1 / 60, from, true));
  }
  assert.deepEqual(events.map(e => e.type), [speed === 1 ? 'cup' : 'lipout']);
  assert.equal(b.holedOut, speed === 1);
}

const castrop = setActiveCourse('castrop');
assert.equal(castrop.holes.length, 27);
assert.ok(castrop.heightmap, 'Castrop DGM1 heightmap should be loaded');
assert.ok(castrop.heightmap.cols > 500 && castrop.heightmap.rows > 400);
assert.ok(
  sampleMacroTerrainHeight(-650, 500) - sampleMacroTerrainHeight(850, 100) > 20.0,
  'Castrop should preserve real west-to-east DGM1 drop into the Barbachtal valley'
);
assert.equal(castrop.environment?.referenceOverlays?.length, 2);
assert.ok((castrop.environment?.paths?.length ?? 0) >= 18, 'Castrop should have >= 18 paths');
// Compare identical impacts and rolls at one position on Dortmunder Straße.
const originalPaths = castrop.environment!.paths!;
const roadPoint = originalPaths[0].points[4];
function pathTrial(width: number, fps: number) {
  const { x, z } = roadPoint;
  const hole = castrop.holes[0];
  const path = { width, points: [{ x: x - 10, z }, { x: x + 10, z }] };
  castrop.environment!.paths = width ? [path] : [];
  const ball = createInitialBallState(hole, x, z);
  const start = ball.pos.clone();
  const calm = new Vector2();
  ball.moving = true;
  ball.vel.y = -7;
  stepBallPhysics(ball, hole, calm, 1 / 180, start, true);
  const roll = createInitialBallState(hole, x, z);
  roll.firstBounceDone = roll.moving = true;
  roll.vel.x = 4;
  for (let i = 0; i < fps * 5 && roll.moving; i++) {
    stepBallPhysics(roll, hole, calm, 1 / fps, start, true);
  }
  assert.ok(!roll.moving);
  return { rebound: ball.vel.y, distance: Math.hypot(roll.pos.x - x, roll.pos.z - z) };
}
try {
  const grass = pathTrial(0, 60), gravel = pathTrial(3, 60), asphalt = pathTrial(7, 60);
  assert.ok(grass.rebound < gravel.rebound && gravel.rebound < asphalt.rebound);
  assert.ok(grass.distance < gravel.distance && gravel.distance < asphalt.distance);
  assert.deepEqual(pathTrial(7, 30), asphalt);
  const line = { width: 3, points: [{ x: 0, z: 0 }, { x: 10, z: 0 }] };
  assert.ok(hitsPath(line, 5, 1.49) && !hitsPath(line, 5, 1.51));
  assert.ok(hitsPath(line, 11, 0) && !hitsPath(line, 12, 0));
} finally {
  castrop.environment!.paths = originalPaths;
}

// Independent landmarks in the editor reference, including the C7 return
// to the southwest and the two separate landing strips on C8.
const satellite = castrop.environment!.referenceOverlays!.find(o => o.id === 'satellite')!;
for (const [number, u, v, surface] of [
  [1, 1098, 270, 'green'], [7, 1470, 234, 'bunker'], [9, 902, 460, 'water'],
  [11, 1696, 965, 'green'], [16, 1219, 358, 'bunker'], [17, 1182, 550, 'fairway'],
  [25, 475, 1569, 'green'], [26, 683, 1395, 'fairway'], [26, 748, 1240, 'fairway'],
  [27, 795, 980, 'water'], [4, 1790, 159, 'ob'], [12, 1510, 521, 'ob']
] as const) {
  const x = satellite.originX + (u - satellite.imgCenterX) * satellite.scaleX;
  const z = satellite.originZ + (v - satellite.imgCenterY) * satellite.scaleZ;
  assert.equal(sampleHoleTerrain(castrop.holes[number - 1], x, z).surface, surface,
    `Castrop ${number} at satellite pixel ${u}, ${v}`);
}
for (const tree of castrop.trees ?? []) {
  const { surface } = sampleHoleTerrain(castrop.holes[0], tree.x, tree.z);
  assert.ok(!['tee', 'green', 'fairway', 'water', 'bunker'].includes(surface),
    `Castrop tree on ${surface} at ${tree.x}, ${tree.z}`);
}
for (const [offset, par, yellow, red] of [
  [0, 36, 3020, 2617], [9, 34, 2550, 2253], [18, 37, 3248, 2754]
] as const) {
  const holes = castrop.holes.slice(offset, offset+9);
  assert.deepEqual(holes.map(h => h.strokeIndex).sort((a,b) => a-b),
    Array.from({length: 9}, (_,i) => 2*i + (offset === 9 ? 2 : 1)));
  assert.equal(holes.reduce((sum,h) => sum+h.par,0), par);
  assert.equal(holes.reduce((sum,h) => sum+h.distanceMen,0), yellow);
  assert.equal(holes.reduce((sum,h) => sum+h.distanceWomen,0), red);
  for (const h of holes) {
    const pin = getPinPosition(h);
    for (const tee of [h.teeMen, h.teeWomen]) {
      const aim = h.fairwayPath[1];
      const length = Math.hypot(aim.x - tee.x, aim.z - tee.z);
      const dx = (aim.x - tee.x) / length, dz = (aim.z - tee.z) / length;
      const height = sampleMacroTerrainHeight(tee.x, tee.z);
      for (const along of [-4.4, .7, 5.8]) {
        for (const across of [-3.5, 0, 3.5]) {
          const x = tee.x + along * dx - across * dz;
          const z = tee.z + along * dz + across * dx;
          assert.equal(sampleHoleTerrain(h, x, z).surface, 'tee', h.name);
          assert.ok(Math.abs(sampleMacroTerrainHeight(x, z) - height) < .01, h.name + ' tee slope');
        }
      }
      for (const tree of castrop.trees ?? []) {
        const x = tree.x - tee.x, z = tree.z - tee.z;
        const along = x * dx + z * dz;
        if (along >= 0 && along <= Math.min(90, length)) {
          assert.ok(Math.abs(x * dz - z * dx) > 9, h.name + ' tree in tee corridor');
        }
      }
    }
    // Check the actual collision surface, including bunker lips and pond banks.
    for (let dx = -22; dx <= 22; dx++) {
      for (let dz = -22; dz <= 22; dz++) {
        const x = h.green.x + dx, z = h.green.z + dz;
        if (sampleHoleTerrain(h, x, z).surface !== 'green') continue;
        const n = sampleTerrainNormal(h, x, z);
        assert.ok(Math.hypot(n.nx, n.nz) / n.ny < .03, `${h.name}: slope at ${x},${z}`);
      }
    }
    const ball = createInitialBallState(h, pin.x + 3, pin.z);
    const origin = ball.pos.clone();
    const normal = sampleTerrainNormal(h, origin.x, origin.z);
    ball.vel.set(normal.nx, 0, normal.nz).normalize().multiplyScalar(.8);
    ball.firstBounceDone = ball.moving = true;
    const wind = new Vector2();
    for (let i = 0; i < 180 && ball.moving; i++) {
      stepBallPhysics(ball, h, wind, 1 / 60, origin, true);
    }
    assert.ok(!ball.moving && ball.pos.distanceTo(origin) < 1, h.name + ' slow downhill roll');
    assert.equal(sampleHoleTerrain(h,pin.x,pin.z).surface, 'green', h.name);
    for (const [tee, meters] of [[h.teeMen,h.distanceMen],[h.teeWomen,h.distanceWomen]] as const) {
      assert.equal(sampleHoleTerrain(h,tee.x,tee.z).surface, 'tee', h.name);
      const route = [tee, ...h.fairwayPath.slice(1)];
      const length = route.slice(1).reduce((s,p,i) => s+Math.hypot(p.x-route[i].x,p.z-route[i].z),0);
      assert.ok(Math.abs(length - meters) < 15, `${h.name}: ${length.toFixed(1)}m vs ${meters}m`);
    }
  }
}

let cases = 0;
let worst = 0;
for (const course of getAvailableCourses()) {
  setActiveCourse(course.id);
  for (const hole of getActiveHoles()) {
    const tee = hole.teeMen;
    const target = getPinPosition(hole);
    const yaw = Math.atan2(target.x - tee.x, target.z - tee.z);
    const distance = Math.hypot(target.x - tee.x, target.z - tee.z);
    const club = CLUB_BAG[selectRecommendedClubIndex(distance, false, false, 'tee', DEFAULT_PLAYER_PROFILE)];
    for (const speed of [0, 5]) {
      const wind = new Vector2(speed * Math.cos(yaw), -speed * Math.sin(yaw));
      const origin = createInitialBallState(hole, tee.x, tee.z).pos;
      const preview = computeFastShotEstimate(hole, origin, club, yaw, 1, 'normal',
        undefined, DEFAULT_PLAYER_PROFILE, undefined, wind);
      function play(fps: number) {
        const b = createInitialBallState(hole, tee.x, tee.z);
        launchBall(b, hole, club, yaw, { power: 1, sweetSpot: 0, faceAngleDeg: 0, source: 'keyboard' },
          undefined, DEFAULT_PLAYER_PROFILE);
        for (let frame = 0; frame < 20 * fps && b.moving && !b.firstBounceDone; frame++) {
          stepBallPhysics(b, hole, wind, 1 / fps, origin, true);
        }
        assert.ok(b.firstBounceDone || b.hazard !== 'none');
        return b;
      }
      const a = play(30);
      const b = play(60);
      assert.equal(a.carryDistance, b.carryDistance);
      assert.equal(a.hazard, b.hazard);
      const carry = a.carryDistance || Math.hypot(a.pos.x - origin.x, a.pos.z - origin.z);
      const error = Math.abs(preview.carryDist - carry);
      assert.ok(error < 0.05, course.id + ' ' + hole.number + ' error ' + error);
      worst = Math.max(worst, error);
      cases++;
    }
  }
}
console.log('Cup and putting checks passed.', cases, 'carry cases at 30/60 FPS. Max error (m):', worst);

// Perimeter Out-of-Bounds checks (Castrop playableBounds & Dortmund parkOuterOval)
{
  setActiveCourse('castrop');
  const castropActive = getActiveCourse();
  const h1 = castropActive.holes[0];
  assert.ok(castropActive.environment?.playableBounds && castropActive.environment.playableBounds.length >= 20, 'Castrop playableBounds present');
  for (const h of castropActive.holes) {
    assert.notEqual(sampleHoleTerrain(h, h.teeMen.x, h.teeMen.z).surface, 'ob', `${h.name} teeMen playable`);
    assert.notEqual(sampleHoleTerrain(h, h.teeWomen.x, h.teeWomen.z).surface, 'ob', `${h.name} teeWomen playable`);
    assert.notEqual(sampleHoleTerrain(h, h.green.x, h.green.z).surface, 'ob', `${h.name} green playable`);
  }
  const castropOB: Array<[string, number, number]> = [
    ['NW farmland', -450, -350],
    ['Behind A1/A9 NW', -300, -450],
    ['Wald Nordsaum', 20, -700],
    ['Wald Hainfriedhof', 820, -300],
    ['Frohlinde village', 250, 380],
    ['Wald Frohlinde', 20, 460],
    ['Wald Suedsaum', -200, 680],
    ['Wald Industriepark', -800, 480],
    ['Wald Hellweg', -780, -100],
    ['South of B2', 350, 260],
  ];
  for (const [label, x, z] of castropOB) {
    assert.equal(sampleHoleTerrain(h1, x, z).surface, 'ob', `Castrop ${label} must be OB`);
  }

  setActiveCourse('dortmund');
  const d1 = getActiveHoles()[0];
  for (const [label, x, z] of [
    ['North beyond forest', 88, -225],
    ['South beyond forest', 88, 225],
    ['West beyond forest', -410, 0],
    ['East beyond forest', 590, 0],
  ] as const) {
    assert.equal(sampleHoleTerrain(d1, x, z).surface, 'ob', `Dortmund ${label} must be OB`);
  }
  console.log('Perimeter OB checks passed for Castrop and Dortmund.');
}

// Pebble Beach USGS 3DEP heightmap, coastline & 18-hole integrity checks
{
  const pb = setActiveCourse('pebble-beach');
  assert.ok(pb.heightmap, 'Pebble Beach USGS 3DEP heightmap should be loaded');
  assert.ok(pb.heightmap.cols > 200 && pb.heightmap.rows > 200, 'Pebble Beach heightmap resolution');
  assert.equal(pb.holes.length, 18, 'Pebble Beach must have 18 holes');
  assert.equal(pb.par, 72, 'Pebble Beach must be Par 72');
  assert.equal(pb.environment?.coastline?.cliffHeightM, 0, 'Real DEM heights must not double-add cliffHeightM');
  assert.ok((pb.environment?.referenceOverlays?.length ?? 0) >= 1, 'Pebble Beach satellite overlay present');
  for (const h of pb.holes) {
    const gSurf = sampleHoleTerrain(h, h.green.x, h.green.z);
    assert.equal(gSurf.surface, 'green', `Pebble Beach H${h.number} green center must be green`);
    const tmSurf = sampleHoleTerrain(h, h.teeMen.x, h.teeMen.z);
    assert.notEqual(tmSurf.surface, 'water', `Pebble Beach H${h.number} teeMen must be on land`);
    const twSurf = sampleHoleTerrain(h, h.teeWomen.x, h.teeWomen.z);
    assert.notEqual(twSurf.surface, 'water', `Pebble Beach H${h.number} teeWomen must be on land`);
    const y0 = sampleMacroTerrainHeight(h.teeMen.x, h.teeMen.z);
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      assert.ok(
        Math.abs(sampleMacroTerrainHeight(h.teeMen.x + dx, h.teeMen.z + dz) - y0) < 0.08,
        `Pebble Beach H${h.number} teeMen should be flat inside 2 m`
      );
    }
  }
  // Offshore Pacific / Stillwater Cove must classify as ocean water hazard
  assert.equal(sampleHoleTerrain(pb.holes[6], -300, 150).surface, 'water', 'Carmel Bay offshore must be water');
  assert.equal(sampleHoleTerrain(pb.holes[6], -120, 40).surface, 'water', 'Stillwater Cove offshore must be water');
  // Inland Del Monte Forest ridge must sit well above sea level (real USGS topography)
  assert.ok(sampleMacroTerrainHeight(600, -400) > 30, 'Del Monte Forest inland ridge must be > 30 m');
  setActiveCourse('dortmund');
  console.log('Pebble Beach USGS 3DEP heightmap, coastline & 18-hole checks passed.');
}

// Marine Golf Club Sylt DGM1 heightmap, pond, pot bunkers & 18-hole checks
{
  const sylt = setActiveCourse('sylt');
  assert.ok(sylt.heightmap, 'Sylt LVermGeo SH DGM1 heightmap should be loaded');
  assert.ok(sylt.heightmap.cols > 300 && sylt.heightmap.rows > 300, 'Sylt heightmap resolution');
  assert.equal(sylt.holes.length, 18, 'Sylt must have 18 holes');
  assert.equal(sylt.par, 73, 'Sylt must be Par 73');
  assert.ok((sylt.environment?.referenceOverlays?.length ?? 0) >= 2, 'Sylt reference overlays present');
  const totalBunkers = sylt.holes.reduce((sum, h) => sum + h.bunkers.length, 0);
  assert.ok(totalBunkers >= 70, `Sylt should have >= 70 pot bunkers (got ${totalBunkers})`);
  const duneZones = (sylt.sharedZones ?? []).filter((z) => z.surface === 'deep_rough');
  const forestZones = (sylt.sharedZones ?? []).filter((z) => z.surface === 'forest');
  assert.ok(duneZones.length >= 20, `Sylt should have grass-covered deep_rough dune zones (got ${duneZones.length})`);
  assert.ok(forestZones.length >= 6, `Sylt should have woodland forest zones (got ${forestZones.length})`);
  assert.ok((sylt.trees?.length ?? 0) >= 80, `Sylt should have satellite-verified trees/shrubs (got ${sylt.trees?.length ?? 0})`);
  // At least one dune zone centroid must trigger deep_rough penalty hazard
  const hasDeepRoughHazard = duneZones.some((z) => {
    const cx = z.contour.reduce((s, p) => s + p.x, 0) / z.contour.length;
    const cz = z.contour.reduce((s, p) => s + p.z, 0) / z.contour.length;
    return sampleHoleTerrain(sylt.holes[0], cx, cz).surface === 'ob' && getHazardReason(sylt.holes[0], cx, cz) === 'deep_rough';
  });
  assert.ok(hasDeepRoughHazard, 'Sylt dune zones must trigger deep_rough penalty hazard');
  for (const h of sylt.holes) {
    assert.equal(sampleHoleTerrain(h, h.green.x, h.green.z).surface, 'green', `Sylt ${h.name} green center`);
    assert.notEqual(sampleHoleTerrain(h, h.teeMen.x, h.teeMen.z).surface, 'water', `Sylt ${h.name} teeMen on land`);
    assert.notEqual(sampleHoleTerrain(h, h.teeWomen.x, h.teeWomen.z).surface, 'water', `Sylt ${h.name} teeWomen on land`);
    // Ensure no tee sits on another hole's green
    for (const other of sylt.holes) {
      assert.ok(Math.hypot(h.teeMen.x - other.green.x, h.teeMen.z - other.green.z) > 12, `Sylt ${h.name} teeMen overlaps ${other.name} green`);
    }
    const gy = sampleMacroTerrainHeight(h.green.x, h.green.z);
    for (const [dx, dz] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) {
      const slope = Math.abs(sampleMacroTerrainHeight(h.green.x + dx, h.green.z + dz) - gy) / 5;
      assert.ok(Number.isFinite(slope) && slope < 0.14, `Sylt ${h.name} green slope too steep (${slope.toFixed(3)})`);
    }
    const y0 = sampleMacroTerrainHeight(h.teeMen.x, h.teeMen.z);
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      assert.ok(
        Math.abs(sampleMacroTerrainHeight(h.teeMen.x + dx, h.teeMen.z + dz) - y0) < 0.08,
        `Sylt ${h.name} teeMen should be flat inside 2 m`
      );
    }
  }
  setActiveCourse('dortmund');
  console.log(`Sylt LVermGeo SH DGM1, pond, ${totalBunkers} pot bunkers, ${duneZones.length} dune zones, ${forestZones.length} woods & ${sylt.trees?.length ?? 0} trees passed.`);
}

// Golfclub Morsum auf Sylt DGM1 heightmap, ponds, bunkers, Wadden Sea & 18-hole checks
{
  const morsum = setActiveCourse('morsum');
  assert.ok(morsum.heightmap, 'Morsum LVermGeo SH DGM1 heightmap should be loaded');
  assert.ok(morsum.heightmap.cols > 300 && morsum.heightmap.rows > 300, 'Morsum heightmap resolution');
  assert.equal(morsum.holes.length, 18, 'Morsum must have 18 holes');
  assert.equal(morsum.par, 72, 'Morsum must be Par 72');
  assert.equal(morsum.environment?.coastline?.cliffHeightM, 0, 'Real DEM heights must not double-add cliffHeightM');
  assert.ok((morsum.environment?.referenceOverlays?.length ?? 0) >= 2, 'Morsum reference overlays present');
  const totalBunkers = morsum.holes.reduce((sum, h) => sum + h.bunkers.length, 0);
  assert.ok(totalBunkers >= 35, `Morsum should have >= 35 bunkers (got ${totalBunkers})`);
  const ponds = (morsum.sharedZones ?? []).filter((z) => z.surface === 'water');
  assert.ok(ponds.length >= 8, `Morsum should have >= 8 inland ponds (got ${ponds.length})`);
  const hasClub = (morsum.structures ?? []).some((s) => s.kind === 'morsum_clubhouse');
  const hasBridge = (morsum.structures ?? []).some((s) => s.kind === 'brick_bridge');
  const hasFlowers = (morsum.structures ?? []).some((s) => s.kind === 'flower_bed');
  const hasLh = (morsum.structures ?? []).some((s) => s.kind === 'lighthouse');
  assert.ok(hasClub && hasBridge && hasFlowers && hasLh, 'Morsum landmarks must include clubhouse, bridge, flowers & lighthouse');
  for (const h of morsum.holes) {
    assert.ok(Number.isFinite(h.distanceMen) && h.distanceMen! > 100 && Number.isFinite(h.distanceWomen) && h.distanceWomen! > 100, `Morsum H${h.number} distances must be populated`);
    assert.equal(sampleHoleTerrain(h, h.green.x, h.green.z).surface, 'green', `Morsum H${h.number} green center must be green`);
    assert.notEqual(sampleHoleTerrain(h, h.teeMen.x, h.teeMen.z).surface, 'water', `Morsum H${h.number} teeMen must be on land`);
    assert.notEqual(sampleHoleTerrain(h, h.teeWomen.x, h.teeWomen.z).surface, 'water', `Morsum H${h.number} teeWomen must be on land`);
    const y0 = sampleMacroTerrainHeight(h.teeMen.x, h.teeMen.z);
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      assert.ok(
        Math.abs(sampleMacroTerrainHeight(h.teeMen.x + dx, h.teeMen.z + dz) - y0) < 0.08,
        `Morsum H${h.number} teeMen should be flat inside 2 m`
      );
    }
  }
  // SE Wadden Sea corner must classify as water
  assert.equal(sampleHoleTerrain(morsum.holes[5], 580, 520).surface, 'water', 'Morsum Wadden Sea SE must be water');
  // Unified asset registry checks: explicit Morsum tags & zero hardcoded loss
  const fieldZones = (morsum.sharedZones ?? []).filter((z) => z.asset?.startsWith('field_'));
  assert.equal(fieldZones.length, 5, 'Morsum must carry all 5 migrated agricultural fields');
  assert.ok(listAssetsByCategory('area').length >= 10 && listAssetsByCategory('point').length >= 15 && listAssetsByCategory('linear').length >= 4);
  assert.equal(new Set(ASSET_REGISTRY.map((a) => a.id)).size, ASSET_REGISTRY.length, 'Asset IDs must be unique');
  for (const z of morsum.sharedZones ?? []) {
    assert.ok(z.asset && getAssetDef(z.asset), `Morsum zone ${z.id} must resolve to a valid asset`);
  }
  // Legacy fallback checks across non-migrated courses
  for (const cid of ['dortmund', 'castrop', 'pebble-beach', 'sylt'] as const) {
    const c = setActiveCourse(cid);
    for (const z of c.sharedZones ?? []) {
      const resolved = resolveZoneAssetId(z, c);
      assert.ok(getAssetDef(resolved), `${cid} zone ${z.id} fallback ${resolved} must exist in ASSET_REGISTRY`);
    }
  }
  assert.equal(resolveZoneAssetId({ id: 'old-f', surface: 'forest', contour: [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 0, z: 1 }] }, { id: 'dortmund' }), 'woodland_summer');
  assert.equal(resolveZoneAssetId({ id: 'old-s', surface: 'forest', contour: [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 0, z: 1 }] }, { id: 'sylt' }), 'shrub_hedge_coastal');
  assert.equal(resolveZoneAssetId({ id: 'old-d', surface: 'deep_rough', contour: [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 0, z: 1 }] }, { id: 'sylt' }), 'dune_fescue');
  setActiveCourse('dortmund');
  console.log(`Morsum LVermGeo SH DGM1, ${ponds.length} ponds, ${totalBunkers} bunkers & 18 holes + assetRegistry passed.`);
}

// Golf-Club Norderney LGLN DGM1 heightmap, 9-hole Links layout, landmarks & Wattenmeer checks
{
  const norderney = setActiveCourse('norderney');
  assert.ok(norderney.heightmap, 'Norderney LGLN DGM1 heightmap should be loaded');
  assert.ok(norderney.heightmap.cols > 400 && norderney.heightmap.rows > 300, 'Norderney heightmap resolution');
  assert.equal(norderney.holes.length, 9, 'Norderney must have 9 holes');
  assert.equal(norderney.par, 36, 'Norderney must be Par 36');
  assert.equal(norderney.holes.reduce((s, h) => s + (h.distanceMen ?? 0), 0), 2824, 'Norderney Gelb total = 2824 m');
  assert.equal(norderney.holes.reduce((s, h) => s + (h.distanceWomen ?? 0), 0), 2503, 'Norderney Rot total = 2503 m');
  assert.equal(norderney.environment?.coastline?.cliffHeightM, 0, 'Real DGM1 heights must not double-add cliffHeightM');
  assert.ok((norderney.environment?.referenceOverlays?.length ?? 0) >= 2, 'Norderney reference overlays present');
  const ponds = (norderney.sharedZones ?? []).filter((z) => z.surface === 'water');
  assert.ok(ponds.length >= 2, `Norderney should have >= 2 ponds (got ${ponds.length})`);
  const lh = (norderney.structures ?? []).find((s) => s.kind === 'norderney_lighthouse');
  assert.ok(lh && sampleMacroTerrainHeight(lh.x, lh.z) > 6.0, 'Norderney lighthouse must stand on an elevated east dune');
  assert.ok((norderney.structures ?? []).some((s) => s.kind === 'norderney_clubhouse'), 'Norderney clubhouse present');
  assert.ok((norderney.structures ?? []).some((s) => s.kind === 'dune_stairs'), 'Norderney dune stairs present');
  assert.ok((norderney.structures ?? []).some((s) => s.kind === 'runway'), 'Norderney runway 08 present');
  for (const z of norderney.sharedZones ?? []) {
    assert.ok(z.asset && getAssetDef(z.asset), `Norderney zone ${z.id} must resolve to a valid asset`);
  }
  for (const h of norderney.holes) {
    assert.equal(sampleHoleTerrain(h, h.green.x, h.green.z).surface, 'green', `Norderney H${h.number} green center must be green`);
    // Verify real routed lengths match official scorecard within +-15 m
    for (const [tee, meters] of [[h.teeMen, h.distanceMen!], [h.teeWomen, h.distanceWomen!]] as const) {
      const route = [tee, ...h.fairwayPath.slice(1, -1), h.green];
      const len = route.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - route[i].x, p.z - route[i].z), 0);
      assert.ok(Math.abs(len - meters) < 15, `Norderney H${h.number}: ${len.toFixed(1)}m vs ${meters}m`);
    }
    // Every green must be graded playable (<= 10.5% max slope across putting surface, no cliffside greens!)
    for (let dx = -12; dx <= 12; dx += 3) {
      for (let dz = -10; dz <= 10; dz += 3) {
        const x = h.green.x + dx, z = h.green.z + dz;
        if (sampleHoleTerrain(h, x, z).surface !== 'green') continue;
        const n = sampleTerrainNormal(h, x, z);
        const slope = Math.hypot(n.nx, n.nz) / n.ny;
        assert.ok(slope <= 0.105, `Norderney H${h.number} green slope too steep at (${dx},${dz}): ${(slope * 100).toFixed(1)}%`);
      }
    }
    assert.notEqual(sampleHoleTerrain(h, h.teeMen.x, h.teeMen.z).surface, 'water', `Norderney H${h.number} teeMen on land`);
    assert.notEqual(sampleHoleTerrain(h, h.teeWomen.x, h.teeWomen.z).surface, 'water', `Norderney H${h.number} teeWomen on land`);
    const y0 = sampleMacroTerrainHeight(h.teeMen.x, h.teeMen.z);
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      assert.ok(
        Math.abs(sampleMacroTerrainHeight(h.teeMen.x + dx, h.teeMen.z + dz) - y0) < 0.08,
        `Norderney H${h.number} teeMen should be flat inside 2 m`
      );
    }
  }
  assert.equal(sampleHoleTerrain(norderney.holes[0], 0, 420).surface, 'water', 'Norderney Wattenmeer south must be water');
  setActiveCourse('dortmund');
  console.log(`Norderney LGLN DGM1, ${ponds.length} ponds, lighthouse dune & 9 holes passed.`);
}

{
  const ww = setActiveCourse('westerwinkel');
  assert.ok(ww.heightmap, 'Westerwinkel NRW DGM1 heightmap should be loaded');
  assert.ok(ww.heightmap.cols > 500 && ww.heightmap.rows > 400, 'Westerwinkel heightmap resolution');
  assert.equal(ww.holes.length, 18, 'Westerwinkel must have 18 holes');
  assert.equal(ww.par, 72, 'Westerwinkel must be Par 72');
  assert.equal(ww.holes.reduce((s, h) => s + (h.distanceMen ?? 0), 0), 5898, 'Westerwinkel Gelb total = 5898 m');
  assert.equal(ww.holes.reduce((s, h) => s + (h.distanceWomen ?? 0), 0), 5172, 'Westerwinkel Rot total = 5172 m');
  assert.ok((ww.environment?.referenceOverlays?.length ?? 0) >= 2, 'Westerwinkel reference overlays present');
  const waters = (ww.sharedZones ?? []).filter((z) => z.surface === 'water');
  assert.ok(waters.length >= 15, `Westerwinkel should have >= 15 water zones incl. moats (got ${waters.length})`);
  const totalBunkers = ww.holes.reduce((sum, h) => sum + h.bunkers.length, 0);
  assert.ok(totalBunkers >= 50, `Westerwinkel should have >= 50 bunkers (got ${totalBunkers})`);
  assert.ok((ww.structures ?? []).some((s) => s.kind === 'westerwinkel_castle'), 'Schloss Westerwinkel present');
  assert.ok((ww.structures ?? []).some((s) => s.kind === 'westerwinkel_bailey'), 'Vorburg / Verwaltung present');
  assert.ok((ww.structures ?? []).some((s) => s.kind === 'westerwinkel_clubhouse'), 'Westerwinkel clubhouse present');
  assert.ok((ww.structures ?? []).some((s) => s.kind === 'westerwinkel_office'), 'Westerwinkel office present');
  assert.ok((ww.structures ?? []).some((s) => s.kind === 'westerwinkel_halfway'), 'Westerwinkel halfway house present');
  assert.ok((ww.structures ?? []).some((s) => s.kind === 'stone_bridge'), 'Westerwinkel stone bridges present');
  for (const z of ww.sharedZones ?? []) {
    assert.ok(z.asset && getAssetDef(z.asset), `Westerwinkel zone ${z.id} must resolve to a valid asset`);
  }
  for (const h of ww.holes) {
    assert.equal(sampleHoleTerrain(h, h.green.x, h.green.z).surface, 'green', `Westerwinkel H${h.number} green center must be green`);
    for (let dx = -10; dx <= 10; dx += 4) {
      for (let dz = -10; dz <= 10; dz += 4) {
        const x = h.green.x + dx, z = h.green.z + dz;
        if (sampleHoleTerrain(h, x, z).surface !== 'green') continue;
        const n = sampleTerrainNormal(h, x, z);
        const slope = Math.hypot(n.nx, n.nz) / n.ny;
        assert.ok(slope < 0.06, `Westerwinkel H${h.number} green slope too steep at (${dx},${dz}): ${(slope * 100).toFixed(1)}%`);
      }
    }
    assert.notEqual(sampleHoleTerrain(h, h.teeMen.x, h.teeMen.z).surface, 'water', `Westerwinkel H${h.number} teeMen on land`);
    assert.notEqual(sampleHoleTerrain(h, h.teeWomen.x, h.teeWomen.z).surface, 'water', `Westerwinkel H${h.number} teeWomen on land`);
  }
  // Castle island must stand above the surrounding moat surface
  const castle = (ww.structures ?? []).find((s) => s.kind === 'westerwinkel_castle')!;
  assert.ok(sampleMacroTerrainHeight(castle.x, castle.z) > 0.5, 'Schloss Westerwinkel sits elevated above moat');
  setActiveCourse('dortmund');
  console.log(`Westerwinkel NRW DGM1, ${waters.length} water zones, ${totalBunkers} bunkers & 18 holes passed.`);
}
