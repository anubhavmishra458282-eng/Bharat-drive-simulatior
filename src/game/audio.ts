// SCORPIO_MHawk_REPLACED
// Procedural Web Audio engine synthesizer for Bharat Drive Simulator
// Includes diesel RPM oscillators, road/wind ambience, brake/tire screech, rain, horn, indicators & SFX.
export class VehicleAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private roadGain: GainNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private hornBusGain: GainNode | null = null;
  private hornBuffer: AudioBuffer | null = null;
  private hornBufferLoading = false;
  private hornSource: AudioBufferSourceNode | null = null;
  private hornVoiceGain: GainNode | null = null;
  private hornAudioEl: HTMLAudioElement | null = null;
  private hornStartMs = 0;
  private hornStopTimer: number | null = null;
  private hornActive = false;
  private hooterActive = false;
  private hooterOsc1: OscillatorNode | null = null;
  private hooterOsc2: OscillatorNode | null = null;
  private hooterLfo: OscillatorNode | null = null;
  private hooterGain: GainNode | null = null;
  private muted = false;
  private volume = 0.85;
  private started = false;
  private lastShiftMs = 0;
  private disposed = false;

  private getTargetMaster(): number {
    if (this.muted) return 0;
    return Math.max(0, Math.min(1, this.volume)) * 0.5;
  }

  public unlock(): void {
    if (this.started) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;
      this.masterGain.connect(this.ctx.destination);

      // Diesel SUV engine rumble (dual layered oscillators + lowpass)
      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 42;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 84;

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 210;
      this.engineFilter.Q.value = 2.0;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0001;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Shared white-noise buffer (reused for rain, road ambience & tire screech)
      const bufSize = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Rain ambience
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1800;
      rainFilter.Q.value = 0.7;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSrc.start();

      // Road & wind rolling ambience (scales with vehicle speed)
      const roadSrc = this.ctx.createBufferSource();
      roadSrc.buffer = buf;
      roadSrc.loop = true;
      this.roadFilter = this.ctx.createBiquadFilter();
      this.roadFilter.type = 'bandpass';
      this.roadFilter.frequency.value = 220;
      this.roadFilter.Q.value = 0.55;
      this.roadGain = this.ctx.createGain();
      this.roadGain.gain.value = 0;
      roadSrc.connect(this.roadFilter);
      this.roadFilter.connect(this.roadGain);
      this.roadGain.connect(this.masterGain);
      roadSrc.start();

      // Tire screech / hard braking squeal
      const screechSrc = this.ctx.createBufferSource();
      screechSrc.buffer = buf;
      screechSrc.loop = true;
      this.screechFilter = this.ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.value = 1480;
      this.screechFilter.Q.value = 7.5;
      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;
      screechSrc.connect(this.screechFilter);
      this.screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      screechSrc.start();

      // Dedicated crisp loud horn output bus with soft limiter (keeps legacy synth masterGain silent)
      this.hornBusGain = this.ctx.createGain();
      this.hornBusGain.gain.value = this.getTargetHornBus();
      const hornLimiter = this.ctx.createDynamicsCompressor();
      hornLimiter.threshold.value = -2;
      hornLimiter.knee.value = 6;
      hornLimiter.ratio.value = 12;
      hornLimiter.attack.value = 0.002;
      hornLimiter.release.value = 0.08;
      this.hornBusGain.connect(hornLimiter);
      hornLimiter.connect(this.ctx.destination);

      // Matched Scorpio dual-tone backup oscillators (323 Hz + 388 Hz) used only if WAV fails/still loading
      this.hornOsc1 = this.ctx.createOscillator();
      this.hornOsc2 = this.ctx.createOscillator();
      this.hornOsc1.type = 'sawtooth';
      this.hornOsc2.type = 'sawtooth';
      this.hornOsc1.frequency.value = 323;
      this.hornOsc2.frequency.value = 388;
      const hornFilter = this.ctx.createBiquadFilter();
      hornFilter.type = 'bandpass';
      hornFilter.frequency.value = 1650;
      hornFilter.Q.value = 0.8;
      this.hornGain = this.ctx.createGain();
      this.hornGain.gain.value = 0;
      this.hornOsc1.connect(hornFilter);
      this.hornOsc2.connect(hornFilter);
      hornFilter.connect(this.hornGain);
      this.hornGain.connect(this.hornBusGain);
      this.hornOsc1.start();
      this.hornOsc2.start();

      // Authentic hold-to-sound Indian convoy VIP hooter (fast-sweep dual harmonic siren)
      this.hooterOsc1 = this.ctx.createOscillator();
      this.hooterOsc2 = this.ctx.createOscillator();
      this.hooterOsc1.type = 'sawtooth';
      this.hooterOsc2.type = 'square';
      this.hooterOsc1.frequency.value = 920;
      this.hooterOsc2.frequency.value = 926;

      this.hooterLfo = this.ctx.createOscillator();
      this.hooterLfo.type = 'triangle';
      this.hooterLfo.frequency.value = 2.6;
      const lfoDepth1 = this.ctx.createGain();
      lfoDepth1.gain.value = 390;
      const lfoDepth2 = this.ctx.createGain();
      lfoDepth2.gain.value = 394;
      this.hooterLfo.connect(lfoDepth1);
      this.hooterLfo.connect(lfoDepth2);
      lfoDepth1.connect(this.hooterOsc1.frequency);
      lfoDepth2.connect(this.hooterOsc2.frequency);

      const hooterFilter = this.ctx.createBiquadFilter();
      hooterFilter.type = 'bandpass';
      hooterFilter.frequency.value = 1480;
      hooterFilter.Q.value = 1.45;
      this.hooterGain = this.ctx.createGain();
      this.hooterGain.gain.value = 0;
      this.hooterOsc1.connect(hooterFilter);
      this.hooterOsc2.connect(hooterFilter);
      hooterFilter.connect(this.hooterGain);
      this.hooterGain.connect(this.hornBusGain);
      this.hooterOsc1.start();
      this.hooterOsc2.start();
      this.hooterLfo.start();

      this.started = true;
      void this.loadHornSample();
    } catch {
      // Audio unavailable
    }
  }

  private async loadHornSample(): Promise<void> {
    if (this.hornBuffer || this.hornBufferLoading || !this.ctx || this.disposed) return;
    this.hornBufferLoading = true;
    const videoUrl = '/assets/aistudio/WhatsApp_Video_2026-12-31_at_8.01.13_PM_2793edfd.mp4';
    try {
      const res = await fetch(videoUrl);
      if (!res.ok) return;
      const arr = await res.arrayBuffer();
      if (this.disposed || !this.ctx) return;
      this.hornBuffer = await this.ctx.decodeAudioData(arr);
    } catch {
      // Browser cannot decode MP4 container via Web Audio — prepare native HTMLAudioElement fallback
      if (!this.disposed && !this.hornAudioEl) {
        const el = new Audio(videoUrl);
        el.preload = 'auto';
        el.loop = true;
        el.volume = this.muted ? 0 : Math.min(1, this.volume);
        this.hornAudioEl = el;
      }
    } finally {
      this.hornBufferLoading = false;
    }
  }

  private getTargetHornBus(): number {
    if (this.muted) return 0.0001;
    // Full crisp loud level clearly audible above the Scorpio diesel engine
    return Math.max(0.0001, Math.min(1, this.volume) * 1.35);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
    }
    if (this.hornBusGain && this.ctx) {
      this.hornBusGain.gain.setTargetAtTime(this.getTargetHornBus(), this.ctx.currentTime, 0.02);
    }
    if (this.hornAudioEl) {
      this.hornAudioEl.volume = this.muted ? 0 : Math.min(1, this.volume);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
    }
    if (this.hornBusGain && this.ctx) {
      this.hornBusGain.gain.setTargetAtTime(this.getTargetHornBus(), this.ctx.currentTime, 0.02);
    }
    if (this.hornAudioEl) {
      this.hornAudioEl.volume = this.muted ? 0 : Math.min(1, this.volume);
    }
  }

  public updateEngine(
    rpm: number,
    redlineRpm: number,
    throttle: number,
    isAuto: boolean,
    engineOn: boolean,
    rainActive: boolean,
    speedKmh = 0,
    brakingIntensity = 0
  ): void {
    if (!this.started || !this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.engineGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const norm = Math.max(0, Math.min(1.2, rpm / Math.max(1000, redlineRpm)));
    const baseFreq = isAuto ? 52 + norm * 165 : 34 + norm * 105;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(160 + norm * 520 + throttle * 320, now, 0.06);
    const targetGain = engineOn ? 0.075 + throttle * 0.095 + norm * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(rainActive ? 0.14 : 0, now, 0.35);
    }
    if (this.roadGain && this.roadFilter) {
      const spdNorm = Math.max(0, Math.min(1, speedKmh / 120));
      this.roadFilter.frequency.setTargetAtTime(180 + spdNorm * 580, now, 0.12);
      this.roadGain.gain.setTargetAtTime(spdNorm * 0.085, now, 0.12);
    }
    if (this.screechGain && this.screechFilter) {
      const skidding = speedKmh > 18 && brakingIntensity > 0.65;
      const screechLevel = skidding ? Math.min(0.11, (brakingIntensity - 0.55) * 0.24 * Math.min(1, speedKmh / 40)) : 0;
      this.screechFilter.frequency.setTargetAtTime(1380 + Math.min(400, speedKmh * 3), now, 0.05);
      this.screechGain.gain.setTargetAtTime(screechLevel, now, 0.04);
    }
  }

  public setHorn(active: boolean): void {
    if (!this.started) {
      if (active) this.unlock();
      if (!this.started) return;
    }
    if (!this.ctx || !this.hornBusGain) return;
    if (active && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (active && !this.hornBuffer && !this.hornBufferLoading) {
      void this.loadHornSample();
    }

    if (active === this.hornActive) return;
    this.hornActive = active;

    if (this.hornStopTimer !== null) {
      window.clearTimeout(this.hornStopTimer);
      this.hornStopTimer = null;
    }

    const now = this.ctx.currentTime;
    this.hornBusGain.gain.setTargetAtTime(this.getTargetHornBus(), now, 0.01);

    if (active) {
      this.hornStartMs = performance.now();
      if (this.hornBuffer) {
        this.stopHornVoiceImmediate();
        const src = this.ctx.createBufferSource();
        src.buffer = this.hornBuffer;
        src.loop = true;
        const vg = this.ctx.createGain();
        vg.gain.setValueAtTime(0.0001, now);
        vg.gain.linearRampToValueAtTime(1.0, now + 0.01);
        src.connect(vg);
        vg.connect(this.hornBusGain);
        src.start(now);
        this.hornSource = src;
        this.hornVoiceGain = vg;
        if (this.hornGain) this.hornGain.gain.setTargetAtTime(0, now, 0.01);
      } else if (this.hornAudioEl) {
        this.hornAudioEl.volume = this.muted ? 0 : Math.min(1, this.volume);
        this.hornAudioEl.currentTime = 0;
        void this.hornAudioEl.play().catch(() => {});
        if (this.hornGain) this.hornGain.gain.setTargetAtTime(0, now, 0.01);
      } else if (this.hornGain) {
        this.hornGain.gain.setTargetAtTime(0.28, now, 0.014);
      }
      return;
    }

    // Release: keep a crisp ~160ms minimum honk so quick taps still sound full and clear
    const elapsed = performance.now() - this.hornStartMs;
    const holdRemainingMs = Math.max(0, 160 - elapsed);
    const performStop = () => {
      this.hornStopTimer = null;
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      if (this.hornGain) {
        this.hornGain.gain.setTargetAtTime(0, t, 0.016);
      }
      if (this.hornAudioEl) {
        try {
          this.hornAudioEl.pause();
          this.hornAudioEl.currentTime = 0;
        } catch {
          // ignore
        }
      }
      const src = this.hornSource;
      const vg = this.hornVoiceGain;
      this.hornSource = null;
      this.hornVoiceGain = null;
      if (vg) {
        try {
          vg.gain.cancelScheduledValues(t);
          vg.gain.setValueAtTime(Math.max(0.0001, vg.gain.value), t);
          vg.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
        } catch {
          // ignore
        }
      }
      if (src) {
        try {
          src.stop(t + 0.052);
        } catch {
          // ignore
        }
      }
    };

    if (holdRemainingMs > 8) {
      this.hornStopTimer = window.setTimeout(performStop, holdRemainingMs);
    } else {
      performStop();
    }
  }

  private stopHornVoiceImmediate(): void {
    const src = this.hornSource;
    const vg = this.hornVoiceGain;
    this.hornSource = null;
    this.hornVoiceGain = null;
    if (vg) {
      try {
        vg.disconnect();
      } catch {
        // ignore
      }
    }
    if (src) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
  }

  public setHooter(active: boolean): void {
    if (!this.started) {
      if (active) this.unlock();
      if (!this.started) return;
    }
    if (!this.ctx || !this.hornBusGain || !this.hooterGain) return;
    if (active && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (active === this.hooterActive) return;
    this.hooterActive = active;

    const now = this.ctx.currentTime;
    this.hornBusGain.gain.setTargetAtTime(this.getTargetHornBus(), now, 0.01);
    if (active) {
      if (this.hooterLfo) this.hooterLfo.frequency.setValueAtTime(2.65, now);
      this.hooterGain.gain.cancelScheduledValues(now);
      this.hooterGain.gain.setTargetAtTime(0.46, now, 0.018);
    } else {
      this.hooterGain.gain.cancelScheduledValues(now);
      this.hooterGain.gain.setTargetAtTime(0.0001, now, 0.025);
    }
  }

  public playGearShift(): void {
    const tMs = performance.now();
    if (tMs - this.lastShiftMs < 90) return;
    this.lastShiftMs = tMs;
    if (!this.started || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.08);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playIndicatorTick(on: boolean): void {
    if (!this.started || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(on ? 880 : 620, now);
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  public playBump(strength = 0.6): void {
    if (!this.started || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.16);
    gain.gain.setValueAtTime(Math.min(0.45, 0.25 * strength), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playMissionSuccess(): void {
    if (!this.started || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const t = now + i * 0.11;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public playCheckpoint(): void {
    if (!this.started || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.08);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public dispose(): void {
    this.disposed = true;
    this.hornActive = false;
    this.hooterActive = false;
    if (this.hornStopTimer !== null) {
      window.clearTimeout(this.hornStopTimer);
      this.hornStopTimer = null;
    }
    this.stopHornVoiceImmediate();
    if (this.hornAudioEl) {
      try {
        this.hornAudioEl.pause();
        this.hornAudioEl.src = '';
      } catch {
        // ignore
      }
      this.hornAudioEl = null;
    }
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.started = false;
  }
}
