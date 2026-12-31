import React from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Lightbulb,
  Megaphone,
  Power,
  Siren,
} from 'lucide-react';

export type HeadlightMode = 0 | 1 | 2; // 0 = OFF, 1 = LOW, 2 = HIGH

export interface CarControlDockProps {
  headlightMode: HeadlightMode;
  leftIndicator: boolean;
  rightIndicator: boolean;
  hazard: boolean;
  blinkOn: boolean;
  wipersOn: boolean;
  handbrake: boolean;
  engineOn: boolean;
  stalled?: boolean;
  gear: number; // -1 = R, 0 = N, 1..6
  onCycleHeadlights: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onToggleHazard: () => void;
  onToggleWipers: () => void;
  onToggleHandbrake: () => void;
  onToggleEngine: () => void;
  onHornChange: (active: boolean) => void;
  hooterActive?: boolean;
  onHooterChange?: (active: boolean) => void;
  onShiftGear: (delta: number) => void;
  bottomOffsetClass?: string;
}

/**
 * Compact unified bottom-right vehicle control dock for Real Kanpur 3D Drive.
 */
export const CarControlDock: React.FC<CarControlDockProps> = ({
  headlightMode,
  leftIndicator,
  rightIndicator,
  hazard,
  blinkOn,
  wipersOn,
  handbrake,
  engineOn,
  stalled = false,
  gear,
  onCycleHeadlights,
  onToggleLeft,
  onToggleRight,
  onToggleHazard,
  onToggleWipers,
  onToggleHandbrake,
  onToggleEngine,
  onHornChange,
  hooterActive = false,
  onHooterChange,
  onShiftGear,
  bottomOffsetClass = 'bottom-3',
}) => {
  const gearLabel = gear === -1 ? 'R' : gear === 0 ? 'N' : `G${gear}`;
  const leftLit = (leftIndicator || hazard) && blinkOn;
  const rightLit = (rightIndicator || hazard) && blinkOn;
  const hazardLit = hazard && blinkOn;

  const btnBase =
    'w-8 h-8 rounded-lg flex items-center justify-center transition-all duration-150 select-none touch-none border';

  const lightBtnClass =
    headlightMode === 2
      ? 'bg-blue-500 border-blue-200 text-white shadow-[0_0_12px_rgba(59,130,246,0.85)]'
      : headlightMode === 1
      ? 'bg-amber-300/90 border-amber-100 text-slate-950 shadow-[0_0_10px_rgba(252,211,77,0.65)]'
      : 'bg-white/8 border-white/10 text-slate-300 hover:bg-white/16';

  const engineBtnClass = stalled
    ? 'bg-amber-500 border-amber-200 text-slate-950 animate-pulse shadow-[0_0_10px_rgba(245,158,11,0.7)]'
    : engineOn
    ? 'bg-emerald-500/85 border-emerald-200/80 text-slate-950 shadow-[0_0_8px_rgba(16,185,129,0.55)]'
    : 'bg-red-950/85 border-red-400/50 text-red-300 hover:bg-red-900/90';

  return (
    <div
      className={`fixed ${bottomOffsetClass} right-3 z-30 flex items-center gap-1.5 px-2 py-1.5 rounded-2xl bg-[#090c12]/82 border border-white/14 shadow-[0_10px_28px_rgba(0,0,0,0.48)] pointer-events-auto`}
    >
      {/* Engine Start / Stop [I] */}
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleEngine();
        }}
        title={stalled ? 'Restart Engine [I / R]' : engineOn ? 'Stop Engine [I]' : 'Start Engine [I]'}
        aria-label="Engine Start/Stop"
        className={`${btnBase} ${engineBtnClass}`}
      >
        <Power className="w-3.5 h-3.5" />
      </button>

      {/* Headlights OFF -> LOW -> HIGH [H] */}
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          onCycleHeadlights();
        }}
        title={
          headlightMode === 2
            ? 'High Beam ON [H]'
            : headlightMode === 1
            ? 'Low Beam ON [H]'
            : 'Headlights OFF [H]'
        }
        aria-label="Headlights Cycle"
        className={`${btnBase} relative ${lightBtnClass}`}
      >
        <Lightbulb className="w-3.5 h-3.5" />
        {headlightMode > 0 && (
          <span
            className={`absolute -top-1 -right-1 px-0.5 rounded text-[7px] font-black leading-tight ${
              headlightMode === 2 ? 'bg-white text-blue-700' : 'bg-slate-900 text-amber-200'
            }`}
          >
            {headlightMode === 2 ? 'H' : 'L'}
          </span>
        )}
      </button>

      <div className="w-px h-5 bg-white/14 mx-0.5" />

      {/* Left Indicator [Z] */}
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleLeft();
        }}
        title="Left Indicator [Z]"
        aria-label="Left Indicator"
        className={`${btnBase} ${
          leftLit
            ? 'bg-amber-400 border-amber-100 text-slate-950 shadow-[0_0_10px_rgba(251,191,36,0.8)]'
            : leftIndicator
            ? 'bg-amber-500/25 border-amber-400/50 text-amber-300'
            : 'bg-white/8 border-white/10 text-slate-300 hover:bg-white/16'
        }`}
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      {/* Hazard [V] */}
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleHazard();
        }}
        title="Hazard Lights [V]"
        aria-label="Hazard Lights"
        className={`${btnBase} ${
          hazardLit
            ? 'bg-red-500 border-red-200 text-white shadow-[0_0_10px_rgba(239,68,68,0.85)]'
            : hazard
            ? 'bg-red-900/60 border-red-400/50 text-red-200'
            : 'bg-white/8 border-white/10 text-slate-300 hover:bg-white/16'
        }`}
      >
        <AlertTriangle className="w-3.5 h-3.5" />
      </button>

      {/* Right Indicator [X] */}
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleRight();
        }}
        title="Right Indicator [X]"
        aria-label="Right Indicator"
        className={`${btnBase} ${
          rightLit
            ? 'bg-amber-400 border-amber-100 text-slate-950 shadow-[0_0_10px_rgba(251,191,36,0.8)]'
            : rightIndicator
            ? 'bg-amber-500/25 border-amber-400/50 text-amber-300'
            : 'bg-white/8 border-white/10 text-slate-300 hover:bg-white/16'
        }`}
      >
        <ChevronRight className="w-4 h-4" />
      </button>

      <div className="w-px h-5 bg-white/14 mx-0.5" />

      {/* Wipers [K] */}
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleWipers();
        }}
        title="Wipers [K]"
        aria-label="Wipers"
        className={`${btnBase} ${
          wipersOn
            ? 'bg-cyan-400 border-cyan-100 text-slate-950 shadow-[0_0_8px_rgba(34,211,238,0.65)]'
            : 'bg-white/8 border-white/10 text-slate-300 hover:bg-white/16'
        }`}
      >
        <CloudRain className="w-3.5 h-3.5" />
      </button>

      {/* Handbrake [Space / B] */}
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleHandbrake();
        }}
        title="Handbrake [Space / B]"
        aria-label="Handbrake"
        className={`${btnBase} text-[11px] font-extrabold ${
          handbrake
            ? 'bg-red-600 border-red-200 text-white shadow-[0_0_10px_rgba(220,38,38,0.8)]'
            : 'bg-white/8 border-white/10 text-slate-200 hover:bg-white/16'
        }`}
      >
        P
      </button>

      {/* Horn Hold [F] */}
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          onHornChange(true);
        }}
        onPointerUp={() => onHornChange(false)}
        onPointerLeave={() => onHornChange(false)}
        onPointerCancel={() => onHornChange(false)}
        title="Horn (Hold) [F]"
        aria-label="Horn"
        className={`${btnBase} bg-white/8 border-white/10 text-amber-300 hover:bg-amber-400/20 active:bg-amber-400 active:text-slate-950`}
      >
        <Megaphone className="w-3.5 h-3.5" />
      </button>

      {/* VIP Hooter Hold [G] */}
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          onHooterChange?.(true);
        }}
        onPointerUp={() => onHooterChange?.(false)}
        onPointerLeave={() => onHooterChange?.(false)}
        onPointerCancel={() => onHooterChange?.(false)}
        title="VIP Hooter (Hold) [G]"
        aria-label="VIP Hooter"
        className={`${btnBase} ${
          hooterActive
            ? 'bg-gradient-to-r from-red-500 to-blue-500 border-white/80 text-white animate-pulse shadow-[0_0_14px_rgba(239,68,68,0.85),0_0_18px_rgba(59,130,246,0.85)]'
            : 'bg-white/8 border-red-400/25 text-red-300 hover:bg-gradient-to-r hover:from-red-500/25 hover:to-blue-500/25 hover:text-white'
        }`}
      >
        <Siren className="w-3.5 h-3.5" />
      </button>

      <div className="w-px h-5 bg-white/14 mx-0.5" />

      {/* Compact Manual Gear Shifter [Q / E] */}
      <div className="flex items-center gap-0.5 bg-white/6 border border-white/10 rounded-lg px-0.5 py-0.5">
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onShiftGear(-1);
          }}
          title="Gear Down [Q]"
          aria-label="Gear Down"
          className="w-6 h-7 rounded-md bg-white/8 hover:bg-white/18 active:bg-amber-400 active:text-slate-950 text-xs font-black text-white"
        >
          -
        </button>
        <span
          className={`w-7 text-center text-[11px] font-mono font-extrabold ${
            gear === -1 ? 'text-red-400' : gear === 0 ? 'text-slate-300' : 'text-amber-300'
          }`}
        >
          {gearLabel}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onShiftGear(1);
          }}
          title="Gear Up [E]"
          aria-label="Gear Up"
          className="w-6 h-7 rounded-md bg-white/8 hover:bg-white/18 active:bg-amber-400 active:text-slate-950 text-xs font-black text-white"
        >
          +
        </button>
      </div>
    </div>
  );
};
