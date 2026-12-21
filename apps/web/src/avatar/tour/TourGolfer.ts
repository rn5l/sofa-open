import * as THREE from 'three';
import type { AvatarStyle, ClubSpec, GameQuality } from '@golf2/golf-core';
import type { AvatarConfig } from '../GolferAvatar';
import { batch, dress, palette, part } from './model';
import { arm, equipment } from './equipment';

const swingAxis = new THREE.Vector3(0, -0.51, -0.86).normalize();
const shoulderCenter = new THREE.Vector3(0, 1.3, 0.16);
const address = new THREE.Vector3(-0.1, 0.826, 0.39);
export const ballDistance = address.z + 0.53 + 0.054;

export class TourGolfer {
  public readonly root = new THREE.Group();
  private readonly colors = palette();
  private readonly torso = part(this.root, 0, 0.94);
  private readonly head = part(this.torso, 0, 0.66, 0.032);
  private readonly legs;
  private readonly arms;
  private readonly club;

  public groundDelta = 0;
  private lean = 0.38;
  private width = 1;
  private thickness = 1;
  private isFemale = false;
  constructor(config: AvatarConfig, quality: GameQuality = 'high') {
    // All geometry is built once. Preserve the same joint layout and grip on every tier.
    for (const material of Object.values(this.colors)) material.userData.quality = quality;
    this.legs = dress(this.root, this.torso, this.head, this.colors);
    this.arms = [arm(this.root, this.colors), arm(this.root, this.colors)];
    this.club = equipment(this.root, this.colors);
    batch(this.root);
    this.configure(config);
    this.club.iron.visible = this.club.putter.visible = false;
    this.pose(0, 0);
  }
  public configure(config: AvatarConfig) {
    const c = this.colors,
      colors = config.colors;
    const isFemale = config.gender === 'female';
    this.isFemale = isFemale;
    const showSkirt = config.skirt ?? isFemale;
    const headwear = config.headwear ?? (config.visor ? 'visor' : 'cap');
    this.legs.skirt.visible = showSkirt;
    this.legs.trousersTop.visible = !showSkirt && !isFemale;
    this.legs.femaleTrousersTop.visible = !showSkirt && isFemale;
    this.legs.long.visible = !showSkirt && !config.shorts;
    this.legs.short.visible = !showSkirt && !!config.shorts;
    this.legs.maleHead.visible = !isFemale;
    this.legs.femaleHead.visible = isFemale;
    this.legs.maleTorso.visible = !isFemale;
    this.legs.femaleTorso.visible = isFemale;
    this.legs.maleShirtWrap.visible = !isFemale;
    this.legs.femaleShirtWrap.visible = isFemale;
    this.legs.capGroup.visible = headwear === 'cap';
    this.legs.visorGroup.visible = headwear === 'visor';
    this.legs.hairCrownMale.visible = !isFemale && headwear !== 'cap';
    this.legs.hairCrownFemale.visible = isFemale && headwear !== 'cap';
    c.cap.color.set(colors.cap);
    c.trim.color.copy(c.cap.color).multiplyScalar(0.52);
    c.polo.color.set(colors.shirt);
    c.seam.color.copy(c.polo.color).multiplyScalar(0.46);
    c.body.color.set(colors.panel ?? '#f7fbff');
    c.pants.color.set(colors.pants);
    c.hair.color.set(colors.hair ?? (isFemale ? '#a6824e' : '#412622'));
    c.brow.color.copy(c.hair.color).multiplyScalar(0.68);
    c.skin.color.set(colors.skin);
    c.rose.color.copy(c.skin.color).multiply(new THREE.Color('#dfaa96'));
    c.glove.color.set(colors.glove);
    c.shoes.color.set(colors.shoes);
    const torsoW = config.torsoWidth * (isFemale ? 0.94 : 1);
    const headS = config.headScale * (isFemale ? 1.01 : 1);
    this.lean = THREE.MathUtils.degToRad(config.stanceLeanDeg);
    this.width = config.shoulderWidth * (isFemale ? 0.90 : 1);
    this.thickness = config.armThickness * (isFemale ? 0.80 : 1);
    this.torso.scale.x = torsoW;
    this.head.scale.setScalar(headS);
    this.head.scale.x /= torsoW;
    this.setStyle(config.style);
  }
  public grip(target: THREE.Vector3) {
    return this.club.pivot.getWorldPosition(target);
  }
  // Blend the hem into the stationary belt and let the upper rings follow the chest.
  private readonly torsoInverse = new THREE.Matrix4();
  private readonly fabricPoint = new THREE.Vector3();
  private readonly fixedPoint = new THREE.Vector3();
  private fitPolo() {
    this.torso.updateMatrix();
    const inverse = this.torsoInverse.copy(this.torso.matrix).invert();
    const shirt = this.isFemale ? this.legs.femaleShirt : this.legs.shirt;
    const rest = this.isFemale ? this.legs.femaleRest : this.legs.rest;
    const pos = shirt.geometry.attributes.position;
    const v = this.fabricPoint, fixed = this.fixedPoint;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(rest, i);
      const weight = 1 - THREE.MathUtils.smoothstep(v.y, 0.012, 0.255);
      fixed.copy(v).add(this.torso.position).applyMatrix4(inverse);
      v.lerp(fixed, weight);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    shirt.geometry.computeVertexNormals();
    shirt.geometry.computeBoundingSphere();
  }
  public reference() {
    this.torso.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.fitPolo();
    this.club.pivot.visible = false;
    this.arms.forEach(({ bend: shapeArm, palm }, i) => {
      const s = i === 0 ? 1 : -1;
      const shoulder = new THREE.Vector3(s * 0.18 * this.width * this.torso.scale.x, 1.305, 0);
      const elbow = new THREE.Vector3(s * 0.45, 1.305, 0);
      const wrist = new THREE.Vector3(s * 0.665, 1.305, 0);
      shapeArm(shoulder, elbow, wrist, this.thickness);
      palm.visible = true;
      palm.scale.x = s;
      palm.position.copy(wrist);
    });
  }
  public setStyle(style: AvatarStyle) {
    for (const m of Object.values(this.colors)) {
      m.transparent = style === 'translucent';
      m.opacity = m.transparent ? 0.72 : 1;
      m.needsUpdate = true;
    }
  }

  public setClubVisual(club: ClubSpec) {
    const { wood, iron, putter } = this.club;
    wood.visible = club.id === 'driver' || club.id === '3w';
    putter.visible = !!club.isPutter;
    iron.visible = !wood.visible && !putter.visible;
    wood.scale.set(1, club.id === '3w' ? 0.86 : 1, club.id === '3w' ? 0.91 : 1);
  }
  public pose(phase: number, faceAngleDeg: number, breathe = 0) {
    this.club.pivot.visible = true;
    // The host uses negative phases on the way back and +0.14 at impact.
    const pose = phase < 0 ? -phase : phase <= 0.14 ? 0 : -(phase - 0.14) / 0.86;
    const p = this.club.putter.visible ? pose * 0.2 : pose;
    this.torso.rotation.set(this.lean + breathe * 0.16, -p * 1.12, -p * 0.16);
    this.fitPolo();
    this.head.rotation.set(0.08 - breathe * 0.16, p * 0.77, 0.04 * p);
    const { pivot, wrists, heads } = this.club;
    pivot.position
      .copy(address)
      .sub(shoulderCenter)
      .applyAxisAngle(swingAxis, p * 1.72)
      .add(shoulderCenter);
    pivot.position.y += this.groundDelta + 0.013 + 0.09 * p * p;
    pivot.position.z += 0.2 * p * p;
    const contact = THREE.MathUtils.clamp(phase / 0.14, 0, 1);
    pivot.position.x += contact * (this.club.iron.visible ? 0.021 : 0.013);
    if (this.club.putter.visible) pivot.position.y += 0.01;
    pivot.quaternion.setFromAxisAngle(swingAxis, p * (this.club.putter.visible ? 1.72 : 2.74));
    heads.rotation.y = THREE.MathUtils.degToRad(faceAngleDeg);
    // Limit reach before solving either elbow, moving the entire club as one piece.
    const shoulders = [1, -1].map((s) =>
      new THREE.Vector3(s * 0.18 * this.width, 0.365, 0).applyMatrix4(this.torso.matrix),
    );
    const offsets = wrists.map((w) => w.clone().applyQuaternion(pivot.quaternion));
    for (let i = 0; i < 2; i++) {
      const reach = pivot.position.clone().add(offsets[i]).sub(shoulders[i]);
      const extra = Math.max(0, reach.length() - 0.578) * THREE.MathUtils.smoothstep(Math.abs(p), 0, 0.38);
      pivot.position.addScaledVector(reach.normalize(), -extra);
    }
    this.arms.forEach(({ bend: shapeArm, palm }, i) => {
      palm.visible = false;
      const s = i === 0 ? 1 : -1;
      const shoulder = shoulders[i];
      const wrist = offsets[i].add(pivot.position);
      const axis = wrist.clone().sub(shoulder);
      const length = axis.length();
      axis.normalize();
      // Project an outward elbow direction onto the two-bone IK plane.
      const bend = new THREE.Vector3(s * 0.75, -0.52, -0.72);
      bend.addScaledVector(axis, -bend.dot(axis)).normalize();
      const depth = Math.sqrt(Math.max(0.0004, 0.281 ** 2 - (length / 2) ** 2));
      const elbow = shoulder.clone().lerp(wrist, 0.5).addScaledVector(bend, depth);
      shapeArm(shoulder, elbow, wrist, this.thickness);
    });
  }
}
