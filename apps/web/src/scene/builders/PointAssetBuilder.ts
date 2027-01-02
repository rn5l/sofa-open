import * as THREE from 'three';
import {
  getAssetDef,
  sampleMacroTerrainHeight,
  type CourseDefinition,
  type GameQuality,
  type StructureEntity
} from '@golf2/golf-core';
import type { StylePackDefinition } from '../../packs/stylePacks';
import {
  buildCaravansBatch,
  buildCoastalVillaBatch,
  buildTennisCourtsBatch,
  coastalPier,
  coastalSeaRock,
  dortmundGrandstand,
  morsumBrickBridge,
  morsumClubhouse,
  morsumFlowerBed,
  norderneyClubhouse,
  norderneyDuneStairs,
  norderneyLighthouse,
  norderneyRunway,
  norderneyShelter,
  PaintedParts,
  syltClubhouse,
  syltHangar,
  syltLighthouse,
  syltShelter,
  westerwinkelBailey,
  westerwinkelCastle,
  westerwinkelClubhouse,
  westerwinkelHalfway,
  westerwinkelOffice,
  westerwinkelStoneBridge
} from '../CourseArchitecture';

export interface BuildStructuresOptions {
  course: CourseDefinition;
  theme: StylePackDefinition;
  quality: GameQuality;
  wallMat: THREE.Material;
  roofMat: THREE.Material;
  glassMat: THREE.Material;
  wallStoneMat: THREE.Material;
  poleMat: THREE.Material;
  flagMat: THREE.Material;
  target: THREE.Group;
  /** Optional hook for future Blender glTF/GLB asset overrides keyed by `glbUrl`. */
  resolveGlbOverride?: (glbUrl: string) => THREE.Object3D | null;
}

/**
 * Unified point- and structure-asset renderer for landmarks, buildings, bridges,
 * flower beds, villas, tennis courts, practice flags, and seawalls/piers.
 * Respects `st.scale` and `st.yaw` uniformly across all structure kinds.
 */
export function buildCourseStructures(opts: BuildStructuresOptions): void {
  const { course, theme, quality, wallMat, roofMat, glassMat, wallStoneMat, poleMat, flagMat, target, resolveGlbOverride } = opts;
  const p = theme.palette;
  const env = course.environment;
  const tv = quality !== 'high';
  const castLandmarkShadow = true;
  const receiveLandmarkShadow = quality === 'high';
  const frame = '#36494a';
  const pane = theme.id === 'golden-hour' ? '#ab9672' : '#66858d';
  const seaY = env?.coastline?.seaLevelY ?? 0;

  const practiceSpots: Array<[number, number]> = [];
  const villaBatch: Array<{ x: number; y: number; z: number; yaw: number; w: number; d: number; h: number }> = [];
  const courtBatch: Array<{ x: number; y: number; z: number; yaw: number; w: number; d: number }> = [];
  const caravanBatch: Array<{ x: number; y: number; z: number; yaw: number; w: number; d: number; h: number }> = [];

  const applyTransform = (obj: THREE.Object3D, st: StructureEntity, yOffset = 0, defaultYaw = 0) => {
    obj.position.set(st.x, sampleMacroTerrainHeight(st.x, st.z) + yOffset, st.z);
    obj.rotation.y = st.yaw ?? defaultYaw;
    const sc = st.scale ?? st.params?.scale ?? 1;
    if (sc !== 1) obj.scale.setScalar(sc);
  };

  for (const st of course.structures ?? []) {
    const assetDef = getAssetDef(st.kind);
    if (assetDef?.glbUrl && resolveGlbOverride) {
      const glbObj = resolveGlbOverride(assetDef.glbUrl);
      if (glbObj) {
        applyTransform(glbObj, st);
        target.add(glbObj);
        continue;
      }
    }

    if (st.kind === 'practice_flag') {
      practiceSpots.push([st.x, st.z]);
    } else if (st.kind === 'grandstand') {
      const stand = dortmundGrandstand(tv, theme.id === 'golden-hour');
      applyTransform(stand, st);
      target.add(stand);
    } else if (st.kind === 'abschlaghaus_arc') {
      const arcGroup = new THREE.Group();
      const arcR = st.radius ?? 64;
      const bayCount = 7;
      for (let i = 0; i < bayCount; i++) {
        const a = -0.72 + (i / (bayCount - 1)) * 1.44;
        const bx = st.x + Math.cos(a) * arcR;
        const bz = st.z + Math.sin(a) * arcR;
        const bay = new THREE.Group();
        bay.position.set(bx, sampleMacroTerrainHeight(bx, bz), bz);
        bay.rotation.y = -a + (st.yaw ?? 0);
        const shelter = new PaintedParts();
        shelter.box(p.clubhouseWall, -2.9, 1.8, 0, 0.36, 4.2, 12.8);
        shelter.add(new THREE.BoxGeometry(8.8, 0.48, 13.4).rotateZ(-0.1), p.clubhouseRoof, 0.4, 4.1, 0);
        for (const z of [-6, -2, 2, 6]) shelter.box(frame, 3.9, 1.74, z, 0.18, 4, 0.18);
        for (const z of [-4, 0, 4]) {
          shelter.box(pane, -2.68, 2.2, z, 0.16, 1.95, 3.65);
          shelter.box('#436953', 1.8, 0.06, z, 3.3, 0.14, 2.5);
        }
        bay.add(shelter.mesh(tv));
        arcGroup.add(bay);
      }
      const sc = st.scale ?? st.params?.scale ?? 1;
      if (sc !== 1) arcGroup.scale.setScalar(sc);
      target.add(arcGroup);
    } else if (st.kind === 'clubhouse' || st.kind === 'lodge') {
      const g = new THREE.Group();
      const w = st.width ?? (st.kind === 'lodge' ? 46 : 16);
      const d = st.depth ?? (st.kind === 'lodge' ? 22 : 38);
      const h = st.height ?? 9.0;
      const main = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      main.position.set(0, h * 0.5, 0);
      main.castShadow = castLandmarkShadow;
      main.receiveShadow = receiveLandmarkShadow;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 2.5, 2.2, d + 2.5), roofMat);
      roof.position.set(0, h + 1.0, 0);
      roof.castShadow = castLandmarkShadow;
      const pitch = new THREE.Mesh(new THREE.ConeGeometry(Math.min(w, d) * 0.72, 4.4, 4), roofMat);
      pitch.rotation.y = Math.PI / 4;
      pitch.scale.set(
        w >= d ? Math.max(1, w / Math.max(1, d)) * 0.9 : 0.95,
        1.0,
        d > w ? (d / Math.max(1, w)) * 0.85 : 0.95
      );
      pitch.position.set(0, h + 3.8, 0);
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(st.kind === 'lodge' ? w * 0.72 : 0.9, 3.4, st.kind === 'lodge' ? 0.9 : d * 0.72),
        glassMat
      );
      glass.position.set(st.kind === 'lodge' ? 0 : w * 0.5 + 0.1, h * 0.52, st.kind === 'lodge' ? d * 0.5 + 0.1 : 0);
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(st.kind === 'lodge' ? w * 0.78 : 7.5, 0.8, st.kind === 'lodge' ? 8 : d * 0.74),
        wallMat
      );
      deck.position.set(st.kind === 'lodge' ? 0 : w * 0.5 + 2.8, 0.4, st.kind === 'lodge' ? d * 0.5 + 3.2 : 0);
      deck.receiveShadow = receiveLandmarkShadow;
      const trim = new PaintedParts();
      const lodge = st.kind === 'lodge';
      const span = (lodge ? w : d) * 0.72;
      for (let i = 0; i <= 8; i++) {
        const offset = (i / 8 - 0.5) * span;
        trim.box(frame, lodge ? offset : w / 2 + 0.56, h * 0.52, lodge ? d / 2 + 0.56 : offset, 0.22, 3.65, 0.22);
      }
      trim.box(
        p.clubhouseRoof,
        lodge ? 0 : w / 2 + 1,
        h * 0.52 + 1.9,
        lodge ? d / 2 + 1 : 0,
        lodge ? span + 1 : 2.2,
        0.3,
        lodge ? 2.2 : span + 1
      );
      g.add(main, roof, pitch, glass, deck, trim.mesh(tv));
      applyTransform(g, st);
      target.add(g);
    } else if (st.kind === 'pavilion') {
      const g = new THREE.Group();
      const pavilion = new PaintedParts();
      pavilion.box(p.clubhouseWall, 0, 3.1, 0, 34, 7.8, 10.5);
      pavilion.box(p.clubhouseRoof, 0, 7.35, 0, 36.5, 0.85, 13.2);
      for (const side of [-1, 1]) {
        for (let i = -3; i <= 3; i++) {
          pavilion.box(pane, i * 4.65, 3.9, side * 5.3, 4.25, 4.3, 0.2);
          pavilion.box(frame, i * 4.65, 3.9, side * 5.44, 0.13, 4.3, 0.16);
        }
      }
      g.add(pavilion.mesh(tv));
      applyTransform(g, st);
      target.add(g);
    } else if (st.kind === 'greenkeeper') {
      const shed = new PaintedParts();
      shed.box(p.clubhouseWall, 0, 1.9, 0, 10, 5, 22);
      shed.box(p.clubhouseRoof, 0, 4.72, 0, 11.4, 0.72, 23.6);
      for (const z of [-7, 0, 7]) {
        shed.box('#475d55', 5.04, 1.72, z, 0.22, 3.55, 5.9);
        shed.box(pane, 5.19, 2.82, z, 0.14, 0.62, 5.3);
      }
      const building = shed.mesh(tv);
      applyTransform(building, st, 0, 0.28);
      target.add(building);
    } else if (st.kind === 'tunnel') {
      const tunnel = new PaintedParts();
      tunnel.box('#222a2b', 0, 0.82, 0, 4.6, 2.2, 0.6);
      for (const x of [-2.46, 2.46]) tunnel.box('#918f85', x, 0.8, 0, 0.58, 2.4, 1.45);
      tunnel.box('#b2afa1', 0, 2, 0, 5.9, 0.44, 1.6);
      const portal = tunnel.mesh(tv);
      applyTransform(portal, st);
      target.add(portal);
    } else if (st.kind === 'seawall' && st.points && st.points.length >= 2) {
      for (let i = 0; i < st.points.length - 1; i++) {
        const a = st.points[i];
        const b = st.points[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.5) continue;
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        const topY = Math.max(seaY + 2.2, sampleMacroTerrainHeight(mx, mz) + 0.55);
        const wallH = Math.max(2.6, topY - seaY + 1.0);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(1.3, wallH, len + 0.4), wallStoneMat);
        seg.position.set(mx, seaY + wallH * 0.5 - 0.6, mz);
        seg.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
        seg.castShadow = castLandmarkShadow;
        seg.receiveShadow = receiveLandmarkShadow;
        target.add(seg);
      }
    } else if (st.kind === 'pier' && st.points && st.points.length >= 2) {
      target.add(coastalPier(st.points, seaY, tv));
    } else if (st.kind === 'sea_rock') {
      const rock = coastalSeaRock(st.radius ?? 14, st.height ?? 5, st.x * 0.13 + st.z * 0.07, seaY, tv);
      rock.position.set(st.x, 0, st.z);
      const sc = st.scale ?? st.params?.scale ?? 1;
      if (sc !== 1) rock.scale.setScalar(sc);
      target.add(rock);
    } else if (st.kind === 'villa') {
      const sc = st.scale ?? st.params?.scale ?? 1;
      villaBatch.push({
        x: st.x,
        y: sampleMacroTerrainHeight(st.x, st.z),
        z: st.z,
        yaw: st.yaw ?? 0,
        w: (st.width ?? 16) * sc,
        d: (st.depth ?? 12) * sc,
        h: (st.height ?? 6.2) * sc
      });
    } else if (st.kind === 'tennis_court') {
      const sc = st.scale ?? st.params?.scale ?? 1;
      courtBatch.push({
        x: st.x,
        y: sampleMacroTerrainHeight(st.x, st.z),
        z: st.z,
        yaw: st.yaw ?? 0,
        w: (st.width ?? 18) * sc,
        d: (st.depth ?? 34) * sc
      });
    } else if (st.kind === 'sylt_clubhouse') {
      const club = syltClubhouse(st.radius ?? 15.5, st.height ?? 5.2, tv);
      applyTransform(club, st, -0.25);
      target.add(club);
    } else if (st.kind === 'sylt_shelter') {
      const hut = syltShelter(tv);
      applyTransform(hut, st, -0.15);
      target.add(hut);
    } else if (st.kind === 'sylt_hangar') {
      const hangar = syltHangar(st.width ?? 44, st.depth ?? 22, st.height ?? 9.5, tv);
      applyTransform(hangar, st, -0.3);
      target.add(hangar);
    } else if (st.kind === 'lighthouse') {
      const tower = syltLighthouse(st.height ?? 38, st.radius ?? 4.2, tv);
      applyTransform(tower, st, -0.4);
      target.add(tower);
    } else if (st.kind === 'morsum_clubhouse') {
      const club = morsumClubhouse(tv);
      applyTransform(club, st, -0.15);
      target.add(club);
    } else if (st.kind === 'norderney_clubhouse') {
      const club = norderneyClubhouse(tv);
      applyTransform(club, st, -0.2);
      target.add(club);
    } else if (st.kind === 'norderney_lighthouse') {
      const lh = norderneyLighthouse(st.height ?? 54.6, st.radius ?? 4.6, tv);
      const mats = Array.isArray(lh.material) ? lh.material : [lh.material];
      for (const m of mats) {
        if ('fog' in m) (m as THREE.MeshLambertMaterial).fog = false;
      }
      applyTransform(lh, st, -0.6);
      target.add(lh);
    } else if (st.kind === 'norderney_shelter') {
      const isRed = (st.params?.seed ?? 0) >= 0.5;
      const hut = norderneyShelter(isRed, tv);
      applyTransform(hut, st, -0.12);
      target.add(hut);
    } else if (st.kind === 'dune_stairs') {
      const yaw = st.yaw ?? 0;
      const sc = st.scale ?? st.params?.scale ?? 1;
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      const baseY = sampleMacroTerrainHeight(st.x, st.z);
      const stairs = norderneyDuneStairs(
        st.width ?? 2.0,
        st.depth ?? 10,
        st.height ?? 3.0,
        tv,
        (localZ) => sampleMacroTerrainHeight(st.x + sinY * localZ * sc, st.z + cosY * localZ * sc) - baseY
      );
      stairs.position.set(st.x, baseY, st.z);
      stairs.rotation.y = yaw;
      if (sc !== 1) stairs.scale.setScalar(sc);
      target.add(stairs);
    } else if (st.kind === 'caravan') {
      const sc = st.scale ?? st.params?.scale ?? 1;
      caravanBatch.push({
        x: st.x,
        y: sampleMacroTerrainHeight(st.x, st.z),
        z: st.z,
        yaw: st.yaw ?? 0,
        w: (st.width ?? 3.4) * sc,
        d: (st.depth ?? 8.2) * sc,
        h: (st.height ?? 2.9) * sc
      });
    } else if (st.kind === 'runway') {
      const rwy = norderneyRunway(st.width ?? 22, st.depth ?? 320, tv);
      applyTransform(rwy, st, 0.08);
      target.add(rwy);
    } else if (st.kind === 'brick_bridge') {
      const bridge = morsumBrickBridge(st.width ?? 3.6, st.depth ?? 7.8, tv);
      applyTransform(bridge, st, -0.12);
      target.add(bridge);
    } else if (st.kind === 'flower_bed') {
      const bed = morsumFlowerBed(st.width ?? 6.5, st.depth ?? 4.2, st.x * 0.17 + st.z * 0.31, tv);
      applyTransform(bed, st, -0.08);
      target.add(bed);
    } else if (st.kind === 'westerwinkel_castle') {
      const castle = westerwinkelCastle(tv);
      applyTransform(castle, st, -0.2);
      target.add(castle);
    } else if (st.kind === 'westerwinkel_bailey') {
      const bailey = westerwinkelBailey(tv);
      applyTransform(bailey, st, -0.2);
      target.add(bailey);
    } else if (st.kind === 'westerwinkel_clubhouse') {
      const club = westerwinkelClubhouse(tv);
      applyTransform(club, st, -0.15);
      target.add(club);
    } else if (st.kind === 'westerwinkel_office') {
      const off = westerwinkelOffice(tv);
      applyTransform(off, st, -0.12);
      target.add(off);
    } else if (st.kind === 'westerwinkel_halfway') {
      const hut = westerwinkelHalfway(tv);
      applyTransform(hut, st, -0.12);
      target.add(hut);
    } else if (st.kind === 'stone_bridge') {
      const bridge = westerwinkelStoneBridge(st.width ?? 5.4, st.depth ?? 22.0, tv);
      applyTransform(bridge, st, -0.35);
      target.add(bridge);
    }
  }

  if (villaBatch.length > 0) {
    target.add(buildCoastalVillaBatch(villaBatch, tv));
  }
  if (courtBatch.length > 0) {
    target.add(buildTennisCourtsBatch(courtBatch, tv));
  }
  if (caravanBatch.length > 0) {
    target.add(buildCaravansBatch(caravanBatch, tv));
  }
  if (practiceSpots.length > 0) {
    const pPoleGeo = new THREE.CylinderGeometry(0.018, 0.02, 2.2, 6);
    const pPoles = new THREE.InstancedMesh(pPoleGeo, poleMat, practiceSpots.length);
    const pFlagGeo = new THREE.PlaneGeometry(0.68, 0.4);
    pFlagGeo.translate(0.34, 0, 0);
    const pFlags = new THREE.InstancedMesh(pFlagGeo, flagMat, practiceSpots.length);
    const pDummy = new THREE.Object3D();
    practiceSpots.forEach(([fx, fz], idx) => {
      const fy = sampleMacroTerrainHeight(fx, fz);
      pDummy.position.set(fx, fy + 1.1, fz);
      pDummy.rotation.set(0, 0, 0);
      pDummy.updateMatrix();
      pPoles.setMatrixAt(idx, pDummy.matrix);

      pDummy.position.set(fx, fy + 1.98, fz);
      pDummy.rotation.set(0, idx * 0.5, 0);
      pDummy.updateMatrix();
      pFlags.setMatrixAt(idx, pDummy.matrix);
    });
    pPoles.instanceMatrix.needsUpdate = true;
    pFlags.instanceMatrix.needsUpdate = true;
    target.add(pPoles, pFlags);
  }
}
