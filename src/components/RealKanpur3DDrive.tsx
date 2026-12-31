import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  Flag,
  Fuel,
  Gamepad2,
  Home,
  Lightbulb,
  MapPin,
  Maximize2,
  Minimize2,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  getPresetList,
  loadGraphicsSettings,
  saveGraphicsSettings,
  type GraphicsQualityId,
} from '../game/graphics';
import {
  Kanpur3DEngine,
  type Kanpur3DHudState,
  type Kanpur3DManifest,
  type Kanpur3DMinimapData,
  type Kanpur3DMissionDef,
} from '../game/kanpur3d/Kanpur3DEngine';
import {
  setScorpioCockpitActive,
  toggleScorpioCockpitWipers,
} from '../game/kanpur3d/ScorpioCockpitOverlay';
import { scorpioDieselAudio, setScorpioAudioEnabled } from '../game/kanpur3d/ScorpioDieselAudio';
import { WEATHER_OPTIONS, type PlayerSave, type WeatherMode } from '../game/types';
import { CarControlDock } from './CarControlDock';

/**
 * Minimal reversible opt-in parser for Stage D.3 prototype chunk 0_0.
 * Returns the prototype manifest URL ONLY when `?cityFoundation=1` is present;
 * missing or invalid flags always return undefined (legacy v2.0.0 default).
 */
export function parseCityFoundationOptIn(search?: string): string | undefined {
  const raw =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  const params = new URLSearchParams(raw);
  return params.get('cityFoundation') !== '0'
    ? '/assets/kanpur3d_city/metadata/manifest.json'
    : undefined;
}

interface KanpurAccuracyReport {
  referenceCoordinates: {
    zSquareCentroidOffsetM: number;
    badaChaurahaOffsetM: number;
  };
  measuredLandmarkDistancesM: {
    badaChaurahaToZSquareMall: number;
    badaChaurahaToChristChurch: number;
    badaChaurahaToNaveenMarket: number;
  };
  buildingClassificationCounts: {
    verified_real: number;
    reference_reconstructed: number;
    procedural_approximation: number;
  };
  dataGaps: {
    osmHeightTagsPresent: number;
    osmLevelsTagsPresent: number;
    osmWidthTagsPresent: number;
    note: string;
  };
}

interface RealKanpur3DDriveProps {
  save: PlayerSave;
  initialLandmarkId?: string;
  onClose: () => void;
  onEarnRupees: (amount: number, missionId?: string) => void;
  onSpendRupees: (amount: number) => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  onToggleTransmission: () => void;
  onToggleTouch: () => void;
}

const INITIAL_HUD: Kanpur3DHudState = {
  ready: false,
  loadingLabel: 'Initializing Real Kanpur 3D Drive…',
  error: null,
  contextLost: false,
  loadedChunks: 0,
  totalChunks: 0,
  speedKmh: 0,
  rpm: 800,
  redlineRpm: 4500,
  gear: 1,
  clutch: 0,
  throttle: 0,
  brake: 0,
  fuel: 92,
  handbrake: false,
  headlights: false,
  headlightMode: 0,
  leftIndicator: false,
  rightIndicator: false,
  hazard: false,
  blinkOn: false,
  wipersOn: false,
  hooterActive: false,
  stalled: false,
  engineOn: true,
  x: 0,
  z: 0,
  yaw: 0,
  cameraMode: 'chase',
  weather: 'day',
  transmission: 'auto',
  currentLandmark: 'Bada Chauraha',
  currentHindi: 'बड़ा चौराहा',
  nearestDistM: 0,
  nextMissionDistM: null,
  activeMission: null,
  collisionFlash: 0,
  gamepadConnected: false,
  steerDeg: 0,
};

function formatGear(g: number): string {
  if (g === -1) return 'R';
  if (g === 0) return 'N';
  return String(g);
}

function compassLabel(yaw: number): string {
  // Three.js yaw=0 faces -Z (North), yaw=-PI/2 faces +X (East)
  let deg = ((-yaw * 180) / Math.PI) % 360;
  if (deg < 0) deg += 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export function RealKanpur3DDrive({
  save,
  initialLandmarkId = 'bada_chauraha',
  onClose,
  onEarnRupees,
  onSpendRupees,
  onToggleMute,
  onChangeVolume,
  onToggleTransmission,
  onToggleTouch,
}: RealKanpur3DDriveProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Kanpur3DEngine | null>(null);
  const onEarnRef = useRef(onEarnRupees);
  onEarnRef.current = onEarnRupees;

  const [hud, setHud] = useState<Kanpur3DHudState>(INITIAL_HUD);
  const [manifest, setManifest] = useState<Kanpur3DManifest | null>(null);
  const [minimap, setMinimap] = useState<Kanpur3DMinimapData | null>(null);
  const [missions, setMissions] = useState<Kanpur3DMissionDef[]>([]);
  const [accuracy, setAccuracy] = useState<KanpurAccuracyReport | null>(null);
  const [showOverheadSvg, setShowOverheadSvg] = useState(false);

  const [gfxState, setGfxState] = useState(() => loadGraphicsSettings());
  const [steerSens, setSteerSens] = useState(1.0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [weatherOpen, setWeatherOpen] = useState(false);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const presetList = useMemo(() => getPresetList(gfxState.platform), [gfxState.platform]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/assets/kanpur3d/metadata/accuracy_report.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: KanpurAccuracyReport | null) => {
        if (active && data) setAccuracy(data);
      })
      .catch(() => {
        // Non-critical metadata preview
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const initialGfx = loadGraphicsSettings();
    let engine: Kanpur3DEngine | null = null;
    try {
      const cityFoundationManifestUrl = parseCityFoundationOptIn();
      engine = new Kanpur3DEngine({
        host,
        save,
        initialLandmarkId,
        platform: initialGfx.platform,
        quality: initialGfx.quality,
        cityFoundationManifestUrl,
        onHud: (state) => setHud(state),
        onManifest: (m, mm) => {
          setManifest(m);
          setMinimap(mm);
          if (engine) setMissions(engine.getMissions());
        },
        onMissionComplete: (missionId, reward) => {
          onEarnRef.current(reward, missionId);
          setBanner(`Mission complete · +₹${reward.toLocaleString('en-IN')}`);
          window.setTimeout(() => setBanner(null), 3500);
        },
      });
      engineRef.current = engine;
    } catch (err) {
      setHud((prev) => ({
        ...prev,
        ready: false,
        error:
          err instanceof Error
            ? `3D graphics could not initialize (${err.message}). Try reloading the page.`
            : '3D graphics could not initialize. Try reloading the page.',
      }));
    }
    return () => {
      setScorpioAudioEnabled(false);
      engine?.dispose();
      engineRef.current = null;
    };
    // Mount once per screen visit — live settings are pushed via refs/methods below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setMuted(save.muted);
    scorpioDieselAudio.setMuted(save.muted);
  }, [save.muted]);

  useEffect(() => {
    setScorpioAudioEnabled(hud.engineOn && !hud.stalled && !save.muted);
  }, [hud.engineOn, hud.stalled, save.muted]);

  useEffect(() => {
    engineRef.current?.setVolume(save.volume ?? 0.85);
  }, [save.volume]);

  useEffect(() => {
    engineRef.current?.setTransmission(save.transmission);
  }, [save.transmission]);

  useEffect(() => {
    return () => setScorpioCockpitActive(false, 'kanpur3d');
  }, []);

  const handleSelectQuality = (q: GraphicsQualityId) => {
    const next = { ...gfxState, quality: q };
    setGfxState(next);
    saveGraphicsSettings(next);
    engineRef.current?.setGraphicsQuality(q);
  };

  const handleSteerSens = (val: number) => {
    setSteerSens(val);
    engineRef.current?.setSteeringSensitivity(val);
  };

  const handleSelectWeather = (mode: WeatherMode) => {
    engineRef.current?.setWeather(mode);
    setWeatherOpen(false);
  };

  const handleToggleFullscreen = () => {
    try {
      if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.();
      else void document.exitFullscreen?.();
    } catch {
      // Fullscreen restricted in embedded preview
    }
  };

  const handleRefuel = () => {
    const cost = 250;
    if (hud.fuel > 95 || save.rupees < cost) return;
    onSpendRupees(cost);
    engineRef.current?.refuel();
    setBanner('Tank refueled · -₹250');
    window.setTimeout(() => setBanner(null), 2200);
  };

  // Precompute SVG road paths for the real OSM minimap
  const minimapPaths = useMemo(() => {
    if (!minimap) return null;
    const { minX, maxX, minZ, maxZ } = minimap.bounds;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const w = 176;
    const h = 112;
    const toSvg = (x: number, z: number): [number, number] => [
      ((x - minX) / spanX) * w,
      ((z - minZ) / spanZ) * h,
    ];
    const paths = minimap.roads.map((r) => {
      const d = r.pts
        .map(([px, pz], idx) => {
          const [sx, sy] = toSvg(px, pz);
          return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
        })
        .join(' ');
      const isMain = r.hw === 'secondary';
      const isTert = r.hw === 'tertiary';
      return { id: r.id, d, strokeW: isMain ? 2.6 : isTert ? 1.5 : 0.75, isMain, isTert };
    });
    return { w, h, toSvg, paths };
  }, [minimap]);

  const rpmPct = Math.min(100, (hud.rpm / Math.max(1, hud.redlineRpm)) * 100);
  const playerSvg = minimapPaths ? minimapPaths.toSvg(hud.x, hud.z) : null;
  const headingDeg = (-hud.yaw * 180) / Math.PI;

  const touchBtn =
    'select-none touch-none flex items-center justify-center rounded-xl border border-white/18 bg-[#0e131a]/88 active:bg-amber-500 active:text-slate-950 text-white font-semibold';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0c0f14] select-none">
      {/* Unobstructed Three.js WebGL Mount */}
      <div ref={hostRef} className="absolute inset-0 w-full h-full" />

      {/* Subtle edge collision flash */}
      {hud.collisionFlash > 0.05 && (
        <div
          className="pointer-events-none absolute inset-0 border-4 border-red-500/70"
          style={{ opacity: Math.min(0.8, hud.collisionFlash) }}
        />
      )}

      {/* Error / Context Loss Overlay only (opens straight into live 3D scene) */}
      {(hud.error || hud.contextLost) && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#0b0f16]/94 px-6 text-center">
          <div className="text-amber-400 font-display font-bold text-3xl tracking-wide">
            Real Kanpur 3D Drive
          </div>
          <p className="text-slate-300 text-sm mt-2 max-w-md">
            {hud.error
              ? hud.error
              : 'Graphics context paused — waiting for automatic recovery…'}
          </p>
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400"
            >
              Back Home
            </button>
          </div>
        </div>
      )}

      {/* Top Left: Location, Compass & Provenance Toggle */}
      <div className="absolute top-3 left-3 z-20 flex flex-col gap-2 max-w-[300px]">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#0c1118]/90 border border-white/14">
            <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="leading-normal min-w-0">
              <div className="text-xs font-bold text-white truncate">{hud.currentLandmark}</div>
              <div className="text-[10px] text-slate-400 truncate">
                {hud.currentHindi} · {hud.nearestDistM}m
              </div>
            </div>
            <div className="ml-1 pl-2 border-l border-white/12 flex items-center gap-1 text-[11px] font-mono-num text-amber-300">
              <Compass className="w-3.5 h-3.5" />
              {compassLabel(hud.yaw)}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            title="Corridor Info & Missions"
            className={`px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
              drawerOpen
                ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                : 'bg-[#0c1118]/90 border-white/14 text-slate-200 hover:bg-[#1a2230]'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Corridor</span>
          </button>
        </div>

        {/* Active Mission Status Card */}
        {hud.activeMission && (
          <div className="px-3 py-2 rounded-xl bg-[#0c1118]/92 border border-amber-400/40 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-amber-300 truncate">{hud.activeMission.mission.title}</span>
              <button
                type="button"
                onClick={() => engineRef.current?.cancelMission()}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {hud.activeMission.status === 'active' ? (
              <div className="text-[11px] text-slate-200 mt-1 flex items-center justify-between">
                <span>
                  WP {hud.activeMission.waypointIndex + 1}/{hud.activeMission.mission.waypoints.length}
                  {hud.nextMissionDistM !== null ? ` · ${hud.nextMissionDistM}m` : ''}
                </span>
                <span className="font-mono-num text-amber-200">
                  {Math.max(0, Math.round(hud.activeMission.mission.timeLimitSec - hud.activeMission.elapsedSec))}s
                </span>
              </div>
            ) : (
              <div
                className={`text-[11px] font-semibold mt-1 ${
                  hud.activeMission.status === 'success' ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {hud.activeMission.status === 'success'
                  ? `Completed · +₹${hud.activeMission.mission.reward.toLocaleString('en-IN')}`
                  : hud.activeMission.failReason || 'Mission failed'}
              </div>
            )}
          </div>
        )}

        {/* Corridor & Missions Drawer */}
        {drawerOpen && (
          <div className="p-3 rounded-xl bg-[#0c1118]/95 border border-white/16 text-xs text-slate-200 max-h-[60vh] overflow-y-auto space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">OSM Corridor & Missions</span>
              <button type="button" onClick={() => setDrawerOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Landmarks Quick Jump */}
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">Locations</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(manifest?.landmarks || []).map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => engineRef.current?.teleportToLandmark(lm.id)}
                    className="text-left px-2 py-1.5 rounded-lg bg-white/5 hover:bg-amber-500/20 border border-white/10 text-[11px] text-slate-100 truncate"
                  >
                    {lm.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Missions */}
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">Corridor Missions</div>
              <div className="space-y-1.5">
                {missions.map((m) => {
                  const done = save.completedMissions.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        engineRef.current?.startMission(m.id);
                        setDrawerOpen(false);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg bg-white/5 hover:bg-amber-500/18 border border-white/10"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white text-[11px]">{m.title}</span>
                        <span className="font-mono-num text-[10px] text-amber-300">
                          {done ? 'Done · ' : ''}₹{m.reward}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{m.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Honest Data Provenance, Building Classification & Accuracy */}
            {manifest && (
              <div className="pt-2 border-t border-white/10 text-[10px] text-slate-400 space-y-1.5 leading-snug">
                <div className="text-slate-300 font-semibold">Data Source & Reconstruction</div>
                <div>Roads: OpenStreetMap (ODbL) · {manifest.totals.roadSegments} segments</div>
                <div>
                  Modular GLBs: {manifest.landmarkAssets?.length ?? 4} landmarks · {hud.loadedChunks}/{hud.totalChunks} chunks
                </div>
                {(manifest.buildingClassification || accuracy?.buildingClassificationCounts) && (() => {
                  const cls = manifest.buildingClassification ?? accuracy!.buildingClassificationCounts;
                  return (
                    <div className="grid grid-cols-3 gap-1 pt-0.5 text-center">
                      <div className="rounded bg-emerald-500/12 border border-emerald-400/25 px-1 py-1">
                        <div className="font-mono-num font-bold text-emerald-300 text-[11px]">{cls.verified_real}</div>
                        <div className="text-[8.5px] text-slate-400">Verified</div>
                      </div>
                      <div className="rounded bg-sky-500/12 border border-sky-400/25 px-1 py-1">
                        <div className="font-mono-num font-bold text-sky-300 text-[11px]">{cls.reference_reconstructed}</div>
                        <div className="text-[8.5px] text-slate-400">OSM Ref</div>
                      </div>
                      <div className="rounded bg-amber-500/10 border border-amber-400/25 px-1 py-1">
                        <div className="font-mono-num font-bold text-amber-300 text-[11px]">{cls.procedural_approximation}</div>
                        <div className="text-[8.5px] text-slate-400">Procedural</div>
                      </div>
                    </div>
                  );
                })()}
                {accuracy && (
                  <div className="rounded-lg bg-white/4 border border-white/8 p-2 space-y-0.5">
                    <div className="text-slate-200 font-semibold">Measured Accuracy</div>
                    <div className="flex justify-between">
                      <span>Bada Chauraha offset</span>
                      <span className="font-mono-num text-emerald-300">{accuracy.referenceCoordinates.badaChaurahaOffsetM}m</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Z Square centroid offset</span>
                      <span className="font-mono-num text-amber-300">{accuracy.referenceCoordinates.zSquareCentroidOffsetM}m</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Bada → Z Square</span>
                      <span className="font-mono-num text-slate-200">{accuracy.measuredLandmarkDistancesM.badaChaurahaToZSquareMall}m</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Bada → Christ Church</span>
                      <span className="font-mono-num text-slate-200">{accuracy.measuredLandmarkDistancesM.badaChaurahaToChristChurch}m</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Bada → Naveen Market</span>
                      <span className="font-mono-num text-slate-200">{accuracy.measuredLandmarkDistancesM.badaChaurahaToNaveenMarket}m</span>
                    </div>
                    <div className="pt-1 text-[9px] text-slate-400">
                      OSM tags present: {accuracy.dataGaps.osmHeightTagsPresent} heights, {accuracy.dataGaps.osmLevelsTagsPresent} levels, {accuracy.dataGaps.osmWidthTagsPresent} widths.
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setShowOverheadSvg((v) => !v)}
                  className="w-full py-1.5 rounded-lg bg-white/6 hover:bg-amber-500/20 border border-white/12 text-[10px] font-semibold text-slate-200"
                >
                  {showOverheadSvg ? 'Hide Overhead Comparison' : 'Show OSM Overhead Comparison'}
                </button>
                {showOverheadSvg && (
                  <div className="rounded-lg overflow-hidden border border-white/12 bg-[#0c1118] p-1">
                    <img
                      src="/assets/kanpur3d/metadata/overhead_comparison.svg"
                      alt="OSM vs Reconstructed 3D Footprint Comparison"
                      className="w-full h-auto block rounded"
                    />
                  </div>
                )}
                <div>Facades/Textures: Procedural PBR (no photogrammetry)</div>
                <div>Static Vehicles / People: 0 (clean drivable world)</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Top Center Reward / Feedback Toast */}
      {banner && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs shadow-xl">
          {banner}
        </div>
      )}

      {/* Top Right Compact Controls */}
      <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          <div className="hidden md:flex items-center font-mono-num text-xs font-bold text-amber-300 px-2.5 py-2 rounded-xl bg-[#0c1118]/90 border border-white/14">
            ₹{save.rupees.toLocaleString('en-IN')}
          </div>

          <button
            type="button"
            onClick={() => {
              setWeatherOpen((v) => !v);
              setSettingsOpen(false);
            }}
            title="Weather & Time"
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-[#0c1118]/90 border border-white/14 text-slate-200 hover:bg-[#1a2230]"
          >
            <CloudRain className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => engineRef.current?.cycleCamera()}
            title={`Camera (${hud.cameraMode}) [C]`}
            className="h-9 px-2.5 flex items-center gap-1 rounded-xl bg-[#0c1118]/90 border border-white/14 text-slate-200 hover:bg-[#1a2230] text-[11px] font-semibold"
          >
            <Camera className="w-3.5 h-3.5" />
            <span className="hidden sm:inline capitalize">{hud.cameraMode}</span>
          </button>

          {hud.cameraMode === 'cockpit' && (
            <button
              type="button"
              onClick={() => toggleScorpioCockpitWipers()}
              title="Toggle Wipers (K)"
              className="w-9 h-9 flex items-center justify-center rounded-xl bg-[#0c1118]/90 border border-sky-400/40 text-sky-300 hover:bg-[#1a2230]"
            >
              <Wind className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSettingsOpen((v) => !v);
              setWeatherOpen(false);
            }}
            title="Graphics, Steering & Audio"
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-[#0c1118]/90 border border-white/14 text-slate-200 hover:bg-[#1a2230]"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleTouch}
            title="Toggle Touch Controls"
            className={`w-9 h-9 flex items-center justify-center rounded-xl border ${
              save.showTouchControls
                ? 'bg-amber-500/25 border-amber-400/60 text-amber-300'
                : 'bg-[#0c1118]/90 border-white/14 text-slate-200 hover:bg-[#1a2230]'
            }`}
          >
            <Gamepad2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            title={save.muted ? 'Unmute' : 'Mute'}
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-[#0c1118]/90 border border-white/14 text-slate-200 hover:bg-[#1a2230]"
          >
            {save.muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title="Fullscreen"
            className="w-9 h-9 hidden sm:flex items-center justify-center rounded-xl bg-[#0c1118]/90 border border-white/14 text-slate-200 hover:bg-[#1a2230]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Home"
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-[#0c1118]/90 border border-white/14 text-slate-200 hover:bg-[#1a2230]"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>

        {/* Weather Popover */}
        {weatherOpen && (
          <div className="p-2 rounded-xl bg-[#0c1118]/95 border border-white/16 grid grid-cols-1 gap-1 w-44">
            {WEATHER_OPTIONS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => handleSelectWeather(w.id)}
                className={`text-left px-2.5 py-1.5 rounded-lg text-xs ${
                  hud.weather === w.id
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                {w.label} <span className="text-[10px] opacity-75">· {w.desc}</span>
              </button>
            ))}
          </div>
        )}

        {/* Settings Popover */}
        {settingsOpen && (
          <div className="p-3 rounded-xl bg-[#0c1118]/95 border border-white/16 w-60 space-y-3 text-xs text-slate-200">
            <div className="flex items-center gap-1.5 font-bold text-white">
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
              Graphics & Handling ({gfxState.platform === 'android' ? 'Android' : 'PC'})
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {presetList.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectQuality(p.id)}
                  className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold ${
                    gfxState.quality === p.id
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span>Steering Sensitivity</span>
                <span className="font-mono-num text-amber-300">{steerSens.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={steerSens}
                onChange={(e) => handleSteerSens(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span>Audio Volume</span>
                <span className="font-mono-num text-amber-300">{Math.round((save.volume ?? 0.85) * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={save.volume ?? 0.85}
                onChange={(e) => onChangeVolume(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-white/10 text-[11px]">
              <span>Gamepad</span>
              <span className={hud.gamepadConnected ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                {hud.gamepadConnected ? 'Connected' : 'None detected'}
              </span>
            </div>
          </div>
        )}

        {/* Live OSM Minimap */}
        {minimapPaths && minimap && (
          <div className="hidden sm:block rounded-xl bg-[#0c1118]/92 border border-white/14 p-1.5 overflow-hidden">
            <svg width={minimapPaths.w} height={minimapPaths.h} className="block rounded-lg bg-[#121923]">
              {minimapPaths.paths.map((p) => (
                <path
                  key={p.id}
                  d={p.d}
                  fill="none"
                  stroke={p.isMain ? '#94a3b8' : p.isTert ? '#64748b' : '#334155'}
                  strokeWidth={p.strokeW}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
              {minimap.landmarks.map((lm) => {
                const [lx, ly] = minimapPaths.toSvg(lm.x, lm.z);
                return (
                  <g
                    key={lm.id}
                    className="cursor-pointer"
                    onClick={() => engineRef.current?.teleportToLandmark(lm.id)}
                  >
                    <circle cx={lx} cy={ly} r={3.5} fill={lm.color} stroke="#0c1118" strokeWidth={1} />
                  </g>
                );
              })}
              {playerSvg && (
                <g transform={`translate(${playerSvg[0]},${playerSvg[1]}) rotate(${headingDeg})`}>
                  <polygon points="0,-5.5 4,4.5 0,2.5 -4,4.5" fill="#f59e0b" stroke="#0c1118" strokeWidth={0.8} />
                </g>
              )}
            </svg>
            <div className="flex items-center justify-between text-[9px] text-slate-400 px-0.5 pt-1">
              <span>OSM Kanpur</span>
              <span>Chunks {hud.loadedChunks}/{hud.totalChunks}</span>
            </div>
          </div>
        )}
      </div>

      {/* Photorealistic Kanpur Drive Cockpit Dashboard Overlay */}
      

      {/* Collapsible Bottom Instrument Gauge Deck (hidden in cockpit mode where 3D dashboard owns gauges) */}
      <div
        className={`absolute left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 ${
          hud.cameraMode === 'cockpit' ? 'top-16' : 'bottom-3'
        }`}
      >
        {hud.stalled && (
          <button
            type="button"
            onClick={() => engineRef.current?.restartEngine()}
            className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Engine Stalled — Tap or Press R
          </button>
        )}

        {!hud.stalled && !hud.engineOn && (
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              engineRef.current?.toggleEngine();
            }}
            className="px-3 py-1 rounded-lg bg-[#1c1012]/92 border border-red-400/50 hover:bg-red-900/90 text-red-200 text-xs font-bold flex items-center gap-1.5 shadow-lg"
          >
            Engine OFF — Press I or Tap to Start
          </button>
        )}

        {hud.cameraMode !== 'cockpit' && (
        <>
        <button
          type="button"
          onClick={() => setHudCollapsed((v) => !v)}
          className="px-2.5 py-0.5 rounded-t-lg bg-[#0c1118]/88 border border-white/14 text-[10px] text-slate-300 hover:text-white flex items-center gap-1"
        >
          {hudCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          {hudCollapsed ? 'Show Gauges' : 'Hide Gauges'}
        </button>

        {!hudCollapsed && (
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#0c1118]/92 border border-white/16 text-white shadow-2xl">
            {/* Speedometer */}
            <div className="flex flex-col items-center min-w-[68px]">
              <div className="font-mono-num text-3xl font-bold leading-none">{hud.speedKmh}</div>
              <div className="text-[9px] uppercase tracking-wider text-slate-400 mt-0.5">km/h</div>
            </div>

            {/* RPM & Pedals */}
            <div className="flex flex-col gap-1.5 w-32">
              <div className="flex justify-between text-[10px] font-mono-num text-slate-300">
                <span>RPM</span>
                <span>{hud.rpm}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 ${
                    rpmPct > 84 ? 'bg-red-500' : rpmPct > 65 ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${rpmPct}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-1 text-[9px] text-center font-semibold">
                <div className="rounded bg-white/8 overflow-hidden">
                  <div className="h-1 bg-sky-400" style={{ width: `${hud.clutch * 100}%` }} />
                  <span className="text-slate-400">C</span>
                </div>
                <div className="rounded bg-white/8 overflow-hidden">
                  <div className="h-1 bg-red-400" style={{ width: `${hud.brake * 100}%` }} />
                  <span className="text-slate-400">B</span>
                </div>
                <div className="rounded bg-white/8 overflow-hidden">
                  <div className="h-1 bg-emerald-400" style={{ width: `${hud.throttle * 100}%` }} />
                  <span className="text-slate-400">T</span>
                </div>
              </div>
            </div>

            {/* Gear & Mode */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => engineRef.current?.shiftGear(-1)}
                className="w-6 h-8 rounded-lg bg-white/8 hover:bg-white/15 text-sm font-bold"
              >
                −
              </button>
              <div className="w-9 h-10 rounded-xl bg-amber-500/20 border border-amber-400/50 flex flex-col items-center justify-center">
                <span className="font-mono-num text-lg font-bold leading-none text-amber-300">
                  {formatGear(hud.gear)}
                </span>
                <span className="text-[8px] uppercase text-amber-200/80">Gear</span>
              </div>
              <button
                type="button"
                onClick={() => engineRef.current?.shiftGear(1)}
                className="w-6 h-8 rounded-lg bg-white/8 hover:bg-white/15 text-sm font-bold"
              >
                +
              </button>
            </div>

            {/* Refuel & Trans quick toggle */}
            <div className="hidden sm:flex items-center gap-1 pl-2 border-l border-white/12">
              <button
                type="button"
                onClick={onToggleTransmission}
                className="px-2 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-[10px] font-bold uppercase text-amber-300"
              >
                {hud.transmission === 'auto' ? 'Auto' : 'Man'}
              </button>
              <button
                type="button"
                onClick={handleRefuel}
                title="Refuel (-₹250)"
                className="px-2 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-[10px] font-mono-num flex items-center gap-1 text-slate-200"
              >
                <Fuel className={`w-3 h-3 ${hud.fuel < 20 ? 'text-red-400' : 'text-emerald-400'}`} />
                {hud.fuel}%
              </button>
            </div>
          </div>
        )}
        </>
        )}
      </div>

      {/* Compact Unified Bottom-Right Vehicle Control Dock */}
      <CarControlDock
        headlightMode={hud.headlightMode}
        leftIndicator={hud.leftIndicator}
        rightIndicator={hud.rightIndicator}
        hazard={hud.hazard}
        blinkOn={hud.blinkOn}
        wipersOn={hud.wipersOn}
        handbrake={hud.handbrake}
        engineOn={hud.engineOn}
        stalled={hud.stalled}
        gear={hud.gear}
        onCycleHeadlights={() => engineRef.current?.toggleHeadlights()}
        onToggleLeft={() => engineRef.current?.toggleIndicator('left')}
        onToggleRight={() => engineRef.current?.toggleIndicator('right')}
        onToggleHazard={() => engineRef.current?.toggleIndicator('hazard')}
        onToggleWipers={() => engineRef.current?.toggleWipers()}
        onToggleHandbrake={() => engineRef.current?.toggleHandbrake()}
        onToggleEngine={() => engineRef.current?.toggleEngine()}
        onHornChange={(active) => engineRef.current?.setHorn(active)}
        hooterActive={hud.hooterActive}
        onHooterChange={(active) => engineRef.current?.setHooter(active)}
        onShiftGear={(delta) => engineRef.current?.shiftGear(delta)}
      />

      {/* Subtle VIP Red/Blue Top-Windshield Glow (Cockpit Mode Only) */}
      {hud.hooterActive && hud.cameraMode === 'cockpit' && (
        <div
          aria-hidden="true"
          className="fixed inset-x-0 top-0 h-44 pointer-events-none z-10 overflow-hidden"
        >
          <div className="absolute -top-12 -left-16 w-1/2 h-48 rounded-full bg-red-500/28 blur-3xl animate-pulse" />
          <div className="absolute -top-12 -right-16 w-1/2 h-48 rounded-full bg-blue-500/28 blur-3xl animate-pulse [animation-delay:280ms]" />
        </div>
      )}

      {/* Android / Touchscreen Controls */}
      {save.showTouchControls && (
        <>
          <div
            className={`absolute left-3 z-20 flex flex-col gap-2 ${
              hud.cameraMode === 'cockpit' ? 'bottom-4' : 'bottom-20'
            }`}
          >
            <div className="flex gap-2">
              <button
                type="button"
                className={`${touchBtn} w-14 h-11 text-xs`}
                onPointerDown={() => engineRef.current?.setHorn(true)}
                onPointerUp={() => engineRef.current?.setHorn(false)}
                onPointerLeave={() => engineRef.current?.setHorn(false)}
                onPointerCancel={() => engineRef.current?.setHorn(false)}
              >
                Horn
              </button>
              <button
                type="button"
                className={`${touchBtn} w-12 h-11 text-xs ${hud.handbrake ? 'bg-red-600' : ''}`}
                onPointerDown={() => engineRef.current?.toggleHandbrake()}
              >
                P
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className={`${touchBtn} w-16 h-16 text-2xl`}
                onPointerDown={() => engineRef.current?.setTouchInput({ steerLeft: true })}
                onPointerUp={() => engineRef.current?.setTouchInput({ steerLeft: false })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ steerLeft: false })}
                onPointerCancel={() => engineRef.current?.setTouchInput({ steerLeft: false })}
              >
                ‹
              </button>
              <button
                type="button"
                className={`${touchBtn} w-16 h-16 text-2xl`}
                onPointerDown={() => engineRef.current?.setTouchInput({ steerRight: true })}
                onPointerUp={() => engineRef.current?.setTouchInput({ steerRight: false })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ steerRight: false })}
                onPointerCancel={() => engineRef.current?.setTouchInput({ steerRight: false })}
              >
                ›
              </button>
            </div>
          </div>

          <div
            className={`absolute right-3 z-20 flex flex-col items-end gap-2 ${
              hud.cameraMode === 'cockpit' ? 'bottom-4' : 'bottom-20'
            }`}
          >
            <div className="flex gap-2">
              <button
                type="button"
                className={`${touchBtn} w-12 h-10 text-xs`}
                onPointerDown={() => engineRef.current?.shiftGear(-1)}
              >
                G−
              </button>
              <button
                type="button"
                className={`${touchBtn} w-12 h-10 text-xs`}
                onPointerDown={() => engineRef.current?.shiftGear(1)}
              >
                G+
              </button>
            </div>
            <div className="flex gap-2">
              {hud.transmission === 'manual' && (
                <button
                  type="button"
                  className={`${touchBtn} w-12 h-16 text-[10px]`}
                  onPointerDown={() => engineRef.current?.setTouchInput({ clutch: 1 })}
                  onPointerUp={() => engineRef.current?.setTouchInput({ clutch: 0 })}
                  onPointerLeave={() => engineRef.current?.setTouchInput({ clutch: 0 })}
                  onPointerCancel={() => engineRef.current?.setTouchInput({ clutch: 0 })}
                >
                  CLT
                </button>
              )}
              <button
                type="button"
                className={`${touchBtn} w-16 h-16 text-xs bg-red-900/75`}
                onPointerDown={() => engineRef.current?.setTouchInput({ brake: 1 })}
                onPointerUp={() => engineRef.current?.setTouchInput({ brake: 0 })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ brake: 0 })}
                onPointerCancel={() => engineRef.current?.setTouchInput({ brake: 0 })}
              >
                BRK
              </button>
              <button
                type="button"
                className={`${touchBtn} w-16 h-20 text-xs bg-emerald-900/75`}
                onPointerDown={() => engineRef.current?.setTouchInput({ throttle: 1 })}
                onPointerUp={() => engineRef.current?.setTouchInput({ throttle: 0 })}
                onPointerLeave={() => engineRef.current?.setTouchInput({ throttle: 0 })}
                onPointerCancel={() => engineRef.current?.setTouchInput({ throttle: 0 })}
              >
                GAS
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
