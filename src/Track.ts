import * as THREE from 'three';
import { createAsphaltTexture, createGrassTexture } from './Textures';
import type { TrackDefinition } from './TrackDefinitions';

export interface TrackHit {
  /** True once the car has drifted past the road edge (onto the shoulder/grass). */
  collided: boolean;
  /** Meters beyond the road edge; 0 while on the road. Grows the further off-road the car is. */
  overshoot: number;
  groundY: number;
  normal: THREE.Vector3;
  progress: number; // 0..1 around the loop
  index: number;
}

const DEFAULT_ROAD_HALF_WIDTH = 8;
const TILE_LENGTH = 4; // must match the world-space length one texture tile represents
const GROUND_MARGIN_BELOW = 4;
const TERRAIN_FALLOFF_RADIUS = 45;
const GROUND_SIZE = 500;
const GROUND_SEGMENTS = 100;

export class Track {
  readonly group = new THREE.Group();
  readonly points: THREE.Vector3[];
  readonly startPosition: THREE.Vector3;
  readonly startYaw: number;
  readonly roadHalfWidth: number;

  private readonly cumulative: number[] = [];
  private readonly totalLength: number;
  private readonly terrainSamplePoints: THREE.Vector3[];
  private readonly terrainBaseline: number;

  constructor(definition: TrackDefinition) {
    this.roadHalfWidth = definition.roadHalfWidth ?? DEFAULT_ROAD_HALF_WIDTH;

    const curve = new THREE.CatmullRomCurve3(definition.controlPoints, true, 'catmullrom', 0.2);
    this.points = curve.getSpacedPoints(300);
    this.points.pop(); // last point duplicates the first on a closed curve

    let acc = 0;
    for (let i = 0; i < this.points.length; i++) {
      this.cumulative.push(acc);
      const next = this.points[(i + 1) % this.points.length];
      acc += this.points[i].distanceTo(next);
    }
    this.totalLength = acc;

    this.startPosition = this.points[0].clone();
    const dir = this.points[1].clone().sub(this.points[0]).normalize();
    this.startYaw = Math.atan2(dir.x, dir.z);

    // Thinned-out subset used for the nearest-point terrain height lookup — full
    // resolution isn't needed since the result is only used for a smooth blend.
    this.terrainSamplePoints = this.points.filter((_, i) => i % 3 === 0);
    this.terrainBaseline = Math.min(...this.points.map((p) => p.y)) - GROUND_MARGIN_BELOW;

    this.buildGround();
    this.buildRoad();
    this.buildScenery();
  }

  /** Blends from the nearest track point's height near the road down to a flat baseline further away. */
  private terrainHeightAt(x: number, z: number): number {
    let bestDist2 = Infinity;
    let bestY = 0;
    for (const p of this.terrainSamplePoints) {
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDist2) {
        bestDist2 = d2;
        bestY = p.y;
      }
    }
    const dist = Math.sqrt(bestDist2);
    const t = THREE.MathUtils.clamp(1 - dist / TERRAIN_FALLOFF_RADIUS, 0, 1);
    const smooth = t * t * (3 - 2 * t);
    return THREE.MathUtils.lerp(this.terrainBaseline, bestY, smooth);
  }

  get length(): number {
    return this.totalLength;
  }

  /** Grid slot 0 is pole position (the start line). Slots 1+ are staggered behind it. */
  getStartSlot(slotIndex: number): { position: THREE.Vector3; yaw: number } {
    const n = this.points.length;
    if (slotIndex === 0) {
      return { position: this.startPosition.clone(), yaw: this.startYaw };
    }

    const behind = Math.ceil(slotIndex / 2) * 6;
    const side = slotIndex % 2 === 0 ? 1 : -1;
    const i = ((0 - behind) % n + n) % n;
    const p = this.points[i];
    const next = this.points[(i + 1) % n];
    const tangent = next.clone().sub(p).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
    const lateralOffset = this.roadHalfWidth * 0.4;
    const position = p.clone().addScaledVector(right, side * lateralOffset);
    const yaw = Math.atan2(tangent.x, tangent.z);
    return { position, yaw };
  }

  private buildGround(): void {
    const geo = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, GROUND_SEGMENTS, GROUND_SEGMENTS);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      posAttr.setY(i, this.terrainHeightAt(x, z));
    }
    posAttr.needsUpdate = true;
    geo.computeVertexNormals();

    const texture = createGrassTexture();
    texture.repeat.set(GROUND_SIZE / 10, GROUND_SIZE / 10);
    const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: 1 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildRoad(): void {
    const n = this.points.length;
    const positions: number[] = [];
    const uvs: number[] = [];
    const normals: number[] = [];
    const up = new THREE.Vector3(0, 1, 0);

    // Precompute one left/right edge vertex per centerline point (using a centered
    // tangent) so adjacent quads share exact vertices instead of each segment
    // computing its own independent "right" vector, which left hairline gaps.
    const lefts: THREE.Vector3[] = [];
    const rights: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const prev = this.points[(i - 1 + n) % n];
      const next = this.points[(i + 1) % n];
      const tangent = next.clone().sub(prev).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
      lefts.push(this.points[i].clone().addScaledVector(right, -this.roadHalfWidth));
      rights.push(this.points[i].clone().addScaledVector(right, this.roadHalfWidth));
    }

    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const l0 = lefts[i];
      const r0 = rights[i];
      const l1 = lefts[next];
      const r1 = rights[next];

      const v0 = this.cumulative[i] / TILE_LENGTH;
      const v1 = (this.cumulative[i] + this.points[i].distanceTo(this.points[next])) / TILE_LENGTH;

      pushTri(positions, uvs, normals, l0, r0, r1, [0, v0], [1, v0], [1, v1]);
      pushTri(positions, uvs, normals, l0, r1, l1, [0, v0], [1, v1], [0, v1]);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));

    const texture = createAsphaltTexture();
    const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.02;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildScenery(): void {
    const n = this.points.length;
    const up = new THREE.Vector3(0, 1, 0);
    const treeGeoTrunk = new THREE.CylinderGeometry(0.25, 0.3, 1.4, 6);
    const treeGeoLeaves = new THREE.ConeGeometry(1.4, 2.6, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 1 });
    const leavesMat = new THREE.MeshStandardMaterial({ color: 0x2f7d32, roughness: 1 });

    for (let i = 0; i < n; i += 8) {
      const p = this.points[i];
      const next = this.points[(i + 1) % n];
      const forward = next.clone().sub(p).normalize();
      const right = new THREE.Vector3().crossVectors(forward, up).normalize();
      const side = i % 16 === 0 ? 1 : -1;
      const offset = this.roadHalfWidth + 6 + Math.random() * 6;
      const pos = p.clone().addScaledVector(right, side * offset);
      const groundY = this.terrainHeightAt(pos.x, pos.z);

      const trunk = new THREE.Mesh(treeGeoTrunk, trunkMat);
      trunk.position.copy(pos);
      trunk.position.y = groundY + 0.7;
      trunk.castShadow = true;

      const leaves = new THREE.Mesh(treeGeoLeaves, leavesMat);
      leaves.position.copy(pos);
      leaves.position.y = groundY + 2.2;
      leaves.castShadow = true;

      this.group.add(trunk, leaves);
    }
  }

  /**
   * Resolves collision against the road boundary, pushing the car back inside if needed.
   * `hintIndex` is the caller's own previous result index (each car must keep its own —
   * this method holds no per-car state since multiple cars query the same Track per frame).
   */
  queryAndResolve(position: THREE.Vector3, carHalfWidth: number, hintIndex: number): TrackHit {
    const n = this.points.length;
    const searchWindow = 20;
    let bestDist = Infinity;
    let best = { index: 0, t: 0, lateral: 0, tangent: new THREE.Vector3(), point: new THREE.Vector3() };

    for (let d = -searchWindow; d <= searchWindow; d++) {
      const i = ((hintIndex + d) % n + n) % n;
      const p0 = this.points[i];
      const p1 = this.points[(i + 1) % n];
      const segVec = p1.clone().sub(p0);
      const segLen = segVec.length();
      const tangent = segVec.clone().divideScalar(segLen || 1);
      const toCar = position.clone().sub(p0);
      const proj = THREE.MathUtils.clamp(toCar.dot(tangent), 0, segLen);
      const pointOnSeg = p0.clone().addScaledVector(tangent, proj);
      const dist = position.distanceTo(pointOnSeg);

      if (dist < bestDist) {
        bestDist = dist;
        const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
        const lateral = toCar.dot(right);
        best = { index: i, t: proj / (segLen || 1), lateral, tangent, point: pointOnSeg };
      }
    }

    const progress = (best.index + best.t) / n;
    const groundY = best.point.y;

    const effectiveHalfWidth = this.roadHalfWidth - carHalfWidth;
    const right = new THREE.Vector3().crossVectors(best.tangent, new THREE.Vector3(0, 1, 0)).normalize();
    const overshoot = Math.max(0, Math.abs(best.lateral) - effectiveHalfWidth);

    return { collided: overshoot > 0, overshoot, groundY, normal: right, progress, index: best.index };
  }
}

function pushTri(
  positions: number[],
  uvs: number[],
  normals: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  uvA: [number, number],
  uvB: [number, number],
  uvC: [number, number]
): void {
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  uvs.push(...uvA, ...uvB, ...uvC);
  for (let i = 0; i < 3; i++) normals.push(0, 1, 0);
}
