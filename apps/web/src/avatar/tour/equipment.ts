import { Group, Quaternion, Vector3 } from 'three';
import { line, loft, oval, part, type Colors, type Mat } from './model';

const down = new Vector3(0, -1, 0);

export function arm(root: Group, c: Colors) {
  // A single rounded sleeve replaces the intersecting shoulder ball and cylinder.
  const sleeve = part(root);
  loft(sleeve, c.polo, [
    [-0.55, 0.065, 0.067],
    [-0.46, 0.068, 0.07],
    [-0.22, 0.074, 0.076],
    [-0.06, 0.077, 0.079],
    [0.025, 0.076, 0.078],
    [0.11, 0.069, 0.071],
    [0.18, 0.055, 0.057],
    [0.23, 0.036, 0.037],
    [0.26, 0.014, 0.015],
    [0.265, 0.002, 0.002],
  ]);
  loft(sleeve, c.body, [
    [-0.567, 0.059, 0.06],
    [-0.564, 0.065, 0.067],
    [-0.555, 0.066, 0.068],
    [-0.523, 0.067, 0.069],
    [-0.518, 0.066, 0.068],
  ]);

  // One continuous skin surface tapering cleanly into an elliptical wrist cuff.
  const rings = [
    [1, 0.0255, 1], [0.91, 0.0265, 1], [0.79, 0.030, 1], [0.57, 0.0375, 1], [0.36, 0.0445, 1],
    [0.23, 0.0465, 1], [0.14, 0.0455, 0.89], [0.07, 0.044, 0.72],
    [0, 0.043, 0.5], [-0.07, 0.043, 0.28], [-0.14, 0.0445, 0.11],
    [-0.23, 0.0475, 0], [-0.37, 0.0525, 0], [-0.5, 0.0545, 0],
  ];
  const sides = 16;
  const skin = loft(part(root), c.skin, rings.map(([t, r]) => [-t, r, r]), sides).geometry;
  const pos = skin.attributes.position;
  const circle = Array.from({ length: sides }, (_, i) => {
    const a = i * Math.PI * 2 / sides;
    return new Vector3(Math.sin(a), 0, Math.cos(a));
  });
  const upper = new Vector3(), lower = new Vector3(), center = new Vector3(), point = new Vector3();
  const turn = new Quaternion(), q = new Quaternion();
  function bend(shoulder: Vector3, elbow: Vector3, wrist: Vector3, thickness: number) {
    upper.subVectors(elbow, shoulder);
    lower.subVectors(wrist, elbow);
    sleeve.position.copy(shoulder);
    sleeve.scale.set(thickness, upper.length(), thickness);
    sleeve.quaternion.setFromUnitVectors(down, upper.normalize());
    turn.setFromUnitVectors(upper, lower.normalize());
    for (let j = 0; j < rings.length; j++) {
      const [t, radius, weight] = rings[j];
      // Round the centreline through the joint with a quadratic Bézier.
      const span = 0.28;
      if (Math.abs(t) < span) {
        const u = (t / span + 1) / 2;
        const a = span * (1 - u) ** 2, b = span * u ** 2;
        center.copy(elbow).multiplyScalar(1 - a - b).addScaledVector(shoulder, a).addScaledVector(wrist, b);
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
  oval(palm, c.skin, 0.028, 0, 0, 0.048, 0.019, 0.036);
  for (let i = 0; i < 4; i++)
    oval(palm, c.skin, 0.075 - 0.004 * Math.abs(i - 1), 0, (i - 1.5) * 0.0175, 0.040, 0.010, 0.0095);
  oval(palm, c.skin, 0.036, -0.009, 0.038, 0.034, 0.012, 0.012).rotation.z = -0.42;
  return { bend, palm };
}

export interface GripHandsOptions {
  /** Scale hands/wrists for male vs female golfers (default 1.0). */
  handScale?: number;
  /** Add a detailed Tour glove cuff, velcro closure tab, and sporty watch bezel. */
  proDetail?: boolean;
  /** Optional watch strap/bezel material (falls back to graphite). */
  metal?: Mat;
  /** Optional accent material for glove piping/closure. */
  accent?: Mat;
}

// Local -Y runs down the shaft. Real overlapping Vardon grip placed snugly
// near the butt cap with compact wrapped fingers and elliptical wrist cuffs.
export function gripHands(
  handle: Group,
  c: Record<'skin' | 'glove' | 'graphite', Mat>,
  opts: GripHandsOptions = {},
) {
  const handScale = opts.handScale ?? 1.0;
  const proDetail = !!opts.proDetail;
  const wrists: Vector3[] = [];
  for (const s of [1, -1]) {
    const lead = s === 1;
    const m = lead ? c.glove : c.skin;
    const hand = part(handle, 0, lead ? 0.044 : -0.022);
    hand.rotation.y = lead ? -0.30 : 0.42;
    hand.scale.setScalar(handScale);

    // Sculpted palm heel + knuckle ridge wrapping tightly beside the grip cylinder.
    loft(hand, m, [
      [-0.038, 0.008, 0.014, 0.006, s * 0.026],
      [-0.028, 0.015, 0.027, 0.002, s * 0.028],
      [-0.010, 0.018, 0.033, -0.002, s * 0.030],
      [0.012, 0.019, 0.034, -0.006, s * 0.031],
      [0.026, 0.018, 0.030, -0.011, s * 0.033],
      [0.037, 0.013, 0.021, -0.014, s * 0.034],
      [0.042, 0.005, 0.009, -0.014, s * 0.034],
    ], 16);

    // Knuckle bar across the outer grip edge so fingers never look like floating noodles.
    oval(hand, m, s * 0.031, -0.002, -0.012, 0.013, 0.036, 0.016);

    // Four tightly packed fingers hugging the exact grip taper (~0.018-0.020 m radius).
    for (let i = 0; i < 4; i++) {
      const overlap = !lead && i === 0;
      const y = 0.024 - i * 0.0162;
      const radius = overlap ? 0.0088 : i === 3 ? 0.0086 : 0.0098;
      const wrapR = overlap ? 0.029 : 0.0252;
      const tipY = y + (overlap ? 0.012 : i === 3 ? -0.004 : -0.001);
      line(
        hand,
        m,
        radius,
        [s * 0.031, y, -0.010],
        [s * 0.023, y, -wrapR * 0.86],
        [s * 0.002, (y + tipY) * 0.5, -wrapR],
        [-s * 0.016, tipY, -wrapR * 0.72],
        [-s * 0.021, tipY, -0.002],
      );
      oval(hand, m, -s * 0.020, tipY, -0.002, radius * 0.96, radius * 0.92, radius * 0.96);
    }

    // Rounded thenar pad + snug thumb forming the classic golf grip "V".
    oval(hand, m, s * 0.022, 0.006, 0.018, 0.016, 0.028, 0.016).rotation.z = -s * 0.36;
    const tip = lead ? 0.004 : -0.005;
    const end = lead ? -0.044 : -0.048;
    line(
      hand,
      m,
      0.0112,
      [s * 0.029, 0.012, 0.013],
      [s * 0.019, -0.008, 0.025],
      [s * 0.008, -0.028, 0.025],
      [tip, end, 0.022],
    );
    oval(hand, m, tip, end, 0.022, 0.0105, 0.012, 0.010);

    // Compact elliptical wrist cuff blending naturally into the forearm skin loft.
    const wrist = part(hand, s * 0.042, 0.017, -0.024);
    wrist.rotation.z = s * -0.18;
    if (lead) {
      // Tailored leather glove cuff + velcro strap tab.
      oval(wrist, m, -0.004, 0, 0, 0.022, 0.024, 0.024);
      loft(
        wrist,
        m,
        [
          [-0.026, 0.021, 0.023],
          [0.022, 0.022, 0.024],
        ],
        14,
      ).rotation.z = Math.PI * 0.5;
      if (proDetail) {
        // Clean Tour glove wrist closure: slim dark velcro strap + small accent tab.
        loft(
          wrist,
          c.graphite,
          [
            [-0.008, 0.0218, 0.0228],
            [0.002, 0.0218, 0.0228],
          ],
          14,
        ).rotation.z = Math.PI * 0.5;
        oval(wrist, opts.accent ?? c.graphite, -0.003, 0.002, 0.021, 0.009, 0.006, 0.004);
        oval(wrist, opts.metal ?? c.graphite, 0.007, 0.001, 0.020, 0.005, 0.005, 0.003);
      } else {
        oval(wrist, c.graphite, 0.016, 0.002, 0.008, 0.006, 0.013, 0.012);
      }
    } else {
      // Bare trail wrist tapers smoothly without any bulbous sphere.
      oval(wrist, m, 0.004, 0, 0, 0.022, 0.023, 0.023);
    }

    wrists.push(
      wrist.position.clone().multiplyScalar(handScale).applyEuler(hand.rotation).add(hand.position),
    );
  }
  return wrists;
}

export function equipment(root: Group, c: Colors, opts: GripHandsOptions = {}) {
  const pivot = part(root);
  // A single handle frame owns both hands, the tapered grip, shaft and hosel.
  const handle = part(pivot);
  const reach = 0.53,
    drop = 0.784;
  handle.rotation.x = -Math.atan2(reach, drop);
  const length = Math.hypot(reach, drop);
  loft(
    handle,
    c.steel,
    [
      [-length, 0.0068, 0.0068],
      [-0.125, 0.0096, 0.0096],
    ],
    12,
  );
  loft(
    handle,
    c.graphite,
    [
      [-0.71, 0.0078, 0.0078],
      [-0.135, 0.0108, 0.0108],
    ],
    12,
  );
  // Grip shortened slightly at the butt end so lead glove sits realistically ~1.5 cm from top.
  loft(
    handle,
    c.rubber,
    [
      [-0.172, 0.0142, 0.0142],
      [-0.080, 0.0168, 0.0168],
      [0.092, 0.0188, 0.0188],
      [0.106, 0.0202, 0.0202],
      [0.111, 0.0175, 0.0175],
    ],
    16,
  );
  for (const y of [-0.165, -0.155, 0.096])
    loft(
      handle,
      c.cap,
      [
        [y, 0.0195, 0.0195],
        [y + 0.0045, 0.0195, 0.0195],
      ],
      16,
    );
  // Chrome ferrule above hosel.
  loft(
    handle,
    c.rubber,
    [
      [-length - 0.009, 0.0135, 0.0135],
      [-length + 0.052, 0.0105, 0.0105],
    ],
    12,
  );
  loft(
    handle,
    c.steel,
    [
      [-length + 0.048, 0.0108, 0.0108],
      [-length + 0.057, 0.0104, 0.0104],
    ],
    12,
  );
  const wrists = gripHands(handle, c, { ...opts, metal: c.steel, accent: c.cap }).map((w) =>
    w.applyEuler(handle.rotation),
  );
  const heads = part(handle, 0, -length);
  heads.rotation.x = -handle.rotation.x;
  const wood = part(heads),
    iron = part(heads),
    putter = part(heads);
  // Local +X is downrange. All three faces share the same contact plane.
  loft(wood, c.graphite, [
    [-0.037, 0.044, 0.054, 0.054, -0.032],
    [-0.027, 0.058, 0.071, 0.054, -0.031],
    [0.007, 0.065, 0.078, 0.054, -0.035],
    [0.032, 0.053, 0.068, 0.054, -0.033],
    [0.043, 0.031, 0.04, 0.054, -0.029],
  ]);
  oval(wood, c.steel, 0.023, 0, 0.054, 0.012, 0.034, 0.069);
  line(wood, c.cap, 0.003, [-0.086, 0.018, 0.009], [-0.095, 0.015, 0.054], [-0.084, 0.018, 0.102]);
  line(wood, c.white, 0.003, [-0.047, 0.043, 0.054], [-0.013, 0.041, 0.054]);
  loft(iron, c.steel, [
    [-0.036, 0.022, 0.069, 0.054, 0.009],
    [-0.029, 0.026, 0.076, 0.054, 0.009],
    [0.025, 0.012, 0.073, 0.054, -0.005],
    [0.032, 0.009, 0.063, 0.054, -0.009],
  ]);
  oval(iron, c.graphite, -0.017, -0.004, 0.058, 0.009, 0.019, 0.055);
  oval(iron, c.cap, -0.026, -0.004, 0.058, 0.002, 0.006, 0.02);
  loft(putter, c.graphite, [
    [-0.035, 0.029, 0.083, 0.054],
    [-0.027, 0.032, 0.089, 0.054],
    [0.009, 0.032, 0.089, 0.054],
    [0.014, 0.028, 0.083, 0.054],
  ]);
  oval(putter, c.steel, 0.029, -0.011, 0.054, 0.006, 0.025, 0.088);
  line(putter, c.white, 0.003, [-0.024, 0.015, 0.054], [0.025, 0.015, 0.054]);
  for (const head of [iron, wood]) {
    for (let i = -2; i <= 2; i++) {
      const x = head === iron ? 0.026 - i * 0.004 : 0.035;
      line(head, c.graphite, 0.0013, [x, i * 0.008, 0.018], [x, i * 0.008, 0.09]);
    }
  }
  return { pivot, wrists, wood, iron, putter, heads };
}
