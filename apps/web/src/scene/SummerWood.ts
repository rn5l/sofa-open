import * as THREE from 'three';

export type WoodlandSite = { x: number; y: number; z: number; seed: number };

// Overlapping lobes form one crown with smooth organic normals, shaded lower
// branches, and a low shrub layer. Reuse one opaque geometry for every layer.
export function summerWood(sites: WoodlandSite[], detail: 0 | 1 | 2, rich = false): THREE.InstancedMesh {
  const geo = new THREE.IcosahedronGeometry(1, detail === 0 ? 0 : 1);
  const position = geo.getAttribute('position');
  const normals: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const ripple = Math.sin(9 * x + 3 * z) * Math.cos(7 * y - 5 * z);
    const r = 1 + .11 * ripple;
    const vx = r * x, vy = r * y, vz = r * z;
    position.setXYZ(i, vx, vy, vz);
    // Smooth ellipsoidal crown normal eliminates harsh triangular facets at every LOD.
    const nx = x + 0.08 * ripple * x;
    const ny = y * 1.15 + 0.22;
    const nz = z + 0.08 * ripple * z;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    normals.push(nx / nLen, ny / nLen, nz / nLen);
    const light = .70 + .30 * y + .07 * ripple;
    colors.push(light, light, light * (1 - .14 * Math.max(0, y)));
  }
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  // high (detail=2): 6 rich smooth lobes (480 tris vs old 1920 tris, 4x lighter)
  // tv/med rich (detail=1, rich): 3 smooth lobes (240 tris) on courses with FPS headroom (e.g. Dortmund)
  // tv/med fast (detail=1): 2 smooth lobes (160 tris) on heavy courses (e.g. Castrop)
  // far (detail=0): 1 smooth broad crown (20 tris)
  const branches = detail === 2 ? 4 : rich && detail === 1 ? 1 : 0;
  const instancesPerSite = detail === 0 ? 1 : branches + 2;
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }),
    sites.length * instancesPerSite);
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
    // One broad smooth silhouette per distant edge site, 20 triangles.
    if (detail === 0) {
      lobe(angle, 0, h * .46, radius * 1.85, h * .70, 1);
      continue;
    }
    lobe(angle, 0, h * .60, radius * (detail === 1 ? 1.18 : 1.05), h * .46, 1.02);

    for (let j = 0; j < branches; j++) {
      const yaw = angle + j * (branches === 4 ? 1.57 : 2.8);
      lobe(yaw, radius * .62, h * (.46 + .15 * Math.cos(yaw)), radius * .78, h * .34, .80 + .20 * Math.cos(yaw));
    }
    lobe(angle + 1.2, 1.8, 1.6, radius * (detail === 1 ? 1.08 : .94), 3.0 + seed * 1.2, .76);
  }
  mesh.computeBoundingSphere();
  return mesh;
}

// A solid stand needs individual crowns only at its perimeter. Join adjacent
// sites with a low-poly canopy so elevated tees and flyovers still see foliage.
export class WoodlandGrid {
  private readonly sites = new Map<number, WoodlandSite & { near: boolean }>();
  private readonly roof: number[] = [];
  private readonly roofColors: number[] = [];
  private readonly near: WoodlandSite[] = [];
  private readonly far: WoodlandSite[] = [];
  // Grid indices are in metres / spacing, well within ±32767 on every course.
  private readonly stride = 65536;

  add(i: number, j: number, site: WoodlandSite, near: boolean): void {
    this.sites.set(i * this.stride + j, { ...site, near });
  }

  build(group: THREE.Group, detailed: boolean, rich = false): void {
    const grid = this.sites, step = this.stride;
    const tint = new THREE.Color();
    const palette = [0x3b5927, 0x4b6a2f, 0x35532c, 0x567234];
    const vertex = (p: WoodlandSite) => {
      this.roof.push(p.x, p.y + 9 + p.seed * 5, p.z);
      tint.setHex(palette[Math.floor(p.seed * palette.length)]).multiplyScalar(.88 + p.seed * .22);
      this.roofColors.push(tint.r, tint.g, tint.b);
    };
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
    if (this.near.length) group.add(summerWood(this.near, detailed ? 2 : 1, rich));
    if (this.far.length) group.add(summerWood(this.far, 0));
    if (!this.roof.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.roof, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.roofColors, 3));
    geo.computeVertexNormals();
    const canopy = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    canopy.name = 'Sommerwald · Kronendach';
    group.add(canopy);
  }
}
