import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  KANPUR_LANDMARKS,
  VEHICLE_SPECS,
  type ActiveMissionState,
  type CameraMode,
  type HudSnapshot,
  type MissionDef,
  type PlayerSave,
  type TransmissionMode,
  type VehicleId,
  type VehicleInputState,
  type WeatherMode,
  type WheelStyle,
} from './types';
import { createTextureLibrary, type TextureLibrary } from './textures';
import { buildKanpurWorld, type KanpurWorld } from './kanpurWorld';
import {
  pushScorpioCockpitTelemetry,
  setScorpioCockpitActive,
} from './kanpur3d/ScorpioCockpitOverlay';
import { buildPlayerVehicle, type PlayerVehicleRig } from './vehicleBuilder';
import { IndianTrafficSystem } from './trafficSystem';
import { VehicleAudio } from './audio';

export interface GameEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMissionComplete: (mission: MissionDef, elapsedSec: number, reward: number) => void;
  onMissionFail: (mission: MissionDef, reason: string) => void;
}

const WEATHER_CONFIG: Record<
  WeatherMode,
  {
    sky: number;
    fogDensity: number;
    sunColor: number;
    sunIntensity: number;
    sunPos: [number, number, number];
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    exposure: number;
    nightFactor: number;
    rainFactor: number;
    hour: number;
  }
> = {
  day: {
    sky: 0x9ec6e8,
    fogDensity: 0.0022,
    sunColor: 0xfff3db,
    sunIntensity: 2.15,
    sunPos: [95, 130, 65],
    hemiSky: 0xb7dcf8,
    hemiGround: 0x73634e,
    hemiIntensity: 0.85,
    exposure: 1.08,
    nightFactor: 0.0,
    rainFactor: 0.0,
    hour: 10.5,
  },
  sunset: {
    sky: 0xd98f66,
    fogDensity: 0.0028,
    sunColor: 0xffa663,
    sunIntensity: 1.9,
    sunPos: [-140, 32, 40],
    hemiSky: 0xf4a87e,
    hemiGround: 0x4b3b34,
    hemiIntensity: 0.65,
    exposure: 1.02,
    nightFactor: 0.45,
    rainFactor: 0.0,
    hour: 17.8,
  },
  night: {
    sky: 0x0c1322,
    fogDensity: 0.0038,
    sunColor: 0x6f92cc,
    sunIntensity: 0.55,
    sunPos: [-60, 110, -80],
    hemiSky: 0x1e2e4f,
    hemiGround: 0x13161c,
    hemiIntensity: 0.48,
    exposure: 1.15,
    nightFactor: 1.0,
    rainFactor: 0.0,
    hour: 21.5,
  },
  rain: {
    sky: 0x647482,
    fogDensity: 0.0054,
    sunColor: 0xcbd5e1,
    sunIntensity: 0.95,
    sunPos: [40, 100, 30],
    hemiSky: 0x7b8c9e,
    hemiGround: 0x3b4248,
    hemiIntensity: 0.72,
    exposure: 0.98,
    nightFactor: 0.55,
    rainFactor: 1.0,
    hour: 15.2,
  },
  fog: {
    sky: 0xc9d0d6,
    fogDensity: 0.0115,
    sunColor: 0xe6e0d4,
    sunIntensity: 1.1,
    sunPos: [60, 75, 40],
    hemiSky: 0xd0d6dc,
    hemiGround: 0x7a766f,
    hemiIntensity: 0.78,
    exposure: 1.0,
    nightFactor: 0.25,
    rainFactor: 0.15,
    hour: 7.4,
  },
};

// Pre-allocated math helpers to keep the render loop GC-free
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();

export class BharatDriveEngine {
  private container: HTMLElement;
  private callbacks: GameEngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private tex: TextureLibrary;
  private world: KanpurWorld;
  private traffic: IndianTrafficSystem;
  private vehicle: PlayerVehicleRig;
  private cockpitOffsetKey = '';
  private audio = new VehicleAudio();

  // Rain particles
  private rainLines: THREE.LineSegments;
  private rainPositions: Float32Array;

  // Mission checkpoint visual marker
  private waypointGroup = new THREE.Group();
  private waypointRing: THREE.Mesh;
  private waypointBeam: THREE.Mesh;

  // Player Physics State
  private pos = new THREE.Vector3(-82, 0, 5.5); // Kalpi Road facing Bada Chauraha & Ghantaghar!
  private yaw = -Math.PI / 2; // facing +X east
  private speed = 0; // signed m/s (+ forward, - reverse)
  private steerAngle = 0; // radians
  private wheelSpin = 0;
  private rpm = 800;
  private gear = 1; // -1=R, 0=N, 1..5
  private fuel = 92;
  private pitchAngle = 0;
  private rollAngle = 0;
  private bounceY = 0;
  private bounceVel = 0;
  private stalled = false;
  private engineOn = true;
  private lastCollisionCooldown = 0;
  private speedBreakerBump = 0;
  private collisionFlash = 0;
  private wrongGearWarning = false;

  // Controls & Modes
  private keys: Record<string, boolean> = {};
  private touchInput: Partial<VehicleInputState> = {};
  private handbrake = false;
  private headlights = false;
  private leftIndicator = false;
  private rightIndicator = false;
  private hazard = false;
  private hornPressed = false;
  private blinkTimer = 0;
  private indicatorBlinkOn = false;
  private cameraMode: CameraMode = 'chase';
  private weather: WeatherMode = 'day';
  private transmission: TransmissionMode = 'auto';
  private garageOpen = false;
  private paused = false;
  private garageOrbitAngle = 0.65;
  private orbitUserAngle = 0;
  private activeMission: ActiveMissionState | null = null;
  private save: PlayerSave;

  // Loop management
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private simTimeSec = 0;
  private hudAccum = 0;
  private clusterAccum = 0;
  private wiperPhase = 0;
  private signalWarning = false;
  private currentLandmark = 'Kalpi Road';
  private nextLandmark = 'Bada Chauraha';
  private nextLandmarkDist = 82;

  constructor(container: HTMLElement, initialSave: PlayerSave, callbacks: GameEngineCallbacks) {
    this.container = container;
    this.save = initialSave;
    this.transmission = initialSave.transmission;
    this.callbacks = callbacks;
    this.audio.setMuted(initialSave.muted);

    // Create WebGLRenderer first, then inspect its context safely (never call loseContext on a probe canvas)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.isSoftwareGl = (() => {
      try {
        const gl = this.renderer.getContext();
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    // Handle WebGL context loss gracefully
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(WEATHER_CONFIG.day.sky);
    this.fog = new THREE.FogExp2(WEATHER_CONFIG.day.sky, WEATHER_CONFIG.day.fogDensity);
    this.scene.fog = this.fog;

    // Studio environment map for crisp metallic car paint & glass reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.15, 950);

    // Lighting rig (warm key sun + cool hemisphere fill)
    this.hemiLight = new THREE.HemisphereLight(0xb7dcf8, 0x73634e, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff3db, 2.15);
    this.sunLight.position.set(95, 130, 65);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    const d = 95;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Build textures, Kanpur city, Indian traffic, and Vehicle player vehicle
    this.tex = createTextureLibrary(this.renderer);
    this.world = buildKanpurWorld(this.tex);
    this.scene.add(this.world.group);

    this.traffic = new IndianTrafficSystem();
    this.scene.add(this.traffic.group);

    const vId = initialSave.selectedVehicle;
    this.vehicle = buildPlayerVehicle(
      vId,
      initialSave.paintByVehicle[vId],
      initialSave.wheelStyle,
      this.tex
    );
    this.vehicle.root.position.copy(this.pos);
    this.vehicle.root.rotation.y = this.yaw;
    this.scene.add(this.vehicle.root);
    setScorpioCockpitActive(this.cameraMode === 'cockpit', 'classic3d');

    // Rain streak particle geometry (follows player)
    const rainCount = 700;
    this.rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 90;
      const ry = Math.random() * 34;
      const rz = (Math.random() - 0.5) * 90;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx - 0.12;
      this.rainPositions[idx + 4] = ry - 1.5;
      this.rainPositions[idx + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.45,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);

    // Golden Mission Waypoint Ring + Beacon
    this.waypointRing = new THREE.Mesh(
      new THREE.RingGeometry(4.5, 5.4, 36),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    this.waypointRing.rotation.x = -Math.PI / 2;
    this.waypointRing.position.y = 0.25;
    this.waypointGroup.add(this.waypointRing);

    this.waypointBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(4.8, 4.8, 22, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.waypointBeam.position.y = 11;
    this.waypointGroup.add(this.waypointBeam);
    this.waypointGroup.visible = false;
    this.scene.add(this.waypointGroup);

    // Apply initial lighting preset & snap camera cleanly
    this.setWeather('day');
    this.updateCamera(1.0, true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Input listeners
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);

    this.lastTimeMs = performance.now();
    this.emitHud();
    this.tick();
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.paused) return;
    this.audio.unlock();
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    if (!this.keys[code]) {
      if (code === 'KeyE') this.shiftGear(1);
      if (code === 'KeyQ') this.shiftGear(-1);
      if (code === 'KeyR') this.setGear(-1);
      if (code === 'KeyN') this.setGear(0);
      if (code === 'KeyC') this.cycleCamera();
      if (code === 'KeyH') this.toggleHeadlights();
      if (code === 'KeyZ') this.toggleIndicator('left');
      if (code === 'KeyX') this.toggleIndicator('right');
      if (code === 'KeyB' || code === 'Space') this.toggleHandbrake();
      if (code === 'KeyI') this.startEngine();
      if (code === 'KeyF') this.setHorn(true);
      if (code === 'KeyT') this.toggleTransmission();
    }
    this.keys[code] = true;
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    if (this.paused) return;
    const code = e.code;
    this.keys[code] = false;
    if (code === 'KeyF') this.setHorn(false);
  };

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.keys = {};
      this.hornPressed = false;
      this.audio.setHorn(false);
      this.audio.setMuted(true);
    } else {
      this.audio.setMuted(this.save.muted);
    }
  }

  // Public API for React UI controls
  public unlockAudio(): void {
    this.audio.unlock();
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public setTouchInput(partial: Partial<VehicleInputState>): void {
    this.audio.unlock();
    this.touchInput = { ...this.touchInput, ...partial };
  }

  public setHorn(active: boolean): void {
    this.audio.unlock();
    this.hornPressed = active;
    this.audio.setHorn(active);
  }

  public toggleHandbrake(): void {
    this.handbrake = !this.handbrake;
    this.audio.playGearShift();
  }

  public toggleHeadlights(): void {
    this.headlights = !this.headlights;
    this.audio.playIndicatorTick(this.headlights);
  }

  public toggleIndicator(side: 'left' | 'right' | 'hazard'): void {
    if (side === 'left') {
      this.leftIndicator = !this.leftIndicator;
      if (this.leftIndicator) {
        this.rightIndicator = false;
        this.hazard = false;
      }
    } else if (side === 'right') {
      this.rightIndicator = !this.rightIndicator;
      if (this.rightIndicator) {
        this.leftIndicator = false;
        this.hazard = false;
      }
    } else {
      this.hazard = !this.hazard;
      if (this.hazard) {
        this.leftIndicator = false;
        this.rightIndicator = false;
      }
    }
    this.audio.playIndicatorTick(true);
  }

  public shiftGear(delta: number): void {
    this.audio.unlock();
    const maxGear = VEHICLE_SPECS[this.vehicle.id].gearRatios.length - 2;
    const next = THREE.MathUtils.clamp(this.gear + delta, -1, maxGear);
    if (next !== this.gear) {
      this.gear = next;
      this.audio.playGearShift();
      if (this.stalled && next === 0) this.stalled = false;
    }
  }

  public setGear(g: number): void {
    const maxGear = VEHICLE_SPECS[this.vehicle.id].gearRatios.length - 2;
    this.gear = THREE.MathUtils.clamp(g, -1, maxGear);
    this.audio.playGearShift();
  }

  public startEngine(): void {
    this.engineOn = true;
    this.stalled = false;
    this.rpm = VEHICLE_SPECS[this.vehicle.id].idleRpm;
    this.audio.playGearShift();
  }

  public toggleTransmission(): void {
    this.transmission = this.transmission === 'manual' ? 'auto' : 'manual';
    if (this.transmission === 'auto' && this.stalled) {
      this.stalled = false;
      this.engineOn = true;
    }
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'cockpit', 'orbit'];
    const nextIdx = (order.indexOf(this.cameraMode) + 1) % order.length;
    this.cameraMode = order[nextIdx];
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  public setWeather(mode: WeatherMode): void {
    this.weather = mode;
    const cfg = WEATHER_CONFIG[mode];
    this.scene.background = new THREE.Color(cfg.sky);
    this.fog.color.setHex(cfg.sky);
    this.fog.density = cfg.fogDensity;
    this.sunLight.color.setHex(cfg.sunColor);
    this.sunLight.intensity = cfg.sunIntensity;
    this.hemiLight.color.setHex(cfg.hemiSky);
    this.hemiLight.groundColor.setHex(cfg.hemiGround);
    this.hemiLight.intensity = cfg.hemiIntensity;
    this.renderer.toneMappingExposure = cfg.exposure;
    this.rainLines.visible = mode === 'rain';
    this.world.setNightFactor(cfg.nightFactor, cfg.rainFactor);

    // Automatically turn headlights on when switching to night/rain/fog
    if (mode === 'night' || mode === 'rain' || mode === 'fog') {
      this.headlights = true;
    } else if (mode === 'day') {
      this.headlights = false;
    }
  }

  public setGarageOpen(open: boolean): void {
    this.garageOpen = open;
    if (open) {
      this.speed = 0;
      this.audio.setHorn(false);
    }
  }

  public rotateGarageView(deltaRad: number): void {
    this.garageOrbitAngle += deltaRad;
    this.orbitUserAngle += deltaRad;
  }

  public updateSaveAndVehicle(newSave: PlayerSave, rebuildVehicle = false): void {
    this.save = newSave;
    this.transmission = newSave.transmission;
    this.audio.setMuted(newSave.muted);

    if (rebuildVehicle || this.vehicle.id !== newSave.selectedVehicle) {
      this.scene.remove(this.vehicle.root);
      this.vehicle.dispose();
      this.vehicle = buildPlayerVehicle(
        newSave.selectedVehicle,
        newSave.paintByVehicle[newSave.selectedVehicle],
        newSave.wheelStyle,
        this.tex
      );
      this.vehicle.root.position.copy(this.pos);
      this.vehicle.root.rotation.y = this.yaw;
      this.scene.add(this.vehicle.root);
    } else {
      const paintId = newSave.paintByVehicle[newSave.selectedVehicle];
      this.vehicle.setPaint(paintId);
      this.vehicle.setWheelStyle(newSave.wheelStyle);
    }
  }

  public setPaint(paintId: string): void {
    this.vehicle.setPaint(paintId);
  }

  public setWheelStyle(style: WheelStyle): void {
    this.vehicle.setWheelStyle(style);
  }

  public respawnAtLandmark(x: number, z: number, yaw = -Math.PI / 2): void {
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.speed = 0;
    this.steerAngle = 0;
    this.gear = 1;
    this.stalled = false;
    this.engineOn = true;
    this.handbrake = false;
    this.vehicle.root.position.copy(this.pos);
    this.vehicle.root.rotation.y = this.yaw;
    this.updateCamera(1.0, true);
  }

  public startMission(mission: MissionDef): void {
    this.activeMission = {
      mission,
      waypointIndex: 0,
      elapsedSec: 0,
      hits: 0,
      redLightViolations: 0,
      parkingHoldSec: 0,
      status: 'active',
    };
    this.respawnAtLandmark(mission.startX, mission.startZ, mission.startYaw);
    if (mission.recommendedWeather) {
      this.setWeather(mission.recommendedWeather);
    }
    this.garageOpen = false;
    this.audio.playCheckpoint();
    this.syncWaypointMarker();
  }

  public cancelMission(): void {
    this.activeMission = null;
    this.waypointGroup.visible = false;
  }

  private syncWaypointMarker(): void {
    if (!this.activeMission || this.activeMission.status !== 'active') {
      this.waypointGroup.visible = false;
      return;
    }
    const wp = this.activeMission.mission.waypoints[this.activeMission.waypointIndex];
    if (!wp) {
      this.waypointGroup.visible = false;
      return;
    }
    this.waypointGroup.position.set(wp.x, 0, wp.z);
    const scale = (wp.radius || 10) / 5.0;
    this.waypointRing.scale.set(scale, scale, 1);
    this.waypointBeam.scale.set(scale, 1, scale);
    this.waypointGroup.visible = true;
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 6);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 6);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimeMs) / 1000));
    this.lastTimeMs = now;
    this.simTimeSec += dt;

    // Update city traffic lights
    this.world.updateSignals(this.simTimeSec);

    // Update blinking indicator relay
    this.blinkTimer += dt;
    if (this.blinkTimer >= 0.46) {
      this.blinkTimer = 0;
      const anyInd = this.leftIndicator || this.rightIndicator || this.hazard;
      this.indicatorBlinkOn = anyInd ? !this.indicatorBlinkOn : false;
      if (anyInd) this.audio.playIndicatorTick(this.indicatorBlinkOn);
    }

    if (!this.garageOpen) {
      this.stepPhysics(dt);
      this.stepMissions(dt);
    } else {
      this.garageOrbitAngle += dt * 0.25;
      this.audio.updateEngine(800, 4500, 0, this.vehicle.id === 'auto', false, false);
    }

    // Update Indian traffic AI around Kanpur
    const nightFactor = WEATHER_CONFIG[this.weather].nightFactor;
    this.traffic.update(
      dt,
      this.pos.x,
      this.pos.z,
      this.simTimeSec,
      (axis, t) => this.world.getSignalStateForAxis(axis, t),
      nightFactor
    );

    // Check traffic collisions (when not in garage)
    if (!this.garageOpen) {
      this.resolveTrafficCollisions();
    }

    // Keep shadow camera tightly centered on player for razor-sharp shadows
    const cfg = WEATHER_CONFIG[this.weather];
    this.sunLight.position.set(
      this.pos.x + cfg.sunPos[0],
      cfg.sunPos[1],
      this.pos.z + cfg.sunPos[2]
    );
    this.sunLight.target.position.set(this.pos.x, 0, this.pos.z);

    // Animate rain streaks around player
    if (this.rainLines.visible) {
      const arr = this.rainPositions;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= 34 * dt;
        arr[i + 4] -= 34 * dt;
        if (arr[i + 1] < 0) {
          const rx = this.pos.x + (Math.random() - 0.5) * 90;
          const ry = 26 + Math.random() * 14;
          const rz = this.pos.z + (Math.random() - 0.5) * 90;
          arr[i] = rx;
          arr[i + 1] = ry;
          arr[i + 2] = rz;
          arr[i + 3] = rx - 0.16;
          arr[i + 4] = ry - 1.65;
          arr[i + 5] = rz;
        }
      }
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      // Animate windshield wipers in cockpit/exterior
      this.wiperPhase += dt * 4.4;
      const sweep = Math.sin(this.wiperPhase) * 0.58 + 0.58;
      this.vehicle.wiperLeft.rotation.z = sweep;
      this.vehicle.wiperRight.rotation.z = sweep;
    } else {
      this.vehicle.wiperLeft.rotation.z = THREE.MathUtils.damp(this.vehicle.wiperLeft.rotation.z, 0, 8, dt);
      this.vehicle.wiperRight.rotation.z = THREE.MathUtils.damp(this.vehicle.wiperRight.rotation.z, 0, 8, dt);
    }

    // Pulse waypoint marker rotation
    if (this.waypointGroup.visible) {
      this.waypointBeam.rotation.y += dt * 0.9;
    }

    // Smooth camera tracking
    this.updateCamera(dt, false);

    // Update live dashboard instrument cluster ~15Hz
    this.clusterAccum += dt;
    if (this.clusterAccum >= 0.065) {
      this.clusterAccum = 0;
      const spec = VEHICLE_SPECS[this.vehicle.id];
      this.vehicle.updateCluster({
        speedKmh: Math.abs(this.speed) * 3.6,
        rpm: this.rpm,
        redlineRpm: spec.redlineRpm,
        gear: this.gear,
        fuel: this.fuel,
        headlights: this.headlights,
        leftBlink: (this.leftIndicator || this.hazard) && this.indicatorBlinkOn,
        rightBlink: (this.rightIndicator || this.hazard) && this.indicatorBlinkOn,
        handbrake: this.handbrake,
      });
    }

    // Render frame
    this.renderer.render(this.scene, this.camera);

    // Push throttled HUD snapshot to React (~12Hz)
    this.hudAccum += dt;
    if (this.hudAccum >= 0.08) {
      this.hudAccum = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private stepPhysics(dt: number): void {
    const spec = VEHICLE_SPECS[this.vehicle.id];
    const upg = this.save.upgrades[this.vehicle.id];
    const engMult = 1 + upg.engine * 0.14;
    const brkMult = 1 + upg.brakes * 0.16;
    const suspMult = 1 + upg.suspension * 0.15;

    // Combine keyboard + touch inputs
    const throttleKey = this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0;
    const brakeKey = this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0;
    const clutchKey = this.keys['ShiftLeft'] || this.keys['ShiftRight'] ? 1 : 0;
    const leftKey = this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0;
    const rightKey = this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0;
    const hbKey = this.keys['Space'] ? true : false;

    const throttle = Math.max(throttleKey, this.touchInput.throttle || 0);
    const brake = Math.max(brakeKey, this.touchInput.brake || 0);
    const clutch = this.transmission === 'manual' ? Math.max(clutchKey, this.touchInput.clutch || 0) : 0;
    const steerInput = (this.touchInput.steer !== undefined && Math.abs(this.touchInput.steer) > 0.02)
      ? this.touchInput.steer
      : rightKey - leftKey;
    const activeHb = this.handbrake || hbKey || Boolean(this.touchInput.handbrake);

    // Smooth speed-sensitive steering
    const speedKmh = Math.abs(this.speed) * 3.6;
    const speedSteerScale = THREE.MathUtils.lerp(1.0, 0.42, Math.min(1, speedKmh / 140));
    const targetSteer = -steerInput * spec.maxSteerAngle * speedSteerScale;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer, spec.steerSpeed * 2.1, dt);

    // Automatic transmission shifting & effortless reverse on brake-hold
    if (this.transmission === 'auto') {
      if (this.gear === -1 && throttle > 0.1 && this.speed > -0.5) {
        this.gear = 1;
      } else if (this.gear >= 1 && brake > 0.1 && this.speed < 0.4 && throttle < 0.05) {
        this.gear = -1;
      } else if (this.gear >= 1) {
        const maxGear = spec.gearRatios.length - 2;
        const ups = spec.gearShiftUpKmh ?? [0, 22, 42, 66, 92, 118, 999];
        const dns = spec.gearShiftDownKmh ?? [0, 0, 16, 34, 56, 80, 104];
        if (this.gear < maxGear && speedKmh > ups[this.gear]) this.gear += 1;
        else if (this.gear > 1 && speedKmh < dns[this.gear]) this.gear -= 1;
      }
    }

    // Engine & Gearbox physics
    const gearRatio = spec.gearRatios[this.gear + 1] || 0;
    const isNeutral = this.gear === 0;
    const topMult = engMult;
    const maxSpeedKmhCap = spec.maxSpeedKmh * engMult;
    const maxSpeedMs = maxSpeedKmhCap / 3.6;
    const finalDrive = spec.finalDriveRatio ?? 3.85;

    let driveAccel = 0;
    this.wrongGearWarning = false;

    if (this.engineOn && !this.stalled) {
      // In auto mode, S acts as throttle when in reverse!
      const effectiveThrottle =
        this.transmission === 'auto' && this.gear === -1 ? brake : throttle;
      const effectiveBrake =
        this.transmission === 'auto' && this.gear === -1 ? throttle : brake;

      const wheelRpm = Math.abs(this.speed) * 60 / (2 * Math.PI * spec.wheelRadius);
      const engagedRpm = Math.max(spec.idleRpm, wheelRpm * Math.abs(gearRatio) * finalDrive);

      if (isNeutral || clutch > 0.65) {
        const freeTarget = spec.idleRpm + effectiveThrottle * (spec.redlineRpm - spec.idleRpm) * 0.92;
        this.rpm = THREE.MathUtils.damp(this.rpm, freeTarget, 5.5, dt);
      } else {
        const loadTarget = Math.min(
          spec.redlineRpm * 1.03,
          engagedRpm + (spec.finalDriveRatio ? 0 : effectiveThrottle * 650)
        );
        this.rpm = THREE.MathUtils.damp(this.rpm, loadTarget, 6.2, dt);
      }

      // Check manual stall condition if user launches in 4th/5th gear at near-zero speed without clutch
      if (this.transmission === 'manual' && this.gear >= 4 && speedKmh < 6 && effectiveThrottle > 0.25 && clutch < 0.3) {
        this.wrongGearWarning = true;
      }

      // Compute drive force
      if (!isNeutral && clutch < 0.85) {
        const torqueCurve = 0.65 + 0.55 * Math.sin(Math.min(1, this.rpm / spec.redlineRpm) * Math.PI);
        const clutchEngage = 1 - clutch;
        const ratioPull = Math.abs(gearRatio) / 3.2;
        const baseAccel = 10.2 * spec.engineTorque * engMult * ratioPull * torqueCurve;
        const dirSign = gearRatio >= 0 ? 1 : -1;
        driveAccel = dirSign * effectiveThrottle * baseAccel * clutchEngage;
        // Exact per-gear cap matching real-world RPM band
        const maxGearArr = spec.gearMaxSpeedsKmh;
        const gearTopKmh =
          this.gear === -1
            ? maxGearArr?.[0] ?? 32
            : maxGearArr
            ? this.gear === spec.gearRatios.length - 2
              ? maxSpeedKmhCap
              : maxGearArr[this.gear + 1] ?? maxSpeedKmhCap
            : Math.min(maxSpeedMs, (maxSpeedMs / Math.max(0.75, Math.abs(gearRatio))) * 1.05) * 3.6;
        const gearTopMs = gearTopKmh / 3.6;
        if (Math.abs(this.speed) > gearTopMs && Math.sign(driveAccel) === Math.sign(this.speed)) {
          driveAccel = 0;
        }
      }

      // Service braking & handbrake
      const wetGrip = this.weather === 'rain' ? 0.72 : 1.0;
      const brakeDecel = effectiveBrake * 18.5 * spec.brakeForce * brkMult * wetGrip;
      const hbDecel = activeHb ? 21.0 * wetGrip : 0;
      const dragDecel = 0.45 + 0.004 * this.speed * this.speed;

      const prevSpeed = this.speed;
      this.speed += driveAccel * dt;

      const totalStop = (brakeDecel + hbDecel + dragDecel) * dt;
      if (Math.abs(this.speed) <= totalStop) {
        this.speed = 0;
      } else {
        this.speed -= Math.sign(this.speed) * totalStop;
      }

      // Weight transfer (pitch nose dive on brake, squat on throttle)
      const accelMs2 = (this.speed - prevSpeed) / dt;
      const targetPitch = THREE.MathUtils.clamp(-accelMs2 * 0.0045 / suspMult, -0.045, 0.045);
      this.pitchAngle = THREE.MathUtils.damp(this.pitchAngle, targetPitch, 8.5, dt);

      // Slow realistic fuel consumption
      if (effectiveThrottle > 0.1) {
        this.fuel = Math.max(5, this.fuel - dt * 0.045 * (1 + effectiveThrottle));
      }

      this.audio.updateEngine(this.rpm, spec.redlineRpm, effectiveThrottle, this.vehicle.id === 'auto', true, this.weather === 'rain');
    } else {
      this.rpm = THREE.MathUtils.damp(this.rpm, 0, 7, dt);
      if (this.rpm < 2) this.rpm = 0;
      const wetGrip = this.weather === 'rain' ? 0.72 : 1.0;
      const brakeDecel = brake * 18.5 * spec.brakeForce * brkMult * wetGrip;
      const hbDecel = activeHb ? 21.0 * wetGrip : 0;
      const offDragDecel = 1.45 + 0.004 * this.speed * this.speed;
      const totalStop = (brakeDecel + hbDecel + offDragDecel) * dt;
      if (Math.abs(this.speed) <= totalStop) {
        this.speed = 0;
      } else {
        this.speed -= Math.sign(this.speed) * totalStop;
      }
      this.pitchAngle = THREE.MathUtils.damp(this.pitchAngle, 0, 6.5, dt);
      this.audio.updateEngine(0, spec.redlineRpm, 0, this.vehicle.id === 'auto', false, this.weather === 'rain');
    }

    // Bicycle steering kinematics (front-steered, vehicle faces -Z)
    if (Math.abs(this.speed) > 0.04) {
      const turnRate = (this.speed / spec.wheelBase) * Math.tan(this.steerAngle);
      this.yaw += turnRate * dt;
    }

    // Body roll during cornering
    const latForce = Math.abs(this.speed) * Math.sin(this.steerAngle);
    const targetRoll = THREE.MathUtils.clamp(-Math.sign(this.steerAngle) * latForce * 0.0085 * Math.sign(this.speed || 1) / suspMult, -0.065, 0.065);
    this.rollAngle = THREE.MathUtils.damp(this.rollAngle, targetRoll, 7.5, dt);

    // Move along local -Z forward vector rotated by yaw
    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.pos.addScaledVector(_fwd, this.speed * dt);

    // Resolve static city collisions (buildings, landmarks, Bada Chauraha island)
    this.resolveStaticCollisions();

    // Speed breaker bounce simulation
    this.speedBreakerBump = Math.max(0, this.speedBreakerBump - dt * 2.5);
    this.collisionFlash = Math.max(0, this.collisionFlash - dt * 2.8);
    this.lastCollisionCooldown = Math.max(0, this.lastCollisionCooldown - dt);

    for (const sb of this.world.speedBreakers) {
      const dx = Math.abs(this.pos.x - sb.x);
      const dz = Math.abs(this.pos.z - sb.z);
      if (dx < 0.75 && dz < sb.halfLen && Math.abs(this.speed) > 3) {
        if (this.speedBreakerBump < 0.2) {
          this.bounceVel += Math.min(2.4, Math.abs(this.speed) * 0.14);
          this.speedBreakerBump = 1.0;
          this.audio.playBump(Math.min(1, Math.abs(this.speed) / 16));
        }
      }
    }

    // Vertical suspension spring-damper
    const springForce = -this.bounceY * (65 * suspMult) - this.bounceVel * 9.5;
    this.bounceVel += springForce * dt;
    this.bounceY += this.bounceVel * dt;

    // Apply transforms to 3D rig
    this.vehicle.root.position.set(this.pos.x, 0, this.pos.z);
    this.vehicle.root.rotation.y = this.yaw;
    this.vehicle.bodyGroup.position.y = this.bounceY;
    this.vehicle.bodyGroup.rotation.x = this.pitchAngle;
    this.vehicle.bodyGroup.rotation.z = this.rollAngle;

    // Wheel spin & steering pivots
    this.wheelSpin += (this.speed / spec.wheelRadius) * dt;
    for (const pivot of this.vehicle.wheelSteerPivots) {
      pivot.rotation.y = this.steerAngle;
    }
    for (const w of this.vehicle.wheels) {
      w.rotation.x = -this.wheelSpin;
    }

    // Steering wheel rotation synced with wheel angle (feels great in cockpit!)
    this.vehicle.steeringWheel.rotation.z = this.steerAngle * 3.8;

    // Physical 6-speed gear lever position tilt
    const gMap: Record<number, [number, number]> = {
      [-1]: [0.24, -0.26],
      0: [0, 0],
      1: [0.24, -0.18],
      2: [-0.24, -0.18],
      3: [0.24, 0],
      4: [-0.24, 0],
      5: [0.24, 0.18],
      6: [-0.24, 0.18],
    };
    const [gx, gz] = gMap[this.gear] || [0, 0];
    this.vehicle.gearLever.rotation.x = THREE.MathUtils.damp(this.vehicle.gearLever.rotation.x, gx, 14, dt);
    this.vehicle.gearLever.rotation.z = THREE.MathUtils.damp(this.vehicle.gearLever.rotation.z, gz, 14, dt);

    // Physical handbrake pull
    this.vehicle.handbrakeLever.rotation.x = THREE.MathUtils.damp(
      this.vehicle.handbrakeLever.rotation.x,
      activeHb ? 0.52 : 0,
      14,
      dt
    );

    // Vehicle Lights (headlights, brake lights, blinkers)
    this.vehicle.headlightMeshes.color.setHex(this.headlights ? 0xffffff : 0xcbd5e1);
    const beamPower = this.headlights ? (WEATHER_CONFIG[this.weather].nightFactor > 0.3 ? 110 : 35) : 0;
    for (const b of this.vehicle.headlightBeams) {
      b.intensity = beamPower;
    }
    this.vehicle.brakeLightMat.color.setHex(brake > 0.1 || activeHb ? 0xff2222 : this.headlights ? 0x991b1b : 0x521212);
    const lOn = (this.leftIndicator || this.hazard) && this.indicatorBlinkOn;
    const rOn = (this.rightIndicator || this.hazard) && this.indicatorBlinkOn;
    this.vehicle.leftBlinkMat.color.setHex(lOn ? 0xffb300 : 0x5c360d);
    this.vehicle.rightBlinkMat.color.setHex(rOn ? 0xffb300 : 0x5c360d);

    // Push direct telemetry to shared photorealistic 2D Scorpio cockpit overlay
    if (this.cameraMode === 'cockpit' && !this.garageOpen) {
      pushScorpioCockpitTelemetry({
        speedKmh,
        rpm: this.rpm,
        redlineRpm: spec.redlineRpm,
        gear: this.gear,
        steerRightRad: -this.steerAngle,
        fuel: this.fuel,
        throttle,
        brake,
        handbrake: activeHb,
        headlights: this.headlights,
        leftBlink: lOn,
        rightBlink: rOn,
        engineOn: this.engineOn,
        stalled: this.stalled,
        weather: this.weather,
        wiperPhase: this.wiperPhase,
        headingDeg: (-this.yaw * 180) / Math.PI,
        locationLabel: this.currentLandmark,
        modeLabel: 'Classic 3D',
      });
    }

    // Track nearest Kanpur landmarks & traffic signal violation warning
    let bestDist = Infinity;
    let bestName = 'Kanpur Road';
    let secondDist = Infinity;
    let secondName = 'Bada Chauraha';
    for (const lm of KANPUR_LANDMARKS) {
      const dist = Math.hypot(this.pos.x - lm.x, this.pos.z - lm.z);
      if (dist < bestDist) {
        secondDist = bestDist;
        secondName = bestName;
        bestDist = dist;
        bestName = lm.name;
      } else if (dist < secondDist) {
        secondDist = dist;
        secondName = lm.name;
      }
    }
    this.currentLandmark = bestName;
    this.nextLandmark = secondName;
    this.nextLandmarkDist = secondDist;

    // Warn player if approaching a red signal at speed
    this.signalWarning = false;
    const absFwdX = Math.abs(_fwd.x);
    const travelAxis: 'x' | 'z' = absFwdX > 0.65 ? 'x' : 'z';
    if (this.world.getSignalStateForAxis(travelAxis, this.simTimeSec) === 'red' && speedKmh > 18) {
      for (const node of this.world.signalNodes) {
        if (node.axis === travelAxis && Math.hypot(this.pos.x - node.x, this.pos.z - node.z) < 28) {
          this.signalWarning = true;
          break;
        }
      }
    }
  }

  private resolveStaticCollisions(): void {
    const pad = 1.6;
    for (const box of this.world.colliders) {
      const cx = THREE.MathUtils.clamp(this.pos.x, box.minX, box.maxX);
      const cz = THREE.MathUtils.clamp(this.pos.z, box.minZ, box.maxZ);
      const dx = this.pos.x - cx;
      const dz = this.pos.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq < pad * pad) {
        const dist = Math.sqrt(distSq) || 0.001;
        const push = pad - dist;
        this.pos.x += (dx / dist) * push;
        this.pos.z += (dz / dist) * push;
        if (Math.abs(this.speed) > 1.8) {
          this.speed *= -0.22;
          this.registerCollisionHit(0.7);
        }
      }
    }

    for (const c of this.world.circleColliders) {
      const dx = this.pos.x - c.x;
      const dz = this.pos.z - c.z;
      const minDist = c.r + pad;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq) || 0.001;
        const push = minDist - dist;
        this.pos.x += (dx / dist) * push;
        this.pos.z += (dz / dist) * push;
        if (Math.abs(this.speed) > 1.8) {
          this.speed *= -0.22;
          this.registerCollisionHit(0.65);
        }
      }
    }
  }

  private resolveTrafficCollisions(): void {
    const pRadius = 1.45;
    for (const a of this.traffic.agents) {
      const tRadius = Math.max(a.width, a.length * 0.45) * 0.65;
      const dx = this.pos.x - a.x;
      const dz = this.pos.z - a.z;
      const minDist = pRadius + tRadius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq) || 0.001;
        const push = minDist - dist;
        this.pos.x += (dx / dist) * push;
        this.pos.z += (dz / dist) * push;
        this.speed *= 0.35;
        a.speed = 0;
        this.registerCollisionHit(0.85);
      }
    }
  }

  private registerCollisionHit(strength: number): void {
    if (this.lastCollisionCooldown > 0) return;
    this.lastCollisionCooldown = 0.85;
    this.collisionFlash = 1.0;
    this.bounceVel += 0.9;
    this.audio.playBump(strength);
    if (this.activeMission && this.activeMission.status === 'active') {
      this.activeMission.hits += 1;
      if (this.activeMission.mission.maxHits !== undefined && this.activeMission.hits > this.activeMission.mission.maxHits) {
        this.activeMission.status = 'failed';
        this.activeMission.failReason = 'Too many collisions during driving test.';
        this.waypointGroup.visible = false;
        this.callbacks.onMissionFail(this.activeMission.mission, this.activeMission.failReason);
      }
    }
  }

  private stepMissions(dt: number): void {
    const mState = this.activeMission;
    if (!mState || mState.status !== 'active') return;
    const m = mState.mission;
    mState.elapsedSec += dt;

    if (m.timeLimitSec && mState.elapsedSec > m.timeLimitSec) {
      mState.status = 'failed';
      mState.failReason = 'Time expired before reaching the destination.';
      this.waypointGroup.visible = false;
      this.callbacks.onMissionFail(m, mState.failReason);
      return;
    }

    const wp = m.waypoints[mState.waypointIndex];
    if (!wp) return;
    const dist = Math.hypot(this.pos.x - wp.x, this.pos.z - wp.z);
    const radius = wp.radius || 10;

    if (dist <= radius) {
      if (m.isParking && mState.waypointIndex === m.waypoints.length - 1) {
        // Must hold near-zero speed inside parking bay for 2 seconds
        if (Math.abs(this.speed) < 0.8) {
          mState.parkingHoldSec += dt;
        } else {
          mState.parkingHoldSec = Math.max(0, mState.parkingHoldSec - dt * 0.5);
        }
        if (mState.parkingHoldSec >= 1.8) {
          this.completeActiveMission();
        }
      } else {
        mState.waypointIndex += 1;
        if (mState.waypointIndex >= m.waypoints.length) {
          this.completeActiveMission();
        } else {
          this.audio.playCheckpoint();
          this.syncWaypointMarker();
        }
      }
    }
  }

  private completeActiveMission(): void {
    if (!this.activeMission) return;
    this.activeMission.status = 'success';
    this.waypointGroup.visible = false;
    this.audio.playMissionSuccess();
    this.callbacks.onMissionComplete(
      this.activeMission.mission,
      this.activeMission.elapsedSec,
      this.activeMission.mission.reward
    );
  }

  private updateCamera(dt: number, snap: boolean): void {
    const spec = VEHICLE_SPECS[this.vehicle.id];
    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    if (this.garageOpen) {
      this.vehicle.root.visible = true;
      setScorpioCockpitActive(false, 'classic3d');
      if (this.cockpitOffsetKey !== '') {
        this.cockpitOffsetKey = '';
        this.camera.clearViewOffset();
        this.camera.updateProjectionMatrix();
      }
      // Smooth showcase orbit around player vehicle
      const dist = this.vehicle.id === 'auto' ? 5.2 : 6.8;
      _camDesired.set(
        this.pos.x + Math.cos(this.garageOrbitAngle) * dist,
        2.3,
        this.pos.z + Math.sin(this.garageOrbitAngle) * dist
      );
      _lookAt.set(this.pos.x, 1.05, this.pos.z);
      this.camera.position.lerp(_camDesired, snap ? 1 : Math.min(1, dt * 6));
      this.camera.lookAt(_lookAt);
      return;
    }

    const isCockpit = this.cameraMode === 'cockpit';
    this.vehicle.root.visible = !isCockpit;
    setScorpioCockpitActive(isCockpit, 'classic3d');

    if (isCockpit) {
      const cw = this.renderer.domElement.clientWidth || 1280;
      const ch = this.renderer.domElement.clientHeight || 720;
      const key = `${cw}x${ch}`;
      let dirty = false;
      if (this.cockpitOffsetKey !== key) {
        this.cockpitOffsetKey = key;
        this.camera.setViewOffset(cw, ch, 0, Math.round(ch * 0.21), cw, ch);
        dirty = true;
      }
      // Natural RHD forward-horizon eye camera aligned for the 2D Scorpio panoramic windshield
      _camDesired
        .copy(this.pos)
        .addScaledVector(_right, 0.36)
        .addScaledVector(_fwd, 0.25);
      _camDesired.y = (this.vehicle.id === 'auto' ? 1.52 : 1.66) + this.bounceY * 0.45;
      _lookAt
        .copy(_camDesired)
        .addScaledVector(_fwd, 32);
      _lookAt.y -= 0.65 + this.pitchAngle * 4.5;
      this.camera.position.copy(_camDesired);
      this.camera.lookAt(_lookAt);
      const targetFov = 62 + Math.min(6, Math.abs(this.speed) * 0.2);
      if (Math.abs(this.camera.fov - targetFov) > 0.08) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
        dirty = true;
      }
      if (dirty) this.camera.updateProjectionMatrix();
      return;
    } else if (this.cockpitOffsetKey !== '') {
      this.cockpitOffsetKey = '';
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraMode === 'orbit') {
      const a = this.yaw + Math.PI * 0.85 + this.orbitUserAngle;
      _camDesired.set(
        this.pos.x + Math.sin(a) * 8.5,
        3.4,
        this.pos.z + Math.cos(a) * 8.5
      );
      _lookAt.set(this.pos.x, 1.2, this.pos.z);
      this.camera.position.lerp(_camDesired, snap ? 1 : Math.min(1, dt * 6));
      this.camera.lookAt(_lookAt);
      return;
    }

    // Default: Smooth Chase Camera with subtle FOV speed sensation
    const chaseDist = this.vehicle.id === 'auto' ? 6.2 : 8.2;
    const chaseHeight = this.vehicle.id === 'auto' ? 2.7 : 3.35;
    _camDesired
      .copy(this.pos)
      .addScaledVector(_fwd, -chaseDist);
    _camDesired.y = chaseHeight;
    _camTarget.copy(this.pos).addScaledVector(_fwd, 5.5);
    _camTarget.y = 1.35;

    if (snap) {
      this.camera.position.copy(_camDesired);
    } else {
      const k = 1 - Math.exp(-7.5 * dt);
      this.camera.position.lerp(_camDesired, k);
    }
    this.camera.lookAt(_camTarget);

    const targetFov = 58 + Math.min(14, Math.abs(this.speed) * 0.36);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private emitHud(): void {
    const spec = VEHICLE_SPECS[this.vehicle.id];
    const snap: HudSnapshot = {
      speedKmh: Math.abs(this.speed) * 3.6,
      rpm: this.rpm,
      redlineRpm: spec.redlineRpm,
      gear: this.gear,
      clutch: this.touchInput.clutch || (this.keys['ShiftLeft'] || this.keys['ShiftRight'] ? 1 : 0),
      fuel: this.fuel,
      throttle: Math.max(this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0, this.touchInput.throttle || 0),
      brake: Math.max(this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0, this.touchInput.brake || 0),
      steerAngle: this.steerAngle,
      handbrake: this.handbrake || Boolean(this.keys['Space']) || Boolean(this.touchInput.handbrake),
      headlights: this.headlights,
      leftIndicator: this.leftIndicator,
      rightIndicator: this.rightIndicator,
      hazard: this.hazard,
      indicatorBlinkOn: this.indicatorBlinkOn,
      stalled: this.stalled,
      engineOn: this.engineOn,
      x: this.pos.x,
      z: this.pos.z,
      yaw: this.yaw,
      currentLandmark: this.currentLandmark,
      nextLandmark: this.nextLandmark,
      nextLandmarkDist: Math.round(this.nextLandmarkDist),
      cameraMode: this.cameraMode,
      weather: this.weather,
      transmission: this.transmission,
      signalWarning: this.signalWarning,
      activeMission: this.activeMission ? { ...this.activeMission } : null,
      trafficPositions: this.traffic.agents.map((a) => ({ x: a.x, z: a.z, kind: a.kind })),
      speedBreakerBump: this.speedBreakerBump,
      collisionFlash: this.collisionFlash,
      wrongGearWarning: this.wrongGearWarning,
      timeOfDayHour: WEATHER_CONFIG[this.weather].hour,
    };
    this.callbacks.onHudUpdate(snap);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.audio.dispose();
    setScorpioCockpitActive(false, 'classic3d');
    this.vehicle.dispose();
    this.traffic.dispose();
    this.world.dispose();
    this.tex.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
