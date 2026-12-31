export interface ScorpioTelemetry {
  rpm?: number;
  throttle?: number;
  speedKmh?: number;
  isCabin?: boolean;
  muted?: boolean;
}

interface DieselLayer {
  name: string;
  baseRpm: number;
  cycles: number;
  intensity: number;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

export class ScorpioDieselAudio {
  private ctx: AudioContext | null = null;
  private isRunning = false;
  private isCabin = false;
  private isMuted = false;
  private currentRpm = 780;
  private readonly idleRpm = 780;
  private readonly maxRpm = 4200;
  private load = 0;
  private startedAt = 0;

  private masterGain: GainNode | null = null;
  private outputGain: GainNode | null = null;
  private bodyEQ: BiquadFilterNode | null = null;
  private harshCutEQ: BiquadFilterNode | null = null;
  private toneFilter: BiquadFilterNode | null = null;
  private turboSrc: AudioBufferSourceNode | null = null;
  private turboFilter: BiquadFilterNode | null = null;
  private turboGain: GainNode | null = null;
  private layers: DieselLayer[] = [];

  private buildDieselLoop(ctx: AudioContext, baseRpm: number, numCycles: number, intensity: number): AudioBuffer {
    const sr = ctx.sampleRate;
    const firingHz = baseRpm / 30;
    const totalFirings = numCycles * 4;
    const duration = totalFirings / firingHz;
    const len = Math.floor(duration * sr);
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);

    let seed = Math.floor(baseRpm * 13);
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const samplesPerFiring = len / totalFirings;

    for (let f = 0; f < totalFirings; f++) {
      const cylFactor = [1.04, 0.96, 1.02, 0.98][f % 4];
      const ampJitter = cylFactor * (0.95 + rand() * 0.10);
      const jitterSamples = Math.floor((rand() - 0.5) * 0.0008 * sr);
      const startIdx = Math.floor(f * samplesPerFiring) + jitterSamples;

      const pulseLen = Math.floor(0.052 * sr);
      let lp1 = 0;
      let lp2 = 0;
      let prevLp = 0;

      for (let i = 0; i < pulseLen; i++) {
        const t = i / sr;

        // 1) Clean Diesel Compression Pulse (warm, zero boom/clipping)
        const envPulse = Math.exp(-t * (54 + intensity * 18)) * (1 - Math.exp(-t * 750));
        const freqSweep = (62 + intensity * 28) + 52 * Math.exp(-t * 145);
        const pulse = (
          Math.sin(2 * Math.PI * freqSweep * t) * 0.72 +
          Math.sin(2 * Math.PI * (freqSweep * 2.0) * t + 0.4) * 0.24
        ) * envPulse;

        // 2) Smooth CRDi Injector Tick / Diesel Clatter (double-filtered, no static crackle)
        const rawN = rand() * 2 - 1;
        lp1 += 0.22 * (rawN - lp1);
        lp2 += 0.26 * (lp1 - lp2);
        const smoothBp = lp2 - prevLp * 0.65;
        prevLp = lp2;

        const envKnock = Math.exp(-t * 185) * (1 - Math.exp(-t * 1400));
        const knockGain = 0.48 - intensity * 0.14;
        const knock = smoothBp * envKnock * knockGain;

        // 3) Subtle mechanical intake texture (very soft)
        const envAir = Math.exp(-t * 58);
        const air = (lp1 - lp2) * envAir * (0.04 + intensity * 0.06);

        const sample = (pulse + knock + air) * ampJitter;
        const idx = (((startIdx + i) % len) + len) % len;
        data[idx] += sample;
      }
    }

    // Gentle soft-clip + clean headroom normalization (0.42 peak prevents summing distortion)
    let maxVal = 0;
    for (let i = 0; i < len; i++) {
      data[i] = Math.tanh(data[i] * 0.85);
      if (Math.abs(data[i]) > maxVal) maxVal = Math.abs(data[i]);
    }
    const norm = maxVal > 0 ? 0.42 / maxVal : 1;
    for (let i = 0; i < len; i++) data[i] *= norm;

    return buf;
  }

  private buildStarterBuffer(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const dur = 1.05;
    const len = Math.floor(dur * sr);
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);

    let phase1 = 0;
    let phase2 = 0;
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;

      if (t < 0.74) {
        const chugRate = 5.4;
        const comp = 0.5 + 0.5 * Math.sin(2 * Math.PI * chugRate * t - Math.PI / 2);
        const motorFreq = 190 - comp * 38;
        phase1 += (2 * Math.PI * motorFreq) / sr;
        phase2 += (2 * Math.PI * motorFreq * 2.01) / sr;

        const gearWhine = Math.sin(phase1) * 0.48 + Math.sin(phase2) * 0.22;
        const n = Math.random() * 2 - 1;
        lp += 0.14 * (n - lp);

        const puff = lp * Math.pow(comp, 3) * 0.75;
        const env = Math.min(1, t / 0.06) * (t > 0.64 ? Math.max(0, (0.74 - t) / 0.1) : 1);
        data[i] = Math.tanh((gearWhine * (0.45 + comp * 0.45) + puff) * 0.9) * env * 0.42;
      }

      if (t >= 0.66) {
        const ct = t - 0.66;
        const boom = Math.sin(2 * Math.PI * (70 + 55 * Math.exp(-ct * 24)) * ct) * Math.exp(-ct * 14);
        const n = Math.random() * 2 - 1;
        lp += 0.16 * (n - lp);
        data[i] += Math.tanh((boom * 0.85 + lp * Math.exp(-ct * 20) * 0.35)) * 0.42;
      }
    }
    return buf;
  }

  public get running(): boolean {
    return this.isRunning;
  }

  public get muted(): boolean {
    return this.isMuted;
  }

  public get cabin(): boolean {
    return this.isCabin;
  }

  public start(): void {
    if (this.isRunning) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const now = this.ctx.currentTime;

    // Sub-bass highpass filter stops laptop speaker rattle ("phati" distortion)
    const subCut = this.ctx.createBiquadFilter();
    subCut.type = 'highpass';
    subCut.frequency.value = 46;
    subCut.Q.value = 0.7;

    // Warm diesel body mid-low shaping (no heavy exhaust boom)
    this.bodyEQ = this.ctx.createBiquadFilter();
    this.bodyEQ.type = 'peaking';
    this.bodyEQ.frequency.value = 145;
    this.bodyEQ.Q.value = 0.9;
    this.bodyEQ.gain.value = 1.5;

    // Cut harsh speaker-buzz frequency band (~2.4 kHz)
    this.harshCutEQ = this.ctx.createBiquadFilter();
    this.harshCutEQ.type = 'peaking';
    this.harshCutEQ.frequency.value = 2400;
    this.harshCutEQ.Q.value = 1.0;
    this.harshCutEQ.gain.value = -4.5;

    // Dynamic load + cabin/outside smooth lowpass
    this.toneFilter = this.ctx.createBiquadFilter();
    this.toneFilter.type = 'lowpass';
    this.toneFilter.frequency.value = 1750;
    this.toneFilter.Q.value = 0.65;

    // Clean transparent limiter (zero pumping/clipping)
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -8;
    compressor.knee.value = 24;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.18;

    this.outputGain = this.ctx.createGain();
    this.outputGain.gain.setValueAtTime(this.isMuted ? 0.0001 : 0.72, now);

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.0001, now);

    this.masterGain.connect(subCut);
    subCut.connect(this.bodyEQ);
    this.bodyEQ.connect(this.harshCutEQ);
    this.harshCutEQ.connect(this.toneFilter);
    this.toneFilter.connect(compressor);
    compressor.connect(this.outputGain);
    this.outputGain.connect(this.ctx.destination);

    const layersMeta = [
      { name: 'idle', baseRpm: 800, cycles: 8, intensity: 0.15 },
      { name: 'mid', baseRpm: 1800, cycles: 10, intensity: 0.50 },
      { name: 'high', baseRpm: 3200, cycles: 12, intensity: 0.85 },
    ];

    this.layers = layersMeta.map((m) => {
      const src = this.ctx!.createBufferSource();
      src.buffer = this.buildDieselLoop(this.ctx!, m.baseRpm, m.cycles, m.intensity);
      src.loop = true;
      const gain = this.ctx!.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      gain.connect(this.masterGain!);
      src.start(now);
      return { ...m, src, gain };
    });

    // Subtle smooth mHawk Turbo Spool
    const turboNoiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const td = turboNoiseBuf.getChannelData(0);
    let tlp = 0;
    for (let i = 0; i < td.length; i++) {
      const n = Math.random() * 2 - 1;
      tlp += 0.35 * (n - tlp);
      td[i] = tlp * 0.6;
    }
    this.turboSrc = this.ctx.createBufferSource();
    this.turboSrc.buffer = turboNoiseBuf;
    this.turboSrc.loop = true;

    this.turboFilter = this.ctx.createBiquadFilter();
    this.turboFilter.type = 'bandpass';
    this.turboFilter.frequency.value = 2000;
    this.turboFilter.Q.value = 14;

    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboSrc.connect(this.turboFilter);
    this.turboFilter.connect(this.turboGain);
    this.turboGain.connect(compressor);
    this.turboSrc.start(now);

    // Play starter crank cleanly through compressor so it never clips
    const starterSrc = this.ctx.createBufferSource();
    starterSrc.buffer = this.buildStarterBuffer(this.ctx);
    const starterGain = this.ctx.createGain();
    starterGain.gain.value = this.isCabin ? 0.45 : 0.72;
    starterSrc.connect(starterGain);
    starterGain.connect(compressor);
    starterSrc.start(now);

    // Smooth engine catch after crank (~0.66s)
    this.isRunning = true;
    this.startedAt = performance.now();
    this.currentRpm = 650;
    this.masterGain.gain.setValueAtTime(0.0001, now);
    this.masterGain.gain.setValueAtTime(0.0001, now + 0.64);
    this.masterGain.gain.linearRampToValueAtTime(0.88, now + 0.80);
    this.masterGain.gain.setTargetAtTime(0.75, now + 1.05, 0.25);
  }

  public update(rpm: number, throttle: number): void {
    if (!this.isRunning || !this.ctx || !this.toneFilter || !this.bodyEQ || !this.harshCutEQ || !this.turboFilter || !this.turboGain) {
      return;
    }

    const elapsed = performance.now() - this.startedAt;
    let targetRpm = rpm;
    if (elapsed < 670) {
      targetRpm = 650;
    } else if (elapsed < 1050) {
      targetRpm = Math.max(rpm, 1320);
    }

    this.currentRpm += (targetRpm - this.currentRpm) * 0.16;
    this.load += (throttle - this.load) * 0.14;

    const now = this.ctx.currentTime;
    const r = Math.max(550, Math.min(this.maxRpm, this.currentRpm));
    const th = Math.max(0, Math.min(1, this.load));

    // Normalized crossfade weights so sum never exceeds 1.0
    const rawIdle = Math.max(0, 1 - Math.max(0, r - 850) / 1150);
    const rawHigh = Math.min(1, Math.max(0, (r - 1900) / 1400));
    const rawMid = Math.max(0, 1 - rawIdle - rawHigh * 0.8);
    const sumW = Math.max(0.001, rawIdle + rawMid + rawHigh);
    const weights = [rawIdle / sumW, rawMid / sumW, rawHigh / sumW];

    const loadBoost = 0.72 + th * 0.24;

    this.layers.forEach((layer, idx) => {
      const rate = Math.max(0.55, Math.min(2.15, r / layer.baseRpm));
      layer.src.playbackRate.setTargetAtTime(rate, now, 0.04);
      layer.gain.gain.setTargetAtTime(weights[idx] * loadBoost, now, 0.045);
    });

    const baseCutoff = this.isCabin ? 720 : 1550;
    const maxCutoff = this.isCabin ? 1500 : 3200;
    const normRpm = Math.max(0, (r - this.idleRpm) / (this.maxRpm - this.idleRpm));
    const cutoff = baseCutoff + (maxCutoff - baseCutoff) * (normRpm * 0.55 + th * 0.45);
    this.toneFilter.frequency.setTargetAtTime(cutoff, now, 0.05);

    this.bodyEQ.gain.setTargetAtTime(this.isCabin ? 2.5 : 1.0 + th * 1.5, now, 0.06);
    this.harshCutEQ.gain.setTargetAtTime(this.isCabin ? -6.0 : -4.0, now, 0.06);

    const spool = r > 1700 ? Math.min(1, ((r - 1700) / 2200) * (0.2 + th * 0.75)) : 0;
    this.turboFilter.frequency.setTargetAtTime(1900 + spool * 2200, now, 0.09);
    this.turboGain.gain.setTargetAtTime(spool * (this.isCabin ? 0.06 : 0.10), now, 0.09);
  }

  public setCabin(cabin: boolean): void {
    this.isCabin = cabin;
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.ctx && this.outputGain) {
      this.outputGain.gain.setTargetAtTime(muted ? 0.0001 : 0.72, this.ctx.currentTime, 0.03);
    }
  }

  public stop(): void {
    if (!this.isRunning || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.layers.forEach((l) => l.src.playbackRate.setTargetAtTime(0.35, now, 0.09));
    this.masterGain.gain.setTargetAtTime(0.0001, now + 0.05, 0.09);
    const closingCtx = this.ctx;
    this.ctx = null;
    this.isRunning = false;
    window.setTimeout(() => {
      void closingCtx.close();
    }, 320);
  }
}

export const scorpioDieselAudio = new ScorpioDieselAudio();

let installed = false;
let sessionEnabled = false;
let manualOffFlag = false;

export function setScorpioAudioEnabled(enabled: boolean): void {
  sessionEnabled = enabled;
  if (!enabled) {
    scorpioDieselAudio.stop();
  } else {
    manualOffFlag = false;
    if (!scorpioDieselAudio.muted && !scorpioDieselAudio.running) {
      scorpioDieselAudio.start();
    }
  }
}

export function installScorpioDieselAudio(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  (window as unknown as { __scorpioAudio?: ScorpioDieselAudio }).__scorpioAudio = scorpioDieselAudio;

  let lastTelemetryAt = 0;
  let telemetryRpm = 780;
  let telemetryThrottle = 0.08;
  let gasPressed = false;

  window.addEventListener('scorpio-telemetry', (ev: Event) => {
    const d = (ev as CustomEvent<ScorpioTelemetry>).detail;
    if (!d) return;
    lastTelemetryAt = performance.now();
    if (typeof d.rpm === 'number' && Number.isFinite(d.rpm)) telemetryRpm = d.rpm;
    if (typeof d.throttle === 'number' && Number.isFinite(d.throttle)) telemetryThrottle = d.throttle;
    if (typeof d.isCabin === 'boolean') scorpioDieselAudio.setCabin(d.isCabin);
    if (typeof d.muted === 'boolean') scorpioDieselAudio.setMuted(d.muted);
  });

  const unlock = (): void => {
    if (!sessionEnabled) return;
    if (!manualOffFlag && !scorpioDieselAudio.muted && !scorpioDieselAudio.running) {
      scorpioDieselAudio.start();
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (!sessionEnabled) return;
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') {
      gasPressed = true;
      unlock();
    } else if (k === 'm') {
      scorpioDieselAudio.setMuted(!scorpioDieselAudio.muted);
    } else if (k === 'i') {
      if (scorpioDieselAudio.running) {
        manualOffFlag = true;
        scorpioDieselAudio.stop();
      } else {
        manualOffFlag = false;
        if (!scorpioDieselAudio.muted) scorpioDieselAudio.start();
      }
    } else {
      unlock();
    }
  });
  window.addEventListener('keyup', (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') gasPressed = false;
  });

  let domRpm = 780;
  let lastDomScan = 0;

  const scanHud = (now: number): void => {
    if (now - lastDomScan < 90) return;
    lastDomScan = now;

    const buttons = document.querySelectorAll('button');
    for (let i = 0; i < buttons.length; i++) {
      const txt = (buttons[i].textContent || '').toLowerCase();
      if (txt.includes('cabin') || txt.includes('cockpit') || txt.includes('interior') || txt.includes('driver')) {
        scorpioDieselAudio.setCabin(true);
        break;
      }
      if (txt.includes('orbit') || txt.includes('chase') || txt.includes('follow') || txt.includes('bonnet') || txt.includes('hood')) {
        scorpioDieselAudio.setCabin(false);
      }
    }

    const bodyText = document.body.innerText || '';
    const m = bodyText.match(/RPM\s*[:\n\r ]*\s*(\d{3,4})/i);
    if (m) {
      const parsed = Number(m[1]);
      if (parsed >= 500 && parsed <= 5500) {
        domRpm = parsed;
      }
    }
  };

  let fallbackRpm = 780;
  const tick = (): void => {
    const now = performance.now();
    if (scorpioDieselAudio.running) {
      if (now - lastTelemetryAt < 300) {
        scorpioDieselAudio.update(telemetryRpm, telemetryThrottle);
      } else {
        scanHud(now);
        const targetRpm = gasPressed ? Math.max(domRpm, 3400) : Math.max(780, domRpm);
        fallbackRpm += (targetRpm - fallbackRpm) * (gasPressed ? 0.08 : 0.05);
        scorpioDieselAudio.update(fallbackRpm, gasPressed ? 0.95 : 0.08);
      }
    }
    window.requestAnimationFrame(tick);
  };
  window.requestAnimationFrame(tick);
}
