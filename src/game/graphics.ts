export type PlatformKind = 'pc' | 'android';

export type PCQualityId = 'low' | 'medium' | 'high' | 'ultra';
export type AndroidQualityId = 'battery' | 'low' | 'medium' | 'high';
export type GraphicsQualityId = PCQualityId | AndroidQualityId;

export interface GraphicsPresetConfig {
  id: GraphicsQualityId;
  label: string;
  desc: string;
  maxPixelRatio: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: 512 | 1024 | 2048;
  shadowRadius: number;
  envIntensityScale: number;
  exhaustPuffs: number;
  rainDrops: number;
  /** 0 = uncapped 60+ fps, 33 = ~30 fps cap for Battery Saver */
  frameIntervalMs: number;
  allowMotionBlur: boolean;
  headlightBeams: boolean;
  hudIntervalMs: number;
}

export const PC_PRESETS: Record<PCQualityId, GraphicsPresetConfig> = {
  low: {
    id: 'low',
    label: 'Low',
    desc: 'Best FPS on older PCs',
    maxPixelRatio: 1.0,
    antialias: false,
    shadows: false,
    shadowMapSize: 512,
    shadowRadius: 2,
    envIntensityScale: 0.72,
    exhaustPuffs: 0,
    rainDrops: 45,
    frameIntervalMs: 0,
    allowMotionBlur: false,
    headlightBeams: false,
    hudIntervalMs: 85,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    desc: 'Balanced for 8 GB / iGPU',
    maxPixelRatio: 1.25,
    antialias: true,
    shadows: true,
    shadowMapSize: 512,
    shadowRadius: 3.5,
    envIntensityScale: 0.9,
    exhaustPuffs: 6,
    rainDrops: 85,
    frameIntervalMs: 0,
    allowMotionBlur: false,
    headlightBeams: true,
    hudIntervalMs: 65,
  },
  high: {
    id: 'high',
    label: 'High',
    desc: 'Crisp PBR & soft shadows',
    maxPixelRatio: 1.75,
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    shadowRadius: 4.5,
    envIntensityScale: 1.05,
    exhaustPuffs: 10,
    rainDrops: 120,
    frameIntervalMs: 0,
    allowMotionBlur: true,
    headlightBeams: true,
    hudIntervalMs: 55,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    desc: 'Max sharpness & 2K shadows',
    maxPixelRatio: 2.0,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    shadowRadius: 5.5,
    envIntensityScale: 1.18,
    exhaustPuffs: 12,
    rainDrops: 165,
    frameIntervalMs: 0,
    allowMotionBlur: true,
    headlightBeams: true,
    hudIntervalMs: 45,
  },
};

export const ANDROID_PRESETS: Record<AndroidQualityId, GraphicsPresetConfig> = {
  battery: {
    id: 'battery',
    label: 'Battery Saver',
    desc: '30 FPS cap · cool & light',
    maxPixelRatio: 0.85,
    antialias: false,
    shadows: false,
    shadowMapSize: 512,
    shadowRadius: 2,
    envIntensityScale: 0.65,
    exhaustPuffs: 0,
    rainDrops: 35,
    frameIntervalMs: 33,
    allowMotionBlur: false,
    headlightBeams: false,
    hudIntervalMs: 110,
  },
  low: {
    id: 'low',
    label: 'Low',
    desc: 'Smooth on budget phones',
    maxPixelRatio: 1.0,
    antialias: false,
    shadows: false,
    shadowMapSize: 512,
    shadowRadius: 2.5,
    envIntensityScale: 0.78,
    exhaustPuffs: 0,
    rainDrops: 50,
    frameIntervalMs: 0,
    allowMotionBlur: false,
    headlightBeams: false,
    hudIntervalMs: 85,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    desc: 'Clear visuals & steady FPS',
    maxPixelRatio: 1.25,
    antialias: true,
    shadows: true,
    shadowMapSize: 512,
    shadowRadius: 3.5,
    envIntensityScale: 0.92,
    exhaustPuffs: 6,
    rainDrops: 80,
    frameIntervalMs: 0,
    allowMotionBlur: false,
    headlightBeams: true,
    hudIntervalMs: 70,
  },
  high: {
    id: 'high',
    label: 'High',
    desc: 'Best look on flagship phones',
    maxPixelRatio: 1.5,
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    shadowRadius: 4.5,
    envIntensityScale: 1.05,
    exhaustPuffs: 8,
    rainDrops: 110,
    frameIntervalMs: 0,
    allowMotionBlur: true,
    headlightBeams: true,
    hudIntervalMs: 60,
  },
};

export function detectPlatform(): PlatformKind {
  if (typeof navigator === 'undefined') return 'pc';
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return 'android';
  if (typeof window !== 'undefined' && window.innerWidth < 768 && navigator.maxTouchPoints > 0) {
    return 'android';
  }
  return 'pc';
}

export function getPresetList(platform: PlatformKind): GraphicsPresetConfig[] {
  return platform === 'android'
    ? [ANDROID_PRESETS.battery, ANDROID_PRESETS.low, ANDROID_PRESETS.medium, ANDROID_PRESETS.high]
    : [PC_PRESETS.low, PC_PRESETS.medium, PC_PRESETS.high, PC_PRESETS.ultra];
}

export function getPresetConfig(
  platform: PlatformKind,
  id: GraphicsQualityId
): GraphicsPresetConfig {
  if (platform === 'android') {
    return ANDROID_PRESETS[id as AndroidQualityId] || ANDROID_PRESETS.low;
  }
  return PC_PRESETS[id as PCQualityId] || PC_PRESETS.low;
}

const GRAPHICS_STORAGE_KEY = 'bharat_drive_graphics_v1';

export interface GraphicsSettingsState {
  platform: PlatformKind;
  quality: GraphicsQualityId;
  motionBlur: boolean;
}

export function getDefaultGraphicsState(): GraphicsSettingsState {
  const platform = detectPlatform();
  // Stage C target default: LOW for Lenovo IdeaPad 1 (8 GB RAM, integrated AMD graphics) & Android
  const quality: GraphicsQualityId = 'low';
  return {
    platform,
    quality,
    motionBlur: false, // keep roads crisp by default
  };
}

export function loadGraphicsSettings(): GraphicsSettingsState {
  const def = getDefaultGraphicsState();
  try {
    const raw = window.localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<GraphicsSettingsState>;
    const validIds =
      def.platform === 'android' ? Object.keys(ANDROID_PRESETS) : Object.keys(PC_PRESETS);
    const quality =
      parsed.quality && validIds.includes(parsed.quality)
        ? (parsed.quality as GraphicsQualityId)
        : def.quality;
    return {
      platform: def.platform,
      quality,
      motionBlur: typeof parsed.motionBlur === 'boolean' ? parsed.motionBlur : false,
    };
  } catch {
    return def;
  }
}

export function saveGraphicsSettings(state: GraphicsSettingsState): void {
  try {
    window.localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}
