import React from 'react';
import { X, Check, RotateCw } from 'lucide-react';
import {
  PAINT_SWATCHES,
  UPGRADE_COST,
  VEHICLE_SPECS,
  WHEEL_STYLES,
  type PlayerSave,
  type UpgradeState,
  type VehicleId,
  type WheelStyle,
} from '../game/types';

interface GarageModalProps {
  save: PlayerSave;
  onClose: () => void;
  onSelectVehicle: (id: VehicleId) => void;
  onBuyVehicle: (id: VehicleId) => void;
  onSelectPaint: (paintId: string) => void;
  onSelectWheels: (style: WheelStyle) => void;
  onBuyUpgrade: (part: keyof UpgradeState) => void;
  onRotateView: () => void;
}

export const GarageModal: React.FC<GarageModalProps> = ({
  save,
  onClose,
  onSelectVehicle,
  onBuyVehicle,
  onSelectPaint,
  onSelectWheels,
  onBuyUpgrade,
  onRotateView,
}) => {
  const activeSpec = VEHICLE_SPECS[save.selectedVehicle];
  const activePaint = save.paintByVehicle[save.selectedVehicle];
  const activeUpgrades = save.upgrades[save.selectedVehicle];

  const vehicleOrder: VehicleId[] = ['hatchback', 'hatchback', 'auto'];

  return (
    <div className="fixed inset-y-4 right-4 w-[340px] max-w-[92vw] z-40 flex flex-col bg-[#0e1218]/94 border border-white/14 rounded-xl shadow-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-wide text-white leading-none">
            Garage
          </h2>
          <p className="text-xs text-amber-300 font-mono-num mt-0.5">
            Balance: ₹{save.rupees.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-300 hover:text-white"
            aria-label="Close Garage"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-5">
        {/* Vehicles */}
        <section>
          <h3 className="text-xs font-semibold text-slate-400 tracking-wide mb-2">
            Vehicles
          </h3>
          <div className="space-y-2">
            {vehicleOrder.map((vid) => {
              const v = VEHICLE_SPECS[vid];
              const owned = save.unlockedVehicles.includes(vid);
              const selected = save.selectedVehicle === vid;
              const canAfford = save.rupees >= v.price;
              return (
                <div
                  key={vid}
                  className={`p-3 rounded-lg border transition-colors ${
                    selected
                      ? 'bg-amber-500/12 border-amber-400/60'
                      : 'bg-white/[0.04] border-white/10'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-white">{v.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {v.category} · {v.maxSpeedKmh} km/h · {v.massKg} kg
                      </div>
                    </div>
                    {owned ? (
                      <button
                        type="button"
                        onClick={() => onSelectVehicle(vid)}
                        className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                          selected
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'bg-white/10 text-white hover:bg-white/20'
                        }`}
                      >
                        {selected ? 'Active' : 'Drive'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => onBuyVehicle(vid)}
                        className={`px-2.5 py-1 rounded text-xs font-mono-num font-semibold whitespace-nowrap ${
                          canAfford
                            ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                            : 'bg-white/5 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        ₹{v.price.toLocaleString('en-IN')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Paint Customization */}
        <section>
          <h3 className="text-xs font-semibold text-slate-400 tracking-wide mb-2">
            Paint Finish · {activeSpec.name}
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {PAINT_SWATCHES.map((sw) => {
              const active = activePaint === sw.id;
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => onSelectPaint(sw.id)}
                  className={`flex items-center gap-2 p-2 rounded-lg border text-left transition-colors ${
                    active ? 'border-amber-400 bg-white/10' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.08]'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-white/25 shrink-0 flex items-center justify-center"
                    style={{ backgroundColor: sw.hex }}
                  >
                    {active && <Check className="w-2.5 h-2.5 text-amber-400 drop-shadow" />}
                  </span>
                  <span className="text-[11px] text-slate-200 truncate">{sw.name.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Wheel Alloy Style */}
        <section>
          <h3 className="text-xs font-semibold text-slate-400 tracking-wide mb-2">
            Alloy Wheels
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {WHEEL_STYLES.map((w) => {
              const active = save.wheelStyle === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSelectWheels(w.id)}
                  className={`px-2 py-2 rounded-lg border text-xs font-medium transition-colors ${
                    active
                      ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                  }`}
                >
                  {w.name.split(' ')[1] || w.name}
                </button>
              );
            })}
          </div>
        </section>

        {/* Performance Upgrades */}
        <section>
          <h3 className="text-xs font-semibold text-slate-400 tracking-wide mb-2">
            Performance Upgrades
          </h3>
          <div className="space-y-2.5">
            {(
              [
                ['engine', 'Engine Tune', 'Higher torque & top speed'],
                ['brakes', 'Brake Kit', 'Shorter stopping distance'],
                ['suspension', 'Suspension', 'Tighter cornering & bump control'],
              ] as Array<[keyof UpgradeState, string, string]>
            ).map(([part, title, desc]) => {
              const lvl = activeUpgrades[part];
              const isMax = lvl >= 3;
              const nextCost = isMax ? 0 : UPGRADE_COST[lvl + 1];
              const canAfford = save.rupees >= nextCost;
              return (
                <div key={part} className="p-2.5 rounded-lg bg-white/[0.04] border border-white/10">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-white">{title}</div>
                      <div className="text-[11px] text-slate-400">{desc}</div>
                    </div>
                    <button
                      type="button"
                      disabled={isMax || !canAfford}
                      onClick={() => onBuyUpgrade(part)}
                      className={`px-2.5 py-1 rounded text-xs font-mono-num font-semibold whitespace-nowrap ${
                        isMax
                          ? 'bg-white/10 text-emerald-300 cursor-default'
                          : canAfford
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : 'bg-white/5 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {isMax ? 'Max' : `₹${nextCost}`}
                    </button>
                  </div>
                  <div className="flex gap-1 mt-2">
                    {[1, 2, 3].map((step) => (
                      <div
                        key={step}
                        className={`h-1.5 flex-1 rounded-sm ${
                          lvl >= step ? 'bg-amber-400' : 'bg-white/12'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
