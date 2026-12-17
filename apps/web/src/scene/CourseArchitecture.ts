import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Bake solid colours and local transforms into a single draw per static prop.
export class PaintedParts {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, color: string, x: number, y: number, z: number): void {
    g.translate(x, y, z);
    const count = g.attributes.position.count;
    const rgb = new THREE.Color(color);
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) rgb.toArray(data, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(data, 3));
    this.parts.push(g);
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
