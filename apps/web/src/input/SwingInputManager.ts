import type { ShotCommand, SwingControlMode, SwingController, SwingPreviewState } from '@golf2/golf-core';

export interface SwingInputCallbacks {
  onModeChange: (mode: SwingControlMode) => void;
  onPreviewUpdate: (preview: SwingPreviewState) => void;
  onShotCommit: (shot: ShotCommand) => void;
}

interface ClickMeterElements {
  wrap: HTMLElement;
  fill: HTMLElement;
  target: HTMLElement;
  cursor: HTMLElement;
  button: HTMLButtonElement;
  prompt: HTMLElement;
  stats: HTMLElement;
}

interface DragPadElements {
  wrap: HTMLElement;
  pad: HTMLElement;
  arc: HTMLElement;
  handle: HTMLElement;
  prompt: HTMLElement;
  stats: HTMLElement;
}

/**
 * Unified input coordinator implementing both desktop steering modes
 * (Motion Drag Swing & 3-Click Timing Meter) behind the SwingController
 * contract so Phone IMU / Cast messaging can plug into the exact same callbacks.
 */
export class SwingInputManager implements SwingController {
  private _mode: SwingControlMode = 'drag';
  private enabled = true;
  private callbacks: SwingInputCallbacks;
  private clickEls: ClickMeterElements;
  private dragEls: DragPadElements;

  // 3-Click state machine
  private clickPhase: 'idle' | 'power' | 'accuracy' = 'idle';
  private meterPos = 0.14; // 0..1 along bar, 0.14 is sweet-spot center
  private meterDir = 1;
  private lockedPowerNorm = 0;
  private rafId = 0;
  private lastTickMs = 0;

  // Drag swing state
  private dragging = false;
  private dragPointerId: number | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private maxPullPx = 0;
  private currentPullY = 0;
  private lastY = 0;
  private lastTimeMs = 0;
  private peakForwardVel = 0;
  private lateralAccum = 0;
  private softTouchMode = false;
  private usePullPower = false;

  private get pullRange(): number {
    return Math.min(this.softTouchMode ? 132 : 88, Math.max(48, window.innerHeight - this.dragStartY - 8));
  }

  constructor(
    callbacks: SwingInputCallbacks,
    clickEls: ClickMeterElements,
    dragEls: DragPadElements
  ) {
    this.callbacks = callbacks;
    this.clickEls = clickEls;
    this.dragEls = dragEls;

    this.bindDragEvents();
    this.bindClickEvents();
    this.setMode('drag');
  }

  public get mode(): SwingControlMode {
    return this._mode;
  }

  public setMode(mode: SwingControlMode): void {
    this._mode = mode;
    this.resetAll();
    const isDrag = mode === 'drag';
    this.dragEls.wrap.hidden = !isDrag;
    this.clickEls.wrap.hidden = isDrag;
    this.dragEls.prompt.textContent = isDrag
      ? 'Pull down to load, flick up to swing (or Space in 3-Click)'
      : 'Press Space or Start Swing → Lock Power → Hit Sweet Spot';
    this.callbacks.onModeChange(mode);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.resetAll();
    }
    this.clickEls.button.disabled = !enabled;
  }

  public setSoftTouchMode(isShortGame: boolean, usePullPower = false): void {
    this.usePullPower = usePullPower;
    this.softTouchMode = isShortGame;
  }

  public handleSpacebar(): void {
    if (!this.enabled) return;
    if (this._mode !== 'click') {
      this.setMode('click');
    }
    this.advanceThreeClick();
  }

  private resetAll(): void {
    this.clickPhase = 'idle';
    this.meterPos = 0.14;
    this.meterDir = 1;
    this.lockedPowerNorm = 0;
    cancelAnimationFrame(this.rafId);

    this.clickEls.fill.style.width = '0%';
    this.clickEls.target.style.opacity = '0';
    this.clickEls.cursor.style.left = '14%';
    this.clickEls.button.textContent = 'Start Swing (Space)';

    this.dragging = false;
    this.dragPointerId = null;
    this.maxPullPx = 0;
    this.peakForwardVel = 0;
    this.lateralAccum = 0;
    this.dragEls.arc.style.blockSize = '0%';
    this.dragEls.handle.style.transform = 'translate(0px, 0px)';
    this.dragEls.stats.textContent = 'Power: 0% • Face: Square';

    this.callbacks.onPreviewUpdate({ backswing: 0, faceAngleDeg: 0, active: false });
  }

  private bindClickEvents(): void {
    this.clickEls.button.addEventListener('click', () => {
      if (!this.enabled) return;
      this.advanceThreeClick();
    });
  }

  private advanceThreeClick(): void {
    if (this.clickPhase === 'idle') {
      this.clickPhase = 'power';
      this.meterPos = 0.14;
      this.meterDir = 1;
      this.clickEls.target.style.opacity = '0';
      this.clickEls.button.textContent = 'Set Power!';
      this.lastTickMs = performance.now();
      this.loopClickMeter();
    } else if (this.clickPhase === 'power') {
      this.clickPhase = 'accuracy';
      this.lockedPowerNorm = Math.max(0.08, Math.min(1.0, (this.meterPos - 0.14) / 0.86));
      this.meterDir = -1;
      this.clickEls.target.style.left = `${this.meterPos * 100}%`;
      this.clickEls.target.style.opacity = '1';
      this.clickEls.button.textContent = 'Impact Timing!';
    } else if (this.clickPhase === 'accuracy') {
      cancelAnimationFrame(this.rafId);
      const err = this.meterPos - 0.14; // 0 is center of sweet spot
      const faceAngleDeg = Math.max(-16, Math.min(16, err * 95));
      const sweetSpot = Math.max(-1, Math.min(1, err * 7));
      const power = this.lockedPowerNorm;
      this.resetAll();
      this.callbacks.onShotCommit({
        power,
        faceAngleDeg,
        sweetSpot,
        source: 'three-click'
      });
    }
  }

  private loopClickMeter = (): void => {
    if (this.clickPhase === 'idle') return;

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTickMs) / 1000);
    this.lastTickMs = now;

    const speed = this.clickPhase === 'power'
      ? (this.softTouchMode ? 0.62 : 1.12)
      : (this.softTouchMode ? 0.85 : 1.35);
    this.meterPos += this.meterDir * speed * dt;

    if (this.clickPhase === 'power') {
      if (this.meterPos >= 1.0) {
        this.meterPos = 1.0;
        this.meterDir = -1;
      } else if (this.meterPos <= 0.14 && this.meterDir < 0) {
        this.meterPos = 0.14;
        this.meterDir = 1;
      }
      const pNorm = Math.max(0, (this.meterPos - 0.14) / 0.86);
      this.clickEls.fill.style.width = `${pNorm * 86}%`;
      this.clickEls.stats.textContent = `Power: ${Math.round(pNorm * 100)}%`;
      this.callbacks.onPreviewUpdate({ backswing: pNorm, faceAngleDeg: 0, active: true });
    } else {
      if (this.meterPos <= 0.02) {
        // Missed late — auto-fire with slice
        const power = this.lockedPowerNorm;
        this.resetAll();
        this.callbacks.onShotCommit({
          power,
          faceAngleDeg: -14,
          sweetSpot: -0.9,
          source: 'three-click'
        });
        return;
      }
      this.clickEls.stats.textContent = `Power: ${Math.round(this.lockedPowerNorm * 100)}% • Hit Green Zone!`;
    }

    this.clickEls.cursor.style.left = `${this.meterPos * 100}%`;
    this.rafId = requestAnimationFrame(this.loopClickMeter);
  };

  private bindDragEvents(): void {
    const pad = this.dragEls.pad;

    pad.addEventListener('pointerdown', (e: PointerEvent) => {
      if (!this.enabled || this._mode !== 'drag') return;
      this.dragging = true;
      this.dragPointerId = e.pointerId;
      pad.setPointerCapture(e.pointerId);
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.currentPullY = 0;
      this.maxPullPx = 0;
      this.lastY = e.clientY;
      this.lastTimeMs = performance.now();
      this.peakForwardVel = 0;
      this.lateralAccum = 0;
    });

    pad.addEventListener('pointermove', (e: PointerEvent) => {
      if (!this.dragging || e.pointerId !== this.dragPointerId) return;

      const now = performance.now();
      const dt = Math.max(0.008, (now - this.lastTimeMs) / 1000);
      const dyStep = e.clientY - this.lastY; // negative = moving upward (forward swing)
      const dxTotal = e.clientX - this.dragStartX;
      this.currentPullY = e.clientY - this.dragStartY;

      if (this.currentPullY > this.maxPullPx) {
        this.maxPullPx = this.currentPullY;
      }

      const pullRangePx = this.pullRange;
      const minPullPx = this.softTouchMode ? 6 : 14;

      // Forward flick velocity (upward movement)
      if (dyStep < -2 && this.maxPullPx > minPullPx) {
        const upVel = -dyStep / dt;
        this.peakForwardVel = Math.max(this.peakForwardVel, upVel);
        this.lateralAccum = dxTotal;
      }

      const backswing = Math.max(0, Math.min(1, this.maxPullPx / pullRangePx));
      const faceDeg = Math.max(-16, Math.min(16, (dxTotal / 70) * 14));

      this.dragEls.arc.style.blockSize = `${Math.round(backswing * 100)}%`;
      const clampX = Math.max(-60, Math.min(60, dxTotal * 0.55));
      const clampY = Math.max(-34, Math.min(34, this.currentPullY * 0.4));
      this.dragEls.handle.style.transform = `translate(${clampX}px, ${clampY}px)`;

      const faceLabel =
        Math.abs(faceDeg) < 2 ? 'Square' : faceDeg < 0 ? `Draw ${Math.abs(Math.round(faceDeg))}°` : `Fade ${Math.round(faceDeg)}°`;
      this.dragEls.stats.textContent = `Power: ${Math.round(backswing * 100)}% • Face: ${faceLabel}`;

      this.callbacks.onPreviewUpdate({ backswing, faceAngleDeg: faceDeg, active: true });

      // Trigger immediately when flicked past strike origin after loading backswing
      if (this.maxPullPx > minPullPx + 4 && this.currentPullY <= -12 && this.peakForwardVel > 120) {
        this.finishDragSwing(e);
      }

      this.lastY = e.clientY;
      this.lastTimeMs = now;
    });

    const onRelease = (e: PointerEvent) => {
      if (!this.dragging || e.pointerId !== this.dragPointerId) return;
      this.finishDragSwing(e);
    };

    pad.addEventListener('pointerup', onRelease);
    pad.addEventListener('pointercancel', onRelease);
  }

  private finishDragSwing(e: PointerEvent): void {
    const pullRangePx = this.pullRange;
    const minPullPx = this.softTouchMode ? 6 : 14;
    const pullNorm = Math.min(1, this.maxPullPx / pullRangePx);
    const velBoost = Math.min(1.05, this.peakForwardVel / 620);
    const hadBackswing = this.maxPullPx >= minPullPx;

    if (!hadBackswing) {
      this.resetAll();
      return;
    }

    const power = this.usePullPower ? pullNorm : this.softTouchMode
      ? Math.max(0.05, Math.min(1.0, pullNorm * 0.96 + Math.min(0.04, velBoost * 0.04)))
      : Math.max(0.1, Math.min(1.04, pullNorm * 0.72 + (velBoost > 0.15 ? velBoost * 0.34 : pullNorm * 0.28)));
    const dx = this.peakForwardVel > 120 ? this.lateralAccum : e.clientX - this.dragStartX;
    const faceAngleDeg = Math.max(-16, Math.min(16, (dx / 70) * 14));
    const sweetSpot = Math.max(-1, Math.min(1, (dx / 85)));

    this.resetAll();
    this.callbacks.onShotCommit({
      power,
      faceAngleDeg,
      sweetSpot,
      source: 'mouse-drag'
    });
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
  }
}
