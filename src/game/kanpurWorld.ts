import * as THREE from 'three';
import {
  ROAD_LINES,
  WORLD_HALF_SIZE,
  getRoadWidthAt,
} from './types';
import type { TextureLibrary } from './textures';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  kind: 'building' | 'divider' | 'landmark' | 'pillar';
}

export interface CircleCollider {
  x: number;
  z: number;
  r: number;
}

export interface TrafficSignalNode {
  x: number;
  z: number;
  axis: 'x' | 'z'; // which travel direction faces this signal
  redMesh: THREE.Mesh;
  amberMesh: THREE.Mesh;
  greenMesh: THREE.Mesh;
}

export interface SpeedBreaker {
  x: number;
  z: number;
  axis: 'x' | 'z'; // road direction
  halfLen: number;
}

export interface KanpurWorld {
  group: THREE.Group;
  colliders: ColliderBox[];
  circleColliders: CircleCollider[];
  speedBreakers: SpeedBreaker[];
  streetLampBulbs: THREE.MeshBasicMaterial;
  roadMaterial: THREE.MeshStandardMaterial;
  signalNodes: TrafficSignalNode[];
  clockGlowMat: THREE.MeshStandardMaterial;
  windowNightMat: THREE.MeshStandardMaterial;
  updateSignals: (timeSec: number) => 'ns' | 'ew';
  getSignalStateForAxis: (axis: 'x' | 'z', timeSec: number) => 'green' | 'amber' | 'red';
  setNightFactor: (nightFactor: number, rainFactor: number) => void;
  dispose: () => void;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildKanpurWorld(tex: TextureLibrary): KanpurWorld {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const circleColliders: CircleCollider[] = [];
  const speedBreakers: SpeedBreaker[] = [];
  const signalNodes: TrafficSignalNode[] = [];
  const rand = seededRandom(7801); // UP-78 Kanpur seed

  // Shared materials
  const roadMaterial = new THREE.MeshStandardMaterial({
    map: tex.asphalt,
    bumpMap: tex.asphaltBump,
    bumpScale: 0.03,
    roughness: 0.86,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const footpathMat = new THREE.MeshStandardMaterial({
    map: tex.footpath,
    roughness: 0.92,
    metalness: 0.02,
  });
  const kerbMat = new THREE.MeshStandardMaterial({
    map: tex.kerbStripe,
    roughness: 0.85,
    metalness: 0.04,
  });
  const laneDashMat = new THREE.MeshBasicMaterial({
    color: 0xf1f5f9,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const yellowDashMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const metalPoleMat = new THREE.MeshStandardMaterial({
    color: 0x3b424c,
    roughness: 0.55,
    metalness: 0.72,
  });
  const streetLampBulbs = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  const clockGlowMat = new THREE.MeshStandardMaterial({
    map: tex.clockFace,
    emissive: 0xffe4a3,
    emissiveMap: tex.clockFace,
    emissiveIntensity: 0.25,
    roughness: 0.45,
  });
  const windowNightMat = new THREE.MeshStandardMaterial({
    color: 0x263242,
    emissive: 0xffc978,
    emissiveIntensity: 0.05,
    roughness: 0.25,
    metalness: 0.55,
  });

  // 1. Extended flat horizon terrain (prevents floating world edge)
  const groundGeo = new THREE.PlaneGeometry(2400, 2400);
  const groundMat = new THREE.MeshStandardMaterial({
    map: tex.groundGrass,
    roughness: 0.96,
    metalness: 0.0,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.04;
  ground.receiveShadow = true;
  group.add(ground);

  // Subtle paved urban apron around city center
  const urbanBase = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_HALF_SIZE * 2 + 120, WORLD_HALF_SIZE * 2 + 120),
    new THREE.MeshStandardMaterial({ color: 0x8f877b, roughness: 0.95 })
  );
  urbanBase.rotation.x = -Math.PI / 2;
  urbanBase.position.y = -0.02;
  urbanBase.receiveShadow = true;
  group.add(urbanBase);

  // 2. Road Network (East-West and North-South corridors)
  const roadTotalLen = WORLD_HALF_SIZE * 2 + 160;
  for (const rCoord of ROAD_LINES) {
    const rw = getRoadWidthAt(rCoord);
    // East-West road along Z = rCoord
    const ewRoad = new THREE.Mesh(new THREE.PlaneGeometry(roadTotalLen, rw), roadMaterial);
    ewRoad.rotation.x = -Math.PI / 2;
    ewRoad.position.set(0, 0.015, rCoord);
    ewRoad.receiveShadow = true;
    group.add(ewRoad);

    // North-South road along X = rCoord
    const nsRoad = new THREE.Mesh(new THREE.PlaneGeometry(rw, roadTotalLen), roadMaterial);
    nsRoad.rotation.x = -Math.PI / 2;
    nsRoad.position.set(rCoord, 0.018, 0);
    nsRoad.receiveShadow = true;
    group.add(nsRoad);
  }

  // Footpaths + Divided Kerbs + Lane Dashes + Zebra Crossings
  const segLen = 130;
  const dashGeoEW = new THREE.PlaneGeometry(4.2, 0.24);
  const dashGeoNS = new THREE.PlaneGeometry(0.24, 4.2);

  for (const rCoord of ROAD_LINES) {
    const rw = getRoadWidthAt(rCoord);
    const halfW = rw / 2;

    for (let i = -3; i < 3; i++) {
      const segStart = i * segLen;
      const segEnd = (i + 1) * segLen;
      const mid = (segStart + segEnd) / 2;
      const clampedStart = Math.max(-WORLD_HALF_SIZE - 40, segStart);
      const clampedEnd = Math.min(WORLD_HALF_SIZE + 40, segEnd);
      if (clampedEnd <= clampedStart) continue;

      const isOuter = i < -2 || i >= 2;
      const padA = isOuter ? 10 : getRoadWidthAt(segStart) / 2 + 14;
      const padB = isOuter ? 10 : getRoadWidthAt(segEnd) / 2 + 14;
      const usableStart = clampedStart + padA;
      const usableEnd = clampedEnd - padB;
      const usableLen = usableEnd - usableStart;

      if (usableLen > 12) {
        const usableMid = (usableStart + usableEnd) / 2;
        // East-West central road divider (along Z = rCoord)
        if (!(rCoord === 0 && Math.abs(usableMid) < 40)) {
          const div = new THREE.Mesh(
            new THREE.BoxGeometry(usableLen, 0.28, 0.9),
            kerbMat
          );
          div.position.set(usableMid, 0.14, rCoord);
          div.castShadow = true;
          div.receiveShadow = true;
          group.add(div);
        }

        // North-South central road divider (along X = rCoord)
        if (!(rCoord === 0 && Math.abs(usableMid) < 40)) {
          const div = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 0.28, usableLen),
            kerbMat
          );
          div.position.set(rCoord, 0.14, usableMid);
          div.castShadow = true;
          div.receiveShadow = true;
          group.add(div);
        }

        // Footpaths flanking both sides of EW road
        for (const side of [-1, 1]) {
          const fpEW = new THREE.Mesh(
            new THREE.BoxGeometry(usableLen, 0.18, 3.2),
            footpathMat
          );
          fpEW.position.set(usableMid, 0.09, rCoord + side * (halfW + 1.6));
          fpEW.receiveShadow = true;
          group.add(fpEW);

          const fpNS = new THREE.Mesh(
            new THREE.BoxGeometry(3.2, 0.18, usableLen),
            footpathMat
          );
          fpNS.position.set(rCoord + side * (halfW + 1.6), 0.09, usableMid);
          fpNS.receiveShadow = true;
          group.add(fpNS);
        }

        // Lane dashes
        for (let p = usableStart + 5; p < usableEnd - 5; p += 11) {
          for (const laneSign of [-1, 1]) {
            const dEW = new THREE.Mesh(dashGeoEW, laneDashMat);
            dEW.rotation.x = -Math.PI / 2;
            dEW.position.set(p, 0.032, rCoord + laneSign * (halfW * 0.52));
            group.add(dEW);

            const dNS = new THREE.Mesh(dashGeoNS, laneDashMat);
            dNS.rotation.x = -Math.PI / 2;
            dNS.position.set(rCoord + laneSign * (halfW * 0.52), 0.032, p);
            group.add(dNS);
          }
        }
      }

      // Speed breakers on approaches inside the city grid
      if (i >= -2 && i < 2 && rCoord !== 0) {
        const sbPos = mid;
        const sbEW = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.12, rw - 1.5),
          kerbMat
        );
        sbEW.position.set(sbPos, 0.06, rCoord);
        group.add(sbEW);
        speedBreakers.push({ x: sbPos, z: rCoord, axis: 'x', halfLen: rw / 2 });
      }
    }
  }

  // Zebra crossings & Traffic Signals at major intersections
  const majorIntersections: Array<[number, number]> = [
    [-130, 0], [130, 0], [0, -130], [0, 130],
    [-130, -130], [130, -130], [-130, 130], [130, 130],
  ];
  const zebraGeo = new THREE.PlaneGeometry(2.6, 1.0);
  const redOff = 0x451212;
  const amberOff = 0x47330c;
  const greenOff = 0x0d3d24;

  const createSignalPost = (px: number, pz: number, rotY: number, axis: 'x' | 'z') => {
    const post = new THREE.Group();
    post.position.set(px, 0, pz);
    post.rotation.y = rotY;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 5.8, 8), metalPoleMat);
    pole.position.y = 2.9;
    pole.castShadow = true;
    post.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 2.8), metalPoleMat);
    arm.position.set(0, 5.5, 1.3);
    post.add(arm);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 1.35, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.6, metalness: 0.3 })
    );
    box.position.set(0, 5.4, 2.5);
    post.add(box);

    const redMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 12),
      new THREE.MeshBasicMaterial({ color: redOff })
    );
    redMesh.position.set(0, 5.8, 2.69);
    post.add(redMesh);

    const amberMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 12),
      new THREE.MeshBasicMaterial({ color: amberOff })
    );
    amberMesh.position.set(0, 5.4, 2.69);
    post.add(amberMesh);

    const greenMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 12),
      new THREE.MeshBasicMaterial({ color: greenOff })
    );
    greenMesh.position.set(0, 5.0, 2.69);
    post.add(greenMesh);

    group.add(post);
    signalNodes.push({ x: px, z: pz, axis, redMesh, amberMesh, greenMesh });
  };

  for (const [ix, iz] of majorIntersections) {
    const rwX = getRoadWidthAt(ix) / 2;
    const rwZ = getRoadWidthAt(iz) / 2;
    // Zebra stripes on all 4 sides
    for (let s = -rwZ + 2.2; s <= rwZ - 2.2; s += 2.2) {
      if (Math.abs(s) < 0.8) continue;
      for (const dir of [-1, 1]) {
        const z1 = new THREE.Mesh(zebraGeo, laneDashMat);
        z1.rotation.x = -Math.PI / 2;
        z1.position.set(ix + dir * (rwX + 2.5), 0.033, iz + s);
        group.add(z1);
      }
    }
    for (let s = -rwX + 2.2; s <= rwX - 2.2; s += 2.2) {
      if (Math.abs(s) < 0.8) continue;
      for (const dir of [-1, 1]) {
        const z2 = new THREE.Mesh(zebraGeo, laneDashMat);
        z2.rotation.x = -Math.PI / 2;
        z2.rotation.z = Math.PI / 2;
        z2.position.set(ix + s, 0.033, iz + dir * (rwZ + 2.5));
        group.add(z2);
      }
    }

    // Two opposing traffic signals per intersection
    createSignalPost(ix + rwX + 1.8, iz + rwZ + 1.8, -Math.PI / 2, 'x');
    createSignalPost(ix - rwX - 1.8, iz - rwZ - 1.8, Math.PI, 'z');
  }

  // 3. Highway Direction Sign Gantries (authentic green Indian NH/Kanpur boards)
  const addHighwaySign = (x: number, z: number, rotY: number, l1: string, l2: string) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    for (const side of [-8.5, 8.5]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 7.2, 8), metalPoleMat);
      p.position.set(side, 3.6, 0);
      p.castShadow = true;
      g.add(p);
    }
    const truss = new THREE.Mesh(new THREE.BoxGeometry(17.6, 0.35, 0.35), metalPoleMat);
    truss.position.set(0, 6.8, 0);
    g.add(truss);
    const boardMat = new THREE.MeshStandardMaterial({
      map: tex.makeRoadSign(l1, l2),
      roughness: 0.45,
      metalness: 0.1,
    });
    const board = new THREE.Mesh(new THREE.BoxGeometry(9.6, 2.8, 0.18), boardMat);
    board.position.set(0, 6.8, 0.25);
    g.add(board);
    group.add(g);
  };

  addHighwaySign(-148, 0, -Math.PI / 2, 'BADA CHAURAHA  →', 'GHANTAGHAR 1.2 KM  |  NAYAGANJ');
  addHighwaySign(0, 88, Math.PI, 'Z SQUARE MALL  ↑', 'MALL ROAD  |  JK TEMPLE →');
  addHighwaySign(0, -88, 0, 'PARED CHAURAHA  ↑', 'NAVEEN MARKET  →');
  addHighwaySign(-210, -130, -Math.PI / 2, '←  IIT KANPUR GATE', 'KALPI ROAD  ↓');

  // 4. LANDMARK 1: Bada Chauraha Roundabout (0, 0)
  const roundabout = new THREE.Group();
  const rCircle = new THREE.Mesh(
    new THREE.CylinderGeometry(18.5, 19.5, 0.04, 36),
    roadMaterial
  );
  rCircle.position.y = 0.01;
  roundabout.add(rCircle);

  const islandBase = new THREE.Mesh(
    new THREE.CylinderGeometry(9.2, 9.8, 0.55, 28),
    kerbMat
  );
  islandBase.position.y = 0.275;
  islandBase.receiveShadow = true;
  islandBase.castShadow = true;
  roundabout.add(islandBase);

  const islandLawn = new THREE.Mesh(
    new THREE.CylinderGeometry(8.5, 8.5, 0.12, 24),
    new THREE.MeshStandardMaterial({ color: 0x4f7841, roughness: 0.92 })
  );
  islandLawn.position.y = 0.58;
  roundabout.add(islandLawn);

  // Heritage stone fountain & dome pavilion
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.6, 1.1, 16),
    new THREE.MeshStandardMaterial({ map: tex.marble, roughness: 0.55 })
  );
  plinth.position.y = 1.1;
  plinth.castShadow = true;
  roundabout.add(plinth);

  const waterRing = new THREE.Mesh(
    new THREE.CylinderGeometry(3.6, 3.6, 0.15, 20),
    new THREE.MeshStandardMaterial({ color: 0x1d8ab8, roughness: 0.12, metalness: 0.25 })
  );
  waterRing.position.y = 1.66;
  roundabout.add(waterRing);

  const chhatriMat = new THREE.MeshStandardMaterial({ color: 0xd9c2a3, roughness: 0.65 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 3.4, 8), chhatriMat);
    col.position.set(Math.cos(a) * 2.2, 3.2, Math.sin(a) * 2.2);
    col.castShadow = true;
    roundabout.add(col);
  }
  const chhatriDome = new THREE.Mesh(
    new THREE.SphereGeometry(2.7, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0xc29e74, roughness: 0.52 })
  );
  chhatriDome.position.y = 4.7;
  chhatriDome.castShadow = true;
  roundabout.add(chhatriDome);
  const finial = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 1.1, 8),
    new THREE.MeshStandardMaterial({ color: 0xd4a438, metalness: 0.85, roughness: 0.22 })
  );
  finial.position.y = 7.7;
  roundabout.add(finial);
  group.add(roundabout);
  circleColliders.push({ x: 0, z: 0, r: 9.8 });

  // 5. LANDMARK 2: Ghantaghar Clock Tower (130, 0) - placed at corner plaza (156, -28) overlooking square
  const clockTower = new THREE.Group();
  clockTower.position.set(158, 0, -28);
  const redBrickMat = new THREE.MeshStandardMaterial({ map: tex.brickRed, roughness: 0.86 });
  const sandstoneTrim = new THREE.MeshStandardMaterial({ color: 0xe3cfad, roughness: 0.72 });

  const ctBase = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.6, 10.5), sandstoneTrim);
  ctBase.position.y = 0.8;
  ctBase.castShadow = true;
  ctBase.receiveShadow = true;
  clockTower.add(ctBase);

  const ctShaft = new THREE.Mesh(new THREE.BoxGeometry(8.2, 22, 8.2), redBrickMat);
  ctShaft.position.y = 12.6;
  ctShaft.castShadow = true;
  clockTower.add(ctShaft);

  // Ornamental sandstone bands
  for (const hy of [9, 17, 23.6]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.75, 9.2), sandstoneTrim);
    band.position.y = hy;
    clockTower.add(band);
  }
  // Clock housing
  const ctHead = new THREE.Mesh(new THREE.BoxGeometry(8.8, 7.6, 8.8), redBrickMat);
  ctHead.position.y = 27.6;
  ctHead.castShadow = true;
  clockTower.add(ctHead);

  // 4 illuminated clock faces
  const faceGeo = new THREE.CircleGeometry(2.55, 24);
  const faceDirs: Array<[number, number, number, number]> = [
    [0, 27.8, 4.46, 0],
    [0, 27.8, -4.46, Math.PI],
    [4.46, 27.8, 0, Math.PI / 2],
    [-4.46, 27.8, 0, -Math.PI / 2],
  ];
  for (const [fx, fy, fz, ry] of faceDirs) {
    const f = new THREE.Mesh(faceGeo, clockGlowMat);
    f.position.set(fx, fy, fz);
    f.rotation.y = ry;
    clockTower.add(f);
  }
  // Top pyramidal spire
  const spireBase = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.0, 9.6), sandstoneTrim);
  spireBase.position.y = 31.8;
  clockTower.add(spireBase);
  const spire = new THREE.Mesh(
    new THREE.ConeGeometry(5.6, 11, 4),
    new THREE.MeshStandardMaterial({ color: 0x3b4d47, roughness: 0.48, metalness: 0.35 })
  );
  spire.position.y = 37.8;
  spire.rotation.y = Math.PI / 4;
  spire.castShadow = true;
  clockTower.add(spire);
  group.add(clockTower);
  colliders.push({ minX: 152, maxX: 164, minZ: -34, maxZ: -22, kind: 'landmark' });

  // 6. LANDMARK 3: Z Square Mall (corner 0, 130 -> grand building at -34, 178)
  const mall = new THREE.Group();
  mall.position.set(-28, 0, 176);
  const mallMat = new THREE.MeshStandardMaterial({ map: tex.glassFacade, roughness: 0.22, metalness: 0.68 });
  const mallBody = new THREE.Mesh(new THREE.BoxGeometry(58, 26, 32), mallMat);
  mallBody.position.y = 13;
  mallBody.castShadow = true;
  mallBody.receiveShadow = true;
  mall.add(mallBody);

  // Horizontal bronze/concrete cladding bands
  const claddingMat = new THREE.MeshStandardMaterial({ color: 0xd9d4cc, roughness: 0.52 });
  for (const hy of [6, 14, 22, 26.5]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(60, 1.2, 33.4), claddingMat);
    band.position.y = hy;
    mall.add(band);
  }
  // Entrance canopy
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(24, 0.8, 9),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.35, metalness: 0.4 })
  );
  canopy.position.set(0, 5.2, -19);
  canopy.castShadow = true;
  mall.add(canopy);
  // Roof signage
  const mallSignMat = new THREE.MeshStandardMaterial({
    map: tex.makeShopSign('Z SQUARE MALL  KANPUR', '#0f172a', '#38bdf8'),
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  const mallSign = new THREE.Mesh(new THREE.BoxGeometry(26, 5.2, 0.8), mallSignMat);
  mallSign.position.set(0, 29.8, -15.6);
  mall.add(mallSign);
  group.add(mall);
  colliders.push({ minX: -58, maxX: 2, minZ: 160, maxZ: 193, kind: 'landmark' });

  // Painted VIP Parking Bay outside Z Square Mall (-16, 147) for Parking mission
  const bayMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const bayGroup = new THREE.Group();
  bayGroup.position.set(-16, 0.04, 147);
  for (const dz of [-2.2, 2.2]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.25), bayMat);
    line.rotation.x = -Math.PI / 2;
    line.position.z = dz;
    bayGroup.add(line);
  }
  for (const dx of [-3.6, 3.6]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 4.6), bayMat);
    line.rotation.x = -Math.PI / 2;
    line.position.x = dx;
    bayGroup.add(line);
  }
  group.add(bayGroup);

  // 7. LANDMARK 4: JK Temple (white marble Radhakrishna temple at -168, 168)
  const temple = new THREE.Group();
  temple.position.set(-168, 0, 168);
  const marbleMat = new THREE.MeshStandardMaterial({ map: tex.marble, roughness: 0.38, metalness: 0.08 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6b43c, metalness: 0.85, roughness: 0.22 });

  // Reflecting pool in front of temple
  const poolBorder = new THREE.Mesh(new THREE.BoxGeometry(28, 0.5, 10), marbleMat);
  poolBorder.position.set(0, 0.25, -21);
  temple.add(poolBorder);
  const poolWater = new THREE.Mesh(
    new THREE.PlaneGeometry(25, 7.6),
    new THREE.MeshStandardMaterial({ color: 0x1e96b8, roughness: 0.1, metalness: 0.3 })
  );
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.set(0, 0.53, -21);
  temple.add(poolWater);

  // Raised marble plinth
  const tPlinth = new THREE.Mesh(new THREE.BoxGeometry(40, 2.2, 28), marbleMat);
  tPlinth.position.y = 1.1;
  tPlinth.castShadow = true;
  tPlinth.receiveShadow = true;
  temple.add(tPlinth);

  // Main mandapa hall
  const tHall = new THREE.Mesh(new THREE.BoxGeometry(34, 9.5, 20), marbleMat);
  tHall.position.y = 6.9;
  tHall.castShadow = true;
  temple.add(tHall);

  // Five iconic tiered white marble shikhara spires
  const spireXOffsets = [-11, -5.5, 0, 5.5, 11];
  spireXOffsets.forEach((sx, idx) => {
    const isCenter = idx === 2;
    const h = isCenter ? 18 : idx === 1 || idx === 3 ? 13 : 9.5;
    const r = isCenter ? 4.4 : 3.0;
    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r, h, 8), marbleMat);
    tier1.position.set(sx, 11.6 + h / 2, 0);
    tier1.castShadow = true;
    temple.add(tier1);
    const kalash = new THREE.Mesh(new THREE.SphereGeometry(isCenter ? 0.9 : 0.6, 10, 8), goldMat);
    kalash.position.set(sx, 11.6 + h + 0.8, 0);
    temple.add(kalash);
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.2, 4), new THREE.MeshBasicMaterial({ color: 0xea580c }));
    flag.position.set(sx + 0.3, 11.6 + h + 2.2, 0);
    flag.rotation.z = -0.35;
    temple.add(flag);
  });
  const templeSign = new THREE.Mesh(
    new THREE.BoxGeometry(16, 2.4, 0.4),
    new THREE.MeshStandardMaterial({ map: tex.makeShopSign('SHRI JK TEMPLE', '#7c2d12', '#fde68a') })
  );
  templeSign.position.set(0, 10.6, -10.3);
  temple.add(templeSign);
  group.add(temple);
  colliders.push({ minX: -190, maxX: -146, minZ: 152, maxZ: 184, kind: 'landmark' });

  // 8. LANDMARK 5: IIT Kanpur Gateway & Academic Block (-295, -162)
  const iitGroup = new THREE.Group();
  iitGroup.position.set(-296, 0, -160);
  const concreteWhite = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.68 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: 0x9b4628, roughness: 0.78 });
  // Iconic campus gateway pillars across boulevard side
  for (const gx of [-12, 12]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(3.2, 10.5, 3.2), concreteWhite);
    p.position.set(gx, 5.25, 20);
    p.castShadow = true;
    iitGroup.add(p);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(29, 2.6, 3.8), terracottaMat);
  beam.position.set(0, 10.8, 20);
  beam.castShadow = true;
  iitGroup.add(beam);
  const iitBoard = new THREE.Mesh(
    new THREE.BoxGeometry(22, 2.1, 0.35),
    new THREE.MeshStandardMaterial({ map: tex.makeShopSign('IIT KANPUR', '#1e3a5f', '#f8fafc') })
  );
  iitBoard.position.set(0, 10.8, 22.0);
  iitGroup.add(iitBoard);

  // PK Kelkar-inspired modernist academic building + clock tower behind gate
  const acad = new THREE.Mesh(new THREE.BoxGeometry(46, 15, 20), terracottaMat);
  acad.position.set(0, 7.5, -12);
  acad.castShadow = true;
  iitGroup.add(acad);
  const acadCol = new THREE.Mesh(new THREE.BoxGeometry(8, 26, 8), concreteWhite);
  acadCol.position.set(-14, 13, -10);
  acadCol.castShadow = true;
  iitGroup.add(acadCol);
  group.add(iitGroup);
  colliders.push({ minX: -322, maxX: -272, minZ: -185, maxZ: -158, kind: 'landmark' });

  // 9. LANDMARK 6: Naveen Market Pillared Arcade (165, -162)
  const naveen = new THREE.Group();
  naveen.position.set(166, 0, -162);
  const arcadeMat = new THREE.MeshStandardMaterial({ color: 0xe6d5bc, roughness: 0.78 });
  const naveenMain = new THREE.Mesh(new THREE.BoxGeometry(44, 12, 22), arcadeMat);
  naveenMain.position.y = 6;
  naveenMain.castShadow = true;
  naveen.add(naveenMain);
  for (let px = -19; px <= 19; px += 4.75) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.9, 5.2, 0.9), arcadeMat);
    col.position.set(px, 2.6, 12.2);
    naveen.add(col);
  }
  const awning = new THREE.Mesh(
    new THREE.BoxGeometry(44.5, 0.6, 4.0),
    new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.6 })
  );
  awning.position.set(0, 5.4, 12.2);
  naveen.add(awning);
  const naveenSign = new THREE.Mesh(
    new THREE.BoxGeometry(20, 2.6, 0.4),
    new THREE.MeshStandardMaterial({ map: tex.makeShopSign('NAVEEN MARKET', '#0f4c5c', '#fde68a') })
  );
  naveenSign.position.set(0, 10.6, 11.4);
  naveen.add(naveenSign);
  group.add(naveen);
  colliders.push({ minX: 143, maxX: 189, minZ: -175, maxZ: -150, kind: 'landmark' });

  // 10. LANDMARK 7: Nayaganj Wholesale Bazaar Canopy & Arches (290, 22)
  const nayaganjSign = new THREE.Mesh(
    new THREE.BoxGeometry(18, 2.8, 0.5),
    new THREE.MeshStandardMaterial({ map: tex.makeShopSign('NAYAGANJ BAZAAR', '#9a3412', '#fef08a') })
  );
  nayaganjSign.position.set(288, 9.5, -18);
  group.add(nayaganjSign);

  // 11. Procedural Indian Buildings filling every city block cleanly
  const buildingMats = tex.shopFacades.map(
    (map) =>
      new THREE.MeshStandardMaterial({
        map,
        roughness: 0.85,
        metalness: 0.04,
      })
  );
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8f887d, roughness: 0.94 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.65 }); // iconic black rooftop Sintex tanks!
  const awningColors = [0x991b1b, 0x0f766e, 0x1d4ed8, 0xb45309, 0x166534];

  const isReservedLandmarkArea = (x: number, z: number): boolean => {
    // Ghantaghar tower
    if (x > 142 && x < 174 && z > -46 && z < -10) return true;
    // Z Square Mall
    if (x > -68 && x < 12 && z > 148 && z < 205) return true;
    // JK Temple
    if (x > -205 && x < -138 && z > 138 && z < 198) return true;
    // IIT Kanpur
    if (x > -335 && x < -265 && z > -198 && z < -132) return true;
    // Naveen Market
    if (x > 138 && x < 198 && z > -186 && z < -138) return true;
    return false;
  };

  // Iterate grid blocks between road lines
  for (let bx = 0; bx < ROAD_LINES.length - 1; bx++) {
    for (let bz = 0; bz < ROAD_LINES.length - 1; bz++) {
      const x0 = ROAD_LINES[bx] + getRoadWidthAt(ROAD_LINES[bx]) / 2 + 6;
      const x1 = ROAD_LINES[bx + 1] - getRoadWidthAt(ROAD_LINES[bx + 1]) / 2 - 6;
      const z0 = ROAD_LINES[bz] + getRoadWidthAt(ROAD_LINES[bz]) / 2 + 6;
      const z1 = ROAD_LINES[bz + 1] - getRoadWidthAt(ROAD_LINES[bz + 1]) / 2 - 6;

      // Place ring of shopfront buildings facing the 4 surrounding roads
      const lotSize = 24;
      for (let lx = x0 + 10; lx <= x1 - 10; lx += lotSize) {
        for (let lz = z0 + 10; lz <= z1 - 10; lz += lotSize) {
          // Leave occasional open courtyard/park inside large blocks
          const nearEdge = lx < x0 + 26 || lx > x1 - 26 || lz < z0 + 26 || lz > z1 - 26;
          if (!nearEdge && rand() < 0.55) continue;
          if (isReservedLandmarkArea(lx, lz)) continue;

          const bw = 13 + rand() * 8;
          const bd = 13 + rand() * 8;
          const bh = 7 + Math.floor(rand() * 4) * 3.8 + (Math.abs(lx) < 120 && Math.abs(lz) < 120 ? 5 : 0);

          const bMat = buildingMats[Math.floor(rand() * buildingMats.length)];
          const bMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), [
            bMat, bMat, roofMat, roofMat, bMat, bMat,
          ]);
          bMesh.position.set(lx, bh / 2, lz);
          bMesh.castShadow = true;
          bMesh.receiveShadow = true;
          group.add(bMesh);

          // Rooftop parapet lip
          const parapet = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.5, 0.7, bd + 0.5), roofMat);
          parapet.position.set(lx, bh + 0.35, lz);
          group.add(parapet);

          // Iconic Indian black rooftop water tank on ~40% of buildings
          if (rand() < 0.42) {
            const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.5, 10), tankMat);
            tank.position.set(lx + (rand() - 0.5) * 4, bh + 1.1, lz + (rand() - 0.5) * 4);
            group.add(tank);
          }

          // Warm lit evening window strips on taller buildings
          if (rand() < 0.65) {
            const glowPatch = new THREE.Mesh(new THREE.PlaneGeometry(bw * 0.5, bh * 0.32), windowNightMat);
            glowPatch.position.set(lx, bh * 0.56, lz + bd / 2 + 0.05);
            group.add(glowPatch);
          }

          // Street-facing colorful shop awning
          if (nearEdge && rand() < 0.6) {
            const awColor = awningColors[Math.floor(rand() * awningColors.length)];
            const aw = new THREE.Mesh(
              new THREE.BoxGeometry(bw * 0.78, 0.25, 2.2),
              new THREE.MeshStandardMaterial({ color: awColor, roughness: 0.75 })
            );
            aw.position.set(lx, 3.2, lz > (z0 + z1) / 2 ? lz + bd / 2 + 0.9 : lz - bd / 2 - 0.9);
            group.add(aw);
          }

          colliders.push({
            minX: lx - bw / 2,
            maxX: lx + bw / 2,
            minZ: lz - bd / 2,
            maxZ: lz + bd / 2,
            kind: 'building',
          });
        }
      }
    }
  }

  // 12. Roadside Vendor Carts (chai tapri / fruit stalls with colorful tarpaulins)
  const vendorPositions: Array<[number, number, number]> = [
    [-64, 15.5, 0], [52, -15.5, Math.PI], [190, 14.5, 0],
    [18, -72, -Math.PI / 2], [116, -68, Math.PI / 2],
    [-115, 76, Math.PI / 2], [244, 34, Math.PI / 2],
  ];
  const cartWood = new THREE.MeshStandardMaterial({ color: 0x7a4e2a, roughness: 0.88 });
  vendorPositions.forEach(([vx, vz, vrot], idx) => {
    const stall = new THREE.Group();
    stall.position.set(vx, 0, vz);
    stall.rotation.y = vrot;
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 1.4), cartWood);
    base.position.y = 0.7;
    base.castShadow = true;
    stall.add(base);
    for (const sx of [-1.15, 1.15]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6), metalPoleMat);
      p.position.set(sx, 1.25, 0);
      stall.add(p);
    }
    const tarp = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.12, 2.2),
      new THREE.MeshStandardMaterial({ color: awningColors[idx % awningColors.length], roughness: 0.78 })
    );
    tarp.position.y = 2.4;
    tarp.rotation.x = 0.12;
    tarp.castShadow = true;
    stall.add(tarp);
    group.add(stall);
  });

  // 13. Instanced Neem & Peepal Trees (high performance, zero draw-call bloat!)
  const treeCoords: Array<[number, number]> = [];
  for (const rCoord of ROAD_LINES) {
    const off = getRoadWidthAt(rCoord) / 2 + 2.6;
    for (let p = -310; p <= 310; p += 38) {
      // Skip intersections & Bada Chauraha
      if (ROAD_LINES.some((r) => Math.abs(p - r) < 24)) continue;
      treeCoords.push([p, rCoord + off]);
      treeCoords.push([p + 19, rCoord - off]);
    }
  }
  // Extra lush trees around IIT Kanpur & JK Temple
  for (let i = 0; i < 36; i++) {
    treeCoords.push([-230 - rand() * 90, -210 + rand() * 140]);
    treeCoords.push([-215 + rand() * 95, 155 + rand() * 85]);
  }

  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 3.6, 7);
  trunkGeo.translate(0, 1.8, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
  const canopyGeo = new THREE.IcosahedronGeometry(2.55, 1);
  canopyGeo.translate(0, 4.9, 0);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCoords.length);
  trunks.castShadow = false;
  canopies.castShadow = true;
  canopies.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const cColor = new THREE.Color();
  const greenShades = [0x3b6633, 0x4b7737, 0x2f592c, 0x597d3b];
  treeCoords.forEach(([tx, tz], i) => {
    const s = 0.85 + rand() * 0.42;
    dummy.position.set(tx, 0, tz);
    dummy.rotation.y = rand() * Math.PI * 2;
    dummy.scale.set(s, s * (0.9 + rand() * 0.25), s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    canopies.setMatrixAt(i, dummy.matrix);
    cColor.setHex(greenShades[i % greenShades.length]);
    canopies.setColorAt(i, cColor);
  });
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  group.add(trunks);
  group.add(canopies);

  // 14. Instanced Streetlamps lining major corridors
  const lampCoords: Array<[number, number, number]> = [];
  for (const rCoord of ROAD_LINES) {
    for (let p = -280; p <= 280; p += 46) {
      if (ROAD_LINES.some((r) => Math.abs(p - r) < 20)) continue;
      lampCoords.push([p, rCoord, 0]);
    }
  }
  const lampPoleGeo = new THREE.CylinderGeometry(0.08, 0.12, 7.2, 6);
  lampPoleGeo.translate(0, 3.6, 0);
  const lampHeadGeo = new THREE.BoxGeometry(0.9, 0.16, 0.4);
  lampHeadGeo.translate(0.45, 7.15, 0);
  const lampPoles = new THREE.InstancedMesh(lampPoleGeo, metalPoleMat, lampCoords.length);
  const lampHeads = new THREE.InstancedMesh(lampHeadGeo, streetLampBulbs, lampCoords.length);
  lampCoords.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 0, lz);
    dummy.rotation.y = 0;
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampPoles.setMatrixAt(i, dummy.matrix);
    lampHeads.setMatrixAt(i, dummy.matrix);
  });
  lampPoles.instanceMatrix.needsUpdate = true;
  lampHeads.instanceMatrix.needsUpdate = true;
  lampPoles.computeBoundingSphere();
  lampHeads.computeBoundingSphere();
  group.add(lampPoles);
  group.add(lampHeads);

  const getSignalStateForAxis = (axis: 'x' | 'z', timeSec: number): 'green' | 'amber' | 'red' => {
    const cycle = timeSec % 24;
    if (axis === 'x') {
      if (cycle < 10) return 'green';
      if (cycle < 12) return 'amber';
      return 'red';
    } else {
      if (cycle < 12) return 'red';
      if (cycle < 22) return 'green';
      return 'amber';
    }
  };

  const updateSignals = (timeSec: number): 'ns' | 'ew' => {
    const ewState = getSignalStateForAxis('x', timeSec);
    const nsState = getSignalStateForAxis('z', timeSec);
    for (const node of signalNodes) {
      const st = node.axis === 'x' ? ewState : nsState;
      (node.redMesh.material as THREE.MeshBasicMaterial).color.setHex(st === 'red' ? 0xff3b30 : redOff);
      (node.amberMesh.material as THREE.MeshBasicMaterial).color.setHex(st === 'amber' ? 0xffb300 : amberOff);
      (node.greenMesh.material as THREE.MeshBasicMaterial).color.setHex(st === 'green' ? 0x22c55e : greenOff);
    }
    return ewState === 'green' ? 'ew' : 'ns';
  };

  const setNightFactor = (nightFactor: number, rainFactor: number) => {
    streetLampBulbs.color.setHex(nightFactor > 0.35 ? 0xffe49c : 0xe2e8f0);
    clockGlowMat.emissiveIntensity = 0.25 + nightFactor * 1.15;
    windowNightMat.emissiveIntensity = nightFactor * 0.9;
    // Wet roads during rain become visibly glossier and slightly darker
    roadMaterial.roughness = THREE.MathUtils.lerp(0.86, 0.26, rainFactor);
    roadMaterial.metalness = THREE.MathUtils.lerp(0.05, 0.32, rainFactor);
  };

  // Add subtle yellow lane divider markers at perimeter boundary so players stay in Kanpur
  const wallLimit = WORLD_HALF_SIZE - 8;
  colliders.push(
    { minX: -WORLD_HALF_SIZE - 20, maxX: WORLD_HALF_SIZE + 20, minZ: -WORLD_HALF_SIZE - 20, maxZ: -wallLimit, kind: 'divider' },
    { minX: -WORLD_HALF_SIZE - 20, maxX: WORLD_HALF_SIZE + 20, minZ: wallLimit, maxZ: WORLD_HALF_SIZE + 20, kind: 'divider' },
    { minX: -WORLD_HALF_SIZE - 20, maxX: -wallLimit, minZ: -WORLD_HALF_SIZE - 20, maxZ: WORLD_HALF_SIZE + 20, kind: 'divider' },
    { minX: wallLimit, maxX: WORLD_HALF_SIZE + 20, minZ: -WORLD_HALF_SIZE - 20, maxZ: WORLD_HALF_SIZE + 20, kind: 'divider' }
  );

  // Subtle decorative yellow center border marks for visual richness on outer ring
  const ringMarker = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.2), yellowDashMat);
  ringMarker.rotation.x = -Math.PI / 2;
  ringMarker.position.set(0, 0.03, 0);

  return {
    group,
    colliders,
    circleColliders,
    speedBreakers,
    streetLampBulbs,
    roadMaterial,
    signalNodes,
    clockGlowMat,
    windowNightMat,
    updateSignals,
    getSignalStateForAxis,
    setNightFactor,
    dispose: () => {
      group.traverse((obj) => {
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
