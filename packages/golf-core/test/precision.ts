import { strict as assert } from 'node:assert';
import { Vector2 } from 'three';
import {
  CLUB_BAG, DEFAULT_PLAYER_PROFILE, computeFastShotEstimate, createInitialBallState,
  getActiveHoles, getAvailableCourses, getEffectiveClubMaxMeters, getPinPosition,
  launchBall, selectRecommendedClubIndex, setActiveCourse, solvePinPowerMarkers, stepBallPhysics
} from '../src/index';

setActiveCourse('dortmund');
const green = getActiveHoles()[0];
const pin = getPinPosition(green);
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
