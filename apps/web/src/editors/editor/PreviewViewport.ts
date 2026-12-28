import * as THREE from 'three';
import {
  getPinPosition,
  sampleMacroTerrainHeight,
  type GameQuality,
  type HoleDefinition,
  type Vec2
} from '@golf2/golf-core';
import { CourseBuilder } from '../../scene/CourseBuilder';
import type { CullMode } from '../../scene/builders/AreaAssetBuilder';
import { createThemedSkyDomeTexture, resolveCourseTheme, type CourseThemeId } from '../../scene/themes';
import type { PreviewCameraPreset } from './types';

export class PreviewViewport {
  public readonly scene = new THREE.Scene();
  public readonly camera = new THREE.PerspectiveCamera(48, 1.5, 0.5, 3200);
  public readonly renderer: THREE.WebGLRenderer;
  public readonly courseBuilder: CourseBuilder;

  private readonly canvas: HTMLCanvasElement;
  private readonly skyMesh: THREE.Mesh;
  private readonly hemiLight = new THREE.HemisphereLight('#dceefb', '#48663a', 0.9);
  private readonly sunLight = new THREE.DirectionalLight('#fff2d2', 1.45);

  private yaw = 0.72;
  private pitch = 0.56;
  private dist = 96;
  private focusPoint: Vec2 = { x: 0, z: 0 };
  private dirty = true;
  private orbiting = false;
  private lastX = 0;
  private lastY = 0;

  private quality: GameQuality = 'high';
  private cullMode: CullMode = 'course-wide';

  constructor(canvas: HTMLCanvasElement, initialThemeId: CourseThemeId = 'golden-hour') {
    this.canvas = canvas;
    const initialTheme = resolveCourseTheme(initialThemeId);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.skyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1400, 24, 16),
      new THREE.MeshBasicMaterial({
        map: createThemedSkyDomeTexture(initialTheme),
        side: THREE.BackSide,
        fog: false
      })
    );
    this.scene.add(this.skyMesh, this.hemiLight, this.sunLight);
    this.courseBuilder = new CourseBuilder(this.scene, initialTheme);
    this.courseBuilder.setCullMode(this.cullMode);
    this.applyTheme(initialThemeId);
    this.bindOrbit();
  }

  public getQuality(): GameQuality {
    return this.quality;
  }

  public getCullMode(): CullMode {
    return this.cullMode;
  }

  public setMode(mode: 'editor' | 'tv', activeHole: HoleDefinition): void {
    if (mode === 'tv') {
      this.quality = 'tv';
      this.cullMode = 'active-hole';
    } else {
      this.quality = 'high';
      this.cullMode = 'course-wide';
    }
    this.rebuildAll(activeHole);
  }

  public applyTheme(themeId: CourseThemeId): void {
    const theme = resolveCourseTheme(themeId);
    this.scene.fog = new THREE.Fog(theme.lighting.fogColor, theme.lighting.fogNear, theme.lighting.fogFar);
    const skyMat = this.skyMesh.material as THREE.MeshBasicMaterial;
    skyMat.map?.dispose();
    skyMat.map = createThemedSkyDomeTexture(theme);
    skyMat.needsUpdate = true;
    this.hemiLight.color.set(theme.lighting.hemiSky);
    this.hemiLight.groundColor.set(theme.lighting.hemiGround);
    this.hemiLight.intensity = theme.lighting.hemiIntensity;
    this.sunLight.color.set(theme.lighting.sunColor);
    this.sunLight.intensity = theme.lighting.sunIntensity;
    this.courseBuilder.setTheme(theme);
    this.dirty = true;
  }

  public rebuildAll(activeHole: HoleDefinition): void {
    this.courseBuilder.rebuild(this.quality, this.cullMode);
    this.courseBuilder.setActiveHole(activeHole);
    this.dirty = true;
  }

  public rebuildActiveHoleOnly(activeHole: HoleDefinition): void {
    this.courseBuilder.setActiveHole(activeHole);
    this.dirty = true;
  }

  public setFocus(point: Vec2, dist?: number): void {
    this.focusPoint = { x: point.x, z: point.z };
    if (dist !== undefined) this.dist = Math.max(24, Math.min(480, dist));
    this.dirty = true;
  }

  public applyPreset(preset: PreviewCameraPreset, hole: HoleDefinition, selectionCenter?: Vec2 | null): void {
    const pin = getPinPosition(hole);
    if (preset === 'top') {
      this.focusPoint = {
        x: (hole.teeMen.x + pin.x) * 0.5,
        z: (hole.teeMen.z + pin.z) * 0.5
      };
      this.pitch = 1.38;
      this.dist = Math.max(120, Math.min(420, Math.hypot(pin.x - hole.teeMen.x, pin.z - hole.teeMen.z) * 0.92));
    } else if (preset === 'tee') {
      const dx = pin.x - hole.teeMen.x;
      const dz = pin.z - hole.teeMen.z;
      const ang = Math.atan2(dz, dx);
      // Place camera behind tee looking down the fairway toward the pin
      this.focusPoint = {
        x: hole.teeMen.x + Math.cos(ang) * 42,
        z: hole.teeMen.z + Math.sin(ang) * 42
      };
      this.yaw = ang + Math.PI;
      this.pitch = 0.24;
      this.dist = 56;
    } else if (preset === 'green') {
      this.focusPoint = { x: hole.green.x, z: hole.green.z };
      this.pitch = 0.46;
      this.dist = 62;
    } else if (preset === 'focus' && selectionCenter) {
      this.focusPoint = { x: selectionCenter.x, z: selectionCenter.z };
      this.pitch = 0.54;
      this.dist = 78;
    }
    this.dirty = true;
  }

  public markDirty(): void {
    this.dirty = true;
  }

  public resize(): void {
    const pw = this.canvas.clientWidth || 360;
    const ph = this.canvas.clientHeight || 230;
    this.camera.aspect = pw / ph;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(pw, ph, false);
    this.dirty = true;
  }

  public renderIfDirty(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const focusY = sampleMacroTerrainHeight(this.focusPoint.x, this.focusPoint.z);
    this.camera.position.set(
      this.focusPoint.x + Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist,
      focusY + Math.sin(this.pitch) * this.dist,
      this.focusPoint.z + Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist
    );
    this.camera.lookAt(this.focusPoint.x, focusY, this.focusPoint.z);
    this.renderer.render(this.scene, this.camera);
  }

  private bindOrbit(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      this.orbiting = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.orbiting) return;
      this.yaw -= (e.clientX - this.lastX) * 0.01;
      this.pitch = Math.max(0.14, Math.min(1.42, this.pitch + (e.clientY - this.lastY) * 0.008));
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.dirty = true;
    });
    window.addEventListener('pointerup', () => {
      this.orbiting = false;
    });
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.dist = Math.max(20, Math.min(520, this.dist * (e.deltaY > 0 ? 1.08 : 0.92)));
        this.dirty = true;
      },
      { passive: false }
    );
  }
}
