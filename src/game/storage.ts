import type { VehicleId } from './types';
const NAPOLI_BLACK_FLAG = 'bharat_drive_napoli_black_v1';
import type { PlayerSave } from './types';

const STORAGE_KEY = 'bharat_drive_sim_save_v1';

export function getDefaultSave(): PlayerSave {
  return {
    rupees: 3500,
    selectedVehicle: 'hatchback',
    unlockedVehicles: ['hatchback'],
    paintByVehicle: {
      hatchback: 'molten_red',
      auto: 'forest_green',
    },
    wheelStyle: 'silver',
    upgrades: {
      hatchback: { engine: 0, brakes: 0, suspension: 0 },
      auto: { engine: 0, brakes: 0, suspension: 0 },
    },
    completedMissions: [],
    bestTimes: {},
    transmission: 'auto',
    showTouchControls:
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 820),
    muted: false,
    volume: 0.85,
  };
}

export function loadSave(): PlayerSave {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      try {
        localStorage.setItem(NAPOLI_BLACK_FLAG, '1');
      } catch {
        // ignore storage flag errors
      }
      return getDefaultSave();
    }
    const parsed = JSON.parse(raw) as Partial<PlayerSave>;
    const defaults = getDefaultSave();
    const merged: PlayerSave = {
      ...defaults,
      ...parsed,
      paintByVehicle: { ...defaults.paintByVehicle, ...(parsed.paintByVehicle || {}) },
      upgrades: {
        hatchback: { ...defaults.upgrades.hatchback, ...(parsed.upgrades?.hatchback || {}) },
        auto: { ...defaults.upgrades.auto, ...(parsed.upgrades?.auto || {}) },
      },
      unlockedVehicles:
        Array.isArray(parsed.unlockedVehicles) && parsed.unlockedVehicles.length > 0
          ? parsed.unlockedVehicles
          : defaults.unlockedVehicles,
      completedMissions: Array.isArray(parsed.completedMissions) ? parsed.completedMissions : [],
      bestTimes: parsed.bestTimes || {},
      volume:
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.max(0, Math.min(1, parsed.volume))
          : defaults.volume,
    };
        if ((merged.selectedVehicle as string) === 'hatchback' || !merged.upgrades[merged.selectedVehicle]) {
    merged.selectedVehicle = 'hatchback';
  }
  merged.unlockedVehicles = Array.from(new Set([
    'hatchback',
    ...merged.unlockedVehicles.filter((v) => (v as string) !== 'hatchback'),
  ])) as VehicleId[];
  if ((merged.selectedVehicle as string) === 'hatchback' || !merged.upgrades[merged.selectedVehicle]) {
    merged.selectedVehicle = 'hatchback';
  }
  merged.unlockedVehicles = Array.from(new Set([
    'hatchback',
    ...merged.unlockedVehicles.filter((v) => (v as string) !== 'hatchback'),
  ])) as VehicleId[];
  return merged;
  } catch {
    return getDefaultSave();
  }
}

export function writeSave(save: PlayerSave): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage quota failures
  }
}
