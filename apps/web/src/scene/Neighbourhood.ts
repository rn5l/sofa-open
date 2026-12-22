import * as THREE from 'three';
import { sampleMacroTerrainHeight } from '@golf2/golf-core';

// Street axes traced in the editor's calibrated reference. Roof footprints
// and heights are illustrative. All fronts face the infield (local +Z).
export function neighbourhood(course: 'dortmund' | 'castrop'): THREE.Group {
  // Keep each district in one opaque draw so Three can reject neighbourhoods
  // outside the camera frustum without traversing individual buildings.
  const group = new THREE.Group();
  function finishDistrict() {
    if (!vertices.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.name = course + ' · Stadtkulisse';
    group.add(mesh);
    vertices.length = normals.length = colors.length = 0;
  }
  const vertices: number[] = [];
  const normals: number[] = [];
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
      const ax = q[0] - p[0], ay = q[1] - p[1], az = q[2] - p[2];
      const bx = r[0] - p[0], by = r[1] - p[1], bz = r[2] - p[2];
      const lnx = ay * bz - az * by, lny = az * bx - ax * bz, lnz = ax * by - ay * bx;
      const len = Math.hypot(lnx, lny, lnz) || 1;
      const nx = (lnx * cs - lnz * sn) / len;
      const ny = lny / len;
      const nz = (lnx * sn + lnz * cs) / len;
      for (const [u, v, t] of s ? [p, q, r, p, r, s] : [p, q, r]) {
        vertices.push(x + u * cs - t * sn, y + v, z + u * sn + t * cs);
        normals.push(nx, ny, nz);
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

  // Distant tree belts stay visible even when per-hole woodland is culled.
  // Build rounded multi-ring canopy mounds with smooth radial normals so
  // horizon forests read organically instead of flat-walled blocks.
  function belt(x0: number, z0: number, x1: number, z1: number, height: number) {
    const foliage = ['#385c2f', '#466a31', '#567638', '#3e6234', '#607f3a', '#4d6b2b'];
    const segs = 8;
    const crownMound = (cx: number, cy: number, cz: number, rx: number, rz: number, h: number, hex: string, shade = 1) => {
      paint.set(hex).multiplyScalar(shade);
      const rings: Array<[number, number, number]> = [
        [1.04, -5.5, 0.56],
        [0.95, h * 0.42, 0.80],
        [0.64, h * 0.82, 0.99],
      ];
      const pushV = (j: number, rScale: number, up: number, light: number, nyBias: number) => {
        const angle = (j % segs) * (Math.PI * 2 / segs);
        const wobble = 1 + 0.08 * Math.sin(angle * 3 + cx * 0.07 + cz * 0.05);
        const ca = Math.cos(angle), sa = Math.sin(angle);
        vertices.push(cx + rx * rScale * wobble * ca, cy + up, cz + rz * rScale * wobble * sa);
        const nx = ca * rScale, ny = nyBias, nz = sa * rScale;
        const len = Math.hypot(nx, ny, nz) || 1;
        normals.push(nx / len, ny / len, nz / len);
        colors.push(paint.r * light, paint.g * light, paint.b * light * (1 - 0.08 * Math.max(0, nyBias)));
      };
      const pushApex = () => {
        vertices.push(cx, cy + h, cz);
        normals.push(0, 1, 0);
        colors.push(paint.r * 1.12, paint.g * 1.12, paint.b * 1.02);
      };
      for (let r = 0; r < rings.length - 1; r++) {
        const [rs0, y0, l0] = rings[r];
        const [rs1, y1, l1] = rings[r + 1];
        const ny0 = r === 0 ? 0.12 : 0.48;
        const ny1 = r === 0 ? 0.48 : 0.78;
        for (let j = 0; j < segs; j++) {
          pushV(j, rs0, y0, l0, ny0);
          pushV(j, rs1, y1, l1, ny1);
          pushV(j + 1, rs0, y0, l0, ny0);
          pushV(j + 1, rs0, y0, l0, ny0);
          pushV(j, rs1, y1, l1, ny1);
          pushV(j + 1, rs1, y1, l1, ny1);
        }
      }
      const [topR, topY, topL] = rings[rings.length - 1];
      for (let j = 0; j < segs; j++) {
        pushV(j, topR, topY, topL, 0.78);
        pushApex();
        pushV(j + 1, topR, topY, topL, 0.78);
      }
    };

    const count = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 15));
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const x = x0 + t * (x1 - x0) + (random() - 0.5) * 9;
      const z = z0 + t * (z1 - z0) + (random() - 0.5) * 11;
      const y = sampleMacroTerrainHeight(x, z);
      const h = height * (0.62 + 0.62 * random());
      const rx = 11 + random() * 7;
      const rz = rx * (0.82 + random() * 0.28);
      const hex = pick(foliage);
      crownMound(x, y, z, rx, rz, h, hex, 0.94 + random() * 0.14);
      // Stagger a lower shoulder crown and occasional under-shrub for a rich undulating ridge
      if (random() < 0.78) {
        const yaw = random() * Math.PI * 2;
        const off = rx * 0.55;
        const sx = x + Math.cos(yaw) * off;
        const sz = z + Math.sin(yaw) * off;
        crownMound(sx, sampleMacroTerrainHeight(sx, sz), sz,
          rx * 0.72, rz * 0.72, h * (0.58 + random() * 0.25), pick(foliage), 0.86 + random() * 0.14);
      }
      if (random() < 0.42) {
        const yaw = random() * Math.PI * 2;
        const off = rx * 0.7;
        const ux = x + Math.cos(yaw) * off;
        const uz = z + Math.sin(yaw) * off;
        crownMound(ux, sampleMacroTerrainHeight(ux, uz), uz,
          rx * 0.58, rz * 0.58, h * 0.38, pick(foliage), 0.72 + random() * 0.12);
      }
    }
  }
  if (course === 'dortmund') {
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

    belt(-423, -223, 620, -243, 10);
    belt(-422, -216, -442, 218, 8);
    belt(-435, 205, -194, 215, 8);
    belt(-192, 220, 547, 211, 7);
    belt(551, 215, 722, 159, 10);
    belt(697, -247, 701, 204, 19);
    belt(628, -244, 701, -219, 14);

  } else {
    // Castrop aerial reference, half-size (1173 x 864). The open fields
    // either side of the Hellweg and below B4 are deliberately left open.
    const metres = 110 / 69;
    const east = (u: number) => (u - 586.5) * metres;
    const south = (v: number) => (v - 432) * metres;
    function street(u: number, v: number, endU: number, endV: number, count: number, floors = 2) {
      const dx = endU - u, dz = endV - v;
      const yaw = Math.atan2(dz, dx);
      const width = Math.hypot(dx, dz) * metres / count;
      for (let i = 0; i < count; i++) {
        const f = (i + .5) / count;
        const x = east(u + dx * f), z = south(v + dz * f);
        building(x, z, yaw, width * (.64 + random() * .24), 11 + random() * 4,
          floors + (random() < .24 ? 1 : 0), 'house');
      }
    }
    // Northwest residential area and farmstead above A1.
    street(47, 369, 122, 200, 10);
    street(116, 196, 286, 53, 12, 3);
    street(68, 254, 189, 113, 10);
    street(199, 98, 306, 12, 8);
    building(east(378), south(93), -.52, 33, 17, 2, 'hall');
    building(east(346), south(83), -.52, 18, 12, 2, 'house');

    finishDistrict();

    // Frohlinde, from Bokenkreuz to Stickel. Reverse southern frontages
    // so the windowed façades face the golf course.
    street(576, 529, 507, 544, 5);
    street(681, 637, 578, 544, 9);
    street(770, 549, 674, 544, 6);
    street(945, 535, 775, 549, 10);
    finishDistrict();
    street(943, 586, 718, 597, 13);
    street(961, 651, 785, 618, 10);
    street(793, 691, 560, 628, 13);
    street(951, 738, 699, 712, 13);
    street(1139, 691, 1018, 705, 7);
    street(979, 806, 847, 751, 8);
    finishDistrict();
    // Industrial roofs west of C3 and C4.
    for (const v of [653, 693, 776, 812]) building(east(30), south(v), -1.55, 51, 72, 3, 'hall');

    // Screen distant gaps when detailed woodland is outside the active corridor.
    function trees(u: number, v: number, endU: number, endV: number, h: number) {
      belt(east(u), south(v), east(endU), south(endV), h);
    }
    finishDistrict();
    trees(38, 410, 155, 252, 12);
    trees(154, 255, 288, 117, 14);
    trees(45, 490, 413, 242, 11);
    trees(385, 214, 471, 182, 9);
    trees(310, 54, 491, -13, 14);
    trees(450, 181, 492, 52, 10);
    finishDistrict();
    trees(513, 25, 532, -22, 16);
    trees(530, -60, 1070, -38, 20);
    finishDistrict();
    trees(1008, 8, 1146, 418, 22);
    trees(1106, 423, 1206, 395, 15);
    trees(710, 254, 976, 271, 17);
    finishDistrict();
    trees(535, 517, 716, 798, 17);
    trees(451, 485, 509, 661, 16);
    trees(632, 530, 952, 521, 9);
    trees(506, 601, 952, 663, 11);
    trees(610, 721, 866, 868, 18);
    finishDistrict();
    trees(230, 883, 773, 863, 19);
    trees(85, 647, 83, 846, 17);
    trees(-8, 453, 2, 633, 19);
  }

  finishDistrict();
  return group;
}
