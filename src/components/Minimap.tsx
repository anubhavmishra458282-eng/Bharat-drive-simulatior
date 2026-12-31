import React, { useEffect, useRef } from 'react';
import {
  KANPUR_LANDMARKS,
  ROAD_LINES,
  type ActiveMissionState,
} from '../game/types';

interface MinimapProps {
  x: number;
  z: number;
  yaw: number;
  traffic: Array<{ x: number; z: number; kind: string }>;
  activeMission: ActiveMissionState | null;
  currentLandmark: string;
}

export const Minimap: React.FC<MinimapProps> = ({
  x,
  z,
  yaw,
  traffic,
  activeMission,
  currentLandmark,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 152;
    const half = size / 2;
    const scale = 0.255; // world meters -> px

    ctx.clearRect(0, 0, size, size);

    // Circular radar mask background
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#0f141b';
    ctx.fillRect(0, 0, size, size);

    const toPx = (wx: number, wz: number): [number, number] => [
      half + (wx - x) * scale,
      half + (wz - z) * scale,
    ];

    // Draw Kanpur roads
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 6;
    for (const r of ROAD_LINES) {
      const [, py] = toPx(0, r);
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(size, py);
      ctx.stroke();

      const [px] = toPx(r, 0);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, size);
      ctx.stroke();
    }

    // Highlight main corridors (Kalpi Rd & Mall Rd)
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 8;
    const [, cy0] = toPx(0, 0);
    ctx.beginPath();
    ctx.moveTo(0, cy0);
    ctx.lineTo(size, cy0);
    ctx.stroke();
    const [cx0] = toPx(0, 0);
    ctx.beginPath();
    ctx.moveTo(cx0, 0);
    ctx.lineTo(cx0, size);
    ctx.stroke();

    // Bada Chauraha roundabout ring
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx0, cy0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Traffic dots
    for (const t of traffic) {
      const [tx, tz] = toPx(t.x, t.z);
      if (tx < 0 || tx > size || tz < 0 || tz > size) continue;
      ctx.fillStyle =
        t.kind === 'auto' ? '#facc15' : t.kind === 'bus' ? '#ef4444' : '#94a3b8';
      ctx.fillRect(tx - 1.5, tz - 1.5, 3, 3);
    }

    // Landmarks
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    for (const lm of KANPUR_LANDMARKS) {
      const [lx, lz] = toPx(lm.x, lm.z);
      if (lx < -12 || lx > size + 12 || lz < -12 || lz > size + 12) continue;
      ctx.fillStyle = lm.color;
      ctx.beginPath();
      ctx.arc(lx, lz, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active Mission route line & waypoint marker
    if (activeMission && activeMission.status === 'active') {
      const wp = activeMission.mission.waypoints[activeMission.waypointIndex];
      if (wp) {
        const [wx, wz] = toPx(wp.x, wp.z);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(half, half);
        ctx.lineTo(wx, wz);
        ctx.stroke();
        ctx.setLineDash([]);

        // Clamp marker to rim if outside radar
        const dx = wx - half;
        const dy = wz - half;
        const dist = Math.hypot(dx, dy);
        const mx = dist > half - 10 ? half + (dx / dist) * (half - 10) : wx;
        const my = dist > half - 10 ? half + (dy / dist) * (half - 10) : wz;
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(mx, my, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Player heading arrow (always centered; forward = -sin(yaw), -cos(yaw))
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    // Outer bezel ring
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(half, half, half - 1.5, 0, Math.PI * 2);
    ctx.stroke();

    // Compass N label
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', half, 13);
  }, [x, z, yaw, traffic, activeMission]);

  return (
    <div className="flex flex-col items-center gap-1.5 pointer-events-none">
      <div className="relative w-[152px] h-[152px] rounded-full shadow-xl bg-[#0f141b]">
        <canvas ref={canvasRef} width={152} height={152} className="block w-full h-full rounded-full" />
      </div>
      <div className="px-2.5 py-0.5 rounded bg-[#0c0f14]/88 border border-white/10 text-[11px] font-medium text-slate-200 tracking-wide whitespace-nowrap">
        {currentLandmark}
      </div>
    </div>
  );
};
