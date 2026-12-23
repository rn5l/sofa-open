import type { ShotCommand, SpinMode } from './types/golf';

/**
 * Matches contracts/swing-v2.schema.json produced by Flutter / packages/swing.
 */
export interface SwingEventV2 {
  version: 2;
  eventId: string;
  sessionId: string;
  turnId: string;
  playerId: string;
  club: string;
  aimDeg: number;
  deviationDeg: number;
  power: number;
  backswingMs: number;
  downswingMs: number;
  detectorVersion: string;
  sideSpin: number;
  spinMode?: SpinMode;
}

/**
 * Minimal shot payload sent over Cast (e.g. from CastDisplay / cast_golf_preview.py).
 */
export interface CastShotPayload {
  club: string;
  power: number;
  deviationDeg: number;
  sideSpin?: number;
  spinMode?: SpinMode;
}

/**
 * Map a SwingClub 4-club name or 10-club Dortmund ID to a Dortmund CLUB_BAG id.
 */
export function resolveClubId(club: string): string {
  switch (club) {
    case 'iron':
      return '7i';
    case 'wedge':
      return 'pw';
    case 'putter':
      return 'pt';
    default:
      return club;
  }
}

/**
 * Convert a phone IMU swing event (swing-v2 or compact Cast shot payload)
 * into a unified ShotCommand accepted by GolfPhysics.launchBall().
 */
export function swingEventToShotCommand(shot: CastShotPayload | SwingEventV2): ShotCommand {
  const power = Math.max(0.05, Math.min(1, Number(shot.power) || 0));
  const deviation = Math.max(-18, Math.min(18, Number(shot.deviationDeg) || 0));
  const sideSpin = Math.max(-1, Math.min(1, Number(shot.sideSpin ?? 0) || 0));

  // Blend start-line deviation and wrist-roll sideSpin into faceAngleDeg (-18..+18)
  // Favor wrist-roll sideSpin so off-plane swings produce a clear draw/slice curve.
  const faceAngleDeg = Math.max(-18, Math.min(18, deviation * 0.55 + sideSpin * 13));

  return {
    power,
    faceAngleDeg,
    sweetSpot: 0,
    ...(shot.spinMode ? { spinMode: shot.spinMode } : {}),
    source: 'phone-imu'
  };
}
