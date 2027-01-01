import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Converts a grayscale height canvas into a tangent-space PBR Normal Map */
function heightToNormalTexture(heightCanvas: HTMLCanvasElement, strength = 2.4): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const outCtx = out.getContext('2d')!;
  const img = outCtx.createImageData(w, h);
  const dst = img.data;

  const sample = (x: number, y: number): number => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * w + x) * 4;
      dst[idx] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

interface BuildingPBRSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

function createIndianBuildingPBR(maxAniso: number): BuildingPBRSet {
  const size = 512;
  const rand = seededRand(2026);

  const colC = document.createElement('canvas');
  const hgtC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  const emiC = document.createElement('canvas');
  for (const c of [colC, hgtC, rghC, emiC]) {
    c.width = size;
    c.height = size;
  }

  const cCtx = colC.getContext('2d')!;
  const hCtx = hgtC.getContext('2d')!;
  const rCtx = rghC.getContext('2d')!;
  const eCtx = emiC.getContext('2d')!;

  // Base concrete/plaster facade
  cCtx.fillStyle = '#c8bfb2';
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#b0b0b0';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8'; // matte plaster
  rCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  // Subtle weathered plaster noise
  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 180 + Math.floor(rand() * 35);
    cCtx.fillStyle = `rgba(${v},${v - 8},${v - 18},0.22)`;
    cCtx.fillRect(x, y, 4, 4);
    hCtx.fillStyle = `rgba(${v},${v},${v},0.18)`;
    hCtx.fillRect(x, y, 3, 3);
  }

  // Floor ledges & architectural bands
  const floors = 8;
  const cols = 6;
  const floorH = size / floors;
  const colW = size / cols;

  for (let f = 0; f < floors; f++) {
    const y0 = f * floorH;
    // Horizontal concrete slab ledge
    cCtx.fillStyle = '#9e9588';
    cCtx.fillRect(0, y0, size, 7);
    hCtx.fillStyle = '#ffffff';
    hCtx.fillRect(0, y0, size, 7);
    rCtx.fillStyle = '#e6e6e6';
    rCtx.fillRect(0, y0, size, 7);

    // Windows per floor
    for (let col = 0; col < cols; col++) {
      const wx = col * colW + 10;
      const wy = y0 + 13;
      const ww = colW - 20;
      const wh = floorH - 22;

      // Window frame
      cCtx.fillStyle = '#3f454d';
      cCtx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      hCtx.fillStyle = '#404040'; // recessed glass
      hCtx.fillRect(wx, wy, ww, wh);

      // Glossy glass roughness (dark = smooth/reflective)
      rCtx.fillStyle = '#262626';
      rCtx.fillRect(wx, wy, ww, wh);

      // Window glass tint + emissive interior lighting
      const litRoll = rand();
      if (litRoll > 0.58) {
        const warm = rand() > 0.35;
        cCtx.fillStyle = warm ? '#73654f' : '#586d7a';
        cCtx.fillRect(wx, wy, ww, wh);
        eCtx.fillStyle = warm ? '#ffcf7d' : '#b8e2ff';
        eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      } else {
        cCtx.fillStyle = '#233240';
        cCtx.fillRect(wx, wy, ww, wh);
      }

      // Window mullion bar
      cCtx.fillStyle = '#2c3138';
      cCtx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      eCtx.fillStyle = '#000000';
      eCtx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
    }
  }

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = heightToNormalTexture(hgtC, 3.0);
  const roughnessMap = new THREE.CanvasTexture(rghC);
  const emissiveMap = new THREE.CanvasTexture(emiC);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  for (const t of [map, normalMap, roughnessMap, emissiveMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
  }

  return { map, normalMap, roughnessMap, emissiveMap };
}

function createAsphaltMicroPBR(maxAniso: number): { normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 256;
  const rand = seededRand(9001);
  const hgtC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  hgtC.width = rghC.width = size;
  hgtC.height = rghC.height = size;
  const hCtx = hgtC.getContext('2d')!;
  const rCtx = rghC.getContext('2d')!;

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 70 + Math.floor(rand() * 140);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(x, y, 2, 2);
    const rv = 140 + Math.floor(rand() * 95);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, 2, 2);
  }

  const normalMap = heightToNormalTexture(hgtC, 2.2);
  const roughnessMap = new THREE.CanvasTexture(rghC);
  for (const t of [normalMap, roughnessMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 6);
    t.anisotropy = maxAniso;
  }
  return { normalMap, roughnessMap };
}

/** Generates clean world-space box UVs for untextured building meshes */
function ensureBoxUVs(geo: THREE.BufferGeometry, tileSizeM = 16): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const norm = geo.getAttribute('normal');
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x / tileSizeM;
      uvs[i * 2 + 1] = z / tileSizeM;
    } else if (nx >= nz) {
      uvs[i * 2] = z / tileSizeM;
      uvs[i * 2 + 1] = y / tileSizeM;
    } else {
      uvs[i * 2] = x / tileSizeM;
      uvs[i * 2 + 1] = y / tileSizeM;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/** Builds a fast procedural PMREM sky/ground environment map for realistic PBR reflections */
function setupPMREMEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  if (scene.environment) return;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const skyGeo = new THREE.SphereGeometry(50, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {},
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vPos;
      void main() {
        float h = clamp(vPos.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 ground = vec3(0.32, 0.30, 0.27);
        vec3 horizon = vec3(0.86, 0.90, 0.95);
        vec3 zenith = vec3(0.28, 0.52, 0.85);
        vec3 col = h < 0.5 ? mix(ground, horizon, h * 2.0) : mix(horizon, zenith, (h - 0.5) * 2.0);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // Bright sun disc in env map for crisp specular highlights on Vehicle & glass
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(4, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff5dc })
  );
  sunDisc.position.set(22, 26, -16);
  envScene.add(sunDisc);

  const rt = pmrem.fromScene(envScene, 0.03);
  scene.environment = rt.texture;
  skyGeo.dispose();
  skyMat.dispose();
  pmrem.dispose();
}

interface SamplePoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

function sampleMeshVertices(
  chunkRoot: THREE.Object3D,
  targetName: string,
  cellSizeM: number,
  maxPoints: number,
  excludeCenter?: THREE.Vector3,
  excludeRadiusM = 0
): SamplePoint[] {
  const buckets = new Map<string, SamplePoint>();
  const v = new THREE.Vector3();
  const nextV = new THREE.Vector3();

  chunkRoot.updateMatrixWorld(true);
  chunkRoot.traverse((obj) => {
    if (obj.name !== targetName && obj.parent?.name !== targetName) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;

    const step = Math.max(1, Math.floor(pos.count / 12000));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (excludeCenter && Math.hypot(v.x - excludeCenter.x, v.z - excludeCenter.z) < excludeRadiusM) {
        continue;
      }
      const gx = Math.floor(v.x / cellSizeM);
      const gz = Math.floor(v.z / cellSizeM);
      const key = `${gx}_${gz}`;
      if (buckets.has(key)) continue;

      let yaw = 0;
      if (i + 1 < pos.count) {
        nextV.fromBufferAttribute(pos, i + 1).applyMatrix4(mesh.matrixWorld);
        const dx = nextV.x - v.x;
        const dz = nextV.z - v.z;
        if (dx * dx + dz * dz > 0.01) yaw = Math.atan2(dx, dz);
      }
      buckets.set(key, { x: v.x, y: v.y, z: v.z, yaw });
      if (buckets.size >= maxPoints) return;
    }
  });

  return Array.from(buckets.values());
}

/**
 * Upgrades 0_0.glb with PBR materials, procedural texture/normal/roughness/emissive maps,
 * PMREM reflections, and GPU-instanced high-poly streetlights, trees & road studs.
 */
export function enhanceKanpurEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  chunkRoot: THREE.Object3D
): void {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  setupPMREMEnvironment(scene, renderer);

  const buildingPBR = createIndianBuildingPBR(maxAniso);
  const asphaltPBR = createAsphaltMicroPBR(maxAniso);
  let zSquareCenter: THREE.Vector3 | undefined;

  // 1. Upgrade GLB meshes with PBR, Texture Mapping & Emissive Maps
  chunkRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.frustumCulled = false;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const upgradedMats = mats.map((orig) => {
      const m = orig as THREE.MeshStandardMaterial;
      const name = (m?.name || '').toLowerCase();

      // Keep Z Square Mall custom facade crisp, add PBR glass reflection + subtle emissive glow
      if (name.includes('z_square')) {
        const box = new THREE.Box3().setFromObject(mesh);
        zSquareCenter = box.getCenter(new THREE.Vector3());
        if (m.map) m.map.anisotropy = maxAniso;
        m.roughness = 0.35;
        m.metalness = 0.15;
        m.envMapIntensity = 1.25;
        m.emissive = new THREE.Color(0xfff1d6);
        m.emissiveMap = m.map || null;
        m.emissiveIntensity = 0.16;
        m.needsUpdate = true;
        return m;
      }

      // Satellite ground: crisp anisotropic matte
      if (name.includes('rast') || obj.name === 'EXPORT_GOOGLE_SAT_WM') {
        if (m.map) m.map.anisotropy = maxAniso;
        m.roughness = 0.96;
        m.metalness = 0.0;
        m.envMapIntensity = 0.25;
        m.needsUpdate = true;
        return m;
      }

      // Roads: PBR micro-normal & roughness maps
      if (name.includes('asphalt') || obj.name === 'Ways') {
        if (m.map) m.map.anisotropy = maxAniso;
        m.normalMap = asphaltPBR.normalMap;
        m.normalScale = new THREE.Vector2(0.55, 0.55);
        m.roughnessMap = asphaltPBR.roughnessMap;
        m.roughness = 0.82;
        m.metalness = 0.04;
        m.envMapIntensity = 0.65;
        m.needsUpdate = true;
        return m;
      }

      // Untextured city buildings (Material.002) -> full PBR facade + emissive lit windows
      if (name === 'material.002' || (!m.map && obj.name === 'Areas')) {
        mesh.visible = false;
        ensureBoxUVs(mesh.geometry, 18);
        return new THREE.MeshStandardMaterial({
          name: 'Kanpur_Building_PBR_Pro',
          map: buildingPBR.map,
          normalMap: buildingPBR.normalMap,
          normalScale: new THREE.Vector2(0.9, 0.9),
          roughnessMap: buildingPBR.roughnessMap,
          roughness: 0.85,
          metalness: 0.12,
          emissive: new THREE.Color(0xffdfa8),
          emissiveMap: buildingPBR.emissiveMap,
          emissiveIntensity: 0.42,
          envMapIntensity: 0.9,
        });
      }

      // All other textured meshes (curbs, dividers, Material.003)
      if (m.map) m.map.anisotropy = maxAniso;
      if (m.isMeshStandardMaterial) {
        m.envMapIntensity = 0.7;
        m.needsUpdate = true;
      }
      return m;
    });

    mesh.material = Array.isArray(mesh.material) ? upgradedMats : upgradedMats[0];
  });

  // 2. GPU Instancing: High-poly Streetlights, Emissive Road Studs & Sculpted Roadside Trees
  const oldGroup = scene.getObjectByName('kanpur_env_pro_instanced');
  if (oldGroup) scene.remove(oldGroup);
  const envGroup = new THREE.Group();
  envGroup.name = 'kanpur_env_pro_instanced';

  const dividerLamps = sampleMeshVertices(chunkRoot, 'Kanpur_Road_Dividers', 30, 180, zSquareCenter, 22);
  const dividerStuds = sampleMeshVertices(chunkRoot, 'Kanpur_Road_Dividers', 9, 420);
  const curbTrees: SamplePoint[] = [];

  const dummy = new THREE.Object3D();
  const rand = seededRand(458282);

  // --- A. GPU-Instanced High-Poly Double-Arm Streetlights + Emissive LED Panels ---
  if (dividerLamps.length > 0) {
    const count = dividerLamps.length;
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      metalness: 0.78,
      roughness: 0.34,
      envMapIntensity: 1.2,
    });
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xfff3d6,
      emissive: new THREE.Color(0xffc978),
      emissiveIntensity: 2.6,
      roughness: 0.2,
    });

    // High-poly tapered shaft + concrete base flange
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.14, 7.6, 16, 1);
    poleGeo.translate(0, 3.8, 0);
    const baseGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.65, 16);
    baseGeo.translate(0, 0.32, 0);
    // Double luminaire arms & emissive LED heads
    const armGeo = new THREE.BoxGeometry(2.6, 0.1, 0.12);
    armGeo.translate(0, 7.55, 0);
    const ledGeo = new THREE.BoxGeometry(0.55, 0.08, 0.26);

    const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, count);
    const baseInst = new THREE.InstancedMesh(baseGeo, poleMat, count);
    const armInst = new THREE.InstancedMesh(armGeo, poleMat, count);
    const ledInst = new THREE.InstancedMesh(ledGeo, ledMat, count * 2);

    for (let i = 0; i < count; i++) {
      const p = dividerLamps[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);
      baseInst.setMatrixAt(i, dummy.matrix);
      armInst.setMatrixAt(i, dummy.matrix);

      // Left & right emissive LED heads
      for (let side = 0; side < 2; side++) {
        const offset = side === 0 ? -1.15 : 1.15;
        dummy.position.set(
          p.x + Math.cos(p.yaw) * offset,
          p.y + 7.46,
          p.z - Math.sin(p.yaw) * offset
        );
        dummy.rotation.set(0, p.yaw, 0);
        dummy.updateMatrix();
        ledInst.setMatrixAt(i * 2 + side, dummy.matrix);
      }
    }

    for (const inst of [poleInst, baseInst, armInst, ledInst]) {
      inst.instanceMatrix.needsUpdate = true;
      inst.frustumCulled = false;
      envGroup.add(inst);
    }
  }

  // --- B. GPU-Instanced Emissive Amber Cat's-Eye Road Studs ---
  if (dividerStuds.length > 0) {
    const studGeo = new THREE.BoxGeometry(0.18, 0.06, 0.18);
    const studMat = new THREE.MeshStandardMaterial({
      color: 0xffb300,
      emissive: new THREE.Color(0xff9d00),
      emissiveIntensity: 2.2,
      roughness: 0.25,
      metalness: 0.3,
    });
    const studInst = new THREE.InstancedMesh(studGeo, studMat, dividerStuds.length);
    for (let i = 0; i < dividerStuds.length; i++) {
      const p = dividerStuds[i];
      dummy.position.set(p.x, p.y + 0.05, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      studInst.setMatrixAt(i, dummy.matrix);
    }
    studInst.instanceMatrix.needsUpdate = true;
    studInst.frustumCulled = false;
    envGroup.add(studInst);
  }

  // --- C. GPU-Instanced High-Poly Sculpted Roadside Trees ---
  if (curbTrees.length > 0) {
    const count = curbTrees.length;
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.32, 3.6, 12);
    trunkGeo.translate(0, 1.8, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x4f3b2c,
      roughness: 0.92,
      metalness: 0.0,
    });

    // High-poly organic icosahedron canopies (2-tier InstancedMesh for rich silhouette)
    const canopyLowerGeo = new THREE.IcosahedronGeometry(2.15, 2);
    canopyLowerGeo.scale(1.15, 0.78, 1.15);
    canopyLowerGeo.translate(0, 4.4, 0);

    const canopyUpperGeo = new THREE.IcosahedronGeometry(1.55, 2);
    canopyUpperGeo.scale(1.05, 0.85, 1.05);
    canopyUpperGeo.translate(0.35, 5.7, -0.2);

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0x2f5e2e,
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.45,
    });

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const lowerInst = new THREE.InstancedMesh(canopyLowerGeo, foliageMat, count);
    const upperInst = new THREE.InstancedMesh(canopyUpperGeo, foliageMat, count);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const p = curbTrees[i];
      const sc = 0.8 + rand() * 0.55;
      // Offset 2.2m outward from curb so trees stay off asphalt
      const side = rand() > 0.5 ? 1 : -1;
      dummy.position.set(p.x + Math.cos(p.yaw) * 2.2 * side, p.y, p.z - Math.sin(p.yaw) * 2.2 * side);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc * (0.9 + rand() * 0.25), sc);
      dummy.updateMatrix();

      trunkInst.setMatrixAt(i, dummy.matrix);
      lowerInst.setMatrixAt(i, dummy.matrix);
      upperInst.setMatrixAt(i, dummy.matrix);

      // Subtle natural green variation per tree instance
      color.setHSL(0.28 + (rand() - 0.5) * 0.06, 0.38 + rand() * 0.14, 0.24 + rand() * 0.1);
      lowerInst.setColorAt(i, color);
      color.offsetHSL(0.01, 0.04, 0.05);
      upperInst.setColorAt(i, color);
    }

    for (const inst of [trunkInst, lowerInst, upperInst]) {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.frustumCulled = false;
      envGroup.add(inst);
    }
  }

  scene.add(envGroup);
  console.info(
    `[KanpurEnvironmentPro] PBR + Emissive + GPU Instancing active: ${dividerLamps.length} lamps, ${dividerStuds.length} studs, ${curbTrees.length} trees`
  );
}
