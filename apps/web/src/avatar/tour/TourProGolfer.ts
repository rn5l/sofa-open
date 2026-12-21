import * as THREE from 'three';
import type { AvatarStyle, ClubSpec, GameQuality } from '@golf2/golf-core';
import type { AvatarConfig } from '../GolferAvatar';
import { getClothNormalMap } from '../../scene/ProceduralPBRTextures';
import { batch, line, loft, oval, part, pleatedLoft, sweepYZ, type Colors } from './model';
import { gripHands } from './equipment';

const swingAxis = new THREE.Vector3(0, -0.50, -0.866).normalize();
const shoulderCenter = new THREE.Vector3(0, 1.43, 0.15);
const address = new THREE.Vector3(-0.09, 0.875, 0.40);
const SHAFT_REACH = 0.54;
const SHAFT_DROP = 0.835;
const down = new THREE.Vector3(0, -1, 0);

export const tourProBallDistance = address.z + SHAFT_REACH + 0.054;

function proMat(color: string, opts: { metalness?: number; roughness?: number; normal?: THREE.Texture | null; normalScale?: number } = {}) {
  const m = new THREE.MeshStandardMaterial({
    color,
    metalness: opts.metalness ?? 0,
    roughness: opts.roughness ?? 0.68,
    normalMap: opts.normal ?? null,
    normalScale: opts.normal ? new THREE.Vector2(opts.normalScale ?? 0.14, opts.normalScale ?? 0.14) : undefined,
  });
  return m;
}

function createProPalette(quality: GameQuality): Colors {
  let cloth: THREE.Texture | null = null;
  if (quality === 'high' && typeof document !== 'undefined') {
    try {
      cloth = getClothNormalMap();
    } catch {
      cloth = null;
    }
  }
  return {
    skin: proMat('#f6bd93', { roughness: 0.50 }),
    rose: proMat('#dc8676', { roughness: 0.56 }),
    hair: proMat('#3f261e', { roughness: 0.52 }),
    dark: proMat('#1b1417', { roughness: 0.36 }),
    shoes: proMat('#fbfaf7', { roughness: 0.34 }),
    glove: proMat('#fcfbfa', { roughness: 0.50 }),
    seam: proMat('#147e7c', { roughness: 0.80 }),
    white: proMat('#f8fafc', { roughness: 0.52 }),
    iris: proMat('#58765b', { roughness: 0.22 }),
    cap: proMat('#ff7022', { roughness: 0.82, normal: cloth, normalScale: 0.12 }),
    trim: proMat('#b63f14', { roughness: 0.72 }),
    polo: proMat('#26bfbd', { roughness: 0.86, normal: cloth, normalScale: 0.15 }),
    body: proMat('#f7fbff', { roughness: 0.84, normal: cloth, normalScale: 0.14 }),
    pants: proMat('#2c3f5e', { roughness: 0.78, normal: cloth, normalScale: 0.12 }),
    belt: proMat('#18202c', { roughness: 0.44 }),
    steel: proMat('#dce6ef', { metalness: 0.86, roughness: 0.20 }),
    graphite: proMat('#202b3c', { metalness: 0.30, roughness: 0.26 }),
    rubber: proMat('#151c26', { roughness: 0.88 }),
  };
}

function buildProArm(root: THREE.Group, c: Colors) {
  const sleeve = part(root);
  loft(
    sleeve,
    c.polo,
    [
      [-0.56, 0.056, 0.058],
      [-0.44, 0.060, 0.062],
      [-0.22, 0.066, 0.068],
      [-0.04, 0.070, 0.072],
      [0.06, 0.068, 0.070],
      [0.14, 0.056, 0.058],
      [0.21, 0.036, 0.038],
      [0.25, 0.012, 0.013],
    ],
    20,
  );
  // Crisp white knit sleeve hem trim.
  loft(
    sleeve,
    c.body,
    [
      [-0.576, 0.052, 0.054],
      [-0.566, 0.057, 0.059],
      [-0.530, 0.058, 0.060],
      [-0.524, 0.057, 0.059],
    ],
    20,
  );

  // Continuous anatomically tapered upper-arm / forearm skin mesh.
  const rings: [number, number, number][] = [
    [1, 0.0225, 1],
    [0.92, 0.0235, 1],
    [0.78, 0.0275, 1],
    [0.58, 0.0355, 1],
    [0.36, 0.0415, 1],
    [0.22, 0.0420, 1],
    [0.13, 0.0405, 0.88],
    [0.06, 0.0395, 0.72],
    [0, 0.0390, 0.50],
    [-0.07, 0.0395, 0.28],
    [-0.14, 0.0415, 0.11],
    [-0.25, 0.0450, 0],
    [-0.40, 0.0490, 0],
    [-0.52, 0.0510, 0],
  ];
  const sides = 16;
  const skin = loft(
    part(root),
    c.skin,
    rings.map(([t, r]) => [-t, r, r]),
    sides,
  ).geometry;
  const pos = skin.attributes.position;
  const circle = Array.from({ length: sides }, (_, i) => {
    const a = (i * Math.PI * 2) / sides;
    return new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
  });
  const upper = new THREE.Vector3(),
    lower = new THREE.Vector3(),
    center = new THREE.Vector3(),
    point = new THREE.Vector3();
  const turn = new THREE.Quaternion(),
    q = new THREE.Quaternion();
  function bend(shoulder: THREE.Vector3, elbow: THREE.Vector3, wrist: THREE.Vector3, thickness: number) {
    upper.subVectors(elbow, shoulder);
    lower.subVectors(wrist, elbow);
    sleeve.position.copy(shoulder);
    sleeve.scale.set(thickness, upper.length(), thickness);
    sleeve.quaternion.setFromUnitVectors(down, upper.normalize());
    turn.setFromUnitVectors(upper, lower.normalize());
    for (let j = 0; j < rings.length; j++) {
      const [t, radius, weight] = rings[j];
      const span = 0.26;
      if (Math.abs(t) < span) {
        const u = (t / span + 1) / 2;
        const a = span * (1 - u) ** 2,
          b = span * u ** 2;
        center
          .copy(elbow)
          .multiplyScalar(1 - a - b)
          .addScaledVector(shoulder, a)
          .addScaledVector(wrist, b);
      } else {
        center.copy(elbow).lerp(t < 0 ? shoulder : wrist, Math.abs(t));
      }
      q.identity().slerp(turn, weight).multiply(sleeve.quaternion);
      for (let i = 0; i < sides; i++) {
        point.copy(circle[i]).applyQuaternion(q).multiplyScalar(radius * thickness).add(center);
        pos.setXYZ(j * sides + i, point.x, point.y, point.z);
      }
    }
    pos.needsUpdate = true;
    skin.computeVertexNormals();
    skin.computeBoundingSphere();
  }
  const palm = part(root);
  oval(palm, c.skin, 0.028, 0, 0, 0.044, 0.017, 0.032);
  for (let i = 0; i < 4; i++)
    oval(palm, c.skin, 0.072 - 0.004 * Math.abs(i - 1), 0, (i - 1.5) * 0.0155, 0.038, 0.009, 0.0085);
  oval(palm, c.skin, 0.035, -0.008, 0.034, 0.031, 0.010, 0.010).rotation.z = -0.42;
  return { bend, palm };
}

function buildProEquipment(root: THREE.Group, c: Colors) {
  const pivot = part(root);
  const handle = part(pivot);
  handle.rotation.x = -Math.atan2(SHAFT_REACH, SHAFT_DROP);
  const length = Math.hypot(SHAFT_REACH, SHAFT_DROP);

  loft(
    handle,
    c.steel,
    [
      [-length, 0.0064, 0.0064],
      [-0.125, 0.0092, 0.0092],
    ],
    14,
  );
  loft(
    handle,
    c.graphite,
    [
      [-0.76, 0.0074, 0.0074],
      [-0.135, 0.0104, 0.0104],
    ],
    14,
  );
  loft(
    handle,
    c.rubber,
    [
      [-0.172, 0.014, 0.014],
      [-0.080, 0.0165, 0.0165],
      [0.092, 0.0185, 0.0185],
      [0.106, 0.0198, 0.0198],
      [0.111, 0.0172, 0.0172],
    ],
    18,
  );
  for (const y of [-0.165, -0.155, 0.096]) {
    loft(
      handle,
      c.cap,
      [
        [y, 0.0192, 0.0192],
        [y + 0.0045, 0.0192, 0.0192],
      ],
      18,
    );
  }
  // Hosel + chrome ferrule collar.
  loft(
    handle,
    c.rubber,
    [
      [-length - 0.009, 0.013, 0.013],
      [-length + 0.052, 0.010, 0.010],
    ],
    14,
  );
  loft(
    handle,
    c.steel,
    [
      [-length + 0.048, 0.0104, 0.0104],
      [-length + 0.058, 0.0100, 0.0100],
    ],
    14,
  );

  // Separate male & female hand sets with proportional scaling and Tour glove detail.
  const maleHands = part(handle);
  const femaleHands = part(handle);
  const maleWrists = gripHands(maleHands, c, {
    handScale: 1.0,
    proDetail: true,
    metal: c.steel,
    accent: c.cap,
  }).map((w) => w.applyEuler(handle.rotation));
  const femaleWrists = gripHands(femaleHands, c, {
    handScale: 0.85,
    proDetail: true,
    metal: c.steel,
    accent: c.cap,
  }).map((w) => w.applyEuler(handle.rotation));

  const heads = part(handle, 0, -length);
  heads.rotation.x = -handle.rotation.x;
  const wood = part(heads),
    iron = part(heads),
    putter = part(heads);

  // Aerodynamic pear-shaped titanium driver head with alignment stripe & glossy crown.
  loft(
    wood,
    c.graphite,
    [
      [-0.037, 0.046, 0.056, 0.054, -0.034],
      [-0.026, 0.062, 0.075, 0.054, -0.035],
      [0.006, 0.069, 0.082, 0.054, -0.038],
      [0.032, 0.056, 0.072, 0.054, -0.036],
      [0.043, 0.032, 0.042, 0.054, -0.030],
    ],
    26,
  );
  oval(wood, c.steel, 0.024, 0, 0.054, 0.012, 0.035, 0.071);
  line(wood, c.cap, 0.0032, [-0.092, 0.016, 0.008], [-0.104, 0.014, 0.054], [-0.090, 0.016, 0.104]);
  line(wood, c.white, 0.0032, [-0.052, 0.043, 0.054], [-0.010, 0.041, 0.054]);
  // Cavity-back forged iron.
  loft(
    iron,
    c.steel,
    [
      [-0.036, 0.022, 0.071, 0.054, 0.010],
      [-0.029, 0.026, 0.078, 0.054, 0.009],
      [0.025, 0.012, 0.075, 0.054, -0.005],
      [0.032, 0.009, 0.065, 0.054, -0.009],
    ],
    22,
  );
  oval(iron, c.graphite, -0.018, -0.004, 0.058, 0.009, 0.019, 0.056);
  oval(iron, c.cap, -0.027, -0.004, 0.058, 0.0025, 0.006, 0.022);
  // Milled mallet-blade putter.
  loft(
    putter,
    c.graphite,
    [
      [-0.035, 0.031, 0.086, 0.054],
      [-0.027, 0.034, 0.092, 0.054],
      [0.009, 0.034, 0.092, 0.054],
      [0.014, 0.030, 0.086, 0.054],
    ],
    22,
  );
  oval(putter, c.steel, 0.030, -0.011, 0.054, 0.006, 0.025, 0.090);
  line(putter, c.white, 0.0032, [-0.026, 0.015, 0.054], [0.027, 0.015, 0.054]);
  for (const head of [iron, wood]) {
    for (let i = -2; i <= 2; i++) {
      const x = head === iron ? 0.027 - i * 0.004 : 0.036;
      line(head, c.graphite, 0.0013, [x, i * 0.008, 0.018], [x, i * 0.008, 0.09]);
    }
  }
  return { pivot, maleHands, femaleHands, maleWrists, femaleWrists, wood, iron, putter, heads };
}

function buildProFace(h: THREE.Group, c: Colors) {
  const maleHead = part(h);
  const femaleHead = part(h);
  const capGroup = part(h);
  const visorGroup = part(h);
  const hairCrownMale = part(h);
  const hairCrownFemale = part(h);

  // Athletic stylized-realistic head (~0.112 m radius vs Tour's 0.161 m chibi head).
  // Male jaw: stronger, slightly squarer chin.
  loft(
    maleHead,
    c.skin,
    [
      [-0.128, 0.032, 0.044, 0.028],
      [-0.116, 0.062, 0.074, 0.022],
      [-0.092, 0.084, 0.094, 0.014],
      [-0.058, 0.100, 0.107, 0.006],
      [-0.012, 0.107, 0.114],
      [0.042, 0.109, 0.118],
      [0.096, 0.095, 0.104],
      [0.126, 0.060, 0.066],
    ],
    34,
  );
  // Female jaw: softer, more delicate heart-shaped taper.
  loft(
    femaleHead,
    c.skin,
    [
      [-0.125, 0.020, 0.031, 0.030],
      [-0.114, 0.048, 0.062, 0.023],
      [-0.088, 0.073, 0.086, 0.014],
      [-0.054, 0.092, 0.102, 0.006],
      [-0.010, 0.102, 0.110],
      [0.042, 0.105, 0.114],
      [0.094, 0.092, 0.100],
      [0.124, 0.058, 0.064],
    ],
    34,
  );

  // Clean base back hair volume.
  oval(h, c.hair, 0, 0.018, -0.028, 0.112, 0.122, 0.112);

  // Male open-top hair crown: neat textured modern quiff/side-part.
  oval(hairCrownMale, c.hair, 0, 0.054, -0.018, 0.114, 0.094, 0.116);
  oval(hairCrownMale, c.hair, -0.018, 0.112, 0.042, 0.084, 0.042, 0.074).rotation.x = -0.24;
  oval(hairCrownMale, c.hair, 0.034, 0.106, 0.058, 0.060, 0.034, 0.052).rotation.set(-0.28, 0.25, -0.22);
  oval(hairCrownMale, c.hair, 0, 0.002, -0.070, 0.092, 0.066, 0.062);

  // Female open-top hair crown: rich side-parted volume, swept bangs & nape fullness.
  oval(hairCrownFemale, c.hair, 0, 0.058, -0.024, 0.120, 0.102, 0.124);
  oval(hairCrownFemale, c.hair, -0.038, 0.114, 0.018, 0.084, 0.046, 0.090).rotation.set(-0.18, -0.22, 0.22);
  oval(hairCrownFemale, c.hair, 0.042, 0.108, 0.024, 0.078, 0.042, 0.084).rotation.set(-0.22, 0.24, -0.24);
  line(
    hairCrownFemale,
    c.hair,
    0.024,
    [-0.055, 0.098, 0.082],
    [-0.004, 0.090, 0.105],
    [0.058, 0.068, 0.096],
    [0.096, 0.034, 0.058],
  );
  line(
    hairCrownFemale,
    c.hair,
    0.019,
    [-0.030, 0.100, 0.082],
    [-0.078, 0.072, 0.082],
    [-0.098, 0.034, 0.050],
  );

  // Female nape hair, scrunchie with bow tails, and long flowing wavy ponytail.
  oval(femaleHead, c.hair, 0, -0.016, -0.062, 0.104, 0.080, 0.082);
  oval(femaleHead, c.cap, 0, 0.050, -0.140, 0.026, 0.022, 0.018);
  for (const s of [-1, 1]) {
    line(
      femaleHead,
      c.cap,
      0.0085,
      [s * 0.010, 0.042, -0.152],
      [s * 0.028, 0.010, -0.162],
      [s * 0.038, -0.026, -0.156],
    );
  }
  sweepYZ(femaleHead, c.hair, [
    [0.054, -0.136, 0.018, 0.018],
    [0.062, -0.168, 0.032, 0.028],
    [0.032, -0.208, 0.050, 0.042],
    [-0.028, -0.224, 0.054, 0.044],
    [-0.098, -0.208, 0.046, 0.038],
    [-0.168, -0.218, 0.038, 0.032],
    [-0.232, -0.206, 0.026, 0.022],
    [-0.284, -0.184, 0.010, 0.009],
  ]);

  // Sculpted ears, facial features, lashes, blush, and stud earrings.
  for (const s of [-1, 1]) {
    oval(h, c.skin, s * 0.107, -0.024, 0, 0.020, 0.032, 0.018);
    oval(h, c.rose, s * 0.115, -0.024, 0.012, 0.008, 0.016, 0.005);
    oval(femaleHead, c.white, s * 0.110, -0.054, 0.006, 0.009, 0.009, 0.009);
    oval(femaleHead, c.rose, s * 0.066, -0.054, 0.084, 0.022, 0.011, 0.006).rotation.y = s * 0.56;
    oval(maleHead, c.hair, s * 0.102, 0.014, 0.018, 0.014, 0.048, 0.038).rotation.x = 0.25;
    // Soft cheek-framing locks tucked cleanly in front of the ears.
    line(
      femaleHead,
      c.hair,
      0.015,
      [s * 0.092, 0.052, 0.038],
      [s * 0.102, 0.010, 0.032],
      [s * 0.096, -0.032, 0.026],
    );

    const eye = part(h, s * 0.044, -0.012, 0.098);
    eye.rotation.y = s * 0.34;
    oval(eye, c.hair, 0, 0.004, 0, 0.022, 0.021, 0.008);
    oval(eye, c.white, 0, 0, 0.002, 0.021, 0.019, 0.009);
    oval(eye, c.iris, -s * 0.002, 0.0005, 0.008, 0.013, 0.015, 0.006);
    oval(eye, c.dark, -s * 0.002, 0.002, 0.011, 0.009, 0.011, 0.004);
    oval(eye, c.white, -0.005, 0.007, 0.014, 0.0038, 0.004, 0.002);
    // Subtle upper eyelid crease.
    line(eye, c.rose, 0.0014, [-s * 0.018, 0.023, 0.004], [0, 0.028, 0.006], [s * 0.018, 0.023, 0.003]);

    const maleEye = part(maleHead, s * 0.044, -0.012, 0.098);
    maleEye.rotation.y = s * 0.34;
    line(maleEye, c.hair, 0.0048, [-s * 0.024, 0.035, 0.006], [0, 0.041, 0.007], [s * 0.024, 0.035, 0.001]);

    const femaleEye = part(femaleHead, s * 0.044, -0.012, 0.098);
    femaleEye.rotation.y = s * 0.34;
    line(femaleEye, c.hair, 0.0028, [-s * 0.023, 0.036, 0.006], [s * 0.003, 0.045, 0.007], [s * 0.023, 0.034, 0.001]);
    line(femaleEye, c.dark, 0.0026, [-s * 0.020, 0.014, 0.008], [0, 0.021, 0.010], [s * 0.024, 0.018, 0.005]);
    line(femaleEye, c.dark, 0.0018, [s * 0.018, 0.015, 0.007], [s * 0.028, 0.023, 0.002]);
  }

  // Sculpted nose bridge + tip.
  line(h, c.skin, 0.009, [0, -0.012, 0.106], [0, -0.040, 0.116]);
  oval(h, c.skin, 0, -0.046, 0.114, 0.013, 0.011, 0.014);

  // Expressive lips placed directly on the front jaw loft surface.
  line(maleHead, c.hair, 0.0024, [-0.025, -0.072, 0.106], [0, -0.078, 0.1115], [0.025, -0.072, 0.106]);
  line(femaleHead, c.rose, 0.0044, [-0.023, -0.072, 0.099], [0, -0.078, 0.1045], [0.023, -0.072, 0.099]);

  // Tailored Tour cap (structured crown + button + 6 seams on high).
  loft(
    capGroup,
    c.cap,
    [
      [0.050, 0.122, 0.136, -0.008],
      [0.056, 0.125, 0.139, -0.008],
      [0.104, 0.119, 0.132, -0.009],
      [0.140, 0.105, 0.118, -0.010],
      [0.168, 0.080, 0.092, -0.012],
      [0.184, 0.045, 0.056, -0.012],
      [0.190, 0.018, 0.024, -0.012],
    ],
    34,
  );
  oval(capGroup, c.cap, 0, 0.190, -0.012, 0.016, 0.008, 0.016);
  for (let i = 0; i < 6 && c.trim.userData.quality === 'high'; i++) {
    const a = (i * Math.PI) / 3;
    const seam = part(capGroup, 0, 0, -0.008);
    seam.rotation.y = a;
    seam.scale.z = 1 - 0.08 * Math.sin(a) ** 2;
    line(
      seam,
      c.trim,
      0.0012,
      [0, 0.052, 0.138],
      [0, 0.104, 0.132],
      [0, 0.140, 0.117],
      [0, 0.168, 0.091],
      [0, 0.190, 0.012],
    );
  }
  // Open-top athletic sun visor.
  loft(
    visorGroup,
    c.cap,
    [
      [0.048, 0.121, 0.134, -0.008],
      [0.086, 0.123, 0.136, -0.008],
    ],
    30,
  );
  loft(
    visorGroup,
    c.trim,
    [
      [0.084, 0.124, 0.137, -0.008],
      [0.091, 0.122, 0.135, -0.008],
    ],
    30,
  );
  for (const parent of [capGroup, visorGroup]) {
    for (let i = 0; i < 2; i++) {
      const brim = oval(parent, i ? c.cap : c.trim, 0, 0.064 + i * 0.004, 0.112, 0.124, 0.007, 0.104);
      const p = brim.geometry.attributes.position;
      for (let j = 0; j < p.count; j++) p.setY(j, p.getY(j) - 5.2 * p.getX(j) ** 2 - 1.4 * p.getZ(j));
      brim.geometry.computeVertexNormals();
    }
  }
  return { maleHead, femaleHead, capGroup, visorGroup, hairCrownMale, hairCrownFemale };
}

function buildProShoe(root: THREE.Group, c: Colors, s: number, x: number, isFemale: boolean) {
  const scale = isFemale ? 0.90 : 1.0;
  const shoe = part(root, x, 0, 0.046);
  shoe.rotation.y = s * 0.15;
  shoe.scale.set(scale, scale, scale);
  // Rubber outsole tread.
  loft(
    shoe,
    c.rubber,
    [
      [0, 0.056, 0.126, 0.044],
      [0.011, 0.062, 0.135, 0.044],
      [0.020, 0.062, 0.135, 0.044],
    ],
    22,
  );
  // Accent midsole rim.
  loft(
    shoe,
    c.cap,
    [
      [0.018, 0.063, 0.136, 0.044],
      [0.030, 0.063, 0.136, 0.044],
    ],
    22,
  );
  // Leather upper + padded collar.
  loft(
    shoe,
    c.shoes,
    [
      [0.028, 0.062, 0.136, 0.044],
      [0.052, 0.061, 0.132, 0.041],
      [0.072, 0.056, 0.114, 0.026],
      [0.098, 0.048, 0.072, -0.008],
      [0.108, 0.044, 0.062, -0.010],
    ],
    22,
  );
  // Heel stabilizer accent.
  oval(shoe, c.cap, 0, 0.054, -0.064, 0.044, 0.024, 0.026);
  // Side athletic stripes.
  for (const t of [-1, 1]) {
    line(shoe, c.cap, 0.0065, [t * 0.060, 0.042, 0.068], [t * 0.057, 0.064, 0.038], [t * 0.048, 0.088, 0.002]);
  }
  if (c.steel.userData.quality !== 'tv') {
    for (let j = 0; j < 4; j++) {
      line(
        shoe,
        c.graphite,
        0.0028,
        [-0.024, 0.098 - j * 0.007, 0.046 + j * 0.019],
        [0, 0.106 - j * 0.008, 0.046 + j * 0.019],
        [0.024, 0.098 - j * 0.007, 0.046 + j * 0.019],
      );
    }
  }
}

function buildProBody(root: THREE.Group, torso: THREE.Group, head: THREE.Group, c: Colors) {
  const long = part(root),
    short = part(root),
    femaleLong = part(root),
    femaleShort = part(root),
    skirt = part(root),
    trousersTop = part(root),
    femaleTrousersTop = part(root),
    maleShoes = part(root),
    femaleShoes = part(root);

  // Male pelvis & tailored belt with loops.
  loft(trousersTop, c.pants, [
    [0.820, 0.072, 0.070],
    [0.875, 0.158, 0.114],
    [0.942, 0.164, 0.118],
    [0.990, 0.158, 0.112],
  ]);
  loft(trousersTop, c.belt, [
    [0.952, 0.166, 0.120],
    [0.990, 0.161, 0.116],
  ]);
  oval(trousersTop, c.steel, 0, 0.971, 0.119, 0.034, 0.019, 0.006);

  // Female rounded curvy hips tapering cleanly into a high cinched waist belt.
  loft(femaleTrousersTop, c.pants, [
    [0.810, 0.074, 0.072],
    [0.865, 0.178, 0.130, -0.008],
    [0.928, 0.174, 0.126, -0.005],
    [0.990, 0.146, 0.104],
  ]);
  loft(femaleTrousersTop, c.belt, [
    [0.956, 0.154, 0.112],
    [0.990, 0.149, 0.108],
  ]);
  oval(femaleTrousersTop, c.steel, 0, 0.973, 0.111, 0.024, 0.014, 0.005);

  // Athletic pleated A-line skort (bottom-to-top ring order!).
  loft(skirt, c.belt, [
    [0.958, 0.154, 0.114],
    [0.990, 0.150, 0.111],
  ]);
  oval(skirt, c.steel, 0, 0.974, 0.115, 0.024, 0.014, 0.005);
  pleatedLoft(skirt, c.pants, [
    [0.545, 0.246, 0.148, 0.082, 0.044],
    [0.605, 0.238, 0.144, 0.070, 0.038],
    [0.705, 0.222, 0.140, 0.044, 0.030],
    [0.820, 0.206, 0.138, 0.018, 0.016],
    [0.915, 0.184, 0.128, -0.002, 0],
    [0.990, 0.147, 0.106, 0.000, 0],
  ]);
  pleatedLoft(
    skirt,
    c.white,
    [
      [0.554, 0.247, 0.149, 0.080, 0.043],
      [0.568, 0.244, 0.148, 0.078, 0.042],
    ],
    36,
    10,
    false,
  );

  for (const s of [-1, 1]) {
    const x = s * 0.168;
    // Belt loops & pocket seams.
    for (const lx of [0.095, 0.150]) {
      loft(
        trousersTop,
        c.pants,
        [
          [0.948, 0.008, 0.008, lx < 0.12 ? 0.100 : 0.048, s * lx],
          [0.992, 0.008, 0.008, lx < 0.12 ? 0.095 : 0.045, s * lx],
        ],
        8,
      );
    }
    line(trousersTop, c.belt, 0.0018, [s * 0.116, 0.944, 0.082], [s * 0.134, 0.908, 0.094], [s * 0.158, 0.858, 0.056]);
    line(femaleTrousersTop, c.belt, 0.0016, [s * 0.112, 0.948, 0.078], [s * 0.138, 0.908, 0.088], [s * 0.166, 0.858, 0.050]);

    // Male long trousers & shorts.
    for (const g of [long, short]) {
      const thigh = part(g, x);
      loft(thigh, c.pants, [
        ...(g === long
          ? ([
              [0.082, 0.064, 0.072, 0.042],
              [0.120, 0.068, 0.074, 0.041],
              [0.195, 0.062, 0.067, 0.041],
              [0.340, 0.068, 0.074, 0.062, -s * 0.014],
              [0.475, 0.072, 0.079, 0.110, -s * 0.030],
              [0.520, 0.076, 0.082, 0.114, -s * 0.034],
            ] as [number, number, number, number?, number?][])
          : []),
        [0.550, 0.082, 0.088, 0.104, -s * 0.038],
        [0.585, 0.083, 0.090, 0.094, -s * 0.042],
        [0.750, 0.090, 0.102, 0.036, -s * 0.068],
        [0.880, 0.090, 0.112, 0, -s * 0.084],
        [0.952, 0.078, 0.102, 0, -s * 0.088],
      ]);
    }
    const maleLeg = part(short, x);
    loft(maleLeg, c.skin, [
      [0.088, 0.036, 0.042, 0.042],
      [0.210, 0.040, 0.047, 0.042],
      [0.320, 0.056, 0.064, 0.054, -s * 0.012],
      [0.400, 0.052, 0.059, 0.082, -s * 0.022],
      [0.480, 0.052, 0.057, 0.114, -s * 0.032],
      [0.525, 0.058, 0.063, 0.116, -s * 0.036],
      [0.595, 0.064, 0.069, 0.080, -s * 0.046],
    ]);
    loft(maleLeg, c.white, [
      [0.064, 0.044, 0.047, 0.042],
      [0.146, 0.043, 0.051, 0.042],
      [0.156, 0.045, 0.052, 0.042],
    ]);

    // Female tailored trousers & shorts (slimmer tapered ankles, shapely curves).
    for (const g of [femaleLong, femaleShort]) {
      const thigh = part(g, x * 0.96);
      loft(thigh, c.pants, [
        ...(g === femaleLong
          ? ([
              [0.082, 0.054, 0.060, 0.042],
              [0.120, 0.058, 0.062, 0.041],
              [0.200, 0.054, 0.058, 0.041],
              [0.345, 0.062, 0.068, 0.062, -s * 0.014],
              [0.478, 0.064, 0.070, 0.108, -s * 0.028],
              [0.525, 0.068, 0.074, 0.110, -s * 0.032],
            ] as [number, number, number, number?, number?][])
          : []),
        [0.555, 0.075, 0.081, 0.100, -s * 0.036],
        [0.595, 0.078, 0.084, 0.090, -s * 0.040],
        [0.760, 0.088, 0.098, 0.032, -s * 0.064],
        [0.885, 0.094, 0.114, -0.004, -s * 0.076],
        [0.952, 0.078, 0.100, -0.002, -s * 0.080],
      ]);
    }
    // Female bare legs shared by shorts & skort.
    for (const parent of [femaleShort, skirt]) {
      const fLeg = part(parent, x * 0.96);
      loft(fLeg, c.skin, [
        [0.088, 0.030, 0.036, 0.042],
        [0.210, 0.033, 0.040, 0.042],
        [0.320, 0.048, 0.056, 0.054, -s * 0.012],
        [0.400, 0.044, 0.050, 0.082, -s * 0.022],
        [0.480, 0.044, 0.050, 0.112, -s * 0.030],
        [0.525, 0.049, 0.055, 0.114, -s * 0.034],
        [0.595, 0.056, 0.061, 0.080, -s * 0.044],
      ]);
      loft(fLeg, c.white, [
        [0.064, 0.038, 0.042, 0.042],
        [0.122, 0.037, 0.043, 0.042],
        [0.132, 0.039, 0.045, 0.042],
      ]);
    }

    buildProShoe(maleShoes, c, s, x, false);
    buildProShoe(femaleShoes, c, s, x * 0.96, true);
  }

  // Two-tone athletic polo: lower white panel (deformed cleanly by fitPolo) + upper colored chest/shoulders.
  const maleShirtWrap = part(torso);
  const femaleShirtWrap = part(torso);
  const maleShirt = loft(maleShirtWrap, c.body, [
    [0.001, 0.156, 0.112],
    [0.020, 0.162, 0.118],
    [0.085, 0.160, 0.116],
    [0.175, 0.166, 0.120],
    [0.245, 0.176, 0.126],
    [0.292, 0.184, 0.130],
  ]);
  // Crisp hourglass waist-cinched lower polo for female golfer.
  const femaleShirt = loft(femaleShirtWrap, c.body, [
    [0.001, 0.144, 0.104],
    [0.030, 0.138, 0.100],
    [0.090, 0.120, 0.088],
    [0.155, 0.116, 0.086],
    [0.228, 0.136, 0.100],
    [0.292, 0.156, 0.114],
  ]);

  const maleTorso = part(torso);
  const femaleTorso = part(torso);
  // Male V-taper athletic chest & shoulders.
  loft(maleTorso, c.polo, [
    [0.290, 0.184, 0.130],
    [0.365, 0.200, 0.136],
    [0.422, 0.206, 0.128],
    [0.458, 0.176, 0.108],
    [0.486, 0.084, 0.080],
  ]);
  // Female narrower sloped shoulders + seamless integrated chest contour.
  loft(femaleTorso, c.polo, [
    [0.290, 0.156, 0.114],
    [0.330, 0.164, 0.128, 0.012],
    [0.374, 0.166, 0.136, 0.020],
    [0.418, 0.168, 0.118, 0.008],
    [0.454, 0.144, 0.098],
    [0.486, 0.074, 0.072],
  ]);
  // Neck.
  loft(torso, c.skin, [
    [0.452, 0.052, 0.056],
    [0.600, 0.050, 0.053],
  ]);
  // Collar stand & crisp inner contrast trim.
  loft(torso, c.polo, [
    [0.456, 0.092, 0.092],
    [0.506, 0.070, 0.075],
  ]);
  loft(torso, c.body, [
    [0.496, 0.068, 0.072],
    [0.508, 0.065, 0.069],
  ]);
  // Placket + folded collar + buttons + subtle shoulder seam piping.
  for (const s of [-1, 1]) {
    const collar = loft(torso, c.polo, [
      [0.408, 0.003, 0.006, 0.130, s * 0.064],
      [0.452, 0.042, 0.016, 0.110, s * 0.046],
      [0.496, 0.026, 0.018, 0.076, s * 0.052],
    ]);
    collar.rotation.x = 0.01;
    line(
      torso,
      c.seam,
      0.002,
      [s * 0.007, 0.450, 0.132],
      [s * 0.064, 0.408, 0.138],
      [s * 0.088, 0.454, 0.110],
      [s * 0.072, 0.494, 0.082],
    );
    // Crisp raglan shoulder seam piping on high tier.
    if (c.seam.userData.quality === 'high') {
      line(
        maleTorso,
        c.seam,
        0.0018,
        [s * 0.105, 0.474, 0.052],
        [s * 0.168, 0.448, 0.048],
        [s * 0.194, 0.398, 0.020],
      );
      line(
        femaleTorso,
        c.seam,
        0.0016,
        [s * 0.092, 0.470, 0.046],
        [s * 0.144, 0.442, 0.042],
        [s * 0.164, 0.392, 0.016],
      );
    }
  }
  for (let b = 0; b < 3; b++) {
    const by = 0.422 - b * 0.024;
    oval(maleTorso, c.white, 0, by, 0.135, 0.006, 0.006, 0.0035);
    oval(femaleTorso, c.white, 0, by, b === 0 ? 0.134 : b === 1 ? 0.145 : 0.153, 0.006, 0.006, 0.0035);
  }
  // Athletic pocket seam on male chest only.
  line(
    maleTorso,
    c.seam,
    0.0018,
    [0.052, 0.326, 0.132],
    [0.052, 0.270, 0.128],
    [0.086, 0.252, 0.114],
    [0.118, 0.270, 0.100],
    [0.118, 0.326, 0.108],
    [0.052, 0.326, 0.132],
  );

  const faceParts = buildProFace(head, c);
  return {
    long,
    short,
    femaleLong,
    femaleShort,
    skirt,
    trousersTop,
    femaleTrousersTop,
    maleShoes,
    femaleShoes,
    maleShirtWrap,
    femaleShirtWrap,
    maleShirt,
    femaleShirt,
    maleTorso,
    femaleTorso,
    maleRest: maleShirt.geometry.attributes.position.clone(),
    femaleRest: femaleShirt.geometry.attributes.position.clone(),
    ...faceParts,
  };
}

export class TourProGolfer {
  public readonly root = new THREE.Group();
  private readonly colors: Colors;
  private readonly torso = part(this.root, 0, 0.985);
  private readonly head = part(this.torso, 0, 0.655, 0.024);
  private readonly body;
  private readonly arms;
  private readonly club;

  public groundDelta = 0;
  private lean = 0.36;
  private width = 1;
  private thickness = 1;
  private isFemale = false;

  constructor(config: AvatarConfig, quality: GameQuality = 'high') {
    this.colors = createProPalette(quality);
    for (const material of Object.values(this.colors)) material.userData.quality = quality;
    this.body = buildProBody(this.root, this.torso, this.head, this.colors);
    this.arms = [buildProArm(this.root, this.colors), buildProArm(this.root, this.colors)];
    this.club = buildProEquipment(this.root, this.colors);
    batch(this.root);
    this.configure(config);
    this.club.iron.visible = this.club.putter.visible = false;
    this.pose(0, 0);
  }

  public configure(config: AvatarConfig) {
    const c = this.colors,
      colors = config.colors;
    const isFemale = config.gender === 'female';
    this.isFemale = isFemale;
    const showSkirt = config.skirt ?? isFemale;
    const headwear = config.headwear ?? (config.visor ? 'visor' : 'cap');

    this.body.skirt.visible = showSkirt;
    this.body.trousersTop.visible = !showSkirt && !isFemale;
    this.body.femaleTrousersTop.visible = !showSkirt && isFemale;
    this.body.long.visible = !showSkirt && !isFemale && !config.shorts;
    this.body.short.visible = !showSkirt && !isFemale && !!config.shorts;
    this.body.femaleLong.visible = !showSkirt && isFemale && !config.shorts;
    this.body.femaleShort.visible = !showSkirt && isFemale && !!config.shorts;
    this.body.maleShoes.visible = !isFemale;
    this.body.femaleShoes.visible = isFemale;
    this.body.maleShirtWrap.visible = !isFemale;
    this.body.femaleShirtWrap.visible = isFemale;
    this.body.maleTorso.visible = !isFemale;
    this.body.femaleTorso.visible = isFemale;
    this.body.maleHead.visible = !isFemale;
    this.body.femaleHead.visible = isFemale;
    this.body.capGroup.visible = headwear === 'cap';
    this.body.visorGroup.visible = headwear === 'visor';
    this.body.hairCrownMale.visible = !isFemale && headwear !== 'cap';
    this.body.hairCrownFemale.visible = isFemale && headwear !== 'cap';
    this.club.maleHands.visible = !isFemale;
    this.club.femaleHands.visible = isFemale;

    c.cap.color.set(colors.cap);
    c.trim.color.copy(c.cap.color).multiplyScalar(0.52);
    c.polo.color.set(colors.shirt);
    c.seam.color.copy(c.polo.color).multiplyScalar(0.46);
    c.body.color.set(colors.panel ?? '#f7fbff');
    c.pants.color.set(colors.pants);
    c.hair.color.set(colors.hair ?? '#3f261e');
    c.skin.color.set(colors.skin);
    c.rose.color.copy(c.skin.color).multiply(new THREE.Color('#dfaa96'));
    c.glove.color.set(colors.glove);
    c.shoes.color.set(colors.shoes);

    const torsoW = config.torsoWidth * (isFemale ? 0.94 : 1);
    const headS = config.headScale * (isFemale ? 0.99 : 1);
    this.lean = THREE.MathUtils.degToRad(config.stanceLeanDeg);
    this.width = config.shoulderWidth * (isFemale ? 0.87 : 1);
    this.thickness = config.armThickness * (isFemale ? 0.78 : 1);
    this.torso.scale.x = torsoW;
    this.head.scale.setScalar(headS);
    this.head.scale.x /= torsoW;
    this.setStyle(config.style);
  }

  public grip(target: THREE.Vector3) {
    return this.club.pivot.getWorldPosition(target);
  }

  private readonly torsoInverse = new THREE.Matrix4();
  private readonly fabricPoint = new THREE.Vector3();
  private readonly fixedPoint = new THREE.Vector3();
  private fitPolo() {
    this.torso.updateMatrix();
    const inverse = this.torsoInverse.copy(this.torso.matrix).invert();
    const shirt = this.isFemale ? this.body.femaleShirt : this.body.maleShirt;
    const rest = this.isFemale ? this.body.femaleRest : this.body.maleRest;
    const pos = shirt.geometry.attributes.position;
    const v = this.fabricPoint,
      fixed = this.fixedPoint;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(rest, i);
      const weight = 1 - THREE.MathUtils.smoothstep(v.y, 0.014, 0.285);
      fixed.copy(v).add(this.torso.position).applyMatrix4(inverse);
      v.lerp(fixed, weight);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    shirt.geometry.computeVertexNormals();
    shirt.geometry.computeBoundingSphere();
  }

  public reference() {
    this.torso.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.fitPolo();
    this.club.pivot.visible = false;
    this.arms.forEach(({ bend: shapeArm, palm }, i) => {
      const s = i === 0 ? 1 : -1;
      const shoulder = new THREE.Vector3(s * 0.19 * this.width * this.torso.scale.x, 1.385, 0);
      const elbow = new THREE.Vector3(s * 0.48, 1.385, 0);
      const wrist = new THREE.Vector3(s * 0.71, 1.385, 0);
      shapeArm(shoulder, elbow, wrist, this.thickness);
      palm.visible = true;
      palm.scale.x = s;
      palm.position.copy(wrist);
    });
  }

  public setStyle(style: AvatarStyle) {
    for (const m of Object.values(this.colors)) {
      m.transparent = style === 'translucent';
      m.opacity = m.transparent ? 0.72 : 1;
      m.needsUpdate = true;
    }
  }

  public setClubVisual(club: ClubSpec) {
    const { wood, iron, putter } = this.club;
    wood.visible = club.id === 'driver' || club.id === '3w';
    putter.visible = !!club.isPutter;
    iron.visible = !wood.visible && !putter.visible;
    wood.scale.set(1, club.id === '3w' ? 0.86 : 1, club.id === '3w' ? 0.91 : 1);
  }

  public pose(phase: number, faceAngleDeg: number, breathe = 0) {
    this.club.pivot.visible = true;
    const pose = phase < 0 ? -phase : phase <= 0.14 ? 0 : -(phase - 0.14) / 0.86;
    const p = this.club.putter.visible ? pose * 0.2 : pose;
    this.torso.rotation.set(this.lean + breathe * 0.14, -p * 1.12, -p * 0.16);
    this.fitPolo();
    this.head.rotation.set(0.08 - breathe * 0.14, p * 0.76, 0.04 * p);
    const { pivot, heads } = this.club;
    const wrists = this.isFemale ? this.club.femaleWrists : this.club.maleWrists;
    pivot.position
      .copy(address)
      .sub(shoulderCenter)
      .applyAxisAngle(swingAxis, p * 1.72)
      .add(shoulderCenter);
    pivot.position.y += this.groundDelta + 0.013 + 0.095 * p * p;
    pivot.position.z += 0.21 * p * p;
    const contact = THREE.MathUtils.clamp(phase / 0.14, 0, 1);
    pivot.position.x += contact * (this.club.iron.visible ? 0.021 : 0.013);
    if (this.club.putter.visible) pivot.position.y += 0.01;
    pivot.quaternion.setFromAxisAngle(swingAxis, p * (this.club.putter.visible ? 1.72 : 2.74));
    heads.rotation.y = THREE.MathUtils.degToRad(faceAngleDeg);

    const shoulders = [1, -1].map((s) =>
      new THREE.Vector3(s * 0.19 * this.width, 0.40, 0).applyMatrix4(this.torso.matrix),
    );
    const offsets = wrists.map((w) => w.clone().applyQuaternion(pivot.quaternion));
    const boneLen = 0.305;
    for (let i = 0; i < 2; i++) {
      const reach = pivot.position.clone().add(offsets[i]).sub(shoulders[i]);
      const extra = Math.max(0, reach.length() - (boneLen * 2 - 0.012)) * THREE.MathUtils.smoothstep(Math.abs(p), 0, 0.38);
      pivot.position.addScaledVector(reach.normalize(), -extra);
    }
    this.arms.forEach(({ bend: shapeArm, palm }, i) => {
      palm.visible = false;
      const s = i === 0 ? 1 : -1;
      const shoulder = shoulders[i];
      const wrist = offsets[i].add(pivot.position);
      const axis = wrist.clone().sub(shoulder);
      const length = axis.length();
      axis.normalize();
      const bend = new THREE.Vector3(s * 0.72, -0.54, -0.74);
      bend.addScaledVector(axis, -bend.dot(axis)).normalize();
      const depth = Math.sqrt(Math.max(0.0004, boneLen ** 2 - (length / 2) ** 2));
      const elbow = shoulder.clone().lerp(wrist, 0.5).addScaledVector(bend, depth);
      shapeArm(shoulder, elbow, wrist, this.thickness);
    });
  }
}
