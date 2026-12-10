import * as THREE from 'three';
import { mulberry32, TAU, smoothstep } from '../utils.js';
import { terrainHeight } from './terrain.js';

function makeCone(radius, height, segments = 8) {
  return new THREE.ConeGeometry(radius, height, segments, 1, false);
}

export class Forest {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'WinterForest';
    scene.add(this.group);
    this.colliders = [];
    this.random = mulberry32(options.seed || 99017);
    this.nearTrees = [];
    this.build();
    this.buildMountains();
  }

  isClear(x, z) {
    const distance = Math.hypot(x, z);
    if (distance < 33) return false;
    if (distance > 548) return false;
    // 通往铁轨的灯笼小路要保持敞开
    if (x > 10 && x < 94 && Math.abs(z - 4) < 10.5) return false;
    // 铁轨两侧留出雪坡和视野
    if (Math.abs(x - 100) < 15) return false;
    // 房车后方留一点空地
    if (x < -22 && x > -32 && Math.abs(z - 8) < 9) return false;
    return true;
  }

  build() {
    const treeData = [];
    let attempts = 0;
    while (treeData.length < 330 && attempts < 2800) {
      attempts += 1;
      const angle = this.random() * TAU;
      const distance = 34 + Math.pow(this.random(), 0.72) * 490;
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      if (!this.isClear(x, z)) continue;
      if (treeData.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 3.3)) continue;
      treeData.push({
        x,
        z,
        scale: 0.68 + this.random() * 0.88,
        rotation: this.random() * TAU,
        tint: 0.86 + this.random() * 0.25,
      });
      if (distance < 130) this.nearTrees.push({ x, z, radius: 0.28 * treeData[treeData.length - 1].scale });
    }

    // 几棵近景大树，给营地一个取景框
    treeData.push(
      { x: -26.5, z: -14.0, scale: 1.42, rotation: 0.4, tint: 0.85, hero: true },
      { x: 30.5, z: -19.5, scale: 1.28, rotation: 2.1, tint: 0.9, hero: true },
      { x: -31.5, z: 24.0, scale: 1.16, rotation: 4.2, tint: 1.0, hero: true },
      { x: 26.8, z: 27.0, scale: 1.05, rotation: 1.2, tint: 0.95, hero: true },
    );

    const trunkGeometry = new THREE.CylinderGeometry(0.14, 0.23, 2.4, 6);
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x372c22, roughness: 1, metalness: 0 });
    const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, treeData.length);
    trunks.receiveShadow = true;
    trunks.castShadow = false;

    const foliageGeometry = makeCone(1, 1, 8);
    const foliageMaterials = [
      new THREE.MeshStandardMaterial({ color: 0x18352f, roughness: 0.94, metalness: 0 }),
      new THREE.MeshStandardMaterial({ color: 0x1e3d35, roughness: 0.94, metalness: 0 }),
      new THREE.MeshStandardMaterial({ color: 0x24463c, roughness: 0.93, metalness: 0 }),
      new THREE.MeshStandardMaterial({ color: 0x2a4b40, roughness: 0.93, metalness: 0 }),
    ];
    const foliage = [];
    for (let i = 0; i < 4; i += 1) {
      const mesh = new THREE.InstancedMesh(foliageGeometry, foliageMaterials[i], treeData.length);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      foliage.push(mesh);
    }

    const snowCapGeometry = makeCone(1, 1, 8);
    const snowMaterial = new THREE.MeshStandardMaterial({
      color: 0xc9d9de,
      roughness: 0.9,
      metalness: 0,
    });
    const snowCaps = new THREE.InstancedMesh(snowCapGeometry, snowMaterial, treeData.length * 3);

    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();
    let snowIndex = 0;

    treeData.forEach((tree, index) => {
      const y = terrainHeight(tree.x, tree.z);
      const s = tree.scale;
      const height = 7.1 * s;
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), tree.rotation);

      position.set(tree.x, y + 1.2 * s, tree.z);
      scale.set(s, s * 1.1, s);
      matrix.compose(position, quaternion, scale);
      trunks.setMatrixAt(index, matrix);

      const layers = [
        { radius: 2.05, height: 2.7, y: 1.35 },
        { radius: 1.65, height: 2.45, y: 2.6 },
        { radius: 1.2, height: 2.15, y: 3.7 },
        { radius: 0.76, height: 1.8, y: 4.7 },
      ];
      layers.forEach((layer, layerIndex) => {
        position.set(tree.x, y + layer.y * s + 0.9 * s, tree.z);
        scale.set(layer.radius * s, layer.height * s, layer.radius * s);
        matrix.compose(position, quaternion, scale);
        foliage[layerIndex].setMatrixAt(index, matrix);
        color.setRGB(0.54 + tree.tint * 0.12, 0.65 + tree.tint * 0.09, 0.64 + tree.tint * 0.08);
        foliage[layerIndex].setColorAt(index, color);
      });

      // 雪压在每个树冠的上沿，像一条薄薄的白色披肩
      for (let cap = 0; cap < 3; cap += 1) {
        const layer = layers[cap];
        position.set(tree.x, y + layer.y * s + 0.9 * s + layer.height * s * 0.18, tree.z);
        scale.set(layer.radius * s * 0.93, 0.34 * s, layer.radius * s * 0.93);
        matrix.compose(position, quaternion, scale);
        snowCaps.setMatrixAt(snowIndex, matrix);
        snowIndex += 1;
      }
    });

    trunks.instanceMatrix.needsUpdate = true;
    foliage.forEach((mesh) => {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.group.add(mesh);
    });
    snowCaps.instanceMatrix.needsUpdate = true;
    this.group.add(trunks, snowCaps);

    for (const tree of this.nearTrees) {
      this.colliders.push({
        type: 'circle',
        x: tree.x,
        z: tree.z,
        radius: tree.radius,
        tag: 'tree',
        maxY: 6,
      });
    }

    this.buildRocks();
  }

  buildRocks() {
    const geometry = new THREE.DodecahedronGeometry(1, 0);
    const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x4c5657, roughness: 0.95, metalness: 0 });
    const snowMaterial = new THREE.MeshStandardMaterial({ color: 0xc5d5da, roughness: 0.92 });
    const random = mulberry32(4441);
    const rocks = new THREE.InstancedMesh(geometry, rockMaterial, 28);
    const snow = new THREE.InstancedMesh(geometry, snowMaterial, 28);
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    for (let i = 0; i < 28; i += 1) {
      const angle = random() * TAU;
      const radius = 42 + random() * 210;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (!this.isClear(x, z)) {
        i -= 1;
        continue;
      }
      const y = terrainHeight(x, z);
      const s = 0.5 + random() * 1.6;
      quaternion.setFromEuler(new THREE.Euler(random() * 0.4, random() * TAU, random() * 0.3));
      position.set(x, y + s * 0.25, z);
      scale.set(s * 1.1, s * 0.7, s);
      matrix.compose(position, quaternion, scale);
      rocks.setMatrixAt(i, matrix);
      position.set(x, y + s * 0.5, z);
      scale.set(s * 0.9, s * 0.16, s * 0.84);
      matrix.compose(position, quaternion, scale);
      snow.setMatrixAt(i, matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    snow.instanceMatrix.needsUpdate = true;
    rocks.receiveShadow = true;
    snow.receiveShadow = true;
    this.group.add(rocks, snow);
  }

  buildMountains() {
    const segments = 180;
    const innerRadius = 660;
    const outerRadius = 880;
    const positions = [];
    const indices = [];
    const random = mulberry32(771);
    const heights = [];
    for (let i = 0; i < segments; i += 1) {
      const angle = (i / segments) * TAU;
      const noise = Math.sin(angle * 3.1 + 0.7) * 0.26 + Math.sin(angle * 7.7 + 1.4) * 0.15 + Math.cos(angle * 11.3) * 0.08;
      const height = 26 + noise * 38 + random() * 14;
      heights.push(height);
    }
    for (let i = 0; i < segments; i += 1) {
      const angle = (i / segments) * TAU;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const h = heights[i];
      const nextAngle = ((i + 1) / segments) * TAU;
      const nextH = heights[(i + 1) % segments];
      const p1 = [cos * innerRadius, -8, sin * innerRadius];
      const p2 = [cos * outerRadius, h, sin * outerRadius];
      const p3 = [Math.cos(nextAngle) * outerRadius, nextH, Math.sin(nextAngle) * outerRadius];
      const p4 = [Math.cos(nextAngle) * innerRadius, -8, Math.sin(nextAngle) * innerRadius];
      const base = positions.length / 3;
      positions.push(...p1, ...p2, ...p3, ...p4);
      indices.push(base, base + 1, base + 3, base + 1, base + 2, base + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({
      color: 0x16242a,
      roughness: 1,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    const mountains = new THREE.Mesh(geometry, material);
    mountains.receiveShadow = false;
    mountains.castShadow = false;
    this.group.add(mountains);
  }
}
