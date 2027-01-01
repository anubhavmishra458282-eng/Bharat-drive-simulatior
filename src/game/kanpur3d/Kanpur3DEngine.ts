import { enhanceKanpurEnvironment } from './KanpurEnvironmentPro';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VehicleAudio } from '../audio';
import { GamepadPoller } from '../gamepad';
import {
  getPresetConfig,
  type GraphicsPresetConfig,
  type GraphicsQualityId,
  type PlatformKind,
} from '../graphics';
import { createTextureLibrary, type TextureLibrary } from '../textures';
import {
  VEHICLE_SPECS,
  type CameraMode,
  type PlayerSave,
  type TransmissionMode,
  type WeatherMode,
} from '../types';
import {
  getScorpioCockpitMirrorCanvases,
  isScorpioCockpitWipersOn,
  notifyScorpioCockpitMirrorUpdated,
  pushScorpioCockpitTelemetry,
  setScorpioCockpitActive,
  toggleScorpioCockpitWipers,
} from './ScorpioCockpitOverlay';
import { buildPlayerVehicle, type PlayerVehicleRig } from '../vehicleBuilder';
import { createKanpurPBRLibrary, type KanpurPBRLibrary } from './pbrMaterials';
import { attachScorpioGlbLights, type ScorpioGlbLightsRig } from './ScorpioGlbLights';

export interface Kanpur3DLandmark {
  id: string;
  name: string;
  hindiSub: string;
  x: number;
  z: number;
  yaw: number;
  osmRef: string;
  color: string;
}

export interface Kanpur3DChunkInfo {
  key: string;
  url: string;
  bytes: number;
  centerX: number;
  centerZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  roads: number;
  buildingsOsm: number;
  buildingsInfill: number;
  landmarks: string[];
}

export interface Kanpur3DManifest {
  title: string;
  version: string;
  license: string;
  osmTimestamp: string;
  origin: { lat: number; lon: number; name: string };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  chunkSizeM: number;
  provenance: {
    roadCenterlines: string;
    osmBuildingFootprints: number;
    proceduralInfillBlocks: number;
    texturesAndFacades: string;
    photogrammetryAvailable: boolean;
    bakedVehicles: number;
    bakedPedestrians: number;
    exportedBy: string;
  };
  totals: {
    chunks: number;
    totalGlbBytes: number;
    roadSegments: number;
    osmBuildings: number;
    infillBuildings: number;
    colliders: number;
    trees: number;
    streetlights: number;
  };
  buildingClassification?: {
    verified_real: number;
    reference_reconstructed: number;
    procedural_approximation: number;
  };
  landmarkAssets?: Array<{
    id: string;
    name: string;
    url: string;
    bytes: number;
    classification: string;
  }>;
  landmarks: Kanpur3DLandmark[];
  chunks: Kanpur3DChunkInfo[];
  trees: Array<{ x: number; z: number; s: number }>;
  streetlights: Array<{ x: number; z: number; yaw: number }>;
}

interface DividerOBB {
  cx: number;
  cz: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  halfLen: number;
  halfWid: number;
}

export interface Kanpur3DCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  label: string;
  source: string;
}

export interface Kanpur3DMinimapData {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  roads: Array<{ id: string; hw: string; name: string; width: number; pts: Array<[number, number]> }>;
  landmarks: Kanpur3DLandmark[];
}

export interface Kanpur3DMissionDef {
  id: string;
  title: string;
  description: string;
  reward: number;
  recommendedWeather?: WeatherMode;
  startLandmarkId: string;
  waypoints: Array<{ x: number; z: number; label: string; radius: number }>;
  timeLimitSec: number;
}

export interface Kanpur3DActiveMission {
  mission: Kanpur3DMissionDef;
  waypointIndex: number;
  elapsedSec: number;
  hits: number;
  status: 'active' | 'success' | 'failed';
  failReason?: string;
}

export interface Kanpur3DHudState {
  ready: boolean;
  loadingLabel: string;
  error: string | null;
  contextLost: boolean;
  loadedChunks: number;
  totalChunks: number;
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  gear: number; // -1=R, 0=N, 1..6
  clutch: number;
  throttle: number;
  brake: number;
  fuel: number;
  handbrake: boolean;
  headlights: boolean;
  headlightMode: 0 | 1 | 2;
  leftIndicator: boolean;
  rightIndicator: boolean;
  hazard: boolean;
  blinkOn: boolean;
  wipersOn: boolean;
  hooterActive: boolean;
  stalled: boolean;
  engineOn: boolean;
  x: number;
  z: number;
  yaw: number;
  cameraMode: CameraMode;
  weather: WeatherMode;
  transmission: TransmissionMode;
  currentLandmark: string;
  currentHindi: string;
  nearestDistM: number;
  nextMissionDistM: number | null;
  activeMission: Kanpur3DActiveMission | null;
  collisionFlash: number;
  gamepadConnected: boolean;
  steerDeg: number;
}

export interface Kanpur3DTouchInput {
  throttle: number;
  brake: number;
  clutch: number;
  steerLeft: boolean;
  steerRight: boolean;
  handbrake: boolean;
  horn: boolean;
  hooter: boolean;
}

interface LoadedChunk {
  group: THREE.Group;
  key: string;
}

const WEATHER_CONFIG: Record<
  WeatherMode,
  {
    bg: number;
    fogColor: number;
    fogNear: number;
    fogFar: number;
    sunColor: number;
    sunIntensity: number;
    sunPos: [number, number, number];
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    exposure: number;
    headlightsAuto: boolean;
    streetLampGlow: number;
  }
> = {
  day: {
    bg: 0x6eaee6,
    fogColor: 0xc2dced,
    fogNear: 185,
    fogFar: 820,
    sunColor: 0xfff4da,
    sunIntensity: 2.15,
    sunPos: [140, 210, 120],
    hemiSky: 0x9acaf5,
    hemiGround: 0x5c6e46,
    hemiIntensity: 0.92,
    exposure: 1.0,
    headlightsAuto: false,
    streetLampGlow: 0.0,
  },
  sunset: {
    bg: 0xc68b67,
    fogColor: 0xca8f6c,
    fogNear: 95,
    fogFar: 520,
    sunColor: 0xffb36c,
    sunIntensity: 1.95,
    sunPos: [-220, 68, 95],
    hemiSky: 0xdba07c,
    hemiGround: 0x45372e,
    hemiIntensity: 0.72,
    exposure: 0.98,
    headlightsAuto: true,
    streetLampGlow: 1.8,
  },
  night: {
    bg: 0x0b1220,
    fogColor: 0x0e1626,
    fogNear: 65,
    fogFar: 380,
    sunColor: 0x9bb7e6,
    sunIntensity: 0.42,
    sunPos: [-120, 175, -100],
    hemiSky: 0x26395c,
    hemiGround: 0x161920,
    hemiIntensity: 0.48,
    exposure: 0.96,
    headlightsAuto: true,
    streetLampGlow: 3.4,
  },
  rain: {
    bg: 0x6c7a88,
    fogColor: 0x6e7c8a,
    fogNear: 55,
    fogFar: 320,
    sunColor: 0xdde6ef,
    sunIntensity: 1.1,
    sunPos: [80, 190, 90],
    hemiSky: 0x7c8b99,
    hemiGround: 0x3b3f44,
    hemiIntensity: 0.78,
    exposure: 0.98,
    headlightsAuto: true,
    streetLampGlow: 1.6,
  },
  fog: {
    bg: 0xbac3cb,
    fogColor: 0xc2cbd3,
    fogNear: 28,
    fogFar: 185,
    sunColor: 0xedf2f6,
    sunIntensity: 0.9,
    sunPos: [100, 160, 80],
    hemiSky: 0xb8c3cd,
    hemiGround: 0x6c6e6a,
    hemiIntensity: 0.85,
    exposure: 0.98,
    headlightsAuto: true,
    streetLampGlow: 1.4,
  },
};

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const str = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software|ANGLE.*SwiftShader/i.test(str);
  } catch {
    return false;
  }
}

export interface CityFoundationChunkEntry {
  chunkId: string;
  cx: number;
  cz: number;
  originX: number;
  originZ: number;
  centerX: number;
  centerZ: number;
  boundsLocalM: { minX: number; maxX: number; minZ: number; maxZ: number };
  glbUrl: string;
  lodUrl: string;
  colliderUrl: string;
  byteSizes: { glb: number; lod: number };
  triangleCount: { full: number; lod: number };
  dataCompleteness: string;
  containsUndergroundMetro: boolean;
  landmarksInside: string[];
  seamHash: string;
}

export interface CityFoundationManifest {
  schemaVersion: string;
  cityVersion: string;
  title: string;
  crs: string;
  license: string;
  chunkSizeM: number;
  localOrigin: { name: string; lat: number; lon: number; utmEastingM: number; utmNorthingM: number };
  prototypeScope?: string;
  optInOnly?: boolean;
  chunks: CityFoundationChunkEntry[];
  landmarksIndex: Array<{
    id: string;
    name: string;
    zone: string;
    status: string;
    localX: number;
    localZ: number;
    chunkId: string;
    metroType: string | null;
    elevatedViaduct: boolean | null;
  }>;
}

export interface CityFoundationAuditRoad {
  osmWayId: number;
  highwayClass: string;
  name: string | null;
  widthM: number;
  runs: Array<Array<[number, number]>>;
}

export const CITY_FOUNDATION_MATERIAL_ALIASES: Readonly<Record<string, string>> = {
  Kanpur_Ground: 'MAT_GroundBase',
  Kanpur_Park_Grass: 'MAT_ParkGrass',
  Kanpur_Sidewalk: 'MAT_Sidewalk',
  Kanpur_Curb: 'MAT_Curb',
  Kanpur_Asphalt_Main: 'MAT_AsphaltMain',
  Kanpur_Asphalt_Local: 'MAT_AsphaltSide',
  Kanpur_Marking_Yellow: 'MAT_MarkingYellow',
  Kanpur_Marking_White: 'MAT_MarkingWhite',
  Kanpur_Building_Walls: 'MAT_HeritageBrick',
  Kanpur_Building_Roof: 'MAT_Rooftop',
  Kanpur_Commercial_Cream: 'MAT_CommercialCream',
  Kanpur_Commercial_Ochre: 'MAT_CommercialOchre',
  Kanpur_Commercial_Slate: 'MAT_CommercialSlate',
  Kanpur_Residential_Sage: 'MAT_ResidentialSage',
  Kanpur_Institutional_Brick: 'MAT_HeritageBrick',
  Kanpur_Awning_Accent: 'MAT_AwningWarm',
  Kanpur_Church_Brick: 'MAT_ChurchBrick',
  Kanpur_Church_Stone: 'MAT_ChurchStone',
  Kanpur_Church_Slate: 'MAT_ChurchSlate',
  Kanpur_Church_Glass: 'MAT_ChurchGlass',
  Kanpur_Church_Wood: 'MAT_ChurchWood',
  Kanpur_Street_Metal: 'MAT_StreetMetal',
  Kanpur_Lamp_Glow: 'MAT_LampGlow',
  Kanpur_Signal_Red: 'MAT_SignalRed',
  Kanpur_Signal_Amber: 'MAT_SignalAmber',
  Kanpur_Signal_Green: 'MAT_SignalGreen',
  Kanpur_Tree_Trunk: 'MAT_TreeTrunk',
  Kanpur_Tree_Canopy: 'MAT_TreeCanopy',
  Kanpur_Metro_Underground: 'MAT_MetroOrange',
};

export const CITY_FOUNDATION_LOD_SWITCH_DISTANCE_M = 260;
export const CITY_FOUNDATION_LOD_HYSTERESIS_M = 10;

export function resolveCityFoundationMaterial(
  matName: string,
  pbrMaterials: Record<string, THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>
): { material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | null; key: string | null; source: 'direct' | 'alias' | 'fallback' } {
  if (matName && pbrMaterials[matName]) {
    return { material: pbrMaterials[matName], key: matName, source: 'direct' };
  }
  const aliasKey = CITY_FOUNDATION_MATERIAL_ALIASES[matName];
  if (aliasKey && pbrMaterials[aliasKey]) {
    return { material: pbrMaterials[aliasKey], key: aliasKey, source: 'alias' };
  }
  return { material: null, key: null, source: 'fallback' };
}

export function computeLodVisibility(
  distanceToChunkEdgeM: number,
  currentlyShowingLod: boolean,
  switchDistM = CITY_FOUNDATION_LOD_SWITCH_DISTANCE_M,
  hysteresisM = CITY_FOUNDATION_LOD_HYSTERESIS_M
): boolean {
  if (currentlyShowingLod) {
    return distanceToChunkEdgeM >= switchDistM - hysteresisM;
  }
  return distanceToChunkEdgeM > switchDistM + hysteresisM;
}

export function distanceToRectEdgeM(
  x: number,
  z: number,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
): number {
  const dx = x < bounds.minX ? bounds.minX - x : x > bounds.maxX ? x - bounds.maxX : 0;
  const dz = z < bounds.minZ ? bounds.minZ - z : z > bounds.maxZ ? z - bounds.maxZ : 0;
  return Math.hypot(dx, dz);
}

/**
 * Selects a deterministic road-aligned spawn point & heading directly from
 * verified chunk road geometry, preferring The Mall Road (secondary) and
 * confirming clearance from chunk edges and solid building colliders.
 */
export function computePrototypeRoadSpawn(
  roads: CityFoundationAuditRoad[],
  colliders: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
): { x: number; z: number; yaw: number; roadWayId: number | null; roadName: string | null; distToRoadCenterM: number } {
  const margin = 12;
  const minClearBuildingM = 4.5;

  const isClearOfBuildings = (px: number, pz: number) =>
    colliders.every((c) => {
      const dx = px < c.minX ? c.minX - px : px > c.maxX ? px - c.maxX : 0;
      const dz = pz < c.minZ ? c.minZ - pz : pz > c.maxZ ? pz - c.maxZ : 0;
      return Math.hypot(dx, dz) >= minClearBuildingM;
    });

  const preferred = roads
    .filter((r) => r.name === 'The Mall Road' && (r.highwayClass === 'secondary' || r.highwayClass === 'primary'))
    .concat(roads.filter((r) => r.highwayClass === 'secondary' || r.highwayClass === 'tertiary'));

  const candidates = preferred.length > 0 ? preferred : roads;
  let best: { x: number; z: number; yaw: number; wayId: number; name: string | null; score: number } | null = null;

  for (const r of candidates) {
    for (const run of r.runs || []) {
      for (let i = 0; i < run.length - 1; i++) {
        const [ax, az] = run[i];
        const [bx, bz] = run[i + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 16) continue;
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        if (mx < bounds.minX + margin || mx > bounds.maxX - margin) continue;
        if (mz < bounds.minZ + margin || mz > bounds.maxZ - margin) continue;
        if (!isClearOfBuildings(mx, mz)) continue;

        // Prefer The Mall Road segments nearest Bada Chauraha (0,0) for immediate landmark context
        const originBonus = r.name === 'The Mall Road' ? 500 : 0;
        const distOrigin = Math.hypot(mx, mz);
        const score = originBonus + Math.min(80, len) - distOrigin * 0.35;
        if (!best || score > best.score) {
          // Ensure heading aims roughly SE (+X, +Z) down The Mall Road into the chunk
          const dirSign = dx + dz >= 0 ? 1 : -1;
          const fx = dx * dirSign;
          const fz = dz * dirSign;
          // Engine forward vector is (-sin(yaw), -cos(yaw))
          const yaw = Math.atan2(-fx, -fz);
          best = { x: mx, z: mz, yaw, wayId: r.osmWayId, name: r.name, score };
        }
      }
    }
  }

  if (best) {
    return { x: best.x, z: best.z, yaw: best.yaw, roadWayId: best.wayId, roadName: best.name, distToRoadCenterM: 0 };
  }
  return {
    x: (bounds.minX + bounds.maxX) * 0.5,
    z: (bounds.minZ + bounds.maxZ) * 0.5,
    yaw: 0,
    roadWayId: null,
    roadName: null,
    distToRoadCenterM: -1,
  };
}

export interface Kanpur3DEngineOptions {
  host: HTMLElement;
  save: PlayerSave;
  initialLandmarkId?: string;
  platform: PlatformKind;
  quality: GraphicsQualityId;
  /** Optional reversible Phase 3 city-foundation manifest URL (defaults to legacy v2.0.0 corridor when omitted). */
  cityFoundationManifestUrl?: string;
  /** Optional configurable draw distance override in meters. */
  drawDistanceOverrideM?: number;
  onHud: (state: Kanpur3DHudState) => void;
  onManifest: (manifest: Kanpur3DManifest, minimap: Kanpur3DMinimapData) => void;
  onMissionComplete: (missionId: string, reward: number) => void;
}

export class Kanpur3DEngine {
  private host: HTMLElement;
  private save: PlayerSave;
  private onHud: (state: Kanpur3DHudState) => void;
  private onManifest: (manifest: Kanpur3DManifest, minimap: Kanpur3DMinimapData) => void;
  private onMissionComplete: (missionId: string, reward: number) => void;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.Fog;
  private outerGround: THREE.Mesh;
  private skyDome!: THREE.Mesh;
  private skyMat!: THREE.ShaderMaterial;
  private cockpitHoodGroup!: THREE.Group;

  private texLib: TextureLibrary;
  private pbrLib: KanpurPBRLibrary;
  private gltfLoader = new GLTFLoader();
  private ccAutoGates: Array<{
    obj: THREE.Object3D;
    baseQuat: THREE.Quaternion;
    openSign: number;
    openAngle: number;
  }> = [];
  private ccGateOpen = false;
  private readonly _ccGateP0 = new THREE.Vector3();
  private readonly _ccGateP1 = new THREE.Vector3();
  private readonly _ccGateUp = new THREE.Vector3(0, 1, 0);
  private readonly _ccGateQ = new THREE.Quaternion();
  private audio = new VehicleAudio();
  private gamepad = new GamepadPoller();

  private vehicleRig!: PlayerVehicleRig;
  private scorpioGlbLights: ScorpioGlbLightsRig | null = null;
  private contactShadow!: THREE.Mesh;
  private wheelShadows: THREE.Mesh[] = [];
  private lampBulbMat!: THREE.MeshStandardMaterial;

  private manifest: Kanpur3DManifest | null = null;
  private colliders: Kanpur3DCollider[] = [];
  private dividerOBBs: DividerOBB[] = [];
  private missions: Kanpur3DMissionDef[] = [];
  private loadedChunks = new Map<string, LoadedChunk>();
  private loadingChunkKeys = new Set<string>();
  private failedChunkKeys = new Set<string>();
  private cityFoundationManifestUrl?: string;
  private drawDistanceOverrideM?: number;
  private cityFoundationActive = false;
  private cityFoundationManifest: CityFoundationManifest | null = null;
  private cityFoundationLodGroup = new THREE.Group();
  private cityFoundationLodLoaded = false;
  private cityFoundationShowingLod = false;
  private cityFoundationClonedMats: THREE.Material[] = [];
  private cityFoundationPrimaryBounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;

  private rainGroup: THREE.Group;
  private rainLines: THREE.LineSegments | null = null;
  private exhaustGroup: THREE.Group;
  private exhaustParticles: Array<{
    mesh: THREE.Mesh;
    life: number;
    maxLife: number;
    vx: number;
    vy: number;
    vz: number;
  }> = [];
  private checkpointGroup: THREE.Group;
  private checkpointRing: THREE.Mesh;
  private checkpointPillar: THREE.Mesh;

  // Full-3D interior cockpit rig + live WebGLRenderTarget mirrors
  private mirrorCanvases: {
    left: HTMLCanvasElement | null;
    center: HTMLCanvasElement | null;
    right: HTMLCanvasElement | null;
  } = { left: null, center: null, right: null };
  private mirrorCamL = new THREE.PerspectiveCamera(48, 160 / 128, 0.25, 160);
  private mirrorCamC = new THREE.PerspectiveCamera(34, 256 / 112, 0.25, 180);
  private mirrorCamR = new THREE.PerspectiveCamera(48, 160 / 128, 0.25, 160);
  private mirrorTurn = 0;
  private lastMirrorMs = 0;
  private tmpVecA = new THREE.Vector3();
  private tmpVecB = new THREE.Vector3();
  private cockpitOffsetKey = '';

  // Physics & vehicle state
  private x = 0;
  private z = 0;
  private yaw = 1.21;
  private speedMs = 0; // forward signed m/s
  private velX = 0; // world-space horizontal velocity m/s
  private velZ = 0;
  private yawRate = 0; // rad/s angular momentum for realistic SUV drift
  private slipAngle = 0;
  private driftIntensity = 0; // 0..1 active lateral slip intensity
  private scrapeCooldown = 0;
  private steerAngle = 0;
  private rpm = 800;
  private gear = 1; // -1=R, 0=N, 1..6
  private clutch = 0;
  private fuel = 92;
  private engineOn = true;
  private stalled = false;
  private handbrake = false;
  private headlights = false;
  private headlightMode: 0 | 1 | 2 = 0; // 0 = OFF, 1 = LOW, 2 = HIGH
  private leftInd = false;
  private rightInd = false;
  private hazard = false;
  private blinkTimer = 0;
  private blinkOn = false;
  private manualWipers = false;
  private hooterActive = false;
  private uiHooterHeld = false;
  private wheelSpin = 0;
  private bodyPitch = 0;
  private bodyRoll = 0;
  private suspY = 0;
  private suspYVel = 0;
  private pitchVel = 0;
  private rollVel = 0;
  private roadBumpPhase = 0;
  private shiftKick = 0;
  private collisionFlash = 0;
  private bumpCooldown = 0;
  private wiperPhase = 0;

  // Camera & steering smoothing
  private cameraMode: CameraMode = 'chase';
  private orbitYaw = 0;
  private orbitPitch = 0.19;
  private orbitDist = 7.6;
  private draggingOrbit = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private camPos = new THREE.Vector3(0, 4, 8);
  private camLook = new THREE.Vector3(0, 1.2, 0);

  // Settings
  private weather: WeatherMode = 'day';
  private transmission: TransmissionMode = 'auto';
  private preset: GraphicsPresetConfig;
  private platform: PlatformKind;
  private steeringSensitivity = 1.0;

  // Input state
  private keys = new Set<string>();
  private gamepadConnected = false;
  private touch: Kanpur3DTouchInput = {
    throttle: 0,
    brake: 0,
    clutch: 0,
    steerLeft: false,
    steerRight: false,
    handbrake: false,
    horn: false,
    hooter: false,
  };

  // Missions
  private activeMission: Kanpur3DActiveMission | null = null;

  // Loop & lifecycle
  private disposed = false;
  private ready = false;
  private error: string | null = null;
  private loadingLabel = 'Loading real Kanpur OSM corridor…';
  private contextLost = false;
  private isSoftwareGL = false;
  private rafId = 0;
  private softTimer = 0;
  private lastTimeMs = 0;
  private lastHudMs = 0;
  private lastStreamMs = 0;
  private lastFrameDrawnMs = 0;
  private resizeObs: ResizeObserver;
  private abortCtrl = new AbortController();

  constructor(opts: Kanpur3DEngineOptions) {
    this.host = opts.host;
    this.save = opts.save;
    this.onHud = opts.onHud;
    this.onManifest = opts.onManifest;
    this.onMissionComplete = opts.onMissionComplete;
    this.platform = opts.platform;
    this.preset = getPresetConfig(opts.platform, opts.quality);
    this.transmission = opts.save.transmission;

    this.audio.setMuted(opts.save.muted);
    this.audio.setVolume(opts.save.volume ?? 0.85);

    const w = Math.max(320, this.host.clientWidth || window.innerWidth);
    const h = Math.max(240, this.host.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.preset.antialias,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.isSoftwareGL = detectSoftwareWebGL(this.renderer);
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.isSoftwareGL ? 1.0 : this.preset.maxPixelRatio)
    );
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = this.preset.shadows && !this.isSoftwareGL;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.host.innerHTML = '';
    this.host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(WEATHER_CONFIG.day.bg);
    this.fog = new THREE.Fog(WEATHER_CONFIG.day.fogColor, 120, 620);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.5, 2200);

    this.hemiLight = new THREE.HemisphereLight(0x9ac6eb, 0x676253, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e2, 2.35);
    this.sunLight.position.set(140, 210, 120);
    this.sunLight.castShadow = this.preset.shadows && !this.isSoftwareGL;
    this.sunLight.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 420;
    const sc = 72;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.shadow.radius = this.preset.shadowRadius;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.texLib = createTextureLibrary(this.renderer);
    this.pbrLib = createKanpurPBRLibrary(this.renderer);
    this.scene.environment = this.pbrLib.envMaps.day;

    // Continuous outer horizon ground plane (rich green grass & warm earth — eliminates white void)
    const ogGeo = new THREE.PlaneGeometry(4200, 4200);
    ogGeo.rotateX(-Math.PI / 2);
    const makeLushGroundTex = (baseHex: string, patches: string[], gridStep: number, rep: number): THREE.CanvasTexture => {
      const gc = document.createElement('canvas');
      gc.width = 512;
      gc.height = 512;
      const gctx = gc.getContext('2d');
      if (gctx) {
        gctx.fillStyle = baseHex;
        gctx.fillRect(0, 0, 512, 512);
        // Broad organic tonal patches that survive mipmapping cleanly at horizon distance
        for (let i = 0; i < 160; i++) {
          const px = (i * 197 + 43) % 512;
          const py = (i * 313 + 71) % 512;
          const rad = 18 + (i % 7) * 9;
          gctx.fillStyle = patches[i % patches.length];
          gctx.beginPath();
          gctx.arc(px, py, rad, 0, Math.PI * 2);
          gctx.fill();
        }
        // Subtle soil/grass micro-grain
        for (let i = 0; i < 4200; i++) {
          const x = (i * 73) % 512;
          const y = (i * 197 + Math.floor(i / 7)) % 512;
          gctx.fillStyle = i % 2 === 0 ? 'rgba(34, 52, 24, 0.14)' : 'rgba(130, 122, 92, 0.12)';
          gctx.fillRect(x, y, 4, 4);
        }
        if (gridStep > 0) {
          gctx.strokeStyle = 'rgba(42, 38, 32, 0.16)';
          gctx.lineWidth = 2;
          for (let p = 0; p <= 512; p += gridStep) {
            gctx.beginPath(); gctx.moveTo(p, 0); gctx.lineTo(p, 512); gctx.stroke();
            gctx.beginPath(); gctx.moveTo(0, p); gctx.lineTo(512, p); gctx.stroke();
          }
        }
      }
      const gTex = new THREE.CanvasTexture(gc);
      gTex.wrapS = THREE.RepeatWrapping;
      gTex.wrapT = THREE.RepeatWrapping;
      gTex.repeat.set(rep, rep);
      gTex.colorSpace = THREE.SRGBColorSpace;
      gTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      return gTex;
    };
    const gMat = this.pbrLib.materials.MAT_GroundBase as THREE.MeshStandardMaterial;
    if (gMat) {
      gMat.map = makeLushGroundTex(
        '#5a7242',
        ['rgba(78, 104, 52, 0.34)', 'rgba(116, 108, 76, 0.24)', 'rgba(64, 88, 46, 0.32)', 'rgba(102, 118, 68, 0.28)'],
        0,
        42
      );
      gMat.color.setHex(0xffffff);
      gMat.roughness = 0.96;
      gMat.metalness = 0.0;
      gMat.envMapIntensity = 0.18;
      gMat.needsUpdate = true;
    }
    const sMat = this.pbrLib.materials.MAT_Sidewalk as THREE.MeshStandardMaterial;
    if (sMat) {
      sMat.map = makeLushGroundTex(
        '#8a8275',
        ['rgba(122, 114, 100, 0.28)', 'rgba(148, 138, 122, 0.24)', 'rgba(104, 98, 86, 0.26)'],
        64,
        24
      );
      sMat.color.setHex(0xffffff);
      sMat.roughness = 0.92;
      sMat.metalness = 0.0;
      sMat.envMapIntensity = 0.2;
      sMat.needsUpdate = true;
    }
    this.outerGround = new THREE.Mesh(ogGeo, this.pbrLib.materials.MAT_GroundBase);
    this.outerGround.position.set(-200, -0.06, -50);
    this.outerGround.receiveShadow = true;
    this.scene.add(this.outerGround);

    // Procedural blue daytime sky dome with soft cumulus clouds (adapts across all 5 weather modes)
    this.buildSkyDome();

    // Sculpted Napoli Black Scorpio Classic bonnet/hood visible only inside cockpit mode
    this.buildCockpitHood();

    // Rain & exhaust containers
    this.rainGroup = new THREE.Group();
    this.scene.add(this.rainGroup);
    this.exhaustGroup = new THREE.Group();
    this.scene.add(this.exhaustGroup);
    this.buildExhaustPool();
    this.buildRainLines();

    // Mission checkpoint beacon
    this.checkpointGroup = new THREE.Group();
    this.checkpointGroup.visible = false;
    const ringGeo = new THREE.TorusGeometry(6.5, 0.35, 12, 36);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.92 });
    this.checkpointRing = new THREE.Mesh(ringGeo, ringMat);
    this.checkpointRing.position.y = 0.45;
    const pillarGeo = new THREE.CylinderGeometry(6.2, 6.2, 26, 24, 1, true);
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.checkpointPillar = new THREE.Mesh(pillarGeo, pillarMat);
    this.checkpointPillar.position.y = 13;
    this.checkpointGroup.add(this.checkpointRing, this.checkpointPillar);
    this.scene.add(this.checkpointGroup);

    // Preserved Kanpur Drive (or user's unlocked vehicle from garage)
    this.buildPlayerRig();

    // Apply initial weather
    this.setWeather('day');

    // Bind input & resize listeners
    this.bindEvents();
    this.resizeObs = new ResizeObserver(() => this.handleResize());
    this.resizeObs.observe(this.host);

    this.cityFoundationManifestUrl = '/assets/kanpur3d_city/metadata/manifest.json';
    this.drawDistanceOverrideM = opts.drawDistanceOverrideM;
    this.cityFoundationLodGroup.name = 'kanpur_city_foundation_lod_proxy';
    this.scene.add(this.cityFoundationLodGroup);

    // Load OSM corridor metadata & stream initial chunks (opt-in reversible city-foundation hook)
    if (this.cityFoundationManifestUrl) {
      void this.loadCityFoundation(this.cityFoundationManifestUrl);
    } else {
      void this.loadCorridor(opts.initialLandmarkId || 'bada_chauraha');
    }

    // Start render loop
    this.lastTimeMs = performance.now();
    this.scheduleNextTick();
  }

  private buildPlayerRig(): void {
    const vid = this.save.selectedVehicle || 'hatchback';
    const paintId = this.save.paintByVehicle[vid] || 'pearl_white';
    this.vehicleRig = buildPlayerVehicle(vid, paintId, this.save.wheelStyle, this.texLib);
    this.vehicleRig.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    this.scene.add(this.vehicleRig.root);

    // Body contact AO shadow (slight polygonOffsetUnits avoids z-fighting against road markings at Y=0.062)
    const shGeo = new THREE.PlaneGeometry(2.55, 5.2);
    shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({
      map: this.texLib.contactShadow,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.contactShadow = new THREE.Mesh(shGeo, shMat);
    this.contactShadow.position.y = this.cityFoundationManifestUrl ? 0.014 : 0.02;
    this.contactShadow.visible = false;
    this.vehicleRig.root.add(this.contactShadow);

    // Exact wheel contact AO shadows aligned to Kanpur Drive (±0.84, ±1.34)
    const spec = VEHICLE_SPECS[vid];
    const halfTrack = spec.trackWidth * 0.5;
    const halfBase = spec.wheelBase * 0.5;
    const wGeo = new THREE.PlaneGeometry(0.62, 0.96);
    wGeo.rotateX(-Math.PI / 2);
    const wMat = new THREE.MeshBasicMaterial({
      map: this.texLib.contactShadow,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const positions: Array<[number, number]> =
      vid === 'auto'
        ? [
            [0, -halfBase],
            [-halfTrack, halfBase],
            [halfTrack, halfBase],
          ]
        : [
            [-(halfTrack + 0.095), -halfBase],
            [halfTrack + 0.095, -halfBase],
            [-(halfTrack + 0.095), halfBase],
            [halfTrack + 0.095, halfBase],
          ];
    this.wheelShadows = positions.map(([px, pz]) => {
      const m = new THREE.Mesh(wGeo, wMat);
      m.position.set(px, this.cityFoundationManifestUrl ? 0.016 : 0.02, pz);
      m.scale.set(1.15, 1, 1.15);
      m.visible = false;
      this.vehicleRig.root.add(m);
      return m;
    });

    // Hide legacy procedural placeholder car immediately so it never flashes before the Scorpio GLB mounts
    this.setLegacyVehicleMeshesVisible(this.vehicleRig, false);

    this.attachScorpioClassicGLB();
    setScorpioCockpitActive(this.cameraMode === 'cockpit', 'kanpur3d');
  }

  private setLegacyVehicleMeshesVisible(rig: PlayerVehicleRig, visible: boolean): void {
    rig.bodyGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) obj.visible = visible;
    });
    rig.wheels.forEach((w) => {
      w.visible = visible;
      w.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.visible = visible;
      });
    });
    rig.wheelSteerPivots.forEach((p) => {
      p.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.visible = visible;
      });
    });
  }


  private buildSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(1650, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x2d74be) },
        uMid: { value: new THREE.Color(0x74b2e4) },
        uHorizon: { value: new THREE.Color(0xdcebf6) },
        uSunDir: { value: new THREE.Vector3(0.45, 0.55, 0.4).normalize() },
        uSunColor: { value: new THREE.Color(0xfff5d8) },
        uCloudAlpha: { value: 0.45 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uCloudAlpha;
        uniform float uTime;
        varying vec3 vDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += a * vnoise(p);
            p *= 2.03;
            a *= 0.5;
          }
          return s;
        }
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 sky = h < 0.28
            ? mix(uHorizon, uMid, smoothstep(0.0, 0.28, h))
            : mix(uMid, uZenith, smoothstep(0.28, 0.92, h));

          float sunDot = max(dot(normalize(vDir), uSunDir), 0.0);
          sky += uSunColor * pow(sunDot, 42.0) * 0.48;
          sky += uSunColor * pow(sunDot, 220.0) * 0.85;

          if (vDir.y > 0.02 && uCloudAlpha > 0.01) {
            vec2 uv = vDir.xz / (vDir.y + 0.16) * 1.45 + vec2(uTime * 0.004, 0.0);
            float n = fbm(uv);
            float cl = smoothstep(0.50, 0.78, n);
            float horizonFade = smoothstep(0.02, 0.22, vDir.y);
            vec3 cloudCol = mix(vec3(0.92, 0.95, 0.98), uSunColor, pow(sunDot, 3.0) * 0.45);
            sky = mix(sky, cloudCol, cl * horizonFade * uCloudAlpha);
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);
  }

  private buildCockpitHood(): void {
    this.cockpitHoodGroup = new THREE.Group();
    this.cockpitHoodGroup.name = 'Scorpio_Cockpit_Hood';
    const hoodMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b0e14,
      metalness: 0.22,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      envMapIntensity: 0.88,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x1e222a,
      metalness: 0.35,
      roughness: 0.45,
    });

    // Wide sculpted Scorpio bonnet slab ahead of windshield cowl
    const slabGeo = new THREE.BoxGeometry(1.88, 0.06, 1.55);
    const slab = new THREE.Mesh(slabGeo, hoodMat);
    slab.position.set(0, 1.15, -1.62);
    slab.rotation.x = 0.055;
    this.cockpitHoodGroup.add(slab);

    // Subtle iconic twin power-bulge creases catching sky reflection
    const ridgeGeo = new THREE.BoxGeometry(0.11, 0.032, 1.32);
    const ridgeL = new THREE.Mesh(ridgeGeo, hoodMat);
    ridgeL.position.set(-0.46, 1.182, -1.65);
    ridgeL.rotation.set(0.058, 0, -0.18);
    const ridgeR = new THREE.Mesh(ridgeGeo, hoodMat);
    ridgeR.position.set(0.46, 1.182, -1.65);
    ridgeR.rotation.set(0.058, 0, 0.18);
    this.cockpitHoodGroup.add(ridgeL, ridgeR);

    // Subtle center hood scoop intake trim
    const scoopGeo = new THREE.BoxGeometry(0.44, 0.03, 0.46);
    const scoop = new THREE.Mesh(scoopGeo, trimMat);
    scoop.position.set(0, 1.188, -1.58);
    scoop.rotation.x = 0.055;
    this.cockpitHoodGroup.add(scoop);

    this.cockpitHoodGroup.visible = false;
    this.scene.add(this.cockpitHoodGroup);
  }

  private overrideWhiteGroundMaterials(rootObj: THREE.Object3D): void {
    const gMat = this.pbrLib.materials.MAT_GroundBase;
    const sMat = this.pbrLib.materials.MAT_Sidewalk;
    rootObj.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      const nameL = (m.name || '').toLowerCase();
      const mat = m.material as THREE.MeshStandardMaterial | undefined;
      const matNameL = (mat?.name || '').toLowerCase();
      if (nameL.includes('ground') || nameL.includes('terrain') || matNameL.includes('ground')) {
        m.material = gMat;
        return;
      }
      if (nameL.includes('sidewalk') || nameL.includes('median') || nameL.includes('footpath') || matNameL.includes('sidewalk')) {
        m.material = sMat;
        return;
      }
      if (mat && !mat.map && mat.color) {
        const luma = mat.color.r * 0.3 + mat.color.g * 0.59 + mat.color.b * 0.11;
        if (
          luma > 0.72 &&
          !nameL.includes('mark') &&
          !nameL.includes('line') &&
          !nameL.includes('zebra') &&
          !nameL.includes('plate') &&
          !nameL.includes('building') &&
          !nameL.includes('sign') &&
          !nameL.includes('z_square') &&
          !nameL.includes('lamp')
        ) {
          m.material = gMat;
        }
      }
    });
  }

  /**
   * Raises Kanpur center road dividers from ~0.30m to ~0.58m above base (so medians sit boldly
   * down the middle of the road) and extracts exact Oriented Bounding Box (OBB) colliders
   * from every 4-corner top quad for true angled bounce-and-scrape collision physics.
   */
  private raiseAndExtractDividers(chunkRoot: THREE.Object3D): DividerOBB[] {
    const obbs: DividerOBB[] = [];
    const seenKeys = new Set<string>();
    const p0 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
    const p3 = new THREE.Vector3();

    chunkRoot.updateMatrixWorld(true);
    chunkRoot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = obj.name || '';
      const parentName = obj.parent?.name || '';
      const isDivider =
        name === 'Kanpur_Road_Dividers' ||
        name.startsWith('Kanpur_Road_Dividers') ||
        parentName === 'Kanpur_Road_Dividers';
      if (!isDivider) return;

      const geom = mesh.geometry;
      const pos = geom?.attributes?.position as THREE.BufferAttribute | undefined;
      if (!pos || pos.count < 4) return;

      // 1. Visually lift divider tops from Y ~0.30m to Y ~0.58m (keeps base anchored at Y ~0.02m)
      let topCount = 0;
      let maxYAfter = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y > 0.08) {
          const newY = 0.02 + (y - 0.02) * 2.0;
          pos.setY(i, newY);
          topCount += 1;
          if (newY > maxYAfter) maxYAfter = newY;
        }
      }
      pos.needsUpdate = true;
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      mesh.updateMatrixWorld(true);

      // 2. Extract exact OBB collision segments from flat top-cap primitive quads
      const isTopCap = topCount === pos.count && pos.count % 4 === 0 && maxYAfter >= 0.45;
      if (!isTopCap) return;

      for (let q = 0; q < pos.count; q += 4) {
        p0.fromBufferAttribute(pos, q).applyMatrix4(mesh.matrixWorld);
        p1.fromBufferAttribute(pos, q + 1).applyMatrix4(mesh.matrixWorld);
        p2.fromBufferAttribute(pos, q + 2).applyMatrix4(mesh.matrixWorld);
        p3.fromBufferAttribute(pos, q + 3).applyMatrix4(mesh.matrixWorld);

        const cx = (p0.x + p1.x + p2.x + p3.x) * 0.25;
        const cz = (p0.z + p1.z + p2.z + p3.z) * 0.25;
        const key = `${Math.round(cx * 2)}:${Math.round(cz * 2)}`;
        if (seenKeys.has(key)) continue;

        const e1x = p1.x - p0.x;
        const e1z = p1.z - p0.z;
        const e2x = p2.x - p1.x;
        const e2z = p2.z - p1.z;
        const len1 = Math.hypot(e1x, e1z);
        const len2 = Math.hypot(e2x, e2z);
        if (len1 < 0.08 || len2 < 0.08) continue;

        let tx = e1x / len1;
        let tz = e1z / len1;
        if (len2 > len1) {
          tx = e2x / len2;
          tz = e2z / len2;
        }
        const nx = -tz;
        const nz = tx;

        let maxU = 0;
        let maxV = 0;
        for (const p of [p0, p1, p2, p3]) {
          const rx = p.x - cx;
          const rz = p.z - cz;
          const u = Math.abs(rx * tx + rz * tz);
          const v = Math.abs(rx * nx + rz * nz);
          if (u > maxU) maxU = u;
          if (v > maxV) maxV = v;
        }
        if (maxU < 0.2 || maxV < 0.08) continue;

        seenKeys.add(key);
        obbs.push({ cx, cz, tx, tz, nx, nz, halfLen: maxU, halfWid: maxV });
      }
    });

    console.log(`🚧 Raised Kanpur road dividers to ~0.58m (${obbs.length} exact OBB colliders)`);
    return obbs;
  }

  private attachScorpioClassicGLB(): void {
    const rig = this.vehicleRig;
    this.gltfLoader.load(
      '/assets/scorpio_classic.glb?v=1798602854',
      (gltf) => {
        if (this.vehicleRig !== rig) return;

        // 1. Hide old procedural vehicle meshes (keep lights, headlight beams & AO shadows)
        rig.bodyGroup.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) obj.visible = false;
        });
        rig.wheels.forEach((w) => {
          w.visible = false;
          w.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) obj.visible = false;
          });
        });
        rig.wheelSteerPivots.forEach((p) => {
          p.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) obj.visible = false;
          });
        });
        rig.wheels.length = 0;
        rig.wheelSteerPivots.length = 0;

        // 2. Prepare GLB scene & shadows
        const model = gltf.scene;
        // NAPOLI_BLACK_ENV_CALIBRATED: Prevent blue sky dome from tinting Napoli Black into blue plastic
        model.traverse((node: THREE.Object3D) => {
          if (!(node as THREE.Mesh).isMesh) return;
          const mesh = node as THREE.Mesh;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const rawMat of mats) {
            if (!rawMat || !(rawMat as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
            const mat = rawMat as THREE.MeshStandardMaterial;
            const mn = (mat.name || '').toLowerCase();
            if (mn.includes('napoli') || mn.includes('body_paint') || mn.includes('car_paint')) {
              mat.color.setHex(0x050507);
              mat.metalness = 0.15;
              mat.roughness = 0.08;
              mat.envMapIntensity = 0.38;
              mat.needsUpdate = true;
            } else if (mn.includes('glass') || mn.includes('windshield')) {
              mat.envMapIntensity = 0.52;
              mat.transparent = true;
              mat.depthWrite = false;
              mat.needsUpdate = true;
            }
          }
        });
        model.updateMatrixWorld(true);
        model.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.castShadow = true;
            m.receiveShadow = true;
          }
        });

        // 3. Extract the 4 rigged SUV wheels & wire them to steering + spin
        // Blender (-Y front) -> glTF (+Z front) -> rotated PI around Y to match engine (-Z front)
        const wheelNames = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];
        const extracted: Array<{ name: string; obj: THREE.Object3D; pos: THREE.Vector3 }> = [];
        for (const wName of wheelNames) {
          const wObj = model.getObjectByName(wName);
          if (wObj) {
            const wp = new THREE.Vector3();
            wObj.getWorldPosition(wp);
            extracted.push({ name: wName, obj: wObj, pos: wp });
          }
        }

        const WHEEL_SCALE = 1.15;
        const STANCE_OFFSET_X = 0.075; // Wide muscular SUV stance so steered front tire never clips fender
        for (const item of extracted) {
          if (item.obj.parent) item.obj.parent.remove(item.obj);

          const rawX = -item.pos.x;
          const wideX = rawX + Math.sign(rawX || 1) * STANCE_OFFSET_X;
          const steerPivot = new THREE.Group();
          steerPivot.name = `GLB_Steer_${item.name}`;
          // Raise pivot proportionally so scaled tire bottom stays mathematically flush at Y=0
          steerPivot.position.set(wideX, item.pos.y * WHEEL_SCALE, -item.pos.z);
          rig.root.add(steerPivot);

          const spinGroup = new THREE.Group();
          spinGroup.name = `GLB_Spin_${item.name}`;
          steerPivot.add(spinGroup);

          item.obj.position.set(0, 0, 0);
          item.obj.rotation.set(0, Math.PI, 0);
          item.obj.scale.setScalar(WHEEL_SCALE);
          spinGroup.add(item.obj);

          rig.wheels.push(spinGroup);
          if (item.name === 'Wheel_FL' || item.name === 'Wheel_FR') {
            rig.wheelSteerPivots.push(steerPivot);
          }
        }

        // 4. Mount Scorpio Classic S11 body onto bodyGroup (gets suspension pitch/roll/shake)
        const bodyWrap = new THREE.Group();
        bodyWrap.name = 'Scorpio_Classic_GLB_Body';
        bodyWrap.rotation.y = Math.PI;
        bodyWrap.add(model);
        rig.bodyGroup.add(bodyWrap);

        // 5. Wire live headlights, high beam, DRLs, fogs, amber indicators, tail/brake/HMSL, reverse & wipers
        this.scorpioGlbLights?.dispose();
        this.scorpioGlbLights = attachScorpioGlbLights(model, bodyWrap, rig.bodyGroup, rig.root);

        if (this.contactShadow) this.contactShadow.visible = true;
        for (const ws of this.wheelShadows) ws.visible = true;

        console.log(`✅ Scorpio Classic S11 GLB live on road (${extracted.length} rigged wheels)`);
      },
      undefined,
      (err) => {
        console.warn('⚠️ Failed to load /assets/scorpio_classic.glb:', err);
        if (this.vehicleRig === rig) {
          this.setLegacyVehicleMeshesVisible(rig, true);
          if (this.contactShadow) this.contactShadow.visible = true;
          for (const ws of this.wheelShadows) ws.visible = true;
        }
      }
    );
  }

  private buildExhaustPool(): void {
    const geo = new THREE.SphereGeometry(0.16, 7, 7);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xc8ccd2,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(geo, mat.clone());
      m.visible = false;
      this.exhaustGroup.add(m);
      this.exhaustParticles.push({ mesh: m, life: 0, maxLife: 0.9, vx: 0, vy: 0.6, vz: 0 });
    }
  }

  private buildRainLines(): void {
    if (this.rainLines) {
      this.rainGroup.remove(this.rainLines);
      this.rainLines.geometry.dispose();
      (this.rainLines.material as THREE.Material).dispose();
      this.rainLines = null;
    }
    const count = Math.max(40, this.preset.rainDrops * 3);
    const pos = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 65;
      const ry = Math.random() * 26;
      const rz = (Math.random() - 0.5) * 65;
      pos[i * 6 + 0] = rx;
      pos[i * 6 + 1] = ry;
      pos[i * 6 + 2] = rz;
      pos[i * 6 + 3] = rx - 0.1;
      pos[i * 6 + 4] = ry - 1.15;
      pos[i * 6 + 5] = rz;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xcbd8e6,
      transparent: true,
      opacity: 0.44,
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.frustumCulled = false;
    this.rainGroup.add(this.rainLines);
    this.rainGroup.visible = this.weather === 'rain';
  }

  private async loadCorridor(initialLandmarkId: string): Promise<void> {
    try {
      this.loadingLabel = 'Fetching Kanpur OSM corridor metadata…';
      this.emitHud();
      const [mRes, cRes, rRes] = await Promise.all([
        fetch('/assets/kanpur3d/metadata/manifest.json', { signal: this.abortCtrl.signal }),
        fetch('/assets/kanpur3d/metadata/colliders.json', { signal: this.abortCtrl.signal }),
        fetch('/assets/kanpur3d/metadata/minimap_roads.json', { signal: this.abortCtrl.signal }),
      ]);
      if (!mRes.ok || !cRes.ok || !rRes.ok) {
        console.warn('⚠️ kanpur3d metadata missing, loading /kanpur_map.glb directly...');
        this.loadingLabel = 'Loading Kanpur 3D map (kanpur_map.glb)…';
        this.emitHud();
        const gltf = await new GLTFLoader().loadAsync('/kanpur_map.glb');
        if (this.disposed) return;
        const mapRoot = gltf.scene;
        mapRoot.name = 'kanpur_map_direct_glb';
        this.ccAutoGates = [];
        mapRoot.traverse((obj: any) => {
          if (obj?.name === 'CC_Gate_Left' || obj?.name === 'CC_Gate_Right') {
            obj.userData.isAutoGate = true;
            this.ccAutoGates.push({
              obj,
              baseQuat: obj.quaternion.clone(),
              openSign: obj.name === 'CC_Gate_Left' ? 1 : -1,
              openAngle: 0,
            });
          }
          if (obj.isMesh) {
            obj.receiveShadow = true;
            obj.castShadow = true;
          }
        });
        this.scene.add(mapRoot);
        this.loading = false;
        this.loadingProgress = 100;
        this.loadingLabel = 'Ready';
        this.emitHud();
        return;
      }
      const manifest = (await mRes.json()) as Kanpur3DManifest;
      const colData = (await cRes.json()) as { colliders: Kanpur3DCollider[] };
      const miniData = (await rRes.json()) as Kanpur3DMinimapData;

      if (this.disposed) return;

      this.manifest = manifest;
      this.colliders = colData.colliders || [];

      // Build instanced roadside Neem/Ashoka trees & Indian streetlights (zero baked people/cars)
      this.buildInstancedStreetProps(manifest);

      // Build 4 real corridor missions using actual OSM landmark coordinates
      const lm = (id: string) => manifest.landmarks.find((l) => l.id === id) || manifest.landmarks[0];
      const bada = lm('bada_chauraha');
      const zsq = lm('z_square');
      const cc = lm('christ_church');
      const nav = lm('naveen_market');

      this.missions = [
        {
          id: 'k3d_bada_zsq',
          title: 'Mall Road Arrival',
          description: 'Drive cleanly from Bada Chauraha to Z Square Mall.',
          reward: 1200,
          startLandmarkId: 'bada_chauraha',
          waypoints: [{ x: zsq.x, z: zsq.z, label: 'Z Square Mall Gate', radius: 13 }],
          timeLimitSec: 90,
        },
        {
          id: 'k3d_heritage_loop',
          title: 'Heritage Mall Loop',
          description: 'Cruise Bada Chauraha → Christ Church → Z Square Mall.',
          reward: 2400,
          startLandmarkId: 'bada_chauraha',
          waypoints: [
            { x: cc.x, z: cc.z, label: 'Christ Church', radius: 14 },
            { x: bada.x, z: bada.z, label: 'Bada Chauraha', radius: 14 },
            { x: zsq.x, z: zsq.z, label: 'Z Square Mall', radius: 14 },
          ],
          timeLimitSec: 180,
        },
        {
          id: 'k3d_naveen_run',
          title: 'Parade to Naveen Market',
          description: 'Follow The Mall Road west all the way to Naveen Market.',
          reward: 3500,
          startLandmarkId: 'bada_chauraha',
          waypoints: [
            { x: -340, z: -96, label: 'Mid Mall Road', radius: 18 },
            { x: nav.x, z: nav.z, label: 'Naveen Market', radius: 18 },
          ],
          timeLimitSec: 210,
        },
        {
          id: 'k3d_night_church',
          title: 'Christ Church Night Drive',
          description: 'Switch on headlights and reach Christ Church under streetlamps.',
          reward: 2800,
          recommendedWeather: 'night',
          startLandmarkId: 'z_square',
          waypoints: [{ x: cc.x, z: cc.z, label: 'Christ Church', radius: 14 }],
          timeLimitSec: 120,
        },
      ];

      this.onManifest(manifest, miniData);

      // Spawn at requested landmark (default: Bada Chauraha)
      const spawn = manifest.landmarks.find((l) => l.id === initialLandmarkId) || bada;
      // Fixed spawn right in front of Z Square Mall (facing West along Mall Rd)
      this.yaw = 2.7340;
      // Centered cleanly inside left driving lane (off the left road edge)
      this.x = -49.00 + Math.cos(this.yaw) * 1.35;
      this.z = -122.61 - Math.sin(this.yaw) * 1.35;
      this.snapCamera();

      this.loadingLabel = 'Loading Z Square Mall, Metro & Bada Chauraha landmarks…';
      this.emitHud();
      await this.loadLandmarkGlbs(manifest);
      if (this.disposed) return;

      this.loadingLabel = 'Streaming nearby 3D road chunks…';
      this.emitHud();

      await this.streamChunks(true);
      if (this.disposed) return;

      this.ready = true;
      this.loadingLabel = '';
      this.emitHud();
    } catch (err) {
      if (this.disposed || (err as Error)?.name === 'AbortError') return;
      this.error = err instanceof Error ? err.message : 'Failed to initialize 3D Kanpur corridor.';
      this.emitHud();
    }
  }

  private buildInstancedStreetProps(manifest: Kanpur3DManifest): void {
    // 1. Multi-part Instanced Neem/Ashoka Trees disabled per user request
    const trees: typeof manifest.trees = [];
    if (trees.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 2.7, 7);
      trunkGeo.translate(0, 1.35, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94, metalness: 0.0 });
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
      trunkInst.castShadow = true;
      trunkInst.receiveShadow = true;

      const foliageMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.0,
      });
      const c1Geo = new THREE.IcosahedronGeometry(1.7, 1);
      c1Geo.scale(1.12, 0.84, 1.05);
      c1Geo.translate(0, 3.65, 0);
      const c1Inst = new THREE.InstancedMesh(c1Geo, foliageMat, trees.length);
      c1Inst.castShadow = true;
      c1Inst.receiveShadow = true;

      const c2Geo = new THREE.IcosahedronGeometry(1.25, 1);
      c2Geo.scale(1.05, 0.9, 1.05);
      c2Geo.translate(0.75, 4.1, 0.45);
      const c2Inst = new THREE.InstancedMesh(c2Geo, foliageMat, trees.length);
      c2Inst.castShadow = true;

      const c3Geo = new THREE.IcosahedronGeometry(1.1, 1);
      c3Geo.translate(-0.7, 3.85, -0.45);
      const c3Inst = new THREE.InstancedMesh(c3Geo, foliageMat, trees.length);

      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      const shades = [0x3d6334, 0x456e39, 0x35582e, 0x4c733d, 0x3e5e32];

      trees.forEach((t, i) => {
        const s = Math.max(0.82, Math.min(1.28, t.s || 1));
        dummy.position.set(t.x, 0.14, t.z);
        dummy.rotation.set(0, ((i * 2.39996) % (Math.PI * 2)), 0);
        dummy.scale.set(s, s * (0.95 + (i % 3) * 0.08), s);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(i, dummy.matrix);
        c1Inst.setMatrixAt(i, dummy.matrix);
        c2Inst.setMatrixAt(i, dummy.matrix);
        c3Inst.setMatrixAt(i, dummy.matrix);

        tint.setHex(shades[i % shades.length]);
        c1Inst.setColorAt(i, tint);
        tint.offsetHSL(0.01, -0.04, 0.05);
        c2Inst.setColorAt(i, tint);
        tint.offsetHSL(-0.01, 0.02, -0.03);
        c3Inst.setColorAt(i, tint);
      });

      trunkInst.instanceMatrix.needsUpdate = true;
      c1Inst.instanceMatrix.needsUpdate = true;
      c2Inst.instanceMatrix.needsUpdate = true;
      c3Inst.instanceMatrix.needsUpdate = true;
      if (c1Inst.instanceColor) c1Inst.instanceColor.needsUpdate = true;
      if (c2Inst.instanceColor) c2Inst.instanceColor.needsUpdate = true;
      if (c3Inst.instanceColor) c3Inst.instanceColor.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      c1Inst.computeBoundingSphere();
      c2Inst.computeBoundingSphere();
      c3Inst.computeBoundingSphere();

      this.scene.add(trunkInst, c1Inst, c2Inst, c3Inst);
    }

    // 2. Multi-part Instanced Indian Streetlights (pole + outreach arm pointing local -X over road + glowing bulb)
    const lights = manifest.streetlights || [];
    this.lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff0d0,
      emissive: new THREE.Color(0xffcf78),
      emissiveIntensity: WEATHER_CONFIG[this.weather].streetLampGlow,
      roughness: 0.2,
    });
    if (lights.length > 0) {
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.45, metalness: 0.72 });
      const poleGeo = new THREE.CylinderGeometry(0.075, 0.13, 7.6, 7);
      poleGeo.translate(0, 3.8, 0);
      const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lights.length);
      poleInst.castShadow = true;

      // Outreach arm extends toward local -X so it overhangs the road surface
      const armGeo = new THREE.BoxGeometry(1.75, 0.1, 0.1);
      armGeo.translate(-0.85, 7.52, 0);
      const armInst = new THREE.InstancedMesh(armGeo, poleMat, lights.length);

      const hoodGeo = new THREE.BoxGeometry(0.62, 0.12, 0.28);
      hoodGeo.translate(-1.58, 7.46, 0);
      const hoodInst = new THREE.InstancedMesh(hoodGeo, poleMat, lights.length);

      const bulbGeo = new THREE.BoxGeometry(0.46, 0.08, 0.18);
      bulbGeo.translate(-1.58, 7.39, 0);
      const bulbInst = new THREE.InstancedMesh(bulbGeo, this.lampBulbMat, lights.length);

      const dummy = new THREE.Object3D();
      lights.forEach((l, i) => {
        dummy.position.set(l.x, 0.14, l.z);
        dummy.rotation.set(0, l.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i, dummy.matrix);
        armInst.setMatrixAt(i, dummy.matrix);
        hoodInst.setMatrixAt(i, dummy.matrix);
        bulbInst.setMatrixAt(i, dummy.matrix);
      });

      poleInst.instanceMatrix.needsUpdate = true;
      armInst.instanceMatrix.needsUpdate = true;
      hoodInst.instanceMatrix.needsUpdate = true;
      bulbInst.instanceMatrix.needsUpdate = true;
      poleInst.computeBoundingSphere();
      armInst.computeBoundingSphere();
      hoodInst.computeBoundingSphere();
      bulbInst.computeBoundingSphere();

      this.scene.add(poleInst, armInst, hoodInst, bulbInst);
    }
  }

  private getLoadRadius(): number {
    if (this.drawDistanceOverrideM && this.drawDistanceOverrideM >= 180) {
      return Math.min(1400, this.drawDistanceOverrideM);
    }
    if (this.isSoftwareGL) return 420;
    if (this.preset.id === 'ultra') return 860;
    if (this.preset.id === 'high') return 660;
    if (this.preset.id === 'medium') return 500;
    return 360;
  }

  private applyChunkMaterials(root: THREE.Object3D): void {
    // Upgrade Christ Church College PBR textures (exact OSM chunk 0_0 materials)
    try {
      const texLoader = new THREE.TextureLoader();
      const ccFront = texLoader.load('/assets/landmarks/christ_church_front_clean.png');
      const ccSide = texLoader.load('/assets/landmarks/christ_church_side.png');
      const ccEmit = texLoader.load('/assets/landmarks/christ_church_front_emit.png');
      ccFront.colorSpace = THREE.SRGBColorSpace;
      ccSide.colorSpace = THREE.SRGBColorSpace;
      ccEmit.colorSpace = THREE.SRGBColorSpace;
      root.traverse((obj: any) => {
        if (!obj.isMesh || !obj.material) return;
        const mName = String(obj.material.name || '').toLowerCase();
        if (mName.includes('christ_church_brick') || mName.includes('christ_church_stone')) {
          obj.material.map = mName.includes('brick') ? ccSide : ccFront;
          obj.material.emissiveMap = ccEmit;
          obj.material.emissive = new THREE.Color(0xfff0d4);
          obj.material.emissiveIntensity = 0.25;
          obj.material.roughness = 0.78;
          obj.material.needsUpdate = true;
          // Move Christ Church College closer to the main road
          if (!obj.userData.ccShifted) {
            obj.position.x -= 48;
            obj.position.z -= 105;
            obj.userData.ccShifted = true;

            // Add compound boundary wall around the college (once per root)
            if (!this.scene.getObjectByName('christ_church_boundary_group')) {
              const box = new THREE.Box3().setFromObject(obj);
              const size = new THREE.Vector3();
              const center = new THREE.Vector3();
              box.getSize(size);
              box.getCenter(center);

              const pad = 4.5; // compound space around building
              const wallH = 2.6;
              const wallT = 0.45;
              const w = size.x + pad * 2;
              const d = size.z + pad * 2;

              const wallGroup = new THREE.Group();
              wallGroup.name = 'christ_church_boundary_group';

              const wallMat = new THREE.MeshStandardMaterial({
                color: 0x8f4332, // matching red-brick college tone
                roughness: 0.88,
                metalness: 0.02,
              });
              const pillarMat = new THREE.MeshStandardMaterial({
                color: 0xe6dcc8, // cream stone cap/pillar
                roughness: 0.78,
              });

              const addWall = (px: number, pz: number, sx: number, sz: number) => {
                const m = new THREE.Mesh(new THREE.BoxGeometry(sx, wallH, sz), wallMat);
                m.position.set(px, wallH / 2, pz);
                m.castShadow = true;
                m.receiveShadow = true;
                wallGroup.add(m);
                const cap = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.14, 0.18, sz + 0.14), pillarMat);
                cap.position.set(px, wallH + 0.09, pz);
                wallGroup.add(cap);
              };

              // Back, Left, Right full walls
              addWall(center.x, center.z + d / 2, w, wallT);
              addWall(center.x - w / 2, center.z, wallT, d);
              addWall(center.x + w / 2, center.z, wallT, d);

              // Front wall with open entrance gate gap (10m wide)
              const gateW = Math.min(10, w * 0.32);
              const sideLen = (w - gateW) / 2;
              if (sideLen > 1) {
                addWall(center.x - w / 2 + sideLen / 2, center.z - d / 2, sideLen, wallT);
                addWall(center.x + w / 2 - sideLen / 2, center.z - d / 2, sideLen, wallT);
              }

              // Corner & Gate pillars
              const pillarCoords = [
                [center.x - w / 2, center.z - d / 2],
                [center.x + w / 2, center.z - d / 2],
                [center.x - w / 2, center.z + d / 2],
                [center.x + w / 2, center.z + d / 2],
                [center.x - gateW / 2, center.z - d / 2],
                [center.x + gateW / 2, center.z - d / 2],
              ];
              for (const [px, pz] of pillarCoords) {
                const pMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, wallH + 0.7, 0.9), pillarMat);
                pMesh.position.set(px, (wallH + 0.7) / 2, pz);
                pMesh.castShadow = true;
                pMesh.receiveShadow = true;
                wallGroup.add(pMesh);
              }

              this.scene.add(wallGroup);
            }
          }
        }
      });
    } catch (e) {
      console.warn('Christ Church texture upgrade skipped:', e);
    }
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const origMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const matName = origMat?.name || '';
      const resolved = resolveCityFoundationMaterial(matName, this.pbrLib.materials);
      if (resolved.material) {
        if (matName === 'Kanpur_Metro_Underground') {
          // Keep underground tunnel interiors double-sided without altering shared legacy material
          const dsMat = resolved.material.clone();
          dsMat.side = THREE.DoubleSide;
          this.cityFoundationClonedMats.push(dsMat);
          mesh.material = dsMat;
        } else {
          mesh.material = resolved.material;
        }
        if (origMat && origMat !== resolved.material) origMat.dispose();
      }
      const isRoad =
        matName.includes('Asphalt') ||
        matName.includes('Marking') ||
        matName.includes('Sidewalk') ||
        matName.includes('Park_Grass') ||
        matName.includes('Curb') ||
        matName.includes('Ground');
      mesh.castShadow = !isRoad;
      mesh.receiveShadow = true;
    });
  }

  private async loadCityFoundationLod(chunk: CityFoundationChunkEntry): Promise<void> {
    return; // Disabled duplicate 11MB LOD swap to prevent blindness/VRAM spike
    try {
      const gltf = await this.gltfLoader.loadAsync(chunk.lodUrl);
      if (this.disposed) {
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) (obj as THREE.Mesh).geometry.dispose();
        });
        return;
      }
      gltf.scene.position.set(chunk.boundsLocalM.minX, 0, chunk.boundsLocalM.minZ);
      this.applyChunkMaterials(gltf.scene);
      this.cityFoundationLodGroup.clear();
      this.cityFoundationLodGroup.add(gltf.scene);
      this.cityFoundationLodGroup.visible = false;
      this.cityFoundationLodLoaded = true;
      this.cityFoundationShowingLod = false;
    } catch {
      // Safe fallback: keep full-detail chunk visible if LOD proxy fails to load
      this.cityFoundationLodLoaded = false;
      this.cityFoundationLodGroup.visible = false;
    }
  }

  /**
   * Reversible opt-in loader for Phase 3 UTM 44N city-foundation manifests (prototype chunk 0_0).
   * Preserves legacy /assets/kanpur3d/ v2.0.0 corridor untouched when not requested.
   */
  public async loadCityFoundation(manifestUrl = '/assets/kanpur3d_city/metadata/manifest.json'): Promise<void> {
    try {
      this.loadingLabel = 'Loading custom kanpur_map.glb…';
      this.emitHud();
      const gltf = await new GLTFLoader().loadAsync('/kanpur_map.glb?v=' + Date.now());
      if (this.disposed) return;
      const prev = this.scene.getObjectByName('kanpur_map_direct_glb');
      if (prev) this.scene.remove(prev);
      const mapRoot = gltf.scene;
      mapRoot.name = 'kanpur_map_direct_glb';
      mapRoot.position.y = 0.04;
      mapRoot.position.y = 0.0;
      mapRoot.traverse((obj: any) => {
        if (obj.name === 'Cube' || obj.name === 'GROUND_Kanpur_Base' || obj.name === 'ROAD_Kanpur_OSM_Network' || obj.name === 'Ways' || obj.name === 'Kanpur_Road_Markings' || obj.name === 'Kanpur_Road_Curbs' || obj.name === 'Kanpur_Road_Dividers' || obj.name === 'EXPORT_GOOGLE_SAT_WM') {
          obj.visible = false;
          return;
        }
        if (!obj.isMesh) return;
        obj.receiveShadow = true;
        obj.castShadow = obj.name === 'Areas' || obj.name === 'Kanpur_Road_Dividers';

        if (obj.name === 'EXPORT_GOOGLE_SAT_WM') {
          obj.position.y = -0.03;
          if (obj.material) {
            obj.material.polygonOffset = true;
            obj.material.polygonOffsetFactor = 2;
            obj.material.polygonOffsetUnits = 2;
          }
        } else if (obj.name === 'Ways') {
          obj.position.y = 0.01;
          if (obj.material) {
            obj.material.polygonOffset = true;
            obj.material.polygonOffsetFactor = -1;
            obj.material.polygonOffsetUnits = -1;
          }
        } else if (obj.name === 'Kanpur_Road_Markings') {
          obj.position.y = 0.035;
          if (obj.material) {
            obj.material.polygonOffset = true;
            obj.material.polygonOffsetFactor = -3;
            obj.material.polygonOffsetUnits = -3;
          }
        } else if (obj.name === 'Kanpur_Road_Curbs' || obj.name === 'Kanpur_Road_Dividers') {
          obj.position.y = 0.015;
        } else if (obj.name === 'Areas') {
          obj.position.y = 0.0;
        }
      });
      this.scene.add(mapRoot);
      this.colliders = [];
      this.handbrake = false;
      console.log('✅ Added /kanpur_map.glb — continuing normal engine init!');
    } catch (e) {
      console.error('⚠️ Failed to load /kanpur_map.glb, falling back to city chunks:', e);
    }
    try {
      this.loadingLabel = 'Loading Kanpur UTM 44N city foundation manifest…';
      this.emitHud();
      const mRes = await fetch(manifestUrl, { signal: this.abortCtrl.signal });
      if (!mRes.ok) {
        throw new Error(`Could not load city foundation manifest: ${manifestUrl}`);
      }
      const cf = (await mRes.json()) as CityFoundationManifest;
      if (this.disposed) return;

      // Safety lock: Stage D.3 prototype mode strictly allows ONLY chunk 0_0
      const prototypeChunks = cf.chunks.filter((c) => c.chunkId === '0_0');
      const firstChunk = prototypeChunks[0];
      if (!firstChunk) {
        throw new Error('City foundation manifest is missing prototype chunk 0_0.');
      }

      this.cityFoundationActive = true;
      this.cityFoundationManifest = cf;
      this.cityFoundationPrimaryBounds = { ...firstChunk.boundsLocalM };
      this.colliders = [];

      // Keep contact shadows seated flush beneath the raised tires in prototype mode
      if (this.contactShadow) this.contactShadow.position.y = 0.014;
      for (const ws of this.wheelShadows) ws.position.y = 0.016;

      const chunksNormalized: Kanpur3DChunkInfo[] = prototypeChunks.map((c) => ({
        key: c.chunkId,
        url: c.glbUrl,
        bytes: c.byteSizes.glb,
        centerX: c.centerX,
        centerZ: c.centerZ,
        minX: c.boundsLocalM.minX,
        maxX: c.boundsLocalM.maxX,
        minZ: c.boundsLocalM.minZ,
        maxZ: c.boundsLocalM.maxZ,
        roads: 0,
        buildingsOsm: 0,
        buildingsInfill: 0,
        landmarks: c.landmarksInside,
      }));

      // Fetch per-chunk collider JSON
      if (firstChunk.colliderUrl) {
        try {
          const colRes = await fetch(firstChunk.colliderUrl, { signal: this.abortCtrl.signal });
          if (colRes.ok) {
            const colJson = (await colRes.json()) as { colliders?: Kanpur3DCollider[] };
            if (Array.isArray(colJson.colliders)) this.colliders = colJson.colliders;
          }
        } catch {
          // Graceful fallback if optional collider JSON fails to fetch
        }
      }

      // Fetch prototype audit JSON for minimap road vectors & road-aligned spawn
      let auditRoads: CityFoundationAuditRoad[] = [];
      try {
        const auditUrl = manifestUrl.replace(/manifest\.json(\?.*)?$/, 'chunk_0_0_audit.json');
        const auditRes = await fetch(auditUrl, { signal: this.abortCtrl.signal });
        if (auditRes.ok) {
          const auditJson = (await auditRes.json()) as { roadsInChunk?: CityFoundationAuditRoad[] };
          if (Array.isArray(auditJson.roadsInChunk)) auditRoads = auditJson.roadsInChunk;
        }
      } catch {
        // Non-critical: minimap falls back to landmarks only
      }

      const minimapRoads: Kanpur3DMinimapData['roads'] = [];
      for (const r of auditRoads) {
        (r.runs || []).forEach((run, runIdx) => {
          if (run.length >= 2) {
            minimapRoads.push({
              id: `${r.osmWayId}_${runIdx}`,
              hw: r.highwayClass,
              name: r.name || '',
              width: r.widthM,
              pts: run,
            });
          }
        });
      }

      const landmarksNormalized: Kanpur3DLandmark[] = cf.landmarksIndex.map((lm) => ({
        id: lm.id,
        name: lm.name,
        hindiSub: lm.metroType === 'underground' ? 'Underground Metro (Y < 0)' : lm.zone,
        x: lm.localX,
        z: lm.localZ,
        yaw: 0,
        osmRef: lm.chunkId,
        color: lm.metroType === 'underground' ? '#f97316' : '#38bdf8',
      }));

      const adaptedManifest: Kanpur3DManifest = {
        title: cf.title,
        version: cf.cityVersion,
        license: cf.license,
        osmTimestamp: 'stage-d1-verified',
        origin: { lat: cf.localOrigin.lat, lon: cf.localOrigin.lon, name: cf.localOrigin.name },
        bounds: firstChunk.boundsLocalM,
        chunkSizeM: cf.chunkSizeM,
        provenance: {
          roadCenterlines: 'OSM Phase 1/2 (EPSG:32644 UTM 44N)',
          osmBuildingFootprints: 0,
          proceduralInfillBlocks: 0,
          texturesAndFacades: 'Aliased shared procedural PBR materials',
          photogrammetryAvailable: false,
          bakedVehicles: 0,
          bakedPedestrians: 0,
          exportedBy: 'scripts/build_kanpur_city_chunk.mjs',
        },
        totals: {
          chunks: prototypeChunks.length,
          totalGlbBytes: prototypeChunks.reduce((acc, c) => acc + c.byteSizes.glb, 0),
          roadSegments: minimapRoads.length,
          osmBuildings: this.colliders.length,
          infillBuildings: 0,
          colliders: this.colliders.length,
          trees: 0,
          streetlights: 0,
        },
        landmarks: landmarksNormalized,
        chunks: chunksNormalized,
        trees: [],
        streetlights: [],
      };

      this.manifest = adaptedManifest;
      this.onManifest(adaptedManifest, {
        bounds: adaptedManifest.bounds,
        roads: minimapRoads,
        landmarks: landmarksNormalized,
      });

      // Verified road-aligned spawn on actual chunk geometry (never off-road)
      const spawn = computePrototypeRoadSpawn(auditRoads, this.colliders, firstChunk.boundsLocalM);
      this.x = spawn.x;
      this.z = spawn.z;
      this.yaw = spawn.yaw;
      this.snapCamera();

      await this.streamChunks(true);
      void this.loadCityFoundationLod(firstChunk);
      if (this.disposed) return;

      this.ready = true;
      this.loadingLabel = '';
      this.emitHud();
    } catch (err) {
      if (this.disposed || (err as Error)?.name === 'AbortError') return;
      this.error = err instanceof Error ? err.message : 'Failed to load Kanpur city foundation.';
      this.emitHud();
    }
  }

  public getCityFoundationStatus(): {
    active: boolean;
    cityVersion: string | null;
    failedChunks: string[];
    drawDistanceM: number;
    lodLoaded: boolean;
    showingLod: boolean;
  } {
    return {
      active: this.cityFoundationActive,
      cityVersion: this.cityFoundationManifest?.cityVersion ?? null,
      failedChunks: Array.from(this.failedChunkKeys),
      drawDistanceM: this.getLoadRadius(),
      lodLoaded: this.cityFoundationLodLoaded,
      showingLod: this.cityFoundationShowingLod,
    };
  }

  public setDrawDistanceOverride(meters: number | undefined): void {
    this.drawDistanceOverrideM = meters;
    void this.streamChunks(false);
  }

  private async loadLandmarkGlbs(manifest: Kanpur3DManifest): Promise<void> {
    const assets = manifest.landmarkAssets || [];
    if (assets.length === 0) return;
    await Promise.all(
      assets.map(async (asset) => {
        try {
          const gltf = await this.gltfLoader.loadAsync(asset.url);
          if (this.disposed) {
            gltf.scene.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) (obj as THREE.Mesh).geometry.dispose();
            });
            return;
          }
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              const origMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
              const matName = origMat?.name || '';
              const upgraded = this.pbrLib.materials[matName];
              if (upgraded) {
                if (origMat && origMat !== upgraded) origMat.dispose();
                mesh.material = upgraded;
              }
              const isMarking = matName.includes('Marking') || matName.includes('Signal');
              mesh.castShadow = !isMarking;
              mesh.receiveShadow = !isMarking;
            }
          });
          this.overrideWhiteGroundMaterials(gltf.scene);
        this.scene.add(gltf.scene);
        } catch {
          // Keep running gracefully if an optional landmark GLB fails to fetch
        }
      })
    );
  }

  private async streamChunks(waitInitial = false): Promise<void> {
    if (!this.manifest || this.disposed) return;
    const loadR = this.getLoadRadius();
    const unloadR = loadR + 240;

    // 1. Unload distant chunks (never evict the player's active chunk!)
    for (const [key, loaded] of Array.from(this.loadedChunks.entries())) {
      if (this.cityFoundationActive && key === '0_0') continue;
      const info = this.manifest.chunks.find((c) => c.key === key);
      if (!info) continue;
      const insideActiveChunk =
        this.x >= info.minX && this.x <= info.maxX && this.z >= info.minZ && this.z <= info.maxZ;
      if (insideActiveChunk) continue;
      const dist = Math.hypot(info.centerX - this.x, info.centerZ - this.z);
      if (dist > unloadR) {
        this.scene.remove(loaded.group);
        loaded.group.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            (obj as THREE.Mesh).geometry.dispose();
          }
        });
        this.loadedChunks.delete(key);
      }
    }

    // 2. Load nearby chunks sorted closest-first (strictly restrict prototype mode to 0_0)
    const candidates = this.manifest.chunks
      .filter((c) => !this.loadedChunks.has(c.key) && !this.loadingChunkKeys.has(c.key))
      .filter((c) => !this.cityFoundationActive || c.key === '0_0')
      .map((c) => ({ info: c, dist: Math.hypot(c.centerX - this.x, c.centerZ - this.z) }))
      .filter((c) => (this.cityFoundationActive && c.info.key === '0_0') || c.dist <= loadR)
      .sort((a, b) => a.dist - b.dist);

    const tasks = candidates.map(async ({ info }) => {
      this.loadingChunkKeys.add(info.key);
      try {
        const gltf = await this.gltfLoader.loadAsync(info.url);
        if (this.disposed) {
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) (obj as THREE.Mesh).geometry.dispose();
          });
          return;
        }
        // Position UTM 44N city-foundation chunk GLB at its integer corner origin (0,0 for 0_0)
        if (this.cityFoundationActive && this.manifest) {
          gltf.scene.position.set(0, 0, 0);
          this.applyChunkMaterials(gltf.scene);
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) obj.frustumCulled = false;
            if (obj.name === 'EXPORT_GOOGLE_SAT_WM') obj.position.y = -0.15;
            else if (obj.name === 'Ways') obj.position.y = 0.02;
            else if (obj.name === 'Kanpur_Road_Markings') obj.position.y = 0.05;
          });
          // Raise center road dividers from ~0.30m to ~0.58m BEFORE instancing lamps/studs & extract exact OBB colliders
          this.dividerOBBs = this.raiseAndExtractDividers(gltf.scene);
          enhanceKanpurEnvironment(this.scene, this.renderer, gltf.scene);
        } else {
          // Upgrade semantic GLB material names to rich procedural PBR materials (legacy v2.0.0 path untouched)
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              const origMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
              const matName = origMat?.name || '';
              const upgraded = this.pbrLib.materials[matName];
              if (upgraded) {
                if (origMat && origMat !== upgraded) origMat.dispose();
                mesh.material = upgraded;
              }
              const isRoad =
                matName.includes('Asphalt') ||
                matName.includes('Marking') ||
                matName.includes('Sidewalk') ||
                matName.includes('Ground');
              mesh.castShadow = !isRoad;
              mesh.receiveShadow = true;
            }
          });
        }
        this.overrideWhiteGroundMaterials(gltf.scene);
        this.scene.add(gltf.scene);
        this.loadedChunks.set(info.key, { group: gltf.scene, key: info.key });
        this.failedChunkKeys.delete(info.key);
      } catch {
        // Track failed chunk for observability; gracefully retry on next stream tick
        this.failedChunkKeys.add(info.key);
      } finally {
        this.loadingChunkKeys.delete(info.key);
      }
    });

    if (waitInitial) {
      await Promise.all(tasks.slice(0, 6));
      void Promise.all(tasks.slice(6));
    }
  }

  public getMissions(): Kanpur3DMissionDef[] {
    return this.missions;
  }

  public teleportToLandmark(landmarkId: string): void {
    const lm = this.manifest?.landmarks.find((l) => l.id === landmarkId);
    if (!lm) return;
    this.x = lm.x;
    this.z = lm.z;
    this.yaw = lm.yaw;
    this.speedMs = 0;
    this.velX = 0;
    this.velZ = 0;
    this.yawRate = 0;
    this.slipAngle = 0;
    this.driftIntensity = 0;
    this.steerAngle = 0;
    this.rpm = VEHICLE_SPECS.hatchback.idleRpm;
    this.gear = 1;
    this.stalled = false;
    this.snapCamera();
    void this.streamChunks(false);
    this.emitHud();
  }

  public startMission(missionId: string): void {
    const m = this.missions.find((item) => item.id === missionId);
    if (!m) return;
    this.teleportToLandmark(m.startLandmarkId);
    if (m.recommendedWeather) this.setWeather(m.recommendedWeather);
    this.activeMission = {
      mission: m,
      waypointIndex: 0,
      elapsedSec: 0,
      hits: 0,
      status: 'active',
    };
    this.updateCheckpointBeacon();
    this.emitHud();
  }

  public cancelMission(): void {
    this.activeMission = null;
    this.checkpointGroup.visible = false;
    this.emitHud();
  }

  private updateCheckpointBeacon(): void {
    if (!this.activeMission || this.activeMission.status !== 'active') {
      this.checkpointGroup.visible = false;
      return;
    }
    const wp = this.activeMission.mission.waypoints[this.activeMission.waypointIndex];
    if (!wp) {
      this.checkpointGroup.visible = false;
      return;
    }
    this.checkpointGroup.visible = true;
    this.checkpointGroup.position.set(wp.x, 0.08, wp.z);
    const scale = Math.max(0.75, wp.radius / 6.5);
    this.checkpointRing.scale.set(scale, scale, 1);
    this.checkpointPillar.scale.set(scale, 1, scale);
  }

  public setWeather(mode: WeatherMode): void {
    this.weather = mode;
    const cfg = WEATHER_CONFIG[mode];
    this.scene.background = new THREE.Color(cfg.bg);
    this.fog.color.setHex(cfg.fogColor);
    this.fog.near = cfg.fogNear;
    this.fog.far = cfg.fogFar;
    this.sunLight.color.setHex(cfg.sunColor);
    this.sunLight.intensity = cfg.sunIntensity;
    this.hemiLight.color.setHex(cfg.hemiSky);
    this.hemiLight.groundColor.setHex(cfg.hemiGround);
    this.hemiLight.intensity = cfg.hemiIntensity;
    this.renderer.toneMappingExposure = cfg.exposure;
    this.scene.environment = this.pbrLib.envMaps[mode];
    this.pbrLib.setWeatherMode(mode);
    if (this.lampBulbMat) {
      this.lampBulbMat.emissiveIntensity = cfg.streetLampGlow;
    }
    if (this.skyMat) {
      const presets: Record<WeatherMode, [number, number, number, number, number]> = {
        day: [0x2d74be, 0x74b2e4, 0xdcebf6, 0xfff5d8, 0.45],
        sunset: [0x3b4d78, 0xb87564, 0xf2ad72, 0xffd088, 0.35],
        night: [0x060b16, 0x0f192d, 0x1e2c45, 0xc8daf5, 0.08],
        rain: [0x455362, 0x627180, 0x8997a5, 0xcbd5e1, 0.65],
        fog: [0x9aa4ad, 0xb6c0c9, 0xd0d8df, 0xf1f5f9, 0.25],
      };
      const [zen, mid, hor, sun, cloudA] = presets[mode];
      this.skyMat.uniforms.uZenith.value.setHex(zen);
      this.skyMat.uniforms.uMid.value.setHex(mid);
      this.skyMat.uniforms.uHorizon.value.setHex(hor);
      this.skyMat.uniforms.uSunColor.value.setHex(sun);
      this.skyMat.uniforms.uSunDir.value.set(cfg.sunPos[0], cfg.sunPos[1], cfg.sunPos[2]).normalize();
      this.skyMat.uniforms.uCloudAlpha.value = cloudA;
    }
    this.headlights = cfg.headlightsAuto;
    this.rainGroup.visible = mode === 'rain';
    this.emitHud();
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'cockpit', 'orbit'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.emitHud();
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.emitHud();
  }

  public setMirrorCanvases(
    left: HTMLCanvasElement | null,
    center: HTMLCanvasElement | null,
    right: HTMLCanvasElement | null
  ): void {
    this.mirrorCanvases.left = left;
    this.mirrorCanvases.center = center;
    this.mirrorCanvases.right = right;
  }

  public setTransmission(mode: TransmissionMode): void {
    this.transmission = mode;
    this.stalled = false;
    this.emitHud();
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public setVolume(vol: number): void {
    this.audio.setVolume(vol);
  }

  public setGraphicsQuality(quality: GraphicsQualityId): void {
    this.preset = getPresetConfig(this.platform, quality);
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.isSoftwareGL ? 1.0 : this.preset.maxPixelRatio)
    );
    const shadowsOn = this.preset.shadows && !this.isSoftwareGL;
    this.renderer.shadowMap.enabled = shadowsOn;
    this.sunLight.castShadow = shadowsOn;
    this.sunLight.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);
    this.sunLight.shadow.radius = this.preset.shadowRadius;
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null;
    this.buildRainLines();
    void this.streamChunks(false);
  }

  public setSteeringSensitivity(val: number): void {
    this.steeringSensitivity = Math.max(0.5, Math.min(2.0, val));
  }

  public setTouchInput(partial: Partial<Kanpur3DTouchInput>): void {
    this.audio.unlock();
    Object.assign(this.touch, partial);
  }

  public shiftGear(delta: number): void {
    this.audio.unlock();
    const maxG = VEHICLE_SPECS.hatchback.gearRatios.length - 2;
    const next = Math.max(-1, Math.min(maxG, this.gear + delta));
    if (next !== this.gear) {
      this.gear = next;
      if (this.gear !== 0 && this.stalled && this.clutch > 0.5) {
        this.stalled = false;
      }
      this.audio.playGearShift();
      // Subtle suspension weight-transfer kick on gear changes
      this.shiftKick = delta > 0 ? 0.024 : -0.02;
      this.suspYVel += delta > 0 ? -0.18 : 0.12;
      this.emitHud();
    }
  }

  public toggleHandbrake(): void {
    this.handbrake = !this.handbrake;
    this.emitHud();
  }

  public toggleHeadlights(): void {
    this.headlightMode = ((this.headlightMode + 1) % 3) as 0 | 1 | 2;
    this.headlights = this.headlightMode > 0;
    this.emitHud();
  }

  public toggleWipers(): void {
    this.manualWipers = toggleScorpioCockpitWipers();
    this.emitHud();
  }

  public toggleEngine(): void {
    this.audio.unlock();
    if (this.stalled) {
      this.restartEngine();
      return;
    }
    this.engineOn = !this.engineOn;
    if (this.engineOn) {
      this.rpm = VEHICLE_SPECS.hatchback.idleRpm;
      this.audio.playGearShift();
    } else {
      this.rpm = 0;
    }
    this.emitHud();
  }

  public toggleIndicator(side: 'left' | 'right' | 'hazard'): void {
    if (side === 'hazard') {
      this.hazard = !this.hazard;
      if (this.hazard) {
        this.leftInd = false;
        this.rightInd = false;
      }
    } else if (side === 'left') {
      this.leftInd = !this.leftInd;
      this.rightInd = false;
      this.hazard = false;
    } else {
      this.rightInd = !this.rightInd;
      this.leftInd = false;
      this.hazard = false;
    }
    if (this.leftInd || this.rightInd || this.hazard) {
      this.blinkOn = true;
      this.blinkTimer = 0;
      this.audio.playIndicatorTick(true);
    } else {
      this.blinkOn = false;
      this.blinkTimer = 0;
    }
    this.emitHud();
  }

  public restartEngine(): void {
    this.audio.unlock();
    this.stalled = false;
    this.engineOn = true;
    this.rpm = VEHICLE_SPECS.hatchback.idleRpm;
    this.emitHud();
  }

  public refuel(): void {
    this.fuel = 100;
    this.emitHud();
  }

  public setHorn(active: boolean): void {
    this.audio.unlock();
    this.audio.setHorn(active);
  }

  public setHooter(active: boolean): void {
    this.audio.unlock();
    this.uiHooterHeld = active;
    const hooterNow = this.uiHooterHeld || this.touch.hooter || this.keys.has('KeyG');
    if (hooterNow !== this.hooterActive) {
      this.hooterActive = hooterNow;
      this.audio.setHooter(hooterNow);
      this.emitHud();
    }
  }

  private bindEvents(): void {
    const sig = { signal: this.abortCtrl.signal };

    window.addEventListener(
      'keydown',
      (e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        const code = e.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
          e.preventDefault();
        }
        this.audio.unlock();
        this.keys.add(code);

        if (!e.repeat) {
          if (code === 'KeyE') this.shiftGear(1);
          else if (code === 'KeyQ') this.shiftGear(-1);
          else if (code === 'Space' || code === 'KeyB') this.toggleHandbrake();
          else if (code === 'KeyH') this.toggleHeadlights();
          else if (code === 'KeyZ') this.toggleIndicator('left');
          else if (code === 'KeyX') this.toggleIndicator('right');
          else if (code === 'KeyV') this.toggleIndicator('hazard');
          else if (code === 'KeyI') this.toggleEngine();
          else if (code === 'KeyC') this.cycleCamera();
          else if (code === 'KeyK') this.toggleWipers();
          else if (code === 'KeyR' && this.stalled) this.restartEngine();
        }
        if (code === 'KeyF') this.audio.setHorn(true);
        if (code === 'KeyG' && !this.hooterActive) {
          this.hooterActive = true;
          this.audio.setHooter(true);
          this.emitHud();
        }
      },
      sig
    );

    window.addEventListener(
      'keyup',
      (e) => {
        this.keys.delete(e.code);
        if (e.code === 'KeyF') this.audio.setHorn(false);
        if (e.code === 'KeyG') {
          const hooterNow = this.uiHooterHeld || this.touch.hooter;
          if (this.hooterActive !== hooterNow) {
            this.hooterActive = hooterNow;
            this.audio.setHooter(hooterNow);
            this.emitHud();
          }
        }
      },
      sig
    );

    const clearInputs = () => {
      this.keys.clear();
      this.audio.setHorn(false);
      this.uiHooterHeld = false;
      this.touch.throttle = 0;
      this.touch.brake = 0;
      this.touch.steerLeft = false;
      this.touch.steerRight = false;
      this.touch.horn = false;
      this.touch.hooter = false;
      if (this.hooterActive) {
        this.hooterActive = false;
        this.audio.setHooter(false);
        this.emitHud();
      } else {
        this.audio.setHooter(false);
      }
    };
    window.addEventListener('blur', clearInputs, sig);
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) clearInputs();
      },
      sig
    );

    const dom = this.renderer.domElement;
    dom.addEventListener(
      'pointerdown',
      (e) => {
        this.audio.unlock();
        if (this.cameraMode === 'orbit') {
          this.draggingOrbit = true;
          this.lastPointerX = e.clientX;
          this.lastPointerY = e.clientY;
        }
      },
      sig
    );
    window.addEventListener(
      'pointermove',
      (e) => {
        if (!this.draggingOrbit) return;
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.orbitYaw -= dx * 0.006;
        this.orbitPitch = Math.max(0.08, Math.min(1.05, this.orbitPitch + dy * 0.005));
      },
      sig
    );
    window.addEventListener(
      'pointerup',
      () => {
        this.draggingOrbit = false;
      },
      sig
    );
    dom.addEventListener(
      'wheel',
      (e) => {
        if (this.cameraMode !== 'orbit') return;
        this.orbitDist = Math.max(4.5, Math.min(16, this.orbitDist + e.deltaY * 0.006));
      },
      { ...sig, passive: true }
    );

    dom.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault();
        this.contextLost = true;
        this.emitHud();
      },
      sig
    );
    dom.addEventListener(
      'webglcontextrestored',
      () => {
        this.contextLost = false;
        this.emitHud();
      },
      sig
    );
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(320, this.host.clientWidth || window.innerWidth);
    const h = Math.max(240, this.host.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGL) {
      this.softTimer = window.setTimeout(() => {
        this.rafId = requestAnimationFrame((now) => this.tick(now));
      }, 45);
    } else {
      this.rafId = requestAnimationFrame((now) => this.tick(now));
    }
  }

  private updateCcAutoGates(dt: number): void {
    if (this.ccAutoGates.length === 0) return;
    const g0 = this.ccAutoGates[0];
    const g1 = this.ccAutoGates[1] ?? g0;
    g0.obj.getWorldPosition(this._ccGateP0);
    g1.obj.getWorldPosition(this._ccGateP1);
    const gx = (this._ccGateP0.x + this._ccGateP1.x) * 0.5;
    const gz = (this._ccGateP0.z + this._ccGateP1.z) * 0.5;
    const dist = Math.hypot(this.x - gx, this.z - gz);
    if (dist < 16) this.ccGateOpen = true;
    else if (dist > 20) this.ccGateOpen = false;
    const target = this.ccGateOpen ? (Math.PI * 92) / 180 : 0;
    const step = Math.min(1, dt * 3.5);
    for (const g of this.ccAutoGates) {
      g.openAngle += (target - g.openAngle) * step;
      this._ccGateQ.setFromAxisAngle(this._ccGateUp, g.openAngle * g.openSign);
      g.obj.quaternion.copy(g.baseQuat).multiply(this._ccGateQ);
    }
  }

  private tick(nowMs: number): void {
    if (this.disposed) return;

    if (this.preset.frameIntervalMs > 0 && nowMs - this.lastFrameDrawnMs < this.preset.frameIntervalMs) {
      this.scheduleNextTick();
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;
    this.lastFrameDrawnMs = nowMs;

    if (!this.contextLost) {
      if (this.ready) {
        this.updateSimulation(dt);
      }
      this.updateVisuals(dt);
      this.updateCcAutoGates(dt);
      this.updateCamera(dt);

      // Keep sun shadow frustum centered on player Vehicle
      const cfg = WEATHER_CONFIG[this.weather];
      this.sunLight.position.set(this.x + cfg.sunPos[0] * 0.45, cfg.sunPos[1] * 0.55, this.z + cfg.sunPos[2] * 0.45);
      this.sunLight.target.position.set(this.x, 0, this.z);
      this.sunLight.target.updateMatrixWorld();

      this.renderMirrorsIfNeeded(nowMs);
      this.renderer.render(this.scene, this.camera);
    }

    if (nowMs - this.lastStreamMs > 1200 && this.ready) {
      this.lastStreamMs = nowMs;
      void this.streamChunks(false);
    }

    if (nowMs - this.lastHudMs > this.preset.hudIntervalMs) {
      this.lastHudMs = nowMs;
      this.emitHud();
    }

    this.scheduleNextTick();
  }

  private updateSimulation(dt: number): void {
    // Kanpur 3D always mounts the 3D Scorpio Classic S11, so always run the 6-speed 175 km/h SUV spec
    // (prevents a saved 'auto' Garage selection from capping speed at 78 km/h!)
    const vid = 'hatchback' as const;
    const spec = VEHICLE_SPECS[vid];
    const upg = this.save.upgrades[this.save.selectedVehicle || 'hatchback'] ||
      this.save.upgrades.hatchback || { engine: 0, brakes: 0, suspension: 0 };

    const gp = this.gamepad.poll();
    this.gamepadConnected = gp.connected;
    if (gp.gearUpPressed) this.shiftGear(1);
    if (gp.gearDownPressed) this.shiftGear(-1);
    if (gp.handbrakePressed) this.toggleHandbrake();
    if (gp.cameraPressed) this.cycleCamera();
    if (gp.headlightsPressed) this.toggleHeadlights();
    if (gp.leftIndPressed) this.toggleIndicator('left');
    if (gp.rightIndPressed) this.toggleIndicator('right');

    const throttleKey = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const brakeKey = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const steerL = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touch.steerLeft;
    const steerR = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touch.steerRight;
    const clutchKey = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 1 : 0;

    let throttle = Math.max(throttleKey, this.touch.throttle, gp.throttle);
    let brake = Math.max(brakeKey, this.touch.brake, gp.brake);
    this.clutch = Math.max(clutchKey, this.touch.clutch, gp.clutch);

    if (this.touch.horn || gp.horn) {
      this.audio.setHorn(true);
    } else if (!this.keys.has('KeyF')) {
      this.audio.setHorn(false);
    }

    const hooterNow = this.uiHooterHeld || this.touch.hooter || this.keys.has('KeyG');
    if (hooterNow !== this.hooterActive) {
      this.hooterActive = hooterNow;
      this.audio.setHooter(hooterNow);
      this.emitHud();
    }

    // Raw steering target: +1 = right, -1 = left
    let steerTarget = (steerR ? 1 : 0) - (steerL ? 1 : 0);
    if (Math.abs(gp.steer) > 0.01) steerTarget = gp.steer;
    steerTarget *= this.steeringSensitivity;
    steerTarget = Math.max(-1, Math.min(1, steerTarget));

    const speedKmhAbs = Math.abs(this.speedMs) * 3.6;

    if (this.fuel <= 0.05) {
      this.engineOn = false;
    }
    const engineRunning = this.engineOn && !this.stalled && this.fuel > 0.05;
    if (!engineRunning) {
      throttle = 0;
    }

    // Auto transmission convenience (locked when ignition is OFF)
    if (this.transmission === 'auto' && engineRunning) {
      if (brake > 0.25 && this.speedMs <= 0.35) {
        this.gear = -1;
        const swap = brake;
        brake = throttle;
        throttle = swap;
      } else if (throttle > 0.15 && this.gear < 0 && this.speedMs >= -0.35) {
        this.gear = 1;
      } else if (this.gear > 0) {
        const upSpeeds = spec.gearShiftUpKmh ?? [0, 38, 67, 96, 126, 150, 999];
        const dnSpeeds = spec.gearShiftDownKmh ?? [0, 0, 30, 56, 85, 114, 136];
        const maxGear = spec.gearRatios.length - 2;
        if (speedKmhAbs > upSpeeds[this.gear] && this.gear < maxGear) {
          this.gear += 1;
          this.shiftKick = -0.024;
          this.audio.playGearShift();
        } else if (speedKmhAbs < dnSpeeds[this.gear] && this.gear > 1) {
          this.gear -= 1;
        }
      }
      this.clutch = 0;
    }

    // Weighty speed-sensitive diesel SUV steering (planted & non-twitchy at 130-175 km/h)
    const maxAngle = spec.maxSteerAngle * (1 - Math.min(0.68, speedKmhAbs / 205));
    const desiredSteer = steerTarget * maxAngle;
    const isReleasing = Math.abs(steerTarget) < 0.04;
    const steerResp = isReleasing
      ? spec.steerSpeed * (2.0 + Math.min(2.6, speedKmhAbs / 28))
      : spec.steerSpeed * (1.4 + (1 - Math.min(0.42, speedKmhAbs / 150)) * 0.55);
    this.steerAngle += (desiredSteer - this.steerAngle) * Math.min(1, dt * steerResp);

    // Heavy ladder-frame diesel SUV (~1880 kg Scorpio Classic mHawk) longitudinal physics
    const engineBoost = 1 + upg.engine * 0.12;
    const brakeBoost = 1 + upg.brakes * 0.14;
    const ratio = spec.gearRatios[this.gear + 1] ?? 0;
    const finalDrive = spec.finalDriveRatio ?? 4.05;
    const topSpeedMult = 1 + upg.engine * 0.025; // Stock 175 km/h, L3 tuned ~188 km/h
    const maxForwardKmh = Math.min(188, spec.maxSpeedKmh * topSpeedMult);
    const gearMaxArr = spec.gearMaxSpeedsKmh;
    const maxGearKmh =
      this.gear < 0
        ? gearMaxArr?.[0] ?? 32
        : this.gear === 0
        ? maxForwardKmh
        : this.gear === spec.gearRatios.length - 2
        ? maxForwardKmh
        : gearMaxArr?.[this.gear + 1] ?? maxForwardKmh;
    const gearMaxMs = maxGearKmh / 3.6;

    if (this.fuel <= 0.05) {
      this.engineOn = false;
      throttle = 0;
    }

    // Decompose current world velocity into vehicle-local forward & lateral axes
    const fxNow = -Math.sin(this.yaw);
    const fzNow = -Math.cos(this.yaw);
    const rxNow = Math.cos(this.yaw);
    const rzNow = -Math.sin(this.yaw);
    let vForward = this.velX * fxNow + this.velZ * fzNow;
    let vLat = this.velX * rxNow + this.velZ * rzNow;

    let accel = 0;
    const effectiveWheelRadius = this.scorpioGlbLights ? 0.427 : spec.wheelRadius;
    const wheelRpmFromSpeed = (Math.abs(vForward) / (2 * Math.PI * effectiveWheelRadius)) * 60;
    const targetDriveRpm = !engineRunning
      ? 0
      : this.gear !== 0 && this.clutch < 0.7
      ? Math.max(spec.idleRpm, wheelRpmFromSpeed * Math.abs(ratio) * finalDrive)
      : spec.idleRpm + throttle * (spec.redlineRpm - spec.idleRpm) * 0.78;

    this.rpm += (Math.min(spec.redlineRpm + 100, targetDriveRpm) - this.rpm) * Math.min(1, dt * (engineRunning ? 5.8 : 8.5));
    if (!engineRunning && this.rpm < 2) this.rpm = 0;

    if (engineRunning && this.transmission === 'manual' && this.gear !== 0 && this.clutch < 0.25 && this.rpm < 620 && throttle < 0.08 && speedKmhAbs < 4) {
      this.stalled = true;
    }

    // Broad low-to-mid mHawk diesel torque peak (strong 1st-3rd pull, realistic taper past 3600 RPM)
    const rpmNorm = Math.max(0, Math.min(1.1, this.rpm / Math.max(1000, spec.redlineRpm)));
    const dieselTorque = 0.68 + 0.56 * Math.exp(-Math.pow((rpmNorm - 0.48) / 0.30, 2));
    if (this.engineOn && !this.stalled && this.gear !== 0 && this.clutch < 0.85) {
      const engage = 1 - this.clutch;
      const dir = this.gear < 0 ? -1 : 1;
      // Fast punchy mHawk diesel pull across every band (easily surges past 165 to 175 km/h)
      const gearRatioScale = Math.abs(ratio) * 0.44 + 0.88;
      const gearForce = gearRatioScale * spec.engineTorque * engineBoost * dieselTorque * engage;
      if (!(Math.abs(vForward) >= gearMaxMs && dir === Math.sign(vForward))) {
        accel += dir * throttle * gearForce * 2.05;
      }
      // Realistic diesel engine braking when off-throttle in gear
      if (throttle < 0.05 && Math.abs(vForward) > 0.6) {
        accel -= Math.sign(vForward) * (0.45 + Math.abs(ratio) * 0.25);
      }
      this.fuel = Math.max(0, this.fuel - throttle * dt * 0.08);
    }

    // Service brake & handbrake (stronger high-speed brake bite for safe 165+ km/h stops)
    const hbActive = this.handbrake || this.touch.handbrake;
    const rainGrip = this.weather === 'rain' ? 0.84 : 1.0;
    const serviceDecel = brake * spec.brakeForce * brakeBoost * 15.6 * rainGrip;
    // Handbrake locks rear tires: moderate longitudinal slow so the SUV can hold smooth slides instead of dead-stopping
    const hbDecel = hbActive ? (Math.abs(this.steerAngle) > 0.06 && Math.abs(vForward) > 4 ? 5.6 : 9.4) : 0;
    const decelRate = serviceDecel + hbDecel;
    if (Math.abs(vForward) > 0.05) {
      const brakeDelta = Math.min(Math.abs(vForward), decelRate * dt);
      vForward -= Math.sign(vForward) * brakeDelta;
    } else if (brake > 0.1 || hbActive) {
      vForward = 0;
      vLat = 0;
    }

    // Apply engine accel + rolling resistance + low-drag highway calibration (165+ / 175 km/h smooth reach)
    const offCoast = !engineRunning ? 0.58 : 0;
    const aeroDrag = 0.00020 * vForward * Math.abs(vForward);
    vForward += accel * dt * rainGrip;
    if (Math.abs(vForward) > 0.01) {
      const resist = Math.sign(vForward) * (0.12 + offCoast + Math.abs(aeroDrag)) * dt * 1.8;
      if (Math.abs(resist) >= Math.abs(vForward)) vForward = 0;
      else vForward -= resist;
    }

    // Smooth per-gear speed limiter
    const maxForwardMs = maxForwardKmh / 3.6;
    const maxReverseMs = (gearMaxArr?.[0] ?? 32) / 3.6;
    if (this.gear > 0 && vForward > gearMaxMs) {
      vForward += (gearMaxMs - vForward) * Math.min(1, dt * 4.0);
    }
    vForward = Math.max(-maxReverseMs, Math.min(maxForwardMs, vForward));

    // True 2D vector drift: smooth rear traction loss on handbrake OR sharp high-speed cornering
    const absVf = Math.abs(vForward);
    const speedDriftFactor = Math.max(0, Math.min(1, (absVf - 8.5) / 14));
    const sharpTurnTrigger = Math.abs(steerTarget) > 0.62 && absVf > 9.5;
    const hbDriftTrigger = hbActive && absVf > 3.2;
    const driftBias = hbDriftTrigger
      ? 1.0
      : sharpTurnTrigger
      ? Math.min(0.85, (Math.abs(steerTarget) - 0.55) * 1.9 * speedDriftFactor)
      : 0;

    // Bicycle target yaw rate boosted subtly during drift; taut stability when cruising fast
    const highSpeedStability = Math.max(0, Math.min(1, (absVf - 22) / 26));
    const rawTurnRate = (vForward / spec.wheelBase) * Math.tan(this.steerAngle);
    const driftYawBoost = driftBias > 0.1 && Math.abs(this.steerAngle) > 0.04 ? 1 + driftBias * 0.44 : 1.0;
    const targetYawRate = Math.max(-2.6, Math.min(2.6, rawTurnRate * driftYawBoost));
    // Firm damped yaw response at highway speed prevents twitchy oscillation
    const yawResp = hbDriftTrigger ? 6.2 : 8.2 + highSpeedStability * 2.2;
    this.yawRate += (targetYawRate - this.yawRate) * Math.min(1, dt * yawResp);
    this.yaw -= this.yawRate * dt; // steer right (+steerAngle) decreases Three.js CCW yaw

    // Update lateral tire velocity with planted high-speed grip & smooth drift recovery
    const prevLat = vLat;
    // Centrifugal kick pushes tail outward while yaw rotates relative to momentum
    vLat += vForward * this.yawRate * dt * (hbDriftTrigger ? 0.68 : sharpTurnTrigger ? 0.5 : 0.3);
    const lateralGrip = hbDriftTrigger
      ? 1.85 * rainGrip
      : sharpTurnTrigger
      ? (3.8 - driftBias * 1.15) * rainGrip
      : (8.8 + highSpeedStability * 2.6 + upg.suspension * 0.4) * rainGrip;
    vLat *= Math.exp(-lateralGrip * dt);
    vLat = Math.max(-14, Math.min(14, vLat));

    // Tiny scrub drag while sliding sideways
    if (Math.abs(vLat) > 1.2 && absVf > 2) {
      vForward *= Math.exp(-Math.min(0.65, Math.abs(vLat) * 0.045) * dt);
    }

    // Reconstruct world velocity & integrate position
    const fxNew = -Math.sin(this.yaw);
    const fzNew = -Math.cos(this.yaw);
    const rxNew = Math.cos(this.yaw);
    const rzNew = -Math.sin(this.yaw);
    this.velX = fxNew * vForward + rxNew * vLat;
    this.velZ = fzNew * vForward + rzNew * vLat;
    this.speedMs = vForward;

    const prevX = this.x;
    const prevZ = this.z;
    this.x += this.velX * dt;
    this.z += this.velZ * dt;

    // Live slip angle & drift intensity (drives body roll, tire screech & smoke)
    this.slipAngle = Math.atan2(vLat, Math.max(2.0, absVf));
    const targetDrift = absVf > 2.8 ? Math.max(0, Math.min(1, (Math.abs(vLat) - 0.85) / 5.2)) : 0;
    this.driftIntensity += (targetDrift - this.driftIntensity) * Math.min(1, dt * 8.5);

    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    this.scrapeCooldown = Math.max(0, this.scrapeCooldown - dt);
    this.collisionFlash = Math.max(0, this.collisionFlash - dt * 2.6);
    const radius = 1.12;

    // 1. Building AABB collision bounce & slide resolution
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (
        this.x + radius > c.minX &&
        this.x - radius < c.maxX &&
        this.z + radius > c.minZ &&
        this.z - radius < c.maxZ
      ) {
        const pushLeft = this.x + radius - c.minX;
        const pushRight = c.maxX - (this.x - radius);
        const pushUp = this.z + radius - c.minZ;
        const pushDown = c.maxZ - (this.z - radius);
        const minPush = Math.min(pushLeft, pushRight, pushUp, pushDown);
        let colNx = 0;
        let colNz = 0;
        if (minPush === pushLeft) { this.x -= pushLeft; colNx = -1; }
        else if (minPush === pushRight) { this.x += pushRight; colNx = 1; }
        else if (minPush === pushUp) { this.z -= pushUp; colNz = -1; }
        else { this.z += pushDown; colNz = 1; }

        const vn = this.velX * colNx + this.velZ * colNz;
        if (vn < 0) {
          const impact = Math.abs(vn);
          const restitution = 0.28;
          const vtX = this.velX - vn * colNx;
          const vtZ = this.velZ - vn * colNz;
          const scrape = Math.max(0.45, 1 - dt * 5.0 - impact * 0.04);
          this.velX = vtX * scrape - vn * restitution * colNx;
          this.velZ = vtZ * scrape - vn * restitution * colNz;
          this.speedMs = this.velX * fxNew + this.velZ * fzNew;
          this.yawRate *= 0.4;
          if (impact > 1.8 && this.bumpCooldown <= 0) {
            this.bumpCooldown = 0.4;
            this.collisionFlash = Math.min(1, impact / 11);
            this.suspYVel += Math.min(1.6, impact * 0.14);
            this.pitchVel -= Math.min(1.5, impact * 0.12);
            this.audio.playBump(Math.min(1, impact / 9));
            if (this.activeMission?.status === 'active') {
              this.activeMission.hits += 1;
            }
          }
        }
      }
    }

    // 2. Exact Oriented Road Divider (OBB) solid bounce & scrape physics
    const divRadius = 1.08;
    for (let i = 0; i < this.dividerOBBs.length; i++) {
      const d = this.dividerOBBs[i];
      const dx = this.x - d.cx;
      const dz = this.z - d.cz;
      // Fast coarse reject before projecting onto oriented frame
      const maxReach = d.halfLen + divRadius + 2.0;
      if (Math.abs(dx) > maxReach || Math.abs(dz) > maxReach) continue;

      const localU = dx * d.tx + dz * d.tz;
      const localV = dx * d.nx + dz * d.nz;
      const clampU = Math.max(-d.halfLen, Math.min(d.halfLen, localU));
      const clampV = Math.max(-d.halfWid, Math.min(d.halfWid, localV));

      const nearX = d.cx + d.tx * clampU + d.nx * clampV;
      const nearZ = d.cz + d.tz * clampU + d.nz * clampV;
      let ox = this.x - nearX;
      let oz = this.z - nearZ;
      let dist = Math.hypot(ox, oz);

      if (dist < divRadius) {
        if (dist < 0.0001) {
          // Inside divider core: push out along nearest side normal
          const sideSign = localV >= 0 ? 1 : -1;
          ox = d.nx * sideSign;
          oz = d.nz * sideSign;
          dist = 1;
        } else {
          ox /= dist;
          oz /= dist;
        }
        const pen = divRadius - dist + 0.015;
        this.x += ox * pen;
        this.z += oz * pen;

        const vn = this.velX * ox + this.velZ * oz;
        if (vn < 0) {
          const impact = Math.abs(vn);
          const restitution = impact > 4.0 ? 0.36 : 0.26;
          const vtX = this.velX - vn * ox;
          const vtZ = this.velZ - vn * oz;
          const tangentSpeed = Math.hypot(vtX, vtZ);
          // Concrete median scrape drag (glancing hits slide cleanly while losing speed)
          const scrapeDamp = Math.max(0.56, 1 - dt * 4.8 - impact * 0.032);
          const bounceVn = Math.max(impact * restitution, impact > 1.8 ? 0.75 : 0);
          this.velX = vtX * scrapeDamp + bounceVn * ox;
          this.velZ = vtZ * scrapeDamp + bounceVn * oz;
          this.speedMs = this.velX * fxNew + this.velZ * fzNew;

          // Subtle yaw deflection nudges the nose parallel to the median on glancing scrapes
          const cross = fxNew * oz - fzNew * ox;
          this.yawRate += cross * Math.min(1.1, impact * 0.14);

          // Chassis jolt + roll kick away from divider impact side
          const rollSign = ox * rxNew + oz * rzNew >= 0 ? -1 : 1;
          this.suspYVel += Math.min(1.8, impact * 0.16 + 0.22);
          this.rollVel += rollSign * Math.min(1.3, impact * 0.15 + 0.18);
          this.pitchVel -= Math.min(1.0, impact * 0.08);

          if (impact > 1.3 && this.bumpCooldown <= 0) {
            this.bumpCooldown = 0.28;
            this.collisionFlash = Math.min(0.95, impact / 10);
            this.audio.playBump(Math.min(1.0, 0.32 + impact / 8));
            if (this.activeMission?.status === 'active') {
              this.activeMission.hits += 1;
            }
          } else if (tangentSpeed > 3.5 && this.scrapeCooldown <= 0) {
            // Subtle repeated concrete scrape thud while rubbing along the divider
            this.scrapeCooldown = 0.22;
            this.collisionFlash = Math.max(this.collisionFlash, 0.22);
            this.audio.playBump(0.22);
          }
        }
      }
    }

    // Real second-order spring-damper SUV suspension (heave bounce, brake dive, launch squat, drift roll)
    const sdt = Math.min(dt, 0.04);
    const suspLvl = upg.suspension || 0;
    const prevSpeedEst = Math.hypot(this.x - prevX, this.z - prevZ) / Math.max(0.001, dt);
    const realAccel = (this.speedMs - prevSpeedEst * Math.sign(this.speedMs)) / Math.max(0.01, dt);
    const longG = Math.max(-14, Math.min(12, accel * 0.85 + realAccel * 0.15 - (serviceDecel + hbDecel) * Math.sign(vForward) * 0.55));

    this.shiftKick *= Math.exp(-sdt * 7.5);
    const targetPitch = Math.max(
      -0.082,
      Math.min(0.082, longG * 0.0072 + this.shiftKick)
    );
    const latAccel = (vLat - prevLat) / Math.max(0.01, dt);
    const latG = this.speedMs * this.yawRate + latAccel * 0.35;
    const targetRoll = Math.max(
      -0.105,
      Math.min(0.105, latG * 0.0155 + this.slipAngle * 0.085)
    );

    // Multi-frequency road undulations + subtle engine idle diesel thrum
    this.roadBumpPhase += Math.abs(this.speedMs) * sdt * 2.15;
    const speedNorm = Math.min(1, Math.abs(this.speedMs) / 14);
    const idlePulse =
      this.engineOn && !this.stalled ? Math.sin(performance.now() * 0.032) * 0.0028 : 0;
    const roadWave =
      speedNorm *
      (Math.sin(this.roadBumpPhase) * 0.017 +
        Math.sin(this.roadBumpPhase * 2.65 + 1.3) * 0.0085 +
        Math.sin(this.roadBumpPhase * 0.48 + 0.7) * 0.01);
    const targetHeave = roadWave + idlePulse - (hbActive && absVf > 0.5 ? 0.018 : 0);

    // Damped harmonic oscillators tuned for a heavy tall ladder-frame SUV (firmer above 110 km/h for planted highway feel)
    const highwayFirm = 1 + Math.max(0, Math.min(0.42, (absVf - 28) / 40));
    const kY = (56 + suspLvl * 8) * highwayFirm;
    const cY = (7.2 + suspLvl * 1.1) * (1 + (highwayFirm - 1) * 0.9);
    this.suspYVel += (kY * (targetHeave - this.suspY) - cY * this.suspYVel) * sdt;
    this.suspY = Math.max(-0.08, Math.min(0.095, this.suspY + this.suspYVel * sdt));

    const kP = (40 + suspLvl * 6) * highwayFirm;
    const cP = (6.2 + suspLvl * 0.9) * (1 + (highwayFirm - 1) * 0.9);
    this.pitchVel += (kP * (targetPitch - this.bodyPitch) - cP * this.pitchVel) * sdt;
    this.bodyPitch = Math.max(-0.09, Math.min(0.09, this.bodyPitch + this.pitchVel * sdt));

    const kR = (34 + suspLvl * 6) * highwayFirm;
    const cR = (5.6 + suspLvl * 0.9) * (1 + (highwayFirm - 1) * 0.9);
    this.rollVel += (kR * (targetRoll - this.bodyRoll) - cR * this.rollVel) * sdt;
    this.bodyRoll = Math.max(-0.105, Math.min(0.105, this.bodyRoll + this.rollVel * sdt));

    this.wheelSpin += (this.speedMs / (spec.wheelRadius * 1.15)) * dt;

    // Indicators blink + tick
    if (this.leftInd || this.rightInd || this.hazard) {
      this.blinkTimer += dt;
      if (this.blinkTimer >= 0.42) {
        this.blinkTimer = 0;
        this.blinkOn = !this.blinkOn;
        this.audio.playIndicatorTick(this.blinkOn);
      }
    } else {
      this.blinkOn = false;
      this.blinkTimer = 0;
    }

    // Audio synthesizer update (includes drift tire screech via brakingIntensity)
    const screechDrive = Math.max(brake, this.driftIntensity * 1.15, hbActive && absVf > 4.5 ? 0.9 : 0);
    this.audio.updateEngine(
      this.rpm,
      spec.redlineRpm,
      throttle,
      false,
      this.engineOn && !this.stalled,
      this.weather === 'rain',
      speedKmhAbs,
      screechDrive
    );

    // Active mission progression
    if (this.activeMission && this.activeMission.status === 'active') {
      this.activeMission.elapsedSec += dt;
      const m = this.activeMission.mission;
      if (this.activeMission.elapsedSec > m.timeLimitSec) {
        this.activeMission.status = 'failed';
        this.activeMission.failReason = 'Time expired';
        this.checkpointGroup.visible = false;
      } else {
        const wp = m.waypoints[this.activeMission.waypointIndex];
        if (wp && Math.hypot(this.x - wp.x, this.z - wp.z) <= wp.radius) {
          this.activeMission.waypointIndex += 1;
          if (this.activeMission.waypointIndex >= m.waypoints.length) {
            this.activeMission.status = 'success';
            this.checkpointGroup.visible = false;
            this.audio.playMissionSuccess();
            this.onMissionComplete(m.id, m.reward);
          } else {
            this.audio.playCheckpoint();
            this.updateCheckpointBeacon();
          }
        }
      }
    }
  }

  private updateVisuals(dt: number): void {
    const r = this.vehicleRig;
    // Flush road contact height (0_0.glb Ways top ~0.10m, markings ~0.165m) so tires never sink!
    const roadY = this.cityFoundationActive ? 0.148 : 0.045;
    // Balanced SUV lift over the taller +15% chunky alloys (tight muscular arch gap, zero clipping)
    const bodyLift = 0.135;
    r.root.position.set(this.x, roadY, this.z);
    r.root.rotation.y = this.yaw;

    r.bodyGroup.rotation.x = this.bodyPitch;
    r.bodyGroup.rotation.z = this.bodyRoll;
    r.bodyGroup.position.y = bodyLift + this.suspY;

    if (this.skyDome) {
      this.skyDome.position.set(this.x, 0, this.z);
      this.skyMat.uniforms.uTime.value = performance.now() * 0.001;
    }
    if (this.cockpitHoodGroup) {
      this.cockpitHoodGroup.visible = false;
    }

    r.wheels.forEach((w) => {
      w.rotation.x = -this.wheelSpin;
    });
    const visualSteer = Math.max(-0.42, Math.min(0.42, this.steerAngle));
    r.wheelSteerPivots.forEach((p) => {
      p.rotation.y = -visualSteer;
    });
    r.steeringWheel.rotation.z = -this.steerAngle * 3.1;
    r.gearLever.rotation.x = this.gear === -1 ? 0.25 : this.gear === 0 ? 0 : -0.18;
    r.handbrakeLever.rotation.x = this.handbrake ? -0.45 : 0;

    // Wipers in monsoon rain or manual wiper toggle (KeyK)
    const wipersActive = this.weather === 'rain' || this.manualWipers || isScorpioCockpitWipersOn();
    if (wipersActive) {
      this.wiperPhase += dt * (this.weather === 'rain' ? 4.8 : 3.4);
      const sweep = Math.sin(this.wiperPhase) * 0.55 - 0.55;
      r.wiperLeft.rotation.z = sweep;
      r.wiperRight.rotation.z = sweep;
    } else {
      r.wiperLeft.rotation.z = 0;
      r.wiperRight.rotation.z = 0;
    }

    // Headlights (Low/High beam), brake lights, indicators
    const isHighBeam = this.headlightMode === 2;
    r.headlightMeshes.color.setHex(
      isHighBeam ? 0xe0f2ff : this.headlights ? 0xfff3b0 : 0x5c6470
    );
    r.headlightBeams.forEach((beam) => {
      beam.visible = this.headlights && this.preset.headlightBeams;
      const baseInt = this.weather === 'night' ? 95 : this.weather === 'fog' ? 75 : 44;
      beam.intensity = isHighBeam ? baseInt * 1.95 : baseInt;
      if ('distance' in beam) {
        (beam as THREE.SpotLight).distance = isHighBeam ? 95 : 54;
      }
      if ('angle' in beam) {
        (beam as THREE.SpotLight).angle = isHighBeam ? 0.56 : 0.44;
      }
    });
    const braking =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touch.brake > 0.1 || this.handbrake;
    r.brakeLightMat.color.setHex(braking ? 0xff2222 : 0x5a1010);
    r.leftBlinkMat.color.setHex((this.leftInd || this.hazard) && this.blinkOn ? 0xffa800 : 0x4b3306);
    r.rightBlinkMat.color.setHex((this.rightInd || this.hazard) && this.blinkOn ? 0xffa800 : 0x4b3306);

    // Update live 3D Scorpio Classic S11 GLB exterior lights, halos, road beam cones & wipers
    if (this.scorpioGlbLights) {
      this.scorpioGlbLights.update({
        engineOn: this.engineOn && !this.stalled && this.fuel > 0,
        headlightMode: this.headlightMode,
        braking,
        reversing: this.gear === -1,
        leftBlinkOn: (this.leftInd || this.hazard) && this.blinkOn,
        rightBlinkOn: (this.rightInd || this.hazard) && this.blinkOn,
        wipersActive,
        wiperPhase: this.wiperPhase,
        weather: this.weather,
        hooterActive: this.hooterActive,
      });
    }

    // Sync full-3D cockpit rig & displays
    const spec = VEHICLE_SPECS.hatchback;
    const speedKmh = Math.abs(this.speedMs) * 3.6;
    const leftBlinkOn = (this.leftInd || this.hazard) && this.blinkOn;
    const rightBlinkOn = (this.rightInd || this.hazard) && this.blinkOn;
    r.updateCluster({
      speedKmh,
      rpm: this.rpm,
      redlineRpm: spec.redlineRpm,
      gear: this.gear,
      fuel: this.fuel,
      headlights: this.headlights,
      leftBlink: leftBlinkOn,
      rightBlink: rightBlinkOn,
      handbrake: this.handbrake,
    });
    if (this.cameraMode === 'cockpit') {
      const lm = this.getNearestLandmark();
      const headingDeg = ((-this.yaw * 180) / Math.PI) % 360;
      (window as any).__KANPUR_VEHICLE_STATE__ = { x: this.x, y: -this.z, headingRad: -this.yaw };
      pushScorpioCockpitTelemetry({
        speedKmh,
        rpm: this.rpm,
        redlineRpm: spec.redlineRpm,
        gear: this.gear,
        steerRightRad: this.steerAngle,
        fuel: this.fuel,
        throttle: this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : this.touch.throttle,
        brake: braking ? 1 : 0,
        handbrake: this.handbrake || this.touch.handbrake,
        headlights: this.headlights,
        headlightMode: this.headlightMode,
        leftBlink: leftBlinkOn,
        rightBlink: rightBlinkOn,
        engineOn: this.engineOn,
        stalled: this.stalled,
        weather: this.weather,
        wiperPhase: this.wiperPhase,
        headingDeg,
        locationLabel: lm.name,
        modeLabel: 'Kanpur 3D',
      });
    }

    // Subtle rain animation following car
    if (this.rainLines && this.rainGroup.visible) {
      this.rainGroup.position.set(this.x, 0, this.z);
      const attr = this.rainLines.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= dt * 28;
        arr[i + 4] -= dt * 28;
        if (arr[i + 1] < 0) {
          const resetY = 22 + Math.random() * 6;
          arr[i + 1] = resetY;
          arr[i + 4] = resetY - 1.15;
        }
      }
      attr.needsUpdate = true;
    }

    // Subtle exhaust puffs + rear-tire white smoke when drifting
    const driftingNow = this.driftIntensity > 0.22;
    if ((this.preset.exhaustPuffs > 0 && this.engineOn && !this.stalled) || driftingNow) {
      const bx = Math.sin(this.yaw);
      const bz = Math.cos(this.yaw);
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);
      const activeCount = driftingNow ? this.exhaustParticles.length : this.preset.exhaustPuffs;
      this.exhaustParticles.forEach((p, idx) => {
        if (idx >= activeCount && p.life <= 0) {
          p.mesh.visible = false;
          return;
        }
        if (p.life <= 0) {
          const spawnRate = driftingNow
            ? 8 + this.driftIntensity * 14
            : 2.5 + (this.rpm / 4500) * 5;
          if (Math.random() < dt * spawnRate) {
            p.life = driftingNow ? 0.65 + Math.random() * 0.35 : p.maxLife;
            p.mesh.visible = true;
            if (driftingNow) {
              const side = Math.random() < 0.5 ? -0.94 : 0.94;
              p.mesh.position.set(
                this.x + bx * 1.38 + rx * side,
                0.24,
                this.z + bz * 1.38 + rz * side
              );
              p.vx = bx * (1.2 + Math.random() * 0.9) + (Math.random() - 0.5) * 0.7;
              p.vy = 0.55 + Math.random() * 0.55;
              p.vz = bz * (1.2 + Math.random() * 0.9) + (Math.random() - 0.5) * 0.7;
              (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xe5e8ec);
            } else {
              p.mesh.position.set(this.x + bx * 2.25 + bz * 0.45, 0.38, this.z + bz * 2.25 - bx * 0.45);
              p.vx = bx * 0.8 + (Math.random() - 0.5) * 0.25;
              p.vy = 0.5 + Math.random() * 0.45;
              p.vz = bz * 0.8 + (Math.random() - 0.5) * 0.25;
              (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xc8ccd2);
            }
          }
        } else {
          p.life -= dt;
          if (p.life <= 0) {
            p.mesh.visible = false;
          } else {
            p.mesh.position.x += p.vx * dt;
            p.mesh.position.y += p.vy * dt;
            p.mesh.position.z += p.vz * dt;
            const t = 1 - p.life / p.maxLife;
            const s = driftingNow ? 1.15 + t * 3.8 : 0.7 + t * 2.2;
            p.mesh.scale.set(s, s, s);
            (p.mesh.material as THREE.MeshBasicMaterial).opacity =
              (1 - t) * (driftingNow ? Math.min(0.42, 0.16 + this.driftIntensity * 0.28) : 0.14);
          }
        }
      });
    }

    // Animate checkpoint ring
    if (this.checkpointGroup.visible) {
      this.checkpointRing.position.y = 0.45 + Math.sin(performance.now() * 0.005) * 0.2;
    }

    // Mutually exclusive edge-distance LOD switching for opt-in prototype chunk 0_0 (zero allocations)
    if (this.cityFoundationActive && this.cityFoundationLodLoaded && this.cityFoundationPrimaryBounds) {
      const fullChunk = this.loadedChunks.get('0_0');
      if (fullChunk) {
        const edgeDist = distanceToRectEdgeM(this.x, this.z, this.cityFoundationPrimaryBounds);
        const showLod = computeLodVisibility(edgeDist, this.cityFoundationShowingLod);
        if (showLod !== this.cityFoundationShowingLod) {
          this.cityFoundationShowingLod = showLod;
        }
        fullChunk.group.visible = !this.cityFoundationShowingLod;
        this.cityFoundationLodGroup.visible = this.cityFoundationShowingLod;
      }
    }
  }

  private snapCamera(): void {
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    this.camPos.set(this.x - fx * 7.8, 3.25, this.z - fz * 7.8);
    this.camLook.set(this.x + fx * 6, 1.35, this.z + fz * 6);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateCamera(dt: number): void {
    const vid = 'hatchback' as const;
    const spec = VEHICLE_SPECS[vid];
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);

    // Toggle between exterior vehicle shell and unobstructed 2D Scorpio cockpit overlay
    const isCockpit = this.cameraMode === 'cockpit';
    this.vehicleRig.root.visible = !isCockpit;
    if (this.cockpitHoodGroup) {
      // Keep separate 3D bonnet permanently hidden so nothing tilts/clips ahead of the dashboard during turns
      this.cockpitHoodGroup.visible = false;
    }
    setScorpioCockpitActive(isCockpit, 'kanpur3d');

    const speedKmh = Math.abs(this.speedMs) * 3.6;
    const targetFov = isCockpit
      ? 60 + Math.min(9.5, speedKmh * 0.056)
      : 56 + Math.min(12, speedKmh * 0.07);
    let projDirty = false;
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      projDirty = true;
    }

    // Asymmetric RHD driver eye-view frustum shift:
    // - offsetX (-6.5%) shifts road vanishing point RIGHT directly over the steering wheel
    // - offsetY (+14%) lifts horizon cleanly into the taller zoomed windshield above the bonnet
    if (isCockpit) {
      const cw = this.renderer.domElement.clientWidth || 1280;
      const ch = this.renderer.domElement.clientHeight || 720;
      const key = `${cw}x${ch}`;
      if (this.cockpitOffsetKey !== key) {
        this.cockpitOffsetKey = key;
        this.camera.setViewOffset(cw, ch, 0, Math.round(ch * 0.21), cw, ch);
        projDirty = true;
      }
    } else if (this.cockpitOffsetKey !== '') {
      this.cockpitOffsetKey = '';
      this.camera.clearViewOffset();
      projDirty = true;
    }
    if (projDirty) {
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraMode === 'chase') {
      const dist = 7.4 + Math.min(2.4, Math.abs(this.speedMs) * 0.08);
      this.tmpVecA.set(this.x - fx * dist, 3.05, this.z - fz * dist);
      this.tmpVecB.set(this.x + fx * 7.5, 1.25, this.z + fz * 7.5);
      const alpha = Math.min(1, dt * 6.5);
      this.camPos.lerp(this.tmpVecA, alpha);
      this.camLook.lerp(this.tmpVecB, Math.min(1, dt * 9.5));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    } else if (isCockpit) {
      // Natural RHD driver eye seeing the sculpted bonnet & lane straight ahead
      const bob = this.vehicleRig.bodyGroup.position.y * 0.45;
      const ex = this.x + rx * 0.38 + fx * 0.18;
      const ey = 1.66 + bob;
      const ez = this.z + rz * 0.38 + fz * 0.18;
      this.camera.position.set(ex, ey, ez);
      this.camera.lookAt(
        ex + fx * 30,
        1.42 - this.bodyPitch * 4.5,
        ez + fz * 30
      );
    } else {
      const ang = this.yaw + this.orbitYaw;
      const cx = this.x + Math.sin(ang) * Math.cos(this.orbitPitch) * this.orbitDist;
      const cy = Math.max(0.8, 1.1 + Math.sin(this.orbitPitch) * this.orbitDist);
      const cz = this.z + Math.cos(ang) * Math.cos(this.orbitPitch) * this.orbitDist;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.x, 1.25, this.z);
    }
  }

  private renderMirrorsIfNeeded(nowMs: number): void {
    if (this.cameraMode !== 'cockpit' || !this.ready || this.isSoftwareGL) return;

    const qualityId = this.preset.id;
    const intervalMs =
      qualityId === 'battery' ? 110 : qualityId === 'low' ? 75 : qualityId === 'medium' ? 45 : 28;
    if (nowMs - this.lastMirrorMs < intervalMs) return;
    this.lastMirrorMs = nowMs;

    const overlayMirrors = getScorpioCockpitMirrorCanvases();
    const targetL = overlayMirrors.left || this.mirrorCanvases.left;
    const targetC = overlayMirrors.center || this.mirrorCanvases.center;
    const targetR = overlayMirrors.right || this.mirrorCanvases.right;
    if (!targetL && !targetC && !targetR) return;

    const glCanvas = this.renderer.domElement;
    const dpr = this.renderer.getPixelRatio() || 1;
    const fullW = Math.max(1, Math.round(glCanvas.width / dpr));
    const fullH = Math.max(1, Math.round(glCanvas.height / dpr));
    const thumbW = Math.min(160, Math.max(80, Math.floor(fullW * 0.2)));
    const thumbH = Math.min(104, Math.max(56, Math.floor(fullH * 0.2)));
    const srcW = Math.round(thumbW * dpr);
    const srcH = Math.round(thumbH * dpr);
    const srcY = Math.max(0, glCanvas.height - srcH);

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const outCos = Math.cos(0.18);
    const outSin = Math.sin(0.18);

    const prevShadowAuto = this.renderer.shadowMap.autoUpdate;
    const prevVehicleVis = this.vehicleRig.root.visible;
    const prevHoodVis = this.cockpitHoodGroup ? this.cockpitHoodGroup.visible : false;
    this.renderer.shadowMap.autoUpdate = false;
    this.vehicleRig.root.visible = false;
    if (this.cockpitHoodGroup) this.cockpitHoodGroup.visible = false;
    this.renderer.setScissorTest(true);
    this.renderer.setViewport(0, 0, thumbW, thumbH);
    this.renderer.setScissor(0, 0, thumbW, thumbH);

    const renderSlot = (slot: 'left' | 'center' | 'right') => {
      const dst = slot === 'left' ? targetL : slot === 'center' ? targetC : targetR;
      if (!dst) return;
      const ctx = dst.getContext('2d');
      if (!ctx) return;

      const cam = slot === 'left' ? this.mirrorCamL : slot === 'center' ? this.mirrorCamC : this.mirrorCamR;
      if (slot === 'left') {
        const px = this.x - rx * 1.02 + fx * 0.52;
        const pz = this.z - rz * 1.02 + fz * 0.52;
        const dirX = -fx * outCos - rx * outSin;
        const dirZ = -fz * outCos - rz * outSin;
        cam.position.set(px, 1.32, pz);
        cam.lookAt(px + dirX * 30, 1.12, pz + dirZ * 30);
      } else if (slot === 'right') {
        const px = this.x + rx * 1.02 + fx * 0.52;
        const pz = this.z + rz * 1.02 + fz * 0.52;
        const dirX = -fx * outCos + rx * outSin;
        const dirZ = -fz * outCos + rz * outSin;
        cam.position.set(px, 1.32, pz);
        cam.lookAt(px + dirX * 30, 1.12, pz + dirZ * 30);
      } else {
        const px = this.x + fx * 0.25;
        const pz = this.z + fz * 0.25;
        cam.position.set(px, 1.64, pz);
        cam.lookAt(px - fx * 30, 1.28, pz - fz * 30);
      }
      this.renderer.render(this.scene, cam);
      ctx.drawImage(glCanvas, 0, srcY, srcW, srcH, 0, 0, dst.width, dst.height);
      notifyScorpioCockpitMirrorUpdated(slot);
    };

    if (qualityId === 'high' || qualityId === 'ultra') {
      renderSlot('left');
      renderSlot('center');
      renderSlot('right');
    } else {
      const idx = this.mirrorTurn % 3;
      this.mirrorTurn += 1;
      renderSlot(idx === 0 ? 'left' : idx === 1 ? 'center' : 'right');
    }

    // Restore full viewport so the immediate main render pass overwrites the thumbnail cleanly
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, fullW, fullH);
    this.vehicleRig.root.visible = prevVehicleVis;
    if (this.cockpitHoodGroup) this.cockpitHoodGroup.visible = prevHoodVis;
    this.renderer.shadowMap.autoUpdate = prevShadowAuto;
  }

  private getNearestLandmark(): { name: string; hindi: string; dist: number } {
    if (!this.manifest || this.manifest.landmarks.length === 0) {
      return { name: 'Bada Chauraha', hindi: 'बड़ा चौराहा', dist: 0 };
    }
    let best = this.manifest.landmarks[0];
    let bestD = Infinity;
    for (const lm of this.manifest.landmarks) {
      const d = Math.hypot(this.x - lm.x, this.z - lm.z);
      if (d < bestD) {
        bestD = d;
        best = lm;
      }
    }
    return { name: best.name, hindi: best.hindiSub, dist: Math.round(bestD) };
  }

  private emitHud(): void {
    const vid = 'hatchback' as const;
    const spec = VEHICLE_SPECS[vid];
    const lm = this.getNearestLandmark();
    let nextMissionDistM: number | null = null;
    if (this.activeMission?.status === 'active') {
      const wp = this.activeMission.mission.waypoints[this.activeMission.waypointIndex];
      if (wp) nextMissionDistM = Math.round(Math.hypot(this.x - wp.x, this.z - wp.z));
    }

    this.onHud({
      ready: this.ready,
      loadingLabel: this.loadingLabel,
      error: this.error,
      contextLost: this.contextLost,
      loadedChunks: this.loadedChunks.size,
      totalChunks: this.manifest?.totals.chunks ?? 0,
      speedKmh: Math.round(Math.abs(this.speedMs) * 3.6),
      rpm: Math.round(this.rpm),
      redlineRpm: spec.redlineRpm,
      gear: this.gear,
      clutch: this.clutch,
      throttle: this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : this.touch.throttle,
      brake: this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : this.touch.brake,
      fuel: Math.round(this.fuel),
      handbrake: this.handbrake || this.touch.handbrake,
      headlights: this.headlights,
      headlightMode: this.headlightMode,
      leftIndicator: this.leftInd,
      rightIndicator: this.rightInd,
      hazard: this.hazard,
      blinkOn: this.blinkOn,
      wipersOn: this.weather === 'rain' || this.manualWipers || isScorpioCockpitWipersOn(),
      hooterActive: this.hooterActive,
      stalled: this.stalled,
      engineOn: this.engineOn,
      x: this.x,
      z: this.z,
      yaw: this.yaw,
      cameraMode: this.cameraMode,
      weather: this.weather,
      transmission: this.transmission,
      currentLandmark: lm.name,
      currentHindi: lm.hindi,
      nearestDistM: lm.dist,
      nextMissionDistM,
      activeMission: this.activeMission ? { ...this.activeMission } : null,
      collisionFlash: this.collisionFlash,
      gamepadConnected: this.gamepadConnected,
      steerDeg: Number(((this.steerAngle * 180) / Math.PI).toFixed(1)),
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.abortCtrl.abort();
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.softTimer);
    this.resizeObs.disconnect();

    this.loadedChunks.forEach((c) => {
      c.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) (obj as THREE.Mesh).geometry.dispose();
      });
    });
    this.loadedChunks.clear();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.InstancedMesh).isInstancedMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });

    for (const m of this.cityFoundationClonedMats) m.dispose();
    this.cityFoundationClonedMats = [];
    this.cityFoundationLodGroup.clear();

    setScorpioCockpitActive(false, 'kanpur3d');
    this.mirrorCanvases.left = null;
    this.mirrorCanvases.center = null;
    this.mirrorCanvases.right = null;
    this.scorpioGlbLights?.dispose();
    this.scorpioGlbLights = null;
    this.vehicleRig?.dispose();
    this.pbrLib.dispose();
    this.texLib.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.host) {
      this.host.removeChild(this.renderer.domElement);
    }
  }
}
