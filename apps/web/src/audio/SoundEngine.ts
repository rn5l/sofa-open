import type { ClubSpec } from '@golf2/golf-core';

const DEFAULT_TRACK = './abendrunde.m4a';
const COURSE_TRACKS: Record<string, string> = {
  dortmund: './abendrunde.m4a',
  castrop: './castrop-wald.m4a',
  'pebble-beach': './pebble-kueste.m4a',
  sylt: './sylt-duenen.m4a',
  morsum: './sylt-duenen.m4a'
};

const MUSIC_VOLUME = 0.2;

interface ActiveMusic {
  url: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noise?: AudioBuffer;
  public enabled = true;

  private musicEnabled = false;
  private courseId = 'dortmund';
  private activeMusic: ActiveMusic | null = null;
  private musicBuffers = new Map<string, AudioBuffer>();
  private loadingBuffers = new Map<string, Promise<AudioBuffer | null>>();
  private musicGeneration = 0;

  private get trackUrl(): string {
    return COURSE_TRACKS[this.courseId] ?? DEFAULT_TRACK;
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  // Keep music and SFX in the same Web Audio context so sound effects never
  // interrupt or steal audio focus from the background loop on TV receivers.
  public setMusic(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (!enabled) {
      this.musicGeneration++;
      this.stopActiveMusic(0.45);
      return;
    }
    this.ensureMusicPlayback();
  }

  public setCourse(courseId: string): void {
    const nextUrl = COURSE_TRACKS[courseId] ?? DEFAULT_TRACK;
    const prevUrl = this.trackUrl;
    this.courseId = courseId;
    if (this.musicEnabled && nextUrl !== prevUrl) {
      this.ensureMusicPlayback();
    }
  }

  public unlock(): void {
    if (!this.enabled && !this.musicEnabled) return;
    const ctx = this.ensureContext(true);
    if (ctx && ctx.state === 'running' && this.musicEnabled) {
      this.ensureMusicPlayback();
    }
  }

  private ensureContext(forMusic = false): AudioContext | null {
    if (!forMusic && !this.enabled) return null;
    if (!this.ctx && typeof AudioContext !== 'undefined') {
      this.ctx = new AudioContext();
      this.ctx.addEventListener('statechange', () => {
        if (this.ctx?.state === 'running' && this.musicEnabled && !this.activeMusic) {
          this.ensureMusicPlayback();
        }
      });
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Browser may wait for a user gesture before unlocking audio.
      });
    }
    return this.ctx;
  }

  private stopActiveMusic(fadeSec: number): void {
    const active = this.activeMusic;
    if (!active) return;
    this.activeMusic = null;
    const ctx = this.ctx;
    if (!ctx) {
      try { active.source.stop(); } catch { /* already stopped */ }
      active.source.disconnect();
      active.gain.disconnect();
      return;
    }
    const now = ctx.currentTime;
    const gain = active.gain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(0, now + fadeSec);
    window.setTimeout(() => {
      try { active.source.stop(); } catch { /* already stopped */ }
      active.source.disconnect();
      active.gain.disconnect();
    }, Math.ceil(fadeSec * 1000) + 80);
  }

  private async loadBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
    const cached = this.musicBuffers.get(url);
    if (cached) return cached;
    const inflight = this.loadingBuffers.get(url);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const data = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(data);
        // Keep only the active course track in memory to protect TV RAM.
        this.musicBuffers.clear();
        this.musicBuffers.set(url, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loadingBuffers.delete(url);
      }
    })();
    this.loadingBuffers.set(url, promise);
    return promise;
  }

  private ensureMusicPlayback(): void {
    if (!this.musicEnabled) return;
    const ctx = this.ensureContext(true);
    if (!ctx) return;
    const url = this.trackUrl;
    if (this.activeMusic?.url === url) return;

    const generation = ++this.musicGeneration;
    void this.loadBuffer(ctx, url).then((buffer) => {
      if (!buffer || !this.musicEnabled || generation !== this.musicGeneration) return;
      if (this.activeMusic?.url === url) return;
      this.stopActiveMusic(0.55);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const gain = ctx.createGain();
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(MUSIC_VOLUME, now + 0.7);

      source.connect(gain).connect(ctx.destination);
      source.start(now);
      this.activeMusic = { url, source, gain };
    });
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
