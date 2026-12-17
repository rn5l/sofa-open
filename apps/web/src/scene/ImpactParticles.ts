import * as THREE from 'three';

// One reusable draw for short bursts. No work or transparent overdraw between impacts.
export class ImpactParticles {
  private readonly positions = new THREE.BufferAttribute(new Float32Array(24 * 3), 3);
  private readonly velocities = new Float32Array(24 * 3);
  private readonly material = new THREE.PointsMaterial({ transparent: true, depthWrite: false });
  readonly points = new THREE.Points(new THREE.BufferGeometry(), this.material);
  private age = 0;
  private duration = 0;

  constructor() {
    this.points.geometry.setAttribute('position', this.positions.setUsage(THREE.DynamicDrawUsage));
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  emit(origin: THREE.Vector3, kind: 'grass' | 'bunker' | 'water', yaw: number, power: number): void {
    const splash = kind === 'water';
    const sand = kind === 'bunker';
    this.age = 0;
    this.duration = splash ? 0.8 : sand ? 0.55 : 0.36;
    this.material.color.set(splash ? '#c1f5ff' : sand ? '#f5daa3' : '#93ba55');
    this.material.size = splash ? 0.13 : 0.055;
    this.points.position.copy(origin);
    this.points.visible = true;
    const count = splash ? 24 : sand ? 18 : 10;
    this.points.geometry.setDrawRange(0, count);
    for (let i = 0; i < count; i++) {
      const angle = yaw + (Math.random() - 0.5) * (splash ? Math.PI * 2 : 1.65);
      const speed = (0.5 + Math.random() * 2.5) * power;
      this.velocities[i * 3] = Math.sin(angle) * speed;
      this.velocities[i * 3 + 1] = (0.45 + Math.random() * 0.55) * this.duration * 4.9;
      this.velocities[i * 3 + 2] = Math.cos(angle) * speed;
    }
  }

  update(dt: number): void {
    if (!this.points.visible) return;
    this.age += dt;
    if (this.age >= this.duration) {
      this.points.visible = false;
      return;
    }
    const t = this.age;
    for (let i = 0; i < this.points.geometry.drawRange.count; i++) {
      const k = i * 3;
      this.positions.setXYZ(i, this.velocities[k] * t, (this.velocities[k + 1] - 4.9 * t) * t,
        this.velocities[k + 2] * t);
    }
    this.positions.needsUpdate = true;
    this.material.opacity = 0.95 * (1 - (t / this.duration) ** 2);
  }
}
