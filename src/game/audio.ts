import { WeaponCategory } from './types';

export class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private ambientRainGain: GainNode | null = null;

  private volumes = {
    music: 0.45,
    sfx: 0.78,
    voice: 0.7,
  };

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.85;
    this.masterGain.connect(ctx.destination);

    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = this.volumes.sfx;
    this.sfxGain.connect(this.masterGain);

    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = this.volumes.music * 0.28;
    this.musicGain.connect(this.masterGain);

    this.voiceGain = ctx.createGain();
    this.voiceGain.gain.value = this.volumes.voice;
    this.voiceGain.connect(this.masterGain);

    // Precompute white noise buffer
    const buf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;

    this.startAmbientPulse();
  }

  public setVolumes(music: number, sfx: number, voice: number): void {
    this.volumes = { music, sfx, voice };
    if (!this.ctx) return;
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(music * 0.28, this.ctx.currentTime, 0.05);
    if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
    if (this.voiceGain) this.voiceGain.gain.setTargetAtTime(voice, this.ctx.currentTime, 0.05);
  }

  private startAmbientPulse(): void {
    if (!this.ctx || !this.musicGain || this.musicTimer !== null) return;
    const notes = [55, 65.41, 73.42, 82.41, 61.74];
    let step = 0;
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      if (this.volumes.music <= 0.01) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(notes[step % notes.length], now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(240, now);

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

      osc.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 2.5);
      step++;
    }, 2400);
  }

  public setWeatherRain(raining: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    if (raining && !this.ambientRainGain) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      filter.Q.value = 0.6;
      const g = this.ctx.createGain();
      g.gain.value = 0.06;
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start();
      this.ambientRainGain = g;
    } else if (!raining && this.ambientRainGain) {
      this.ambientRainGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.25);
    } else if (raining && this.ambientRainGain) {
      this.ambientRainGain.gain.setTargetAtTime(0.06, this.ctx.currentTime, 0.25);
    }
  }

  public playGunshot(category: WeaponCategory, suppressed = false, distanceRatio = 0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0.05, 1 - distanceRatio * 0.88);

    // Punchy low-end transient
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = category === 'non_lethal' ? 'sine' : 'triangle';

    let startFreq = 180;
    let endFreq = 45;
    let dur = 0.14;

    if (category === 'sniper') {
      startFreq = 260;
      endFreq = 34;
      dur = 0.28;
    } else if (category === 'shotgun') {
      startFreq = 140;
      endFreq = 32;
      dur = 0.24;
    } else if (category === 'smg' || category === 'pistol') {
      startFreq = 230;
      endFreq = 65;
      dur = 0.09;
    } else if (category === 'non_lethal') {
      startFreq = 980;
      endFreq = 340;
      dur = 0.16;
    }

    if (suppressed) {
      startFreq *= 0.7;
      dur *= 0.65;
    }

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

    oscGain.gain.setValueAtTime((suppressed ? 0.22 : 0.45) * atten, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);

    // Crisp noise crack
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = suppressed ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(suppressed ? 950 : category === 'sniper' ? 2200 : 1600, now);
    filter.Q.value = 0.75;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime((suppressed ? 0.16 : 0.5) * atten, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 1.15);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + dur * 1.2);
  }

  public playReload(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [0, 0.25].forEach((offset, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 0 ? 520 : 760, now + offset);
      osc.frequency.exponentialRampToValueAtTime(220, now + offset + 0.06);
      g.gain.setValueAtTime(0.14, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.07);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.08);
    });
  }

  public playHitmarker(crit: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(crit ? 1560 : 980, now);
    osc.frequency.exponentialRampToValueAtTime(crit ? 1900 : 740, now + 0.05);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playExplosion(distanceRatio = 0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0.12, 1 - distanceRatio * 0.85);

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.65);
    g.gain.setValueAtTime(0.75 * atten, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.75);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.85);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.68 * atten, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.95);
  }

  public playFootstep(surface: 'grass' | 'sand' | 'asphalt' | 'water'): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = surface === 'water' ? 'bandpass' : 'lowpass';
    filter.frequency.value =
      surface === 'water' ? 1200 : surface === 'sand' ? 750 : surface === 'grass' ? 520 : 380;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    noise.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.09);
  }

  public playThunder(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
    noise.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 1.45);
  }

  public playMissionComplete(): void {
    if (!this.ctx || !this.voiceGain) return;
    const now = this.ctx.currentTime;
    const freqs = [440, 554.37, 659.25, 880];
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.09);
      g.gain.setValueAtTime(0.18, now + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.35);
      osc.connect(g);
      g.connect(this.voiceGain!);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.38);
    });
  }

  public playCommsCue(): void {
    if (!this.ctx || !this.voiceGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.setValueAtTime(1420, now + 0.06);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.voiceGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public updateVehicleEngine(active: boolean, speedRatio: number, isHeli = false): void {
    if (!this.ctx || !this.sfxGain) return;
    if (active && !this.engineOsc) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = isHeli ? 'sawtooth' : 'sawtooth';
      osc.frequency.value = isHeli ? 28 : 65;
      filter.type = 'lowpass';
      filter.frequency.value = isHeli ? 190 : 320;
      g.gain.value = 0.08;
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      osc.start();
      this.engineOsc = osc;
      this.engineGain = g;
    } else if (!active && this.engineOsc) {
      try {
        this.engineOsc.stop();
        this.engineOsc.disconnect();
      } catch {
        // ignore
      }
      this.engineOsc = null;
      this.engineGain = null;
    } else if (active && this.engineOsc && this.engineGain) {
      const targetFreq = isHeli ? 28 + speedRatio * 24 : 58 + speedRatio * 145;
      this.engineOsc.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.08);
      this.engineGain.gain.setTargetAtTime(0.06 + speedRatio * 0.09, this.ctx.currentTime, 0.08);
    }
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.updateVehicleEngine(false, 0);
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
