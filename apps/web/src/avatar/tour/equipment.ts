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

  // One continuous skin surface. Negative distances follow the upper arm from
  // the elbow, positive distances the forearm. Rotate rings through the bend.
  const rings = [
    [1, 0.029, 1], [0.83, 0.032, 1], [0.57, 0.039, 1], [0.36, 0.046, 1],
    [0.23, 0.048, 1], [0.14, 0.047, 0.89], [0.07, 0.045, 0.72],
    [0, 0.044, 0.5], [-0.07, 0.044, 0.28], [-0.14, 0.045, 0.11],
    [-0.23, 0.048, 0], [-0.37, 0.053, 0], [-0.5, 0.055, 0],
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
  oval(palm, c.skin, 0.027, 0, 0, 0.052, 0.025, 0.041);
  for (let i = 0; i < 4; i++)
    oval(palm, c.skin, 0.079 - 0.004 * Math.abs(i - 1), 0, (i - 1.5) * 0.019, 0.044, 0.012, 0.011);
  oval(palm, c.skin, 0.038, -0.012, 0.043, 0.039, 0.014, 0.015).rotation.z = -0.42;
  return { bend, palm };
}

// Local -Y runs down the shaft. Left glove high, right little finger resting
// over the gap between the left index and middle fingers (overlap grip).
export function gripHands(handle: Group, c: Record<'skin' | 'glove' | 'graphite', Mat>) {
  const wrists: Vector3[] = [];
  for (const s of [1, -1]) {
    const lead = s === 1;
    const m = lead ? c.glove : c.skin;
    const hand = part(handle, 0, lead ? 0.039 : -0.035);
    hand.rotation.y = lead ? -0.36 : 0.48;
    loft(hand, m, [
      [-0.047, 0.008, 0.016, 0.004, s * 0.031],
      [-0.034, 0.017, 0.031, 0.001, s * 0.032],
      [-0.012, 0.021, 0.038, -0.003, s * 0.035],
      [0.016, 0.024, 0.039, -0.008, s * 0.038],
      [0.032, 0.025, 0.034, -0.015, s * 0.041],
      [0.045, 0.018, 0.022, -0.021, s * 0.043],
      [0.049, 0.006, 0.008, -0.021, s * 0.043],
    ], 16);
    for (let i = 0; i < 4; i++) {
      const overlap = !lead && i === 0;
      const y = 0.028 - i * 0.019;
      const radius = i === 0 ? 0.009 : 0.0105;
      const curl = overlap ? 0.044 : 0.028;
      const tipY = y + (overlap ? 0.02 : i === 3 ? -0.012 : -0.004);
      line(hand, m, radius,
        [s * 0.039, y, -0.012],
        [s * 0.028, y, -curl * 0.87],
        [s * 0.003, (y + tipY) / 2, -curl],
        [-s * 0.019, tipY, -curl * 0.77],
        [-s * 0.026, tipY, -0.004]);
      oval(hand, m, -s * 0.026, tipY, -0.004, radius, radius, radius);
    }
    // The lower palm cups the lead thumb. The trail thumb crosses the grip diagonally.
    oval(hand, m, s * 0.027, 0.004, 0.022, 0.021, 0.036, 0.021).rotation.z = -s * 0.42;
    const tip = lead ? 0.005 : -0.006;
    const end = lead ? -0.051 : -0.058;
    line(hand, m, 0.014, [s * 0.038, 0.014, 0.012], [s * 0.026, -0.01, 0.032],
      [s * 0.01, -0.032, 0.032], [tip, end, 0.03]);
    oval(hand, m, tip, end, 0.03, 0.013, 0.015, 0.013);
    const wrist = part(hand, s * 0.048, 0.023, -0.031);
    oval(wrist, m, 0, 0, 0, 0.032, 0.033, 0.033);
    if (lead) oval(wrist, c.graphite, 0.028, 0.004, 0, 0.005, 0.012, 0.011);
    wrists.push(wrist.position.clone().applyEuler(hand.rotation).add(hand.position));
  }
  return wrists;
}

export function equipment(root: Group, c: Colors) {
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
      [-length, 0.007, 0.007],
      [-0.101, 0.01, 0.01],
    ],
    12,
  );
  loft(
    handle,
    c.graphite,
    [
      [-0.71, 0.008, 0.008],
      [-0.11, 0.011, 0.011],
    ],
    12,
  );
  loft(
    handle,
    c.rubber,
    [
      [-0.148, 0.015, 0.015],
      [0.123, 0.019, 0.019],
      [0.136, 0.021, 0.021],
    ],
    16,
  );
  for (const y of [-0.141, -0.131, 0.123])
    loft(
      handle,
      c.cap,
      [
        [y, 0.02, 0.02],
        [y + 0.005, 0.02, 0.02],
      ],
      16,
    );
  loft(
    handle,
    c.rubber,
    [
      [-length - 0.009, 0.014, 0.014],
      [-length + 0.055, 0.011, 0.011],
    ],
    12,
  );
  const wrists = gripHands(handle, c).map(w => w.applyEuler(handle.rotation));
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
