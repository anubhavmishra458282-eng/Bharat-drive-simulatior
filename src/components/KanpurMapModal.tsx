import React, { useEffect, useMemo, useRef, useState } from "react";

interface Stop {
  id: string;
  label: string;
  x: number;
  y: number;
  corridor_index: number;
}

interface Leg {
  from: string;
  to: string;
  distance_m: number;
  connected: boolean;
}

interface RouteGraph {
  stops: Stop[];
  legs: Leg[];
  corridor: [number, number][];
  total_distance_m: number;
  edges: [number, number, number, number][];
}

interface VehicleState {
  x: number;
  y: number; // Blender Y (Three.js -Z)
  headingRad?: number;
}

declare global {
  interface Window {
    __KANPUR_VEHICLE_STATE__?: VehicleState;
  }
}

function getTurnInstruction(
  vPos: VehicleState | null,
  path: [number, number][]
): { label: string; icon: string; distM: number; color: string } | null {
  if (!vPos || path.length < 2) return null;

  // Find nearest point on active route
  let bestIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < path.length; i++) {
    const dx = path[i][0] - vPos.x;
    const dy = path[i][1] - vPos.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
    }
  }

  const endDist = Math.hypot(path[path.length - 1][0] - vPos.x, path[path.length - 1][1] - vPos.y);
  if (endDist < 30) {
    return { label: "Arrived at Destination", icon: "🏁", distM: Math.round(endDist), color: "text-emerald-400" };
  }

  // Look ahead for the next meaningful bend (> 25 deg)
  for (let i = bestIdx; i < path.length - 2; i++) {
    const a = path[i];
    const b = path[i + 1];
    const c = path[i + 2];
    const v1x = b[0] - a[0], v1y = b[1] - a[1];
    const v2x = c[0] - b[0], v2y = c[1] - b[1];
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1 || l2 < 1) continue;
    const cross = (v1x * v2y - v1y * v2x) / (l1 * l2);
    const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
    const angleDeg = (Math.atan2(cross, dot) * 180) / Math.PI;
    if (Math.abs(angleDeg) > 25) {
      const distToTurn = Math.hypot(b[0] - vPos.x, b[1] - vPos.y);
      if (angleDeg > 0) {
        return { label: "Turn Left ahead", icon: "↰", distM: Math.round(distToTurn), color: "text-amber-300" };
      }
      return { label: "Turn Right ahead", icon: "↱", distM: Math.round(distToTurn), color: "text-amber-300" };
    }
  }

  return { label: "Go Straight", icon: "↑", distM: Math.round(endDist), color: "text-sky-300" };
}

export const KanpurMapModal: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [graph, setGraph] = useState<RouteGraph | null>(null);
  const [fromId, setFromId] = useState("bada_chauraha");
  const [toId, setToId] = useState("kanpur_central");
  const [zoom, setZoom] = useState(1);
  const [vehicle, setVehicle] = useState<VehicleState | null>(null);
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    fetch("/kanpur_route_graph.json")
      .then((r) => r.json())
      .then((d: RouteGraph) => setGraph(d))
      .catch(() => {});
  }, []);

  // Keyboard toggle ('M' to open/close, 'Esc' to close)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Poll live vehicle telemetry (~8 fps)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (window.__KANPUR_VEHICLE_STATE__) {
        setVehicle({ ...window.__KANPUR_VEHICLE_STATE__ });
      }
    }, 125);
    return () => window.clearInterval(id);
  }, []);

  const { fullBounds, activePath, routeDistM, routeStops } = useMemo(() => {
    if (!graph || !graph.edges.length) {
      return {
        fullBounds: { minX: -1800, maxX: 1200, minY: -2600, maxY: 800 },
        activePath: [] as [number, number][],
        routeDistM: 0,
        routeStops: [] as Stop[],
      };
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const e of graph.edges) {
      if (e[0] < minX) minX = e[0];
      if (e[2] < minX) minX = e[2];
      if (e[0] > maxX) maxX = e[0];
      if (e[2] > maxX) maxX = e[2];
      if (e[1] < minY) minY = e[1];
      if (e[3] < minY) minY = e[3];
      if (e[1] > maxY) maxY = e[1];
      if (e[3] > maxY) maxY = e[3];
    }
    const pad = 120;
    const b = { minX: minX - pad, maxX: maxX + pad, minY: minY - pad, maxY: maxY + pad };

    const iFrom = graph.stops.findIndex((s) => s.id === fromId);
    const iTo = graph.stops.findIndex((s) => s.id === toId);
    if (iFrom < 0 || iTo < 0 || iFrom === iTo) {
      return { fullBounds: b, activePath: [], routeDistM: 0, routeStops: [] };
    }
    const lo = Math.min(iFrom, iTo);
    const hi = Math.max(iFrom, iTo);
    const cLo = Math.min(graph.stops[lo].corridor_index, graph.stops[hi].corridor_index);
    const cHi = Math.max(graph.stops[lo].corridor_index, graph.stops[hi].corridor_index);
    const slice = graph.corridor.slice(cLo, cHi + 1);
    const ordered = iFrom <= iTo ? slice : [...slice].reverse();
    const dist = graph.legs.slice(lo, hi).reduce((acc, l) => acc + (l.distance_m || 0), 0);
    const rStops = graph.stops.slice(lo, hi + 1);
    return {
      fullBounds: b,
      activePath: ordered,
      routeDistM: dist,
      routeStops: iFrom <= iTo ? rStops : [...rStops].reverse(),
    };
  }, [graph, fromId, toId]);

  const turnInfo = useMemo(() => getTurnInstruction(vehicle, activePath), [vehicle, activePath]);

  // Draw live mini-radar canvas when driving
  useEffect(() => {
    const cv = miniCanvasRef.current;
    if (!cv || !graph || open) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(10, 14, 20, 0.88)";
    ctx.fillRect(0, 0, W, H);

    const cx = vehicle ? vehicle.x : (graph.stops[0]?.x ?? 0);
    const cy = vehicle ? vehicle.y : (graph.stops[0]?.y ?? 0);
    const scale = 0.24; // ~400m view radius

    const toPx = (x: number, y: number): [number, number] => [
      W * 0.5 + (x - cx) * scale,
      H * 0.5 - (y - cy) * scale,
    ];

    // Background streets nearby
    ctx.strokeStyle = "rgba(100, 116, 139, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const e of graph.edges) {
      if (Math.abs(e[0] - cx) > 650 || Math.abs(e[1] - cy) > 650) continue;
      const [x1, y1] = toPx(e[0], e[1]);
      const [x2, y2] = toPx(e[2], e[3]);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();

    // Active route
    if (activePath.length > 1) {
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 3.2;
      ctx.lineJoin = "round";
      ctx.beginPath();
      activePath.forEach(([x, y], i) => {
        const [px, py] = toPx(x, y);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Live vehicle marker
    ctx.save();
    ctx.translate(W * 0.5, H * 0.5);
    ctx.rotate(-(vehicle?.headingRad ?? 0));
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [graph, vehicle, activePath, open]);

  const W = 820;
  const H = 560;
  const cxB = (fullBounds.minX + fullBounds.maxX) * 0.5;
  const cyB = (fullBounds.minY + fullBounds.maxY) * 0.5;
  const spanX = (fullBounds.maxX - fullBounds.minX) / zoom;
  const spanY = (fullBounds.maxY - fullBounds.minY) / zoom;
  const minX = cxB - spanX * 0.5;
  const maxX = cxB + spanX * 0.5;
  const minY = cyB - spanY * 0.5;
  const maxY = cyB + spanY * 0.5;

  const toSvg = (x: number, y: number): [number, number] => [
    ((x - minX) / Math.max(1, maxX - minX)) * (W - 30) + 15,
    H - (((y - minY) / Math.max(1, maxY - minY)) * (H - 30) + 15),
  ];
  const polyStr = (pts: [number, number][]) => pts.map(([x, y]) => toSvg(x, y).join(",")).join(" ");

  return (
    <>
      {/* Compact Live Turn-by-Turn Mini-Map Card while driving */}
      {!open && graph && (
        <div className="fixed left-4 bottom-24 z-30 flex w-48 flex-col overflow-hidden rounded-xl border border-amber-500/40 bg-zinc-950/90 text-zinc-100 shadow-xl backdrop-blur-sm">
          <div className="flex items-center justify-between border-b border-zinc-800 px-2.5 py-1.5 text-[11px]">
            <span className={`font-bold ${turnInfo?.color ?? "text-amber-300"}`}>
              {turnInfo ? `${turnInfo.icon} ${turnInfo.label}` : "↑ Press M for Map"}
            </span>
            {turnInfo && <span className="font-mono text-zinc-300">{turnInfo.distM}m</span>}
          </div>
          <canvas
            ref={miniCanvasRef}
            width={192}
            height={116}
            className="h-[116px] w-full cursor-pointer"
            onClick={() => setOpen(true)}
            title="Click or press M for full Kanpur map"
          />
        </div>
      )}

      {/* Full Interactive Map Modal ('M' key) */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="flex w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-amber-500/40 bg-zinc-950 text-zinc-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3">
              <div>
                <h2 className="text-lg font-bold text-amber-400">Kanpur Full Road Map (M)</h2>
                <p className="text-xs text-zinc-400">
                  {graph ? `${graph.edges.length.toLocaleString()} road segments loaded` : "Loading..."} • Click any junction to set destination
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setZoom((z) => Math.min(6, z * 1.4))} className="rounded bg-zinc-800 px-2.5 py-1 text-sm font-bold hover:bg-zinc-700">+</button>
                <button onClick={() => setZoom((z) => Math.max(1, z / 1.4))} className="rounded bg-zinc-800 px-2.5 py-1 text-sm font-bold hover:bg-zinc-700">−</button>
                <button onClick={() => setZoom(1)} className="rounded bg-zinc-800 px-2.5 py-1 text-xs hover:bg-zinc-700">Reset</button>
                <button onClick={() => setOpen(false)} className="rounded-lg bg-amber-500 px-3 py-1 text-sm font-semibold text-zinc-950 hover:bg-amber-400">Close (Esc)</button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-b border-zinc-800 bg-zinc-900/70 px-5 py-2.5 text-sm">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase text-emerald-400">From</span>
                <select value={fromId} onChange={(e) => setFromId(e.target.value)} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100">
                  {graph?.stops.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </div>
              <button onClick={() => { setFromId(toId); setToId(fromId); }} className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs hover:bg-zinc-700">⇄ Swap</button>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase text-rose-400">To</span>
                <select value={toId} onChange={(e) => setToId(e.target.value)} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100">
                  {graph?.stops.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </div>
              {turnInfo && (
                <div className={`rounded bg-zinc-800 px-2.5 py-1 text-xs font-semibold ${turnInfo.color}`}>
                  {turnInfo.icon} {turnInfo.label} ({turnInfo.distM}m)
                </div>
              )}
              <div className="ml-auto rounded bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
                {routeDistM > 0 ? `${(routeDistM / 1000).toFixed(2)} km` : "Pick route"}
              </div>
            </div>

            <div className="flex items-center justify-center bg-[#0b1016] p-2">
              {graph && (
                <svg viewBox={`0 0 ${W} ${H}`} className="h-[460px] w-full rounded border border-zinc-800 bg-[#0b1016]">
                  <g stroke="#293544" strokeWidth="0.9" opacity="0.8">
                    {graph.edges.map((e, i) => {
                      const [x1, y1] = toSvg(e[0], e[1]);
                      const [x2, y2] = toSvg(e[2], e[3]);
                      return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
                    })}
                  </g>
                  <polyline points={polyStr(graph.corridor)} fill="none" stroke="#64748b" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
                  {activePath.length > 1 && (
                    <polyline points={polyStr(activePath)} fill="none" stroke="#f59e0b" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                  )}
                  {graph.stops.map((s) => {
                    const [sx, sy] = toSvg(s.x, s.y);
                    const isFrom = s.id === fromId;
                    const isTo = s.id === toId;
                    return (
                      <g key={s.id} className="cursor-pointer" onClick={() => setToId(s.id)}>
                        <circle cx={sx} cy={sy} r={isFrom || isTo ? 7.5 : 5.5} fill={isFrom ? "#10b981" : isTo ? "#f43f5e" : "#e2e8f0"} stroke="#09090b" strokeWidth="2" />
                        <text x={sx + 9} y={sy + 4} fontSize="11" fontWeight={isFrom || isTo ? 700 : 500} fill={isFrom ? "#34d399" : isTo ? "#fb7185" : "#e4e4e7"}>{s.label}</text>
                      </g>
                    );
                  })}
                  {vehicle && (() => {
                    const [vx, vy] = toSvg(vehicle.x, vehicle.y);
                    return (
                      <g transform={`translate(${vx}, ${vy})`}>
                        <circle r="7" fill="#38bdf8" stroke="#ffffff" strokeWidth="2" />
                      </g>
                    );
                  })()}
                </svg>
              )}
            </div>

            {routeStops.length > 0 && (
              <div className="border-t border-zinc-800 bg-zinc-900/60 px-5 py-2 text-xs text-zinc-300">
                <span className="font-semibold text-amber-400">Route: </span>
                {routeStops.map((s) => s.label).join("  →  ")}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
