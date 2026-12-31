import { useEffect, useState } from 'react';
import {
  Box,
  Wrench,
  Volume2,
  VolumeX,
  Gamepad2,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { loadSave, writeSave } from './game/storage';
import {
  VEHICLE_SPECS,
  UPGRADE_COST,
  type PlayerSave,
  type UpgradeState,
  type VehicleId,
  type WheelStyle,
} from './game/types';
import { GarageModal } from './components/GarageModal';
import { RealKanpur3DDrive } from './components/RealKanpur3DDrive';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { setScorpioAudioEnabled } from './game/kanpur3d/ScorpioDieselAudio';

type ActiveScreen = 'home' | 'kanpur3d';

export default function App() {
  const [save, setSave] = useState<PlayerSave>(() => loadSave());
  const [screen, setScreen] = useState<ActiveScreen>('home');
  const [garageOpen, setGarageOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, []);

  useEffect(() => {
    if (screen === 'home') {
      setScorpioAudioEnabled(false);
    }
  }, [screen]);

  const handleToggleFullscreen = () => {
    try {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.();
      } else {
        void document.exitFullscreen?.();
      }
    } catch {
      // Fullscreen unavailable in restricted iframe contexts
    }
  };

  const persistSave = (updater: (prev: PlayerSave) => PlayerSave) => {
    setSave((prev) => {
      const next = updater(prev);
      writeSave(next);
      return next;
    });
  };

  const handleSelectVehicle = (id: VehicleId) => {
    persistSave((prev) => ({ ...prev, selectedVehicle: id }));
  };

  const handleBuyVehicle = (id: VehicleId) => {
    const price = VEHICLE_SPECS[id].price;
    if (save.rupees < price) return;
    persistSave((prev) => ({
      ...prev,
      rupees: prev.rupees - price,
      unlockedVehicles: prev.unlockedVehicles.includes(id)
        ? prev.unlockedVehicles
        : [...prev.unlockedVehicles, id],
      selectedVehicle: id,
    }));
  };

  const handleSelectPaint = (paintId: string) => {
    persistSave((prev) => ({
      ...prev,
      paintByVehicle: { ...prev.paintByVehicle, [prev.selectedVehicle]: paintId },
    }));
  };

  const handleSelectWheels = (style: WheelStyle) => {
    persistSave((prev) => ({ ...prev, wheelStyle: style }));
  };

  const handleBuyUpgrade = (part: keyof UpgradeState) => {
    const vid = save.selectedVehicle;
    const lvl = save.upgrades[vid][part];
    if (lvl >= 3) return;
    const cost = UPGRADE_COST[lvl + 1];
    if (save.rupees < cost) return;
    persistSave((prev) => ({
      ...prev,
      rupees: prev.rupees - cost,
      upgrades: {
        ...prev.upgrades,
        [vid]: { ...prev.upgrades[vid], [part]: lvl + 1 },
      },
    }));
  };

  const handleEarnRupees = (amount: number, missionId?: string) => {
    persistSave((prev) => ({
      ...prev,
      rupees: prev.rupees + amount,
      completedMissions:
        missionId && !prev.completedMissions.includes(missionId)
          ? [...prev.completedMissions, missionId]
          : prev.completedMissions,
    }));
  };

  const handleSpendRupees = (amount: number) => {
    persistSave((prev) => ({
      ...prev,
      rupees: Math.max(0, prev.rupees - amount),
    }));
  };

  const handleToggleMute = () => {
    persistSave((prev) => ({ ...prev, muted: !prev.muted }));
  };

  const handleChangeVolume = (volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    persistSave((prev) => ({ ...prev, volume: clamped, muted: clamped <= 0.01 ? true : false }));
  };

  const handleToggleTouch = () => {
    persistSave((prev) => ({ ...prev, showTouchControls: !prev.showTouchControls }));
  };

  const handleToggleTransmission = () => {
    persistSave((prev) => ({
      ...prev,
      transmission: prev.transmission === 'manual' ? 'auto' : 'manual',
    }));
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0c0f14]">
      {/* Home Screen over photorealistic Kanpur dusk hero photography — zero 3D city drive, zero quota burned on load */}
      {screen === 'home' && (
        <div className="fixed inset-0 flex flex-col justify-between">
          <img
            src="/src/assets/images/kanpur_hero_bg_1798317736165.jpg"
            alt="Kanpur evening road with white SUV"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#080b10]/92 via-[#080b10]/28 to-[#080b10]/68" />

          {/* Top Bar */}
          <div className="relative z-10 flex items-center justify-between px-6 py-4">
            <div className="font-mono-num text-sm font-semibold text-amber-300 px-3 py-1.5 rounded-lg bg-[#0c0f14]/80 border border-white/14">
              ₹{save.rupees.toLocaleString('en-IN')}
            </div>

            <div className="flex items-center gap-2">
              <PWAInstallButton />
              <button
                type="button"
                onClick={handleToggleFullscreen}
                title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#0c0f14]/80 border border-white/14 text-slate-200 hover:bg-[#1a2230]"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleToggleTouch}
                title="Toggle Touchscreen Controls"
                className={`flex items-center justify-center w-9 h-9 rounded-lg border ${
                  save.showTouchControls
                    ? 'bg-amber-500/25 border-amber-400/60 text-amber-300'
                    : 'bg-[#0c0f14]/80 border-white/14 text-slate-200 hover:bg-[#1a2230]'
                }`}
              >
                <Gamepad2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                title={save.muted ? 'Unmute Audio' : 'Mute Audio'}
                className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#0c0f14]/80 border border-white/14 text-slate-200 hover:bg-[#1a2230]"
              >
                {save.muted ? (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                )}
              </button>
            </div>
          </div>

          {/* Title + Primary Actions */}
          <div className="relative z-10 flex flex-col items-center text-center px-6 pb-12 gap-5">
            <div>
              <h1 className="font-display font-bold text-5xl sm:text-7xl tracking-tight text-white drop-shadow-xl">
                Bharat Drive Simulator
              </h1>
              <p className="text-sm sm:text-base text-slate-200 mt-1.5 tracking-wide drop-shadow">
                Kanpur, Uttar Pradesh · Real Kanpur 3D
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setGarageOpen(false);
                  setScreen('kanpur3d');
                }}
                className="flex items-center gap-2.5 px-8 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-2xl tracking-wide shadow-2xl transition-colors whitespace-nowrap"
              >
                <Box className="w-6 h-6" />
                Real Kanpur 3D Drive
              </button>

              <button
                type="button"
                onClick={() => setGarageOpen(true)}
                className="flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#0e1218]/92 hover:bg-[#1a2230] border border-white/18 text-white font-display font-bold text-xl tracking-wide shadow-2xl transition-colors whitespace-nowrap"
              >
                <Wrench className="w-5 h-5 text-amber-400" />
                Garage
              </button>
            </div>

            <div className="text-xs text-slate-300 max-w-xl leading-relaxed">
              W/S Throttle & Brake · A/D Steer · Q/E Gears · Shift Clutch · Space Handbrake · H Lights · Z/X Indicators · F Horn
            </div>
          </div>
        </div>
      )}

      {/* Garage Customization Modal (paint, wheels & engine/brake upgrades) */}
      {garageOpen && (
        <GarageModal
          save={save}
          onClose={() => setGarageOpen(false)}
          onSelectVehicle={handleSelectVehicle}
          onBuyVehicle={handleBuyVehicle}
          onSelectPaint={handleSelectPaint}
          onSelectWheels={handleSelectWheels}
          onBuyUpgrade={handleBuyUpgrade}
          onRotateView={() => {}}
        />
      )}

      {/* Clean OSM-Reconstructed Real Kanpur 3D Drive Mode */}
      {screen === 'kanpur3d' && (
        <RealKanpur3DDrive
          save={save}
          initialLandmarkId="bada_chauraha"
          onClose={() => setScreen('home')}
          onEarnRupees={handleEarnRupees}
          onSpendRupees={handleSpendRupees}
          onToggleMute={handleToggleMute}
          onChangeVolume={handleChangeVolume}
          onToggleTransmission={handleToggleTransmission}
          onToggleTouch={handleToggleTouch}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
