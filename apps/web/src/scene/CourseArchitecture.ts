import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Bake solid colours and local transforms into a single draw per static prop.
export class PaintedParts {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, color: string, x: number, y: number, z: number): void {
    const geom = g.index ? g.toNonIndexed() : g;
    if (geom !== g) g.dispose();
    geom.translate(x, y, z);
    const count = geom.attributes.position.count;
    const rgb = new THREE.Color(color);
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) rgb.toArray(data, i * 3);
    geom.setAttribute('color', new THREE.BufferAttribute(data, 3));
    this.parts.push(geom);
  }

  box(color: string, x: number, y: number, z: number, w: number, h: number, d: number): void {
    this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z);
  }

  geometry(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.parts);
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    return merged;
  }

  mesh(tv: boolean): THREE.Mesh {
    const mat = tv ? new THREE.MeshLambertMaterial({ vertexColors: true })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    const mesh = new THREE.Mesh(this.geometry(), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = !tv;
    return mesh;
  }
}

// Track faces local +Z. Opaque panes give the glazed gallery depth without transparent overdraw.
export function dortmundGrandstand(tv: boolean, sunset: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const stone = '#e9ddc4', trim = '#fff4db', slate = '#35383b', frame = '#263d3b';
  const panes = sunset ? ['#6c7774', '#928f7e', '#b6aaa0', '#dfc6a0']
    : ['#435e61', '#608184', '#86a4a8', '#b0c5c6'];
  b.box(stone, -4, 4.65, -1, 52, 11.7, 12);
  b.box(frame, -4, 5.85, 5.7, 52, 9.5, 1.6);
  const bays = tv ? 13 : 17;
  const width = 52 / bays;
  for (let i = 0; i < bays; i++) {
    const x = -30 + (i + 0.5) * width;
    for (let row = 0; row < 3; row++) {
      const color = panes[row + ((i * 7 + row) % 5 < 2 ? 1 : 0)];
      b.box(color, x, 3.1 + row * 2.92, 6.53, width - 0.19, 2.74, 0.16);
    }
    if (!tv) b.box(frame, x, 6, 6.66, 0.085, 8.86, 0.14);
  }
  b.box(slate, -4, 10.83, 0.45, 54, 0.55, 16.4);
  b.box(frame, -2, 11.66, -1, 46, 1.14, 11.4);
  b.box(slate, -2, 12.35, -1, 47, 0.26, 12);
  b.box(trim, -2, 12.97, 4.76, 46, 0.1, 0.12);
  for (let x = -25; x <= 21; x += 2) b.box(frame, x, 12.7, 4.76, 0.09, 0.65, 0.09);
  for (let i = 0; i < 4; i++) b.box(i % 2 ? '#a59f91' : '#c1baab', -4, 0.2 - i * 0.36, 7 + i, 52, 2.3, 1.06);

  // End tower, recessed windows, projecting cornices and two pitches of the hipped roof.
  b.box(stone, 26, 5.5, 0, 9, 14, 14);
  b.box(trim, 26, 12.47, 0, 9.75, 0.55, 14.7);
  b.box(stone, 26, 15, 2.4, 8, 4.7, 8);
  for (const x of [23.65, 26, 28.35]) {
    b.box(panes[0], x, 7, 7.07, 1.32, 8.5, 0.22);
    b.box(trim, x, 7.6, 7.23, 1.5, 0.34, 0.22);
    b.box(panes[1], x, 15.06, 6.46, 1.26, 2.85, 0.2);
    b.box(panes[1], 30.05, 15.06, x - 23.6, 0.2, 2.85, 1.26);
  }
  b.box(trim, 26, 17.34, 2.4, 8.65, 0.4, 8.65);
  b.add(new THREE.CylinderGeometry(5.2, 6.7, 1.65, 4).rotateY(Math.PI / 4), slate, 26, 18.33, 2.4);
  b.add(new THREE.ConeGeometry(5.45, 3, 4).rotateY(Math.PI / 4), '#282a2d', 26, 20.65, 2.4);
  b.box(slate, 26, 23.35, 2.4, 0.11, 3, 0.11);
  for (const x of [-27, -12, 3, 18]) {
    b.box('#919999', x, 7.1, 10.8, 0.17, 15.4, 0.17);
    b.box(slate, x, 14.8, 10.8, 3.15, 1.08, 0.6);
    for (const dx of [-1, 0, 1]) b.box('#fff2cd', x + dx, 14.8, 11.13, 0.81, 0.72, 0.14);
  }
  return b.mesh(tv);
}

/** Wooden coastal pier (e.g. Stillwater Cove) merged into a single draw call. */
export function coastalPier(
  points: ReadonlyArray<{ x: number; z: number }>,
  seaLevelY: number,
  tv: boolean
): THREE.Group {
  const group = new THREE.Group();
  const b = new PaintedParts();
  const deckCol = '#9b8362';
  const beamCol = '#6f583e';
  const pilingCol = '#4f463c';
  const railCol = '#ebe6d8';
  const deckY = seaLevelY + 2.6;
  const deckW = 4.6;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const c = points[i + 1];
    const dx = c.x - a.x;
    const dz = c.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const yaw = Math.atan2(dx, dz);
    const nx = -dz / len;
    const nz = dx / len;
    const mx = (a.x + c.x) * 0.5;
    const mz = (a.z + c.z) * 0.5;

    const seg = new PaintedParts();
    // Deck & underside stringers
    seg.box(deckCol, 0, deckY, 0, deckW, 0.34, len);
    seg.box(beamCol, -deckW * 0.42, deckY - 0.32, 0, 0.35, 0.35, len);
    seg.box(beamCol, deckW * 0.42, deckY - 0.32, 0, 0.35, 0.35, len);
    // Side railings
    seg.box(railCol, -deckW * 0.46, deckY + 0.92, 0, 0.14, 0.14, len);
    seg.box(railCol, deckW * 0.46, deckY + 0.92, 0, 0.14, 0.14, len);
    seg.box(railCol, -deckW * 0.46, deckY + 0.48, 0, 0.1, 0.1, len);
    seg.box(railCol, deckW * 0.46, deckY + 0.48, 0, 0.1, 0.1, len);

    const step = tv ? 10 : 6;
    const count = Math.max(2, Math.round(len / step));
    for (let k = 0; k <= count; k++) {
      const z = -len * 0.5 + (k / count) * len;
      for (const s of [-1, 1]) {
        const px = s * (deckW * 0.44);
        seg.box(pilingCol, px, seaLevelY + 0.6, z, 0.42, 4.6, 0.42);
        seg.box(railCol, s * (deckW * 0.46), deckY + 0.5, z, 0.16, 1.0, 0.16);
      }
      seg.box(beamCol, 0, deckY - 0.45, z, deckW + 0.2, 0.35, 0.35);
    }
    const mesh = seg.mesh(tv);
    mesh.position.set(mx, 0, mz);
    mesh.rotation.y = yaw;
    group.add(mesh);
    void nx;
    void nz;
  }

  // Pier-end T-head landing platform
  const tip = points[points.length - 1];
  if (tip) {
    b.box(deckCol, tip.x, deckY, tip.z, 11, 0.38, 7);
    b.box(railCol, tip.x, deckY + 0.95, tip.z + 3.3, 11, 0.14, 0.14);
    for (const dx of [-4.8, 0, 4.8]) {
      b.box(pilingCol, tip.x + dx, seaLevelY + 0.6, tip.z + 2.8, 0.48, 4.6, 0.48);
      b.box(pilingCol, tip.x + dx, seaLevelY + 0.6, tip.z - 2.8, 0.48, 4.6, 0.48);
    }
    group.add(b.mesh(tv));
  }
  return group;
}

/** Offshore Monterey granite sea stack (e.g. Pescadero Rocks) with whitewater foam ring. */
export function coastalSeaRock(
  radius: number,
  height: number,
  seed: number,
  seaLevelY: number,
  tv: boolean
): THREE.Group {
  const group = new THREE.Group();
  const b = new PaintedParts();
  let s = Math.floor(seed * 9973 + 101) >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  const lobes = tv ? 4 : 6;
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + rnd() * 0.5;
    const dist = i === 0 ? 0 : radius * (0.28 + rnd() * 0.36);
    const rx = radius * (i === 0 ? 0.72 : 0.36 + rnd() * 0.25);
    const ry = height * (i === 0 ? 0.85 : 0.45 + rnd() * 0.35);
    const rz = radius * (i === 0 ? 0.65 : 0.34 + rnd() * 0.24);
    const rock = new THREE.DodecahedronGeometry(1, tv ? 0 : 1);
    rock.scale(rx, ry, rz);
    const col = i === 0 ? '#6e6a61' : i % 2 === 0 ? '#4e4d49' : '#80796c';
    b.add(rock, col, Math.cos(a) * dist, seaLevelY + ry * 0.42 - 0.8, Math.sin(a) * dist);
  }
  const mesh = b.mesh(tv);
  mesh.castShadow = !tv;
  mesh.receiveShadow = !tv;
  group.add(mesh);

  // Soft radial-faded whitewater surf collar around sea level (no hard ring edge)
  const foamGeo = new THREE.PlaneGeometry(radius * 3.4, radius * 3.4);
  foamGeo.rotateX(-Math.PI / 2);
  const foamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color('#eef7fa') }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        float a = atan(vUv.y, vUv.x);
        float wave = 0.08 * sin(a * 7.0) + 0.05 * cos(a * 11.0 + 1.2);
        float inner = smoothstep(0.28, 0.42 + wave, r);
        float outer = 1.0 - smoothstep(0.46 + wave, 0.92, r);
        float ring = inner * outer * (0.62 + 0.28 * sin(r * 28.0 + a * 3.0));
        if (ring < 0.02) discard;
        gl_FragColor = vec4(uColor, clamp(ring, 0.0, 0.72));
      }
    `
  });
  const foam = new THREE.Mesh(foamGeo, foamMat);
  foam.position.y = seaLevelY + 0.09;
  group.add(foam);
  return group;
}

/** Mediterranean / Pebble Beach coastal villa with warm stucco & terracotta clay roof. */
export function coastalVilla(w: number, d: number, h: number, tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const stucco = '#efe5d2';
  const trim = '#d9ccb2';
  const terracotta = '#a85a3a';
  const windowCol = '#3b4e5a';
  const frameCol = '#5c4938';

  b.box(stucco, 0, h * 0.5, 0, w, h, d);
  b.box(trim, 0, h + 0.16, 0, w + 0.8, 0.35, d + 0.8);
  const roof = new THREE.ConeGeometry(Math.min(w, d) * 0.78, Math.min(4.2, h * 0.55), 4);
  roof.rotateY(Math.PI / 4);
  roof.scale(w >= d ? (w / Math.max(1, d)) * 0.92 : 1.0, 1.0, d > w ? (d / Math.max(1, w)) * 0.92 : 1.0);
  b.add(roof, terracotta, 0, h + Math.min(4.2, h * 0.55) * 0.5 + 0.18, 0);

  if (!tv) {
    for (const side of [-1, 1]) {
      const bays = Math.max(2, Math.round(w / 5.5));
      for (let i = 0; i < bays; i++) {
        const wx = (i / Math.max(1, bays - 1) - 0.5) * (w * 0.65);
        b.box(windowCol, wx, h * 0.56, side * (d * 0.5 + 0.06), 1.8, 2.0, 0.16);
        b.box(frameCol, wx, h * 0.56 - 1.05, side * (d * 0.5 + 0.12), 2.1, 0.18, 0.24);
      }
    }
  }
  return b.mesh(tv);
}

/** Unit-scaled coastal villa geometry for batched InstancedMesh rendering (1 draw call for 100+ houses). */
export function buildCoastalVillaBatch(
  villas: ReadonlyArray<{ x: number; y: number; z: number; yaw: number; w: number; d: number; h: number }>,
  tv: boolean
): THREE.InstancedMesh {
  const b = new PaintedParts();
  b.box('#efe5d2', 0, 0.5, 0, 1.0, 1.0, 1.0);
  b.box('#d9ccb2', 0, 1.03, 0, 1.06, 0.06, 1.06);
  const roof = new THREE.ConeGeometry(0.76, 0.52, 4);
  roof.rotateY(Math.PI / 4);
  b.add(roof, '#a85a3a', 0, 1.31, 0);
  if (!tv) {
    for (const side of [-1, 1]) {
      for (const wx of [-0.28, 0, 0.28]) {
        b.box('#3b4e5a', wx, 0.56, side * 0.51, 0.15, 0.30, 0.03);
      }
    }
  }
  const geo = b.geometry();
  const mat = tv
    ? new THREE.MeshLambertMaterial({ vertexColors: true })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  const mesh = new THREE.InstancedMesh(geo, mat, villas.length);
  mesh.castShadow = !tv;
  mesh.receiveShadow = !tv;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const palette = [0xffffff, 0xf7eee0, 0xf0e6d8, 0xe8dfd0, 0xfaf3e8];
  villas.forEach((v, i) => {
    dummy.position.set(v.x, v.y - 0.5, v.z);
    dummy.rotation.set(0, v.yaw, 0);
    dummy.scale.set(v.w, v.h, v.d);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, tint.setHex(palette[i % palette.length]));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Pebble Beach Tennis Club hard court with crisp white lines (1 draw call). */
export function buildTennisCourtsBatch(
  courts: ReadonlyArray<{ x: number; y: number; z: number; yaw: number; w: number; d: number }>,
  tv: boolean
): THREE.InstancedMesh {
  const b = new PaintedParts();
  b.box('#4d6b56', 0, 0.06, 0, 1.0, 0.12, 1.0); // Outer apron
  b.box('#356782', 0, 0.13, 0, 0.62, 0.04, 0.72); // Inner court blue
  b.box('#f2f4f0', 0, 0.16, 0, 0.64, 0.02, 0.025); // Center net line
  const geo = b.geometry();
  const mat = tv
    ? new THREE.MeshLambertMaterial({ vertexColors: true })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  const mesh = new THREE.InstancedMesh(geo, mat, courts.length);
  mesh.receiveShadow = !tv;
  const dummy = new THREE.Object3D();
  courts.forEach((c, i) => {
    dummy.position.set(c.x, c.y + 0.02, c.z);
    dummy.rotation.set(0, c.yaw, 0);
    dummy.scale.set(c.w, 1, c.d);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Iconic octagonal/round wooden Marine Golf Club Sylt clubhouse (reference_image3.jpg):
 * warm honey-larch vertical timber facade, standing-seam zinc pyramidal roof,
 * central glazed cupola lantern, white-mullioned bay windows, and Sylt Strandkörbe.
 */
export function syltClubhouse(radius: number, height: number, tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const wood = '#c89b62';
  const woodDark = '#a87d48';
  const zinc = '#77848e';
  const zincLight = '#92a0aa';
  const white = '#f4f2ea';
  const glass = '#4c6776';
  const deck = '#b7976e';
  const strandBlue = '#2c5c8f';

  // Slightly raised timber terrace deck extending outward for Strandkörbe
  b.add(new THREE.CylinderGeometry(radius + 4.4, radius + 5.0, 0.7, tv ? 8 : 12), deck, 0, 0.25, 0);

  // Octagonal timber main body
  const sides = 8;
  b.add(new THREE.CylinderGeometry(radius, radius + 0.2, height, sides), wood, 0, height * 0.5 + 0.3, 0);

  // Standing-seam zinc octagonal roof overhanging slightly
  const roofH = Math.max(3.6, height * 0.88);
  b.add(new THREE.ConeGeometry(radius + 2.4, roofH, sides), zinc, 0, height + roofH * 0.5 + 0.15, 0);

  // Central glazed cupola / lantern with tiny zinc cap
  const cupR = radius * 0.22;
  const cupY = height + roofH - 0.1;
  b.add(new THREE.CylinderGeometry(cupR, cupR * 1.06, 2.3, sides), white, 0, cupY + 0.9, 0);
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    const g = new THREE.BoxGeometry(cupR * 0.92, 1.35, 0.18);
    g.rotateY(-a);
    b.add(g, glass, Math.sin(a) * (cupR * 0.92), cupY + 0.95, Math.cos(a) * (cupR * 0.92));
  }
  b.add(new THREE.ConeGeometry(cupR + 0.75, 1.3, sides), zincLight, 0, cupY + 2.55, 0);

  // White-mullioned bay windows wrapping around the timber walls
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    const dist = radius * 0.93;
    const fx = Math.sin(a) * dist;
    const fz = Math.cos(a) * dist;
    const wFrame = new THREE.BoxGeometry(radius * 0.52, height * 0.68, 0.42);
    wFrame.rotateY(-a);
    b.add(wFrame, white, fx, height * 0.48 + 0.3, fz);

    const wPane = new THREE.BoxGeometry(radius * 0.44, height * 0.58, 0.46);
    wPane.rotateY(-a);
    b.add(wPane, glass, fx, height * 0.48 + 0.3, fz);

    // Subtle timber ridge battens on the zinc roof
    if (!tv) {
      const ba = (i / sides) * Math.PI * 2;
      const rib = new THREE.BoxGeometry(0.18, roofH * 1.08, 0.18);
      rib.rotateX(-Math.atan2(radius + 2.2, roofH));
      rib.rotateY(-ba);
      b.add(rib, zincLight, Math.sin(ba) * ((radius + 1.4) * 0.5), height + roofH * 0.5, Math.cos(ba) * ((radius + 1.4) * 0.5));
      // Subtle vertical post trim
      b.box(woodDark, Math.sin(ba) * (radius + 0.08), height * 0.5 + 0.3, Math.cos(ba) * (radius + 0.08), 0.32, height, 0.32);
    }
  }

  // Iconic blue-and-white striped Sylt Strandkörbe outside the roof overhang on the sunlit north/west terrace
  for (const angDeg of [-155, -135, -115, 165, 145]) {
    const a = THREE.MathUtils.degToRad(angDeg);
    const sx = Math.sin(a) * (radius + 3.15);
    const sz = Math.cos(a) * (radius + 3.15);
    const hood = new THREE.BoxGeometry(1.5, 1.65, 1.1);
    hood.rotateY(-a + Math.PI);
    b.add(hood, white, sx, 1.4, sz);
    const stripe = new THREE.BoxGeometry(1.46, 0.6, 1.14);
    stripe.rotateY(-a + Math.PI);
    b.add(stripe, strandBlue, sx, 1.56, sz);
  }
  return b.mesh(tv);
}

/** Classic timber / dark-roof Sylt golf shelter (Schutzhütte). */
export function syltShelter(tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const timber = '#8f6840';
  const roof = '#4f463c';
  const trim = '#d9ccb2';
  b.box(timber, 0, 1.35, -1.3, 4.6, 2.7, 0.35);
  b.box(timber, -2.15, 1.35, 0, 0.35, 2.7, 2.9);
  b.box(timber, 2.15, 1.35, 0, 0.35, 2.7, 2.9);
  b.box(trim, 0, 0.45, -0.7, 3.8, 0.25, 0.65);
  const rGeo = new THREE.ConeGeometry(3.8, 1.75, 4);
  rGeo.rotateY(Math.PI / 4);
  rGeo.scale(1.18, 1.0, 0.85);
  b.add(rGeo, roof, 0, 3.55, 0);
  return b.mesh(tv);
}

/** Sylt Airport / Fliegerhorsthalle wide-span slate hangar landmark. */
export function syltHangar(w: number, d: number, h: number, tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const wall = '#aeb3b8';
  const roof = '#343a40';
  const door = '#545c64';
  b.box(wall, 0, h * 0.5, 0, w, h, d);
  b.box(door, 0, h * 0.38, d * 0.5 + 0.12, w * 0.84, h * 0.72, 0.28);
  const gable = new THREE.BoxGeometry(w + 1.4, 0.75, d * 0.55);
  gable.rotateX(0.14);
  b.add(gable, roof, 0, h + 0.75, d * 0.24);
  const gableBack = new THREE.BoxGeometry(w + 1.4, 0.75, d * 0.55);
  gableBack.rotateX(-0.14);
  b.add(gableBack, roof, 0, h + 0.75, -d * 0.24);
  return b.mesh(tv);
}

/** Iconic red-and-white striped Sylt coastal lighthouse (Distant North Sea horizon). */
export function syltLighthouse(height: number, radius: number, tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const red = '#b83228';
  const white = '#f4f2ec';
  const iron = '#2c3438';
  const glass = '#fff0b3';
  const bands = 5;
  const bandH = (height * 0.8) / bands;
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands;
    const t1 = (i + 1) / bands;
    const r0 = radius * (1 - t0 * 0.42);
    const r1 = radius * (1 - t1 * 0.42);
    b.add(new THREE.CylinderGeometry(r1, r0, bandH, tv ? 10 : 16), i % 2 === 0 ? white : red, 0, bandH * (i + 0.5), 0);
  }
  const topY = height * 0.8;
  const topR = radius * 0.58;
  b.add(new THREE.CylinderGeometry(topR + 1.1, topR + 0.8, 0.85, 12), iron, 0, topY + 0.4, 0);
  b.add(new THREE.CylinderGeometry(topR * 0.82, topR * 0.82, height * 0.11, 12), glass, 0, topY + 0.85 + height * 0.055, 0);
  b.add(new THREE.ConeGeometry(topR + 0.35, height * 0.11, 12), iron, 0, topY + 0.85 + height * 0.165, 0);
  return b.mesh(tv);
}

/**
 * Iconic Golfclub Morsum auf Sylt clubhouse (impression-03.jpg, impression-google.png, impression-winter.jpeg):
 * traditional whitewashed-brick Friesisches Reetdachhaus with thick curved reed-thatch roof,
 * dark-green dormer windows, white brick chimney, sandstone terrace with large white sun umbrellas,
 * Sylt Strandkörbe, and lush pink/magenta/white hydrangea hedges.
 */
export function morsumClubhouse(tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const white = '#f2efe8';
  const whiteShade = '#e2ddd2';
  const thatch = '#726b5e';
  const thatchLight = '#877f70';
  const thatchRidge = '#4a453c';
  const dormerGreen = '#2e463a';
  const glass = '#2e434e';
  const terrace = '#d7c8ae';
  const umbrella = '#f7f5ee';
  const wood = '#8f7b62';
  const iron = '#2c3135';
  const strandBlue = '#2c5c8f';

  // Sandstone terrace extending on the +Z (course/Wadden Sea) and +X (Hole 18/putting green) sides
  b.box(terrace, 2.0, 0.22, 6.2, 24.5, 0.44, 11.5);
  b.box(whiteShade, 2.0, 0.04, 6.2, 25.0, 0.12, 12.0);

  // Main whitewashed brick Friesenhaus body (20m wide x 10.5m deep x 3.8m eaves)
  b.box(white, 0, 2.1, 0, 20.4, 3.9, 10.6);
  // Subtle L-wing extension matching impression-winter.jpeg
  b.box(white, -7.2, 2.0, 5.2, 6.4, 3.7, 4.8);

  // Lower plinth & dark slate water table
  b.box('#7e8184', 0, 0.22, 0, 20.6, 0.44, 10.8);

  // Windows along front (+Z), back (-Z) and gable ends (+X / -X)
  for (const wx of [-5.8, -1.8, 2.2, 6.2]) {
    // Front terrace large panoramic windows
    const isPanorama = wx === -1.8 || wx === 2.2;
    const ww = isPanorama ? 3.2 : 1.5;
    const wh = isPanorama ? 2.1 : 1.55;
    b.box(white, wx, 1.85, 5.36, ww + 0.24, wh + 0.24, 0.16);
    b.box(glass, wx, 1.85, 5.42, ww, wh, 0.12);
    // Back (-Z) classic 6-pane Friesian windows
    b.box(white, wx, 2.0, -5.36, 1.65, 1.65, 0.16);
    b.box(glass, wx, 2.0, -5.42, 1.38, 1.38, 0.12);
    if (!tv) {
      b.box(white, wx, 2.0, -5.47, 0.08, 1.38, 0.06);
      b.box(white, wx, 2.0, -5.47, 1.38, 0.08, 0.06);
    }
  }
  for (const wz of [-2.8, 0.0, 2.8]) {
    // East gable (+X) facing putting green (impression-03.jpg)
    b.box(white, 10.26, 2.0, wz, 0.16, 1.6, 1.55);
    b.box(glass, 10.32, 2.0, wz, 0.12, 1.35, 1.3);
    if (!tv) {
      b.box(white, 10.37, 2.0, wz, 0.06, 1.35, 0.08);
      b.box(white, 10.37, 2.0, wz, 0.06, 0.08, 1.3);
    }
  }
  // West gable (-X) windows + small dark wrought-iron "A S" monogram accent
  for (const wz of [-2.2, 2.2]) {
    b.box(glass, -10.32, 2.0, wz, 0.12, 1.35, 1.25);
  }
  // Upper gable windows under the hipped ends
  b.box(glass, -10.28, 5.2, 0, 0.14, 1.2, 2.2);
  b.box(glass, 10.28, 5.2, 0, 0.14, 1.2, 2.2);
  if (!tv) {
    b.box(iron, -10.35, 3.85, -1.6, 0.08, 0.72, 0.48);
    b.box(iron, -10.35, 3.85, 1.6, 0.08, 0.72, 0.48);
  }

  // Thick layered Friesisches Reetdach (weathered silver-brown reed thatch with soft hipped overhang)
  const roofMain = new THREE.CylinderGeometry(3.4, 9.6, 4.9, 4);
  roofMain.rotateY(Math.PI / 4);
  roofMain.scale(1.82, 1.0, 0.96);
  b.add(roofMain, thatch, 0, 6.2, 0);
  // Second softer overhang collar for thick plush reed eaves
  const eaves = new THREE.CylinderGeometry(7.2, 10.6, 1.5, 4);
  eaves.rotateY(Math.PI / 4);
  eaves.scale(1.78, 1.0, 0.95);
  b.add(eaves, thatchLight, 0, 4.35, 0);
  // L-wing cross-gable thatch roof
  const wingRoof = new THREE.CylinderGeometry(1.9, 5.2, 3.8, 4);
  wingRoof.rotateY(Math.PI / 4);
  wingRoof.scale(0.95, 1.0, 1.15);
  b.add(wingRoof, thatch, -7.2, 5.4, 5.0);

  // Dark moss-green ridge cap & lightning rod masts
  b.box(thatchRidge, 0, 8.68, 0, 13.8, 0.46, 1.15);
  b.box(thatchRidge, -7.2, 7.3, 4.4, 1.05, 0.36, 5.2);
  for (const rx of [-6.0, 0, 6.0]) {
    b.box(iron, rx, 9.55, 0, 0.08, 1.5, 0.08);
  }

  // White brick chimney with slate cap
  b.box(white, 3.6, 9.4, -1.3, 1.35, 2.3, 1.35);
  b.box(iron, 3.6, 10.62, -1.3, 1.55, 0.24, 1.55);

  // Characteristic dark-green-cheeked dormer windows (Gauben)
  const addDormer = (x: number, y: number, z: number, facingZ: number) => {
    b.box(dormerGreen, x, y, z, 3.2, 1.45, 2.0);
    b.box(thatchRidge, x, y + 0.85, z, 3.55, 0.38, 2.35);
    b.box(white, x, y - 0.02, z + facingZ * 1.02, 2.45, 1.05, 0.14);
    b.box(glass, x, y - 0.02, z + facingZ * 1.08, 2.2, 0.85, 0.1);
  };
  addDormer(-1.2, 5.45, 4.65, 1);
  addDormer(4.4, 5.45, 4.65, 1);
  addDormer(-1.8, 5.45, -4.65, -1);
  addDormer(3.8, 5.45, -4.65, -1);
  // Small eyebrow dormer on east (+X) roof facing putting green
  b.box(dormerGreen, 7.6, 5.45, 0.0, 2.0, 1.25, 2.2);
  b.box(thatchRidge, 7.6, 6.18, 0.0, 2.25, 0.32, 2.45);
  b.box(glass, 8.65, 5.45, 0.0, 0.12, 0.82, 1.4);

  // Large white octagonal terrace umbrellas & outdoor wooden dining tables
  const umbrellaSpots: Array<[number, number, number]> = [
    [-0.5, 7.6, 2.75],
    [5.8, 7.6, 2.75],
    [10.2, 6.6, 1.95]
  ];
  for (const [ux, uz, r] of umbrellaSpots) {
    b.add(new THREE.CylinderGeometry(0.11, 0.14, 3.1, 6), wood, ux, 1.95, uz);
    b.add(new THREE.ConeGeometry(r, 0.95, 8), umbrella, ux, 3.5, uz);
    b.box('#a3947e', ux, 0.92, uz, 2.2, 0.12, 1.4);
    for (const dx of [-0.75, 0.75]) {
      b.box(wood, ux + dx, 0.65, uz + 0.95, 0.55, 0.55, 0.5);
      b.box(wood, ux + dx, 0.65, uz - 0.95, 0.55, 0.55, 0.5);
    }
  }

  // Blue-and-white striped Sylt Strandkörbe on the east terrace edge
  for (const [sx, sz] of [[10.8, 3.2], [11.4, 9.6], [8.8, 10.6]]) {
    b.box(white, sx, 1.15, sz, 1.45, 1.65, 1.12);
    b.box(strandBlue, sx, 1.28, sz + 0.02, 1.4, 0.58, 1.14);
  }

  // Lush pink/magenta/white/lavender Hortensien hedge flanking the clubhouse wall & terrace (impression-google.png & 03)
  const hydPalette = ['#c82e68', '#df5a89', '#f0e2e8', '#965ca6', '#b83464'];
  const hedgeSpots: Array<[number, number, number]> = [
    [-4.8, 10.8, 1.05], [-3.2, 10.9, 1.18], [-1.7, 10.8, 0.95], [0.0, 10.9, 1.1],
    [11.2, 0.4, 1.0], [11.5, -1.6, 1.15], [11.4, -3.5, 1.05], [11.2, -5.2, 0.92],
    [-11.3, 3.8, 1.05], [-11.5, 1.5, 1.18], [-11.4, -0.8, 0.98], [-11.2, -2.9, 1.12]
  ];
  hedgeSpots.forEach(([hx, hz, hs], i) => {
    b.add(new THREE.DodecahedronGeometry(hs * 0.95, 0), '#2d4b29', hx, hs * 0.55, hz);
    b.add(new THREE.DodecahedronGeometry(hs * 0.44, 0), hydPalette[i % hydPalette.length], hx + 0.25, hs * 0.95, hz + 0.15);
    b.add(new THREE.DodecahedronGeometry(hs * 0.36, 0), hydPalette[(i + 2) % hydPalette.length], hx - 0.32, hs * 0.85, hz - 0.2);
  });

  return b.mesh(tv);
}

/** Authentic small blue-grey stone/brick arch footbridge (impression-05.jpg) with red penalty stakes. */
export function morsumBrickBridge(width: number, length: number, tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const stone = '#7d868e';
  const stoneLight = '#9ea6ae';
  const brickDark = '#4a4e54';
  const stakeRed = '#c6352e';
  const segs = tv ? 6 : 9;
  const hw = width * 0.5;
  for (let i = 0; i < segs; i++) {
    const t = (i + 0.5) / segs - 0.5;
    const z = t * length;
    const archY = Math.cos(t * Math.PI) * 1.15;
    const segLen = length / segs + 0.15;
    b.box(stone, 0, archY + 0.18, z, width, 0.55, segLen);
    for (const s of [-1, 1]) {
      const px = s * (hw + 0.18);
      b.box(i % 2 === 0 ? stone : stoneLight, px, archY + 0.72, z, 0.42, 0.85, segLen);
      b.box(brickDark, px, archY + 1.2, z, 0.48, 0.16, segLen);
    }
  }
  // Red penalty stakes flanking bridge approaches
  for (const sx of [-hw - 0.65, hw + 0.65]) {
    for (const sz of [-length * 0.56, length * 0.56]) {
      b.box(stakeRed, sx, 0.48, sz, 0.09, 0.96, 0.09);
    }
  }
  return b.mesh(tv);
}

/** Single-draw-call lush hydrangea (Hortensien) flower bed matching Morsum's signature colors. */
export function morsumFlowerBed(rx: number, rz: number, seed: number, tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const hydPalette = ['#c82e68', '#df5a89', '#f0e2e8', '#8c5ca8', '#b83260', '#e88cb0'];
  const count = tv ? Math.max(6, Math.round((rx + rz) * 0.9)) : Math.max(10, Math.round((rx + rz) * 1.7));
  let s = Math.floor(seed * 9973 + 1337) >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd());
    const px = Math.cos(a) * rx * r * 0.9;
    const pz = Math.sin(a) * rz * r * 0.9;
    const hs = 0.75 + rnd() * 0.72;
    b.add(new THREE.DodecahedronGeometry(hs, 0), rnd() > 0.5 ? '#2d4b29' : '#3a5d32', px, hs * 0.52, pz);
    // 2-3 bright blossom heads per shrub
    const blooms = tv ? 2 : 3;
    for (let k = 0; k < blooms; k++) {
      const ba = rnd() * Math.PI * 2;
      const br = hs * (0.35 + rnd() * 0.3);
      const bSize = hs * (0.28 + rnd() * 0.16);
      const col = hydPalette[Math.floor(rnd() * hydPalette.length)];
      b.add(
        new THREE.DodecahedronGeometry(bSize, 0),
        col,
        px + Math.cos(ba) * br,
        hs * (0.72 + rnd() * 0.42),
        pz + Math.sin(ba) * br
      );
    }
  }
  return b.mesh(tv);
}
