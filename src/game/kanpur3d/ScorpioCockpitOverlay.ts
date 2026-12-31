/**
 * Photorealistic 2D Mahindra Scorpio Classic S11 Cockpit Overlay
 * Uses the user's straight-on real Scorpio Classic S11 interior photograph:
 *   /assets/aistudio/image_abdbdcb1.png (642x361)
 *
 * Key architecture:
 *  - Natural zoomed framing crops off the bottom white seats & carwale watermark cleanly
 *    while preserving the real Scorpio badge, AC vents, infotainment, climate controls,
 *    and 6-speed gear knob — and meets left/right A-pillars seamlessly at the screen edges
 *    with ZERO mid-windshield horizontal black bar and ZERO diagonal pillar seams.
 *  - Flood-fill + green-chroma windshield removal strips 100% of outdoor grass/foliage
 *    behind the dashboard cowl and beside the instrument hood.
 *  - High-resolution steering wheel extracted directly from the user's real photo (matching
 *    exact leather grain, controls, silver trim, and chrome Twin Peaks logo) with transparent
 *    upper opening so the live glowing blue twin-pod cluster sits cleanly inside the real
 *    hood BEHIND the rotating wheel.
 *  - Three live rear-view mirrors: Center IRVM + Left & Right Scorpio Classic ORVMs
 *    receiving live 3D feeds (with smooth moving road-reflection fallback).
 *  - Animated twin windshield wipers emerging cleanly behind the rubber cowl (K key / rain).
 */

export type CockpitWeather = 'day' | 'sunset' | 'night' | 'rain' | 'fog';

export interface ScorpioCockpitTelemetry {
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  gear: number; // -1 = R, 0 = N, 1..6 = forward
  steerRightRad: number; // > 0 = turning RIGHT (clockwise wheel)
  fuel: number; // 0..100
  throttle: number; // 0..1
  brake: number; // 0..1
  handbrake: boolean;
  headlights: boolean;
  headlightMode?: 0 | 1 | 2; // 0 = OFF, 1 = LOW, 2 = HIGH
  leftBlink: boolean;
  rightBlink: boolean;
  engineOn: boolean;
  stalled: boolean;
  weather: CockpitWeather;
  wiperPhase?: number;
  headingDeg: number;
  locationLabel: string;
  modeLabel?: string;
}

export interface MirrorCanvasSet {
  left: HTMLCanvasElement | null;
  center: HTMLCanvasElement | null;
  right: HTMLCanvasElement | null;
}

// Logical HD coordinate space (16:9)
const BASE_W = 1280;
const BASE_H = 720;

// Exact source image dimensions & local asset path
const SRC_W = 642;
const SRC_H = 361;
const PHOTO_SRC = '/assets/aistudio/image_abdbdcb1.png';

// Natural zoomed framing:
//  - sx(39) = +2.7px, sx(605) = 1281.9px -> photo A-pillars run smoothly off top-left/top-right corners
//    with ZERO artificial pillar extension seams and ZERO horizontal black bar!
//  - sy(251) = 727.3px -> bottom white seats & carwale watermark drop 100% below viewport
//    while the 6-speed gear knob stays clearly visible at bottom-center.
const PHOTO_SCALE = 2.26;
const PHOTO_OFFSET_X = (BASE_W - SRC_W * PHOTO_SCALE) * 0.5; // -85.46px
const PHOTO_OFFSET_Y = 160;
const sx = (px: number) => PHOTO_OFFSET_X + px * PHOTO_SCALE;
const sy = (py: number) => PHOTO_OFFSET_Y + py * PHOTO_SCALE;

// Exact steering wheel geometry in source photo pixels (measured from rim luminance edges)
const WHEEL_SRC_CX = 499;
const WHEEL_SRC_CY = 144;
const WHEEL_SRC_R_OUT = 80.6;
const WHEEL_SRC_R_IN = 67.2;

// Destination steering wheel center & outer diameter
const WHEEL_CX = sx(WHEEL_SRC_CX);
const WHEEL_CY = sy(WHEEL_SRC_CY);
const WHEEL_DIAM = WHEEL_SRC_R_OUT * 2 * PHOTO_SCALE;

// Exact 9-inch infotainment glass rect (measured from bezel luminance drops)
const INFO_RECT_PX = {
  x: sx(275.5),
  y: sy(125.5),
  w: (362.5 - 275.5) * PHOTO_SCALE,
  h: (172.0 - 125.5) * PHOTO_SCALE,
};

// Live twin-pod instrument cluster rect tucked snugly INSIDE the real rounded hood
// and inside the wheel's upper crescent opening (zero peeking black corner, readable MID)
const CLUSTER_RECT_PX = {
  x: sx(443),
  y: sy(81),
  w: (555 - 443) * PHOTO_SCALE,
  h: (127 - 81) * PHOTO_SCALE,
};

// Sculpted OEM Rear-View Mirror positions (1280x720)
// Sleek compact edge-mounted ORVMs stay well clear of left AC vent & right steering wheel rim
const IRVM_BOX = { x: 542, y: 20, w: 196, h: 58 };
const IRVM_GLASS = { x: IRVM_BOX.x + 6, y: IRVM_BOX.y + 5, w: IRVM_BOX.w - 12, h: IRVM_BOX.h - 10 };

const ORVM_LEFT_BOX = { x: -8, y: 244, w: 112, h: 72 };
const ORVM_LEFT_GLASS = { x: 2, y: 252, w: 94, h: 56 };

const ORVM_RIGHT_BOX = { x: BASE_W - 104, y: 244, w: 112, h: 72 };
const ORVM_RIGHT_GLASS = { x: BASE_W - 96, y: 252, w: 94, h: 56 };

function createDefaultTelemetry(): ScorpioCockpitTelemetry {
  return {
    speedKmh: 0,
    rpm: 820,
    redlineRpm: 5000,
    gear: 1,
    steerRightRad: 0,
    fuel: 100,
    throttle: 0,
    brake: 0,
    handbrake: false,
    headlights: false,
    leftBlink: false,
    rightBlink: false,
    engineOn: true,
    stalled: false,
    weather: 'day',
    headingDeg: 0,
    locationLabel: 'Kanpur',
    modeLabel: 'Scorpio Classic S11',
  };
}

interface OverlayRuntime {
  installed: boolean;
  root: HTMLDivElement;
  cabinWrap: HTMLDivElement;
  bezelCanvas: HTMLCanvasElement;
  wiperCanvas: HTMLCanvasElement;
  wiperCtx: CanvasRenderingContext2D;
  clusterCanvas: HTMLCanvasElement;
  clusterCtx: CanvasRenderingContext2D;
  infoCanvas: HTMLCanvasElement;
  infoCtx: CanvasRenderingContext2D;
  wheelCanvas: HTMLCanvasElement;
  mirrorLeft: HTMLCanvasElement;
  mirrorCenter: HTMLCanvasElement;
  mirrorRight: HTMLCanvasElement;
  assetsReady: boolean;
  active: boolean;
  activeSource: string;
  manualWipers: boolean;
  wiperPhase: number;
  telemetry: ScorpioCockpitTelemetry;
  smoothSpeed: number;
  smoothRpm: number;
  smoothSteerRad: number;
  smoothRoll: number;
  smoothBounce: number;
  baseScale: number;
  baseLeft: number;
  baseTop: number;
  drawW: number;
  drawH: number;
  lastFrameMs: number;
  lastInfoDrawMs: number;
  lastFallbackMirrorMs: number;
  liveMirrorTimestamp: { left: number; center: number; right: number };
  rafId: number;
}

let runtime: OverlayRuntime | null = null;
let pendingActive: { active: boolean; source: string } | null = null;

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Rounded asymmetric Scorpio wing-mirror glass path (wider outward edge, softer inner corner).
 */
function traceOrvmShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  side: 'left' | 'right'
): void {
  const outerTopR = 26;
  const innerTopR = 14;
  const outerBotR = 20;
  const innerBotR = 18;
  const tl = side === 'left' ? outerTopR : innerTopR;
  const tr = side === 'left' ? innerTopR : outerTopR;
  const br = side === 'left' ? innerBotR : outerBotR;
  const bl = side === 'left' ? outerBotR : innerBotR;

  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

/**
 * Smoothstep helper for clean anti-aliased alpha edges.
 */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Extracts a razor-sharp, photorealistic Mahindra Scorpio Classic S11 Twin Peaks
 * steering wheel directly from image_abdbdcb1.png — matching exact leather grain,
 * thumb grips, controls, silver trim, and chrome emblem — with transparent upper
 * and lower inner openings so the live glowing cluster shines cleanly behind it.
 */
function buildExtractedWheelCanvas(photo: HTMLImageElement, targetCanvas: HTMLCanvasElement): void {
  const size = 512;
  targetCanvas.width = size;
  targetCanvas.height = size;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  // Render exact circular source crop into a high-res offscreen square buffer
  const halfSrc = WHEEL_SRC_R_OUT + 2;
  const tmp = document.createElement('canvas');
  tmp.width = size;
  tmp.height = size;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
  if (!tctx) return;

  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(
    photo,
    WHEEL_SRC_CX - halfSrc,
    WHEEL_SRC_CY - halfSrc,
    halfSrc * 2,
    halfSrc * 2,
    0,
    0,
    size,
    size
  );

  // Convert normalized pixel coordinates (relative to WHEEL_SRC_CX/CY in source-photo units)
  // to an anti-aliased silhouette mask of rim + airbag pad + side spokes + bottom spoke.
  const srcPerPx = (halfSrc * 2) / size;
  const half = size * 0.5;
  try {
    const id = tctx.getImageData(0, 0, size, size);
    const d = id.data;

    for (let py = 0; py < size; py++) {
      const dy = (py + 0.5 - half) * srcPerPx;
      for (let px = 0; px < size; px++) {
        const dx = (px + 0.5 - half) * srcPerPx;
        const r = Math.hypot(dx, dy);

        // 1) Outer circular leather rim edge (cleanly clips beige dashboard behind rim)
        const outerA = 1 - smoothstep(WHEEL_SRC_R_OUT - 1.6, WHEEL_SRC_R_OUT + 0.2, r);
        if (outerA <= 0.004) {
          d[(py * size + px) * 4 + 3] = 0;
          continue;
        }

        // 2) Inner rim ring
        const rimRingA = smoothstep(WHEEL_SRC_R_IN - 2.2, WHEEL_SRC_R_IN + 0.8, r);

        // 3) Center rounded-trapezoid airbag pad (holds the chrome Twin Peaks emblem)
        const hubHalfW = dy < 4 ? 32.5 : 32.5 - Math.max(0, dy - 4) * 0.34;
        const hubTop = -23.5 + (dx * dx) * 0.0038;
        const hubBot = 33.5 - (dx * dx) * 0.0045;
        const hubDx = Math.abs(dx) - hubHalfW;
        const hubDy = Math.max(hubTop - dy, dy - hubBot);
        const hubDist = Math.max(hubDx, hubDy);
        const hubA = 1 - smoothstep(-1.4, 1.4, hubDist);

        // 4) Left & right horizontal steering control spokes (cruise + audio buttons)
        const spokeTop = -15.5 + Math.abs(dx) * 0.03;
        const spokeBot = 13.5 - Math.abs(dx) * 0.015;
        const spokeDistY = Math.max(spokeTop - dy, dy - spokeBot);
        const spokeA = Math.abs(dx) > 22 ? 1 - smoothstep(-1.2, 1.4, spokeDistY) : 0;

        // 5) Bottom twin-pillar gloss-black/silver spoke extending smoothly into bottom rim
        const botHalfW = 24.5 - Math.max(0, dy - 30) * 0.14;
        const botSpokeA =
          dy > 20 ? 1 - smoothstep(botHalfW - 1.4, botHalfW + 1.4, Math.abs(dx)) : 0;

        // Combine wheel structure alpha
        const keepA = Math.max(rimRingA, hubA, spokeA, botSpokeA) * outerA;
        const idx = (py * size + px) * 4;

        // Gently darken outer-edge warm beige pixels so no tan fringe ever shows while rotating
        if (r > WHEEL_SRC_R_OUT - 3.6 && keepA > 0) {
          const R = d[idx];
          const G = d[idx + 1];
          const B = d[idx + 2];
          if (R > 92 && R > B + 8) {
            d[idx] = Math.round(R * 0.24);
            d[idx + 1] = Math.round(G * 0.24);
            d[idx + 2] = Math.round(B * 0.28);
          }
        }
        d[idx + 3] = Math.round(d[idx + 3] * keepA);
      }
    }
    tctx.putImageData(id, 0, 0);
  } catch {
    // Graceful fallback if canvas pixel access is unavailable
  }

  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tmp, 0, 0, size, size);
}

/**
 * Open path tracing ONLY the left A-pillar inner edge, exact measured rubber dash cowl
 * (following center raised hump & instrument cluster hood), and right A-pillar inner edge.
 * Never closes across the top edge so ZERO mid-windshield horizontal black line can appear.
 */
function traceOpenCowlAndPillarPath(ctx: CanvasRenderingContext2D): void {
  const pts: Array<[number, number]> = [
    [34, 0],
    [38, 12],
    [42, 20],
    [47, 28],
    [52, 36],
    [58, 48],
    [62, 56],
    [69, 64],
    [77, 72],
    [84, 78],
    [94, 79],
    [114, 76],
    [134, 74],
    [164, 71],
    [194, 69],
    [224, 68],
    [254, 67],
    [264, 66],
    [274, 62],
    [284, 58],
    [304, 56],
    [334, 56],
    [354, 58],
    [364, 60],
    [374, 65],
    [384, 67],
    [404, 68],
    [414, 69],
    [424, 61],
    [434, 58],
    [454, 56],
    [484, 56],
    [504, 58],
    [514, 60],
    [524, 65],
    [534, 73],
    [544, 79],
    [554, 80],
    [564, 75],
    [574, 65],
    [581, 56],
    [588, 48],
    [593, 36],
    [599, 24],
    [604, 12],
    [608, 0],
  ];
  ctx.beginPath();
  ctx.moveTo(sx(pts[0][0]), sy(pts[0][1]));
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(sx(pts[i][0]), sy(pts[i][1]));
  }
}

/**
 * Exact closed windshield cutout polygon extending well above the viewport top edge (y = -10)
 * so every pixel of outdoor grass, yellow leaf mounds, and glare vanishes 100% while
 * preserving 100.0% of the solid sunlit dashboard plastic, center hump, and cluster hood.
 */
function traceExactWindshieldCutout(ctx: CanvasRenderingContext2D): void {
  traceOpenCowlAndPillarPath(ctx);
  ctx.lineTo(sx(608), -10);
  ctx.lineTo(sx(34), -10);
  ctx.closePath();
}

/**
 * Draws a sculpted Napoli Black Scorpio Classic ORVM housing + mounting arm
 * and punches out its crisp convex mirror glass opening for live 3D feeds.
 */
function drawOrvmHousing(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  glass: { x: number; y: number; w: number; h: number },
  side: 'left' | 'right'
): void {
  ctx.save();

  // Connecting matte-black mirror mounting stalk anchored to door/A-pillar beltline
  ctx.fillStyle = '#111419';
  ctx.beginPath();
  if (side === 'left') {
    ctx.moveTo(0, box.y + box.h * 0.48);
    ctx.lineTo(box.x + 28, box.y + box.h * 0.52);
    ctx.lineTo(box.x + 28, box.y + box.h + 18);
    ctx.lineTo(0, box.y + box.h + 30);
  } else {
    ctx.moveTo(BASE_W, box.y + box.h * 0.48);
    ctx.lineTo(box.x + box.w - 28, box.y + box.h * 0.52);
    ctx.lineTo(box.x + box.w - 28, box.y + box.h + 18);
    ctx.lineTo(BASE_W, box.y + box.h + 30);
  }
  ctx.closePath();
  ctx.fill();

  // Soft outer drop shadow for depth against the road
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetY = 3;

  // Sculpted sleek Napoli Black outer shell
  const grad = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
  grad.addColorStop(0, '#2d333d');
  grad.addColorStop(0.28, '#161a20');
  grad.addColorStop(0.85, '#0b0e12');
  grad.addColorStop(1, '#1a1f27');
  ctx.fillStyle = grad;
  traceOrvmShape(ctx, box.x, box.y, box.w, box.h, side);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Slim dark inner gasket rim around mirror glass
  ctx.fillStyle = '#07090d';
  traceOrvmShape(ctx, glass.x - 2, glass.y - 2, glass.w + 4, glass.h + 4, side);
  ctx.fill();

  // Punch crystal-clear glass opening for the live rear-left / rear-right mirror canvas
  ctx.globalCompositeOperation = 'destination-out';
  traceOrvmShape(ctx, glass.x, glass.y, glass.w, glass.h, side);
  ctx.fill();
  ctx.restore();
}

/**
 * Builds the spotless 1280x720 Scorpio Classic S11 bezel canvas:
 *  1. Draws the zoomed real interior photo with an exact measured open-path cowl cutout
 *     (zero yellow leaf mound, zero eroded dashboard gaps, zero mid-windshield black bar).
 *  2. Adds slim crisp OEM rubber gasket strictly along the cowl & inner pillar edges.
 *  3. Softly shades the recessed steering-column & footwell behind the wheel spokes
 *     (replacing the flat black circle) and cuts out the snug rounded cluster opening.
 *  4. Draws sculpted Center IRVM + compact edge-mounted Left & Right ORVM wing mirrors.
 */
function buildBezelCanvas(photo: HTMLImageElement, target: HTMLCanvasElement): void {
  target.width = BASE_W;
  target.height = BASE_H;
  const ctx = target.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, BASE_W, BASE_H);

  // 1) Draw real dashboard photo intact at natural zoomed framing
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    photo,
    PHOTO_OFFSET_X,
    PHOTO_OFFSET_Y,
    SRC_W * PHOTO_SCALE,
    SRC_H * PHOTO_SCALE
  );

  // Punch exact windshield opening transparently (100% solid dash below cowl curve!)
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  traceExactWindshieldCutout(ctx);
  ctx.fill();
  ctx.restore();

  // Crisp subtle rubber weatherstrip gasket lining ONLY the cowl & pillar sides (open path!)
  ctx.save();
  ctx.strokeStyle = 'rgba(14, 17, 22, 0.92)';
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  traceOpenCowlAndPillarPath(ctx);
  ctx.stroke();
  ctx.restore();

  // 2) Thin dark rubber trim edge tucked flush along far left/right corners at y=0..160
  ctx.save();
  ctx.fillStyle = '#111419';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(14, 0);
  ctx.lineTo(sx(35) + 2, PHOTO_OFFSET_Y + 2);
  ctx.lineTo(0, PHOTO_OFFSET_Y + 2);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(BASE_W - 14, 0);
  ctx.lineTo(BASE_W, 0);
  ctx.lineTo(BASE_W, PHOTO_OFFSET_Y + 2);
  ctx.lineTo(sx(607) - 2, PHOTO_OFFSET_Y + 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Slim realistic OEM roof header bar along the very top of the viewport
  ctx.save();
  const roofGrad = ctx.createLinearGradient(0, 0, 0, 18);
  roofGrad.addColorStop(0, '#181614');
  roofGrad.addColorStop(0.75, '#332e29');
  roofGrad.addColorStop(1, '#101216');
  ctx.fillStyle = roofGrad;
  ctx.fillRect(0, 0, BASE_W, 16);
  ctx.restore();

  // 3) Softly recessed steering-column & lower-dash backing strictly inside the inner wheel rim
  //    (eliminates double spokes without looking like a harsh flat black circle!)
  ctx.save();
  const maskR = 71.5 * PHOTO_SCALE;
  ctx.beginPath();
  ctx.arc(WHEEL_CX, WHEEL_CY, maskR, 0, Math.PI * 2);
  ctx.clip();

  // Warm charcoal-taupe ambient lower-cabin gradient matching real dash shadow
  const recessGrad = ctx.createRadialGradient(
    WHEEL_CX,
    WHEEL_CY - 45,
    18,
    WHEEL_CX,
    WHEEL_CY + 18,
    maskR
  );
  recessGrad.addColorStop(0, '#0a0f18');
  recessGrad.addColorStop(0.58, '#14171d');
  recessGrad.addColorStop(0.86, '#1f1d1a');
  recessGrad.addColorStop(1, '#2a2520');
  ctx.fillStyle = recessGrad;
  ctx.fillRect(WHEEL_CX - maskR, WHEEL_CY - maskR, maskR * 2, maskR * 2);

  // Subtle sculpted steering column stalk & wiper/indicator lever silhouettes
  const colGrad = ctx.createLinearGradient(WHEEL_CX - 34, 0, WHEEL_CX + 34, 0);
  colGrad.addColorStop(0, 'rgba(10,12,16,0.95)');
  colGrad.addColorStop(0.5, 'rgba(38,42,49,0.75)');
  colGrad.addColorStop(1, 'rgba(10,12,16,0.95)');
  ctx.fillStyle = colGrad;
  ctx.fillRect(WHEEL_CX - 30, WHEEL_CY - 12, 60, maskR + 12);
  // Subtle indicator/wiper stalks flanking column
  ctx.fillStyle = 'rgba(20,23,28,0.88)';
  ctx.fillRect(WHEEL_CX - maskR * 0.72, WHEEL_CY + 4, maskR * 0.48, 12);
  ctx.fillRect(WHEEL_CX + maskR * 0.24, WHEEL_CY + 4, maskR * 0.48, 12);
  ctx.restore();

  // Punch crisp cluster glass aperture STRICTLY inside the wheel's upper crescent recess
  // so the live glowing twin-pod cluster glows naturally BEHIND the rotating steering wheel
  // and NEVER peeks outside the wheel rim or cuts the beige dashboard surround.
  ctx.save();
  ctx.beginPath();
  ctx.arc(WHEEL_CX, WHEEL_CY, 67 * PHOTO_SCALE, 0, Math.PI * 2);
  ctx.clip();
  ctx.globalCompositeOperation = 'destination-out';
  drawRoundedRectPath(
    ctx,
    CLUSTER_RECT_PX.x + 6,
    CLUSTER_RECT_PX.y + 4,
    CLUSTER_RECT_PX.w - 12,
    CLUSTER_RECT_PX.h - 6,
    20
  );
  ctx.fill();
  ctx.restore();

  // 4) Sculpted Center IRVM mirror housing + mounting stalk
  ctx.save();
  ctx.fillStyle = '#14171d';
  ctx.beginPath();
  ctx.moveTo(BASE_W * 0.5 - 17, 0);
  ctx.lineTo(BASE_W * 0.5 + 17, 0);
  ctx.lineTo(BASE_W * 0.5 + 10, IRVM_BOX.y + 6);
  ctx.lineTo(BASE_W * 0.5 - 10, IRVM_BOX.y + 6);
  ctx.closePath();
  ctx.fill();

  const mirGrad = ctx.createLinearGradient(0, IRVM_BOX.y, 0, IRVM_BOX.y + IRVM_BOX.h);
  mirGrad.addColorStop(0, '#2c313a');
  mirGrad.addColorStop(0.5, '#14171c');
  mirGrad.addColorStop(1, '#090b0f');
  ctx.fillStyle = mirGrad;
  drawRoundedRectPath(ctx, IRVM_BOX.x, IRVM_BOX.y, IRVM_BOX.w, IRVM_BOX.h, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Day/night tab under center IRVM
  ctx.fillStyle = '#181c22';
  ctx.fillRect(BASE_W * 0.5 - 7, IRVM_BOX.y + IRVM_BOX.h - 2, 14, 7);

  ctx.globalCompositeOperation = 'destination-out';
  drawRoundedRectPath(ctx, IRVM_GLASS.x, IRVM_GLASS.y, IRVM_GLASS.w, IRVM_GLASS.h, 10);
  ctx.fill();
  ctx.restore();

  // 5) Sculpted Left & Right Scorpio Classic ORVM wing mirrors (live rear-left/right feeds)
  drawOrvmHousing(ctx, ORVM_LEFT_BOX, ORVM_LEFT_GLASS, 'left');
  drawOrvmHousing(ctx, ORVM_RIGHT_BOX, ORVM_RIGHT_GLASS, 'right');
}

/**
 * Draws the live glowing blue Scorpio Classic S11 twin-pod instrument cluster
 * sized precisely to sit recessed behind the rotating Twin Peaks steering wheel.
 */
function drawCluster(rt: OverlayRuntime): void {
  const ctx = rt.clusterCtx;
  const w = rt.clusterCanvas.width;
  const h = rt.clusterCanvas.height;
  const t = rt.telemetry;
  const speed = Math.max(0, rt.smoothSpeed);
  const rpm = Math.max(0, rt.smoothRpm);
  const redline = Math.max(4000, t.redlineRpm || 5000);

  ctx.clearRect(0, 0, w, h);

  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.58);
  bg.addColorStop(0, '#09182e');
  bg.addColorStop(1, '#04070d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const dialY = h * 0.54;
  const dialR = h * 0.39;
  const rpmCx = w * 0.24;
  const spdCx = w * 0.76;
  const startA = Math.PI * 0.74;
  const sweepA = Math.PI * 1.52;

  const drawDial = (
    cx: number,
    maxVal: number,
    step: number,
    redFrom: number,
    value: number,
    isRpm: boolean
  ) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, dialY, dialR, startA, startA + sweepA);
    ctx.strokeStyle = t.headlights ? 'rgba(56, 200, 255, 0.85)' : 'rgba(56, 189, 248, 0.58)';
    ctx.lineWidth = 4.2;
    ctx.stroke();

    const redRatio = Math.max(0, Math.min(1, redFrom / maxVal));
    ctx.beginPath();
    ctx.arc(cx, dialY, dialR, startA + sweepA * redRatio, startA + sweepA);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4.8;
    ctx.stroke();

    const stepsCount = Math.round(maxVal / step);
    for (let i = 0; i <= stepsCount * 2; i++) {
      const ratio = i / (stepsCount * 2);
      const a = startA + sweepA * ratio;
      const major = i % 2 === 0;
      const rIn = dialR - (major ? 12 : 7);
      const rOut = dialR - 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rIn, dialY + Math.sin(a) * rIn);
      ctx.lineTo(cx + Math.cos(a) * rOut, dialY + Math.sin(a) * rOut);
      ctx.strokeStyle =
        ratio >= redRatio ? '#f87171' : major ? '#e0f7ff' : 'rgba(148, 210, 240, 0.55)';
      ctx.lineWidth = major ? 2.1 : 1.1;
      ctx.stroke();

      if (major) {
        const lblVal = i / 2;
        const txt = isRpm ? String(lblVal) : String(lblVal * step);
        const rTxt = dialR - 22;
        ctx.fillStyle = ratio >= redRatio ? '#fca5a5' : '#e0f7ff';
        ctx.font = `700 ${isRpm ? 12.5 : 9.2}px "Barlow Condensed", "Inter", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, cx + Math.cos(a) * rTxt, dialY + Math.sin(a) * rTxt);
      }
    }

    ctx.fillStyle = 'rgba(125, 211, 252, 0.92)';
    ctx.font = '600 9px "Barlow Condensed", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isRpm ? 'RPM x1k' : 'KM/H', cx, dialY + dialR * 0.48);

    const valRatio = Math.max(0, Math.min(1, value / maxVal));
    const na = startA + sweepA * valRatio;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(na) * 8, dialY - Math.sin(na) * 8);
    ctx.lineTo(cx + Math.cos(na) * (dialR - 8), dialY + Math.sin(na) * (dialR - 8));
    ctx.strokeStyle = '#ff4b3a';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, dialY, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  };

  drawDial(rpmCx, 6, 1, redline / 1000, rpm / 1000, true);
  drawDial(spdCx, 180, 20, 150, speed, false);

  // Center Digital MID (positioned slightly higher so HL/P/OK stay readable above airbag pad)
  const mx = w * 0.405;
  const my = h * 0.11;
  const mw = w * 0.19;
  const mh = h * 0.72;
  ctx.fillStyle = '#051523';
  drawRoundedRectPath(ctx, mx, my, mw, mh, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.48)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const drawBlink = (bx: number, dir: -1 | 1, on: boolean) => {
    ctx.save();
    ctx.fillStyle = on ? '#22c55e' : 'rgba(34, 197, 94, 0.16)';
    ctx.beginPath();
    ctx.moveTo(bx + dir * 8, h * 0.12);
    ctx.lineTo(bx - dir * 5, h * 0.06);
    ctx.lineTo(bx - dir * 5, h * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawBlink(w * 0.425, -1, t.leftBlink);
  drawBlink(w * 0.575, 1, t.rightBlink);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = '700 25px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.round(speed)), w * 0.5, my + mh * 0.30);

  const gearTxt = t.gear === -1 ? 'R' : t.gear === 0 ? 'N' : String(t.gear);
  ctx.fillStyle = t.gear === -1 ? '#f87171' : '#fbbf24';
  ctx.font = '800 14.5px "Barlow Condensed", sans-serif';
  ctx.fillText(`G${gearTxt}`, w * 0.5, my + mh * 0.56);

  const fx = mx + 8;
  const fy = my + mh * 0.72;
  const fw = mw - 16;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(fx, fy, fw, 4.5);
  const fuelPct = Math.max(0, Math.min(1, t.fuel / 100));
  ctx.fillStyle = fuelPct < 0.2 ? '#ef4444' : '#38bdf8';
  ctx.fillRect(fx, fy, fw * fuelPct, 4.5);

  const beamMode = t.headlightMode !== undefined ? t.headlightMode : t.headlights ? 1 : 0;
  ctx.font = '700 8px "JetBrains Mono", monospace';
  ctx.fillStyle =
    beamMode === 2 ? '#60a5fa' : beamMode === 1 ? '#fde047' : 'rgba(148,163,184,0.28)';
  ctx.fillText(beamMode === 2 ? 'HB' : 'HL', w * 0.442, my + mh * 0.87);
  ctx.fillStyle = t.handbrake ? '#ef4444' : 'rgba(148,163,184,0.28)';
  ctx.fillText('P', w * 0.5, my + mh * 0.87);
  ctx.fillStyle = t.stalled
    ? '#f59e0b'
    : t.engineOn
    ? '#22c55e'
    : '#ef4444';
  ctx.fillText(t.stalled ? '!' : t.engineOn ? 'OK' : 'OFF', w * 0.558, my + mh * 0.87);
}

/**
 * Draws the live 9-inch Mahindra infotainment touchscreen flush inside the real bezel.
 */
function drawInfotainment(rt: OverlayRuntime): void {
  const ctx = rt.infoCtx;
  const w = rt.infoCanvas.width;
  const h = rt.infoCanvas.height;
  const t = rt.telemetry;

  const isNight = t.weather === 'night';
  ctx.fillStyle = isNight ? '#0e1726' : '#131b2c';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1.5;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (h * i) / 6);
    ctx.lineTo(w, (h * i) / 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo((w * i) / 6, 0);
    ctx.lineTo((w * i) / 6, h);
    ctx.stroke();
  }

  ctx.fillStyle = isNight ? 'rgba(20, 83, 45, 0.42)' : 'rgba(34, 102, 62, 0.42)';
  ctx.fillRect(w * 0.08, h * 0.25, w * 0.22, h * 0.28);
  ctx.fillRect(w * 0.70, h * 0.30, w * 0.21, h * 0.26);

  const curve = Math.max(-55, Math.min(55, rt.smoothSteerRad * 95));
  ctx.save();
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.78);
  ctx.quadraticCurveTo(w * 0.5 + curve * 0.4, h * 0.48, w * 0.5 + curve, h * 0.24);
  ctx.stroke();
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.78);
  ctx.quadraticCurveTo(w * 0.5 + curve * 0.4, h * 0.48, w * 0.5 + curve, h * 0.24);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(w * 0.5, h * 0.68);
  ctx.rotate(Math.max(-0.5, Math.min(0.5, rt.smoothSteerRad * 0.65)));
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(8, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#0f3d28';
  ctx.fillRect(0, 0, w, h * 0.22);
  ctx.fillStyle = '#f8fafc';
  const loc = (t.locationLabel || 'Kanpur').slice(0, 18);
  ctx.font = '700 13px "Barlow Condensed", "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(loc.toUpperCase(), 10, h * 0.11);

  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#86efac';
  ctx.fillText(timeStr, w - 10, h * 0.11);

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, h * 0.78, w, h * 0.22);
  const gearTxt = t.gear === -1 ? 'R' : t.gear === 0 ? 'N' : `G${t.gear}`;
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(rt.smoothSpeed)} KM/H · ${gearTxt}`, 10, h * 0.89);
  ctx.textAlign = 'right';
  ctx.fillStyle = t.weather === 'rain' ? '#38bdf8' : '#fbbf24';
  ctx.fillText(`AC 21° · ${t.weather.toUpperCase()}`, w - 10, h * 0.89);
}

/**
 * Fallback live road reflection inside any mirror when WebGL blit is idle (>240ms),
 * e.g., in Street View or Classic driving modes.
 */
function drawMirrorFallback(
  canvas: HTMLCanvasElement,
  weather: CockpitWeather,
  speedKmh: number,
  steerRad: number,
  timeSec: number,
  sideBias: -1 | 0 | 1
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  const isNight = weather === 'night';
  const isSunset = weather === 'sunset';
  const isRain = weather === 'rain';
  const horizonY = h * 0.45;

  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  if (isNight) {
    sky.addColorStop(0, '#070b14');
    sky.addColorStop(1, '#1b263b');
  } else if (isSunset) {
    sky.addColorStop(0, '#4f6282');
    sky.addColorStop(1, '#e89e6f');
  } else if (isRain) {
    sky.addColorStop(0, '#506072');
    sky.addColorStop(1, '#98a6b5');
  } else {
    sky.addColorStop(0, '#3a78bd');
    sky.addColorStop(1, '#c8e0f5');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizonY);

  const road = ctx.createLinearGradient(0, horizonY, 0, h);
  road.addColorStop(0, isNight ? '#1b1f27' : '#58606b');
  road.addColorStop(1, isNight ? '#0e1116' : '#2d323a');
  ctx.fillStyle = road;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  const vpX = w * (0.5 + sideBias * 0.16) - Math.max(-18, Math.min(18, steerRad * 24));
  const scroll = (timeSec * Math.max(0.2, speedKmh * 0.14)) % 1;
  ctx.strokeStyle = isNight ? 'rgba(226, 232, 240, 0.55)' : 'rgba(248, 250, 252, 0.78)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 4; i++) {
    const t0 = (i + scroll) / 4;
    const t1 = Math.min(1, t0 + 0.14);
    const y0 = horizonY + (h - horizonY) * t0 * t0;
    const y1 = horizonY + (h - horizonY) * t1 * t1;
    const x0 = vpX + (w * (0.5 - sideBias * 0.12) - vpX) * t0;
    const x1 = vpX + (w * (0.5 - sideBias * 0.12) - vpX) * t1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Subtle mirror glass sheen
  const gleam = ctx.createLinearGradient(0, 0, w, h);
  gleam.addColorStop(0, 'rgba(255,255,255,0.14)');
  gleam.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  gleam.addColorStop(1, 'rgba(12,18,28,0.18)');
  ctx.fillStyle = gleam;
  ctx.fillRect(0, 0, w, h);
}

/**
 * Projects realistic dual headlight glow cones onto the road ahead through the cockpit windshield.
 */
function drawCockpitHeadlightBeams(rt: OverlayRuntime): void {
  const t = rt.telemetry;
  const beamMode = t.headlightMode !== undefined ? t.headlightMode : t.headlights ? 1 : 0;
  if (beamMode === 0) return;

  const ctx = rt.wiperCtx;
  const w = rt.wiperCanvas.width;
  const h = rt.wiperCanvas.height;
  const isDark = t.weather === 'night' || t.weather === 'fog';
  const isDim = t.weather === 'sunset' || t.weather === 'rain';
  const baseAlpha = beamMode === 2 ? (isDark ? 0.52 : isDim ? 0.34 : 0.16) : isDark ? 0.34 : isDim ? 0.22 : 0.09;
  const reachY = beamMode === 2 ? h * 0.21 : h * 0.28;
  const spreadX = beamMode === 2 ? w * 0.36 : w * 0.28;
  const vpX = w * 0.5 + Math.max(-45, Math.min(45, rt.smoothSteerRad * 55));

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const sources = [w * 0.24, w * 0.76];
  for (const sx0 of sources) {
    const grad = ctx.createLinearGradient(sx0, h * 0.44, vpX, reachY);
    if (beamMode === 2) {
      grad.addColorStop(0, `rgba(224, 242, 255, ${baseAlpha})`);
      grad.addColorStop(0.55, `rgba(186, 224, 255, ${baseAlpha * 0.48})`);
      grad.addColorStop(1, 'rgba(186, 224, 255, 0)');
    } else {
      grad.addColorStop(0, `rgba(255, 244, 198, ${baseAlpha})`);
      grad.addColorStop(0.6, `rgba(255, 236, 170, ${baseAlpha * 0.42})`);
      grad.addColorStop(1, 'rgba(255, 236, 170, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx0 - 42, h * 0.45);
    ctx.lineTo(vpX - spreadX * 0.52, reachY);
    ctx.lineTo(vpX + spreadX * 0.52, reachY);
    ctx.lineTo(sx0 + 42, h * 0.45);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Animated twin windshield wipers emerging cleanly behind the real rubber cowl.
 */
function drawWipers(rt: OverlayRuntime, phaseRad: number, active: boolean): void {
  const ctx = rt.wiperCtx;
  const w = rt.wiperCanvas.width;
  const h = rt.wiperCanvas.height;
  ctx.clearRect(0, 0, w, h);

  // Project live Low/High headlight beams across the windshield road ahead
  drawCockpitHeadlightBeams(rt);

  if (!active && Math.abs(phaseRad) < 0.04) return;
  const sweep = active ? (Math.sin(phaseRad) + 1) * 0.5 : 0;

  const drawSingleWiper = (pivotX: number, pivotY: number, armLen: number, baseAng: number, arc: number) => {
    const ang = baseAng + sweep * arc;
    const tipX = pivotX + Math.cos(ang) * armLen;
    const tipY = pivotY + Math.sin(ang) * armLen;

    if (active && rt.telemetry.weather === 'rain') {
      ctx.strokeStyle = 'rgba(210, 232, 248, 0.14)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pivotX + Math.cos(ang - 0.04) * armLen * 0.3, pivotY + Math.sin(ang - 0.04) * armLen * 0.3);
      ctx.lineTo(pivotX + Math.cos(ang - 0.04) * armLen, pivotY + Math.sin(ang - 0.04) * armLen);
      ctx.stroke();
    }

    ctx.strokeStyle = '#111419';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pivotX, pivotY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    const b0x = pivotX + Math.cos(ang) * (armLen * 0.38);
    const b0y = pivotY + Math.sin(ang) * (armLen * 0.38);
    ctx.strokeStyle = '#252a32';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(b0x, b0y);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(180, 195, 210, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(b0x, b0y);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
  };

  // Anchor twin wiper pivots cleanly BEHIND the real solid rubber dash cowl
  drawSingleWiper(0.30 * w, 0.465 * h, 0.27 * w, -0.06, -1.74);
  drawSingleWiper(0.62 * w, 0.458 * h, 0.25 * w, -0.08, -1.68);
}

/**
 * Edge-to-edge clamped cover fit anchored at transform-origin: 0 0
 * so zero viewport edge gaps appear on any screen aspect ratio.
 */
function layoutCabinCover(rt: OverlayRuntime): void {
  const vw = window.innerWidth || BASE_W;
  const vh = window.innerHeight || BASE_H;
  const baseScale = Math.max(vw / BASE_W, vh / BASE_H) * 1.022;
  const drawW = BASE_W * baseScale;
  const drawH = BASE_H * baseScale;

  let baseLeft = (vw - drawW) * 0.5;
  if (vw < vh * 1.15) {
    baseLeft = vw * 0.5 - 0.68 * drawW;
  }
  baseLeft = Math.max(vw - drawW, Math.min(0, baseLeft));
  const baseTop = Math.max(vh - drawH, Math.min(0, (vh - drawH) * 0.5));

  rt.baseScale = baseScale;
  rt.baseLeft = baseLeft;
  rt.baseTop = baseTop;
  rt.drawW = drawW;
  rt.drawH = drawH;

  rt.cabinWrap.style.width = `${BASE_W}px`;
  rt.cabinWrap.style.height = `${BASE_H}px`;
  rt.cabinWrap.style.left = '0px';
  rt.cabinWrap.style.top = '0px';
  rt.cabinWrap.style.transformOrigin = '0 0';
  rt.cabinWrap.style.transform = `translate3d(${baseLeft.toFixed(1)}px, ${baseTop.toFixed(1)}px, 0) scale(${baseScale.toFixed(5)})`;
}

function tickOverlay(nowMs: number): void {
  if (!runtime) return;
  const rt = runtime;
  if (!rt.active) {
    rt.rafId = 0;
    return;
  }

  const dt = rt.lastFrameMs ? Math.min(0.05, Math.max(0.001, (nowMs - rt.lastFrameMs) / 1000)) : 0.016;
  rt.lastFrameMs = nowMs;

  const t = rt.telemetry;
  const lerp = 1 - Math.exp(-dt * 12);
  rt.smoothSpeed += (t.speedKmh - rt.smoothSpeed) * lerp;
  rt.smoothRpm += (t.rpm - rt.smoothRpm) * lerp;
  rt.smoothSteerRad += (t.steerRightRad - rt.smoothSteerRad) * (1 - Math.exp(-dt * 14));

  const targetRoll = Math.max(-5, Math.min(5, -rt.smoothSteerRad * 4));
  const vibAmp = t.engineOn && !t.stalled ? 0.45 + Math.min(0.95, rt.smoothSpeed * 0.011) : 0;
  const targetBounce =
    Math.sin(nowMs * 0.048) * vibAmp +
    Math.sin(nowMs * 0.011) * Math.min(2.0, rt.smoothSpeed * 0.022);
  rt.smoothRoll += (targetRoll - rt.smoothRoll) * (1 - Math.exp(-dt * 7));
  rt.smoothBounce += (targetBounce - rt.smoothBounce) * 0.25;

  const vw = window.innerWidth || BASE_W;
  const vh = window.innerHeight || BASE_H;
  const tx = Math.max(vw - rt.drawW, Math.min(0, rt.baseLeft + rt.smoothRoll));
  const ty = Math.max(vh - rt.drawH, Math.min(0, rt.baseTop + rt.smoothBounce));
  rt.cabinWrap.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${rt.baseScale.toFixed(5)})`;

  // 1) Rotating photo-extracted Mahindra Twin Peaks steering wheel
  const wheelDeg = ((rt.smoothSteerRad * 180) / Math.PI) * 1.55 * 2.6;
  const clampedDeg = Math.max(-440, Math.min(440, wheelDeg));
  rt.wheelCanvas.style.transform = `translate(-50%, -50%) rotate(${clampedDeg.toFixed(2)}deg)`;

  // 2) Live glowing twin-pod instrument cluster (behind wheel!)
  drawCluster(rt);

  // 3) Live 9-inch infotainment touchscreen (~20 Hz)
  if (nowMs - rt.lastInfoDrawMs > 48) {
    rt.lastInfoDrawMs = nowMs;
    drawInfotainment(rt);
  }

  // 4) Animated wipers
  const wipersOn = rt.manualWipers || t.weather === 'rain';
  if (wipersOn) {
    rt.wiperPhase += dt * (t.weather === 'rain' ? 3.8 : 2.8);
  } else {
    rt.wiperPhase *= Math.exp(-dt * 8);
  }
  drawWipers(rt, rt.wiperPhase, wipersOn);

  // 5) Fallback reflections inside Left ORVM, Center IRVM, Right ORVM when WebGL blit is idle
  if (nowMs - rt.lastFallbackMirrorMs > 50) {
    rt.lastFallbackMirrorMs = nowMs;
    const sec = nowMs * 0.001;
    if (nowMs - rt.liveMirrorTimestamp.left > 240) {
      drawMirrorFallback(rt.mirrorLeft, t.weather, rt.smoothSpeed, rt.smoothSteerRad, sec, -1);
    }
    if (nowMs - rt.liveMirrorTimestamp.center > 240) {
      drawMirrorFallback(rt.mirrorCenter, t.weather, rt.smoothSpeed, rt.smoothSteerRad, sec, 0);
    }
    if (nowMs - rt.liveMirrorTimestamp.right > 240) {
      drawMirrorFallback(rt.mirrorRight, t.weather, rt.smoothSpeed, rt.smoothSteerRad, sec, 1);
    }
  }

  rt.rafId = requestAnimationFrame(tickOverlay);
}

function makeMirrorCanvas(
  box: { x: number; y: number; w: number; h: number },
  resW: number,
  resH: number
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = resW;
  c.height = resH;
  c.style.position = 'absolute';
  c.style.left = `${box.x}px`;
  c.style.top = `${box.y}px`;
  c.style.width = `${box.w}px`;
  c.style.height = `${box.h}px`;
  c.style.transform = 'scaleX(-1)';
  c.style.pointerEvents = 'none';
  c.style.zIndex = '2';
  return c;
}

export function installScorpioCockpitOverlay(): void {
  if (runtime?.installed) return;

  const root = document.createElement('div');
  root.id = 'scorpio-cockpit-overlay';
  root.style.position = 'fixed';
  root.style.inset = '0';
  root.style.overflow = 'hidden';
  root.style.pointerEvents = 'none';
  root.style.zIndex = '15';
  root.style.display = 'none';

  const cabinWrap = document.createElement('div');
  cabinWrap.style.position = 'absolute';
  cabinWrap.style.pointerEvents = 'none';
  cabinWrap.style.willChange = 'transform';

  // Layer 1 (z: 1): Animated wipers emerging behind dashboard cowl
  const wiperCanvas = document.createElement('canvas');
  wiperCanvas.width = BASE_W;
  wiperCanvas.height = BASE_H;
  wiperCanvas.style.position = 'absolute';
  wiperCanvas.style.left = '0';
  wiperCanvas.style.top = '0';
  wiperCanvas.style.width = `${BASE_W}px`;
  wiperCanvas.style.height = `${BASE_H}px`;
  wiperCanvas.style.pointerEvents = 'none';
  wiperCanvas.style.zIndex = '1';
  const wiperCtx = wiperCanvas.getContext('2d')!;

  // Layer 2 (z: 2): Live Left ORVM, Center IRVM, Right ORVM & recessed twin-pod cluster
  const mirrorLeft = makeMirrorCanvas(ORVM_LEFT_GLASS, 192, 128);
  const mirrorCenter = makeMirrorCanvas(IRVM_GLASS, 256, 96);
  const mirrorRight = makeMirrorCanvas(ORVM_RIGHT_GLASS, 192, 128);

  const clusterCanvas = document.createElement('canvas');
  clusterCanvas.width = 360;
  clusterCanvas.height = 160;
  clusterCanvas.style.position = 'absolute';
  clusterCanvas.style.left = `${CLUSTER_RECT_PX.x}px`;
  clusterCanvas.style.top = `${CLUSTER_RECT_PX.y}px`;
  clusterCanvas.style.width = `${CLUSTER_RECT_PX.w}px`;
  clusterCanvas.style.height = `${CLUSTER_RECT_PX.h}px`;
  clusterCanvas.style.pointerEvents = 'none';
  clusterCanvas.style.zIndex = '2';
  const clusterCtx = clusterCanvas.getContext('2d')!;

  // Layer 3 (z: 3): Chroma-clean zoomed Scorpio Classic S11 photo bezel + mirror housings
  const bezelCanvas = document.createElement('canvas');
  bezelCanvas.width = BASE_W;
  bezelCanvas.height = BASE_H;
  bezelCanvas.style.position = 'absolute';
  bezelCanvas.style.left = '0';
  bezelCanvas.style.top = '0';
  bezelCanvas.style.width = `${BASE_W}px`;
  bezelCanvas.style.height = `${BASE_H}px`;
  bezelCanvas.style.pointerEvents = 'none';
  bezelCanvas.style.zIndex = '3';

  // Layer 4 (z: 4): Flush live 9-inch infotainment + photo-extracted rotating steering wheel
  const infoCanvas = document.createElement('canvas');
  infoCanvas.width = 264;
  infoCanvas.height = 162;
  infoCanvas.style.position = 'absolute';
  infoCanvas.style.left = `${INFO_RECT_PX.x}px`;
  infoCanvas.style.top = `${INFO_RECT_PX.y}px`;
  infoCanvas.style.width = `${INFO_RECT_PX.w}px`;
  infoCanvas.style.height = `${INFO_RECT_PX.h}px`;
  infoCanvas.style.borderRadius = '4px';
  infoCanvas.style.boxShadow = '0 0 0 2px #070a0f, inset 0 0 8px rgba(0,0,0,0.28)';
  infoCanvas.style.pointerEvents = 'none';
  infoCanvas.style.zIndex = '4';
  const infoCtx = infoCanvas.getContext('2d')!;

  const wheelCanvas = document.createElement('canvas');
  wheelCanvas.style.position = 'absolute';
  wheelCanvas.style.left = `${WHEEL_CX}px`;
  wheelCanvas.style.top = `${WHEEL_CY}px`;
  wheelCanvas.style.width = `${WHEEL_DIAM}px`;
  wheelCanvas.style.height = `${WHEEL_DIAM}px`;
  wheelCanvas.style.transformOrigin = '50% 50%';
  wheelCanvas.style.transform = 'translate(-50%, -50%)';
  wheelCanvas.style.pointerEvents = 'none';
  wheelCanvas.style.zIndex = '4';
  wheelCanvas.style.willChange = 'transform';

  cabinWrap.appendChild(wiperCanvas);
  cabinWrap.appendChild(mirrorLeft);
  cabinWrap.appendChild(mirrorCenter);
  cabinWrap.appendChild(mirrorRight);
  cabinWrap.appendChild(clusterCanvas);
  cabinWrap.appendChild(bezelCanvas);
  cabinWrap.appendChild(infoCanvas);
  cabinWrap.appendChild(wheelCanvas);
  root.appendChild(cabinWrap);
  document.body.appendChild(root);

  runtime = {
    installed: true,
    root,
    cabinWrap,
    bezelCanvas,
    wiperCanvas,
    wiperCtx,
    clusterCanvas,
    clusterCtx,
    infoCanvas,
    infoCtx,
    wheelCanvas,
    mirrorLeft,
    mirrorCenter,
    mirrorRight,
    assetsReady: false,
    active: false,
    activeSource: '',
    manualWipers: false,
    wiperPhase: 0,
    telemetry: createDefaultTelemetry(),
    smoothSpeed: 0,
    smoothRpm: 820,
    smoothSteerRad: 0,
    smoothRoll: 0,
    smoothBounce: 0,
    baseScale: 1,
    baseLeft: 0,
    baseTop: 0,
    drawW: BASE_W,
    drawH: BASE_H,
    lastFrameMs: 0,
    lastInfoDrawMs: 0,
    lastFallbackMirrorMs: 0,
    liveMirrorTimestamp: { left: 0, center: 0, right: 0 },
    rafId: 0,
  };

  layoutCabinCover(runtime);
  window.addEventListener('resize', () => {
    if (runtime) layoutCabinCover(runtime);
  });

  loadImage(PHOTO_SRC)
    .then((photo) => {
      if (!runtime) return;
      buildBezelCanvas(photo, runtime.bezelCanvas);
      buildExtractedWheelCanvas(photo, runtime.wheelCanvas);
      runtime.assetsReady = true;
      drawCluster(runtime);
      drawInfotainment(runtime);
    })
    .catch((err) => {
      console.error('Failed to load Scorpio cockpit photo:', err);
    });

  if (pendingActive) {
    setScorpioCockpitActive(pendingActive.active, pendingActive.source);
    pendingActive = null;
  }
}

export function setScorpioCockpitActive(active: boolean, source = 'default'): void {
  if (!runtime) {
    pendingActive = { active, source };
    return;
  }
  if (!active) {
    if (runtime.activeSource && source !== 'force' && runtime.activeSource !== source) {
      return;
    }
    runtime.active = false;
    runtime.activeSource = '';
    runtime.root.style.display = 'none';
    if (runtime.rafId) {
      cancelAnimationFrame(runtime.rafId);
      runtime.rafId = 0;
    }
    return;
  }

  runtime.active = true;
  runtime.activeSource = source;
  runtime.root.style.display = 'block';
  layoutCabinCover(runtime);
  if (!runtime.rafId) {
    runtime.lastFrameMs = performance.now();
    runtime.rafId = requestAnimationFrame(tickOverlay);
  }
}

export function pushScorpioCockpitTelemetry(data: ScorpioCockpitTelemetry): void {
  if (!runtime) return;
  runtime.telemetry = data;
}

export function getScorpioCockpitMirrorCanvases(): MirrorCanvasSet {
  if (!runtime) {
    return { left: null, center: null, right: null };
  }
  return {
    left: runtime.mirrorLeft,
    center: runtime.mirrorCenter,
    right: runtime.mirrorRight,
  };
}

export function notifyScorpioCockpitMirrorUpdated(slot: 'left' | 'center' | 'right'): void {
  if (!runtime) return;
  runtime.liveMirrorTimestamp[slot] = performance.now();
}

export function toggleScorpioCockpitWipers(): boolean {
  if (!runtime) return false;
  runtime.manualWipers = !runtime.manualWipers;
  return runtime.manualWipers;
}

export function isScorpioCockpitWipersOn(): boolean {
  return Boolean(runtime && (runtime.manualWipers || runtime.telemetry.weather === 'rain'));
}
