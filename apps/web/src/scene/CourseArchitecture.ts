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

/**
 * Authentic Golf-Club Norderney coastal clubhouse complex (impression_top.jpg, putting_clubhouse.jpg):
 * L-shaped pale-grey/white plastered main building with flat slate-grey membrane roof,
 * panoramic east dining wing overlooking the putting green and lighthouse,
 * stone terrace with teak tables/umbrellas, and sheltered north arrival wing.
 */
export function norderneyClubhouse(tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const wall = '#e4e3de';
  const wallShade = '#d2d1ca';
  const roof = '#5c6670';
  const roofLight = '#737f8a';
  const fascia = '#3d454d';
  const glass = '#3a5361';
  const frame = '#2e353b';
  const terrace = '#bdb7aa';
  const teak = '#8c7255';
  const white = '#f5f4ef';

  // Paved sandstone terrace extending east (+X) toward the putting green and south (+Z)
  b.box(terrace, 13.5, 0.22, 2.0, 14.0, 0.44, 24.0);
  b.box(wallShade, 13.5, 0.04, 2.0, 14.5, 0.1, 24.5);

  // Main L-shaped building wings (west-east spine + south-west wing matching impression_top.jpg)
  b.box(wall, -2.0, 3.3, -2.5, 22.0, 6.2, 13.5);
  b.box(wall, 7.0, 2.4, 5.5, 9.5, 4.4, 15.0);
  b.box(wall, -8.5, 2.8, 5.0, 10.5, 5.2, 10.5);

  // Dark slate plinth
  b.box(fascia, -2.0, 0.25, -2.5, 22.2, 0.5, 13.7);
  b.box(fascia, 7.0, 0.25, 5.5, 9.7, 0.5, 15.2);

  // Flat slate-grey coastal roofs with overhanging dark fascia
  b.box(roof, -2.0, 6.65, -2.5, 23.0, 0.55, 14.5);
  b.box(fascia, -2.0, 6.38, -2.5, 23.2, 0.22, 14.7);
  b.box(roofLight, 7.0, 4.82, 5.5, 10.3, 0.48, 15.8);
  b.box(fascia, 7.0, 4.58, 5.5, 10.5, 0.2, 16.0);
  b.box(roof, -8.5, 5.65, 5.0, 11.3, 0.5, 11.3);

  // East panoramic glazed lounge/restaurant facade facing putting green & lighthouse
  for (const wz of [-0.5, 3.5, 7.5, 11.2]) {
    b.box(frame, 11.8, 2.15, wz, 0.22, 3.0, 3.1);
    b.box(glass, 11.86, 2.15, wz, 0.14, 2.75, 2.85);
  }
  // Upper-floor horizontal windows on main block
  for (const wx of [-8.0, -3.5, 1.0, 5.5]) {
    b.box(frame, wx, 4.7, 4.32, 3.0, 1.45, 0.16);
    b.box(glass, wx, 4.7, 4.38, 2.76, 1.22, 0.1);
    b.box(frame, wx, 4.7, -9.32, 3.0, 1.45, 0.16);
    b.box(glass, wx, 4.7, -9.38, 2.76, 1.22, 0.1);
  }
  // Subtle rooftop skylights / ventilation boxes (impression_top.jpg)
  if (!tv) {
    b.box(roofLight, -5.0, 7.25, -3.0, 2.4, 0.65, 2.4);
    b.box(roofLight, 2.0, 7.2, -1.5, 1.8, 0.55, 3.0);
    b.box(glass, -5.0, 7.6, -3.0, 2.1, 0.08, 2.1);
  }
  // Modern pergola / awning edge over east terrace
  b.box(white, 13.8, 3.85, 5.5, 3.8, 0.18, 13.8);
  for (const pz of [-0.5, 5.5, 11.5]) {
    b.box(fascia, 15.4, 2.05, pz, 0.16, 3.65, 0.16);
  }
  // Teak terrace tables & white sun umbrellas
  for (const tz of [-3.5, 1.5, 6.5, 11.0]) {
    const tx = 16.5;
    b.box(teak, tx, 0.85, tz, 1.6, 0.12, 1.6);
    b.box(teak, tx, 0.48, tz, 0.25, 0.68, 0.25);
    if (!tv || tz === 1.5 || tz === 6.5) {
      b.box(fascia, tx, 1.95, tz, 0.1, 2.2, 0.1);
      b.add(new THREE.ConeGeometry(2.15, 0.68, tv ? 6 : 8), white, tx, 3.0, tz);
    }
  }
  // Golf-Club Norderney crisp blue/white entry sign
  b.box('#214578', 8.8, 1.3, 13.2, 2.6, 0.85, 0.18);
  b.box(fascia, 7.8, 0.65, 13.2, 0.14, 1.3, 0.14);
  b.box(fascia, 9.8, 0.65, 13.2, 0.14, 1.3, 0.14);
  return b.mesh(tv);
}

/**
 * Iconic Großer Norderneyer Leuchtturm (built 1874, 54.6 m tall brick landmark):
 * square red-brick plinth base transitioning into a slender tapered octagonal red-brick tower,
 * pale sandstone stringcourse cornices, dark iron viewing gallery balcony,
 * glazed Fresnel lantern room, and dark green-black domed copper cap.
 */
export function norderneyLighthouse(height: number, radius: number, tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const brick = '#a1604d';
  const brickLight = '#b5715c';
  const brickDark = '#874f3f';
  const sandstone = '#d8d0bc';
  const iron = '#343c40';
  const copper = '#3b524b';
  const glass = '#fff2be';

  // Grounding dune-sock extension so the distant horizon tower never appears to float above fogged hills
  b.box(brickDark, 0, -4.5, 0, radius * 2.15, 9.0, radius * 2.15);

  // Square red-brick base plinth (lower ~19% of tower)
  const baseH = height * 0.19;
  const baseW = radius * 2.15;
  b.box(brickDark, 0, baseH * 0.5, 0, baseW, baseH, baseW);
  b.box(sandstone, 0, baseH + 0.35, 0, baseW + 0.55, 0.72, baseW + 0.55);

  // Tapered octagonal red-brick shaft (~64% of tower height)
  const shaftH = height * 0.64;
  const shaftR0 = radius * 0.94;
  const shaftR1 = radius * 0.56;
  const tiers = 3;
  const tierH = shaftH / tiers;
  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers;
    const t1 = (i + 1) / tiers;
    const r0 = shaftR0 + (shaftR1 - shaftR0) * t0;
    const r1 = shaftR0 + (shaftR1 - shaftR0) * t1;
    const yMid = baseH + 0.6 + tierH * (i + 0.5);
    b.add(new THREE.CylinderGeometry(r1, r0, tierH, 8), i % 2 === 0 ? brick : brickLight, 0, yMid, 0);
    b.add(
      new THREE.CylinderGeometry(r1 + 0.24, r1 + 0.2, 0.52, 8),
      sandstone,
      0,
      baseH + 0.6 + tierH * (i + 1),
      0
    );
  }

  // Corbeled brick cornice + iron viewing gallery balcony
  const topY = baseH + 0.6 + shaftH;
  b.add(new THREE.CylinderGeometry(shaftR1 + 1.35, shaftR1 + 0.35, 1.4, 8), brickDark, 0, topY + 0.7, 0);
  b.add(new THREE.CylinderGeometry(shaftR1 + 1.65, shaftR1 + 1.55, 0.45, 8), sandstone, 0, topY + 1.5, 0);
  b.add(new THREE.CylinderGeometry(shaftR1 + 1.6, shaftR1 + 1.6, 0.95, 8, 1, true), iron, 0, topY + 2.15, 0);

  // Glazed Fresnel lantern house + dark copper dome + lightning rod
  const lanternH = height * 0.095;
  const lanternR = shaftR1 * 0.78;
  b.add(new THREE.CylinderGeometry(lanternR, lanternR, lanternH, 10), glass, 0, topY + 1.7 + lanternH * 0.5, 0);
  b.add(new THREE.CylinderGeometry(lanternR + 0.28, lanternR + 0.22, 0.42, 10), iron, 0, topY + 1.7 + lanternH, 0);
  const domeH = height * 0.075;
  b.add(new THREE.ConeGeometry(lanternR + 0.35, domeH, 10), copper, 0, topY + 1.7 + lanternH + domeH * 0.5, 0);
  b.add(new THREE.CylinderGeometry(0.06, 0.14, 3.2, 6), iron, 0, topY + 1.7 + lanternH + domeH + 1.4, 0);

  return b.mesh(tv);
}

/** Weathered vertical-larch coastal shelter / starter hut (impressions_style.jpg & Tee 8 red shed). */
export function norderneyShelter(isRed: boolean, tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const wall = isRed ? '#8f2d26' : '#7b7466';
  const wallDark = isRed ? '#6c201b' : '#5e584d';
  const roof = isRed ? '#54221e' : '#3d4145';
  const bench = '#b8a98d';
  const w = isRed ? 5.6 : 3.6;
  const d = isRed ? 3.8 : 2.6;
  const h = isRed ? 2.9 : 2.55;
  // Compact foundation plinth so shelters stay cleanly grounded on gentle dune slopes without protruding like a wall
  b.box(wallDark, 0, -0.45, 0, w - 0.1, 0.9, d - 0.1);
  b.box(wall, 0, h * 0.5, -d * 0.44, w, h, 0.24);
  b.box(wallDark, -w * 0.46, h * 0.5, 0, 0.24, h, d);
  b.box(wallDark, w * 0.46, h * 0.5, 0, 0.24, h, d);
  if (isRed) {
    b.box(wall, 0, h * 0.5, d * 0.44, w, h, 0.24);
    b.box('#dcd6c8', -0.9, 1.35, d * 0.5 + 0.04, 1.0, 1.9, 0.1);
    b.box('#334752', 1.2, 1.65, d * 0.5 + 0.04, 1.3, 0.9, 0.1);
  } else {
    b.box(bench, 0, 0.48, -d * 0.22, w * 0.78, 0.18, 0.55);
  }
  const rGeo = new THREE.BoxGeometry(w + 0.85, 0.24, d + 0.85);
  rGeo.rotateX(0.12);
  b.add(rGeo, roof, 0, h + 0.25, 0);
  return b.mesh(tv);
}

/**
 * Iconic Norderney timber dune staircase (impression_vibe.jpg) that conforms step-by-step
 * to the real 3D DGM1 terrain surface so stairs NEVER float or poke into the sky.
 */
export function norderneyDuneStairs(
  width: number,
  length: number,
  _rise: number,
  tv: boolean,
  sampleStepY?: (localZ: number) => number
): THREE.Mesh {
  const b = new PaintedParts();
  const timber = '#6d6253';
  const timberLight = '#8a7d6a';
  const steps = tv ? Math.max(7, Math.round(length / 1.15)) : Math.max(10, Math.round(length / 0.72));
  const stepZs: number[] = [];
  const stepYs: number[] = [];
  for (let i = 0; i < steps; i++) {
    const t = i / Math.max(1, steps - 1);
    const z = (t - 0.5) * length;
    const y = sampleStepY ? sampleStepY(z) : 0;
    stepZs.push(z);
    stepYs.push(y);
    // Embed each wooden riser block deeply into the sand so no gap appears underneath
    b.box(i % 2 === 0 ? timberLight : timber, 0, y - 0.12, z, width, 0.44, length / steps + 0.2);
  }
  // Segment-by-segment side handrails following the exact terrain contour
  for (const s of [-1, 1]) {
    const sx = s * (width * 0.5 + 0.08);
    for (let i = 0; i < steps - 1; i++) {
      const z0 = stepZs[i];
      const y0 = stepYs[i] + 0.92;
      const z1 = stepZs[i + 1];
      const y1 = stepYs[i + 1] + 0.92;
      const dz = z1 - z0;
      const dy = y1 - y0;
      const segLen = Math.hypot(dz, dy);
      const pitch = -Math.atan2(dy, dz);
      const rail = new THREE.BoxGeometry(0.1, 0.1, segLen + 0.08);
      rail.rotateX(pitch);
      b.add(rail, timberLight, sx, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
    }
    const postCount = tv ? 4 : 5;
    for (let k = 0; k < postCount; k++) {
      const idx = Math.round((k / (postCount - 1)) * (steps - 1));
      const py = stepYs[idx];
      const pz = stepZs[idx];
      b.box(timber, sx, py + 0.34, pz, 0.12, 1.32, 0.12);
    }
  }
  return b.mesh(tv);
}

/** Single-draw-call InstancedMesh batch of coastal caravans/mobile homes (west camping park). */
export function buildCaravansBatch(
  caravans: ReadonlyArray<{ x: number; y: number; z: number; yaw: number; w: number; d: number; h: number }>,
  tv: boolean
): THREE.InstancedMesh {
  const b = new PaintedParts();
  b.box('#eef0ec', 0, 0.5, 0, 1.0, 1.0, 1.0);
  b.box('#c7ced1', 0, 1.02, 0, 1.04, 0.08, 1.04);
  b.box('#3b515e', 0.51, 0.62, 0, 0.04, 0.32, 0.55);
  b.box('#3b515e', -0.51, 0.62, 0, 0.04, 0.32, 0.55);
  const geo = b.geometry();
  const mat = tv
    ? new THREE.MeshLambertMaterial({ vertexColors: true })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
  const mesh = new THREE.InstancedMesh(geo, mat, caravans.length);
  mesh.castShadow = !tv;
  mesh.receiveShadow = !tv;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const palette = [0xffffff, 0xf2f0ea, 0xe8eff2, 0xf7f3ea, 0xdfe5e8];
  caravans.forEach((c, i) => {
    dummy.position.set(c.x, c.y - 0.1, c.z);
    dummy.rotation.set(0, c.yaw, 0);
    dummy.scale.set(c.w, c.h, c.d);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, tint.setHex(palette[i % palette.length]));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Flugplatz Norderney asphalt runway 08/26 with crisp white markings. */
export function norderneyRunway(width: number, length: number, tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  b.box('#4e5459', 0, 0.12, 0, width, 0.24, length);
  b.box('#d8dcd9', -width * 0.45, 0.25, 0, 0.45, 0.04, length * 0.96);
  b.box('#d8dcd9', width * 0.45, 0.25, 0, 0.45, 0.04, length * 0.96);
  const dashes = Math.max(6, Math.round(length / 28));
  for (let i = 0; i < dashes; i++) {
    const z = ((i + 0.5) / dashes - 0.5) * length * 0.88;
    b.box('#ecefe9', 0, 0.26, z, 0.65, 0.04, 10.0);
  }
  for (const dx of [-6.8, -4.1, -1.4, 1.4, 4.1, 6.8]) {
    b.box('#f2f4ef', dx, 0.26, -length * 0.46, 1.4, 0.04, 14.0);
  }
  return b.mesh(tv);
}

/* -------------------------------------------------------------------------- */
/*  Golfclub Wasserschloss Westerwinkel — Historic Westphalian Estate Assets  */
/* -------------------------------------------------------------------------- */

/**
 * Schloss Westerwinkel (Kernburg): iconic 17th-century Westphalian 4-wing moated castle
 * built directly in the castle moat (Gräfte).
 * Features pale sandstone/plaster walls, terracotta pitched roofs around a closed courtyard,
 * 4 square corner towers with curved slate Welsche Hauben + lanterns + spires,
 * Munsterland black-and-white hourglass shutters, bay window (Erker), and brick chimneys.
 */
export function westerwinkelCastle(tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const wall = '#c4b8a2';
  const wallDark = '#a89c87';
  const plinth = '#7d7567';
  const roof = '#bf5d3a';
  const roofDark = '#a64d2e';
  const slate = '#54585f';
  const slateDark = '#40444a';
  const winGlass = '#2a3942';
  const shutterW = '#e8e5dc';
  const shutterB = '#23272b';
  const brick = '#8f4f3c';
  const metal = '#3a3e42';

  const outer = 34; // total square footprint of main wings (~34 x 34 m)
  const wingW = 7.4; // width of each wing
  const wingH = 7.6;
  const half = outer * 0.5;
  const wingOff = half - wingW * 0.5;
  const roofH = 4.6;

  // Deep masonry plinth grounding the castle cleanly into the moat water
  b.box(plinth, 0, -1.3, 0, outer + 1.2, 2.8, outer + 1.2);
  // Inner courtyard cobbles/grass base
  b.box('#788557', 0, 0.22, 0, outer - wingW * 2 + 0.6, 0.25, outer - wingW * 2 + 0.6);

  // 4 wings forming the closed square castle
  const wings: Array<[number, number, number, number, boolean]> = [
    [0, -wingOff, outer, wingW, true],  // North
    [0, wingOff, outer, wingW, true],   // South
    [-wingOff, 0, wingW, outer, false], // West
    [wingOff, 0, wingW, outer, false],  // East
  ];
  for (const [wx, wz, ww, wd, alongX] of wings) {
    b.box(wall, wx, wingH * 0.5, wz, ww, wingH, wd);
    // Subtle sandstone cornice band
    b.box(wallDark, wx, wingH - 0.15, wz, ww + 0.35, 0.35, wd + 0.35);

    // Pitched terracotta gable/hip roof built from two angled roof slabs + ridge
    const span = alongX ? wd + 0.9 : ww + 0.9;
    const len = alongX ? ww + 0.6 : wd + 0.6;
    const slopeLen = Math.hypot(span * 0.5, roofH);
    const angle = Math.atan2(roofH, span * 0.5);
    for (const side of [-1, 1]) {
      const slab = new THREE.BoxGeometry(
        alongX ? len : slopeLen,
        0.38,
        alongX ? slopeLen : len
      );
      if (alongX) slab.rotateX(side * angle);
      else slab.rotateZ(-side * angle);
      const ox = alongX ? wx : wx + side * (span * 0.25);
      const oz = alongX ? wz + side * (span * 0.25) : wz;
      b.add(slab, side > 0 ? roof : roofDark, ox, wingH + roofH * 0.48, oz);
    }
    // Brick chimneys
    if (!tv) {
      b.box(brick, wx + (alongX ? -len * 0.22 : 0), wingH + roofH * 0.72 + 1.0, wz + (alongX ? 0 : -len * 0.22), 1.0, 2.2, 1.0);
      b.box(brick, wx + (alongX ? len * 0.22 : 0), wingH + roofH * 0.72 + 1.0, wz + (alongX ? 0 : len * 0.22), 1.0, 2.2, 1.0);
    }
  }

  // Bay window (Erker) on east/front wing & entrance arch on west courtyard side
  b.box(wallDark, 0, 2.6, wingOff + wingW * 0.5 + 0.75, 4.2, 4.2, 1.6);
  b.box(roofDark, 0, 4.85, wingOff + wingW * 0.5 + 0.85, 4.6, 0.35, 2.0);
  b.box('#232220', -half - 0.08, 1.85, 0, 0.35, 3.6, 2.8);

  // Iconic Münsterland windows with black/white shutters on all outer facades
  const winOffsets = [-9.5, -5.0, 0, 5.0, 9.5];
  for (const off of winOffsets) {
    for (const wy of [2.5, 5.5]) {
      for (const side of [-1, 1]) {
        // North & South facades
        b.box(winGlass, off, wy, side * (half + 0.08), 1.35, 1.55, 0.14);
        if (!tv) {
          b.box(shutterW, off - 0.92, wy + 0.22, side * (half + 0.12), 0.42, 0.78, 0.08);
          b.box(shutterB, off - 0.92, wy - 0.42, side * (half + 0.12), 0.42, 0.78, 0.08);
          b.box(shutterW, off + 0.92, wy + 0.22, side * (half + 0.12), 0.42, 0.78, 0.08);
          b.box(shutterB, off + 0.92, wy - 0.42, side * (half + 0.12), 0.42, 0.78, 0.08);
        }
        // West & East facades
        b.box(winGlass, side * (half + 0.08), wy, off, 0.14, 1.55, 1.35);
        if (!tv) {
          b.box(shutterW, side * (half + 0.12), wy + 0.22, off - 0.92, 0.08, 0.78, 0.42);
          b.box(shutterB, side * (half + 0.12), wy - 0.42, off - 0.92, 0.08, 0.78, 0.42);
          b.box(shutterW, side * (half + 0.12), wy + 0.22, off + 0.92, 0.08, 0.78, 0.42);
          b.box(shutterB, side * (half + 0.12), wy - 0.42, off + 0.92, 0.08, 0.78, 0.42);
        }
      }
    }
  }

  // 4 square corner towers with curved slate Welsche Hauben + lanterns + onion finials
  const tOff = half - 1.2;
  const tSize = 7.4;
  const tH = 10.6;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tx = sx * tOff;
      const tz = sz * tOff;
      b.box(plinth, tx, -1.3, tz, tSize + 0.8, 2.8, tSize + 0.8);
      b.box(wall, tx, tH * 0.5, tz, tSize, tH, tSize);
      b.box(wallDark, tx, tH - 0.18, tz, tSize + 0.5, 0.42, tSize + 0.5);
      // Tower windows
      b.box(winGlass, tx + sx * (tSize * 0.5 + 0.06), 6.2, tz, 0.14, 1.4, 1.25);
      b.box(winGlass, tx, 6.2, tz + sz * (tSize * 0.5 + 0.06), 1.25, 1.4, 0.14);
      // Stepped curved Welsche Haube (slate)
      b.add(new THREE.CylinderGeometry(tSize * 0.36, tSize * 0.72, 3.6, 4).rotateY(Math.PI * 0.25), slate, tx, tH + 1.8, tz);
      b.add(new THREE.CylinderGeometry(tSize * 0.22, tSize * 0.36, 2.2, 4).rotateY(Math.PI * 0.25), slateDark, tx, tH + 4.5, tz);
      // Lantern belfry
      b.add(new THREE.CylinderGeometry(1.15, 1.25, 1.8, 8), slate, tx, tH + 6.4, tz);
      b.add(new THREE.ConeGeometry(1.3, 2.0, 8), slateDark, tx, tH + 8.3, tz);
      // Spire + small onion finial
      b.add(new THREE.SphereGeometry(0.45, 8, 6), slateDark, tx, tH + 9.6, tz);
      b.add(new THREE.CylinderGeometry(0.05, 0.12, 3.0, 6), metal, tx, tH + 11.4, tz);
    }
  }
  return b.mesh(tv);
}

/**
 * Vorburg / Verwaltung of Schloss Westerwinkel:
 * historic U/L-shaped outer bailey across the inner bridge from the main castle.
 * Features warm brick/sandstone mixed masonry, dark anthracite-slate pitched roofs,
 * central arched gatehouse, 2 square corner towers with steep hipped slate roofs & lanterns,
 * and an oval green courtyard lawn ringed by pale gravel.
 */
export function westerwinkelBailey(tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const stone = '#b49f88';
  const brick = '#966b58';
  const plinth = '#70685d';
  const slate = '#4b4f56';
  const slateDark = '#3a3d42';
  const arch = '#21201f';
  const winGlass = '#2b3942';
  const gravel = '#cfc7b5';
  const lawn = '#6a8e43';

  // Gravel courtyard island pad + oval lawn centerpiece (matches aerial reference)
  b.box(plinth, 0, -1.2, 0, 32, 2.6, 56);
  b.box(gravel, 0, 0.18, 0, 30, 0.2, 54);
  b.add(new THREE.CylinderGeometry(9.0, 9.0, 0.24, tv ? 12 : 20).scale(0.85, 1, 1.35), lawn, 2.5, 0.22, -2.0);

  // West Gatehouse wing (facing outer stone bridge)
  b.box(stone, -12.5, 3.4, 2.0, 8.2, 6.8, 30.0);
  b.box(arch, -16.65, 2.1, 2.0, 0.4, 4.2, 4.2); // arched entry portal
  // Slate pitched roof on West Gatehouse
  const wSlope = Math.hypot(4.6, 3.8);
  const wAng = Math.atan2(3.8, 4.6);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(wSlope, 0.36, 30.6);
    g.rotateZ(-s * wAng);
    b.add(g, s > 0 ? slate : slateDark, -12.5 + s * 2.25, 6.8 + 1.85, 2.0);
  }

  // North wing (connecting West Gatehouse to NW tower & East side)
  b.box(brick, -1.0, 2.9, -18.5, 27.0, 5.8, 7.6);
  const nSlope = Math.hypot(4.2, 3.2);
  const nAng = Math.atan2(3.2, 4.2);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(27.6, 0.34, nSlope);
    g.rotateX(s * nAng);
    b.add(g, s > 0 ? slate : slateDark, -1.0, 5.8 + 1.55, -18.5 + s * 2.05);
  }

  // Small north-east wing / administration annexe
  b.box(stone, 8.5, 2.7, -8.5, 7.4, 5.4, 15.0);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(4.9, 0.32, 15.6);
    g.rotateZ(-s * 0.65);
    b.add(g, s > 0 ? slate : slateDark, 8.5 + s * 1.9, 5.4 + 1.45, -8.5);
  }

  // Two signature square Vorburg corner towers (SW and NW) with steep slate hipped roofs & lanterns
  for (const [tx, tz, th] of [[-12.8, 19.5, 9.2], [-12.8, -18.5, 9.0]] as Array<[number, number, number]>) {
    b.box(plinth, tx, -1.2, tz, 10.6, 2.6, 10.6);
    b.box(brick, tx, th * 0.5, tz, 10.0, th, 10.0);
    b.box(stone, tx, th - 0.2, tz, 10.4, 0.45, 10.4);
    b.box(winGlass, tx - 5.06, th * 0.55, tz, 0.16, 1.5, 1.4);
    b.box(winGlass, tx, th * 0.55, tz + (tz > 0 ? 5.06 : -5.06), 1.4, 1.5, 0.16);
    // Steep pyramidal slate roof
    b.add(new THREE.ConeGeometry(7.9, 5.2, 4).rotateY(Math.PI * 0.25), slate, tx, th + 2.6, tz);
    // Lantern cap
    b.add(new THREE.CylinderGeometry(1.15, 1.25, 1.7, 8), slateDark, tx, th + 5.7, tz);
    b.add(new THREE.ConeGeometry(1.35, 1.4, 8), slate, tx, th + 7.2, tz);
  }
  return b.mesh(tv);
}

/**
 * Westphalian brick & half-timbered Clubhouse / Restaurant (impressionen_clubhaus.jpg):
 * warm red-brick walls, dark timber framing trim, terracotta pitched tile roof with dormers,
 * generous outdoor terrace with teak tables & white sun umbrellas.
 */
export function westerwinkelClubhouse(tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const brick = '#9d5d43';
  const brickDark = '#7f4934';
  const timber = '#3f2e22';
  const roof = '#be5633';
  const roofDark = '#a34729';
  const trim = '#e7e2d5';
  const glass = '#2f414a';
  const terrace = '#c8c0ad';
  const umbrella = '#f0ece1';
  const teak = '#8c6642';

  // Grounding foundation & wide front terrace facing the golf course / putting green
  b.box('#6b665b', 0, -0.45, 0, 29.0, 1.1, 14.0);
  b.box(terrace, 0, 0.14, 9.2, 26.0, 0.28, 7.6);

  // Main brick body
  b.box(brick, 0, 2.8, 0, 27.6, 5.6, 12.6);
  // Half-timber gable accent strips
  b.box(timber, -13.84, 3.8, 0, 0.16, 4.2, 12.0);
  b.box(timber, 13.84, 3.8, 0, 0.16, 4.2, 12.0);
  // Warm terracotta pitched roof
  const slope = Math.hypot(7.1, 4.4);
  const ang = Math.atan2(4.4, 7.1);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(28.8, 0.36, slope);
    g.rotateX(s * ang);
    b.add(g, s > 0 ? roof : roofDark, 0, 5.6 + 2.1, s * 3.45);
  }
  // 2 signature roof dormers facing terrace
  for (const dx of [-6.0, 6.0]) {
    b.box(brickDark, dx, 7.1, 4.8, 3.4, 2.4, 2.8);
    b.box(roofDark, dx, 8.4, 4.9, 3.8, 0.32, 3.2);
    b.box(trim, dx, 7.1, 6.24, 1.6, 1.25, 0.1);
    b.box(glass, dx, 7.1, 6.28, 1.32, 1.0, 0.1);
  }
  // Windows & arched entry along terrace facade
  for (const wx of [-9.5, -4.8, 0, 4.8, 9.5]) {
    b.box(trim, wx, 2.2, 6.34, 2.0, 1.85, 0.12);
    b.box(glass, wx, 2.2, 6.38, 1.7, 1.55, 0.1);
    b.box(trim, wx, 2.2, -6.34, 2.0, 1.85, 0.12);
    b.box(glass, wx, 2.2, -6.38, 1.7, 1.55, 0.1);
  }
  // Terrace tables & white sun umbrellas
  for (const ux of [-8.0, -2.5, 3.0, 8.5]) {
    b.box(teak, ux, 0.82, 9.4, 1.65, 0.12, 1.65);
    b.box(teak, ux, 0.48, 9.4, 0.25, 0.65, 0.25);
    if (!tv || ux === -2.5 || ux === 8.5) {
      b.box(timber, ux, 1.9, 9.4, 0.1, 2.1, 0.1);
      b.add(new THREE.ConeGeometry(2.15, 0.68, tv ? 6 : 8), umbrella, ux, 2.95, 9.4);
    }
  }
  return b.mesh(tv);
}

/**
 * Westphalian half-timbered Office / Administration building (impressionen_clubhaus.jpg foreground left):
 * red brick infill with dark oak timber framing, steep terracotta roof with dormers,
 * wooden exterior stair on the gable end, and white mullioned windows.
 */
export function westerwinkelOffice(tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const brick = '#a25e43';
  const timber = '#3b2b20';
  const roof = '#c15935';
  const roofDark = '#a4492b';
  const trim = '#ece8dd';
  const glass = '#2f414a';

  b.box('#6b665b', 0, -0.4, 0, 19.2, 1.0, 10.6);
  b.box(brick, 0, 2.4, 0, 18.2, 4.8, 9.6);
  // Half-timber horizontal/vertical bands
  for (const by of [2.2, 4.6]) {
    b.box(timber, 0, by, 4.84, 18.3, 0.22, 0.12);
    b.box(timber, 0, by, -4.84, 18.3, 0.22, 0.12);
  }
  for (const bx of [-7.5, -3.75, 0, 3.75, 7.5]) {
    b.box(timber, bx, 2.4, 4.84, 0.22, 4.8, 0.12);
    b.box(timber, bx, 2.4, -4.84, 0.22, 4.8, 0.12);
  }
  // Steep terracotta tile roof
  const slope = Math.hypot(5.6, 3.9);
  const ang = Math.atan2(3.9, 5.6);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(19.2, 0.32, slope);
    g.rotateX(s * ang);
    b.add(g, s > 0 ? roof : roofDark, 0, 4.8 + 1.85, s * 2.65);
  }
  // Cute gable dormers
  for (const dx of [-4.2, 4.2]) {
    b.box(brick, dx, 6.1, 3.5, 2.4, 1.9, 2.4);
    b.box(roofDark, dx, 7.15, 3.6, 2.8, 0.28, 2.8);
    b.box(trim, dx, 6.1, 4.72, 1.15, 1.0, 0.1);
  }
  // White-framed windows
  for (const wx of [-5.8, -1.9, 1.9, 5.8]) {
    b.box(trim, wx, 1.55, 4.86, 1.35, 1.3, 0.1);
    b.box(glass, wx, 1.55, 4.9, 1.08, 1.05, 0.1);
  }
  // Wooden exterior stair on gable end (distinctive landmark in impressionen_clubhaus.jpg)
  const stair = new THREE.BoxGeometry(1.15, 0.2, 4.6);
  stair.rotateX(-0.55);
  b.add(stair, timber, -9.8, 1.9, 1.6);
  b.box(timber, -9.8, 1.8, -0.4, 1.2, 3.6, 0.2);
  return b.mesh(tv);
}

/** Cozy Westphalian brick & timber Halfway House / Weather Shelter with red tile roof. */
export function westerwinkelHalfway(tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const brick = '#9c5c42';
  const timber = '#443225';
  const roof = '#ba5532';
  const roofDark = '#9d4528';
  const bench = '#b89a6f';

  b.box('#6b665b', 0, -0.45, 0, 6.4, 0.9, 4.6);
  b.box(brick, 0, 1.4, -1.9, 6.0, 2.8, 0.35);
  b.box(brick, -2.85, 1.4, 0, 0.35, 2.8, 4.0);
  b.box(brick, 2.85, 1.4, 0, 0.35, 2.8, 4.0);
  b.box(timber, -1.2, 1.4, 1.9, 0.22, 2.8, 0.22);
  b.box(timber, 1.2, 1.4, 1.9, 0.22, 2.8, 0.22);
  b.box(bench, 0, 0.48, -1.2, 4.6, 0.16, 0.6);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(7.0, 0.26, 3.1);
    g.rotateX(s * 0.48);
    b.add(g, s > 0 ? roof : roofDark, 0, 2.8 + 0.72, s * 1.32);
  }
  return b.mesh(tv);
}

/** Historic Westphalian sandstone arch bridge spanning the castle moat (Gräfte). */
export function westerwinkelStoneBridge(width: number, length: number, tv: boolean): THREE.Mesh {
  const b = new PaintedParts();
  const stone = '#c2b59f';
  const stoneDark = '#8e8270';
  const deck = '#b5ad9c';
  const brickCap = '#94523d';

  // Bridge piers & deep base reaching solidly below carved moat bed
  for (const lz of [-length * 0.42, 0, length * 0.42]) {
    b.box(stoneDark, 0, 0.05, lz, width + 0.5, 3.0, 1.8);
  }
  // Raised arch deck sitting clearly above moat water level (moat bed is carved ~0.85 m below banks)
  b.box(deck, 0, 1.55, 0, width, 0.72, length);
  b.box(stoneDark, 0, 1.05, 0, width + 0.2, 0.45, length * 0.92);
  // Low stone parapets with brick gate pillars at ends
  for (const sx of [-1, 1]) {
    b.box(stone, sx * (width * 0.5 - 0.24), 2.38, 0, 0.48, 0.96, length);
    for (const sz of [-1, 1]) {
      b.box(brickCap, sx * (width * 0.5 - 0.2), 2.72, sz * (length * 0.48), 0.78, 1.85, 0.78);
      b.box(stone, sx * (width * 0.5 - 0.2), 3.74, sz * (length * 0.48), 0.94, 0.24, 0.94);
    }
  }
  return b.mesh(tv);
}
