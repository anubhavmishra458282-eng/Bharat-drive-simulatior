export type WeatherMode = 'day' | 'sunset' | 'night' | 'rain' | 'fog';

export type CameraMode = 'chase' | 'cockpit' | 'orbit';

export type TransmissionMode = 'manual' | 'auto';

export type VehicleId = 'hatchback' | 'auto';

export type WheelStyle = 'silver' | 'black' | 'bronze';

export interface PaintSwatch {
  id: string;
  name: string;
  hex: string;
  metalness: number;
  roughness: number;
}

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  category: string;
  description: string;
  price: number;
  maxSpeedKmh: number;
  engineTorque: number; // relative torque unit
  brakeForce: number;
  massKg: number;
  steerSpeed: number;
  maxSteerAngle: number; // radians
  wheelRadius: number;
  wheelBase: number;
  trackWidth: number;
  bodyLength: number;
  bodyWidth: number;
  bodyHeight: number;
  suspensionStiffness: number;
  gearRatios: number[]; // index 0 = R, 1 = N, 2 = 1st, 3 = 2nd, 4 = 3rd, 5 = 4th, 6 = 5th, 7 = 6th
  gearMaxSpeedsKmh?: number[]; // index 0 = R (abs), 1 = N, 2..7 = forward gears
  gearShiftUpKmh?: number[]; // index = current forward gear (1..N-1) smooth upshift speed
  gearShiftDownKmh?: number[]; // index = current forward gear (2..N) smooth downshift speed
  finalDriveRatio?: number;
  redlineRpm: number;
  idleRpm: number;
  cockpitOffset: [number, number, number]; // local x,y,z of driver eyes
}

export interface UpgradeState {
  engine: number; // 0..3
  brakes: number; // 0..3
  suspension: number; // 0..3
}

export interface PlayerSave {
  rupees: number;
  selectedVehicle: VehicleId;
  unlockedVehicles: VehicleId[];
  paintByVehicle: Record<VehicleId, string>;
  wheelStyle: WheelStyle;
  upgrades: Record<VehicleId, UpgradeState>;
  completedMissions: string[];
  bestTimes: Record<string, number>;
  transmission: TransmissionMode;
  showTouchControls: boolean;
  muted: boolean;
  volume?: number; // 0..1
}

export interface LandmarkDef {
  id: string;
  name: string;
  hindiSub: string;
  x: number;
  z: number;
  radius: number;
  description: string;
  color: string;
}

export type MissionType = 'checkpoint' | 'parking' | 'delivery' | 'driving_test' | 'time_trial' | 'scenic';

export interface MissionDef {
  id: string;
  title: string;
  type: MissionType;
  typeLabel: string;
  description: string;
  startX: number;
  startZ: number;
  startYaw: number;
  waypoints: Array<{ x: number; z: number; label: string; radius?: number }>;
  timeLimitSec?: number;
  reward: number;
  recommendedWeather?: WeatherMode;
  isParking?: boolean;
  parkingYaw?: number;
  maxHits?: number;
}

export interface ActiveMissionState {
  mission: MissionDef;
  waypointIndex: number;
  elapsedSec: number;
  hits: number;
  redLightViolations: number;
  parkingHoldSec: number;
  status: 'active' | 'success' | 'failed';
  failReason?: string;
}

export interface HudSnapshot {
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  gear: number; // -1=R, 0=N, 1..5
  clutch: number; // 0..1 (1 = fully pressed / disengaged)
  fuel: number; // 0..100
  throttle: number;
  brake: number;
  steerAngle: number;
  handbrake: boolean;
  headlights: boolean;
  leftIndicator: boolean;
  rightIndicator: boolean;
  hazard: boolean;
  indicatorBlinkOn: boolean;
  stalled: boolean;
  engineOn: boolean;
  x: number;
  z: number;
  yaw: number;
  currentLandmark: string;
  nextLandmark: string;
  nextLandmarkDist: number;
  cameraMode: CameraMode;
  weather: WeatherMode;
  transmission: TransmissionMode;
  signalWarning: boolean;
  activeMission: ActiveMissionState | null;
  trafficPositions: Array<{ x: number; z: number; kind: string }>;
  speedBreakerBump: number;
  collisionFlash: number;
  wrongGearWarning: boolean;
  timeOfDayHour: number;
  fpsLow?: boolean;
}

export interface VehicleInputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  clutch: number; // 0..1 (1 = disengaged)
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
}

export const PAINT_SWATCHES: PaintSwatch[] = [
  { id: 'pearl_white', name: 'Pearl White', hex: '#eceef1', metalness: 0.22, roughness: 0.24 },
  { id: 'napoli_black', name: 'Napoli Black', hex: '#0f1216', metalness: 0.72, roughness: 0.14 },
  { id: 'molten_red', name: 'Red Rage', hex: '#991b22', metalness: 0.52, roughness: 0.2 },
  { id: 'galaxy_grey', name: 'Galaxy Grey', hex: '#48505a', metalness: 0.68, roughness: 0.21 },
  { id: 'desert_sand', name: 'Dsat Silver', hex: '#aeb5be', metalness: 0.72, roughness: 0.22 },
  { id: 'forest_green', name: 'Forest Green', hex: '#1c4734', metalness: 0.48, roughness: 0.24 },
];

export const WHEEL_STYLES: Array<{ id: WheelStyle; name: string; hex: string; price: number }> = [
  { id: 'silver', name: 'Diamond Cut', hex: '#d3d9e0', price: 0 },
  { id: 'black', name: 'Gloss Black', hex: '#181c22', price: 1200 },
  { id: 'bronze', name: 'Bronze Alloy', hex: '#9e7442', price: 2000 },
];

export const VEHICLE_SPECS: Record<VehicleId, VehicleSpec> = {
  hatchback: {
    id: 'hatchback',
    name: 'Swift City Hatch',
    category: 'Hatchback',
    description: 'Agile petrol city hatchback ideal for Nayaganj lanes and quick parking missions.',
    price: 0,
    maxSpeedKmh: 175,
    engineTorque: 1.28,
    brakeForce: 1.22,
    massKg: 1880,
    steerSpeed: 5.2,
    maxSteerAngle: 0.64,
    wheelRadius: 0.34,
    wheelBase: 2.45,
    trackWidth: 1.54,
    bodyLength: 3.84,
    bodyWidth: 1.72,
    bodyHeight: 1.52,
    suspensionStiffness: 1.15,
    // 6-speed high-pace Scorpio mHawk gearbox: 1st 40, 2nd 70, 3rd 100, 4th 130, 5th 156, 6th 175 km/h
    gearRatios: [-3.85, 0, 4.12, 2.36, 1.65, 1.27, 1.03, 0.81],
    gearMaxSpeedsKmh: [36, 0, 40, 70, 100, 130, 156, 175],
    gearShiftUpKmh: [0, 38, 67, 96, 126, 150, 999],
    gearShiftDownKmh: [0, 0, 30, 56, 85, 114, 136],
    finalDriveRatio: 4.05,
    redlineRpm: 4400,
    idleRpm: 800,
    cockpitOffset: [0.36, 1.16, 0.12],
  },
  auto: {
    id: 'auto',
    name: 'Kanpur Auto CNG',
    category: 'Auto Rickshaw',
    description: 'Iconic three-wheeler CNG auto. Tight turning radius for crowded bazaar streets.',
    price: 2500,
    maxSpeedKmh: 78,
    engineTorque: 0.56,
    brakeForce: 0.9,
    massKg: 420,
    steerSpeed: 6.5,
    maxSteerAngle: 0.78,
    wheelRadius: 0.25,
    wheelBase: 2.0,
    trackWidth: 1.18,
    bodyLength: 2.65,
    bodyWidth: 1.32,
    bodyHeight: 1.72,
    suspensionStiffness: 0.9,
    gearRatios: [-3.8, 0, 4.1, 2.45, 1.55, 1.05, 0.82],
    redlineRpm: 5500,
    idleRpm: 1000,
    cockpitOffset: [0.0, 1.24, 0.18],
  },
};

export const UPGRADE_COST = [0, 1500, 3000, 5000];

// Kanpur City Road Network Coordinates (meters)
// Roads lie along X = ROAD_LINES and Z = ROAD_LINES.
// Central avenue is X=0 (GT/Mall Road) and Z=0 (Kalpi Road).
export const ROAD_LINES = [-260, -130, 0, 130, 260];
export const ROAD_WIDTH = 22; // Total asphalt width (wide Indian divided corridor)
export const MAIN_ROAD_WIDTH = 26; // Kalpi Road (Z=0) and Mall Road (X=0)
export const WORLD_HALF_SIZE = 390;

export function getRoadWidthAt(coord: number): number {
  return coord === 0 ? MAIN_ROAD_WIDTH : ROAD_WIDTH;
}

export const KANPUR_LANDMARKS: LandmarkDef[] = [
  {
    id: 'bada_chauraha',
    name: 'Bada Chauraha',
    hindiSub: 'बड़ा चौराहा',
    x: 0,
    z: 0,
    radius: 36,
    description: 'Central heritage roundabout connecting Mall Road & Kalpi Road.',
    color: '#f59e0b',
  },
  {
    id: 'kalpi_road',
    name: 'Kalpi Road',
    hindiSub: 'कालपी रोड',
    x: -195,
    z: 0,
    radius: 42,
    description: 'Wide 4-lane industrial and arterial corridor entering western Kanpur.',
    color: '#38bdf8',
  },
  {
    id: 'ghantaghar',
    name: 'Ghantaghar',
    hindiSub: 'घंटाघर',
    x: 130,
    z: 0,
    radius: 32,
    description: 'Historic red-brick Victorian clock tower and busy commercial square.',
    color: '#ef4444',
  },
  {
    id: 'nayaganj',
    name: 'Nayaganj',
    hindiSub: 'नयागंज',
    x: 260,
    z: 0,
    radius: 34,
    description: 'Bustling wholesale bazaar lined with shops and auto rickshaws.',
    color: '#fb923c',
  },
  {
    id: 'pared_chauraha',
    name: 'Pared Chauraha',
    hindiSub: 'परेड चौराहा',
    x: 0,
    z: -130,
    radius: 32,
    description: 'Lively market intersection famous for local trade and eateries.',
    color: '#eab308',
  },
  {
    id: 'naveen_market',
    name: 'Naveen Market',
    hindiSub: 'नवीन मार्केट',
    x: 130,
    z: -130,
    radius: 34,
    description: 'Twin-wing pillared shopping arcade in the heart of Kanpur.',
    color: '#a855f7',
  },
  {
    id: 'z_square',
    name: 'Z Square Mall',
    hindiSub: 'ज़ेड स्क्वायर मॉल',
    x: 0,
    z: 130,
    radius: 38,
    description: 'Modern glass-facade shopping mall with grand forecourt parking.',
    color: '#06b6d4',
  },
  {
    id: 'iit_kanpur',
    name: 'IIT Kanpur',
    hindiSub: 'आईआईटी कानपुर',
    x: -260,
    z: -130,
    radius: 42,
    description: 'Iconic academic campus gateway along the green northern boulevard.',
    color: '#10b981',
  },
  {
    id: 'jk_temple',
    name: 'JK Temple',
    hindiSub: 'जे.के. मंदिर',
    x: -130,
    z: 130,
    radius: 40,
    description: 'White marble Radhakrishna temple with spires and reflecting pool.',
    color: '#f8fafc',
  },
];

export const WEATHER_OPTIONS: Array<{ id: WeatherMode; label: string; desc: string }> = [
  { id: 'day', label: 'Day', desc: 'Clear Kanpur morning' },
  { id: 'sunset', label: 'Evening', desc: 'Golden hour warmth' },
  { id: 'night', label: 'Night', desc: 'Headlights & streetlamps' },
  { id: 'rain', label: 'Monsoon', desc: 'Wet asphalt & wipers' },
  { id: 'fog', label: 'Fog', desc: 'Dense UP winter mist' },
];
