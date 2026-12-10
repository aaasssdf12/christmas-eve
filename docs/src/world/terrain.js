import * as THREE from 'three';
import { smoothstep, lerp, fbm2, makeSnowTexture, makeSnowBumpTexture, TAU } from '../utils.js';

export const WORLD = {
  tree: new THREE.Vector3(0, 0, 0),
  fire: new THREE.Vector3(8.2, 0, 3.6),
  cat: new THREE.Vector3(4.2, 0, 3.2),
  rv: new THREE.Vector3(-13.5, 0, 8.5),
  trackX: 100,
  boundaryRadius: 500,
};

const TRACK_Y = 0.34;

export function terrainHeight(x, z) {
  const distance = Math.hypot(x, z);
  const macro = (fbm2(x * 0.0068, z * 0.0068, 4) - 0.5) * 7.4;
  const meso = (fbm2(x * 0.026, z * 0.026, 3) - 0.5) * 0.95;
  let height = (macro + meso) * smoothstep(24, 58, distance);
  height *= smoothstep(26, 42, distance);
  height += smoothstep(300, 520, distance) * 6.5;

  const trackBand = 1 - smoothstep(7.5, 22, Math.abs(x - WORLD.trackX));
  height = lerp(height, TRACK_Y, trackBand * 0.94);

  const pathDistance = Math.abs(z - 4);
  const pathBand = (1 - smoothstep(2.1, 8.5, pathDistance))
    * smoothstep(5, 13, x)
    * (1 - smoothstep(86, 97, x));
  height = lerp(height, 0.02, pathBand * 0.86);

  // 营地中央保持完全平整，房车和篝火不会悬空
  const clearing = smoothstep(25, 39, distance);
  height *= clearing;
  return height;
}

export function terrainSlope(x, z, step = 0.35) {
  const hL = terrainHeight(x - step, z);
  const hR = terrainHeight(x + step, z);
  const hD = terrainHeight(x, z - step);
  const hU = terrainHeight(x, z + step);
  return new THREE.Vector3(hL - hR, 2 * step, hD - hU).normalize();
}

export class Terrain {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'Terrain';
    this.receiveShadow = true;
    this.pathMeshes = [];
    this.buildGround();
    this.buildPaths();
  }

  buildGround() {
    const rings = [0];
    let r = 1.25;
    while (r < 48) {
      rings.push(r);
      r += 1.45;
    }
    while (r < 100) {
      rings.push(r);
      r += 3.1;
    }
    while (r < 180) {
      rings.push(r);
      r += 6;
    }
    while (r < 320) {
      rings.push(r);
      r += 12;
    }
    while (r < 560) {
      rings.push(r);
      r += 24;
    }
    while (r < 900) {
      rings.push(r);
      r += 46;
    }
    const segments = 240;
    const positions = [];
    const uvs = [];
    const indices = [];

    // 中心点
    positions.push(0, terrainHeight(0, 0), 0);
    uvs.push(0.5, 0.5);

    for (let ri = 0; ri < rings.length; ri += 1) {
      const radius = rings[ri];
      for (let si = 0; si < segments; si += 1) {
        const angle = (si / segments) * TAU;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        positions.push(x, terrainHeight(x, z), z);
        uvs.push(x / 14, z / 14);
      }
    }

    for (let si = 0; si < segments; si += 1) {
      const next = (si + 1) % segments;
      indices.push(0, 1 + next, 1 + si);
    }

    for (let ri = 0; ri < rings.length - 1; ri += 1) {
      const row = 1 + ri * segments;
      const nextRow = row + segments;
      for (let si = 0; si < segments; si += 1) {
        const next = (si + 1) % segments;
        const a = row + si;
        const b = row + next;
        const c = nextRow + si;
        const d = nextRow + next;
        indices.push(a, d, c);
        indices.push(a, b, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const snowTexture = makeSnowTexture();
    const bumpTexture = makeSnowBumpTexture();
    const material = new THREE.MeshStandardMaterial({
      color: 0xc5d5da,
      map: snowTexture,
      bumpMap: bumpTexture,
      bumpScale: 0.18,
      roughness: 0.87,
      metalness: 0.01,
    });
    this.material = material;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'SnowGround';
    this.group.add(this.mesh);
  }

  buildPaths() {
    this.addPath([
      new THREE.Vector3(3.4, 0, 13.3),
      new THREE.Vector3(-0.4, 0, 12.0),
      new THREE.Vector3(-4.6, 0, 9.8),
      new THREE.Vector3(-7.6, 0, 7.9),
      new THREE.Vector3(-8.5, 0, 7.2),
    ], 1.55, 0.88);
    this.addPath([
      new THREE.Vector3(11.5, 0, 4.2),
      new THREE.Vector3(26, 0, 4.0),
      new THREE.Vector3(48, 0, 4.4),
      new THREE.Vector3(70, 0, 4.1),
      new THREE.Vector3(88.4, 0, 4.0),
    ], 1.7, 0.74);

    // 营地中央被踩实的雪地
    const trampled = new THREE.Mesh(
      new THREE.CircleGeometry(10.8, 48),
      new THREE.MeshStandardMaterial({
        color: 0x9daeb3,
        roughness: 0.93,
        transparent: true,
        opacity: 0.33,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    trampled.rotation.x = -Math.PI / 2;
    trampled.position.y = 0.018;
    trampled.receiveShadow = true;
    this.group.add(trampled);
  }

  addPath(points, width, opacity) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, 0, p.z)), false, 'catmullrom', 0.35);
    const samples = 120;
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= samples; i += 1) {
      const t = i / samples;
      const p = curve.getPoint(t);
      const tangent = curve.getTangent(t);
      const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
      const w = width * (0.7 + Math.sin(t * Math.PI) * 0.3);
      for (const sign of [-1, 1]) {
        const x = p.x + side.x * w * 0.5 * sign;
        const z = p.z + side.z * w * 0.5 * sign;
        positions.push(x, terrainHeight(x, z) + 0.028, z);
        uvs.push(t * 12, sign < 0 ? 0 : 1);
      }
      if (i > 0) {
        const a = (i - 1) * 2;
        const b = a + 1;
        const c = i * 2;
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({
      color: 0xa7b7bb,
      roughness: 0.96,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    this.group.add(mesh);
    this.pathMeshes.push(mesh);
    return mesh;
  }

  buildSnowDrifts() {
    const geometry = new THREE.SphereGeometry(1, 10, 6);
    const material = new THREE.MeshStandardMaterial({
      color: 0xc9d8dc,
      roughness: 0.92,
      metalness: 0,
    });
    const random = (() => {
      let seed = 1937;
      return () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
    })();
    const drifts = new THREE.InstancedMesh(geometry, material, 28);
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const position = new THREE.Vector3();
    for (let i = 0; i < 28; i += 1) {
      const angle = random() * TAU;
      const radius = 18 + random() * 70;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const y = terrainHeight(x, z);
      const sx = 1.8 + random() * 4.2;
      const sy = 0.22 + random() * 0.55;
      const sz = 1.2 + random() * 3.4;
      position.set(x, y + sy * 0.35 - 0.05, z);
      scale.set(sx, sy, sz);
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * TAU);
      matrix.compose(position, quaternion, scale);
      drifts.setMatrixAt(i, matrix);
    }
    drifts.castShadow = false;
    drifts.receiveShadow = true;
    this.group.add(drifts);
  }

  heightAt(x, z) {
    return terrainHeight(x, z);
  }
}
