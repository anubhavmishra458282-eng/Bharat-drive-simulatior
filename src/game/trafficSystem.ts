import * as THREE from 'three';
import { ROAD_LINES, getRoadWidthAt } from './types';

export type TrafficKind = 'car' | 'auto' | 'bike' | 'bus' | 'truck';

export interface TrafficAgent {
  kind: TrafficKind;
  mesh: THREE.Group;
  brakeMat: THREE.MeshBasicMaterial;
  headMat: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  axis: 'x' | 'z';
  dir: 1 | -1; // travel direction along axis
  roadCoord: number;
  speed: number;
  maxSpeed: number;
  length: number;
  width: number;
  braking: boolean;
}

function buildTrafficMesh(kind: TrafficKind): {
  group: THREE.Group;
  brakeMat: THREE.MeshBasicMaterial;
  headMat: THREE.MeshBasicMaterial;
  length: number;
  width: number;
} {
  const g = new THREE.Group();
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.9 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.5 });

  const carColors = [0xe2e8f0, 0x94a3b8, 0xb91c1c, 0x1d4ed8, 0x334155, 0x0f766e];
  const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

  let length = 4.1;
  let width = 1.75;

  if (kind === 'car') {
    const col = pick(carColors);
    const bodyMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.4 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.58, 4.0), bodyMat);
    base.position.y = 0.62;
    base.castShadow = true;
    g.add(base);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.52, 2.05), bodyMat);
    cabin.position.set(0, 1.15, 0.12);
    g.add(cabin);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.4, 2.1), glassMat);
    ws.position.set(0, 1.14, 0.12);
    g.add(ws);
    for (const [wx, wz] of [[-0.84, -1.25], [0.84, -1.25], [-0.84, 1.25], [0.84, 1.25]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10), tyreMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.32, wz);
      g.add(w);
    }
    length = 4.0;
    width = 1.75;
  } else if (kind === 'auto') {
    // Classic Indian Green & Yellow Auto Rickshaw
    const green = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.48 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.54, 2.15), green);
    base.position.y = 0.52;
    base.castShadow = true;
    g.add(base);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.18, 2.0), yellow);
    top.position.set(0, 1.56, 0.12);
    g.add(top);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });
    for (const [px, pz] of [[-0.56, -0.78], [0.56, -0.78], [-0.56, 1.0], [0.56, 1.0]]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.78, 0.06), postMat);
      p.position.set(px, 1.14, pz);
      g.add(p);
    }
    length = 2.4;
    width = 1.26;
  } else if (kind === 'bike') {
    // Commuter motorcycle with rider silhouette
    const bikeMat = new THREE.MeshStandardMaterial({ color: pick([0x111827, 0x991b1b, 0x1d4ed8]), roughness: 0.4 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.52, 1.75), bikeMat);
    frame.position.y = 0.58;
    g.add(frame);
    const riderShirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.62, 0.34),
      new THREE.MeshStandardMaterial({ color: pick([0x3b82f6, 0xf59e0b, 0xe2e8f0, 0x10b981]), roughness: 0.85 })
    );
    riderShirt.position.set(0, 1.15, 0.08);
    g.add(riderShirt);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.28 })
    );
    helmet.position.set(0, 1.6, 0.04);
    g.add(helmet);
    length = 1.9;
    width = 0.72;
  } else if (kind === 'bus') {
    // Red/Cream Indian City Bus (UPSRTC Kanpur inspired)
    const cream = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 });
    const red = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.48 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.45, 2.35, 8.8), cream);
    body.position.y = 1.68;
    body.castShadow = true;
    g.add(body);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.78, 8.84), red);
    stripe.position.y = 1.05;
    g.add(stripe);
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.72, 7.6), glassMat);
    winBand.position.y = 2.08;
    g.add(winBand);
    length = 8.8;
    width = 2.45;
  } else {
    // Colorful Indian Highway Cargo Truck
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(2.25, 1.9, 2.1),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.52 })
    );
    cab.position.set(0, 1.48, -2.55);
    cab.castShadow = true;
    g.add(cab);
    const cargo = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 2.45, 5.2),
      new THREE.MeshStandardMaterial({ color: pick([0x78350f, 0x1e3a5f, 0x166534]), roughness: 0.75 })
    );
    cargo.position.set(0, 1.85, 1.1);
    cargo.castShadow = true;
    g.add(cargo);
    length = 7.4;
    width = 2.35;
  }

  // Headlights & Taillights
  const halfZ = length / 2;
  for (const sx of kind === 'bike' || kind === 'auto' ? [0] : [-width * 0.34, width * 0.34]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.08), headMat);
    hl.position.set(sx, 0.78, -halfZ - 0.02);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.08), brakeMat);
    tl.position.set(sx, 0.78, halfZ + 0.02);
    g.add(tl);
  }

  return { group: g, brakeMat, headMat, length, width };
}

export class IndianTrafficSystem {
  public group = new THREE.Group();
  public agents: TrafficAgent[] = [];

  constructor() {
    const kinds: TrafficKind[] = ['car', 'car', 'auto', 'auto', 'bike', 'bike', 'bus', 'truck'];
    const totalCount = 34;

    for (let i = 0; i < totalCount; i++) {
      const kind = kinds[i % kinds.length];
      const built = buildTrafficMesh(kind);
      const axis: 'x' | 'z' = i % 2 === 0 ? 'x' : 'z';
      const roadCoord = ROAD_LINES[(i * 3) % ROAD_LINES.length];
      const dir: 1 | -1 = i % 4 < 2 ? 1 : -1;
      const laneOffset = (getRoadWidthAt(roadCoord) * 0.25) * (axis === 'x' ? dir : -dir);
      const along = -280 + ((i * 73) % 560);

      const x = axis === 'x' ? along : roadCoord + laneOffset;
      const z = axis === 'z' ? along : roadCoord + laneOffset;

      const baseSpeed =
        kind === 'bike' ? 11.5 : kind === 'car' ? 12.2 : kind === 'auto' ? 7.8 : kind === 'bus' ? 8.8 : 7.5;

      built.group.position.set(x, 0, z);
      built.group.rotation.y = this.yawFor(axis, dir);
      this.group.add(built.group);

      this.agents.push({
        kind,
        mesh: built.group,
        brakeMat: built.brakeMat,
        headMat: built.headMat,
        x,
        z,
        axis,
        dir,
        roadCoord,
        speed: baseSpeed * 0.7,
        maxSpeed: baseSpeed,
        length: built.length,
        width: built.width,
        braking: false,
      });
    }
  }

  private yawFor(axis: 'x' | 'z', dir: 1 | -1): number {
    // Vehicle forward is local -Z
    if (axis === 'x') return dir === 1 ? -Math.PI / 2 : Math.PI / 2;
    return dir === 1 ? Math.PI : 0;
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    timeSec: number,
    getSignalState: (axis: 'x' | 'z', t: number) => 'green' | 'amber' | 'red',
    nightFactor: number
  ): void {
    const sigX = getSignalState('x', timeSec);
    const sigZ = getSignalState('z', timeSec);

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      let targetSpeed = a.maxSpeed;
      a.braking = false;

      // 1. Stop smoothly for red traffic signals at intersections
      const sig = a.axis === 'x' ? sigX : sigZ;
      if (sig === 'red') {
        const pos = a.axis === 'x' ? a.x : a.z;
        for (const inter of ROAD_LINES) {
          if (inter === 0 && a.roadCoord === 0) continue; // Bada Chauraha roundabout flows freely
          const distAhead = (inter - pos) * a.dir;
          if (distAhead > 15 && distAhead < 28) {
            targetSpeed = 0;
            a.braking = true;
            break;
          }
        }
      }

      // 2. Yield smoothly for player vehicle directly ahead
      const dxP = playerX - a.x;
      const dzP = playerZ - a.z;
      const forwardP = a.axis === 'x' ? dxP * a.dir : dzP * a.dir;
      const lateralP = Math.abs(a.axis === 'x' ? dzP : dxP);
      if (forwardP > 0 && forwardP < a.length / 2 + 12 && lateralP < a.width / 2 + 2.4) {
        targetSpeed = 0;
        a.braking = true;
      }

      // 3. Yield for other traffic ahead in the same lane
      for (let j = 0; j < this.agents.length; j++) {
        if (i === j) continue;
        const b = this.agents[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const fwd = a.axis === 'x' ? dx * a.dir : dz * a.dir;
        const lat = Math.abs(a.axis === 'x' ? dz : dx);
        const minGap = (a.length + b.length) / 2 + 6.5;
        if (fwd > 0 && fwd < minGap && lat < 2.2) {
          targetSpeed = Math.min(targetSpeed, b.speed * 0.6);
          a.braking = true;
        }
      }

      // Smooth acceleration / braking
      const rate = targetSpeed < a.speed ? 14 : 5.2;
      a.speed = THREE.MathUtils.lerp(a.speed, targetSpeed, Math.min(1, rate * dt));

      if (a.axis === 'x') {
        a.x += a.dir * a.speed * dt;
        // Loop gently around city outskirts
        if (a.x > 335) a.x = -335;
        if (a.x < -335) a.x = 335;
      } else {
        a.z += a.dir * a.speed * dt;
        if (a.z > 335) a.z = -335;
        if (a.z < -335) a.z = 335;
      }

      a.mesh.position.set(a.x, 0, a.z);
      a.brakeMat.color.setHex(a.braking ? 0xff2d20 : nightFactor > 0.3 ? 0xb91c1c : 0x5b1212);
      a.headMat.color.setHex(nightFactor > 0.3 ? 0xfff8d6 : 0xdbeafe);
    }
  }

  public dispose(): void {
    this.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
        else m?.dispose();
      }
    });
  }
}
