import React from 'react';
import { ChevronLeft, ChevronRight, Volume2 } from 'lucide-react';
import type { TransmissionMode, VehicleInputState } from '../game/types';

interface TouchControlsProps {
  transmission: TransmissionMode;
  steerAngle: number;
  handbrake: boolean;
  onInputChange: (partial: Partial<VehicleInputState>) => void;
  onHorn: (active: boolean) => void;
  onShiftGear: (delta: number) => void;
  onToggleHandbrake: () => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  transmission,
  handbrake,
  onInputChange,
  onHorn,
  onShiftGear,
  onToggleHandbrake,
}) => {
  const bindHold = (onDown: () => void, onUp: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      onDown();
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      onUp();
    },
    onPointerCancel: (e: React.PointerEvent) => {
      e.preventDefault();
      onUp();
    },
  });

  return (
    <div className="fixed inset-x-0 bottom-20 px-4 flex items-end justify-between pointer-events-none z-20 select-none">
      {/* Left: Steering buttons + Horn */}
      <div className="flex flex-col gap-2 pointer-events-auto">
        <button
          type="button"
          {...bindHold(() => onHorn(true), () => onHorn(false))}
          className="w-12 h-10 rounded-lg bg-[#0c0f14]/88 border border-amber-400/40 text-amber-300 flex items-center justify-center active:bg-amber-500/30"
          title="Horn (F)"
        >
          <Volume2 className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            {...bindHold(
              () => onInputChange({ steer: -1 }),
              () => onInputChange({ steer: 0 })
            )}
            className="w-16 h-16 rounded-xl bg-[#0c0f14]/88 border border-white/20 text-white flex items-center justify-center active:bg-white/20"
            aria-label="Steer Left"
          >
            <ChevronLeft className="w-8 h-8" />
          </button>
          <button
            type="button"
            {...bindHold(
              () => onInputChange({ steer: 1 }),
              () => onInputChange({ steer: 0 })
            )}
            className="w-16 h-16 rounded-xl bg-[#0c0f14]/88 border border-white/20 text-white flex items-center justify-center active:bg-white/20"
            aria-label="Steer Right"
          >
            <ChevronRight className="w-8 h-8" />
          </button>
        </div>
      </div>

      {/* Right: Gear shift (manual), Handbrake, Clutch, Brake & Accelerator Pedals */}
      <div className="flex flex-col items-end gap-2 pointer-events-auto">
        <div className="flex items-center gap-1.5">
          {transmission === 'manual' && (
            <>
              <button
                type="button"
                onClick={() => onShiftGear(-1)}
                className="h-9 px-3 rounded-lg bg-[#0c0f14]/88 border border-white/15 text-slate-200 font-display font-bold text-sm active:bg-white/20"
              >
                G−
              </button>
              <button
                type="button"
                onClick={() => onShiftGear(1)}
                className="h-9 px-3 rounded-lg bg-[#0c0f14]/88 border border-white/15 text-amber-300 font-display font-bold text-sm active:bg-amber-500/25"
              >
                G+
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onToggleHandbrake}
            className={`h-9 px-3 rounded-lg border font-display font-bold text-sm ${
              handbrake
                ? 'bg-red-500/35 border-red-400 text-red-200'
                : 'bg-[#0c0f14]/88 border-white/15 text-slate-300'
            }`}
          >
            HB
          </button>
        </div>
        <div className="flex items-end gap-2">
          {transmission === 'manual' && (
            <button
              type="button"
              {...bindHold(
                () => onInputChange({ clutch: 1 }),
                () => onInputChange({ clutch: 0 })
              )}
              className="w-12 h-16 rounded-xl bg-[#0c0f14]/88 border border-sky-400/30 text-sky-300 font-display font-bold text-xs tracking-wider active:bg-sky-500/30"
            >
              CLU
            </button>
          )}
          <button
            type="button"
            {...bindHold(
              () => onInputChange({ brake: 1 }),
              () => onInputChange({ brake: 0 })
            )}
            className="w-14 h-20 rounded-xl bg-[#0c0f14]/88 border border-red-400/40 text-red-300 font-display font-bold text-sm tracking-wide active:bg-red-500/35"
          >
            BRK
          </button>
          <button
            type="button"
            {...bindHold(
              () => onInputChange({ throttle: 1 }),
              () => onInputChange({ throttle: 0 })
            )}
            className="w-16 h-24 rounded-xl bg-amber-500/20 border border-amber-400/60 text-amber-200 font-display font-bold text-base tracking-wide active:bg-amber-500/45"
          >
            GAS
          </button>
        </div>
      </div>
    </div>
  );
};
