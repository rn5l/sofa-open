import * as THREE from 'three';
import { CLUB_BAG } from '@golf2/golf-core';
import {
  AVATAR_PRESETS,
  DEFAULT_FEMALE_HAIR,
  DEFAULT_FEMALE_OUTFIT,
  DEFAULT_MALE_HAIR,
  DEFAULT_MALE_OUTFIT,
  GolferAvatar,
  type AvatarConfig,
  type AvatarPresetId
} from '../avatar/GolferAvatar';

class AvatarEditorApp {
  private readonly canvas = document.getElementById('avatar-canvas') as HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.025, 100);
  private readonly avatar = new GolferAvatar('solid', 'high', AVATAR_PRESETS['tour-pro']);
  private config: AvatarConfig = this.avatar.getConfig();

  private frontView = false;
  private gripCloseUp = false;
  private readonly cameraTarget = new THREE.Vector3();
  private orbitYaw = 0.7;
  private orbitPitch = 0.28;
  private orbitDist = 4.3;
  private readonly scrub = document.getElementById('ctl-scrub') as HTMLInputElement;
  private readonly scrubValue = document.getElementById('val-scrub')!;
  private clubIndex = 0;
  private lastMs = performance.now();
  private elapsedSec = 0;
  private orbiting = false;
  private dirtyFrames = 45;

  private markDirty(frames = 6): void {
    if (frames > this.dirtyFrames) this.dirtyFrames = frames;
  }

  private readonly statusEl = document.getElementById('save-status') as HTMLSpanElement;
  private readonly statsEl = document.getElementById('stage-stats') as HTMLDivElement | null;
  private isTourPreset(): boolean {
    return this.config.preset === 'tour' || this.config.preset === 'tour-pro';
  }
  private updateStats(): void {
    if (!this.statsEl) return;
    const { triangles, meshes } = this.avatar.getStats();
    const tier = this.avatar.getQuality();
    const tierLabel = tier === 'tv' ? 'Performance' : tier === 'medium' ? 'Mittel' : 'Hoch';
    this.statsEl.textContent = `${triangles.toLocaleString('de-DE')} Dreiecke · ${meshes} Meshes · ${tierLabel}`;
  }

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene.add(new THREE.HemisphereLight('#f8fafc', '#3b6e44', 1.65));
    const keyLight = new THREE.DirectionalLight('#fff8eb', 1.9);
    keyLight.position.set(3, 5, 4);
    this.scene.add(keyLight);

    // Studio turf pad + golf ball
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 0.08, 32),
      new THREE.MeshLambertMaterial({ color: '#4d9244' })
    );
    pad.position.y = -0.04;
    this.scene.add(pad);

    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 14, 12),
      new THREE.MeshLambertMaterial({ color: '#ffffff' })
    );
    ball.position.set(0, 0.055, 0);
    this.scene.add(ball);

    this.avatar.setClubVisual(CLUB_BAG[0]);
    this.alignAvatar();
    this.scene.add(this.avatar.root);

    this.bindUI();
    this.bindOrbit();
    this.syncInputsFromConfig();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());

    requestAnimationFrame(this.loop);
  }

  private alignAvatar(): void {
    const ballY = this.isTourPreset() ? 0.042 : 0;
    this.avatar.alignToShot(new THREE.Vector3(0, ballY, 0), 0);
  }

  private bindUI(): void {
    const presetSel = document.getElementById('preset-select') as HTMLSelectElement;
    presetSel.value = this.config.preset;
    presetSel.addEventListener('change', () => {
      const preset = AVATAR_PRESETS[presetSel.value as AvatarPresetId];
      if (this.frontView) this.showPose(0, 'Address');
      this.config = JSON.parse(JSON.stringify(preset)) as AvatarConfig;
      this.applyAndRefresh();
      this.syncInputsFromConfig();
    });

    const clubSel = document.getElementById('club-select') as HTMLSelectElement;
    CLUB_BAG.forEach((c, idx) => clubSel.add(new Option(`${c.shortName} · ${c.name}`, String(idx))));
    const chooseClub = (index: number) => {
      this.clubIndex = index;
      clubSel.value = String(index);
      this.avatar.setClubVisual(CLUB_BAG[index]);
      this.alignAvatar();
      if (this.frontView) this.showPose(0, 'Address');
      else this.showPose(Number(this.scrub.value), this.scrubValue.textContent ?? '');
    };
    clubSel.addEventListener('change', () => chooseClub(Number(clubSel.value)));
    document.getElementById('preview-driver')!.addEventListener('click', () =>
      chooseClub(CLUB_BAG.findIndex(club => club.id === 'driver')));
    document.getElementById('preview-putter')!.addEventListener('click', () =>
      chooseClub(CLUB_BAG.findIndex(club => club.isPutter)));

    this.scrub.addEventListener('input', () => {
      const value = Number(this.scrub.value);
      this.showPose(value, value.toFixed(2));
    });
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-pose]')) {
      button.addEventListener('click', () => {
        this.showPose(Number(button.dataset.pose), button.textContent ?? '');
        for (const poseBtn of document.querySelectorAll<HTMLButtonElement>('[data-pose]')) {
          poseBtn.setAttribute('aria-pressed', String(poseBtn === button));
        }
      });
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-camera]')) {
      button.addEventListener('click', () => {
        if (this.frontView) this.showPose(0, 'Setup');
        this.gripCloseUp = button.dataset.camera === 'grip';
        this.orbitYaw = this.gripCloseUp ? 1.2 : Number(button.dataset.camera);
        this.orbitPitch = this.gripCloseUp ? 0.38 : 0.24;
        this.orbitDist = this.gripCloseUp ? 0.48 : 4.3;
        for (const camera of document.querySelectorAll<HTMLButtonElement>('[data-camera]')) {
          camera.setAttribute('aria-pressed', String(camera === button));
        }
        this.markDirty(12);
      });
    }

    document.getElementById('btn-play-swing')!.addEventListener('click', () => {
      this.scrubValue.textContent = 'Läuft …';
      this.frontView = false;
      this.markDirty(90);
      this.avatar.triggerSwing(0.9, 0, () => {}, () => {
        this.showPose(0, 'Setup');
        this.markDirty(12);
      });
    });

    const bindRange = (id: string, valId: string, getter: (v: number) => void, suffix = '') => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      const val = document.getElementById(valId) as HTMLSpanElement | null;
      if (!el || !val) return;
      el.addEventListener('input', () => {
        const n = Number(el.value);
        val.textContent = `${n}${suffix}`;
        getter(n);
        this.applyAndRefresh();
      });
    };

    bindRange('ctl-lean', 'val-lean', (v) => (this.config.stanceLeanDeg = v), '°');

    const styleSel = document.getElementById('ctl-style') as HTMLSelectElement | null;
    if (styleSel) {
      styleSel.addEventListener('change', () => {
        this.config.style = styleSel.value as AvatarConfig['style'];
        this.applyAndRefresh();
      });
    }

    const qualitySel = document.getElementById('ctl-quality') as HTMLSelectElement | null;
    if (qualitySel) {
      qualitySel.value = this.avatar.getQuality();
      qualitySel.addEventListener('change', () => {
        this.avatar.setQuality(qualitySel.value as 'high' | 'medium' | 'tv');
        this.applyAndRefresh();
      });
    }

    const headwearSel = document.getElementById('ctl-headwear') as HTMLSelectElement | null;
    if (headwearSel) {
      headwearSel.addEventListener('change', () => {
        const hw = headwearSel.value as 'cap' | 'visor' | 'none';
        this.config.headwear = hw;
        this.config.visor = hw === 'visor';
        this.applyAndRefresh();
      });
    }

    const genderSel = document.getElementById('ctl-gender') as HTMLSelectElement | null;
    if (genderSel) {
      genderSel.addEventListener('change', () => {
        const nextGender = genderSel.value === 'female' ? 'female' : 'male';
        const prevOutfit = nextGender === 'female' ? DEFAULT_MALE_OUTFIT : DEFAULT_FEMALE_OUTFIT;
        const nextOutfit = nextGender === 'female' ? DEFAULT_FEMALE_OUTFIT : DEFAULT_MALE_OUTFIT;
        const same = (a: string | undefined, b: string) => (a ?? '').toLowerCase() === b.toLowerCase();
        if (
          this.isTourPreset() &&
          (same(this.config.colors.shirt, prevOutfit.shirt) ||
            same(this.config.colors.pants, prevOutfit.pants) ||
            same(this.config.colors.shirt, AVATAR_PRESETS.tour.colors.shirt))
        ) {
          this.config.colors = { ...this.config.colors, ...nextOutfit };
        } else {
          const curHair = (this.config.colors.hair ?? '').toLowerCase();
          if (!curHair || curHair === DEFAULT_MALE_HAIR || curHair === DEFAULT_FEMALE_HAIR || curHair === '#412622') {
            this.config.colors.hair = nextGender === 'female' ? DEFAULT_FEMALE_HAIR : DEFAULT_MALE_HAIR;
          }
        }
        this.config.gender = nextGender;
        this.config.skirt = undefined;
        this.applyAndRefresh();
        this.syncInputsFromConfig();
      });
    }

    const length = document.getElementById('ctl-length') as HTMLSelectElement;
    length.onchange = () => {
      if (length.value === 'skirt') {
        this.config.skirt = true;
        this.config.shorts = false;
      } else {
        this.config.skirt = false;
        this.config.shorts = length.value === 'short';
      }
      this.applyAndRefresh();
    };
    document.getElementById('tour-front')!.onclick = () => {
      this.gripCloseUp = false;
      this.frontView = true;
      this.orbitYaw = Math.PI;
      this.orbitPitch = 0;
      this.orbitDist = 2.85;
      this.avatar.showReference();
      this.scrubValue.textContent = 'T-pose';
    };
    const colorKeys: Array<[string, keyof AvatarConfig['colors']]> = [
      ['col-panel', 'panel'],
      ['col-glove', 'glove'],
      ['col-shirt', 'shirt'],
      ['col-pants', 'pants'],
      ['col-cap', 'cap'],
      ['col-skin', 'skin'],
      ['col-hair', 'hair'],
      ['col-shoes', 'shoes']
    ];
    for (const [id, key] of colorKeys) {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (!el) continue;
      el.addEventListener('input', () => {
        this.config.colors[key] = el.value;
        this.applyAndRefresh();
      });
    }

    document.getElementById('btn-save')!.addEventListener('click', async () => {
      this.statusEl.textContent = 'Speichert …';
      try {
        const res = await fetch('/__dev/save-avatar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(this.config)
        });
        this.statusEl.textContent = res.ok
          ? 'In avatarConfig.json gespeichert'
          : 'Speichern nur in npm run dev (JSON nutzen)';
      } catch {
        this.statusEl.textContent = 'Speichern nur in npm run dev (JSON nutzen)';
      }
    });

    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        document.getElementById('btn-save')?.click();
      }
    });

    document.getElementById('btn-export')!.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(this.config, null, 2) + '\n'], {
        type: 'application/json'
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'avatarConfig.json';
      a.click();
      URL.revokeObjectURL(a.href);
      this.statusEl.textContent = 'avatarConfig.json heruntergeladen';
    });
  }

  private showPose(phase: number, label: string): void {
    this.scrub.value = String(phase);
    this.frontView = false;
    this.scrubValue.textContent = label;
    let previewPhase = phase;
    if (CLUB_BAG[this.clubIndex].isPutter) {
      if (phase < 0) previewPhase = phase * 0.63;
      if (phase > 0.14) previewPhase = 0.14 + (phase - 0.14) * 0.55;
    }
    this.avatar.setScrubPose(previewPhase);
    this.markDirty(10);
  }

  private applyAndRefresh(): void {
    this.avatar.applyConfig(this.config);
    this.alignAvatar();
    this.markDirty(45);
    if (this.frontView && this.isTourPreset()) {
      this.avatar.showReference();
      this.updateStats();
      return;
    }
    this.showPose(Number(this.scrub.value), this.scrubValue.textContent ?? '');
    this.updateStats();
  }

  private syncInputsFromConfig(): void {
    const setRange = (id: string, valId: string, v: number, suffix = '') => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      const val = document.getElementById(valId) as HTMLSpanElement | null;
      if (el && val) {
        el.value = String(v);
        val.textContent = `${v}${suffix}`;
      }
    };
    const presetEl = document.getElementById('preset-select') as HTMLSelectElement | null;
    if (presetEl) presetEl.value = this.config.preset;
    setRange('ctl-lean', 'val-lean', this.config.stanceLeanDeg, '°');
    const styleEl = document.getElementById('ctl-style') as HTMLSelectElement | null;
    if (styleEl) styleEl.value = this.config.style;
    const setColor = (id: string, c: string | undefined) => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (el && c) el.value = c;
    };
    const qualityEl = document.getElementById('ctl-quality') as HTMLSelectElement | null;
    if (qualityEl) qualityEl.value = this.avatar.getQuality();
    const headwearEl = document.getElementById('ctl-headwear') as HTMLSelectElement | null;
    if (headwearEl) headwearEl.value = this.config.headwear ?? (this.config.visor ? 'visor' : 'cap');
    const genderEl = document.getElementById('ctl-gender') as HTMLSelectElement | null;
    if (genderEl) genderEl.value = this.config.gender === 'female' ? 'female' : 'male';
    const showSkirt = this.config.skirt ?? this.config.gender === 'female';
    (document.getElementById('ctl-length') as HTMLSelectElement).value = showSkirt ? 'skirt' : this.config.shorts ? 'short' : 'long';
    for (const control of document.querySelectorAll<HTMLElement>('[data-tour]')) {
      control.style.display = this.isTourPreset() ? '' : 'none';
    }
    this.updateStats();
    setColor('col-panel', this.config.colors.panel);
    setColor('col-glove', this.config.colors.glove);
    setColor('col-shirt', this.config.colors.shirt);
    setColor('col-pants', this.config.colors.pants);
    setColor('col-cap', this.config.colors.cap);
    setColor('col-skin', this.config.colors.skin);
    setColor('col-hair', this.config.colors.hair ?? (this.config.gender === 'female' ? DEFAULT_FEMALE_HAIR : DEFAULT_MALE_HAIR));
    setColor('col-shoes', this.config.colors.shoes);
  }

  private bindOrbit(): void {
    let lastX = 0;
    let lastY = 0;
    this.canvas.addEventListener('pointerdown', (e) => {
      this.orbiting = true;
      lastX = e.clientX;
      lastY = e.clientY;
      this.markDirty(4);
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.orbiting) return;
      this.orbitYaw -= (e.clientX - lastX) * 0.012;
      this.orbitPitch = Math.max(-0.15, Math.min(1.15, this.orbitPitch + (e.clientY - lastY) * 0.01));
      lastX = e.clientX;
      lastY = e.clientY;
      this.markDirty(4);
    });
    window.addEventListener('pointerup', () => {
      this.orbiting = false;
    });
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.orbitDist = Math.max(this.gripCloseUp ? 0.25 : 1.8, Math.min(this.gripCloseUp ? 1.2 : 6.0, this.orbitDist * (e.deltaY > 0 ? 1.08 : 0.92)));
      this.markDirty(4);
    });
  }

  private handleResize(): void {
    const w = this.canvas.clientWidth || 800;
    const h = this.canvas.clientHeight || 600;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.markDirty(4);
  }

  private loop = (nowMs: number): void => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (nowMs - this.lastMs) / 1000);
    this.lastMs = nowMs;
    const active = this.orbiting || this.avatar.getIsSwinging() || !this.isTourPreset();
    if (!active && this.dirtyFrames <= 0) return;
    if (this.dirtyFrames > 0) this.dirtyFrames -= 1;
    this.elapsedSec += dt;

    this.avatar.update(dt, this.elapsedSec);
    if (this.gripCloseUp) this.avatar.getGripCenter(this.cameraTarget);
    else if (this.isTourPreset()) {
      this.cameraTarget.set(this.avatar.root.position.x * (this.frontView ? 1 : 0.55), 0.92, 0);
    } else this.cameraTarget.set(0, 0.92, 0);
    this.camera.position.set(
      Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
      Math.sin(this.orbitPitch) * this.orbitDist,
      Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist
    ).add(this.cameraTarget);
    this.camera.lookAt(this.cameraTarget);
    this.renderer.render(this.scene, this.camera);
  };
}

new AvatarEditorApp();
