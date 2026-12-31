import * as THREE from 'three';
import type { WeatherMode } from '../types';

export interface ScorpioGlbLightsState {
  engineOn: boolean;
  headlightMode: 0 | 1 | 2; // 0=OFF, 1=LOW, 2=HIGH
  braking: boolean;
  reversing: boolean;
  leftBlinkOn: boolean;
  rightBlinkOn: boolean;
  wipersActive: boolean;
  wiperPhase: number;
  weather: WeatherMode;
  hooterActive?: boolean;
}

export interface ScorpioGlbLightsRig {
  update: (state: ScorpioGlbLightsState) => void;
  dispose: () => void;
}

function createRadialGlowTexture(inner: string, mid: string): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.28, mid);
  g.addColorStop(0.62, 'rgba(0,0,0,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGroundBeamTexture(isHigh: boolean): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  // y=h is near the bumper, y=0 is far down the road
  const vGrad = ctx.createLinearGradient(0, h, 0, 0);
  if (isHigh) {
    vGrad.addColorStop(0, 'rgba(220, 240, 255, 0.92)');
    vGrad.addColorStop(0.32, 'rgba(210, 236, 255, 0.56)');
    vGrad.addColorStop(0.72, 'rgba(195, 228, 255, 0.2)');
    vGrad.addColorStop(1, 'rgba(195, 228, 255, 0)');
  } else {
    vGrad.addColorStop(0, 'rgba(255, 242, 198, 0.88)');
    vGrad.addColorStop(0.36, 'rgba(255, 236, 180, 0.44)');
    vGrad.addColorStop(0.75, 'rgba(255, 228, 165, 0.14)');
    vGrad.addColorStop(1, 'rgba(255, 228, 165, 0)');
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(w * 0.36, h);
  ctx.lineTo(w * 0.64, h);
  ctx.lineTo(w, 0);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft side vignette so beam edges feather smoothly onto asphalt
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.18, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.82, 'rgba(0,0,0,0)');
  hGrad.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSprite(tex: THREE.Texture, scale: number, pos: THREE.Vector3): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0,
  });
  const s = new THREE.Sprite(mat);
  s.position.copy(pos);
  s.scale.set(scale, scale, 1);
  s.renderOrder = 10;
  return s;
}

function getMeshLocalCenterInRig(
  mesh: THREE.Object3D,
  rigBodyGroup: THREE.Object3D
): THREE.Vector3 {
  const box = new THREE.Box3().setFromObject(mesh);
  const ctr = new THREE.Vector3();
  box.getCenter(ctr);
  return rigBodyGroup.worldToLocal(ctr);
}

/**
 * Wires every exterior lamp mesh, indicator LED, brake/HMSL bar, reverse light,
 * daytime-visible lens glow sprite, dual road beam cone, and front/rear wiper pivot
 * on the mounted Scorpio Classic S11 GLB model.
 */
export function attachScorpioGlbLights(
  model: THREE.Object3D,
  bodyWrap: THREE.Group,
  rigBodyGroup: THREE.Group,
  rigRoot?: THREE.Object3D
): ScorpioGlbLightsRig {
  const disposables: Array<{ dispose: () => void }> = [];

  // Dedicated bright emissive materials (cloned/created once, updated cleanly per frame)
  const lowLensMat = new THREE.MeshStandardMaterial({
    color: 0x22262e,
    emissive: 0xfff3c4,
    emissiveIntensity: 0,
    roughness: 0.12,
    metalness: 0.2,
  });
  const highLensMat = new THREE.MeshStandardMaterial({
    color: 0x1b222c,
    emissive: 0xd9f0ff,
    emissiveIntensity: 0,
    roughness: 0.1,
    metalness: 0.25,
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    emissive: 0xf4f9ff,
    emissiveIntensity: 0.4,
    roughness: 0.18,
    metalness: 0.1,
  });
  const fogLensMat = new THREE.MeshStandardMaterial({
    color: 0x2a2d33,
    emissive: 0xffe8a8,
    emissiveIntensity: 0,
    roughness: 0.16,
    metalness: 0.2,
  });
  const leftAmberMat = new THREE.MeshStandardMaterial({
    color: 0x5c2d00,
    emissive: 0xff8c00,
    emissiveIntensity: 0,
    roughness: 0.2,
    metalness: 0.1,
  });
  const rightAmberMat = new THREE.MeshStandardMaterial({
    color: 0x5c2d00,
    emissive: 0xff8c00,
    emissiveIntensity: 0,
    roughness: 0.2,
    metalness: 0.1,
  });
  const tailRubyMat = new THREE.MeshStandardMaterial({
    color: 0x7f0e14,
    emissive: 0xff1a1a,
    emissiveIntensity: 0.25,
    roughness: 0.18,
    metalness: 0.08,
  });
  const hmslMat = new THREE.MeshStandardMaterial({
    color: 0x6b0b10,
    emissive: 0xff1818,
    emissiveIntensity: 0,
    roughness: 0.16,
    metalness: 0.08,
  });
  const reverseWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    emissive: 0xffffff,
    emissiveIntensity: 0,
    roughness: 0.16,
    metalness: 0.1,
  });

  disposables.push(
    lowLensMat,
    highLensMat,
    drlMat,
    fogLensMat,
    leftAmberMat,
    rightAmberMat,
    tailRubyMat,
    hmslMat,
    reverseWhiteMat
  );

  // Additive lens glow sprite textures (visible even in bright daylight)
  const warmGlowTex = createRadialGlowTexture('rgba(255,250,224,1)', 'rgba(255,224,140,0.68)');
  const highGlowTex = createRadialGlowTexture('rgba(245,252,255,1)', 'rgba(170,220,255,0.75)');
  const amberGlowTex = createRadialGlowTexture('rgba(255,225,130,1)', 'rgba(255,136,0,0.82)');
  const redGlowTex = createRadialGlowTexture('rgba(255,180,180,1)', 'rgba(255,24,24,0.85)');
  const whiteGlowTex = createRadialGlowTexture('rgba(255,255,255,1)', 'rgba(215,235,255,0.72)');
  disposables.push(warmGlowTex, highGlowTex, amberGlowTex, redGlowTex, whiteGlowTex);

  const fxGroup = new THREE.Group();
  fxGroup.name = 'Scorpio_GLB_LightFX';
  rigBodyGroup.add(fxGroup);

  const lowSprites: THREE.Sprite[] = [];
  const highSprites: THREE.Sprite[] = [];
  const fogSprites: THREE.Sprite[] = [];
  const leftAmberSprites: THREE.Sprite[] = [];
  const rightAmberSprites: THREE.Sprite[] = [];
  const tailSprites: THREE.Sprite[] = [];
  const hmslSprites: THREE.Sprite[] = [];
  const reverseSprites: THREE.Sprite[] = [];

  // Ensure world transforms reflect bodyWrap.rotation.y = Math.PI accurately
  rigBodyGroup.updateMatrixWorld(true);

  const replaceMaterial = (mesh: THREE.Mesh, nextMat: THREE.Material, matNamePart?: string) => {
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => {
        const mn = (m?.name || '').toLowerCase();
        if (!matNamePart || mn.includes(matNamePart)) return nextMat;
        return m;
      });
    } else {
      const mn = (mesh.material?.name || '').toLowerCase();
      if (!matNamePart || mn.includes(matNamePart) || mn.includes('napoli') || mn.includes('dark')) {
        mesh.material = nextMat;
      }
    }
  };

  // Traverse once and bind materials + exact sprite positions in rigBodyGroup space
  const meshesToWire: THREE.Mesh[] = [];
  model.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshesToWire.push(obj as THREE.Mesh);
  });

  // Track wiper nodes so we can pivot them cleanly after traversal
  const frontWipers: Array<{ mesh: THREE.Mesh; isLeft: boolean }> = [];
  let rearWiperArm: THREE.Mesh | null = null;
  let rearWiperBlade: THREE.Mesh | null = null;
  let rearWiperPivotNode: THREE.Object3D | null = null;

  for (const mesh of meshesToWire) {
    const n = mesh.name || '';
    // Actual world-oriented center relative to the car chassis (x < 0 = LEFT, x > 0 = RIGHT, z < 0 = FRONT, z > 0 = REAR)
    const c = getMeshLocalCenterInRig(mesh, rigBodyGroup);
    const isLeftSide = c.x < 0;

    if (n.startsWith('Projector_Outer_Lens_')) {
      replaceMaterial(mesh, lowLensMat);
      const sp = makeSprite(warmGlowTex, 0.72, new THREE.Vector3(c.x, c.y, c.z - 0.08));
      fxGroup.add(sp);
      lowSprites.push(sp);
    } else if (n.startsWith('Projector_Inner_Cap_')) {
      replaceMaterial(mesh, highLensMat);
      const sp = makeSprite(highGlowTex, 0.88, new THREE.Vector3(c.x, c.y, c.z - 0.08));
      fxGroup.add(sp);
      highSprites.push(sp);
    } else if (n.startsWith('Headlamp_DRL_Brow_')) {
      replaceMaterial(mesh, drlMat);
    } else if (n.startsWith('Fog_Lens_')) {
      replaceMaterial(mesh, fogLensMat);
      const sp = makeSprite(warmGlowTex, 0.52, new THREE.Vector3(c.x, c.y, c.z - 0.08));
      fxGroup.add(sp);
      fogSprites.push(sp);
    } else if (n.startsWith('Headlamp_AmberCorner_') || n.startsWith('ORVM_TurnLED_')) {
      const mat = isLeftSide ? leftAmberMat : rightAmberMat;
      replaceMaterial(mesh, mat);
      const isOrvm = n.startsWith('ORVM_TurnLED_');
      const sp = makeSprite(
        amberGlowTex,
        isOrvm ? 0.38 : 0.56,
        new THREE.Vector3(c.x + (isLeftSide ? -0.04 : 0.04), c.y, c.z - (isOrvm ? 0.02 : 0.08))
      );
      fxGroup.add(sp);
      if (isLeftSide) leftAmberSprites.push(sp);
      else rightAmberSprites.push(sp);
    } else if (n.startsWith('TailLamp_Ind_')) {
      const mat = isLeftSide ? leftAmberMat : rightAmberMat;
      replaceMaterial(mesh, mat, 'amber');
      const sp = makeSprite(amberGlowTex, 0.62, new THREE.Vector3(c.x, c.y, c.z + 0.08));
      fxGroup.add(sp);
      if (isLeftSide) leftAmberSprites.push(sp);
      else rightAmberSprites.push(sp);
    } else if (
      n.startsWith('TailLamp_Pod_Top_') ||
      n.startsWith('TailLamp_Pod_Bot_') ||
      n.startsWith('TailLamp_Lower_Base_')
    ) {
      replaceMaterial(mesh, tailRubyMat, 'ruby');
      if (n.startsWith('TailLamp_Pod_Top_') || n.startsWith('TailLamp_Pod_Bot_')) {
        const sp = makeSprite(redGlowTex, 0.66, new THREE.Vector3(c.x, c.y, c.z + 0.08));
        fxGroup.add(sp);
        tailSprites.push(sp);
      }
    } else if (n === 'Rear_HMSL_Lamp') {
      replaceMaterial(mesh, hmslMat, 'hmsl');
      const sp = makeSprite(redGlowTex, 0.54, new THREE.Vector3(c.x, c.y, c.z + 0.07));
      fxGroup.add(sp);
      hmslSprites.push(sp);
    } else if (n.startsWith('TailLamp_Reverse_')) {
      replaceMaterial(mesh, reverseWhiteMat);
      const sp = makeSprite(whiteGlowTex, 0.52, new THREE.Vector3(c.x, c.y, c.z + 0.08));
      fxGroup.add(sp);
      reverseSprites.push(sp);
    } else if (n.startsWith('Front_Wiper_')) {
      frontWipers.push({ mesh, isLeft: isLeftSide });
    } else if (n === 'Rear_Wiper_Arm') {
      rearWiperArm = mesh;
    } else if (n === 'Rear_Wiper_Blade') {
      rearWiperBlade = mesh;
    } else if (n === 'Rear_Wiper_Pivot') {
      rearWiperPivotNode = mesh;
    }
  }

  // Soft front light glow on grille/bumper (visible in front Orbit shot)
  const frontLowLightL = new THREE.PointLight(0xfff1c4, 0, 12, 1.8);
  frontLowLightL.position.set(-0.74, 0.88, -2.5);
  const frontLowLightR = new THREE.PointLight(0xfff1c4, 0, 12, 1.8);
  frontLowLightR.position.set(0.74, 0.88, -2.5);
  fxGroup.add(frontLowLightL, frontLowLightR);

  // Dual feathered ground headlight beam pools right on asphalt ahead of the Scorpio
  const lowBeamTex = createGroundBeamTexture(false);
  const highBeamTex = createGroundBeamTexture(true);
  disposables.push(lowBeamTex, highBeamTex);

  const lowBeamMat = new THREE.MeshBasicMaterial({
    map: lowBeamTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const highBeamMat = new THREE.MeshBasicMaterial({
    map: highBeamTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  disposables.push(lowBeamMat, highBeamMat);

  const lowBeamGeo = new THREE.PlaneGeometry(5.6, 15.5);
  const highBeamGeo = new THREE.PlaneGeometry(8.8, 30.0);
  disposables.push(lowBeamGeo, highBeamGeo);

  const groundFxGroup = new THREE.Group();
  groundFxGroup.name = 'Scorpio_GLB_GroundBeamFX';
  (rigRoot || rigBodyGroup).add(groundFxGroup);

  const lowBeamMesh = new THREE.Mesh(lowBeamGeo, lowBeamMat);
  lowBeamMesh.rotation.x = -Math.PI / 2;
  lowBeamMesh.position.set(0, 0.025, -10.1);
  lowBeamMesh.renderOrder = 3;

  const highBeamMesh = new THREE.Mesh(highBeamGeo, highBeamMat);
  highBeamMesh.rotation.x = -Math.PI / 2;
  highBeamMesh.position.set(0, 0.032, -17.3);
  highBeamMesh.renderOrder = 4;

  groundFxGroup.add(lowBeamMesh, highBeamMesh);

  // Twin Red / Blue VIP LED strobe pods mounted cleanly behind/inside the Scorpio Classic front grill
  const blueGlowTex = createRadialGlowTexture(
    'rgba(220,240,255,1)',
    'rgba(30,130,255,0.92)'
  );
  disposables.push(blueGlowTex);

  const modelBox = new THREE.Box3().setFromObject(model);
  const frontLocal = rigBodyGroup.worldToLocal(
    new THREE.Vector3(
      (modelBox.min.x + modelBox.max.x) * 0.5,
      modelBox.min.y + 0.86,
      modelBox.min.z
    )
  );
  // Keep strobe pods flush against the Scorpio nose (around z ~ -2.18)
  const grillZ = Math.max(-2.45, Math.min(-1.95, frontLocal.z + 0.08));
  const grillY = 0.89;
  const podGeo = new THREE.BoxGeometry(0.18, 0.055, 0.045);
  const vipRedMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: new THREE.Color(0xff1414),
    emissiveIntensity: 0,
    roughness: 0.2,
    metalness: 0.1,
  });
  const vipBlueMat = new THREE.MeshStandardMaterial({
    color: 0x1e80ff,
    emissive: new THREE.Color(0x1478ff),
    emissiveIntensity: 0,
    roughness: 0.2,
    metalness: 0.1,
  });
  disposables.push(podGeo, vipRedMat, vipBlueMat);

  const vipRedPod = new THREE.Mesh(podGeo, vipRedMat);
  vipRedPod.position.set(-0.26, grillY, grillZ);
  const vipBluePod = new THREE.Mesh(podGeo, vipBlueMat);
  vipBluePod.position.set(0.26, grillY, grillZ);

  const vipRedFlare = makeSprite(redGlowTex, 1.05, new THREE.Vector3(-0.26, grillY, grillZ - 0.12));
  const vipBlueFlare = makeSprite(blueGlowTex, 1.05, new THREE.Vector3(0.26, grillY, grillZ - 0.12));

  const vipRedLight = new THREE.PointLight(0xff1a1a, 0, 14, 1.6);
  vipRedLight.position.set(-0.36, grillY, grillZ - 0.35);
  const vipBlueLight = new THREE.PointLight(0x1a78ff, 0, 14, 1.6);
  vipBlueLight.position.set(0.36, grillY, grillZ - 0.35);

  fxGroup.add(vipRedPod, vipBluePod, vipRedFlare, vipBlueFlare, vipRedLight, vipBlueLight);

  // Subtle alternating red/blue road wash directly ahead of the Scorpio bumper
  const vipGroundGeo = new THREE.PlaneGeometry(4.4, 5.8);
  const vipRedGroundMat = new THREE.MeshBasicMaterial({
    map: redGlowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const vipBlueGroundMat = new THREE.MeshBasicMaterial({
    map: blueGlowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  disposables.push(vipGroundGeo, vipRedGroundMat, vipBlueGroundMat);

  const vipRedGround = new THREE.Mesh(vipGroundGeo, vipRedGroundMat);
  vipRedGround.rotation.x = -Math.PI / 2;
  vipRedGround.position.set(-1.35, 0.04, -5.0);
  vipRedGround.renderOrder = 5;

  const vipBlueGround = new THREE.Mesh(vipGroundGeo, vipBlueGroundMat);
  vipBlueGround.rotation.x = -Math.PI / 2;
  vipBlueGround.position.set(1.35, 0.04, -5.0);
  vipBlueGround.renderOrder = 5;

  groundFxGroup.add(vipRedGround, vipBlueGround);

  // Build real pivoting groups for Front Wipers & Rear Tailgate Wiper
  const frontWiperPivots: Array<{ group: THREE.Group; baseAngle: number; sweepDir: number }> = [];
  for (const fw of frontWipers) {
    const parent = fw.mesh.parent;
    if (!parent) continue;
    const box = new THREE.Box3().setFromObject(fw.mesh);
    const localMin = parent.worldToLocal(box.min.clone());
    const localMax = parent.worldToLocal(box.max.clone());
    // Hinge sits near the inner-lower end of each wiper blade in GLB local space
    const pivotPos = new THREE.Vector3(
      fw.isLeft ? localMin.x + 0.04 : localMax.x - 0.04,
      localMin.y + 0.015,
      (localMin.z + localMax.z) * 0.5
    );
    const pivot = new THREE.Group();
    pivot.name = `Scorpio_WiperPivot_${fw.isLeft ? 'L' : 'R'}`;
    pivot.position.copy(pivotPos);
    parent.add(pivot);
    fw.mesh.position.sub(pivotPos);
    pivot.add(fw.mesh);
    frontWiperPivots.push({
      group: pivot,
      baseAngle: 0,
      sweepDir: fw.isLeft ? 1 : -1,
    });
  }

  let rearWiperPivotGroup: THREE.Group | null = null;
  if (rearWiperArm && rearWiperArm.parent) {
    const parent = rearWiperArm.parent;
    const pivotWorld = new THREE.Vector3();
    if (rearWiperPivotNode) {
      new THREE.Box3().setFromObject(rearWiperPivotNode).getCenter(pivotWorld);
    } else {
      new THREE.Box3().setFromObject(rearWiperArm).getCenter(pivotWorld);
    }
    const pivotLocal = parent.worldToLocal(pivotWorld.clone());
    rearWiperPivotGroup = new THREE.Group();
    rearWiperPivotGroup.name = 'Scorpio_RearWiperPivot';
    rearWiperPivotGroup.position.copy(pivotLocal);
    parent.add(rearWiperPivotGroup);
    rearWiperArm.position.sub(pivotLocal);
    rearWiperPivotGroup.add(rearWiperArm);
    if (rearWiperBlade && rearWiperBlade.parent === parent) {
      rearWiperBlade.position.sub(pivotLocal);
      rearWiperPivotGroup.add(rearWiperBlade);
    }
  }

  // Keep reference to bodyWrap just to ensure matrix validity
  void bodyWrap;

  const update = (s: ScorpioGlbLightsState) => {
    const isDark = s.weather === 'night' || s.weather === 'fog';
    const isRain = s.weather === 'rain';
    const isLow = s.headlightMode === 1;
    const isHigh = s.headlightMode === 2;
    const hlOn = s.headlightMode > 0;

    // Headlight projector lenses + flare sprites
    lowLensMat.emissiveIntensity = isHigh ? 5.2 : isLow ? 4.2 : 0;
    highLensMat.emissiveIntensity = isHigh ? 7.0 : isLow ? 0.45 : 0;
    fogLensMat.emissiveIntensity = hlOn ? 3.2 : 0;
    drlMat.emissiveIntensity = hlOn ? 2.6 : s.engineOn ? 1.1 : 0.08;

    const lowOp = isHigh ? 0.9 : isLow ? (isDark ? 0.92 : 0.78) : 0;
    const highOp = isHigh ? (isDark ? 1.0 : 0.92) : 0;
    const fogOp = hlOn ? (isDark ? 0.78 : 0.62) : 0;
    for (const sp of lowSprites) (sp.material as THREE.SpriteMaterial).opacity = lowOp;
    for (const sp of highSprites) (sp.material as THREE.SpriteMaterial).opacity = highOp;
    for (const sp of fogSprites) (sp.material as THREE.SpriteMaterial).opacity = fogOp;

    const plInt = isHigh ? (isDark ? 26 : 12) : isLow ? (isDark ? 14 : 6) : 0;
    frontLowLightL.intensity = plInt;
    frontLowLightR.intensity = plInt;

    // Ground headlight projection cones on asphalt (clearly visible day & night!)
    lowBeamMesh.visible = hlOn;
    highBeamMesh.visible = isHigh;
    lowBeamMat.opacity = isHigh
      ? isDark
        ? 0.68
        : isRain
        ? 0.52
        : 0.36
      : isLow
      ? isDark
        ? 0.76
        : isRain
        ? 0.56
        : 0.38
      : 0;
    highBeamMat.opacity = isHigh ? (isDark ? 0.92 : isRain ? 0.72 : 0.52) : 0;

    // Left / Right / Hazard amber indicators (front corner + ORVM LED + rear pillar!)
    leftAmberMat.emissiveIntensity = s.leftBlinkOn ? 6.5 : 0;
    rightAmberMat.emissiveIntensity = s.rightBlinkOn ? 6.5 : 0;
    const lAmberOp = s.leftBlinkOn ? 0.96 : 0;
    const rAmberOp = s.rightBlinkOn ? 0.96 : 0;
    for (const sp of leftAmberSprites) (sp.material as THREE.SpriteMaterial).opacity = lAmberOp;
    for (const sp of rightAmberSprites) (sp.material as THREE.SpriteMaterial).opacity = rAmberOp;

    // Rear tail lamps + Brake stop lamps + spoiler HMSL bar
    tailRubyMat.emissiveIntensity = s.braking ? 6.2 : hlOn ? 3.2 : 0.28;
    const tailOp = s.braking ? 0.95 : hlOn ? 0.66 : 0;
    for (const sp of tailSprites) (sp.material as THREE.SpriteMaterial).opacity = tailOp;

    hmslMat.emissiveIntensity = s.braking ? 7.0 : 0;
    const hmslOp = s.braking ? 0.9 : 0;
    for (const sp of hmslSprites) (sp.material as THREE.SpriteMaterial).opacity = hmslOp;

    // Rear white reverse lamps (active in R gear)
    reverseWhiteMat.emissiveIntensity = s.reversing ? 5.6 : 0;
    const revOp = s.reversing ? 0.88 : 0;
    for (const sp of reverseSprites) (sp.material as THREE.SpriteMaterial).opacity = revOp;

    // Animated front windshield wipers & rear tailgate wiper
    const sweep01 = s.wipersActive ? Math.sin(s.wiperPhase) * 0.5 + 0.5 : 0;
    for (const fp of frontWiperPivots) {
      fp.group.rotation.z = fp.baseAngle + sweep01 * 0.72 * fp.sweepDir;
    }
    if (rearWiperPivotGroup) {
      rearWiperPivotGroup.rotation.z = sweep01 * 1.45;
    }

    // VIP Hooter alternating double-flash Red (left grill) & Blue (right grill) LED strobes
    const vipOn = Boolean(s.hooterActive);
    vipRedPod.visible = vipOn;
    vipBluePod.visible = vipOn;
    vipRedGround.visible = vipOn;
    vipBlueGround.visible = vipOn;
    if (vipOn) {
      // Authentic rapid LED convoy double-flash cycle (~0.56s loop)
      const phase = (performance.now() * 0.001) % 0.56;
      const redFlash = (phase >= 0.0 && phase < 0.065) || (phase >= 0.11 && phase < 0.175);
      const blueFlash = (phase >= 0.28 && phase < 0.345) || (phase >= 0.39 && phase < 0.455);
      vipRedMat.emissiveIntensity = redFlash ? 9.0 : 0.3;
      vipBlueMat.emissiveIntensity = blueFlash ? 9.0 : 0.3;
      (vipRedFlare.material as THREE.SpriteMaterial).opacity = redFlash ? 0.98 : 0;
      (vipBlueFlare.material as THREE.SpriteMaterial).opacity = blueFlash ? 0.98 : 0;
      vipRedLight.intensity = redFlash ? 22 : 0;
      vipBlueLight.intensity = blueFlash ? 22 : 0;
      vipRedGroundMat.opacity = redFlash ? 0.42 : 0;
      vipBlueGroundMat.opacity = blueFlash ? 0.42 : 0;
    } else {
      vipRedMat.emissiveIntensity = 0;
      vipBlueMat.emissiveIntensity = 0;
      (vipRedFlare.material as THREE.SpriteMaterial).opacity = 0;
      (vipBlueFlare.material as THREE.SpriteMaterial).opacity = 0;
      vipRedLight.intensity = 0;
      vipBlueLight.intensity = 0;
      vipRedGroundMat.opacity = 0;
      vipBlueGroundMat.opacity = 0;
    }
  };

  const dispose = () => {
    if (fxGroup.parent) fxGroup.parent.remove(fxGroup);
    if (groundFxGroup.parent) groundFxGroup.parent.remove(groundFxGroup);
    for (const d of disposables) d.dispose();
  };

  return { update, dispose };
}
