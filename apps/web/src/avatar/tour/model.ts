import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Point = [number, number, number];
type Ring = [height: number, widthRadius: number, depthRadius: number, forward?: number, lateral?: number];
export type Mat = MeshStandardMaterial | import('three').MeshLambertMaterial;
export function part(parent: Group, x = 0, y = 0, z = 0) {
  const g = new Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
function mesh(g: Group, m: Mat, geo: BufferGeometry) {
  const obj = new Mesh(geo, m);
  obj.castShadow = true;
  g.add(obj);
  return obj;
}
export function oval(g: Group, m: Mat, x: number, y: number, z: number, a: number, b: number, c: number) {
  const large = a > 0.08;
  const scale = m.userData.quality === 'tv' ? 0.5 : m.userData.quality === 'medium' ? 0.75 : 1;
  const obj = mesh(g, m, new SphereGeometry(1, (large ? 32 : 16) * scale, Math.round((large ? 20 : 10) * scale)));
  obj.scale.set(a, b, c);
  obj.position.set(x, y, z);
  return obj;
}
export function line(g: Group, m: Mat, r: number, ...points: Point[]) {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
  const detail = m.userData.quality === 'tv' ? 1 : m.userData.quality === 'medium' ? 2 : 3;
  return mesh(g, m, new TubeGeometry(curve, points.length * detail, r, detail + 4, false));
}
// Continuous elliptical sections allow offset knees, cheeks and shoe toes.
export function loft(g: Group, m: Mat, rings: Ring[], n = 24) {
  // The animated forearm uses an explicit 16-vertex ring.
  if (n > 16) n = Math.min(n, m.userData.quality === 'tv' ? 16 : m.userData.quality === 'medium' ? 22 : n);
  const coords: number[] = [],
    indices: number[] = [];
  rings.forEach(([y, a, b, z = 0, x = 0], j) => {
    for (let i = 0; i < n; i++) {
      const angle = (i * 2 * Math.PI) / n;
      coords.push(x + a * Math.sin(angle), y, z + b * Math.cos(angle));
      const k = j * n + i,
        l = j * n + ((i + 1) % n);
      if (j) indices.push(k - n, l - n, k, k, l - n, l);
    }
  });
  const end = coords.length / 3 - n;
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(coords, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return mesh(g, m, geo);
}
// Batch rigid details while preserving independently moving joints and fabric colors.
export function batch(g: Group) {
  const sets = new Map<Mat, Mesh[]>();
  for (const child of g.children) {
    if (child instanceof Group) batch(child);
    if (!(child instanceof Mesh)) continue;
    if (!sets.has(child.material)) sets.set(child.material, []);
    sets.get(child.material)!.push(child);
  }
  for (const [m, items] of sets) {
    if (items.length < 2) continue;
    const geos = items.map((o) => {
      o.updateMatrix();
      o.geometry.applyMatrix4(o.matrix);
      o.geometry.deleteAttribute('uv');
      g.remove(o);
      return o.geometry;
    });
    mesh(g, m, mergeGeometries(geos));
    geos.forEach((geo) => geo.dispose());
  }
}
function paint(color: string, metalness = 0, roughness = 0.68) {
  return new MeshStandardMaterial({ color, metalness, roughness });
}
export function palette() {
  return {
    skin: paint('#ffc394'),
    rose: paint('#da805e'),
    hair: paint('#412622'),
    dark: paint('#21171a'),
    shoes: paint('#fffaf4'),
    glove: paint('#fffaf4'),
    seam: paint('#148683'),
    white: paint('#fffaf4'),
    iris: paint('#75452e'),
    cap: paint('#ff7022'),
    trim: paint('#b63f14'),
    polo: paint('#26bfbd'),
    body: paint('#f5faff'),
    pants: paint('#334869'),
    belt: paint('#172338'),
    steel: paint('#dce6ee', 0.42, 0.24),
    graphite: paint('#23334a', 0.28, 0.32),
    rubber: paint('#121b28'),
  };
}
export type Colors = ReturnType<typeof palette>;

function face(h: Group, c: Colors) {
  loft(
    h,
    c.skin,
    [
      [-0.174, 0.029, 0.045, 0.04],
      [-0.165, 0.079, 0.095, 0.03],
      [-0.14, 0.115, 0.126, 0.017],
      [-0.104, 0.14, 0.146, 0.008],
      [-0.05, 0.154, 0.158],
      [0.03, 0.161, 0.163],
      [0.12, 0.14, 0.14],
      [0.16, 0.09, 0.09],
    ],
    40,
  );
  oval(h, c.hair, 0, 0.026, -0.036, 0.17, 0.176, 0.16);
  for (const s of [-1, 1]) {
    oval(h, c.skin, s * 0.157, -0.04, 0, 0.036, 0.053, 0.031);
    oval(h, c.rose, s * 0.17, -0.039, 0.021, 0.015, 0.029, 0.009);
    oval(h, c.hair, s * 0.151, 0.02, 0.026, 0.019, 0.075, 0.061).rotation.x = 0.25;
    const eye = part(h, s * 0.068, -0.024, 0.141);
    eye.rotation.y = s * 0.405;
    oval(eye, c.hair, 0, 0.005, 0, 0.037, 0.046, 0.014);
    oval(eye, c.white, 0, 0, 0.002, 0.036, 0.043, 0.015);
    oval(eye, c.iris, -s * 0.003, 0.001, 0.012, 0.023, 0.034, 0.009);
    oval(eye, c.dark, -s * 0.003, 0.004, 0.016, 0.018, 0.028, 0.007);
    oval(eye, c.white, -0.009, 0.017, 0.023, 0.006, 0.007, 0.003);
    oval(eye, c.white, 0.007, -0.009, 0.023, 0.0025, 0.0025, 0.001);
    line(eye, c.hair, 0.006, [-s * 0.037, 0.061, 0.007], [0, 0.071, 0.009], [s * 0.036, 0.061, -0.002]);
  }
  oval(h, c.skin, 0, -0.071, 0.153, 0.016, 0.014, 0.017);
  line(h, c.hair, 0.0026, [-0.041, -0.108, 0.15], [0, -0.116, 0.153], [0.041, -0.108, 0.15]);
  loft(
    h,
    c.cap,
    [
      [0.072, 0.18, 0.194, -0.009],
      [0.076, 0.184, 0.198, -0.009],
      [0.142, 0.177, 0.19, -0.01],
      [0.188, 0.16, 0.173, -0.012],
      [0.222, 0.129, 0.144, -0.015],
      [0.248, 0.081, 0.099, -0.016],
      [0.26, 0.033, 0.045, -0.016],
    ],
    40,
  );
  oval(h, c.cap, 0, 0.26, -0.016, 0.023, 0.012, 0.023);
  for (let i = 0; i < 6 && c.trim.userData.quality === 'high'; i++) {
    const a = (i * Math.PI) / 3;
    const seam = part(h, 0, 0, -0.01);
    seam.rotation.y = a;
    seam.scale.z = 1 - 0.08 * Math.sin(a) ** 2;
    line(
      seam,
      c.trim,
      0.0016,
      [0, 0.072, 0.197],
      [0, 0.141, 0.19],
      [0, 0.188, 0.172],
      [0, 0.223, 0.142],
      [0, 0.249, 0.096],
      [0, 0.26, 0.018],
    );
  }
  // Cambered visor with a contrasting bound edge.
  for (let i = 0; i < 2; i++) {
    const brim = oval(h, i ? c.cap : c.trim, 0, 0.094 + i * 0.005, 0.15, 0.17, 0.009, 0.139);
    const p = brim.geometry.attributes.position;
    for (let j = 0; j < p.count; j++) p.setY(j, p.getY(j) - 4.5 * p.getX(j) ** 2 - 1.6 * p.getZ(j));
    brim.geometry.computeVertexNormals();
  }
}

export function dress(root: Group, torso: Group, head: Group, c: Colors) {
  const long = part(root),
    short = part(root);
  loft(root, c.pants, [
    [0.775, 0.069, 0.069],
    [0.828, 0.16, 0.118],
    [0.9, 0.17, 0.126],
    [0.944, 0.161, 0.116],
  ]);
  loft(root, c.belt, [
    [0.905, 0.172, 0.129],
    [0.947, 0.165, 0.122],
  ]);
  oval(root, c.steel, 0, 0.925, 0.126, 0.039, 0.022, 0.006);
  for (const s of [-1, 1]) {
    const x = s * 0.175;
    loft(
      root,
      c.pants,
      [
        [0.901, 0.01, 0.01, 0.105, s * 0.103],
        [0.949, 0.01, 0.01, 0.099, s * 0.103],
      ],
      10,
    );
    line(
      root,
      c.belt,
      0.0018,
      [s * 0.123, 0.899, 0.085],
      [s * 0.14, 0.869, 0.097],
      [s * 0.165, 0.821, 0.056],
    );
    for (const g of [long, short]) {
      const thigh = part(g, x);
      loft(thigh, c.pants, [
        ...(g === long
          ? ([
              [0.083, 0.073, 0.082, 0.045],
              [0.114, 0.078, 0.084, 0.044],
              [0.14, 0.071, 0.074, 0.044],
              [0.32, 0.074, 0.08, 0.066, -s * 0.016],
              [0.446, 0.078, 0.085, 0.116, -s * 0.033],
              [0.485, 0.081, 0.088, 0.12, -s * 0.038],
            ] as Ring[])
          : []),
        [0.512, 0.087, 0.094, 0.112, -s * 0.04],
        [0.535, 0.088, 0.095, 0.104, -s * 0.045],
        [0.71, 0.095, 0.108, 0.041, -s * 0.073],
        [0.832, 0.093, 0.119, 0, -s * 0.091],
        [0.907, 0.082, 0.107, 0, -s * 0.094],
      ]);
    }
    const leg = part(short, x);
    loft(leg, c.skin, [
      [0.09, 0.038, 0.045, 0.044],
      [0.19, 0.042, 0.05, 0.044],
      [0.295, 0.058, 0.068, 0.056, -s * 0.012],
      [0.359, 0.055, 0.062, 0.083, -s * 0.024],
      [0.441, 0.055, 0.06, 0.12, -s * 0.034],
      [0.487, 0.06, 0.066, 0.125, -s * 0.038],
      [0.56, 0.068, 0.073, 0.088, -s * 0.05],
    ]);
    loft(leg, c.white, [
      [0.065, 0.047, 0.05, 0.044],
      [0.161, 0.046, 0.055, 0.044],
      [0.171, 0.048, 0.056, 0.044],
    ]);
    const shoe = part(root, x, 0, 0.05);
    shoe.rotation.y = s * 0.16;
    loft(shoe, c.cap, [
      [0, 0.064, 0.133, 0.046],
      [0.013, 0.071, 0.142, 0.046],
      [0.024, 0.071, 0.142, 0.046],
    ]);
    loft(shoe, c.shoes, [
      [0.02, 0.072, 0.144, 0.046],
      [0.045, 0.072, 0.144, 0.046],
      [0.069, 0.068, 0.134, 0.042],
      [0.083, 0.063, 0.113, 0.029],
      [0.112, 0.055, 0.073, -0.005],
      [0.118, 0.05, 0.067, -0.007],
    ]);
    for (const t of [-1, 1])
      line(shoe, c.cap, 0.008, [t * 0.07, 0.04, 0.064], [t * 0.065, 0.067, 0.041], [t * 0.056, 0.093, 0.008]);
    for (let j = 0; j < 3; j++)
      line(
        shoe,
        c.steel,
        0.004,
        [-0.028, 0.105 - j * 0.007, 0.061 + j * 0.021],
        [0, 0.115 - j * 0.008, 0.061 + j * 0.021],
        [0.028, 0.105 - j * 0.007, 0.061 + j * 0.021],
      );
  }
  const shirt = loft(torso, c.body, [
    [0.001, 0.158, 0.117],
    [0.014, 0.17, 0.13],
    [0.044, 0.18, 0.137],
    [0.115, 0.163, 0.124],
    [0.201, 0.164, 0.122],
    [0.264, 0.173, 0.13],
  ]);
  loft(torso, c.polo, [
    [0.263, 0.173, 0.13],
    [0.35, 0.188, 0.136],
    [0.397, 0.192, 0.128],
    [0.43, 0.166, 0.11],
    [0.459, 0.085, 0.082],
  ]);
  loft(torso, c.skin, [
    [0.422, 0.063, 0.068],
    [0.58, 0.061, 0.064],
  ]);
  loft(torso, c.polo, [
    [0.427, 0.104, 0.104],
    [0.478, 0.078, 0.083],
  ]);
  for (const s of [-1, 1]) {
    const collar = loft(torso, c.polo, [
      [0.375, 0.003, 0.006, 0.136, s * 0.071],
      [0.419, 0.046, 0.017, 0.117, s * 0.052],
      [0.468, 0.028, 0.02, 0.081, s * 0.058],
    ]);
    collar.rotation.x = 0.01;
    line(
      torso,
      c.seam,
      0.002,
      [s * 0.007, 0.419, 0.138],
      [s * 0.071, 0.375, 0.145],
      [s * 0.097, 0.422, 0.116],
      [s * 0.08, 0.464, 0.089],
    );
    oval(torso, c.white, 0, 0.36 + s * 0.017, 0.136, 0.007, 0.007, 0.004);
  }
  line(
    torso,
    c.seam,
    0.0018,
    [0.046, 0.298, 0.128],
    [0.046, 0.241, 0.124],
    [0.08, 0.222, 0.111],
    [0.113, 0.241, 0.097],
    [0.113, 0.298, 0.106],
    [0.046, 0.298, 0.128],
  );
  face(head, c);
  return { long, short, shirt, rest: shirt.geometry.attributes.position.clone() };
}
