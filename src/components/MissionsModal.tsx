import React, { useState } from 'react';
import { X, CheckCircle2, MapPin, Flag } from 'lucide-react';
import { KANPUR_MISSIONS } from '../game/missions';
import {
  KANPUR_LANDMARKS,
  type LandmarkDef,
  type MissionDef,
  type PlayerSave,
} from '../game/types';

interface MissionsModalProps {
  save: PlayerSave;
  onClose: () => void;
  onStartMission: (m: MissionDef) => void;
  onTeleport: (lm: LandmarkDef) => void;
}

export const MissionsModal: React.FC<MissionsModalProps> = ({
  save,
  onClose,
  onStartMission,
  onTeleport,
}) => {
  const [tab, setTab] = useState<'missions' | 'locations'>('missions');

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/55">
      <div className="w-full max-w-[680px] max-h-[82vh] flex flex-col bg-[#0e1218] border border-white/14 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-2xl font-bold text-white tracking-wide">
              Kanpur Map & Missions
            </h2>
            <div className="flex items-center bg-white/6 p-0.5 rounded-lg border border-white/10">
              <button
                type="button"
                onClick={() => setTab('missions')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'missions'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Missions ({KANPUR_MISSIONS.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('locations')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'locations'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Locations ({KANPUR_LANDMARKS.length})
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-300 hover:text-white"
            aria-label="Close Map"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto thin-scroll p-5">
          {tab === 'missions' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {KANPUR_MISSIONS.map((m) => {
                const done = save.completedMissions.includes(m.id);
                const best = save.bestTimes[m.id];
                return (
                  <div
                    key={m.id}
                    className="flex flex-col justify-between p-4 rounded-lg bg-white/[0.04] border border-white/10 hover:border-amber-400/45 transition-colors"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs text-amber-300 font-medium">
                          {m.typeLabel} · ₹{m.reward.toLocaleString('en-IN')}
                        </span>
                        {done && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                      </div>
                      <h3 className="text-base font-semibold text-white mt-1 leading-snug">
                        {m.title}
                      </h3>
                      <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                        {m.description}
                      </p>
                    </div>
                    <div className="flex items-center justify-between mt-4 pt-3 border-t border-white/8">
                      <span className="text-[11px] text-slate-400 font-mono-num">
                        {m.timeLimitSec ? `Limit ${m.timeLimitSec}s` : 'Untimed'}
                        {best ? ` · Best ${best.toFixed(1)}s` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => onStartMission(m)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        Start
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {KANPUR_LANDMARKS.map((lm) => (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => onTeleport(lm)}
                  className="text-left p-3.5 rounded-lg bg-white/[0.04] border border-white/10 hover:border-amber-400/50 hover:bg-white/[0.07] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 shrink-0" style={{ color: lm.color }} />
                      <span className="text-sm font-semibold text-white">{lm.name}</span>
                    </div>
                    <span className="text-xs text-slate-400">{lm.hindiSub}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                    {lm.description}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
