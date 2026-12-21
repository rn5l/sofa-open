import type { ClubSpec } from '@golf2/golf-core';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noise?: AudioBuffer;
  public enabled = true;
  private music?: HTMLAudioElement;
  private fade?: number;

  // Stream a pre-rendered loop independently of club and ball effects.
  public setMusic(enabled: boolean): void {
    if (!enabled && !this.music) return;
    const track = this.music ??= new Audio('./abendrunde.m4a');
    window.clearInterval(this.fade);
    if (enabled && track.paused) {
      track.loop = true;
      track.volume = 0;
      void track.play().catch(() => window.clearInterval(this.fade));
    }
    const target = enabled ? 0.18 : 0;
    const start = track.volume;
    let step = 0;
    this.fade = window.setInterval(() => {
      track.volume = start + (target - start) * (++step / 20);
      if (step === 20) {
        window.clearInterval(this.fade);
        if (!enabled) track.pause();
      }
    }, 40);
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx && typeof AudioContext !== 'undefined') {
      this.ctx = new AudioContext();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public playClubHit(power: number, club: ClubSpec, inBunker: boolean, miss: number): void {
    const isPutter = club.isPutter;
    const wood = club.id === 'driver' || club.id === '3w';
    const clean = 1 - Math.min(1, Math.abs(miss));
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (inBunker) {
      this.playNoiseBurst(ctx, now, 0.22, 950, 0.32 * power);
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isPutter ? 'sine' : 'triangle';
    const baseFreq = isPutter ? 220 : 145 + power * 180;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + (isPutter ? 0.06 : 0.11));

    const vol = isPutter ? 0.18 * Math.max(0.3, power) : 0.38 * Math.max(0.4, power);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isPutter ? 0.08 : 0.14));

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);

    if (!inBunker) {
      // Short high-frequency contact above the lower body of the hit.
      const tone = ctx.createOscillator();
      const ring = ctx.createGain();
      const decay = isPutter ? 0.035 : wood ? 0.135 : 0.065;
      tone.frequency.value = isPutter ? 820 : wood ? 2120 : club.loftDeg >= 45 ? 1150 : 1550;
      ring.gain.setValueAtTime((0.025 + 0.065 * clean) * Math.sqrt(power), now);
      ring.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      tone.connect(ring).connect(ctx.destination);
      tone.start(now);
      tone.stop(now + decay);
    }
    if (!isPutter && power > 0.3) {
      this.playNoiseBurst(ctx, now, wood ? 0.07 : 0.045, 1200 + clean * 2200, 0.18 * power);
    }
  }

  public playBounce(speed: number, isSand: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const amp = Math.min(0.24, speed * 0.02);
    if (amp < 0.015) return;

    if (isSand) {
      this.playNoiseBurst(ctx, now, 0.12, 700, amp);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.05);
    gain.gain.setValueAtTime(amp, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playWaterSplash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playNoiseBurst(ctx, ctx.currentTime, 0.36, 1200, 0.35);
  }

  public playCupRattle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [720, 980, 1280].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.045);
      gain.gain.setValueAtTime(0.18, now + i * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.14);
    });
  }

  public playFanfare(isUnderPar: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = isUnderPar ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  private playNoiseBurst(ctx: AudioContext, start: number, duration: number, cutoffHz: number, volume: number): void {
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noise;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoffHz;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(start, Math.random() * (1 - duration), duration);
  }
}
