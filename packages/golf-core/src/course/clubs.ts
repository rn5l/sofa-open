import type { ClubSpec, PlayerSkillProfile, SurfaceType } from '../types/golf';

export const DEFAULT_PLAYER_PROFILE: PlayerSkillProfile = {
  handicap: 18
};

export const CLUB_BAG: ClubSpec[] = [
  {
    id: 'driver',
    name: 'Driver',
    shortName: '1W',
    loftDeg: 11,
    launchAngleDeg: 13.0,
    nominalMeters: 225,
    launchSpeed: 76.5,
    backspin: 2800,
    spinSensitivity: 1.15,
    description: '11° • Maximum tee distance'
  },
  {
    id: '3w',
    name: '3 Wood',
    shortName: '3W',
    loftDeg: 15,
    launchAngleDeg: 14.5,
    nominalMeters: 198,
    launchSpeed: 65.2,
    backspin: 3400,
    spinSensitivity: 1.0,
    description: '15° • Fairway finder & long approach'
  },
  {
    id: '4i',
    name: '4 Iron',
    shortName: '4I',
    loftDeg: 22,
    launchAngleDeg: 16.5,
    nominalMeters: 172,
    launchSpeed: 53.5,
    backspin: 4400,
    spinSensitivity: 0.88,
    description: '22° • Mid-long penetrating flight'
  },
  {
    id: '5i',
    name: '5 Iron',
    shortName: '5I',
    loftDeg: 25,
    launchAngleDeg: 18,
    nominalMeters: 162,
    launchSpeed: 48.8,
    backspin: 4900,
    spinSensitivity: 0.83,
    description: '25° • Annäherung'
  },
  {
    id: '6i',
    name: '6 Iron',
    shortName: '6I',
    loftDeg: 28,
    launchAngleDeg: 20,
    nominalMeters: 152,
    launchSpeed: 44.2,
    backspin: 5350,
    spinSensitivity: 0.78,
    description: '28° • Annäherung'
  },
  {
    id: '7i',
    name: '7 Iron',
    shortName: '7I',
    loftDeg: 30,
    launchAngleDeg: 21.5,
    nominalMeters: 142,
    launchSpeed: 39.8,
    backspin: 5800,
    spinSensitivity: 0.72,
    description: '30° • Controlled approach shot'
  },
  {
    id: '8i',
    name: '8 Iron',
    shortName: '8I',
    loftDeg: 34,
    launchAngleDeg: 24,
    nominalMeters: 129,
    launchSpeed: 37.2,
    backspin: 6400,
    spinSensitivity: 0.66,
    description: '34° • Annäherung'
  },
  {
    id: '9i',
    name: '9 Iron',
    shortName: '9I',
    loftDeg: 38,
    launchAngleDeg: 27.0,
    nominalMeters: 115,
    launchSpeed: 34.6,
    backspin: 7000,
    spinSensitivity: 0.6,
    description: '38° • High arc, soft landing'
  },
  {
    id: 'pw',
    name: 'Pitching Wedge',
    shortName: 'PW',
    loftDeg: 45,
    launchAngleDeg: 32.5,
    nominalMeters: 92,
    launchSpeed: 30.0,
    backspin: 8200,
    spinSensitivity: 0.5,
    description: '45° • Pin-seeking pitch shot'
  },
  {
    id: 'gw',
    name: 'Gap Wedge',
    shortName: 'GW',
    loftDeg: 50,
    launchAngleDeg: 36,
    nominalMeters: 78,
    launchSpeed: 27.5,
    backspin: 8700,
    spinSensitivity: 0.46,
    description: '50° • Annäherung'
  },
  {
    id: 'sw',
    name: 'Sand Wedge',
    shortName: 'SW',
    loftDeg: 54,
    launchAngleDeg: 39.5,
    nominalMeters: 64,
    launchSpeed: 25.0,
    backspin: 9200,
    spinSensitivity: 0.42,
    description: '54° • Bunker escape & pitch'
  },
  {
    id: 'lw',
    name: 'Lob Wedge',
    shortName: 'LW',
    loftDeg: 60,
    launchAngleDeg: 48.0,
    nominalMeters: 42,
    launchSpeed: 21.0,
    backspin: 10200,
    spinSensitivity: 0.35,
    description: '60° • High soft flop around green'
  },
  {
    id: 'chip',
    name: 'Chipper',
    shortName: 'CH',
    loftDeg: 36,
    launchAngleDeg: 25.5,
    nominalMeters: 26,
    launchSpeed: 13.5,
    backspin: 850,
    spinSensitivity: 0.24,
    isChip: true,
    description: '36° • Soft chip arc with smooth green roll'
  },
  {
    id: 'pt',
    name: 'Putter',
    shortName: 'PT',
    loftDeg: 3,
    launchAngleDeg: 0,
    nominalMeters: 18,
    launchSpeed: 4.8,
    backspin: 200,
    spinSensitivity: 0.14,
    isPutter: true,
    description: '3° • Precision green roll (auto-scaled)'
  }
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes the distance multiplier for a club given a player's handicap (0..54)
 * and any future per-club overrides. Short-game clubs (Putter, Chipper) stay 1.0.
 */
export function getClubDistanceScale(club: ClubSpec, profile?: PlayerSkillProfile): number {
  if (club.isPutter || club.isChip) return 1.0;

  const override = profile?.clubOverrides?.[club.id];
  if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
    return override / Math.max(1, club.nominalMeters);
  }

  const hcp = Math.max(0, Math.min(54, profile?.handicap ?? DEFAULT_PLAYER_PROFILE.handicap));
  let baseScale: number;
  if (hcp <= 10) {
    baseScale = lerp(1.12, 1.0, hcp / 10);
  } else if (hcp <= 18) {
    baseScale = lerp(1.0, 0.9, (hcp - 10) / 8);
  } else if (hcp <= 36) {
    baseScale = lerp(0.9, 0.76, (hcp - 18) / 18);
  } else {
    baseScale = lerp(0.76, 0.65, (hcp - 36) / 18);
  }

  const weight = club.loftDeg <= 20 ? 1.0 : club.loftDeg <= 40 ? 0.85 : 0.7;
  const hcpScale = 1 + (baseScale - 1) * weight;
  if (profile?.tee === 'women') {
    const womenScale = club.loftDeg <= 20 ? 0.84 : club.loftDeg <= 40 ? 0.86 : 0.88;
    return hcpScale * womenScale;
  }
  return hcpScale;
}

/**
 * Returns a club spec adjusted for the player's handicap / club profile.
 */
export function getScaledClubSpec(club: ClubSpec, profile?: PlayerSkillProfile): ClubSpec {
  const scale = getClubDistanceScale(club, profile);
  if (Math.abs(scale - 1) < 1e-4) return club;
  return {
    ...club,
    nominalMeters: Math.max(10, Math.round(club.nominalMeters * scale)),
    launchSpeed: club.launchSpeed * Math.pow(scale, 0.54),
    backspin: Math.round(club.backspin * Math.pow(scale, 0.35))
  };
}

export function swingLimit(surface: SurfaceType, club?: Pick<ClubSpec, 'isChip'>): number {
  if (surface === 'bunker') return 0.5;
  if (surface === 'rough') return club?.isChip ? 1 : 0.75;
  return 1;
}

export function canPlayClub(club: ClubSpec, surface: SurfaceType, strokes: number): boolean {
  if (club.id === 'driver') return surface === 'tee' && strokes === 0;
  return !(surface === 'bunker' && club.id === '3w');
}

export function getEffectiveClubMaxMeters(
  club: ClubSpec,
  distanceToPin: number,
  surface: SurfaceType,
  profile?: PlayerSkillProfile
): number {
  if (club.isPutter) {
    if (surface === 'green' || surface === 'fringe') {
      // Auto-scale putter range so the pin sits around ~55-65% power
      return Math.max(5, Math.min(28, Math.ceil(distanceToPin * 1.65 + 1.5)));
    }
  }
  return Math.round(getScaledClubSpec(club, profile).nominalMeters);
}

export function selectRecommendedClubIndex(
  distanceToPin: number,
  isOnGreen: boolean,
  isInBunker: boolean,
  surface?: SurfaceType,
  profile?: PlayerSkillProfile,
  strokes = 0
): number {
  if (isOnGreen) {
    return CLUB_BAG.findIndex((c) => c.isPutter);
  }
  const lie = isInBunker ? 'bunker' : surface ?? 'tee';
  const limit = swingLimit(lie);
  if (lie === 'bunker' && distanceToPin <= getEffectiveClubMaxMeters(
    CLUB_BAG.find(c => c.id === 'sw')!, distanceToPin, lie, profile
  ) * limit) return CLUB_BAG.findIndex(c => c.id === 'sw');
  if (lie !== 'bunker' && distanceToPin <= 22 * limit) {
    return CLUB_BAG.findIndex(c => c.isChip);
  }

  let bestIdx = CLUB_BAG.findIndex(c => canPlayClub(c, lie, strokes));
  for (let i = bestIdx; i < CLUB_BAG.length; i++) {
    const c = CLUB_BAG[i];
    if (c.isPutter || c.isChip || !canPlayClub(c, lie, strokes)) continue;
    // Prefer a club that reaches the pin within the reliable straight swing zone (`limit`).
    if (getEffectiveClubMaxMeters(c, distanceToPin, lie, profile) * swingLimit(lie, c) >= distanceToPin) bestIdx = i;
  }
  return bestIdx;
}
