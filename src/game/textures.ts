import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true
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

export interface TextureLibrary {
  asphalt: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  kerbStripe: THREE.CanvasTexture;
  footpath: THREE.CanvasTexture;
  groundGrass: THREE.CanvasTexture;
  brickRed: THREE.CanvasTexture;
  shopFacades: THREE.CanvasTexture[];
  clockFace: THREE.CanvasTexture;
  glassFacade: THREE.CanvasTexture;
  marble: THREE.CanvasTexture;
  licensePlate: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  makeRoadSign: (line1: string, line2: string, bg?: string) => THREE.CanvasTexture;
  makeShopSign: (text: string, bg: string, fg: string) => THREE.CanvasTexture;
  dispose: () => void;
}

export function createTextureLibrary(renderer: THREE.WebGLRenderer): TextureLibrary {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const created: THREE.Texture[] = [];
  const reg = <T extends THREE.Texture>(t: T): T => {
    created.push(t);
    return t;
  };

  // 1. Weathered Indian Asphalt with grain & aggregate
  const [ac, actx] = makeCanvas(256, 256);
  actx.fillStyle = '#33363b';
  actx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 38 + Math.floor(Math.random() * 34);
    actx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    actx.fillRect(x, y, Math.random() < 0.7 ? 2 : 3, 2);
  }
  // Subtle tire wear streaks
  actx.fillStyle = 'rgba(20,22,25,0.22)';
  actx.fillRect(42, 0, 34, 256);
  actx.fillRect(180, 0, 34, 256);
  const asphalt = reg(finalizeTexture(ac, maxAniso, 1, 1, true));

  const [abc, abctx] = makeCanvas(128, 128);
  abctx.fillStyle = '#808080';
  abctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2400; i++) {
    const v = 90 + Math.floor(Math.random() * 76);
    abctx.fillStyle = `rgb(${v},${v},${v})`;
    abctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  const asphaltBump = reg(finalizeTexture(abc, maxAniso, 1, 1, false));

  // 2. Yellow/Black Indian road divider kerb
  const [kc, kctx] = makeCanvas(128, 64);
  kctx.fillStyle = '#e5b822';
  kctx.fillRect(0, 0, 64, 64);
  kctx.fillStyle = '#1b1d21';
  kctx.fillRect(64, 0, 64, 64);
  // slight dust
  kctx.fillStyle = 'rgba(130,115,90,0.16)';
  kctx.fillRect(0, 48, 128, 16);
  const kerbStripe = reg(finalizeTexture(kc, maxAniso, 8, 1, true));

  // 3. Footpath interlocking concrete pavers
  const [fc, fctx] = makeCanvas(128, 128);
  fctx.fillStyle = '#a89f91';
  fctx.fillRect(0, 0, 128, 128);
  fctx.strokeStyle = '#6f675d';
  fctx.lineWidth = 2;
  for (let y = 0; y < 128; y += 32) {
    for (let x = 0; x < 128; x += 32) {
      fctx.fillStyle = (x + y) % 64 === 0 ? '#b2a898' : '#a09585';
      fctx.fillRect(x + 2, y + 2, 28, 28);
      fctx.strokeRect(x, y, 32, 32);
    }
  }
  const footpath = reg(finalizeTexture(fc, maxAniso, 4, 4, true));

  // 4. Warm earthy Indian plains ground (grass + dry soil patches)
  const [gc, gctx] = makeCanvas(256, 256);
  gctx.fillStyle = '#6c7a4c';
  gctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 6 + Math.random() * 24;
    gctx.fillStyle =
      Math.random() < 0.35 ? 'rgba(138,122,86,0.22)' : 'rgba(72,96,52,0.26)';
    gctx.beginPath();
    gctx.arc(x, y, r, 0, Math.PI * 2);
    gctx.fill();
  }
  const groundGrass = reg(finalizeTexture(gc, maxAniso, 48, 48, true));

  // 5. Red Brick (Ghantaghar heritage Victorian brick)
  const [bc, bctx] = makeCanvas(128, 128);
  bctx.fillStyle = '#a88f79'; // mortar
  bctx.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    const offset = row % 2 === 0 ? 0 : 16;
    for (let col = -1; col < 5; col++) {
      const shade = 128 + Math.floor(Math.random() * 34);
      bctx.fillStyle = `rgb(${shade}, ${Math.floor(shade * 0.42)}, ${Math.floor(shade * 0.31)})`;
      bctx.fillRect(col * 32 + offset + 2, row * 16 + 2, 28, 12);
    }
  }
  const brickRed = reg(finalizeTexture(bc, maxAniso, 2, 4, true));

  // 6. Indian multi-story shop & residential facades
  const palettePairs: Array<[string, string, string]> = [
    ['#d9c4a6', '#7a3f28', '#22384f'], // sandstone + maroon awning
    ['#d2d6c8', '#1e5b4c', '#c9932c'], // pale sage + teal
    ['#e0c29e', '#8e4522', '#2f3d4c'], // warm ochre + terracotta
    ['#cfd5db', '#274f7d', '#d97706'], // concrete grey + royal blue
    ['#dfd4c5', '#9c2c2c', '#364152'], // cream + crimson
  ];
  const shopFacades = palettePairs.map(([wall, awning, accent]) => {
    const [sc, sctx] = makeCanvas(256, 256);
    sctx.fillStyle = wall;
    sctx.fillRect(0, 0, 256, 256);
    // Subtle plaster grime near bottom and top
    const grad = sctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(60,50,40,0.18)');
    grad.addColorStop(0.2, 'rgba(0,0,0,0)');
    grad.addColorStop(0.85, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(55,48,38,0.3)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 256, 256);

    // Floors & window grids
    for (let floor = 0; floor < 3; floor++) {
      const y = 20 + floor * 66;
      // Horizontal cornice ledge
      sctx.fillStyle = 'rgba(0,0,0,0.16)';
      sctx.fillRect(0, y + 48, 256, 5);
      for (let w = 0; w < 3; w++) {
        const wx = 18 + w * 80;
        // Balcony / recess
        sctx.fillStyle = '#252a32';
        sctx.fillRect(wx, y, 52, 34);
        // Window frame & panes
        sctx.strokeStyle = '#9aa3ad';
        sctx.lineWidth = 2;
        sctx.strokeRect(wx + 2, y + 2, 48, 30);
        // Lit warm room chance
        sctx.fillStyle = (floor + w) % 3 === 0 ? '#5c4d35' : '#323c4a';
        sctx.fillRect(wx + 5, y + 5, 20, 24);
        sctx.fillRect(wx + 28, y + 5, 20, 24);
        // AC outdoor box occasionally
        if ((floor + w) % 2 === 1) {
          sctx.fillStyle = '#d4d8dc';
          sctx.fillRect(wx + 54, y + 18, 16, 14);
          sctx.fillStyle = '#404752';
          sctx.beginPath();
          sctx.arc(wx + 60, y + 25, 4.5, 0, Math.PI * 2);
          sctx.fill();
        }
      }
    }
    // Ground floor Indian shutter shops + signboard band
    sctx.fillStyle = accent;
    sctx.fillRect(0, 202, 256, 18);
    sctx.fillStyle = awning;
    sctx.fillRect(0, 218, 256, 10);
    for (let s = 0; s < 3; s++) {
      const sx = 12 + s * 82;
      sctx.fillStyle = '#50565f';
      sctx.fillRect(sx, 228, 68, 28);
      sctx.strokeStyle = '#2c3038';
      sctx.lineWidth = 1.5;
      for (let sy = 232; sy < 256; sy += 5) {
        sctx.beginPath();
        sctx.moveTo(sx, sy);
        sctx.lineTo(sx + 68, sy);
        sctx.stroke();
      }
    }
    return reg(finalizeTexture(sc, maxAniso, 1, 1, true));
  });

  // 7. Ghantaghar Victorian Clock Face
  const [cc, cctx] = makeCanvas(256, 256);
  cctx.fillStyle = '#f4ebd4';
  cctx.beginPath();
  cctx.arc(128, 128, 122, 0, Math.PI * 2);
  cctx.fill();
  cctx.strokeStyle = '#2c2219';
  cctx.lineWidth = 10;
  cctx.stroke();
  cctx.lineWidth = 3;
  cctx.beginPath();
  cctx.arc(128, 128, 102, 0, Math.PI * 2);
  cctx.stroke();
  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  cctx.fillStyle = '#1e1610';
  cctx.font = 'bold 26px serif';
  cctx.textAlign = 'center';
  cctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    cctx.fillText(numerals[i], 128 + Math.cos(a) * 82, 128 + Math.sin(a) * 82);
  }
  // Clock hands set at 9:10
  cctx.strokeStyle = '#181410';
  cctx.lineWidth = 8;
  cctx.lineCap = 'round';
  cctx.beginPath();
  cctx.moveTo(128, 128);
  cctx.lineTo(84, 108);
  cctx.stroke();
  cctx.lineWidth = 5;
  cctx.beginPath();
  cctx.moveTo(128, 128);
  cctx.lineTo(186, 86);
  cctx.stroke();
  cctx.fillStyle = '#8b622c';
  cctx.beginPath();
  cctx.arc(128, 128, 9, 0, Math.PI * 2);
  cctx.fill();
  const clockFace = reg(finalizeTexture(cc, maxAniso, 1, 1, true));

  // 8. Z Square Mall modern glass curtain wall
  const [glc, glctx] = makeCanvas(256, 256);
  const gGrad = glctx.createLinearGradient(0, 0, 256, 256);
  gGrad.addColorStop(0, '#1d3c56');
  gGrad.addColorStop(0.5, '#29577a');
  gGrad.addColorStop(1, '#1a3147');
  glctx.fillStyle = gGrad;
  glctx.fillRect(0, 0, 256, 256);
  glctx.strokeStyle = '#92adc4';
  glctx.lineWidth = 4;
  for (let i = 0; i <= 256; i += 32) {
    glctx.beginPath();
    glctx.moveTo(i, 0);
    glctx.lineTo(i, 256);
    glctx.stroke();
    glctx.beginPath();
    glctx.moveTo(0, i);
    glctx.lineTo(256, i);
    glctx.stroke();
  }
  glctx.fillStyle = 'rgba(255,255,255,0.08)';
  glctx.fillRect(0, 0, 120, 256);
  const glassFacade = reg(finalizeTexture(glc, maxAniso, 2, 1, true));

  // 9. JK Temple white marble with delicate veining
  const [mc, mctx] = makeCanvas(256, 256);
  mctx.fillStyle = '#f2eee7';
  mctx.fillRect(0, 0, 256, 256);
  mctx.strokeStyle = 'rgba(182,175,162,0.35)';
  mctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    mctx.beginPath();
    mctx.moveTo(Math.random() * 256, 0);
    mctx.bezierCurveTo(
      Math.random() * 256,
      85,
      Math.random() * 256,
      170,
      Math.random() * 256,
      256
    );
    mctx.stroke();
  }
  mctx.strokeStyle = 'rgba(150,142,130,0.22)';
  mctx.lineWidth = 1;
  for (let y = 0; y < 256; y += 64) {
    mctx.strokeRect(0, y, 256, 64);
  }
  const marble = reg(finalizeTexture(mc, maxAniso, 2, 2, true));

  // 10. Indian UP-78 Kanpur license plate
  const [lpc, lpctx] = makeCanvas(256, 64);
  lpctx.fillStyle = '#f8f9fa';
  lpctx.fillRect(0, 0, 256, 64);
  lpctx.strokeStyle = '#181a1f';
  lpctx.lineWidth = 6;
  lpctx.strokeRect(3, 3, 250, 58);
  lpctx.fillStyle = '#1d4ed8';
  lpctx.fillRect(6, 6, 30, 52);
  lpctx.fillStyle = '#ffffff';
  lpctx.font = 'bold 14px sans-serif';
  lpctx.textAlign = 'center';
  lpctx.fillText('IND', 21, 46);
  lpctx.fillStyle = '#111317';
  lpctx.font = 'bold 34px "Barlow Condensed", sans-serif';
  lpctx.textAlign = 'center';
  lpctx.textBaseline = 'middle';
  lpctx.fillText('UP 78 BD 4521', 142, 34);
  const licensePlate = reg(finalizeTexture(lpc, maxAniso, 1, 1, true));
  licensePlate.wrapS = THREE.ClampToEdgeWrapping;
  licensePlate.wrapT = THREE.ClampToEdgeWrapping;

  // 11. Soft radial contact shadow
  const [shc, shctx] = makeCanvas(128, 128);
  const sgrad = shctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  sgrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  sgrad.addColorStop(0.65, 'rgba(0,0,0,0.28)');
  sgrad.addColorStop(1, 'rgba(0,0,0,0)');
  shctx.fillStyle = sgrad;
  shctx.fillRect(0, 0, 128, 128);
  const contactShadow = reg(finalizeTexture(shc, maxAniso, 1, 1, true));
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  const makeRoadSign = (line1: string, line2: string, bg = '#0f6a3e'): THREE.CanvasTexture => {
    const [sc, sctx] = makeCanvas(512, 160);
    sctx.fillStyle = bg;
    sctx.fillRect(0, 0, 512, 160);
    sctx.strokeStyle = '#f8fafc';
    sctx.lineWidth = 8;
    sctx.strokeRect(10, 10, 492, 140);
    sctx.fillStyle = '#ffffff';
    sctx.font = 'bold 52px sans-serif';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillText(line1, 256, 62);
    sctx.font = '600 32px sans-serif';
    sctx.fillStyle = '#e2e8f0';
    sctx.fillText(line2, 256, 118);
    const tex = reg(finalizeTexture(sc, maxAniso, 1, 1, true));
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  };

  const makeShopSign = (text: string, bg: string, fg: string): THREE.CanvasTexture => {
    const [sc, sctx] = makeCanvas(512, 128);
    sctx.fillStyle = bg;
    sctx.fillRect(0, 0, 512, 128);
    sctx.strokeStyle = fg;
    sctx.lineWidth = 6;
    sctx.strokeRect(6, 6, 500, 116);
    sctx.fillStyle = fg;
    sctx.font = 'bold 52px sans-serif';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillText(text, 256, 66);
    const tex = reg(finalizeTexture(sc, maxAniso, 1, 1, true));
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  };

  return {
    asphalt,
    asphaltBump,
    kerbStripe,
    footpath,
    groundGrass,
    brickRed,
    shopFacades,
    clockFace,
    glassFacade,
    marble,
    licensePlate,
    contactShadow,
    makeRoadSign,
    makeShopSign,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}
