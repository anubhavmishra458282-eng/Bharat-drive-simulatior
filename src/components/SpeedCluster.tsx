import React from 'react';
import { Fuel, Lightbulb, ArrowLeft, ArrowRight } from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface SpeedClusterProps {
  hud: HudSnapshot;
  onToggleTransmission: () => void;
  onShiftGear: (delta: number) => void;
  onToggleHandbrake: () => void;
  onToggleHeadlights: () => void;
  onToggleIndicator: (side: 'left' | 'right' | 'hazard') => void;
}

export const SpeedCluster: React.FC<SpeedClusterProps> = ({
  hud,
  onToggleTransmission,
  onShiftGear,
  onToggleHandbrake,
  onToggleHeadlights,
  onToggleIndicator,
}) => {
  const speedInt = Math.round(hud.speedKmh);
  const rpmFrac = Math.min(1, hud.rpm / Math.max(1000, hud.redlineRpm));
  const gearLabel = hud.gear === -1 ? 'R' : hud.gear === 0 ? 'N' : `${hud.gear}`;
  const gearColor =
    hud.gear === -1 ? 'text-red-400' : hud.gear === 0 ? 'text-emerald-400' : 'text-amber-400';

  // SVG arc math for tachometer
  const r = 42;
  const circ = Math.PI * r; // half circle
  const rpmOffset = circ * (1 - rpmFrac);
  const isRedline = rpmFrac > 0.84;

  const leftOn = (hud.leftIndicator || hud.hazard) && hud.indicatorBlinkOn;
  const rightOn = (hud.rightIndicator || hud.hazard) && hud.indicatorBlinkOn;

  return (
    <div className="flex items-end gap-3 bg-[#0c0f14]/90 border border-white/12 rounded-xl px-4 py-2.5 shadow-2xl pointer-events-auto">
      {/* Left compact controls: Indicators & Lights */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleIndicator('left')}
            title="Left Indicator (Z)"
            className={`w-7 h-7 flex items-center justify-center rounded border text-xs transition-colors ${
              leftOn
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onToggleIndicator('right')}
            title="Right Indicator (X)"
            className={`w-7 h-7 flex items-center justify-center rounded border text-xs transition-colors ${
              rightOn
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleHeadlights}
            title="Headlights (H)"
            className={`w-7 h-7 flex items-center justify-center rounded border text-xs transition-colors ${
              hud.headlights
                ? 'bg-sky-500/25 border-sky-400 text-sky-300'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleHandbrake}
            title="Handbrake (B / Space)"
            className={`w-7 h-7 flex items-center justify-center rounded border font-display font-bold text-xs transition-colors ${
              hud.handbrake
                ? 'bg-red-500/25 border-red-400 text-red-300'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            P
          </button>
        </div>
      </div>

      {/* Center: Speed + RPM Semi-circle Arc */}
      <div className="relative flex flex-col items-center w-[112px]">
        <svg viewBox="0 0 100 58" className="w-[104px] h-[56px] overflow-visible">
          <path
            d="M 8 52 A 42 42 0 0 1 92 52"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M 8 52 A 42 42 0 0 1 92 52"
            fill="none"
            stroke={isRedline ? '#ef4444' : '#f59e0b'}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={rpmOffset}
          />
        </svg>
        <div className="absolute bottom-0 flex flex-col items-center leading-none">
          <span className="font-display font-bold text-[38px] text-white tracking-tight font-mono-num">
            {speedInt}
          </span>
          <span className="text-[10px] tracking-widest text-slate-400">
            km/h · {(hud.rpm / 1000).toFixed(1)}k
          </span>
        </div>
      </div>

      {/* Right: Gear + Transmission + Fuel */}
      <div className="flex flex-col items-center justify-between gap-1 min-w-[66px]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onShiftGear(-1)}
            title="Gear Down (Q)"
            className="w-5 h-7 rounded bg-white/8 hover:bg-white/16 border border-white/10 text-slate-200 text-xs font-bold"
          >
            −
          </button>
          <div className={`w-9 h-9 flex items-center justify-center rounded-lg bg-[#161c26] border border-white/15 font-display font-bold text-2xl ${gearColor}`}>
            {gearLabel}
          </div>
          <button
            type="button"
            onClick={() => onShiftGear(1)}
            title="Gear Up (E)"
            className="w-5 h-7 rounded bg-white/8 hover:bg-white/16 border border-white/10 text-slate-200 text-xs font-bold"
          >
            +
          </button>
        </div>
        <button
          type="button"
          onClick={onToggleTransmission}
          title="Switch Manual/Auto Transmission (T)"
          className="text-[10px] font-medium px-2 py-0.5 rounded bg-white/8 hover:bg-white/15 border border-white/10 text-amber-300 tracking-wide whitespace-nowrap"
        >
          {hud.transmission === 'manual' ? 'Manual' : 'Auto'}
        </button>
        <div className="flex items-center gap-1 w-full">
          <Fuel className={`w-3 h-3 shrink-0 ${hud.fuel < 20 ? 'text-red-400' : 'text-sky-400'}`} />
          <div className="flex-1 h-1.5 bg-white/12 rounded overflow-hidden">
            <div
              className={`h-full ${hud.fuel < 20 ? 'bg-red-400' : 'bg-sky-400'}`}
              style={{ width: `${Math.max(4, Math.min(100, hud.fuel))}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
