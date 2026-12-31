import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random generator for clean repeatable textures
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export interface KanpurPBRLibrary {
  materials: Record<string, THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
  envMaps: Record<'day' | 'sunset' | 'night' | 'rain' | 'fog', THREE.Texture>;
  setWeatherMode: (mode: 'day' | 'sunset' | 'night' | 'rain' | 'fog') => void;
  dispose: () => void;
}

/**
 * Generates an outdoor equirectangular sky/sun/ground texture converted via PMREMGenerator
 * for realistic PBR metallic/clearcoat reflections on Kanpur Drive and Z Square Mall glass.
 */
function buildSkyEnvMap(
  pmrem: THREE.PMREMGenerator,
  zenith: string,
  midSky: string,
  horizon: string,
  ground: string,
  sunColor: string,
  sunX: number,
  sunY: number,
  sunIntensity: number
): THREE.Texture {
  const [c, ctx] = makeCanvas(512, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, zenith);
  grad.addColorStop(0.36, midSky);
  grad.addColorStop(0.5, horizon);
  grad.addColorStop(0.56, ground);
  grad.addColorStop(1.0, ground);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle sunlit atmospheric band along horizon
  const hBand = ctx.createLinearGradient(0, 95, 0, 145);
  hBand.addColorStop(0, 'rgba(255,245,220,0)');
  hBand.addColorStop(0.5, `rgba(255,240,210,${(0.18 * sunIntensity).toFixed(3)})`);
  hBand.addColorStop(1, 'rgba(255,245,220,0)');
  ctx.fillStyle = hBand;
  ctx.fillRect(0, 95, 512, 50);

  // Solar/lunar disk glow
  if (sunIntensity > 0.05) {
    const sx = sunX * 512;
    const sy = sunY * 256;
    const rad = ctx.createRadialGradient(sx, sy, 2, sx, sy, 74);
    rad.addColorStop(0, sunColor);
    rad.addColorStop(0.18, `${sunColor}99`);
    rad.addColorStop(0.5, `${sunColor}26`);
    rad.addColorStop(1, `${sunColor}00`);
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(sx, sy, 74, 0, Math.PI * 2);
    ctx.fill();
  }

  const equirect = new THREE.CanvasTexture(c);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  equirect.needsUpdate = true;

  const rt = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  return rt.texture;
}

/**
 * Builds crisp procedural PBR textures for the Real Kanpur 3D corridor.
 * Zero Google Street View photographs, zero baked vehicles or pedestrians.
 */
export function createKanpurPBRLibrary(renderer: THREE.WebGLRenderer): KanpurPBRLibrary {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures: THREE.Texture[] = [];
  const regTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // --- 1. Weathered Indian Asphalt (Main & Side) ---
  const buildAsphalt = (baseHex: string, seed: number) => {
    const rng = makeRng(seed);
    const [ac, actx] = makeCanvas(512, 512);
    const [rc, rctx] = makeCanvas(512, 512);
    const [bc, bctx] = makeCanvas(512, 512);

    actx.fillStyle = baseHex;
    actx.fillRect(0, 0, 512, 512);
    rctx.fillStyle = '#cfcfcf';
    rctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 512, 512);

    // Subtle tire wear wheel tracks along U
    for (const trackX of [130, 382]) {
      const tg = actx.createLinearGradient(trackX - 55, 0, trackX + 55, 0);
      tg.addColorStop(0, 'rgba(0,0,0,0)');
      tg.addColorStop(0.5, 'rgba(12,14,18,0.28)');
      tg.addColorStop(1, 'rgba(0,0,0,0)');
      actx.fillStyle = tg;
      actx.fillRect(trackX - 55, 0, 110, 512);

      const rg = rctx.createLinearGradient(trackX - 55, 0, trackX + 55, 0);
      rg.addColorStop(0, 'rgba(0,0,0,0)');
      rg.addColorStop(0.5, 'rgba(90,90,90,0.45)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      rctx.fillStyle = rg;
      rctx.fillRect(trackX - 55, 0, 110, 512);
    }

    // Fine aggregate mineral grain
    for (let i = 0; i < 16000; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const sz = 1 + rng() * 2.2;
      const lum = Math.floor(30 + rng() * 64);
      actx.fillStyle = `rgba(${lum},${lum + 1},${lum + 3},0.34)`;
      actx.fillRect(x, y, sz, sz);

      const bVal = Math.floor(95 + rng() * 90);
      bctx.fillStyle = `rgba(${bVal},${bVal},${bVal},0.4)`;
      bctx.fillRect(x, y, sz, sz);
    }

    // Subtle dry roadside dust near curb edges
    for (const [edgeX, dir] of [
      [0, 1],
      [512, -1],
    ] as const) {
      const dg = actx.createLinearGradient(edgeX, 0, edgeX + dir * 56, 0);
      dg.addColorStop(0, 'rgba(148,136,112,0.34)');
      dg.addColorStop(1, 'rgba(148,136,112,0)');
      actx.fillStyle = dg;
      actx.fillRect(dir > 0 ? 0 : 456, 0, 56, 512);
    }

    // Hairline sealed tar cracks
    actx.strokeStyle = 'rgba(18,20,24,0.45)';
    actx.lineWidth = 1.2;
    for (let k = 0; k < 4; k++) {
      let cx = rng() * 512;
      let cy = rng() * 512;
      actx.beginPath();
      actx.moveTo(cx, cy);
      for (let s = 0; s < 10; s++) {
        cx += (rng() - 0.5) * 32;
        cy += 8 + rng() * 20;
        actx.lineTo(cx, cy);
      }
      actx.stroke();
    }

    return {
      map: regTex(finalizeTex(ac, maxAniso, true, 1, 1)),
      roughnessMap: regTex(finalizeTex(rc, maxAniso, false, 1, 1)),
      bumpMap: regTex(finalizeTex(bc, maxAniso, false, 1, 1)),
    };
  };

  const asphaltMain = buildAsphalt('#32363c', 101);
  const asphaltSide = buildAsphalt('#3e4146', 202);

  // --- 2. Interlocking Concrete Paver Sidewalk ---
  const [swC, swCtx] = makeCanvas(256, 256);
  const [swB, swBCtx] = makeCanvas(256, 256);
  const swRng = makeRng(303);
  swCtx.fillStyle = '#8e8a80';
  swCtx.fillRect(0, 0, 256, 256);
  swBCtx.fillStyle = '#404040';
  swBCtx.fillRect(0, 0, 256, 256);
  const rows = 8;
  const cols = 4;
  const bw = 256 / cols;
  const bh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const shade = Math.floor(146 + (swRng() - 0.5) * 28);
      const tint = swRng() > 0.72 ? -10 : 0;
      swCtx.fillStyle = `rgb(${shade + (tint < 0 ? 18 : 0)},${shade - 4 + tint},${shade - 12 + tint})`;
      swCtx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
      swBCtx.fillStyle = '#c8c8c8';
      swBCtx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
    }
  }
  const sidewalkMap = regTex(finalizeTex(swC, maxAniso, true, 1, 1));
  const sidewalkBump = regTex(finalizeTex(swB, maxAniso, false, 1, 1));

  // --- 3. Classic Kanpur Yellow / Black Kerbstone ---
  const [kbC, kbCtx] = makeCanvas(256, 64);
  for (let i = 0; i < 4; i++) {
    kbCtx.fillStyle = i % 2 === 0 ? '#dfb035' : '#1f2328';
    kbCtx.fillRect(i * 64, 0, 64, 64);
    kbCtx.fillStyle = 'rgba(0,0,0,0.18)';
    kbCtx.fillRect(i * 64, 52, 64, 12);
    kbCtx.fillStyle = 'rgba(255,255,255,0.1)';
    kbCtx.fillRect(i * 64, 0, 64, 6);
  }
  const kerbMap = regTex(finalizeTex(kbC, maxAniso, true, 1, 1));

  // --- 4. Z Square Mall Low-E Curtain Wall Glass ---
  const [mgC, mgCtx] = makeCanvas(512, 512);
  const [mgE, mgECtx] = makeCanvas(512, 512);
  const mgRng = makeRng(404);
  const mgGrad = mgCtx.createLinearGradient(0, 0, 0, 512);
  mgGrad.addColorStop(0, '#3f6e86');
  mgGrad.addColorStop(0.5, '#2b5267');
  mgGrad.addColorStop(1, '#1d3949');
  mgCtx.fillStyle = mgGrad;
  mgCtx.fillRect(0, 0, 512, 512);
  mgECtx.fillStyle = '#000000';
  mgECtx.fillRect(0, 0, 512, 512);

  const gCols = 8;
  const gRows = 4;
  const cw = 512 / gCols;
  const ch = 512 / gRows;
  for (let r = 0; r < gRows; r++) {
    for (let c = 0; c < gCols; c++) {
      const lit = mgRng();
      const tint = Math.floor((mgRng() - 0.5) * 26);
      mgCtx.fillStyle = `rgba(${56 + tint},${108 + tint},${132 + tint},0.55)`;
      mgCtx.fillRect(c * cw + 4, r * ch + 4, cw - 8, ch - 8);
      if (lit > 0.62) {
        mgECtx.fillStyle = `rgba(255,222,165,${(0.28 + mgRng() * 0.48).toFixed(2)})`;
        mgECtx.fillRect(c * cw + 6, r * ch + 8, cw - 12, ch - 16);
      }
      // Subtle diagonal reflection glint
      mgCtx.fillStyle = 'rgba(215,240,255,0.12)';
      mgCtx.beginPath();
      mgCtx.moveTo(c * cw + 5, r * ch + 5);
      mgCtx.lineTo(c * cw + cw * 0.62, r * ch + 5);
      mgCtx.lineTo(c * cw + 5, r * ch + ch * 0.72);
      mgCtx.closePath();
      mgCtx.fill();
    }
  }
  // Anodized dark mullions
  mgCtx.fillStyle = '#18212b';
  for (let c = 0; c <= gCols; c++) mgCtx.fillRect(c * cw - 2, 0, 5, 512);
  for (let r = 0; r <= gRows; r++) mgCtx.fillRect(0, r * ch - 4, 512, 8);
  const mallGlassMap = regTex(finalizeTex(mgC, maxAniso, true, 1, 1));
  const mallGlassEmissive = regTex(finalizeTex(mgE, maxAniso, true, 1, 1));

  // --- 5. Mall Travertine Granite Podium ---
  const [mpC, mpCtx] = makeCanvas(256, 256);
  const mpRng = makeRng(505);
  mpCtx.fillStyle = '#c8bfb1';
  mpCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const v = Math.floor(194 + (mpRng() - 0.5) * 18);
      mpCtx.fillStyle = `rgb(${v + 4},${v - 2},${v - 13})`;
      mpCtx.fillRect(c * 64 + 1, r * 64 + 1, 62, 62);
    }
  }
  const mallPodiumMap = regTex(finalizeTex(mpC, maxAniso, true, 1, 1));

  // --- 6. Christ Church Heritage Terracotta Brick ---
  const [hbC, hbCtx] = makeCanvas(256, 256);
  const [hbB, hbBCtx] = makeCanvas(256, 256);
  const hbRng = makeRng(606);
  hbCtx.fillStyle = '#7c6f63';
  hbCtx.fillRect(0, 0, 256, 256);
  hbBCtx.fillStyle = '#505050';
  hbBCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 16; r++) {
    const off = (r % 2) * 16;
    for (let c = -1; c < 9; c++) {
      const red = Math.floor(148 + (hbRng() - 0.5) * 34);
      const grn = Math.floor(84 + (hbRng() - 0.5) * 20);
      const blu = Math.floor(62 + (hbRng() - 0.5) * 18);
      hbCtx.fillStyle = `rgb(${red},${grn},${blu})`;
      hbCtx.fillRect(c * 32 + off + 1, r * 16 + 1, 30, 14);
      hbBCtx.fillStyle = '#d4d4d4';
      hbBCtx.fillRect(c * 32 + off + 1, r * 16 + 1, 30, 14);
    }
  }
  // Subtle gothic arched window bays
  for (const wx of [64, 192]) {
    hbCtx.fillStyle = '#d8cbb7';
    hbCtx.fillRect(wx - 22, 68, 44, 118);
    hbCtx.fillStyle = '#2c2724';
    hbCtx.fillRect(wx - 15, 76, 30, 102);
    hbCtx.fillStyle = '#d8cbb7';
    hbCtx.fillRect(wx - 2, 76, 4, 102);
    hbCtx.fillRect(wx - 15, 118, 30, 4);
  }
  const brickMap = regTex(finalizeTex(hbC, maxAniso, true, 1, 1));
  const brickBump = regTex(finalizeTex(hbB, maxAniso, false, 1, 1));

  // --- 7. Clean Indian Commercial / Residential Facades (no people/cars) ---
  const buildFacade = (
    wallHex: string,
    accentHex: string,
    shutterHex: string,
    floors: number,
    seed: number,
    hasShopfront: boolean
  ) => {
    const rng = makeRng(seed);
    const [fc, fctx] = makeCanvas(512, 512);
    const [ec, ectx] = makeCanvas(512, 512);
    fctx.fillStyle = wallHex;
    fctx.fillRect(0, 0, 512, 512);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, 512, 512);

    // Plaster weathering noise
    for (let i = 0; i < 4200; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const alpha = rng() * 0.08;
      fctx.fillStyle = rng() > 0.5 ? `rgba(255,250,238,${alpha})` : `rgba(40,35,28,${alpha})`;
      fctx.fillRect(x, y, 4 + rng() * 8, 2 + rng() * 5);
    }

    const fh = 512 / floors;
    const cols = 4;
    const colW = 512 / cols;

    for (let f = 0; f < floors; f++) {
      const yTop = f * fh;
      const isGround = f === floors - 1;
      // Floor slab ledge
      fctx.fillStyle = accentHex;
      fctx.fillRect(0, yTop, 512, 8);
      fctx.fillStyle = 'rgba(0,0,0,0.16)';
      fctx.fillRect(0, yTop + 8, 512, 4);

      for (let c = 0; c < cols; c++) {
        const x0 = c * colW;
        if (isGround && hasShopfront) {
          // Clean rolled shutters & recessed shop display fascia (zero logos/people)
          fctx.fillStyle = accentHex;
          fctx.fillRect(x0 + 8, yTop + 14, colW - 16, 22);
          fctx.fillStyle = shutterHex;
          fctx.fillRect(x0 + 12, yTop + 38, colW - 24, fh - 42);
          // Corrugation lines on metal shutter
          fctx.fillStyle = 'rgba(0,0,0,0.18)';
          for (let ly = yTop + 44; ly < yTop + fh - 6; ly += 6) {
            fctx.fillRect(x0 + 12, ly, colW - 24, 1.5);
          }
          // Subtle warm shop window light on a few bays
          if (rng() > 0.55) {
            fctx.fillStyle = 'rgba(220,232,238,0.28)';
            fctx.fillRect(x0 + 18, yTop + 46, colW - 36, fh - 62);
            ectx.fillStyle = 'rgba(255,214,150,0.52)';
            ectx.fillRect(x0 + 20, yTop + 48, colW - 40, fh - 66);
          }
        } else {
          // Recessed window with Indian balcony parapet / AC louver
          const wx = x0 + 22;
          const wy = yTop + 26;
          const ww = colW - 44;
          const wh = fh - 56;
          fctx.fillStyle = '#d9d3c9';
          fctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
          fctx.fillStyle = '#24303a';
          fctx.fillRect(wx, wy, ww, wh);
          // Mullions
          fctx.fillStyle = '#9aa3ac';
          fctx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
          fctx.fillRect(wx, wy + wh * 0.45, ww, 2.5);
          // Warm interior glow at dusk/night
          if (rng() > 0.48) {
            ectx.fillStyle = `rgba(255,210,145,${(0.32 + rng() * 0.46).toFixed(2)})`;
            ectx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
          }
          // Balcony railing bar
          fctx.fillStyle = '#33373d';
          fctx.fillRect(x0 + 10, yTop + fh - 22, colW - 20, 4);
          fctx.fillStyle = 'rgba(0,0,0,0.14)';
          fctx.fillRect(x0 + 10, yTop + fh - 18, colW - 20, 12);
        }
      }
    }

    return {
      map: regTex(finalizeTex(fc, maxAniso, true, 1, 1)),
      emissiveMap: regTex(finalizeTex(ec, maxAniso, true, 1, 1)),
    };
  };

  const creamFacade = buildFacade('#c8bdaa', '#8f8472', '#5c646d', 3, 707, true);
  const ochreFacade = buildFacade('#c29c70', '#8d6d47', '#4f5a64', 4, 808, true);
  const slateFacade = buildFacade('#808b96', '#4a5460', '#38414b', 4, 909, true);
  const sageFacade = buildFacade('#98a69a', '#687669', '#505c52', 3, 1010, false);

  // --- 8. Rooftop Concrete & Outer Urban Ground ---
  const [rtC, rtCtx] = makeCanvas(256, 256);
  const rtRng = makeRng(1111);
  rtCtx.fillStyle = '#5f5d57';
  rtCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3600; i++) {
    const v = Math.floor(72 + rtRng() * 52);
    rtCtx.fillStyle = `rgba(${v},${v - 2},${v - 6},0.35)`;
    rtCtx.fillRect(rtRng() * 256, rtRng() * 256, 3, 3);
  }
  const rooftopMap = regTex(finalizeTex(rtC, maxAniso, true, 1, 1));

  const [grC, grCtx] = makeCanvas(256, 256);
  const grRng = makeRng(1212);
  grCtx.fillStyle = '#605f52';
  grCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    const g = Math.floor(76 + grRng() * 44);
    grCtx.fillStyle = grRng() > 0.6
      ? `rgba(${g - 4},${g + 6},${g - 14},0.35)`
      : `rgba(${g + 12},${g + 4},${g - 10},0.32)`;
    grCtx.fillRect(grRng() * 256, grRng() * 256, 2 + grRng() * 3, 2 + grRng() * 3);
  }
  const groundMap = regTex(finalizeTex(grC, maxAniso, true, 22, 22));

  // --- Semantic Material Table (matches GLB material names from scripts/build_kanpur3d.mjs) ---
  const materials: Record<string, THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial> = {
    MAT_AsphaltMain: new THREE.MeshStandardMaterial({
      name: 'MAT_AsphaltMain',
      map: asphaltMain.map,
      roughnessMap: asphaltMain.roughnessMap,
      bumpMap: asphaltMain.bumpMap,
      bumpScale: 0.035,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.65,
    }),
    MAT_AsphaltSide: new THREE.MeshStandardMaterial({
      name: 'MAT_AsphaltSide',
      map: asphaltSide.map,
      roughnessMap: asphaltSide.roughnessMap,
      bumpMap: asphaltSide.bumpMap,
      bumpScale: 0.035,
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: 0.55,
    }),
    MAT_MarkingWhite: new THREE.MeshStandardMaterial({
      name: 'MAT_MarkingWhite',
      color: 0xe6ebf0,
      roughness: 0.62,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    MAT_MarkingYellow: new THREE.MeshStandardMaterial({
      name: 'MAT_MarkingYellow',
      color: 0xe6b130,
      roughness: 0.6,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    MAT_Sidewalk: new THREE.MeshStandardMaterial({
      name: 'MAT_Sidewalk',
      map: sidewalkMap,
      bumpMap: sidewalkBump,
      bumpScale: 0.025,
      roughness: 0.88,
      metalness: 0.02,
    }),
    MAT_Curb: new THREE.MeshStandardMaterial({
      name: 'MAT_Curb',
      map: kerbMap,
      roughness: 0.78,
      metalness: 0.04,
    }),
    MAT_MallGlass: new THREE.MeshPhysicalMaterial({
      name: 'MAT_MallGlass',
      map: mallGlassMap,
      emissive: new THREE.Color(0xffe0aa),
      emissiveMap: mallGlassEmissive,
      emissiveIntensity: 0.06,
      roughness: 0.14,
      metalness: 0.58,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.35,
    }),
    MAT_MallPodium: new THREE.MeshStandardMaterial({
      name: 'MAT_MallPodium',
      map: mallPodiumMap,
      roughness: 0.52,
      metalness: 0.1,
    }),
    MAT_MallTrim: new THREE.MeshStandardMaterial({
      name: 'MAT_MallTrim',
      color: 0x1c232b,
      roughness: 0.34,
      metalness: 0.76,
    }),
    MAT_HeritageBrick: new THREE.MeshStandardMaterial({
      name: 'MAT_HeritageBrick',
      map: brickMap,
      bumpMap: brickBump,
      bumpScale: 0.04,
      roughness: 0.84,
      metalness: 0.03,
    }),
    MAT_CommercialCream: new THREE.MeshStandardMaterial({
      name: 'MAT_CommercialCream',
      map: creamFacade.map,
      emissive: new THREE.Color(0xffdfa8),
      emissiveMap: creamFacade.emissiveMap,
      emissiveIntensity: 0.05,
      roughness: 0.82,
      metalness: 0.04,
    }),
    MAT_CommercialOchre: new THREE.MeshStandardMaterial({
      name: 'MAT_CommercialOchre',
      map: ochreFacade.map,
      emissive: new THREE.Color(0xffdfa8),
      emissiveMap: ochreFacade.emissiveMap,
      emissiveIntensity: 0.05,
      roughness: 0.82,
      metalness: 0.04,
    }),
    MAT_CommercialSlate: new THREE.MeshStandardMaterial({
      name: 'MAT_CommercialSlate',
      map: slateFacade.map,
      emissive: new THREE.Color(0xffdfa8),
      emissiveMap: slateFacade.emissiveMap,
      emissiveIntensity: 0.05,
      roughness: 0.74,
      metalness: 0.12,
    }),
    MAT_ResidentialSage: new THREE.MeshStandardMaterial({
      name: 'MAT_ResidentialSage',
      map: sageFacade.map,
      emissive: new THREE.Color(0xffdfa8),
      emissiveMap: sageFacade.emissiveMap,
      emissiveIntensity: 0.04,
      roughness: 0.86,
      metalness: 0.02,
    }),
    MAT_Rooftop: new THREE.MeshStandardMaterial({
      name: 'MAT_Rooftop',
      map: rooftopMap,
      roughness: 0.94,
      metalness: 0.03,
    }),
    MAT_GroundBase: new THREE.MeshStandardMaterial({
      name: 'MAT_GroundBase',
      map: groundMap,
      roughness: 0.96,
      metalness: 0.0,
    }),
    MAT_MallSkylight: new THREE.MeshPhysicalMaterial({
      name: 'MAT_MallSkylight',
      color: 0x86c5e5,
      roughness: 0.1,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.78,
      envMapIntensity: 1.4,
    }),
    MAT_MallSilver: new THREE.MeshStandardMaterial({
      name: 'MAT_MallSilver',
      color: 0xd2d9e1,
      roughness: 0.28,
      metalness: 0.84,
      envMapIntensity: 1.25,
    }),
    MAT_MetroOrange: new THREE.MeshStandardMaterial({
      name: 'MAT_MetroOrange',
      color: 0xea580c,
      roughness: 0.36,
      metalness: 0.28,
    }),
    MAT_SignalRed: new THREE.MeshBasicMaterial({
      name: 'MAT_SignalRed',
      color: 0xef4444,
    }) as unknown as THREE.MeshStandardMaterial,
    MAT_SignalAmber: new THREE.MeshBasicMaterial({
      name: 'MAT_SignalAmber',
      color: 0xf59e0b,
    }) as unknown as THREE.MeshStandardMaterial,
    MAT_SignalGreen: new THREE.MeshBasicMaterial({
      name: 'MAT_SignalGreen',
      color: 0x22c55e,
    }) as unknown as THREE.MeshStandardMaterial,
    MAT_SignZSquare: (() => {
      const [sc, sctx] = makeCanvas(1024, 192);
      sctx.fillStyle = '#0f172a';
      sctx.fillRect(0, 0, 1024, 192);
      sctx.strokeStyle = '#38bdf8';
      sctx.lineWidth = 6;
      sctx.strokeRect(8, 8, 1008, 176);
      sctx.fillStyle = '#f8fafc';
      sctx.font = 'bold 92px sans-serif';
      sctx.textAlign = 'center';
      sctx.textBaseline = 'middle';
      sctx.fillText('Z SQUARE MALL', 512, 86);
      sctx.fillStyle = '#38bdf8';
      sctx.font = 'bold 28px sans-serif';
      sctx.fillText('MG MARG  ·  THE MALL ROAD  ·  KANPUR', 512, 150);
      const tex = regTex(finalizeTex(sc, maxAniso, true, 1, 1));
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      return new THREE.MeshStandardMaterial({
        name: 'MAT_SignZSquare',
        map: tex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: tex,
        emissiveIntensity: 0.42,
        roughness: 0.25,
        metalness: 0.15,
      });
    })(),
    MAT_SignMetro: (() => {
      const [mc, mctx] = makeCanvas(1024, 192);
      mctx.fillStyle = '#111827';
      mctx.fillRect(0, 0, 1024, 192);
      mctx.fillStyle = '#ea580c';
      mctx.fillRect(0, 0, 1024, 22);
      mctx.fillRect(0, 170, 1024, 22);
      mctx.fillStyle = '#f8fafc';
      mctx.font = 'bold 58px sans-serif';
      mctx.textAlign = 'center';
      mctx.textBaseline = 'middle';
      mctx.fillText('BADA CHAURAHA METRO', 512, 78);
      mctx.fillStyle = '#fdba74';
      mctx.font = 'bold 34px sans-serif';
      mctx.fillText('बड़ा चौराहा मेट्रो स्टेशन  ·  ORANGE LINE', 512, 134);
      const tex = regTex(finalizeTex(mc, maxAniso, true, 1, 1));
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      return new THREE.MeshStandardMaterial({
        name: 'MAT_SignMetro',
        map: tex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: tex,
        emissiveIntensity: 0.48,
        roughness: 0.28,
        metalness: 0.12,
      });
    })(),
    // --- Stage E1 Bada Chauraha & Christ Church PBR Materials (LOW-preset friendly 256px textures) ---
    MAT_ParkGrass: (() => {
      const [c, ctx] = makeCanvas(256, 256);
      const rng = makeRng(1904);
      ctx.fillStyle = '#4f7640';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1600; i++) {
        const x = rng() * 256;
        const y = rng() * 256;
        const r = 1 + rng() * 3.5;
        ctx.fillStyle = rng() > 0.45 ? 'rgba(96,138,70,0.28)' : 'rgba(54,84,42,0.32)';
        ctx.fillRect(x, y, r, r);
      }
      const tex = regTex(finalizeTex(c, maxAniso, true, 1, 1));
      return new THREE.MeshStandardMaterial({
        name: 'MAT_ParkGrass',
        map: tex,
        roughness: 0.94,
        metalness: 0.0,
      });
    })(),
    MAT_ChurchBrick: (() => {
      const [c, ctx] = makeCanvas(256, 256);
      const rng = makeRng(1840);
      ctx.fillStyle = '#b9ab99'; // lime mortar base
      ctx.fillRect(0, 0, 256, 256);
      const rows = 16;
      const cols = 8;
      const bh = 256 / rows;
      const bw = 256 / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (bw * 0.5);
        for (let col = -1; col <= cols; col++) {
          const v = Math.floor((rng() - 0.5) * 28);
          ctx.fillStyle = `rgb(${156 + v}, ${72 + Math.floor(v * 0.55)}, ${51 + Math.floor(v * 0.45)})`;
          ctx.fillRect(col * bw + off + 1.5, r * bh + 1.5, bw - 3, bh - 3);
        }
      }
      const tex = regTex(finalizeTex(c, maxAniso, true, 1, 1));
      return new THREE.MeshStandardMaterial({
        name: 'MAT_ChurchBrick',
        map: tex,
        roughness: 0.86,
        metalness: 0.03,
      });
    })(),
    MAT_ChurchStone: (() => {
      const [c, ctx] = makeCanvas(256, 256);
      const rng = makeRng(1841);
      ctx.fillStyle = '#d8cbb7';
      ctx.fillRect(0, 0, 256, 256);
      for (let r = 0; r < 8; r++) {
        const y = r * 32;
        ctx.fillStyle = 'rgba(130,115,96,0.28)';
        ctx.fillRect(0, y, 256, 2);
        for (let i = 0; i < 6; i++) {
          const x = ((r % 2) * 24 + i * 48) % 256;
          ctx.fillRect(x, y, 2, 32);
        }
      }
      for (let i = 0; i < 700; i++) {
        ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,240,0.16)' : 'rgba(120,108,92,0.14)';
        ctx.fillRect(rng() * 256, rng() * 256, 3, 3);
      }
      const tex = regTex(finalizeTex(c, maxAniso, true, 1, 1));
      return new THREE.MeshStandardMaterial({
        name: 'MAT_ChurchStone',
        map: tex,
        roughness: 0.82,
        metalness: 0.02,
      });
    })(),
    MAT_ChurchSlate: (() => {
      const [c, ctx] = makeCanvas(256, 256);
      const rng = makeRng(1842);
      ctx.fillStyle = '#333c47';
      ctx.fillRect(0, 0, 256, 256);
      for (let r = 0; r < 16; r++) {
        for (let col = 0; col < 10; col++) {
          const v = Math.floor((rng() - 0.5) * 18);
          ctx.fillStyle = `rgb(${54 + v}, ${64 + v}, ${76 + v})`;
          ctx.fillRect(col * 26 + ((r % 2) * 13) - 13 + 1, r * 16 + 1, 24, 14);
        }
      }
      const tex = regTex(finalizeTex(c, maxAniso, true, 1, 1));
      return new THREE.MeshStandardMaterial({
        name: 'MAT_ChurchSlate',
        map: tex,
        roughness: 0.72,
        metalness: 0.14,
      });
    })(),
    MAT_ChurchGlass: new THREE.MeshPhysicalMaterial({
      name: 'MAT_ChurchGlass',
      color: 0x264b6e,
      emissive: new THREE.Color(0x16314c),
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.35,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.25,
    }),
    MAT_ChurchWood: new THREE.MeshStandardMaterial({
      name: 'MAT_ChurchWood',
      color: 0x4b2f1f,
      roughness: 0.78,
      metalness: 0.04,
    }),
    MAT_AwningWarm: new THREE.MeshStandardMaterial({
      name: 'MAT_AwningWarm',
      color: 0x9e3f2d,
      roughness: 0.78,
      metalness: 0.04,
    }),
    MAT_StreetMetal: new THREE.MeshStandardMaterial({
      name: 'MAT_StreetMetal',
      color: 0x343a40,
      roughness: 0.45,
      metalness: 0.78,
    }),
    MAT_LampGlow: new THREE.MeshStandardMaterial({
      name: 'MAT_LampGlow',
      color: 0xfff3cf,
      emissive: new THREE.Color(0xffdfa0),
      emissiveIntensity: 0.15,
      roughness: 0.2,
      metalness: 0.0,
    }),
    MAT_TreeTrunk: new THREE.MeshStandardMaterial({
      name: 'MAT_TreeTrunk',
      color: 0x5c4430,
      roughness: 0.94,
      metalness: 0.0,
    }),
    MAT_TreeCanopy: new THREE.MeshStandardMaterial({
      name: 'MAT_TreeCanopy',
      color: 0x3d6b35,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  };

  // --- PMREM Outdoor Sky HDRI Environments for each weather preset ---
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envMaps: Record<'day' | 'sunset' | 'night' | 'rain' | 'fog', THREE.Texture> = {
    day: buildSkyEnvMap(pmrem, '#2d68a8', '#77add9', '#dde8ef', '#5f5d52', '#fff7dc', 0.25, 0.22, 1.0),
    sunset: buildSkyEnvMap(pmrem, '#26335e', '#925d5e', '#f0a668', '#3c342f', '#ffbe73', 0.78, 0.44, 1.15),
    night: buildSkyEnvMap(pmrem, '#060a14', '#101a2e', '#1f283a', '#0c0d10', '#9cb4db', 0.65, 0.28, 0.24),
    rain: buildSkyEnvMap(pmrem, '#3a4654', '#5c6978', '#83909e', '#32363a', '#d8e0e8', 0.35, 0.3, 0.28),
    fog: buildSkyEnvMap(pmrem, '#8f98a2', '#b2bac2', '#cdd4da', '#6e7276', '#f2f5f8', 0.3, 0.32, 0.35),
  };
  pmrem.dispose();

  const setWeatherMode = (mode: 'day' | 'sunset' | 'night' | 'rain' | 'fog') => {
    const isRain = mode === 'rain';
    const isNight = mode === 'night';
    const isSunset = mode === 'sunset';

    // Wet reflective asphalt in monsoon rain
    const main = materials.MAT_AsphaltMain;
    const side = materials.MAT_AsphaltSide;
    main.roughness = isRain ? 0.28 : 0.88;
    main.metalness = isRain ? 0.22 : 0.04;
    main.envMapIntensity = isRain ? 1.55 : isNight ? 0.5 : 0.65;
    side.roughness = isRain ? 0.34 : 0.92;
    side.metalness = isRain ? 0.18 : 0.03;
    side.envMapIntensity = isRain ? 1.3 : isNight ? 0.45 : 0.55;

    // Building window interior glow for evening/night/rain
    const windowGlow = isNight ? 1.15 : isSunset ? 0.48 : isRain ? 0.35 : 0.05;
    materials.MAT_MallGlass.emissiveIntensity = isNight ? 0.95 : isSunset ? 0.42 : isRain ? 0.3 : 0.06;
    materials.MAT_CommercialCream.emissiveIntensity = windowGlow;
    materials.MAT_CommercialOchre.emissiveIntensity = windowGlow;
    materials.MAT_CommercialSlate.emissiveIntensity = windowGlow;
    materials.MAT_ResidentialSage.emissiveIntensity = windowGlow * 0.85;
    if (materials.MAT_LampGlow) {
      materials.MAT_LampGlow.emissiveIntensity = isNight ? 1.8 : isSunset ? 0.9 : isRain ? 0.65 : 0.15;
    }
  };

  const dispose = () => {
    Object.values(materials).forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    Object.values(envMaps).forEach((e) => e.dispose());
  };

  return { materials, envMaps, setWeatherMode, dispose };
}
