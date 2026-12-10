import * as THREE from 'three';
import {
  makeSoftCircleTexture,
  makeGlowTexture,
  makeCanvasTexture,
  makeWoodTexture,
  mergeStaticMeshes,
  mulberry32,
  TAU,
  clamp,
} from '../utils.js';
import { terrainHeight } from './terrain.js';

const TRACK_X = 100;
const TRAIN_SPEED = 23;
const FIRST_PASS = 78;
const PASS_INTERVAL = 6 * 60;
const STAGE = 470;

function mat(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.75,
    metalness: options.metalness ?? 0.1,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
  });
}

function box(parent, w, h, d, x, y, z, material, shadows = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent, rt, rb, h, seg, x, y, z, material, rotation = null, shadows = true) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  mesh.position.set(x, y, z);
  if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  parent.add(mesh);
  return mesh;
}

export class Railway {
  constructor(world) {
    this.world = world;
    this.scene = world.scene;
    this.group = new THREE.Group();
    this.group.name = 'PolarRailway';
    this.scene.add(this.group);
    this.random = mulberry32(19347);
    this.time = 0;
    this.nextPassIn = FIRST_PASS;
    this.active = false;
    this.direction = 1;
    this.z = -STAGE;
    this.hornPlayed = false;
    this.passNumber = 0;
    this.buildTrack();
    this.buildFence();
    this.buildLanternPath();
    this.buildViewpoint();
    this.buildTrain();
    this.buildTelegraph();
    mergeStaticMeshes(this.group);
    mergeStaticMeshes(this.train);
  }

  buildTrack() {
    const trackMaterial = mat(0x3a3e3e, { roughness: 0.9 });
    const ballastMaterial = mat(0x353b3b, { roughness: 1 });
    const sleeperMaterial = mat(0x40362c, { roughness: 1 });
    const railMaterial = new THREE.MeshStandardMaterial({ color: 0x8d9899, roughness: 0.28, metalness: 0.85 });
    // 道砟
    const ballast = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.32, STAGE * 2.1), ballastMaterial);
    ballast.position.set(TRACK_X, 0.18, 0);
    ballast.receiveShadow = true;
    this.group.add(ballast);
    const snowSideL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, STAGE * 2.1), mat(0xd2e0e3, { roughness: 0.9 }));
    snowSideL.position.set(TRACK_X - 3.0, 0.3, 0);
    snowSideL.receiveShadow = true;
    this.group.add(snowSideL);
    const snowSideR = snowSideL.clone();
    snowSideR.position.x = TRACK_X + 3.0;
    this.group.add(snowSideR);
    // 枕木
    const sleeperCount = 1260;
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.75, 0.13, 0.24), sleeperMaterial, sleeperCount);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < sleeperCount; i += 1) {
      const z = -STAGE + i * 0.76;
      matrix.makeTranslation(TRACK_X, 0.38, z);
      sleepers.setMatrixAt(i, matrix);
    }
    sleepers.instanceMatrix.needsUpdate = true;
    sleepers.receiveShadow = true;
    sleepers.castShadow = false;
    this.group.add(sleepers);
    // 雪落在枕木上
    const snowSleepers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.4, 0.025, 0.17),
      mat(0xd3e0e1, { roughness: 0.9 }),
      sleeperCount,
    );
    for (let i = 0; i < sleeperCount; i += 1) {
      const z = -STAGE + i * 0.76;
      matrix.makeTranslation(TRACK_X, 0.46, z);
      snowSleepers.setMatrixAt(i, matrix);
    }
    snowSleepers.instanceMatrix.needsUpdate = true;
    this.group.add(snowSleepers);
    // 钢轨
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.12, STAGE * 2.1), railMaterial);
      rail.position.set(TRACK_X + side * 0.72, 0.49, 0);
      rail.castShadow = false;
      rail.receiveShadow = true;
      this.group.add(rail);
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.018, STAGE * 2.1), mat(0xc6d4d5, { metalness: 0.75, roughness: 0.22 }));
      railTop.position.set(TRACK_X + side * 0.72, 0.56, 0);
      this.group.add(railTop);
    }
    // 路肩雪堆
    for (let i = 0; i < 24; i += 1) {
      const z = -150 + this.random() * 300;
      const side = this.random() > 0.5 ? 1 : -1;
      const drift = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 5), mat(0xd4e1e4, { roughness: 0.9 }));
      drift.scale.set(1.8 + this.random() * 2.4, 0.22 + this.random() * 0.25, 1.2 + this.random() * 2.4);
      drift.position.set(TRACK_X + side * (3.2 + this.random() * 2.2), 0.25, z);
      drift.receiveShadow = true;
      this.group.add(drift);
    }
  }

  buildFence() {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5b402d, roughness: 0.95 });
    const snowMat = mat(0xd4e2e5, { roughness: 0.9 });
    const fenceX = 92;
    const zStart = -42;
    const zEnd = 46;
    const postGeo = new THREE.BoxGeometry(0.12, 1.35, 0.12);
    const posts = [];
    for (let z = zStart; z <= zEnd; z += 4.2) {
      const y = terrainHeight(fenceX, z);
      const post = new THREE.Mesh(postGeo, woodMat);
      post.position.set(fenceX, y + 0.67, z);
      post.rotation.z = (this.random() - 0.5) * 0.06;
      post.castShadow = true;
      post.receiveShadow = true;
      this.group.add(post);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.2), snowMat);
      cap.position.set(fenceX, y + 1.36, z);
      this.group.add(cap);
      posts.push({ x: fenceX, y, z });
    }
    for (let i = 0; i < posts.length - 1; i += 1) {
      const a = posts[i];
      const b = posts[i + 1];
      for (const height of [0.42, 0.82]) {
        const length = Math.hypot(b.z - a.z, 0);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.1, length), woodMat);
        rail.position.set(fenceX, Math.min(a.y, b.y) + height, (a.z + b.z) / 2);
        rail.rotation.x = 0;
        rail.castShadow = true;
        this.group.add(rail);
        const snow = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.025, length * 0.96), snowMat);
        snow.position.set(fenceX, Math.min(a.y, b.y) + height + 0.06, (a.z + b.z) / 2);
        this.group.add(snow);
      }
    }
    this.world.addCollider({
      type: 'box',
      minX: fenceX - 0.14, maxX: fenceX + 0.14,
      minZ: zStart, maxZ: zEnd,
      minY: 0, maxY: 1.5,
      tag: 'railway-fence',
    });
    // 告示牌
    const signGroup = new THREE.Group();
    signGroup.position.set(fenceX - 0.2, 0, 3.8);
    const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.8, 6), woodMat);
    signPost.position.y = 0.9;
    signPost.castShadow = true;
    signGroup.add(signPost);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.34, 0.05), woodMat);
    sign.position.y = 1.65;
    sign.rotation.y = -0.1;
    sign.castShadow = true;
    signGroup.add(sign);
    const snow = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.08), snowMat);
    snow.position.set(0, 1.83, 0.01);
    snow.rotation.y = -0.1;
    signGroup.add(snow);
    this.group.add(signGroup);
    const canvasTex = document.createElement('canvas');
    canvasTex.width = 384;
    canvasTex.height = 160;
    const ctx = canvasTex.getContext('2d');
    ctx.fillStyle = '#422f21';
    ctx.fillRect(0, 0, 384, 160);
    ctx.fillStyle = '#d7c6a7';
    ctx.textAlign = 'center';
    ctx.font = 'bold 36px Georgia';
    ctx.fillText('POLAR LINE', 192, 64);
    ctx.font = '25px Georgia';
    ctx.fillText('请勿靠近轨道', 192, 110);
    ctx.strokeStyle = '#9a805d';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 364, 140);
    const texture = new THREE.CanvasTexture(canvasTex);
    texture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.29),
      new THREE.MeshBasicMaterial({ map: texture, transparent: false }),
    );
    label.position.set(0, 1.65, 0.031);
    label.rotation.y = -0.1;
    signGroup.add(label);
  }

  buildLanternPath() {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4b3425, roughness: 0.94 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b3c34, roughness: 0.45, metalness: 0.7 });
    const glassMat = new THREE.MeshBasicMaterial({ color: 0xffc57d, toneMapped: false, transparent: true, opacity: 0.85 });
    this.lanterns = [];
    const positions = [];
    for (let x = 19; x <= 86; x += 11.2) {
      positions.push({ x, z: 6.2 + (Math.round(x / 11.2) % 2 === 0 ? 0.3 : -0.4) });
    }
    for (let i = 0; i < positions.length; i += 1) {
      const p = positions[i];
      const y = terrainHeight(p.x, p.z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.9, 6), woodMat);
      post.position.set(p.x, y + 0.95, p.z);
      post.castShadow = true;
      this.group.add(post);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.04), woodMat);
      arm.position.set(p.x + 0.12, y + 1.88, p.z);
      this.group.add(arm);
      const lantern = new THREE.Group();
      lantern.position.set(p.x + 0.25, y + 1.68, p.z);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.055, 0.17), metalMat);
      cap.position.y = 0.11;
      lantern.add(cap);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.19, 0.12), glassMat);
      lantern.add(body);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.16), metalMat);
      base.position.y = -0.11;
      lantern.add(base);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeGlowTexture('rgba(255,213,145,0.9)', 'rgba(255,156,50,0)', 96),
        color: 0xffb76e,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      glow.scale.setScalar(0.65);
      lantern.add(glow);
      this.group.add(lantern);
      this.lanterns.push({ lantern, glow, phase: this.random() * TAU });
    }
    // 灯笼以自发光和泛光为主，避免长路上堆叠过多实时点光源
  }

  buildViewpoint() {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5a3f2c, roughness: 0.95 });
    const snowMat = mat(0xd5e2e5, { roughness: 0.9 });
    const bench = new THREE.Group();
    bench.position.set(89.7, 0, 4.0);
    bench.rotation.y = -Math.PI / 2;
    const y = terrainHeight(89.7, 4.0);
    bench.position.y = y;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.48), woodMat);
    seat.position.y = 0.48;
    seat.castShadow = true;
    seat.receiveShadow = true;
    bench.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 0.1), woodMat);
    back.position.set(0, 0.78, 0.27);
    back.rotation.x = -0.1;
    back.castShadow = true;
    bench.add(back);
    for (const x of [-0.8, 0.8]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.44), woodMat);
      leg.position.set(x, 0.24, 0);
      leg.castShadow = true;
      bench.add(leg);
    }
    const snow = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.035, 0.52), snowMat);
    snow.position.set(0, 0.55, 0);
    bench.add(snow);
    this.group.add(bench);
    this.world.addCollider({
      type: 'box',
      minX: 89.7 - 1.05, maxX: 89.7 + 1.05,
      minZ: 4.0 - 0.3, maxZ: 4.0 + 0.3,
      minY: 0, maxY: 1.1,
      tag: 'bench',
    });
    // 小石堆与灯
    const stoneMat = mat(0x555e5e, { roughness: 1 });
    for (let i = 0; i < 7; i += 1) {
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12 + this.random() * 0.13, 0), stoneMat);
      stone.position.set(88.9 + this.random() * 1.8, 0.08, 5.0 + this.random() * 0.5);
      stone.rotation.set(this.random() * TAU, this.random() * TAU, 0);
      this.group.add(stone);
    }
  }

  buildTelegraph() {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3e2f22, roughness: 1 });
    const armMat = new THREE.MeshStandardMaterial({ color: 0x50402e, roughness: 1 });
    const poleZ = [];
    for (let z = -300; z <= 300; z += 56) poleZ.push(z);
    for (const z of poleZ) {
      const x = TRACK_X + 6.5;
      const y = terrainHeight(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 6.2, 6), poleMat);
      pole.position.set(x, y + 3.1, z);
      pole.castShadow = true;
      this.group.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.09, 0.09), armMat);
      arm.position.set(x, y + 5.75, z);
      arm.castShadow = true;
      this.group.add(arm);
    }
    const points = [];
    for (let i = 0; i < poleZ.length; i += 1) {
      const z = poleZ[i];
      const y = terrainHeight(TRACK_X + 6.5, z) + 5.7;
      points.push(new THREE.Vector3(TRACK_X + 6.5, y, z));
    }
    const wireGeo = new THREE.BufferGeometry().setFromPoints(points);
    const wireMat = new THREE.LineBasicMaterial({ color: 0x58696c, transparent: true, opacity: 0.5 });
    this.group.add(new THREE.Line(wireGeo, wireMat));
  }

  buildTrain() {
    this.train = new THREE.Group();
    this.train.name = 'ChineseGreenTrain';
    this.train.visible = false;
    this.scene.add(this.train);
    this.wheels = [];
    this.windows = [];
    this.smoke = [];

    // 中国铁路 25B 型绿皮客车与 DF4B 型内燃机车的写意版本。
    const green = mat(0x2d5b48, { roughness: 0.5, metalness: 0.12, emissive: 0x0a1a12, emissiveIntensity: 0.22 });
    const greenDeep = mat(0x183b2e, { roughness: 0.6, metalness: 0.1 });
    const yellow = mat(0xe3bf58, { roughness: 0.4, metalness: 0.12, emissive: 0x2a2007, emissiveIntensity: 0.2 });
    const roofMat = mat(0x263631, { roughness: 0.7, metalness: 0.2 });
    const black = mat(0x151b19, { roughness: 0.55, metalness: 0.3 });
    const steel = mat(0x4b5553, { roughness: 0.38, metalness: 0.65 });
    const warmWindow = new THREE.MeshBasicMaterial({ color: 0xffbd73, toneMapped: false });
    const coolWindow = new THREE.MeshBasicMaterial({ color: 0xffe2ac, toneMapped: false });
    const darkWindow = new THREE.MeshStandardMaterial({
      color: 0x10231e, emissive: 0x07100d, emissiveIntensity: 0.1, roughness: 0.2, metalness: 0.2,
    });
    const snowMat = mat(0xd6e3e5, { roughness: 0.92 });

    // ---- DF4B 内燃机车 ----
    const loco = new THREE.Group();
    this.train.add(loco);
    // 底架和主车体
    box(loco, 3.0, 0.42, 12.6, 0, 1.08, -0.3, black);
    box(loco, 2.86, 2.42, 11.9, 0, 2.35, -0.4, green);
    box(loco, 3.0, 0.18, 12.3, 0, 3.62, -0.4, roofMat);
    // 前端司机室
    box(loco, 2.9, 2.35, 3.0, 0, 2.35, 3.95, green);
    box(loco, 2.92, 0.7, 0.25, 0, 2.95, 5.46, greenDeep, false);
    box(loco, 2.8, 0.18, 3.2, 0, 3.56, 3.95, roofMat);
    // 侧面黄色腰带和端部黄线
    for (const side of [-1, 1]) {
      box(loco, 0.035, 0.2, 11.8, side * 1.445, 1.88, -0.3, yellow, false);
      box(loco, 0.04, 0.08, 11.8, side * 1.45, 1.7, -0.3, yellow, false);
      // 长机罩的散热百叶
      for (let i = 0; i < 3; i += 1) {
        box(loco, 0.035, 0.34, 1.5, side * 1.43, 2.55, -1.2 + i * 2.2, greenDeep, false);
        for (let k = 0; k < 4; k += 1) {
          box(loco, 0.04, 0.035, 1.5, side * 1.46, 2.42 + k * 0.08, -1.2 + i * 2.2, black, false);
        }
      }
      // 司机室侧窗
      box(loco, 0.035, 0.72, 0.92, side * 1.46, 2.75, 3.9, warmWindow, false);
      box(loco, 0.035, 0.2, 0.7, side * 1.47, 2.05, 3.9, greenDeep, false);
      // 侧面扶手
      for (const z of [-4.5, 5.1]) {
        cylinder(loco, 0.018, 0.018, 1.2, 5, side * 1.47, 2.25, z, yellow, [0, 0, 0], false);
      }
    }
    // 前挡风玻璃
    box(loco, 2.2, 0.72, 0.06, 0, 3.0, 5.48, warmWindow, false);
    box(loco, 2.32, 0.07, 0.08, 0, 3.4, 5.5, greenDeep, false);
    box(loco, 0.09, 0.74, 0.08, 0, 3.0, 5.5, greenDeep, false);
    // 前端黄色警示与排障器
    box(loco, 2.4, 0.22, 0.6, 0, 1.28, 5.45, yellow);
    box(loco, 2.3, 0.2, 0.55, 0, 0.92, 5.65, yellow);
    const plough = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.7, 4, 1, true), black);
    plough.rotation.x = Math.PI / 2;
    plough.rotation.y = Math.PI / 4;
    plough.position.set(0, 0.72, 6.0);
    loco.add(plough);
    // 双头灯
    for (const x of [-0.85, 0.85]) {
      box(loco, 0.34, 0.34, 0.15, x, 2.08, 5.56, yellow);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.12, 14), new THREE.MeshBasicMaterial({ color: 0xfff4c9, toneMapped: false }));
      lens.position.set(x, 2.08, 5.65);
      loco.add(lens);
      const red = new THREE.Mesh(new THREE.CircleGeometry(0.075, 10), new THREE.MeshBasicMaterial({ color: 0xff493a, toneMapped: false }));
      red.position.set(x, 1.48, 5.57);
      loco.add(red);
    }
    this.headlightGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture('rgba(255,248,210,1)', 'rgba(255,191,90,0)', 128),
      color: 0xffd28d,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.headlightGlow.scale.setScalar(3.2);
    this.headlightGlow.position.set(0, 2.08, 5.65);
    loco.add(this.headlightGlow);

    this.headlight = new THREE.SpotLight(0xffd9a6, 420, 90, 0.42, 0.7, 1.4);
    this.headlight.position.set(0, 2.2, 5.6);
    this.headlight.target.position.set(0, 0.9, 42);
    loco.add(this.headlight);
    loco.add(this.headlight.target);

    // 车顶排气、喇叭、散热风扇
    cylinder(loco, 0.22, 0.3, 0.75, 8, 0, 3.8, -1.7, black);
    cylinder(loco, 0.34, 0.26, 0.18, 8, 0, 4.16, -1.7, steel);
    box(loco, 0.62, 0.18, 1.0, 0, 3.76, 0.9, roofMat);
    for (const x of [-0.25, 0.25]) {
      const horn = cylinder(loco, 0.05, 0.12, 0.28, 6, x, 3.84, 3.15, yellow, [0, 0, 0], false);
      horn.rotation.x = 0.2;
    }
    // 转向架、轮对和油箱
    for (const z of [-3.4, 3.4]) {
      for (const side of [-1, 1]) {
        box(loco, 0.28, 0.35, 2.5, side * 1.24, 0.72, z, steel, false);
        for (let k = -1; k <= 1; k += 1) {
          const wheel = cylinder(loco, 0.5, 0.5, 0.25, 14, side * 1.18, 0.52, z + k * 0.8, black, [0, 0, Math.PI / 2], false);
          this.wheels.push(wheel);
          cylinder(loco, 0.2, 0.2, 0.28, 8, side * 1.2, 0.52, z + k * 0.8, steel, [0, 0, Math.PI / 2], false);
        }
      }
      box(loco, 2.3, 0.28, 0.35, 0, 0.82, z, steel, false);
    }
    box(loco, 1.5, 0.65, 3.4, 0, 0.72, 0, black);
    box(loco, 1.1, 0.35, 1.8, 0, 0.66, -1.9, steel);
    // 车顶薄雪
    for (let i = 0; i < 5; i += 1) {
      box(loco, 2.6, 0.045, 1.2 + this.random() * 1.8, 0, 3.73, -2.8 + i * 1.8, snowMat, false);
    }
    // 机车暖光，照亮轨道和雪
    this.trainLight = new THREE.PointLight(0xffb36d, 95, 28, 2);
    this.trainLight.position.set(0, 2.8, 2.4);
    this.trainLight.visible = false;
    loco.add(this.trainLight);

    // ---- 25B 型绿皮客车 ----
    const routeTexture = makeCanvasTexture(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#173a2d';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d5b654';
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#e9d9ab';
      ctx.textAlign = 'center';
      ctx.font = 'bold 36px "Microsoft YaHei", sans-serif';
      ctx.fillText('松雪岭  —  北极村', w / 2, 56);
      ctx.font = '20px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#c4aa72';
      ctx.fillText('25B  ·  GREEN TRAIN  ·  冬至', w / 2, 90);
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
    const routeMaterial = new THREE.MeshBasicMaterial({ map: routeTexture, toneMapped: false });

    const CAR_LENGTH = 21.5;
    const CAR_GAP = 1.25;
    const carCount = 16;
    for (let c = 0; c < carCount; c += 1) {
      const car = new THREE.Group();
      const carZ = -7.4 - CAR_LENGTH / 2 - c * (CAR_LENGTH + CAR_GAP);
      car.position.z = carZ;
      this.train.add(car);
      // 底架、车体、裙板
      box(car, 3.0, 0.35, CAR_LENGTH, 0, 1.15, 0, black);
      box(car, 2.88, 2.3, CAR_LENGTH - 0.2, 0, 2.35, 0, green);
      box(car, 2.92, 0.5, CAR_LENGTH - 0.1, 0, 1.3, 0, greenDeep);
      box(car, 2.92, 0.18, CAR_LENGTH, 0, 3.53, 0, roofMat);
      // 圆润车顶：中间脊 + 两侧斜面
      box(car, 2.96, 0.14, CAR_LENGTH - 0.1, 0, 3.68, 0, roofMat);
      box(car, 1.35, 0.1, CAR_LENGTH - 0.1, -0.78, 3.8, 0, roofMat, false).rotation.z = 0.2;
      box(car, 1.35, 0.1, CAR_LENGTH - 0.1, 0.78, 3.8, 0, roofMat, false).rotation.z = -0.2;
      // 黄色腰带，绿皮车最有辨识度的线
      for (const side of [-1, 1]) {
        box(car, 0.035, 0.21, CAR_LENGTH - 0.5, side * 1.46, 1.78, 0, yellow, false);
        box(car, 0.035, 0.055, CAR_LENGTH - 0.5, side * 1.465, 1.63, 0, yellow, false);
        // 车窗和窗框
        for (let w = 0; w < 13; w += 1) {
          const z = -8.1 + w * 1.35;
          box(car, 0.035, 0.78, 1.06, side * 1.455, 2.62, z, warmWindow, false);
          box(car, 0.04, 0.06, 1.1, side * 1.465, 3.02, z, greenDeep, false);
          box(car, 0.04, 0.06, 1.1, side * 1.465, 2.22, z, greenDeep, false);
          box(car, 0.04, 0.82, 0.06, side * 1.465, 2.62, z - 0.55, greenDeep, false);
          box(car, 0.04, 0.82, 0.06, side * 1.465, 2.62, z + 0.55, greenDeep, false);
          // 窗内一两个剪影
          if (w === 2 || w === 6) {
            box(car, 0.04, 0.28, 0.22, side * 1.47, 2.48, z - 0.16, mat(0x3a2d25, { roughness: 1 }), false);
          }
        }
        // 端部车门
        for (const z of [-10.1, 10.1]) {
          box(car, 0.04, 1.65, 0.76, side * 1.47, 2.12, z, greenDeep, false);
          box(car, 0.04, 0.58, 0.48, side * 1.475, 2.58, z, darkWindow, false);
          box(car, 0.46, 0.06, 0.78, side * 1.3, 1.27, z, yellow, false);
        }
        // 车侧目的地牌
        if (c === 0) {
          const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.34), routeMaterial);
          plate.position.set(side * 1.478, 3.18, 6.2);
          plate.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
          car.add(plate);
        }
      }
      // 端门和风挡
      box(car, 2.1, 1.9, 0.2, 0, 2.1, CAR_LENGTH / 2 - 0.05, greenDeep, false);
      box(car, 2.05, 0.12, 0.5, 0, 2.9, CAR_LENGTH / 2 + 0.15, black, false);
      box(car, 2.05, 0.12, 0.5, 0, 1.3, CAR_LENGTH / 2 + 0.15, black, false);
      box(car, 1.7, 1.5, 0.35, 0, 2.2, CAR_LENGTH / 2 + 0.25, black, false);
      // 车顶通风器
      for (let v = 0; v < 5; v += 1) {
        cylinder(car, 0.12, 0.15, 0.22, 8, 0, 3.9, -7.1 + v * 3.55, roofMat, [0, 0, 0], false);
      }
      // 转向架、轮对、车下设备
      for (const z of [-7.2, 7.2]) {
        for (const side of [-1, 1]) {
          box(car, 0.24, 0.3, 2.5, side * 1.22, 0.7, z, steel, false);
          for (let k = -1; k <= 1; k += 1) {
            const wheel = cylinder(car, 0.44, 0.44, 0.22, 12, side * 1.16, 0.48, z + k * 0.82, black, [0, 0, Math.PI / 2], false);
            this.wheels.push(wheel);
            cylinder(car, 0.18, 0.18, 0.25, 8, side * 1.18, 0.48, z + k * 0.82, steel, [0, 0, Math.PI / 2], false);
          }
        }
        box(car, 2.1, 0.28, 0.35, 0, 0.72, z, steel, false);
      }
      box(car, 1.1, 0.48, 2.8, 0, 0.72, 0, black);
      // 车顶积雪
      for (let i = 0; i < 4; i += 1) {
        box(car, 2.2, 0.045, 1.6 + this.random() * 1.4, 0, 3.88, -4.4 + i * 2.9, snowMat, false);
      }
      // 车尾红灯
      if (c === carCount - 1) {
        for (const x of [-0.92, 0.92]) {
          const tail = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4b3a, toneMapped: false }));
          tail.position.set(x, 1.9, -CAR_LENGTH / 2 - 0.02);
          car.add(tail);
        }
      }
    }

    // 车厢侧面的暖色指示灯（实例化，一点点点缀）
    const markerMaterial = new THREE.MeshBasicMaterial({ color: 0xffc47d, toneMapped: false });
    const markerGeometry = new THREE.SphereGeometry(0.05, 6, 5);
    const markerPositions = [];
    for (let c = 0; c < carCount; c += 1) {
      const carZ = -7.4 - CAR_LENGTH / 2 - c * (CAR_LENGTH + CAR_GAP);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i += 1) {
          markerPositions.push([side * 1.48, 1.5, carZ - 7.2 + i * 2.9]);
        }
      }
    }
    for (const side of [-1, 1]) {
      markerPositions.push([side * 1.5, 1.62, 2.2]);
      markerPositions.push([side * 1.5, 1.5, -2.9]);
    }
    const markers = new THREE.InstancedMesh(markerGeometry, markerMaterial, markerPositions.length);
    const markerMatrix = new THREE.Matrix4();
    markerPositions.forEach(([x, y, z], index) => {
      markerMatrix.makeTranslation(x, y, z);
      markers.setMatrixAt(index, markerMatrix);
    });
    markers.instanceMatrix.needsUpdate = true;
    this.train.add(markers);

    // 列车下方的暖色反光
    const underGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 390),
      new THREE.MeshBasicMaterial({
        map: makeSoftCircleTexture('255,196,128', 128),
        color: 0x8b5b32,
        transparent: true,
        opacity: 0.17,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    underGlow.rotation.x = -Math.PI / 2;
    underGlow.position.set(0, 0.1, -180);
    this.train.add(underGlow);

    // 机车烟囱的白烟
    const smokeTexture = makeSoftCircleTexture('195,207,204', 64);
    for (let i = 0; i < 24; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: smokeTexture,
        color: 0x9aa6a3,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(0, 4.2, -1.7);
      sprite.userData.phase = i / 24;
      sprite.userData.speed = 0.12 + this.random() * 0.08;
      sprite.scale.setScalar(0.6 + this.random() * 1.4);
      this.train.add(sprite);
      this.smoke.push(sprite);
    }

    this.train.position.set(TRACK_X, 0.44, this.z);
    this.train.rotation.y = 0;
    this.train.traverse((child) => {
      if (child.isMesh) child.frustumCulled = false;
    });
  }

  startPass(forceDirection = null) {
    this.direction = forceDirection || (this.passNumber % 2 === 0 ? 1 : -1);
    this.z = this.direction > 0 ? -STAGE : STAGE;
    this.active = true;
    this.hornPlayed = false;
    this.passNumber += 1;
    this.train.visible = true;
    if (this.trainLight) this.trainLight.visible = true;
    this.train.rotation.y = this.direction > 0 ? 0 : Math.PI;
    this.train.position.set(TRACK_X, 0.44, this.z);
    this.nextPassIn = PASS_INTERVAL;
    this.world.game?.ui?.showToast('远处传来火车的汽笛声。');
  }

  triggerNow() {
    if (!this.active) this.startPass(1);
  }

  update(dt) {
    this.time += dt;
    this.updateVisualTime(dt);
    if (!this.active) {
      this.nextPassIn -= dt;
      if (this.nextPassIn <= 0) this.startPass();
      return;
    }
    this.z += this.direction * TRAIN_SPEED * dt;
    this.train.position.z = this.z;
    // 车头灯轻微抖动
    if (this.headlightGlow) {
      this.headlightGlow.material.opacity = 0.82 + Math.sin(this.time * 17.2) * 0.08;
      this.headlightGlow.scale.setScalar(3.0 + Math.sin(this.time * 4.1) * 0.18);
    }
    // 烟雾
    for (const sprite of this.smoke) {
      sprite.userData.phase += dt * sprite.userData.speed;
      if (sprite.userData.phase > 1) sprite.userData.phase -= 1;
      const t = sprite.userData.phase;
      sprite.position.y = 4.15 + t * 6.5;
      sprite.position.z = -1.7 - t * 2.2;
      sprite.position.x = Math.sin(t * 6 + this.time * 2) * 0.4;
      sprite.scale.setScalar(0.7 + t * 3.3);
      sprite.material.opacity = Math.sin(t * Math.PI) * 0.3;
    }
    // 火车音效位置
    const audio = this.world.game?.audio;
    if (audio) {
      audio.setTrainPosition(new THREE.Vector3(TRACK_X, 2.0, this.z));
      const playerZ = this.world.game.player?.position.z ?? 0;
      const distance = Math.hypot(100 - (this.world.game.player?.position.x ?? 0), this.z - playerZ);
      if (!this.hornPlayed && Math.abs(this.z - playerZ) < 130) {
        this.hornPlayed = true;
        audio.playTrainHorn(distance);
      }
    }
    if (this.direction > 0 && this.z > STAGE) this.finishPass();
    if (this.direction < 0 && this.z < -STAGE) this.finishPass();
  }

  finishPass() {
    this.active = false;
    this.train.visible = false;
    if (this.trainLight) this.trainLight.visible = false;
    this.nextPassIn = PASS_INTERVAL;
  }

  getAudioState() {
    const player = this.world.game?.player?.position || new THREE.Vector3();
    return {
      active: this.active,
      z: this.z,
      distance: Math.hypot(100 - player.x, this.z - player.z),
    };
  }

  updateVisualTime(dt) {
    for (let i = 0; i < this.lanterns.length; i += 1) {
      const lantern = this.lanterns[i];
      lantern.glow.material.opacity = 0.45 + Math.sin(this.time * 1.8 + lantern.phase) * 0.08;
    }
  }
}
