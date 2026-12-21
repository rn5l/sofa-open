import * as THREE from 'three';

export type WoodlandSite = { x: number; y: number; z: number; seed: number };

// Overlapping lobes form one crown, with shaded lower branches and a
// separate low shrub layer. Reuse one opaque geometry for every layer.
export function summerWood(sites: WoodlandSite[], detail: 0 | 1 | 2): THREE.InstancedMesh {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const position = geo.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const ripple = Math.sin(9 * x + 3 * z) * Math.cos(7 * y - 5 * z);
    const r = 1 + .13 * ripple;
    position.setXYZ(i, r * x, r * y, r * z);
    const light = .72 + .28 * y + .09 * ripple;
    colors.push(light, light, light * (1 - .14 * y));
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const branches = detail === 2 ? 4 : detail;
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }),
    sites.length * (detail === 0 ? 1 : branches + 2));
  mesh.name = 'Castrop · Sommerwald';
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const palette = [0x406429, 0x658237, 0x355d32, 0x799438, 0x49733b, 0x536e22];
  let index = 0;
  for (const { x, y, z, seed } of sites) {
    const angle = seed * 149;
    const h = 9 + 9 * seed;
    const radius = 4.7 + 1.1 * Math.sin(angle);
    const color = palette[Math.floor(seed * palette.length)];
    function lobe(yaw: number, offset: number, up: number, width: number, height: number, light: number) {
      dummy.position.set(x + offset * Math.cos(yaw), y + up, z + offset * Math.sin(yaw));
      dummy.rotation.y = yaw;
      dummy.scale.set(width, height, width * .92);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index++, tint.setHex(color).multiplyScalar(light));
    }
    // One broad silhouette per distant edge site, 20 triangles.
    if (detail === 0) {
      lobe(angle, 0, h * .46, radius * 1.8, h * .72, 1);
      continue;
    }
    lobe(angle, 0, h * .62, radius, h * .43, 1);

    for (let j = 0; j < branches; j++) {
      const yaw = angle + j * 2.4;
      lobe(yaw, radius * .62, h * (.46 + .15 * Math.cos(yaw)), radius * .76, h * .32, .78 + .22 * Math.cos(yaw));
    }
    lobe(angle + 1, 2, 1.1, 4.3, 2.3 + seed, .75);
  }
  mesh.computeBoundingSphere();
  return mesh;
}

// A solid stand needs individual crowns only at its perimeter. Join adjacent
// sites with a low-poly canopy so elevated tees and flyovers still see foliage.
export class WoodlandGrid {
  private readonly sites = new Map<number, WoodlandSite & { near: boolean }>();
  private readonly roof: number[] = [];
  private readonly near: WoodlandSite[] = [];
  private readonly far: WoodlandSite[] = [];
  // Grid indices are in metres / spacing, well within ±32767 on every course.
  private readonly stride = 65536;

  add(i: number, j: number, site: WoodlandSite, near: boolean): void {
    this.sites.set(i * this.stride + j, { ...site, near });
  }

  build(group: THREE.Group, detailed: boolean): void {
    const grid = this.sites, step = this.stride;
    const vertex = (p: WoodlandSite) => this.roof.push(p.x, p.y + 9 + p.seed * 5, p.z);
    for (const [k, a] of grid) {
      const b = grid.get(k + 1), c = grid.get(k + step), d = grid.get(k + step + 1);
      const full = b && c && d;
      if (full) {
        vertex(a); vertex(b); vertex(c);
        vertex(c); vertex(b); vertex(d);
      }
      if (full && grid.has(k - 1) && grid.has(k - step) && grid.has(k - step - 1)
          && grid.has(k - step + 1) && grid.has(k + step - 1)) continue;
      (a.near ? this.near : this.far).push(a);
    }
    if (this.near.length) group.add(summerWood(this.near, detailed ? 2 : 1));
    if (this.far.length) group.add(summerWood(this.far, 0));
    if (!this.roof.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.roof, 3));
    geo.computeVertexNormals();
    const canopy = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x42602c }));
    canopy.name = 'Sommerwald · Kronendach';
    group.add(canopy);
  }
}
