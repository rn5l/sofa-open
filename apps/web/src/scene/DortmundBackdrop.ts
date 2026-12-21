import * as THREE from 'three';
import { sampleMacroTerrainHeight } from '@golf2/golf-core';

// Street axes traced in the editor's calibrated reference. Roof footprints
// and heights are illustrative. All fronts face the infield (local +Z).
export function dortmundBackdrop(): THREE.Mesh {
  const vertices: number[] = [];
  const colors: number[] = [];
  const paint = new THREE.Color();
  const brick = ['#b77859', '#c69978', '#d2bb98', '#b76f51', '#e3d6b7'];
  const tiles = ['#91442f', '#b2583d', '#864535', '#714438', '#a54832'];
  const slate = ['#475159', '#535659', '#697173', '#564d4b'];
  let seed = 113;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const pick = (palette: string[]) => palette[Math.floor(random() * palette.length)];

  type Style = 'house' | 'hall' | 'garden' | 'block';
  function building(x: number, z: number, angle: number, w: number, d: number, floors: number, style: Style) {
    const cs = Math.cos(angle), sn = Math.sin(angle);
    const y = sampleMacroTerrainHeight(x, z);
    const h = floors * 3.2;
    const a = w / 2, b = d / 2;
    const hall = style === 'hall', garden = style === 'garden';
    const wall = garden ? '#997b59' : hall ? pick(['#a69b88', '#b9b7a9', '#987658']) : pick(brick);
    const roof = style === 'house' && random() < .76 ? pick(tiles) : pick(slate);
    type Point = [number, number, number];
    function face(color: string, p: Point, q: Point, r: Point, s?: Point) {
      paint.set(color);
      for (const [u, v, t] of s ? [p, q, r, p, r, s] : [p, q, r]) {
        vertices.push(x + u * cs - t * sn, y + v, z + u * sn + t * cs);
        colors.push(paint.r, paint.g, paint.b);
      }
    }
    const ridge = garden ? 1 : hall ? 1.6 : style === 'block' ? .45 : 3.4;
    for (const sign of [-1, 1]) {
      const l = -sign * a, r = sign * a, front = sign * b;
      face(wall, [l,-4,front], [r,-4,front], [r,h,front], [l,h,front]);
      face(wall, [r,-4,front], [r,-4,-front], [r,h,-front], [r,h,front]);
      face(wall, [r,h,front], [r,h,-front], [r,h+ridge,0]);
      const over = sign * .38;
      face(roof, [l-over,h-.12,front+over], [r+over,h-.12,front+over],
        [r+over,h+ridge,0], [l-over,h+ridge,0]);
    }
    if (garden) return;
    // Flush panes use only two triangles each. No glass sorting or shadows.
    const bays = Math.max(2, Math.floor(w / (hall ? 6 : 3.7)));
    for (let row = hall ? floors - 1 : 0; row < floors; row++) {
      const sill = row * 3.2 + .9;
      for (let j = 0; j < bays; j++) {
        const u = -a + (j + .5) * w / bays;
        const span = (hall ? .43 : .27) * w / bays;
        const f = b + .08;
        face(random() < .18 ? '#a4b2ad' : '#435866', [u-span,sill,f], [u+span,sill,f],
          [u+span,sill+1.6,f], [u-span,sill+1.6,f]);
      }
    }
    if (style === 'house') {
      const top = h + ridge + 1.1;
      face('#74493d', [-a+2,h,.7], [-a+3,h,.7], [-a+3,top,.7], [-a+2,top,.7]);
    }
  }

  // Nußbaumweg: red tiled residential rows with breaks at side streets.
  for (const z of [-108, -67, -10, 32, 83, 125]) {
    building(-467 - .1 * z, z, -1.47, 34, 13, 3, 'house');
  }
  // Railway allotments in the northwest and the larger roofs at Wambel Yard.
  for (let i = 0; i < 38; i++) {
    building(-393 + 17 * (i % 19), -250 - Math.floor(i / 19) * 28 - random() * 12,
      -.09, 6 + random() * 4, 6, 1, 'garden');
  }
  for (let i = 0; i < 5; i++) building(-40 + i * 36, -286, 0, 31, 23, 3, 'hall');
  // Rennweg: long shed roofs and a separate group of shorter buildings.
  for (let i = 0; i < 8; i++) building(63 + 24 * i, 261 + random() * 5, Math.PI, 21, 49, 3, 'hall');
  for (let i = 0; i < 4; i++) building(308 + i * 29, 244, Math.PI - .08, 24, 16, 2, 'house');

  // Beyond the cropped image, suggest the rest of the neighbourhood with
  // staggered apartment blocks. Leave the eastern cemetery densely wooded.
  for (let i = 0; i < 13; i++) {
    building(-359 + i * 55, -326 + random() * 14, -.04, 31 + random() * 17, 18, 4 + i % 4, 'block');
    building(-318 + i * 65, 305 + random() * 23, Math.PI, 35 + random() * 17, 19, 3 + i % 3, 'block');
  }
  for (let i = 0; i < 10; i++) building(-521, -255 + i * 56, -Math.PI / 2, 43, 19, 4 + i % 3, 'block');

  for (let i = 0; i < 7; i++) {
    building(353 + 54 * i, -316 + random() * 14, .08, 32 + random() * 14, 17, 4 + i % 4, 'block');
    building(548 + 50 * i, 305 + random() * 32, Math.PI - .24, 37, 17, 3 + i % 3, 'house');
  }
  for (let i = 0; i < 4; i++) {
    building(-496 + 43 * i, 265 + 13 * i, Math.PI + .32, 34, 15, 3 + i % 2, 'house');
  }

  // Low distant tree belts stay visible even when the per-hole woodland
  // is culled. Use opaque tapered hexagons in the same static draw.
  function belt(x0: number, z0: number, x1: number, z1: number, height: number) {
    const count = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 17);
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const x = x0 + t * (x1 - x0) + random() * 6;
      const z = z0 + t * (z1 - z0) + random() * 8;
      const y = sampleMacroTerrainHeight(x, z);
      const h = height * (.55 + .65 * random());
      const radius = 11 + random() * 7;
      paint.set(pick(['#385439', '#506438', '#617440', '#3b5f40', '#566f39']));
      const vertex = (j: number, scale: number, up: number) => {
        const angle = j * Math.PI / 3;
        vertices.push(x + radius * scale * Math.cos(angle), y + up, z + radius * scale * Math.sin(angle));
        const light = up < 0 ? .54 : up === h ? 1.2 : .86;
        colors.push(paint.r * light, paint.g * light, paint.b * light);
      };
      for (let j = 0; j < 6; j++) {
        vertex(j, 1, -6); vertex(j, .81, h * .7); vertex(j + 1, 1, -6);
        vertex(j + 1, 1, -6); vertex(j, .81, h * .7); vertex(j + 1, .81, h * .7);
        vertex(j, .81, h * .7); vertex(j, 0, h); vertex(j + 1, .81, h * .7);
      }
    }
  }
  belt(-423, -223, 620, -243, 10);
  belt(-422, -216, -442, 218, 8);
  belt(-435, 205, -194, 215, 8);
  belt(-192, 220, 547, 211, 7);
  belt(551, 215, 722, 159, 10);
  belt(697, -247, 701, 204, 19);
  belt(628, -244, 701, -219, 14);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'Wambel · Stadtkulisse';
  return mesh;
}
