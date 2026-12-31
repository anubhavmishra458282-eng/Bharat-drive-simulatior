import * as THREE from 'three';

export interface ProDriveState {
  speedKmh: number;
  driftAngleDeg: number;
  isDrifting: boolean;
  raceBoostActive: boolean;
  sunGlare: number;
}

// Fast deterministic 2D tileable value noise + fBM
function hash2(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy, freq, seed);
  const b = hash2(ix + 1, iy, freq, seed);
  const c = hash2(ix, iy + 1, freq, seed);
  const d = hash2(ix + 1, iy + 1, freq, seed);

  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}

function tileFbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += tileNoise(u, v, freq, seed + o * 19) * amp;
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum / Math.max(0.0001, norm);
}

interface ProceduralPbrSet {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
}

function buildProceduralPbrSet(
  size: number,
  seed: number,
  normalStrength: number,
  roughMin: number,
  roughMax: number,
  repeatX: number,
  repeatY: number,
  addTireLanes: boolean
): ProceduralPbrSet {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const coarse = tileFbm(u, v, 8, 4, seed);
      const grain = tileNoise(u, v, 64, seed + 101);
      heights[y * size + x] = coarse * 0.65 + grain * 0.35;
    }
  }

  // 1. Sobel Normal Map
  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const nd = nImg.data;

  // 2. Roughness Map + 3. Ambient Occlusion Map
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  const rd = rImg.data;

  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const ad = aImg.data;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heights[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = sampleH(x - 1, y);
      const hR = sampleH(x + 1, y);
      const hU = sampleH(x, y - 1);
      const hD = sampleH(x, y + 1);

      const dx = (hL - hR) * normalStrength;
      const dy = (hU - hD) * normalStrength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const p = (y * size + x) * 4;
      nd[p] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      nd[p + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      nd[p + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nd[p + 3] = 255;

      const h = heights[y * size + x];
      let rough = roughMin + (roughMax - roughMin) * (1.0 - h * 0.72);
      if (addTireLanes) {
        const u = x / size;
        // Subtle polished tyre-track sheen streaks along road direction
        const laneWear = Math.exp(-Math.pow((u - 0.28) / 0.08, 2)) + Math.exp(-Math.pow((u - 0.72) / 0.08, 2));
        rough = Math.max(0.32, rough - laneWear * 0.16);
      }
      const rByte = Math.max(0, Math.min(255, Math.round(rough * 255)));
      rd[p] = rByte;
      rd[p + 1] = rByte;
      rd[p + 2] = rByte;
      rd[p + 3] = 255;

      // Micro cavity ambient occlusion
      const ao = Math.max(0.58, Math.min(1.0, 0.72 + h * 0.34));
      const aByte = Math.round(ao * 255);
      ad[p] = aByte;
      ad[p + 1] = aByte;
      ad[p + 2] = aByte;
      ad[p + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aCtx.putImageData(aImg, 0, 0);

  const setup = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    normalMap: setup(nCanvas),
    roughnessMap: setup(rCanvas),
    aoMap: setup(aCanvas),
  };
}

function buildProceduralHdriSkyTexture(): { texture: THREE.CanvasTexture; sunDir: THREE.Vector3 } {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = img.data;

  // Golden-afternoon Kanpur sun direction
  const sunDir = new THREE.Vector3(0.55, 0.42, -0.72).normalize();

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const phi = v * Math.PI; // 0 = zenith, PI/2 = horizon, PI = nadir
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let x = 0; x < w; x++) {
      const u = x / w;
      const theta = u * Math.PI * 2;
      const dirX = sinPhi * Math.cos(theta);
      const dirY = cosPhi;
      const dirZ = sinPhi * Math.sin(theta);

      let r = 0;
      let g = 0;
      let b = 0;

      if (dirY >= 0) {
        // Sky zenith -> warm Indian afternoon horizon Rayleigh gradient
        const hT = Math.pow(1.0 - dirY, 2.6);
        r = 0.14 + hT * 0.78;
        g = 0.34 + hT * 0.56;
        b = 0.74 + hT * 0.22;

        // Soft layered procedural fBM clouds
        if (dirY > 0.04) {
          const cu = (dirX / (dirY + 0.22)) * 0.18 + 0.5;
          const cv = (dirZ / (dirY + 0.22)) * 0.18 + 0.5;
          const cloudNoise = tileFbm(((cu % 1) + 1) % 1, ((cv % 1) + 1) % 1, 6, 4, 42);
          const cloudMask = Math.max(0, (cloudNoise - 0.52) * 2.4) * Math.min(1, dirY * 4.5);
          r = r * (1 - cloudMask * 0.72) + 1.0 * cloudMask * 0.72;
          g = g * (1 - cloudMask * 0.72) + 0.97 * cloudMask * 0.72;
          b = b * (1 - cloudMask * 0.72) + 0.93 * cloudMask * 0.72;
        }
      } else {
        // Warm asphalt/earth ground bounce below horizon (crucial for realistic metallic reflections!)
        const gT = Math.min(1, -dirY * 3.0);
        r = 0.42 * (1 - gT) + 0.13 * gT;
        g = 0.39 * (1 - gT) + 0.13 * gT;
        b = 0.35 * (1 - gT) + 0.14 * gT;
      }

      // Bright HDR-style Sun Disc + Warm Atmospheric Mie Halo
      const sunDot = Math.max(0, dirX * sunDir.x + dirY * sunDir.y + dirZ * sunDir.z);
      const halo = Math.pow(sunDot, 10) * 0.55 + Math.pow(sunDot, 96) * 0.9;
      const disc = sunDot > 0.9985 ? 2.0 : 0.0;
      r = Math.min(1, r + halo * 1.05 + disc);
      g = Math.min(1, g + halo * 0.92 + disc * 0.96);
      b = Math.min(1, b + halo * 0.68 + disc * 0.85);

      const p = (y * w + x) * 4;
      d[p] = Math.round(Math.pow(r, 1 / 1.15) * 255);
      d[p + 1] = Math.round(Math.pow(g, 1 / 1.15) * 255);
      d[p + 2] = Math.round(Math.pow(b, 1 / 1.15) * 255);
      d[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  return { texture, sunDir };
}

function buildSoftSpriteTexture(): THREE.CanvasTexture {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(235, 224, 205, 0.88)');
  g.addColorStop(0.45, 'rgba(210, 196, 174, 0.42)');
  g.addColorStop(1, 'rgba(195, 180, 158, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildContactAoTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Soft rectangular grounded SUV underbody AO shadow
  const grad = ctx.createRadialGradient(w / 2, h / 2, 16, w / 2, h / 2, h * 0.48);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.82)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.56)');
  grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.18)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(0.66, 1.0);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

// Lightweight WebAudio Tyre Screech Synth for Drifting
class DriftScreechAudio {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private bp: BiquadFilterNode | null = null;
  private initialized = false;

  private ensureInit(): void {
    if (this.initialized || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.initialized = true;
    this.ctx = new AudioCtx();

    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    this.bp = this.ctx.createBiquadFilter();
    this.bp.type = 'bandpass';
    this.bp.frequency.value = 1450;
    this.bp.Q.value = 8.5;

    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0.0001;

    src.connect(this.bp);
    this.bp.connect(this.gain);
    this.gain.connect(this.ctx.destination);
    src.start();
  }

  public update(intensity: number, isCabin: boolean): void {
    if (intensity > 0.08 && !this.initialized) {
      this.ensureInit();
    }
    if (!this.ctx || !this.gain || !this.bp) return;
    if (this.ctx.state === 'suspended' && intensity > 0.08) {
      void this.ctx.resume();
    }
    const now = this.ctx.currentTime;
    const vol = Math.max(0.0001, Math.min(0.22, intensity * (isCabin ? 0.11 : 0.20)));
    this.gain.gain.setTargetAtTime(vol, now, 0.04);
    this.bp.frequency.setTargetAtTime(1250 + intensity * 620, now, 0.05);
  }
}

interface DustParticle {
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

export class ScorpioProVisualsAndDrift {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly carObj: THREE.Object3D;

  private readonly roadPbr: ProceduralPbrSet;
  private readonly concretePbr: ProceduralPbrSet;
  private readonly sunDir: THREE.Vector3;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly contactAoMesh: THREE.Mesh;

  // 3D Dust & Rear-Tyre Drift Smoke
  private readonly tireDustPoints: THREE.Points;
  private readonly tireDustPos: Float32Array;
  private readonly tireDustMeta: DustParticle[] = [];
  private readonly ambientDustPoints: THREE.Points;
  private readonly ambientDustPos: Float32Array;
  private dustCursor = 0;

  // Drift & Race Physics state
  private readonly screech = new DriftScreechAudio();
  private keys = { w: false, s: false, a: false, d: false, handbrake: false, raceBoost: true };
  private prevCarPos = new THREE.Vector3();
  private hasPrevPos = false;
  private forwardSign = 1; // Auto-calibrated (+1 or -1 local Z)
  private detectedDirSamples = 0;
  private driftAngleRad = 0;
  private lateralSlideVel = 0;
  private raceSpeedKmh = 0;
  private smoothFov = 62;
  private baseFov = 62;
  private lastSceneScan = 0;
  private lastScanCount = -1;
  private cockpitActive = false;

  // Reusable scratch vectors (zero per-frame GC spikes!)
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpDelta = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer,
    carObj: THREE.Object3D
  ) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.carObj = carObj;
    this.baseFov = camera.fov || 62;
    this.smoothFov = this.baseFov;

    // 1. Soft Shadows + ACES Filmic Tone Mapping
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    // 2. Procedural HDRI Sky + PMREM Environment Reflections
    const sky = buildProceduralHdriSkyTexture();
    this.sunDir = sky.sunDir;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(sky.texture);
    scene.environment = envRT.texture;
    scene.background = sky.texture;
    pmrem.dispose();

    // Subtle atmospheric horizon fog matching HDRI horizon
    if (!scene.fog) {
      scene.fog = new THREE.FogExp2(0xcbd8e6, 0.00145);
    }

    // 3. Soft Car-Following Sun Shadow Light + Sky-Ground Ambient Bounce (AO fill)
    const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x3b352c, 0.72);
    hemi.name = 'Pro_SkyGround_AO_Hemi';
    scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff4e0, 1.85);
    this.sunLight.name = 'Pro_HDRI_SoftSun';
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 160;
    const frust = 44;
    this.sunLight.shadow.camera.left = -frust;
    this.sunLight.shadow.camera.right = frust;
    this.sunLight.shadow.camera.top = frust;
    this.sunLight.shadow.camera.bottom = -frust;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.radius = 3.5;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 4. Procedural Noise + Normal Map + Roughness Map + AO Map sets
    this.roadPbr = buildProceduralPbrSet(256, 17, 2.8, 0.42, 0.86, 14, 14, true);
    this.concretePbr = buildProceduralPbrSet(256, 73, 2.0, 0.58, 0.94, 4, 4, false);

    // 5. Grounded Contact Ambient Occlusion Shadow Plane beneath Scorpio
    const aoGeo = new THREE.PlaneGeometry(2.65, 5.15);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMat = new THREE.MeshBasicMaterial({
      map: buildContactAoTexture(),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.contactAoMesh = new THREE.Mesh(aoGeo, aoMat);
    this.contactAoMesh.name = 'Scorpio_Contact_AO_Shadow';
    this.contactAoMesh.renderOrder = 2;
    scene.add(this.contactAoMesh);

    // 6. 3D Rear-Tyre Dust & Drift Smoke Particle System (260 soft sprites)
    const dustSprite = buildSoftSpriteTexture();
    const maxTire = 260;
    this.tireDustPos = new Float32Array(maxTire * 3);
    for (let i = 0; i < maxTire; i++) {
      this.tireDustPos[i * 3 + 1] = -999;
      this.tireDustMeta.push({ age: 99, life: 1, vx: 0, vy: 0, vz: 0 });
    }
    const tdGeo = new THREE.BufferGeometry();
    tdGeo.setAttribute('position', new THREE.BufferAttribute(this.tireDustPos, 3));
    const tdMat = new THREE.PointsMaterial({
      map: dustSprite,
      color: 0xe6d9c3,
      size: 1.55,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.tireDustPoints = new THREE.Points(tdGeo, tdMat);
    this.tireDustPoints.frustumCulled = false;
    this.tireDustPoints.name = 'Scorpio_Tire_Dust_Particles';
    scene.add(this.tireDustPoints);

    // 7. 3D Ambient Sunlight Kanpur Dust Motes (visible inside cockpit & outside!)
    const maxAmb = 220;
    this.ambientDustPos = new Float32Array(maxAmb * 3);
    for (let i = 0; i < maxAmb; i++) {
      this.ambientDustPos[i * 3] = (Math.random() - 0.5) * 60;
      this.ambientDustPos[i * 3 + 1] = 0.4 + Math.random() * 8.5;
      this.ambientDustPos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const adGeo = new THREE.BufferGeometry();
    adGeo.setAttribute('position', new THREE.BufferAttribute(this.ambientDustPos, 3));
    const adMat = new THREE.PointsMaterial({
      map: dustSprite,
      color: 0xfff0d4,
      size: 0.24,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.ambientDustPoints = new THREE.Points(adGeo, adMat);
    this.ambientDustPoints.frustumCulled = false;
    this.ambientDustPoints.name = 'Kanpur_Ambient_Dust_Motes';
    scene.add(this.ambientDustPoints);

    // 8. Input + Cockpit Mode Sync
    window.addEventListener('scorpio-cockpit-mode', (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean }>).detail;
      this.cockpitActive = Boolean(detail?.active);
    });

    window.addEventListener('keydown', (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') this.keys.w = true;
      if (k === 's' || e.key === 'ArrowDown') this.keys.s = true;
      if (k === 'a' || e.key === 'ArrowLeft') this.keys.a = true;
      if (k === 'd' || e.key === 'ArrowRight') this.keys.d = true;
      if (e.code === 'Space' || e.key === 'Shift') this.keys.handbrake = true;
    });

    window.addEventListener('keyup', (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') this.keys.w = false;
      if (k === 's' || e.key === 'ArrowDown') this.keys.s = false;
      if (k === 'a' || e.key === 'ArrowLeft') this.keys.a = false;
      if (k === 'd' || e.key === 'ArrowRight') this.keys.d = false;
      if (e.code === 'Space' || e.key === 'Shift') this.keys.handbrake = false;
    });

    this.enhanceSceneMaterials();
    console.log('✨ Scorpio Pro PBR (Procedural Noise/Normal/Roughness + HDRI Sky + Soft Shadows/AO + Dust + Drift/Race) active!');
  }

  private enhanceSceneMaterials(): void {
    const carDescendants = new Set<THREE.Object3D>();
    this.carObj.traverse((o) => carDescendants.add(o));

    this.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj === this.contactAoMesh) return;

      const isCar = carDescendants.has(obj);
      const name = obj.name.toLowerCase();

      // Enable soft shadows across car & environment
      obj.receiveShadow = true;
      if (isCar || !name.includes('ground')) {
        obj.castShadow = true;
      }

      const geo = obj.geometry;
      if (geo && geo.attributes.uv && !geo.attributes.uv1) {
        geo.setAttribute('uv1', geo.attributes.uv);
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || !(m instanceof THREE.MeshStandardMaterial)) continue;
        if (m.userData.__proPbrApplied) continue;
        m.userData.__proPbrApplied = true;

        if (isCar) {
          m.envMapIntensity = Math.max(m.envMapIntensity || 1.0, 1.45);
          m.needsUpdate = true;
          continue;
        }

        const isRoad =
          name.includes('road') ||
          name.includes('asphalt') ||
          name.includes('street') ||
          name.includes('corridor') ||
          name.includes('lane') ||
          name.includes('highway') ||
          name.includes('ground') ||
          name.includes('terrain');

        const pbr = isRoad ? this.roadPbr : this.concretePbr;
        if (!m.normalMap) {
          m.normalMap = pbr.normalMap;
          m.normalScale = new THREE.Vector2(isRoad ? 0.62 : 0.38, isRoad ? 0.62 : 0.38);
        }
        if (!m.roughnessMap) {
          m.roughnessMap = pbr.roughnessMap;
          m.roughness = isRoad ? 0.88 : Math.max(0.68, m.roughness);
        }
        if (!m.aoMap) {
          m.aoMap = pbr.aoMap;
          m.aoMapIntensity = isRoad ? 0.55 : 0.72;
        }
        m.envMapIntensity = isRoad ? 0.85 : 0.65;
        m.needsUpdate = true;
      }
    });
  }

  private spawnTireDust(origin: THREE.Vector3, backDir: THREE.Vector3, rightDir: THREE.Vector3, intensity: number): void {
    const count = intensity > 0.55 ? 4 : 2;
    for (let k = 0; k < count; k++) {
      const idx = this.dustCursor;
      this.dustCursor = (this.dustCursor + 1) % this.tireDustMeta.length;

      const side = k % 2 === 0 ? -0.82 : 0.82;
      const px = origin.x + rightDir.x * side + backDir.x * 1.55 + (Math.random() - 0.5) * 0.25;
      const py = origin.y + 0.16 + Math.random() * 0.18;
      const pz = origin.z + rightDir.z * side + backDir.z * 1.55 + (Math.random() - 0.5) * 0.25;

      this.tireDustPos[idx * 3] = px;
      this.tireDustPos[idx * 3 + 1] = py;
      this.tireDustPos[idx * 3 + 2] = pz;

      const p = this.tireDustMeta[idx];
      p.age = 0;
      p.life = 0.75 + Math.random() * 0.65 + intensity * 0.5;
      p.vx = backDir.x * (2.5 + intensity * 5.0) + (Math.random() - 0.5) * (1.8 + intensity * 2.5);
      p.vy = 0.85 + Math.random() * (0.9 + intensity * 1.2);
      p.vz = backDir.z * (2.5 + intensity * 5.0) + (Math.random() - 0.5) * (1.8 + intensity * 2.5);
    }
  }

  public update(dtRaw: number): void {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw));
    const now = performance.now();

    // Periodically apply procedural PBR maps to newly streamed map chunks / GLBs
    if (now - this.lastSceneScan > 1100 && (this.scene.children.length !== this.lastScanCount || now < 12000)) {
      this.lastSceneScan = now;
      this.lastScanCount = this.scene.children.length;
      this.enhanceSceneMaterials();
    }

    this.carObj.getWorldPosition(this.tmpPos);
    this.carObj.getWorldQuaternion(this.tmpQuat);

    // Detect real forward direction from live car motion so drift/boost always match car heading
    if (this.hasPrevPos) {
      this.tmpDelta.subVectors(this.tmpPos, this.prevCarPos);
      const dist = Math.hypot(this.tmpDelta.x, this.tmpDelta.z);
      if (this.keys.w && dist > 0.04 && this.detectedDirSamples < 12) {
        const zFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.tmpQuat);
        const dot = this.tmpDelta.x * zFwd.x + this.tmpDelta.z * zFwd.z;
        if (Math.abs(dot) > 0.02) {
          this.forwardSign = dot >= 0 ? 1 : -1;
          this.detectedDirSamples += 1;
        }
      }
      const instKmh = (dist / dt) * 3.6;
      if (instKmh < 320) {
        this.raceSpeedKmh += (instKmh - this.raceSpeedKmh) * Math.min(1, dt * 8);
      }
    } else {
      this.hasPrevPos = true;
    }

    this.tmpFwd.set(0, 0, this.forwardSign).applyQuaternion(this.tmpQuat).normalize();
    this.tmpRight.set(1, 0, 0).applyQuaternion(this.tmpQuat).normalize();

    // 1. Update Car-Following Soft Shadow Sun + Grounded Contact AO Plane
    this.sunLight.position.copy(this.tmpPos).addScaledVector(this.sunDir, 68);
    this.sunLight.target.position.copy(this.tmpPos);
    this.sunLight.target.updateMatrixWorld();

    this.contactAoMesh.position.set(this.tmpPos.x, this.tmpPos.y + 0.03, this.tmpPos.z);
    this.contactAoMesh.rotation.y = this.carObj.rotation.y;
    this.contactAoMesh.visible = !this.cockpitActive;

    // 2. Drift Physics (Slip Angle, Lateral Slide Momentum, Counter-Steer & Tyre Screech)
    const steerDir = (this.keys.a ? 1 : 0) - (this.keys.d ? 1 : 0);
    const highSpeedCorner = this.raceSpeedKmh > 55 && Math.abs(steerDir) > 0 && this.keys.w;
    const handbrakeDrift = this.keys.handbrake && this.raceSpeedKmh > 18 && Math.abs(steerDir) > 0;
    const isDrifting = handbrakeDrift || (highSpeedCorner && this.raceSpeedKmh > 85);

    const maxSlipRad = handbrakeDrift ? 0.50 : 0.28; // up to ~29° aggressive drift angle
    const targetSlip = isDrifting ? steerDir * maxSlipRad : 0;
    const slipRate = isDrifting ? 5.2 : 6.4;
    this.driftAngleRad += (targetSlip - this.driftAngleRad) * Math.min(1, dt * slipRate);

    // Smooth lateral drift momentum
    const targetLat = isDrifting ? -steerDir * Math.min(11, this.raceSpeedKmh * 0.10) : 0;
    this.lateralSlideVel += (targetLat - this.lateralSlideVel) * Math.min(1, dt * 4.5);

    // Apply physical drift visual yaw & realistic Scorpio SUV body roll to child chassis meshes
    const primaryChild = this.carObj.children[0];
    if (primaryChild && !this.cockpitActive) {
      if (primaryChild.userData.__baseRotY === undefined) {
        primaryChild.userData.__baseRotY = primaryChild.rotation.y;
        primaryChild.userData.__baseRotZ = primaryChild.rotation.z;
      }
      const targetRoll = -steerDir * Math.min(0.055, this.raceSpeedKmh * 0.00055) - this.driftAngleRad * 0.09;
      primaryChild.rotation.y = (primaryChild.userData.__baseRotY as number) + this.driftAngleRad * 0.65;
      primaryChild.rotation.z += (((primaryChild.userData.__baseRotZ as number) + targetRoll) - primaryChild.rotation.z) * Math.min(1, dt * 8);
    }

    const driftIntensity = Math.min(1, Math.abs(this.driftAngleRad) / 0.36);
    this.screech.update(isDrifting || driftIntensity > 0.22 ? driftIntensity : 0, this.cockpitActive);

    // 3. Dynamic Race-Speed FOV Warp (Both Cockpit & Outside View!)
    const speedFactor = Math.min(1, this.raceSpeedKmh / 185);
    const targetFov = this.baseFov + speedFactor * (this.cockpitActive ? 13 : 16);
    this.smoothFov += (targetFov - this.smoothFov) * Math.min(1, dt * 5.5);
    if (Math.abs(this.camera.fov - this.smoothFov) > 0.05) {
      this.camera.fov = this.smoothFov;
      this.camera.updateProjectionMatrix();
    }

    // 4. Spawn & Simulate 3D Tire Dust / Drift Smoke Particles
    if (this.raceSpeedKmh > 14 || driftIntensity > 0.16) {
      const backDir = this.tmpFwd.clone().negate();
      const dustStrength = Math.max(speedFactor * 0.45, driftIntensity);
      if (Math.random() < 0.35 + dustStrength * 0.65) {
        this.spawnTireDust(this.tmpPos, backDir, this.tmpRight, dustStrength);
      }
    }

    const tdAttr = this.tireDustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.tireDustMeta.length; i++) {
      const p = this.tireDustMeta[i];
      if (p.age >= p.life) continue;
      p.age += dt;
      if (p.age >= p.life) {
        this.tireDustPos[i * 3 + 1] = -999;
      } else {
        this.tireDustPos[i * 3] += p.vx * dt;
        this.tireDustPos[i * 3 + 1] += p.vy * dt;
        this.tireDustPos[i * 3 + 2] += p.vz * dt;
        p.vx *= 0.96;
        p.vz *= 0.96;
        p.vy *= 0.97;
      }
    }
    tdAttr.needsUpdate = true;

    // 5. Update 3D Ambient Sunlight Dust Motes (wraps seamlessly around car in 60m box!)
    const adAttr = this.ambientDustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const ambCount = this.ambientDustPos.length / 3;
    for (let i = 0; i < ambCount; i++) {
      let x = this.ambientDustPos[i * 3] + Math.sin(now * 0.0005 + i) * 0.35 * dt;
      let y = this.ambientDustPos[i * 3 + 1] + Math.cos(now * 0.0007 + i * 1.3) * 0.18 * dt;
      let z = this.ambientDustPos[i * 3 + 2] + Math.cos(now * 0.0004 + i * 0.7) * 0.35 * dt;

      if (x - this.tmpPos.x > 30) x -= 60;
      else if (x - this.tmpPos.x < -30) x += 60;
      if (z - this.tmpPos.z > 30) z -= 60;
      else if (z - this.tmpPos.z < -30) z += 60;
      if (y < 0.3) y = 8.5;
      else if (y > 9.0) y = 0.5;

      this.ambientDustPos[i * 3] = x;
      this.ambientDustPos[i * 3 + 1] = y;
      this.ambientDustPos[i * 3 + 2] = z;
    }
    adAttr.needsUpdate = true;

    // 6. Broadcast live Drift, Race Speed & HDRI Sun Glare to Cockpit Overlay
    const sunGlare = Math.max(0, this.tmpFwd.dot(this.sunDir));
    const proState: ProDriveState = {
      speedKmh: this.raceSpeedKmh,
      driftAngleDeg: (this.driftAngleRad * 180) / Math.PI,
      isDrifting: isDrifting || driftIntensity > 0.25,
      raceBoostActive: this.keys.raceBoost && this.keys.w,
      sunGlare,
    };
    window.dispatchEvent(new CustomEvent('scorpio-pro-state', { detail: proState }));

    this.prevCarPos.copy(this.tmpPos);
  }
}
