import type { PlayerRoundState } from './ui/ScorecardView';
import type { SurfaceType } from '@golf2/golf-core';

interface Position { x: number; z: number }
interface TurnState { ball: { pos: Position }; strokes: number; holedOut: boolean }

// Derive the same turn after restore, even when a penalty returns a ball to the tee.
export function nextPlayer(states: TurnState[], pin: Position) {
  let bestIdx = -1;
  let maxDist = -1;
  states.forEach((state, idx) => {
    if (state.holedOut) return;
    const { x, z } = state.ball.pos;
    const distance = Math.hypot(x - pin.x, z - pin.z);
    if (distance > maxDist || (distance === maxDist && state.strokes < states[bestIdx].strokes)) {
      bestIdx = idx;
      maxDist = distance;
    }
  });
  return { bestIdx, maxDist };
}

export function isRoundLength(value: unknown): value is 3 | 6 | 9 | 18 {
  return value === 3 || value === 6 || value === 9 || value === 18;
}

// Keep the original course objects for terrain, minimap and camera caches.
export function roundSequence<T>(course: T[], start: number, length: number): T[] {
  return Array.from({ length }, (_, i) => course[(start - 1 + i) % course.length]);
}

export interface RoundSave {
  roundStart?: number;
  roundLength?: number;
  roundHole?: number;
  version: 1;
  course: string;
  hole: number;
  tee: 'men' | 'women';
  wind: number;
  speed: number;
  players: PlayerRoundState[];
  balls: Array<{ x: number; y: number; z: number; surface: SurfaceType; strokes: number; holed: boolean }>;
}

const surfaces = ['tee', 'fairway', 'rough', 'fringe', 'green', 'bunker', 'track', 'water', 'ob'];
const integer = (n: unknown, min: number, max: number) =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;

// Check the entire message before replacing a live round.
export function validSave(value: unknown, course: string, holes: number): value is RoundSave {
  if (!value || typeof value !== 'object') return false;
  const s = value as RoundSave;
  if (s.version !== 1 || s.course !== course || !integer(s.hole, 1, holes) ||
      !['men', 'women'].includes(s.tee) || !Number.isFinite(s.wind) ||
      !Number.isFinite(s.speed) || s.speed < 0 || s.speed > 50 ||
      !Array.isArray(s.players) || !integer(s.players.length, 1, 8) ||
      !Array.isArray(s.balls) || s.balls.length !== s.players.length) return false;
  if (course === 'castrop' && (!isRoundLength(s.roundLength) ||
      (s.roundLength === 18 && ![1, 10, 19].includes(s.roundStart ?? 0)))) return false;
  const size = s.roundLength ?? holes;
  const slot = s.roundHole ?? s.hole;
  if (s.roundLength !== undefined || s.roundStart !== undefined || s.roundHole !== undefined) {
    if (!isRoundLength(s.roundLength) || !integer(s.roundStart, 1, holes) ||
        !integer(s.roundHole, 1, size) || ((s.roundStart! + slot - 2) % holes) + 1 !== s.hole) return false;
  }
  return s.players.every((p, i) => {
    const b = s.balls[i];
    return p && typeof p.name === 'string' && p.name.length <= 18 &&
      typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color) && integer(p.handicap, 0, 54) &&
      Array.isArray(p.scores) && p.scores.length === size &&
      p.scores.every(n => n === null || integer(n, 1, 10000)) &&
      b && [b.x, b.y, b.z].every(n => Number.isFinite(n) && Math.abs(n) < 100000) &&
      surfaces.includes(b.surface) && integer(b.strokes, 0, 10000) &&
      typeof b.holed === 'boolean' && (!b.holed || p.scores[slot - 1] === b.strokes);
  });
}
