import * as THREE from 'three';
import {
  PAINT_SWATCHES,
  VEHICLE_SPECS,
  WHEEL_STYLES,
  type VehicleId,
  type WheelStyle,
} from './types';
import type { TextureLibrary } from './textures';

export interface PlayerVehicleRig {
  id: VehicleId;
  root: THREE.Group;
  bodyGroup: THREE.Group; // pitches/rolls/bounces on suspension
  wheels: THREE.Group[]; // [FL, FR, RL, RR] (for auto: [F, RL, RR])
  wheelSteerPivots: THREE.Group[]; // front wheel steering pivots
  steeringWheel: THREE.Group;
  gearLever: THREE.Group;
  handbrakeLever: THREE.Group;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  headlightMeshes: THREE.MeshBasicMaterial;
  headlightBeams: THREE.SpotLight[];
  brakeLightMat: THREE.MeshBasicMaterial;
  leftBlinkMat: THREE.MeshBasicMaterial;
  rightBlinkMat: THREE.MeshBasicMaterial;
  paintMaterial: THREE.MeshPhysicalMaterial;
  rimMaterial: THREE.MeshStandardMaterial;
  clusterCanvas: HTMLCanvasElement;
  clusterCtx: CanvasRenderingContext2D;
  clusterTexture: THREE.CanvasTexture;
  updateCluster: (params: {
    speedKmh: number;
    rpm: number;
    redlineRpm: number;
    gear: number;
    fuel: number;
    headlights: boolean;
    leftBlink: boolean;
    rightBlink: boolean;
    handbrake: boolean;
  }) => void;
  setPaint: (swatchId: string) => void;
  setWheelStyle: (style: WheelStyle) => void;
  dispose: () => void;
}

function makeDecalTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

export function buildPlayerVehicle(
  id: VehicleId,
  paintId: string,
  wheelStyle: WheelStyle,
  tex: TextureLibrary
): PlayerVehicleRig {
  const spec = VEHICLE_SPECS[id];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const extraTextures: THREE.Texture[] = [];
  const regTex = (t: THREE.Texture) => {
    extraTextures.push(t);
    return t;
  };

  const swatch = PAINT_SWATCHES.find((s) => s.id === paintId) || PAINT_SWATCHES[0];
  const wheelDef = WHEEL_STYLES.find((w) => w.id === wheelStyle) || WHEEL_STYLES[0];

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: swatch.hex,
    metalness: swatch.metalness,
    roughness: swatch.roughness,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.25,
  });

  // Vehicle signature lower cladding (deep satin graphite on Napoli Black per reference video)
  const s11CladdingMat = new THREE.MeshPhysicalMaterial({
    color: swatch.id === 'pearl_white' ? '#6c737d' : swatch.id === 'napoli_black' ? '#1c2026' : '#4a525c',
    metalness: swatch.id === 'napoli_black' ? 0.52 : 0.42,
    roughness: swatch.id === 'napoli_black' ? 0.28 : 0.36,
    clearcoat: 0.45,
  });
  const blackTrimMat = new THREE.MeshStandardMaterial({
    color: 0x16191e,
    roughness: 0.68,
    metalness: 0.14,
  });
  const pianoBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b0d11,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.96,
    roughness: 0.12,
    envMapIntensity: 1.35,
  });
  const brushedSilverMat = new THREE.MeshStandardMaterial({
    color: 0xc8d0d8,
    metalness: 0.82,
    roughness: 0.26,
  });
  const rimMaterial = new THREE.MeshStandardMaterial({
    color: wheelDef.hex,
    metalness: 0.88,
    roughness: 0.2,
  });
  const rimInnerMat = new THREE.MeshStandardMaterial({
    color: 0x22272f,
    metalness: 0.72,
    roughness: 0.38,
  });
  const tyreMat = new THREE.MeshStandardMaterial({
    color: 0x14161a,
    roughness: 0.92,
    metalness: 0.04,
  });
  const brakeDiscMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.88,
    roughness: 0.32,
  });
  const caliperRedMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.32,
    metalness: 0.35,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x122230,
    transparent: true,
    opacity: 0.34,
    roughness: 0.06,
    metalness: 0.18,
    depthWrite: false,
  });
  const tintedRearGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e1822,
    transparent: true,
    opacity: 0.56,
    roughness: 0.08,
    metalness: 0.22,
    depthWrite: false,
  });
  const dashDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e24,
    roughness: 0.72,
    metalness: 0.06,
  });
  const dashBeigeMat = new THREE.MeshStandardMaterial({
    color: 0xcab693,
    roughness: 0.78,
    metalness: 0.02,
  });
  const woodTrimMat = new THREE.MeshStandardMaterial({
    color: 0x4c2f1d,
    roughness: 0.35,
    metalness: 0.12,
  });
  const seatBeigeMat = new THREE.MeshStandardMaterial({
    color: 0xd0bc98,
    roughness: 0.82,
  });
  const seatBolsterMat = new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.85,
  });
  const headlightMeshes = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const drlMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const brakeLightMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
  const reverseLightMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  const leftBlinkMat = new THREE.MeshBasicMaterial({ color: 0x78350f });
  const rightBlinkMat = new THREE.MeshBasicMaterial({ color: 0x78350f });
  const plateMat = new THREE.MeshBasicMaterial({ map: tex.licensePlate });

  // Soft ground contact shadow under vehicle
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.bodyWidth * 1.48, spec.bodyLength * 1.32),
    new THREE.MeshBasicMaterial({
      map: tex.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.04;
  root.add(shadowPlane);

  // Live Twin-Pod Instrument Cluster Canvas (authentic Vehicle layout)
  const clusterCanvas = document.createElement('canvas');
  clusterCanvas.width = 512;
  clusterCanvas.height = 180;
  const clusterCtx = clusterCanvas.getContext('2d')!;
  const clusterTexture = new THREE.CanvasTexture(clusterCanvas);
  clusterTexture.colorSpace = THREE.SRGBColorSpace;
  clusterTexture.needsUpdate = true;

  const updateCluster = (p: {
    speedKmh: number;
    rpm: number;
    redlineRpm: number;
    gear: number;
    fuel: number;
    headlights: boolean;
    leftBlink: boolean;
    rightBlink: boolean;
    handbrake: boolean;
  }) => {
    const ctx = clusterCtx;
    ctx.fillStyle = '#080c12';
    ctx.fillRect(0, 0, 512, 180);

    const drawPod = (
      cx: number,
      cy: number,
      r: number,
      frac: number,
      maxNum: number,
      stepLabel: number,
      unit: string,
      isRpm: boolean
    ) => {
      // Metallic chrome outer bezel ring
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
      ctx.stroke();

      // Inner dark dial face
      ctx.fillStyle = '#0f1620';
      ctx.beginPath();
      ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
      ctx.fill();

      // Graduated ticks
      const startA = Math.PI * 0.75;
      const spanA = Math.PI * 1.5;
      const ticks = isRpm ? 10 : 12;
      for (let i = 0; i <= ticks; i++) {
        const tf = i / ticks;
        const a = startA + tf * spanA;
        const isRed = isRpm && tf >= 0.8;
        ctx.strokeStyle = isRed ? '#ef4444' : '#cbd5e1';
        ctx.lineWidth = i % 2 === 0 ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
        ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
        ctx.stroke();

        if (i % stepLabel === 0) {
          ctx.fillStyle = isRed ? '#f87171' : '#7dd3fc';
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const num = Math.round(tf * maxNum);
          ctx.fillText(`${num}`, cx + Math.cos(a) * (r - 23), cy + Math.sin(a) * (r - 23));
        }
      }

      // Ice-blue backlight glow arc
      const endA = startA + Math.max(0, Math.min(1, frac)) * spanA;
      ctx.strokeStyle = isRpm && frac > 0.84 ? '#ef4444' : '#38bdf8';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 6, startA, endA);
      ctx.stroke();

      // Glowing red/orange needle
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(endA) * (r - 10), cy + Math.sin(endA) * (r - 10));
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(unit, cx, cy + 32);
    };

    // Left Pod: Tachometer (0-5 x1000 RPM)
    drawPod(102, 92, 64, p.rpm / 5000, 5, 2, 'RPM ×1000', true);
    // Right Pod: Speedometer (0-180 km/h)
    drawPod(410, 92, 64, p.speedKmh / 180, 180, 2, 'KM/H', false);

    // Center Digital MID Screen
    ctx.fillStyle = '#0f1c2e';
    ctx.fillRect(198, 22, 116, 136);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(198, 22, 116, 136);

    // Header bar
    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BHARAT DRIVE', 256, 36);

    // Digital gear readout
    const gText = p.gear === -1 ? 'R' : p.gear === 0 ? 'N' : `${p.gear}`;
    ctx.fillStyle = p.gear === -1 ? '#ef4444' : p.gear === 0 ? '#22c55e' : '#f8fafc';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText(gText, 256, 82);

    // Digital speed + odo
    ctx.fillStyle = '#bae6fd';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(`${Math.round(p.speedKmh)} km/h`, 256, 108);
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('ODO 42,810 km', 256, 124);

    // Segmented Fuel bar
    const segs = 8;
    const filled = Math.ceil((p.fuel / 100) * segs);
    for (let s = 0; s < segs; s++) {
      ctx.fillStyle = s < filled ? (p.fuel < 20 ? '#ef4444' : '#38bdf8') : '#1e293b';
      ctx.fillRect(216 + s * 10, 136, 8, 9);
    }

    // Indicators & Telltales
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = p.leftBlink ? '#22c55e' : '#1e293b';
    ctx.fillText('◀', 212, 62);
    ctx.fillStyle = p.rightBlink ? '#22c55e' : '#1e293b';
    ctx.fillText('▶', 300, 62);

    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = p.headlights ? '#38bdf8' : '#1e293b';
    ctx.fillText('HL', 214, 151);
    ctx.fillStyle = p.handbrake ? '#ef4444' : '#1e293b';
    ctx.fillText('(!)', 298, 151);

    clusterTexture.needsUpdate = true;
  };

  // Detailed 17-inch Dual-Tone Diamond-Cut Alloy Wheel (Vehicle signature!)
  const makeAlloyWheel = (radius: number, width: number, isS11: boolean): THREE.Group => {
    const wg = new THREE.Group();
    const tyre = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, width, 28),
      tyreMat
    );
    tyre.rotation.z = Math.PI / 2;
    tyre.castShadow = true;
    wg.add(tyre);

    // Sidewall stepped lip
    for (const sx of [-1, 1]) {
      const wall = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.82, radius * 0.14, 8, 28),
        tyreMat
      );
      wall.rotation.y = Math.PI / 2;
      wall.position.x = sx * (width * 0.36);
      wg.add(wall);
    }

    // Inner dark barrel
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.65, radius * 0.65, width * 0.94, 24),
      rimInnerMat
    );
    barrel.rotation.z = Math.PI / 2;
    wg.add(barrel);

    // Ventilated Brake Disc + Red Caliper (visible between spokes!)
    if (isS11) {
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, 0.05, 18),
        brakeDiscMat
      );
      disc.rotation.z = Math.PI / 2;
      wg.add(disc);
      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.09), caliperRedMat);
      caliper.position.set(0.02, radius * 0.28, -radius * 0.26);
      wg.add(caliper);
    }

    // Outer machined diamond-cut rim flange
    for (const sx of [-1, 1]) {
      const lip = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.62, 0.022, 8, 28),
        rimMaterial
      );
      lip.rotation.y = Math.PI / 2;
      lip.position.x = sx * (width * 0.48);
      wg.add(lip);

      // 5 Twin-Spoke Machined Petals (real S11 17" diamond-cut pattern!)
      for (let i = 0; i < 5; i++) {
        const baseA = (i / 5) * Math.PI * 2;
        for (const spread of [-0.15, 0.15]) {
          const a = baseA + spread;
          const spoke = new THREE.Mesh(
            new THREE.BoxGeometry(0.028, radius * 0.5, 0.048),
            rimMaterial
          );
          spoke.position.set(
            sx * (width * 0.47),
            Math.cos(a) * radius * 0.34,
            Math.sin(a) * radius * 0.34
          );
          spoke.rotation.x = a;
          wg.add(spoke);
        }
      }

      // Center hub cap with chrome lug dots
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.16, radius * 0.18, 0.04, 14),
        pianoBlackMat
      );
      cap.rotation.z = Math.PI / 2;
      cap.position.x = sx * (width * 0.485);
      wg.add(cap);
      const hubRing = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.13, 0.01, 6, 16),
        chromeMat
      );
      hubRing.rotation.y = Math.PI / 2;
      hubRing.position.x = sx * (width * 0.51);
      wg.add(hubRing);
    }

    return wg;
  };

  const wheels: THREE.Group[] = [];
  const wheelSteerPivots: THREE.Group[] = [];
  const steeringWheel = new THREE.Group();
  const gearLever = new THREE.Group();
  const handbrakeLever = new THREE.Group();
  const wiperLeft = new THREE.Group();
  const wiperRight = new THREE.Group();
  const headlightBeams: THREE.SpotLight[] = [];

  if (id === 'hatchback') {
    // ── SWIFT CITY HATCHBACK ──
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.58, 3.68), paintMaterial);
    body.position.set(0, 0.64, 0);
    body.castShadow = true;
    bodyGroup.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 2.2), paintMaterial);
    roof.position.set(0, 1.48, 0.36);
    roof.castShadow = true;
    bodyGroup.add(roof);

    const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.6), glassMat);
    ws.position.set(0, 1.2, -0.74);
    ws.rotation.x = -0.46;
    bodyGroup.add(ws);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.26, 0.08), blackTrimMat);
    grille.position.set(0, 0.64, -1.85);
    bodyGroup.add(grille);

    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), headlightMeshes);
      hl.position.set(sx * 0.66, 0.78, -1.85);
      bodyGroup.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.08), brakeLightMat);
      tl.position.set(sx * 0.68, 0.84, 1.85);
      bodyGroup.add(tl);
      const blinkMat = sx < 0 ? leftBlinkMat : rightBlinkMat;
      const fBlink = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.09), blinkMat);
      fBlink.position.set(sx * 0.76, 0.66, -1.86);
      bodyGroup.add(fBlink);
      const rBlink = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.09), blinkMat);
      rBlink.position.set(sx * 0.68, 1.01, 1.86);
      bodyGroup.add(rBlink);
    }
    const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.12), plateMat);
    fPlate.position.set(0, 0.45, -1.86);
    fPlate.rotation.y = Math.PI;
    bodyGroup.add(fPlate);

    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 0.44), dashDarkMat);
    dash.position.set(0, 0.94, -0.5);
    bodyGroup.add(dash);
    const clusterScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.13),
      new THREE.MeshBasicMaterial({ map: clusterTexture })
    );
    clusterScreen.position.set(0.36, 0.98, -0.27);
    bodyGroup.add(clusterScreen);

    steeringWheel.position.set(0.36, 0.95, -0.15);
    steeringWheel.rotation.x = 0.36;
    steeringWheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 8, 24), dashDarkMat));

    // Visible front windshield wiper arms/blades
    const wiperBladeGeo = new THREE.BoxGeometry(0.52, 0.028, 0.025);
    wiperLeft.position.set(-0.48, 0.98, -0.87);
    wiperLeft.rotation.x = -0.46;
    const wlBlade = new THREE.Mesh(wiperBladeGeo, blackTrimMat);
    wlBlade.position.set(0.24, 0.03, 0);
    wiperLeft.add(wlBlade);
    wiperRight.position.set(0.06, 0.98, -0.87);
    wiperRight.rotation.x = -0.46;
    const wrBlade = new THREE.Mesh(wiperBladeGeo, blackTrimMat);
    wrBlade.position.set(0.24, 0.03, 0);
    wiperRight.add(wrBlade);

    bodyGroup.add(steeringWheel);
    bodyGroup.add(gearLever, handbrakeLever, wiperLeft, wiperRight);

    const wCoords: Array<[number, number, boolean]> = [
      [-spec.trackWidth / 2, -spec.wheelBase / 2, true],
      [spec.trackWidth / 2, -spec.wheelBase / 2, true],
      [-spec.trackWidth / 2, spec.wheelBase / 2, false],
      [spec.trackWidth / 2, spec.wheelBase / 2, false],
    ];
    for (const [wx, wz, isFront] of wCoords) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, spec.wheelRadius, wz);
      const wheel = makeAlloyWheel(spec.wheelRadius, 0.21, false);
      pivot.add(wheel);
      root.add(pivot);
      wheels.push(wheel);
      if (isFront) wheelSteerPivots.push(pivot);
    }
  } else {
    // ── KANPUR CNG AUTO RICKSHAW (Classic Green/Yellow 3-Wheeler) ──
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45 });
    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.56, 2.2), paintMaterial);
    tub.position.set(0, 0.56, 0.15);
    tub.castShadow = true;
    bodyGroup.add(tub);

    const frontCowling = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.56, 0.85, 12, 1, false, 0, Math.PI),
      paintMaterial
    );
    frontCowling.rotation.y = Math.PI / 2;
    frontCowling.position.set(0, 0.65, -0.95);
    bodyGroup.add(frontCowling);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.14, 2.1), yellowMat);
    canopy.position.set(0, 1.66, 0.18);
    canopy.castShadow = true;
    bodyGroup.add(canopy);

    for (const [px, pz] of [[-0.58, -0.78], [0.58, -0.78], [-0.6, 1.15], [0.6, 1.15]]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), blackTrimMat);
      p.position.set(px, 1.24, pz);
      bodyGroup.add(p);
    }

    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), headlightMeshes);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, 0.72, -1.4);
    bodyGroup.add(hl);

    steeringWheel.position.set(0, 0.98, -0.45);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.66, 8), chromeMat);
    bar.rotation.z = Math.PI / 2;
    steeringWheel.add(bar);
    bodyGroup.add(steeringWheel);

    const clusterScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.1),
      new THREE.MeshBasicMaterial({ map: clusterTexture })
    );
    clusterScreen.position.set(0, 1.0, -0.58);
    bodyGroup.add(clusterScreen);
    bodyGroup.add(gearLever, handbrakeLever, wiperLeft, wiperRight);

    const fPivot = new THREE.Group();
    fPivot.position.set(0, spec.wheelRadius, -1.0);
    const fw = makeAlloyWheel(spec.wheelRadius, 0.16, false);
    fPivot.add(fw);
    root.add(fPivot);
    wheels.push(fw);
    wheelSteerPivots.push(fPivot);

    for (const sx of [-1, 1]) {
      const rw = makeAlloyWheel(spec.wheelRadius, 0.16, false);
      rw.position.set(sx * spec.trackWidth / 2, spec.wheelRadius, 0.92);
      root.add(rw);
      wheels.push(rw);
    }
  }

  // Headlight SpotLight beams
  for (const sx of id === 'auto' ? [0] : [-0.66, 0.66]) {
    const beam = new THREE.SpotLight(0xfff1cc, 0, 58, Math.PI / 5.5, 0.45, 1.2);
    beam.position.set(sx, 1.04, -spec.bodyLength / 2);
    const target = new THREE.Object3D();
    target.position.set(sx, 0.0, -30);
    bodyGroup.add(target);
    beam.target = target;
    bodyGroup.add(beam);
    headlightBeams.push(beam);
  }

  updateCluster({
    speedKmh: 0,
    rpm: spec.idleRpm,
    redlineRpm: spec.redlineRpm,
    gear: 1,
    fuel: 100,
    headlights: false,
    leftBlink: false,
    rightBlink: false,
    handbrake: false,
  });

  const setPaint = (newPaintId: string) => {
    const sw = PAINT_SWATCHES.find((s) => s.id === newPaintId) || PAINT_SWATCHES[0];
    paintMaterial.color.set(sw.hex);
    paintMaterial.metalness = sw.metalness;
    paintMaterial.roughness = sw.roughness;
    s11CladdingMat.color.set(
      sw.id === 'pearl_white' ? '#6c737d' : sw.id === 'napoli_black' ? '#1c2026' : '#4a525c'
    );
    s11CladdingMat.metalness = sw.id === 'napoli_black' ? 0.52 : 0.42;
    s11CladdingMat.roughness = sw.id === 'napoli_black' ? 0.28 : 0.36;
    paintMaterial.needsUpdate = true;
  };

  const setWheelStyle = (style: WheelStyle) => {
    const ws = WHEEL_STYLES.find((w) => w.id === style) || WHEEL_STYLES[0];
    rimMaterial.color.set(ws.hex);
    rimMaterial.needsUpdate = true;
  };

  return {
    id,
    root,
    bodyGroup,
    wheels,
    wheelSteerPivots,
    steeringWheel,
    gearLever,
    handbrakeLever,
    wiperLeft,
    wiperRight,
    headlightMeshes,
    headlightBeams,
    brakeLightMat,
    leftBlinkMat,
    rightBlinkMat,
    paintMaterial,
    rimMaterial,
    clusterCanvas,
    clusterCtx,
    clusterTexture,
    updateCluster,
    setPaint,
    setWheelStyle,
    dispose: () => {
      clusterTexture.dispose();
      extraTextures.forEach((t) => t.dispose());
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry?.dispose();
          const m = (obj as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
          else m?.dispose();
        }
      });
    },
  };
}
