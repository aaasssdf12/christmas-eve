import * as THREE from 'three';
import {
  makeCanvasTexture,
  makeWoodTexture,
  makeFabricTexture,
  makeBarkTexture,
  makeGlowTexture,
  mulberry32,
  mergeStaticMeshes,
  TAU,
  clamp,
  damp,
} from '../utils.js';
import { ITEMS, createItemMesh } from '../data/items.js';
import { RV_FLOOR, RV_BODY, RV_STAIR, RV_INNER, RV_STAIR_WELL_FRONT } from './rvConfig.js';
import { RVUpperDeck } from './RVUpperDeck.js';
import { RVKitchen } from './RVKitchen.js';

const FLOOR_Y = RV_FLOOR;
const BODY = RV_BODY;
BODY.centerX = -13.5;
BODY.centerZ = 8.5;

function addBox(parent, w, h, d, x, y, z, material, options = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, radiusTop, radiusBottom, height, segments, x, y, z, material, rotation = null) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
  mesh.position.set(x, y, z);
  if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export class RV {
  constructor(world) {
    this.world = world;
    this.scene = world.scene;
    BODY.centerX = world.positions.rv.x;
    BODY.centerZ = world.positions.rv.z;
    this.group = new THREE.Group();
    this.group.name = 'NorthStarRV';
    this.group.position.set(BODY.centerX, 0, BODY.centerZ);
    this.scene.add(this.group);
    this.random = mulberry32(198207);
    this.doorOpen = true;
    this.doorAngle = -Math.PI * 0.52;
    this.doorTarget = -Math.PI * 0.52;
    this.fridgeOpen = false;
    this.fridgeAngle = 0;
    this.fridgeTarget = 0;
    this.lightsOn = true;
    this.radioOn = false;
    this.cookieStock = 4;
    this.fridgeSeed = Math.floor(Math.random() * 2147483647);
    this.fridgeTaken = new Set();
    this.interactables = [];
    this.interiorLights = [];
    this.build();
    this.upperDeck = new RVUpperDeck(this);
    this.kitchen = new RVKitchen(this);
    this.buildColliders();
    this.buildDoorInteraction();
    this.buildFridgeItems();
    this.buildInteriorInteractions();
    this.buildExteriorDetails();
    this.addItemLights();
    // 动态门、冰箱食物、开关、收音机和二楼的动态家具不能合并；其余静态内饰按材质合批
    const exclusions = [
      this.doorGroup,
      this.fridgeDoor,
      this.lightSwitch,
      this.radioGroup,
      this.jarGroup,
      ...this.fridgeItemObjects.map((item) => item.group),
      ...(this.upperDeck?.dynamicExclusions || []),
      this.kitchen?.root,
    ].filter(Boolean);
    mergeStaticMeshes(this.group, { exclude: exclusions });
  }

  get baseY() {
    return FLOOR_Y;
  }

  getExtraFloorCandidates(lx, lz) {
    const candidates = [];
    const S = RV_STAIR;
    if (lx >= RV_INNER.xMin && lx <= RV_INNER.xMax && lz >= RV_INNER.zMin && lz <= RV_INNER.zMax) {
      const inStairShaft = lx >= S.xMin - 0.08 && lx <= S.xMax + 0.08 && lz >= RV_STAIR_WELL_FRONT && lz <= S.endZ + 0.08;
      // 楼梯上空向东扩开的 L 形开井也必须是空的，不能再生成“看不见的地板”。
      const inStairOpenWell = lx >= S.xMax + 0.08 && lx <= 0.6 && lz >= 4.35 && lz <= S.endZ + 0.08;
      if (!inStairShaft && !inStairOpenWell) {
        candidates.push({ y: RV_BODY.upperFloor, type: 'wood', inside: true, level: 'upper' });
      }
    }
    if (lx >= S.xMin && lx <= S.xMax && lz >= S.startZ && lz <= S.endZ) {
      const run = (S.endZ - S.startZ) / S.steps;
      const rise = (S.endY - S.startY) / S.steps;
      const index = Math.max(0, Math.min(S.steps - 1, Math.floor((lz - S.startZ) / run)));
      candidates.push({ y: S.startY + (index + 1) * rise, type: 'wood', inside: true, level: 'stairs' });
    }
    // 车顶露台：只有玩家已经站在上面时，候选高度才会通过 stepHeight 过滤
    if (lx >= -RV_BODY.halfWidth + 0.1 && lx <= RV_BODY.halfWidth - 0.1 && lz >= -RV_BODY.halfLength + 0.1 && lz <= RV_BODY.halfLength - 0.1) {
      candidates.push({ y: RV_BODY.roofTop + 0.01, type: 'roof', inside: false, level: 'roof' });
    }
    return candidates;
  }

  build() {
    this.buildMaterials();
    this.buildShell();
    this.buildWheels();
    this.buildWindows();
    this.buildDoor();
    this.buildInterior();
    this.buildAwning();
  }

  buildMaterials() {
    this.materials = {
      cream: new THREE.MeshStandardMaterial({ color: 0xd3c4a8, roughness: 0.7, metalness: 0.04 }),
      creamDark: new THREE.MeshStandardMaterial({ color: 0xb8a78a, roughness: 0.77, metalness: 0.03 }),
      red: new THREE.MeshStandardMaterial({ color: 0x7e2c2b, roughness: 0.55, metalness: 0.05 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xd0a45d, roughness: 0.33, metalness: 0.65 }),
      black: new THREE.MeshStandardMaterial({ color: 0x191b1a, roughness: 0.76, metalness: 0.1 }),
      tire: new THREE.MeshStandardMaterial({ color: 0x151616, roughness: 0.94, metalness: 0.02 }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xa6a9a3, roughness: 0.22, metalness: 0.9 }),
      glass: new THREE.MeshStandardMaterial({
        color: 0x7aa3ae,
        roughness: 0.12,
        metalness: 0.25,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      glassWarm: new THREE.MeshStandardMaterial({
        color: 0xcaa56c,
        emissive: 0xffb76c,
        emissiveIntensity: 0.22,
        roughness: 0.2,
        metalness: 0.1,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      woodFloor: new THREE.MeshStandardMaterial({ map: makeWoodTexture(), color: 0xb99b78, roughness: 0.84 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x6b4a31, roughness: 0.9 }),
      woodLight: new THREE.MeshStandardMaterial({ color: 0x9b7653, roughness: 0.9 }),
      wallInside: new THREE.MeshStandardMaterial({ color: 0xbfae91, roughness: 0.92, side: THREE.DoubleSide }),
      ceiling: new THREE.MeshStandardMaterial({ color: 0xc7bca6, roughness: 0.93 }),
      counter: new THREE.MeshStandardMaterial({ color: 0x5b4431, roughness: 0.64, metalness: 0.04 }),
      cabinet: new THREE.MeshStandardMaterial({ color: 0xc5b393, roughness: 0.8 }),
      cabinetGreen: new THREE.MeshStandardMaterial({ color: 0x6d7c68, roughness: 0.82 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x4a4d4a, roughness: 0.35, metalness: 0.72 }),
      sink: new THREE.MeshStandardMaterial({ color: 0x8d918c, roughness: 0.26, metalness: 0.8 }),
      mattress: new THREE.MeshStandardMaterial({ color: 0xd8d0be, roughness: 0.96 }),
      fabricGreen: new THREE.MeshStandardMaterial({ color: 0x465b4b, roughness: 0.97 }),
      fabricRed: new THREE.MeshStandardMaterial({ map: makeFabricTexture('#7e3232'), roughness: 0.98 }),
      fabricCream: new THREE.MeshStandardMaterial({ color: 0xd8c8aa, roughness: 0.98 }),
      ceramic: new THREE.MeshStandardMaterial({ color: 0xe8dfcf, roughness: 0.5 }),
      mugRed: new THREE.MeshStandardMaterial({ color: 0x9d3a32, roughness: 0.45 }),
      snow: new THREE.MeshStandardMaterial({ color: 0xd9e5e8, roughness: 0.88 }),
      emitWarm: new THREE.MeshBasicMaterial({ color: 0xffd9a1, toneMapped: false }),
      emitSoft: new THREE.MeshBasicMaterial({ color: 0xffc681, toneMapped: false, transparent: true, opacity: 0.65 }),
      green: new THREE.MeshStandardMaterial({ color: 0x294638, roughness: 0.94 }),
      bark: new THREE.MeshStandardMaterial({ map: makeBarkTexture(), color: 0x8a6b4f, roughness: 1 }),
      rug: new THREE.MeshStandardMaterial({ color: 0x71413a, roughness: 1 }),
      blackMetal: new THREE.MeshStandardMaterial({ color: 0x252827, roughness: 0.42, metalness: 0.65 }),
    };
  }

  buildShell() {
    const m = this.materials;
    const length = BODY.halfLength * 2;
    const width = BODY.halfWidth * 2;

    // 底盘与下部车身
    addBox(this.group, width + 0.06, 0.38, length - 0.1, 0, 0.62, 0, m.creamDark);
    addBox(this.group, width - 0.1, 0.22, length - 0.2, 0, 0.43, 0, m.black, { castShadow: false });
    addBox(this.group, width - 0.32, 0.12, length - 0.9, 0, 0.36, 0, m.chrome, { castShadow: false });

    // 保温车身侧墙（带窗户和门洞）
    this.buildSideWall(BODY.halfWidth, -length / 2, length, [
      { z0: -6.2, z1: -4.9, y0: 1.9, y1: 2.88, type: 'window' },
      { z0: -3.5, z1: -2.2, y0: 1.9, y1: 2.88, type: 'window' },
      { z0: 1.4, z1: 2.65, y0: 1.9, y1: 2.88, type: 'window' },
      { z0: 3.05, z1: 4.25, y0: 1.9, y1: 2.88, type: 'window' },
      { z0: 5.2, z1: 6.5, y0: 1.9, y1: 2.88, type: 'window' },
      { z0: -0.8, z1: 0.4, y0: FLOOR_Y, y1: 3.0, type: 'door' },
    ], 1);
    this.buildSideWall(-BODY.halfWidth, -length / 2, length, [
      { z0: -6.2, z1: -4.9, y0: 1.9, y1: 2.88, type: 'window' },
      { z0: -3.5, z1: -2.2, y0: 1.9, y1: 2.88, type: 'window' },
      { z0: -1.0, z1: 0.5, y0: 1.9, y1: 2.88, type: 'window' },
      { z0: 1.5, z1: 3.0, y0: 1.9, y1: 2.88, type: 'window' },
      { z0: 3.3, z1: 4.2, y0: 1.9, y1: 2.88, type: 'window' },
    ], -1);

    // 前后端墙
    addBox(this.group, width, BODY.wallTop - 1.0, 0.16, 0, (BODY.wallTop + 1.0) / 2, -length / 2 + 0.02, m.wallInside);
    addBox(this.group, width, BODY.wallTop - 1.0, 0.16, 0, (BODY.wallTop + 1.0) / 2, length / 2 - 0.02, m.wallInside);

    // 前后车窗（装饰性，前后端不常看到）
    addBox(this.group, width * 0.62, 0.86, 0.03, 0, 2.35, -length / 2 - 0.08, m.glassWarm);
    addBox(this.group, width * 0.7, 0.52, 0.03, 0, 2.35, length / 2 + 0.08, m.glassWarm);

    // 侧身上下装饰线
    for (const side of [-1, 1]) {
      addBox(this.group, 0.03, 0.1, length - 0.30, side * (BODY.halfWidth + 0.02), 1.43, 0, m.red, { castShadow: false });
      addBox(this.group, 0.026, 0.045, length - 0.35, side * (BODY.halfWidth + 0.03), 1.6, 0, m.gold, { castShadow: false });
      addBox(this.group, 0.03, 0.28, length - 0.4, side * (BODY.halfWidth + 0.02), 0.73, 0, m.creamDark, { castShadow: false });
      // 底部暖色灯带
      addBox(this.group, 0.026, 0.035, length - 0.6, side * (BODY.halfWidth + 0.03), 0.64, 0, m.emitSoft, { castShadow: false, receiveShadow: false });
    }

    // 上层车厢由 RVUpperDeck 继续搭建，下层保留完整的腰线与外壳。
    // 腰线/雪檐必须在楼梯井上方留洞，否则它们会像一整块二楼地板压住楼梯。
    const wellXMin = RV_STAIR.xMin - 0.08;
    const wellXMax = 0.6;
    const wellZMin = RV_STAIR_WELL_FRONT;
    const wellZMax = RV_STAIR.endZ + 0.08;
    const bandWithWell = (bandW, bandH, bandD, bandY, material, extra = 0) => {
      const x0 = -bandW / 2 - extra;
      const x1 = bandW / 2 + extra;
      const z0 = -bandD / 2 - extra;
      const z1 = bandD / 2 + extra;
      const panel = (a0, a1, b0, b1) => {
        if (a1 - a0 < 0.01 || b1 - b0 < 0.01) return;
        addBox(this.group, a1 - a0, bandH, b1 - b0, (a0 + a1) / 2, bandY, (b0 + b1) / 2, material, { castShadow: false });
      };
      panel(x0, wellXMin, z0, z1);
      panel(wellXMax, x1, z0, z1);
      panel(wellXMin, wellXMax, z0, wellZMin);
      panel(wellXMin, wellXMax, wellZMax, z1);
    };
    bandWithWell(width + 0.08, 0.22, length + 0.04, BODY.wallTop + 0.03, m.cream);
    bandWithWell(width + 0.12, 0.05, length + 0.08, BODY.wallTop + 0.15, m.snow);

    // 车头驾驶区与挡风玻璃
    addBox(this.group, width - 0.22, 1.2, 0.6, 0, 2.12, -length / 2 + 0.45, m.creamDark);
    addBox(this.group, width - 0.5, 0.85, 0.04, 0, 2.35, -length / 2 + 0.12, m.glass, { castShadow: false });
    addBox(this.group, 0.45, 0.16, 0.16, -0.72, 1.45, -length / 2 + 0.04, m.black);
    addBox(this.group, 0.45, 0.16, 0.16, 0.72, 1.45, -length / 2 + 0.04, m.black);
    addBox(this.group, width + 0.12, 0.11, 0.5, 0, 0.83, -length / 2 - 0.06, m.chrome);
    addBox(this.group, width + 0.12, 0.1, 0.42, 0, 0.8, length / 2 + 0.04, m.chrome);
    // 前保险杠与尾灯
    addBox(this.group, 0.16, 0.18, 0.07, -1.12, 1.47, -length / 2 - 0.04, m.emitSoft, { castShadow: false });
    addBox(this.group, 0.16, 0.18, 0.07, 1.12, 1.47, -length / 2 - 0.04, m.emitSoft, { castShadow: false });
    addBox(this.group, 0.22, 0.12, 0.05, -1.0, 1.3, length / 2 + 0.04, m.red, { castShadow: false });
    addBox(this.group, 0.22, 0.12, 0.05, 1.0, 1.3, length / 2 + 0.04, m.red, { castShadow: false });
  }

  buildSideWall(x, zStart, length, holes, side) {
    const wallHeight = BODY.wallTop - FLOOR_Y;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(length, 0);
    shape.lineTo(length, wallHeight);
    shape.lineTo(0, wallHeight);
    shape.closePath();
    for (const hole of holes) {
      const u0 = hole.z0 + length / 2;
      const u1 = hole.z1 + length / 2;
      const v0 = hole.y0 - FLOOR_Y;
      const v1 = hole.y1 - FLOOR_Y;
      const path = new THREE.Path();
      path.moveTo(u0, v0);
      path.lineTo(u0, v1);
      path.lineTo(u1, v1);
      path.lineTo(u1, v0);
      path.closePath();
      shape.holes.push(path);
    }
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.12,
      bevelEnabled: false,
      steps: 1,
      curveSegments: 1,
    });
    const mesh = new THREE.Mesh(geometry, this.materials.wallInside);
    mesh.rotation.y = -Math.PI / 2;
    mesh.position.set(x, FLOOR_Y, zStart);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    // 窗框、玻璃、窗台雪
    for (const hole of holes) {
      if (hole.type === 'door') continue;
      const width = hole.z1 - hole.z0;
      const height = hole.y1 - hole.y0;
      const zMid = (hole.z0 + hole.z1) / 2;
      const yMid = (hole.y0 + hole.y1) / 2;
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(0.018, height - 0.06, width - 0.06),
        this.materials.glass,
      );
      glass.position.set(x - 0.06, yMid, zMid);
      this.group.add(glass);
      const frameMat = this.materials.gold;
      const xf = x + side * 0.01;
      addBox(this.group, 0.06, 0.045, width + 0.1, xf, hole.y1 + 0.02, zMid, frameMat, { castShadow: false });
      addBox(this.group, 0.06, 0.045, width + 0.1, xf, hole.y0 - 0.02, zMid, frameMat, { castShadow: false });
      addBox(this.group, 0.06, height + 0.1, 0.045, xf, yMid, hole.z0 - 0.02, frameMat, { castShadow: false });
      addBox(this.group, 0.06, height + 0.1, 0.045, xf, yMid, hole.z1 + 0.02, frameMat, { castShadow: false });
      // 内侧窗框
      const innerFrame = addBox(this.group, 0.045, height + 0.06, 0.04, x - side * 0.14, yMid, hole.z0 - 0.03, this.materials.wood, { castShadow: false });
      addBox(this.group, 0.045, height + 0.06, 0.04, x - side * 0.14, yMid, hole.z1 + 0.03, this.materials.wood, { castShadow: false });
      addBox(this.group, 0.045, 0.04, width + 0.06, x - side * 0.14, hole.y0 - 0.03, zMid, this.materials.wood, { castShadow: false });
      addBox(this.group, 0.045, 0.04, width + 0.06, x - side * 0.14, hole.y1 + 0.03, zMid, this.materials.wood, { castShadow: false });
      // 窗台积雪
      addBox(this.group, 0.09, 0.035, width + 0.12, x + side * 0.1, hole.y0 - 0.035, zMid, this.materials.snow, { castShadow: false });
      // 内侧窗帘
      if (side === 1 && hole.z0 < 0.8) {
        const curtainMat = this.materials.fabricRed;
        for (const offset of [-0.34, 0.34]) {
          const curtain = addBox(this.group, 0.035, height * 0.9, 0.23, x - side * 0.16, yMid, zMid + offset, curtainMat, { castShadow: false });
          curtain.rotation.x = 0.03;
        }
      }
    }

    // 内侧踢脚线与顶部饰条
    addBox(this.group, 0.04, 0.11, length - 0.12, x - side * 0.14, FLOOR_Y + 0.06, 0, this.materials.wood, { castShadow: false });
    addBox(this.group, 0.035, 0.06, length - 0.12, x - side * 0.14, BODY.wallTop - 0.1, 0, this.materials.gold, { castShadow: false });
  }

  buildWindows() {
    // 窗内暖色灯影与外部窗台细节已经在 side wall 中处理
  }

  buildWheels() {
    const length = BODY.halfLength * 2;
    for (const z of [-5.2, 5.1]) {
      for (const side of [-1, 1]) {
        const x = side * (BODY.halfWidth - 0.04);
        const wheel = addCylinder(this.group, 0.46, 0.46, 0.28, 18, x, 0.48, z, this.materials.tire, [0, 0, Math.PI / 2]);
        wheel.castShadow = true;
        const hub = addCylinder(this.group, 0.21, 0.21, 0.3, 14, x, 0.48, z, this.materials.chrome, [0, 0, Math.PI / 2]);
        hub.castShadow = false;
        const cap = addCylinder(this.group, 0.1, 0.1, 0.315, 10, x, 0.48, z, this.materials.blackMetal, [0, 0, Math.PI / 2]);
        cap.castShadow = false;
        // 轮拱
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(0.53, 0.07, 6, 18, Math.PI),
          this.materials.creamDark,
        );
        arch.position.set(x - side * 0.08, 0.55, z);
        arch.rotation.set(0, Math.PI / 2, 0);
        arch.rotation.z = Math.PI;
        arch.castShadow = true;
        this.group.add(arch);
      }
    }
    // 备胎
    const spare = addCylinder(this.group, 0.42, 0.42, 0.2, 16, 0, 2.05, BODY.halfLength + 0.14, this.materials.tire, [Math.PI / 2, 0, 0]);
    spare.castShadow = true;
    addCylinder(this.group, 0.18, 0.18, 0.22, 12, 0, 2.05, BODY.halfLength + 0.15, this.materials.chrome, [Math.PI / 2, 0, 0]);
  }

  buildDoor() {
    const doorWidth = 1.16;
    const doorHeight = 1.95;
    this.doorGroup = new THREE.Group();
    this.doorGroup.position.set(BODY.halfWidth + 0.005, FLOOR_Y, 0.45);
    this.doorGroup.rotation.y = this.doorAngle;
    this.group.add(this.doorGroup);

    const door = addBox(this.doorGroup, 0.07, doorHeight, doorWidth, 0, doorHeight / 2, -doorWidth / 2, this.materials.cream);
    door.castShadow = true;
    addBox(this.doorGroup, 0.075, 0.68, 0.7, 0.01, 1.42, -0.54, this.materials.glassWarm, { castShadow: false });
    addBox(this.doorGroup, 0.085, 0.045, 0.78, 0.02, 1.8, -0.54, this.materials.gold, { castShadow: false });
    addBox(this.doorGroup, 0.085, 0.045, 0.78, 0.02, 1.05, -0.54, this.materials.gold, { castShadow: false });
    addBox(this.doorGroup, 0.085, 0.78, 0.045, 0.02, 1.42, -0.16, this.materials.gold, { castShadow: false });
    addBox(this.doorGroup, 0.085, 0.78, 0.045, 0.02, 1.42, -0.92, this.materials.gold, { castShadow: false });
    // 门把手
    addCylinder(this.doorGroup, 0.035, 0.035, 0.12, 8, 0.08, 1.06, -0.93, this.materials.chrome, [0, 0, Math.PI / 2]);
    addBox(this.doorGroup, 0.12, 0.035, 0.035, 0.14, 1.06, -0.92, this.materials.chrome);
    // 门上的花环（花环平面与门板平行）
    const wreath = new THREE.Group();
    wreath.position.set(0.08, 1.38, -0.58);
    wreath.rotation.y = Math.PI / 2;
    const wreathMat = new THREE.MeshStandardMaterial({ color: 0x2d5940, roughness: 0.9, metalness: 0.02 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.075, 8, 18), wreathMat);
    ring.castShadow = true;
    wreath.add(ring);
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * TAU;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.065, 7, 5), wreathMat);
      leaf.scale.set(1.25, 0.45, 0.8);
      leaf.position.set(Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.025);
      leaf.rotation.z = a + 0.5;
      wreath.add(leaf);
    }
    for (let i = 0; i < 11; i += 1) {
      const a = (i / 11) * TAU + 0.2;
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 4), this.materials.red);
      berry.position.set(Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.075);
      wreath.add(berry);
    }
    const bowMat = new THREE.MeshStandardMaterial({ color: 0x8f2b2c, roughness: 0.55, metalness: 0.03 });
    for (const side of [-1, 1]) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.035, 6, 10), bowMat);
      loop.position.set(side * 0.08, -0.22, 0.09);
      loop.rotation.z = side * 0.7;
      wreath.add(loop);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), bowMat);
    knot.position.set(0, -0.22, 0.1);
    wreath.add(knot);
    this.doorGroup.add(wreath);

    // 门框
    for (const z of [-0.86, 0.46]) {
      addBox(this.group, 0.09, 2.05, 0.07, BODY.halfWidth + 0.04, FLOOR_Y + 1.0, z, this.materials.wood);
    }
    addBox(this.group, 0.09, 0.08, 1.38, BODY.halfWidth + 0.04, FLOOR_Y + 2.02, -0.2, this.materials.wood);
    // 门顶小雨檐
    addBox(this.group, 0.6, 0.05, 1.42, BODY.halfWidth - 0.25, FLOOR_Y + 2.13, -0.2, this.materials.red, { castShadow: false });
  }

  buildInterior() {
    const m = this.materials;
    const length = BODY.halfLength * 2;
    const width = BODY.halfWidth * 2;

    // 地板和天花板（天花板在 RVUpperDeck 中为楼梯留出井口）
    addBox(this.group, width - 0.26, 0.08, length - 0.28, 0, FLOOR_Y - 0.02, 0, m.woodFloor);
    // 顶灯
    for (const z of [-2.2, 0.1, 1.1]) {
      addBox(this.group, 0.7, 0.025, 0.18, 0, BODY.ceiling - 0.06, z, m.emitWarm, { castShadow: false, receiveShadow: false });
    }
    // 地毯
    addBox(this.group, 1.5, 0.025, 2.2, 0.05, FLOOR_Y + 0.04, 0.3, m.rug, { castShadow: false });

    // 厨房柜体（西侧，缩短给楼梯让出空间）
    addBox(this.group, 0.62, 0.88, 1.9, -1.02, FLOOR_Y + 0.44, 0.55, m.cabinet);
    addBox(this.group, 0.68, 0.07, 2.0, -1.02, FLOOR_Y + 0.91, 0.55, m.counter);
    addBox(this.group, 0.04, 0.55, 1.85, -0.7, FLOOR_Y + 0.53, 0.55, m.cabinetGreen, { castShadow: false });
    for (let i = 0; i < 2; i += 1) {
      addBox(this.group, 0.02, 0.24, 0.42, -0.675, FLOOR_Y + 0.4, 0.18 + i * 0.8, m.woodLight, { castShadow: false });
      addCylinder(this.group, 0.018, 0.018, 0.08, 6, -0.66, FLOOR_Y + 0.56, 0.18 + i * 0.8, m.chrome, [0, 0, Math.PI / 2]);
    }

    // 水槽
    addBox(this.group, 0.48, 0.08, 0.58, -1.03, FLOOR_Y + 0.96, 1.0, m.sink);
    addBox(this.group, 0.37, 0.06, 0.45, -1.03, FLOOR_Y + 1.01, 1.0, m.blackMetal);
    addCylinder(this.group, 0.02, 0.02, 0.32, 8, -1.28, FLOOR_Y + 1.15, 1.0, m.chrome, [0, 0, 0]);
    const faucet = addCylinder(this.group, 0.018, 0.018, 0.28, 8, -1.17, FLOOR_Y + 1.3, 1.0, m.chrome, [0, 0, Math.PI / 2]);
    faucet.rotation.z = Math.PI / 2;
    // 燃气灶
    addBox(this.group, 0.52, 0.035, 0.64, -1.03, FLOOR_Y + 0.97, 0.1, m.blackMetal);
    for (const z of [-0.08, 0.27]) {
      const burner = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.015, 5, 12), m.metal);
      burner.rotation.x = Math.PI / 2;
      burner.position.set(-1.03, FLOOR_Y + 1.0, z);
      this.group.add(burner);
    }
    for (let i = 0; i < 3; i += 1) {
      addCylinder(this.group, 0.022, 0.022, 0.08, 6, -0.72, FLOOR_Y + 1.02, -0.18 + i * 0.16, m.gold, [0, 0, Math.PI / 2]);
    }
    // 防溅板
    addBox(this.group, 0.04, 0.62, 1.9, -1.35, FLOOR_Y + 1.24, 0.55, m.cabinet, { castShadow: false });
    // 上柜
    addBox(this.group, 0.35, 0.6, 1.75, -1.2, BODY.ceiling - 0.4, 0.55, m.cabinet);
    for (const z of [0.1, 0.8, 1.25]) {
      addBox(this.group, 0.025, 0.52, 0.55, -1.02, BODY.ceiling - 0.4, z, m.cabinetGreen, { castShadow: false });
      addCylinder(this.group, 0.012, 0.012, 0.10, 6, -0.99, BODY.ceiling - 0.63, z, m.chrome, [Math.PI / 2, 0, 0]);
    }
    // 门口地毯
    addBox(this.group, 1.05, 0.022, 1.2, 0.6, FLOOR_Y + 0.035, 0.2, m.rug, { castShadow: false });

    // 冰箱
    this.buildFridge();

    // 餐区移到车尾：入车门到中央过道整段留空，不再一进门就被桌椅挡住。
    addBox(this.group, 0.72, 0.06, 1.25, -0.02, FLOOR_Y + 0.78, 2.9, m.counter);
    addCylinder(this.group, 0.04, 0.045, 0.76, 8, -0.02, FLOOR_Y + 0.38, 2.9, m.metal);
    addBox(this.group, 0.5, 0.09, 1.3, 0.88, FLOOR_Y + 0.46, 2.9, m.fabricGreen);
    addBox(this.group, 0.14, 0.55, 1.3, 1.22, FLOOR_Y + 0.48, 2.9, m.wood);
    addBox(this.group, 0.52, 0.12, 1.3, 0.88, FLOOR_Y + 0.93, 2.9, m.fabricGreen);
    // 餐桌上的一小块桌布与杯子
    addBox(this.group, 0.5, 0.012, 0.7, -0.02, FLOOR_Y + 0.815, 2.9, m.fabricCream, { castShadow: false });
    this.addMug(-0.18, FLOOR_Y + 0.9, 2.7);
    addCylinder(this.group, 0.11, 0.11, 0.018, 16, -0.02, FLOOR_Y + 0.84, 3.15, m.ceramic);
    // 长凳靠背
    addBox(this.group, 0.1, 0.5, 1.3, 1.26, FLOOR_Y + 0.9, 2.9, m.cabinetGreen);

    // 前部沙发
    addBox(this.group, 1.28, 0.34, 0.65, -0.02, FLOOR_Y + 0.34, -2.5, m.fabricGreen);
    addBox(this.group, 1.28, 0.55, 0.18, -0.02, FLOOR_Y + 0.58, -2.82, m.fabricGreen);
    addBox(this.group, 0.18, 0.45, 0.72, -0.7, FLOOR_Y + 0.48, -2.5, m.fabricGreen);
    addBox(this.group, 0.18, 0.45, 0.72, 0.7, FLOOR_Y + 0.48, -2.5, m.fabricGreen);
    const pillowMat = m.fabricCream;
    addBox(this.group, 0.42, 0.32, 0.15, -0.3, FLOOR_Y + 0.63, -2.7, pillowMat).rotation.z = -0.12;
    addBox(this.group, 0.38, 0.3, 0.14, 0.35, FLOOR_Y + 0.62, -2.7, m.fabricRed).rotation.z = 0.1;
    addBox(this.group, 0.65, 0.04, 0.85, -0.02, FLOOR_Y + 0.41, -1.1, m.wood);
    addCylinder(this.group, 0.035, 0.035, 0.4, 8, -0.02, FLOOR_Y + 0.2, -1.1, m.metal);

    // 小壁炉
    addBox(this.group, 0.42, 0.55, 0.5, -1.02, FLOOR_Y + 0.31, -1.2, m.blackMetal);
    addBox(this.group, 0.31, 0.2, 0.05, -1.02, FLOOR_Y + 0.26, -0.94, m.emitSoft, { castShadow: false });
    addCylinder(this.group, 0.055, 0.055, 1.2, 8, -1.02, FLOOR_Y + 1.15, -1.2, m.blackMetal);
    // 中部会客角：地毯、单人扶手椅、边几和靠东墙的低柜，填满原本空着的区域。
    addBox(this.group, 2.3, 0.018, 2.35, 0.55, FLOOR_Y + 0.045, -0.55, m.rug, { castShadow: false });
    addBox(this.group, 2.05, 0.018, 1.45, 0.25, FLOOR_Y + 0.046, 1.2, m.fabricCream, { castShadow: false });
    // 扶手椅，背靠东墙，面向走道
    addBox(this.group, 0.68, 0.22, 0.72, 1.52, FLOOR_Y + 0.3, -0.55, m.fabricGreen);
    addBox(this.group, 0.18, 0.8, 0.72, 1.82, FLOOR_Y + 0.68, -0.55, m.fabricGreen);
    addBox(this.group, 0.7, 0.16, 0.12, 1.52, FLOOR_Y + 0.55, -0.93, m.fabricGreen);
    addBox(this.group, 0.7, 0.16, 0.12, 1.52, FLOOR_Y + 0.55, -0.17, m.fabricGreen);
    addBox(this.group, 0.55, 0.08, 0.58, 1.48, FLOOR_Y + 0.43, -0.55, m.fabricCream);
    addBox(this.group, 0.42, 0.3, 0.12, 1.55, FLOOR_Y + 0.72, -0.55, m.fabricCream);
    // 边几和台灯
    addBox(this.group, 0.5, 0.045, 0.5, 1.98, FLOOR_Y + 0.54, -1.35, m.wood);
    for (const x of [1.78, 2.18]) addBox(this.group, 0.035, 0.52, 0.035, x, FLOOR_Y + 0.27, -1.35, m.metal);
    addCylinder(this.group, 0.035, 0.045, 0.18, 8, 1.98, FLOOR_Y + 0.68, -1.35, m.gold);
    addBox(this.group, 0.22, 0.18, 0.22, 1.98, FLOOR_Y + 0.84, -1.35, m.emitSoft, { castShadow: false });
    // 靠东墙的低柜，柜面放书和一小盆植物
    addBox(this.group, 0.32, 0.68, 1.35, 2.12, FLOOR_Y + 0.34, 1.55, m.cabinet);
    addBox(this.group, 0.4, 0.045, 1.43, 2.1, FLOOR_Y + 0.7, 1.55, m.counter);
    for (const z of [1.18, 1.55, 1.92]) {
      addBox(this.group, 0.02, 0.4, 0.5, 2.285, FLOOR_Y + 0.38, z, m.cabinetGreen, { castShadow: false });
      addCylinder(this.group, 0.012, 0.012, 0.09, 6, 2.30, FLOOR_Y + 0.48, z, m.gold, [0, 0, Math.PI / 2], false);
    }
    for (let i = 0; i < 4; i += 1) {
      addBox(this.group, 0.22, 0.035, 0.28, 2.04, FLOOR_Y + 0.78 + i * 0.04, 1.2 + i * 0.05, i % 2 ? m.fabricRed : m.fabricCream, { castShadow: false });
    }
    addCylinder(this.group, 0.11, 0.08, 0.18, 8, 2.08, FLOOR_Y + 0.82, 1.95, m.cabinet);
    const loungePlant = new THREE.Group();
    loungePlant.position.set(2.06, FLOOR_Y + 0.82, 1.95);
    addCylinder(loungePlant, 0.09, 0.07, 0.2, 8, 0, 0.1, 0, m.woodLight);
    for (let i = 0; i < 5; i += 1) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), m.green);
      leaf.position.set(Math.cos(i * 1.3) * 0.08, 0.28 + (i % 2) * 0.05, Math.sin(i * 1.3) * 0.08);
      leaf.scale.set(0.22, 1.0, 0.16);
      leaf.rotation.z = i * 0.4;
      leaf.castShadow = true;
      loungePlant.add(leaf);
    }
    this.group.add(loungePlant);
    // 中部矮茶几，把会客区真正用起来
    addBox(this.group, 0.92, 0.05, 0.66, 0.35, FLOOR_Y + 0.4, 1.15, m.wood);
    for (const [x, z] of [[-0.03, 0.86], [0.73, 0.86], [-0.03, 1.44], [0.73, 1.44]]) {
      addBox(this.group, 0.05, 0.4, 0.05, x, FLOOR_Y + 0.2, z, m.wood);
    }
    addBox(this.group, 0.44, 0.04, 0.3, 0.3, FLOOR_Y + 0.445, 1.1, m.fabricRed, { castShadow: false });
    addCylinder(this.group, 0.055, 0.055, 0.11, 10, 0.62, FLOOR_Y + 0.48, 1.28, m.mugRed);
    // 地毯上的圆形蒲团
    addCylinder(this.group, 0.28, 0.32, 0.24, 14, 1.15, FLOOR_Y + 0.14, 1.9, m.fabricRed);
    addCylinder(this.group, 0.26, 0.28, 0.05, 14, 1.15, FLOOR_Y + 0.28, 1.9, m.fabricCream, null, false);

    // 后部原来的床已经改成上楼的楼梯；这里留出通往二层的过道和储物柜
    addBox(this.group, 0.7, 0.9, 0.45, 0.8, FLOOR_Y + 0.45, 2.9, m.cabinet);
    addBox(this.group, 0.8, 0.05, 0.52, 0.8, FLOOR_Y + 0.93, 2.9, m.counter);
    addBox(this.group, 0.45, 0.18, 0.02, 0.8, FLOOR_Y + 1.9, 2.98, m.wood);
    // 墙上小搁板
    for (let i = 0; i < 4; i += 1) {
      addBox(this.group, 0.35, 0.04, 0.45, BODY.halfWidth - 0.22, 2.16 + i * 0.22, 4.7, m.wood);
    }

    // 圣诞袜
    for (let i = 0; i < 3; i += 1) {
      const stocking = new THREE.Group();
      // 圣诞袜移到车头前墙上方，不再挂在车门内侧挡住进门视线。
      stocking.position.set(-0.6 + i * 0.6, 2.42, -BODY.halfLength + 0.14);
      stocking.rotation.y = 0;
      stocking.rotation.z = -0.1;
      const mat = i === 1 ? m.fabricRed : m.fabricCream;
      addBox(stocking, 0.025, 0.34, 0.2, 0, -0.17, 0, mat, { castShadow: false });
      addBox(stocking, 0.025, 0.13, 0.24, 0.02, -0.33, 0.04, mat, { castShadow: false });
      const cuff = addBox(stocking, 0.035, 0.06, 0.21, 0, 0.02, 0, m.snow, { castShadow: false });
      this.group.add(stocking);
    }

    // 窗外冷色与室内暖色混合用的小灯泡串
    const bulbGeo = new THREE.SphereGeometry(0.023, 6, 5);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd49a, toneMapped: false });
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, 30);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < 30; i += 1) {
      const t = i / 29;
      const z = -3.4 + t * 6.6;
      const x = Math.sin(t * 9) * 1.14;
      const y = BODY.ceiling - 0.12 - Math.abs(Math.sin(t * 6.5)) * 0.12;
      matrix.makeTranslation(x, y, z);
      bulbs.setMatrixAt(i, matrix);
    }
    bulbs.instanceMatrix.needsUpdate = true;
    this.group.add(bulbs);

    // 室内暖光
    for (const z of [-3.4, 1.2, 5.6]) {
      const light = new THREE.PointLight(0xffc27b, z > 4 ? 2.2 : 2.6, 5.2, 2);
      light.position.set(0.1, BODY.ceiling - 0.25, z);
      light.visible = this.lightsOn;
      this.group.add(light);
      this.interiorLights.push(light);
    }
    // 门边开关（世界坐标由 group 变换）
    this.lightSwitch = this.buildLightSwitch();
    // 小盆栽
    this.buildPlant();

  }

  buildFridge() {
    const m = this.materials;
    const fridge = new THREE.Group();
    fridge.position.set(-1.02, FLOOR_Y, -1.65);
    this.group.add(fridge);
    this.fridgeGroup = fridge;

    // 五面外壳，正面留出真正的开口
    addBox(fridge, 0.06, 1.8, 0.86, -0.4, 0.9, 0, m.cream); // 背板
    addBox(fridge, 0.82, 0.06, 0.86, 0, 1.77, 0, m.cream); // 顶
    addBox(fridge, 0.82, 0.06, 0.86, 0, 0.03, 0, m.cream); // 底
    for (const z of [-0.43, 0.43]) {
      addBox(fridge, 0.82, 1.74, 0.05, 0, 0.9, z, m.cream);
    }
    // 内胆
    addBox(fridge, 0.03, 1.64, 0.72, -0.34, 0.9, 0, m.ceramic);
    addBox(fridge, 0.7, 0.035, 0.72, 0.01, 1.66, 0, m.ceramic);
    addBox(fridge, 0.7, 0.035, 0.72, 0.01, 0.13, 0, m.ceramic);
    for (const z of [-0.36, 0.36]) {
      addBox(fridge, 0.7, 1.62, 0.025, 0.01, 0.9, z, m.ceramic);
    }
    for (const y of [0.52, 0.94, 1.36]) {
      addBox(fridge, 0.68, 0.035, 0.7, 0.03, y, 0, m.chrome);
    }
    // 正面边框
    for (const z of [-0.41, 0.41]) {
      addBox(fridge, 0.045, 1.76, 0.045, 0.415, 0.9, z, m.creamDark);
    }
    addBox(fridge, 0.045, 0.045, 0.86, 0.415, 1.76, 0, m.creamDark);
    addBox(fridge, 0.045, 0.045, 0.86, 0.415, 0.05, 0, m.creamDark);
    addBox(fridge, 0.46, 0.045, 0.76, 0.03, 1.68, 0, m.ceramic);
    // 冰箱门
    this.fridgeDoor = new THREE.Group();
    this.fridgeDoor.position.set(0.44, 0, -0.43);
    this.fridgeDoor.rotation.y = this.fridgeAngle;
    fridge.add(this.fridgeDoor);
    addBox(this.fridgeDoor, 0.06, 1.72, 0.84, 0, 0.88, 0.42, m.cream);
    addBox(this.fridgeDoor, 0.07, 0.55, 0.68, 0.01, 1.33, 0.42, m.glassWarm, { castShadow: false });
    addBox(this.fridgeDoor, 0.07, 0.03, 0.7, 0.02, 1.02, 0.42, m.gold, { castShadow: false });
    addBox(this.fridgeDoor, 0.07, 0.72, 0.02, 0.02, 0.82, 0.25, m.gold, { castShadow: false });
    addBox(this.fridgeDoor, 0.07, 0.72, 0.02, 0.02, 0.82, 0.59, m.gold, { castShadow: false });
    addBox(this.fridgeDoor, 0.09, 0.05, 0.13, 0.07, 1.03, 0.67, m.chrome);
    addBox(this.fridgeDoor, 0.09, 0.05, 0.13, 0.07, 1.03, 0.17, m.chrome);
    // 冰箱内灯
    this.fridgeLight = new THREE.Mesh(
      new THREE.PlaneGeometry(0.35, 0.05),
      new THREE.MeshBasicMaterial({ color: 0xdcecff, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    this.fridgeLight.position.set(0.02, 1.58, 0.02);
    this.fridgeLight.rotation.x = Math.PI / 2;
    fridge.add(this.fridgeLight);
    this.fridgeLight.visible = this.fridgeOpen;
    // 冰箱上的小磁贴与便签
    addBox(this.fridgeDoor, 0.02, 0.13, 0.14, 0.05, 1.38, 0.54, m.fabricCream, { castShadow: false });
    addBox(this.fridgeDoor, 0.025, 0.06, 0.06, 0.06, 1.54, 0.3, m.red, { castShadow: false });
  }

  buildLightSwitch() {
    const group = new THREE.Group();
    group.position.set(BODY.halfWidth - 0.06, FLOOR_Y + 1.25, 0.55);
    group.rotation.y = -Math.PI / 2;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.24, 0.035), this.materials.ceramic);
    plate.castShadow = true;
    group.add(plate);
    const toggle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.1, 0.035), this.materials.gold);
    toggle.position.z = 0.025;
    group.add(toggle);
    this.group.add(group);
    return group;
  }

  buildPlant() {
    const pot = addCylinder(this.group, 0.14, 0.11, 0.25, 10, -0.6, FLOOR_Y + 0.13, 2.75, this.materials.woodLight);
    const plant = new THREE.Group();
    plant.position.set(0.92, FLOOR_Y + 0.26, 3.85);
    for (let i = 0; i < 7; i += 1) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.34, 5), this.materials.green);
      leaf.position.y = 0.18;
      leaf.rotation.set(0.2 + i * 0.05, i * 2.1, 0.5);
      plant.add(leaf);
    }
    this.group.add(plant);
  }

  addMug(x, y, z) {
    const mug = addCylinder(this.group, 0.07, 0.065, 0.16, 12, x, y, z, this.materials.mugRed);
    addCylinder(this.group, 0.055, 0.05, 0.15, 12, x, y + 0.01, z, this.materials.ceramic);
  }

  buildColliders() {
    const w = BODY.halfWidth;
    const l = BODY.halfLength;
    const cx = BODY.centerX;
    const cz = BODY.centerZ;
    const add = (minX, maxX, minZ, maxZ, minY, maxY, tag, enabled = true) => this.world.addCollider({
      type: 'box',
      minX: cx + minX, maxX: cx + maxX,
      minZ: cz + minZ, maxZ: cz + maxZ,
      minY, maxY, tag, enabled,
    });

    // 东侧外墙：门洞处断开
    add(w - 0.16, w + 0.04, -l, -0.8, FLOOR_Y, BODY.wallTop, 'rv-wall');
    add(w - 0.16, w + 0.04, 0.4, l, FLOOR_Y, BODY.wallTop, 'rv-wall');
    // 西侧、前后外墙
    add(-w - 0.04, -w + 0.16, -l, l, FLOOR_Y, BODY.wallTop, 'rv-wall');
    add(-w, w, -l - 0.1, -l + 0.1, FLOOR_Y, BODY.wallTop, 'rv-wall');
    add(-w, w, l - 0.1, l + 0.1, FLOOR_Y, BODY.wallTop, 'rv-wall');

    // 门洞碰撞（关门时启用）
    this.doorCollider = add(w - 0.2, w + 0.03, -0.8, 0.4, FLOOR_Y, FLOOR_Y + 1.98, 'rv-door', false);
    // 门槛：站上最上面一级台阶之前挡住，避免从地面直接钻进车底
    add(w - 0.12, w - 0.02, -0.82, 0.42, 0, FLOOR_Y - 0.15, 'rv-threshold');

    // 主要家具碰撞：留出中央走道，桌子作为视觉陈设不阻挡
    add(-1.4, -0.62, -0.42, 1.48, FLOOR_Y, FLOOR_Y + 1.35, 'rv-counter');
    add(-1.4, -0.55, -2.2, -1.1, FLOOR_Y, FLOOR_Y + 1.8, 'rv-fridge');
    add(-1.32, -0.83, -0.32, 0.4, FLOOR_Y, FLOOR_Y + 1.45, 'rv-stove');
    add(-0.75, 0.75, -2.95, -2.05, FLOOR_Y, FLOOR_Y + 1.1, 'rv-sofa');
    add(1.12, 1.92, -0.98, -0.12, FLOOR_Y, FLOOR_Y + 1.55, 'rv-armchair');
    add(1.7, 2.22, -1.65, -1.05, FLOOR_Y, FLOOR_Y + 1.25, 'rv-side-table');
    add(1.9, 2.3, 0.82, 2.28, FLOOR_Y, FLOOR_Y + 1.05, 'rv-sideboard');
    add(-0.18, 0.88, 0.78, 1.52, FLOOR_Y, FLOOR_Y + 0.55, 'rv-coffee-table');
    add(0.85, 1.45, 1.62, 2.18, FLOOR_Y, FLOOR_Y + 0.55, 'rv-pouf');

    // 台阶侧栏，防止从侧面爬进车里
    for (const z of [-0.88, 0.48]) {
      add(w, w + 1.45, z - 0.06, z + 0.06, 0, 1.5, 'rv-rail');
    }
  }

  buildDoorInteraction() {
    this.doorInteractable = {
      id: 'rv-door',
      object3D: this.doorGroup,
      range: 3.1,
      getPrompt: () => ({
        key: '左键',
        text: this.doorOpen ? '关上房车门' : '打开房车门',
        sub: this.doorOpen ? '把温暖留在里面' : '门口亮着一盏灯',
      }),
      primary: () => this.toggleDoor(),
      secondary: () => this.toggleDoor(),
    };
    this.world.addInteractable(this.doorInteractable);
  }

  toggleDoor() {
    this.doorOpen = !this.doorOpen;
    this.doorTarget = this.doorOpen ? -Math.PI * 0.52 : 0;
    if (this.doorCollider) this.doorCollider.enabled = !this.doorOpen;
    this.world.game.audio.playDoor();
    this.world.game.ui.showToast(this.doorOpen ? '车门打开了，暖气从里面漫出来。' : '车门关上了。');
  }

  buildFridgeItems(seed = this.fridgeSeed) {
    if (this.fridgeDoorInteractable) this.world.removeInteractable(this.fridgeDoorInteractable);
    // 如果从存档恢复时更换了种子，先拆除旧的食物
    if (this.fridgeItemObjects?.length) {
      for (const item of this.fridgeItemObjects) {
        if (item.interactable) this.world.removeInteractable(item.interactable);
        this.group.remove(item.group);
        item.group.traverse((child) => { if (child.isMesh) child.geometry?.dispose?.(); });
      }
    }
    this.fridgeItemObjects = [];
    const random = mulberry32(seed);
    const pool = [
      ['sausage', 3], ['marshmallow', 3], ['potato', 4], ['steak', 2],
      ['apple', 4], ['cocoa', 2], ['milk', 3], ['cheese', 2],
      ['butter', 2], ['bread', 2], ['tomato', 5], ['egg', 5],
      ['scallion', 3], ['onion', 3], ['carrot', 3], ['beef', 2],
      ['chicken', 2], ['pork', 2], ['tofu', 3], ['mushroom', 3],
      ['cabbage', 2], ['cookie', 2], ['rice', 1], ['noodles', 2],
    ];
    const rows = [
      { y: 0.62, z: -0.22 },
      { y: 1.02, z: -0.24 },
      { y: 1.43, z: -0.21 },
    ];
    let index = 0;
    for (const row of rows) {
      for (let c = 0; c < 5; c += 1) {
        if (random() < 0.08) continue;
        const entry = pool[Math.floor(random() * pool.length)];
        const id = entry[0];
        const group = new THREE.Group();
        group.position.set(-0.88, FLOOR_Y + row.y, -1.65 + row.z + c * 0.125);
        const mesh = createItemMesh(id, { scale: 0.52 });
        mesh.position.y = 0.025;
        mesh.rotation.y = random() * Math.PI;
        // 冰箱里的食物每个都有很多小零件，先按材质合一次，减少遮挡剔除失效时的绘制调用
        mergeStaticMeshes(mesh);
        group.add(mesh);
        const hitbox = new THREE.Mesh(
          new THREE.SphereGeometry(0.17, 8, 6),
          new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false }),
        );
        hitbox.position.y = 0.08;
        group.add(hitbox);
        this.group.add(group);
        const item = { id, index, group, visible: true, interactable: null };
        const interactable = {
          id: `fridge-item-${index}`,
          object3D: hitbox,
          range: 2.7,
          getPrompt: () => {
            if (!this.fridgeOpen) return null;
            return { key: '左键', text: `拿走${ITEMS[id].name}`, sub: '冰箱里有凉气冒出来' };
          },
          primary: () => this.takeFridgeItem(item),
          secondary: () => this.takeFridgeItem(item),
        };
        item.interactable = interactable;
        this.world.addInteractable(interactable);
        this.fridgeItemObjects.push(item);
        index += 1;
      }
    }

    // 冰箱门交互
    this.fridgeDoorInteractable = {
      id: 'fridge-door',
      object3D: this.fridgeDoor,
      range: 2.9,
      getPrompt: () => ({
        key: '左键',
        text: this.fridgeOpen ? '关上冰箱门' : '打开冰箱门',
        sub: this.fridgeOpen ? '冷气正在跑出来' : '里面有准备好的食物',
      }),
      primary: () => this.toggleFridge(),
      secondary: () => this.toggleFridge(),
    };
    this.world.addInteractable(this.fridgeDoorInteractable);
    if (this.fridgeTaken.size) {
      for (const item of this.fridgeItemObjects) {
        if (this.fridgeTaken.has(item.id + ':' + item.index)) {
          item.visible = false;
          item.group.visible = false;
          if (item.interactable) {
            this.world.removeInteractable(item.interactable);
            item.interactable = null;
          }
        }
      }
    }
  }

  toggleFridge() {
    this.fridgeOpen = !this.fridgeOpen;
    this.fridgeTarget = this.fridgeOpen ? Math.PI * 0.92 : 0;
    if (this.fridgeLight) this.fridgeLight.visible = this.fridgeOpen;
    this.world.game.audio.playFridge();
    this.world.game.ui.showToast(this.fridgeOpen ? '冰箱门打开了，冷气裹着食物的香气。' : '冰箱门关上了。');
  }

  takeFridgeItem(item) {
    if (!item.visible) return;
    if (!this.fridgeOpen) {
      this.world.game.ui.showToast('先打开冰箱门。');
      return;
    }
    const game = this.world.game;
    if (!game.inventory.hasSpaceFor(item.id, 1)) {
      game.ui.showToast('背包已经满了。');
      return;
    }
    const def = ITEMS[item.id];
    game.inventory.add(item.id, 1);
    game.audio.playPickup();
    game.ui.showToast(`拿走了${def.name}。`);
    item.visible = false;
    item.group.visible = false;
    this.fridgeTaken.add(item.id + ':' + item.index);
    if (item.interactable) {
      this.world.removeInteractable(item.interactable);
      item.interactable = null;
    }
  }

  buildInteriorInteractions() {
    // 灯光开关
    this.lightSwitchInteractable = {
      id: 'rv-lights',
      object3D: this.lightSwitch,
      range: 2.6,
      getPrompt: () => ({
        key: '左键',
        text: this.lightsOn ? '关掉房车里的灯' : '打开房车里的灯',
        sub: '暖黄色的顶灯',
      }),
      primary: () => this.toggleLights(),
      secondary: () => this.toggleLights(),
    };
    this.world.addInteractable(this.lightSwitchInteractable);

    // 收音机
    const radio = new THREE.Group();
    radio.position.set(-1.02, FLOOR_Y + 0.98, 1.28);
    radio.rotation.y = -0.1;
    addBox(radio, 0.34, 0.22, 0.22, 0, 0.11, 0, this.materials.wood);
    addBox(radio, 0.2, 0.13, 0.012, -0.04, 0.12, 0.115, this.materials.blackMetal, { castShadow: false });
    addBox(radio, 0.05, 0.05, 0.02, 0.11, 0.13, 0.12, this.materials.gold, { castShadow: false });
    addCylinder(radio, 0.006, 0.006, 0.25, 5, 0.17, 0.3, 0, this.materials.chrome, [0, 0, -0.22]);
    this.group.add(radio);
    this.radioGroup = radio;
    this.radioInteractable = {
      id: 'radio',
      object3D: radio,
      range: 2.5,
      getPrompt: () => ({
        key: '左键',
        text: this.radioOn ? '关掉收音机' : '打开收音机',
        sub: this.radioOn ? '轻轻的音乐-box' : '也许有一首圣诞歌',
      }),
      primary: () => {
        this.radioOn = !this.radioOn;
        this.world.game.audio.toggleRadio(this.radioOn);
        this.world.game.audio.playClick();
        this.world.game.ui.showToast(this.radioOn ? '收音机里响起一段很轻的旋律。' : '收音机关掉了，只剩雪声。');
      },
      secondary: () => {
        this.radioOn = !this.radioOn;
        this.world.game.audio.toggleRadio(this.radioOn);
        this.world.game.audio.playClick();
        this.world.game.ui.showToast(this.radioOn ? '收音机里响起一段很轻的旋律。' : '收音机关掉了，只剩雪声。');
      },
    };
    this.world.addInteractable(this.radioInteractable);

    // 曲奇罐
    const jar = new THREE.Group();
    jar.position.set(-1.03, FLOOR_Y + 0.98, 0.72);
    addCylinder(jar, 0.12, 0.1, 0.22, 12, 0, 0.11, 0, this.materials.ceramic);
    addCylinder(jar, 0.125, 0.125, 0.04, 12, 0, 0.24, 0, this.materials.gold);
    for (let i = 0; i < 3; i += 1) {
      const cookie = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.025, 12), this.materials.woodLight);
      cookie.position.set((this.random() - 0.5) * 0.04, 0.25 + i * 0.028, (this.random() - 0.5) * 0.04);
      cookie.rotation.z = 0.1;
      jar.add(cookie);
    }
    this.group.add(jar);
    this.jarGroup = jar;
    this.jarInteractable = {
      id: 'cookie-jar',
      object3D: jar,
      range: 2.4,
      getPrompt: () => ({
        key: '左键',
        text: this.cookieStock > 0 ? '拿一块姜饼曲奇' : '曲奇罐空了',
        sub: this.cookieStock > 0 ? `还剩 ${this.cookieStock} 块` : '只剩下一点姜饼香',
      }),
      primary: () => {
        if (this.cookieStock <= 0) return;
        if (!this.world.game.inventory.hasSpaceFor('cookie', 1)) {
          this.world.game.ui.showToast('背包已经满了。');
          return;
        }
        this.cookieStock -= 1;
        this.world.game.inventory.add('cookie', 1);
        this.world.game.audio.playPickup();
        this.world.game.ui.showToast('拿了一块姜饼曲奇。');
      },
      secondary: () => {
        if (this.cookieStock <= 0) return;
        if (!this.world.game.inventory.hasSpaceFor('cookie', 1)) {
          this.world.game.ui.showToast('背包已经满了。');
          return;
        }
        this.cookieStock -= 1;
        this.world.game.inventory.add('cookie', 1);
        this.world.game.audio.playPickup();
        this.world.game.ui.showToast('拿了一块姜饼曲奇。');
      },
    };
    this.world.addInteractable(this.jarInteractable);
  }

  toggleLights() {
    this.lightsOn = !this.lightsOn;
    this.interiorLights.forEach((light) => { light.visible = this.lightsOn; });
    if (this.fireLight) this.fireLight.visible = this.lightsOn;
    if (this.windowGlow) this.windowGlow.visible = this.lightsOn;
    this.world.game.audio.playClick();
    this.world.game.ui.showToast(this.lightsOn ? '房车里的灯亮了。' : '房车里的灯关了，窗外的雪更亮了。');
  }

  buildAwning() {
    const m = this.materials;
    const awning = new THREE.Group();
    awning.position.set(BODY.halfWidth + 0.65, 3.05, -0.15);
    awning.rotation.z = -0.13;
    this.group.add(awning);
    this.awning = awning;
    addBox(awning, 2.85, 0.05, 3.85, 0, 0, 0, m.red, { castShadow: true });
    addBox(awning, 2.85, 0.035, 0.18, 0, -0.02, 1.93, m.fabricCream, { castShadow: false });
    // 条纹
    for (let i = 0; i < 7; i += 1) {
      addBox(awning, 0.2, 0.012, 3.84, -1.25 + i * 0.45, 0.033, 0, m.fabricCream, { castShadow: false });
    }
    addBox(awning, 2.8, 0.03, 3.8, 0, 0.06, 0, m.snow, { castShadow: false });
    for (const z of [-1.6, 1.6]) {
      addCylinder(this.group, 0.032, 0.032, 3.0, 7, BODY.halfWidth + 2.0, 1.5, z, m.chrome);
      addBox(this.group, 0.12, 0.05, 0.12, BODY.halfWidth + 2.0, 0.05, z, m.blackMetal);
    }
    // 灯串
    const bulbGeo = new THREE.SphereGeometry(0.035, 7, 5);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffcf82, toneMapped: false });
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, 28);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < 28; i += 1) {
      const t = i / 27;
      const z = -1.85 + t * 3.7;
      const x = BODY.halfWidth + 2.3;
      const y = 3.0 - Math.sin(t * Math.PI) * 0.16;
      matrix.makeTranslation(x, y, z);
      bulbs.setMatrixAt(i, matrix);
    }
    bulbs.instanceMatrix.needsUpdate = true;
    this.group.add(bulbs);
    // 门外灯
    addBox(this.group, 0.16, 0.25, 0.14, BODY.halfWidth + 0.18, FLOOR_Y + 2.2, -1.05, m.blackMetal);
    addBox(this.group, 0.12, 0.1, 0.01, BODY.halfWidth + 0.27, FLOOR_Y + 2.17, -1.05, m.emitWarm, { castShadow: false });
    this.porchLight = new THREE.PointLight(0xffb66a, 4.2, 7.0, 2);
    this.porchLight.position.set(BODY.halfWidth + 0.5, FLOOR_Y + 2.1, -1.05);
    this.group.add(this.porchLight);
    // 雨棚下的暖光，让房车侧面在夜里也有层次
    this.awningLight = new THREE.PointLight(0xffb978, 0, 8.0, 2);
    this.awningLight.position.set(BODY.halfWidth + 1.25, 2.75, -0.2);
    this.awningLight.visible = false;
    this.group.add(this.awningLight);
    // 地垫
    addBox(this.group, 1.1, 0.035, 1.5, BODY.halfWidth + 1.9, 0.035, -0.2, m.fabricRed, { castShadow: false });
    this.buildSteps();
  }

  buildSteps() {
    const m = this.materials;
    const stepZ = -0.2;
    const stepWidth = 1.3;
    const steps = [
      { x: BODY.halfWidth + 1.18, w: 0.46, top: 0.35 },
      { x: BODY.halfWidth + 0.73, w: 0.46, top: 0.7 },
      { x: BODY.halfWidth + 0.25, w: 0.5, top: 1.05 },
    ];
    for (const step of steps) {
      addBox(this.group, step.w, step.top, stepWidth, step.x, step.top / 2, stepZ, m.wood);
      addBox(this.group, step.w + 0.04, 0.035, stepWidth + 0.04, step.x, step.top + 0.02, stepZ, m.snow, { castShadow: false });
      addBox(this.group, step.w + 0.02, 0.025, stepWidth + 0.02, step.x, step.top - 0.005, stepZ, m.woodLight, { castShadow: false });
    }
    // 台阶侧栏与扶手
    for (const z of [stepZ - stepWidth / 2 - 0.03, stepZ + stepWidth / 2 + 0.03]) {
      addBox(this.group, 1.48, 1.2, 0.05, BODY.halfWidth + 0.72, 0.6, z, m.wood);
      for (const x of [BODY.halfWidth + 0.16, BODY.halfWidth + 1.32]) {
        addBox(this.group, 0.055, 1.48, 0.055, x, 0.74, z, m.wood, { castShadow: false });
      }
      addBox(this.group, 1.34, 0.055, 0.06, BODY.halfWidth + 0.72, 1.46, z, m.wood, { castShadow: false });
    }
    // 门廊雪堆
    const drift = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 10, 6),
      m.snow,
    );
    drift.scale.set(1.3, 0.22, 0.9);
    drift.position.set(BODY.halfWidth + 0.65, 0.03, stepZ - 0.78);
    drift.receiveShadow = true;
    this.group.add(drift);
  }

  buildRoof() {
    const m = this.materials;
    const width = BODY.halfWidth * 2;
    const length = BODY.halfLength * 2;
    addBox(this.group, 1.1, 0.28, 0.9, -0.2, BODY.wallTop + 0.4, 0.4, m.creamDark);
    addBox(this.group, 0.8, 0.16, 0.6, -0.2, BODY.wallTop + 0.58, 0.4, m.snow, { castShadow: false });
    addBox(this.group, 1.7, 0.06, 0.06, 0, BODY.wallTop + 0.3, -2.1, m.chrome, { castShadow: false });
    addBox(this.group, 1.7, 0.06, 0.06, 0, BODY.wallTop + 0.3, 2.1, m.chrome, { castShadow: false });
    for (const z of [-2.7, 2.7]) {
      addBox(this.group, 0.9, 0.08, 0.5, 0, BODY.wallTop + 0.3, z, m.creamDark, { castShadow: false });
    }
    // 后梯
    for (const x of [-0.75, 0.75]) {
      addCylinder(this.group, 0.018, 0.018, 2.2, 6, x, BODY.wallTop - 0.9, length / 2 + 0.17, m.chrome);
    }
    for (let i = 0; i < 7; i += 1) {
      addBox(this.group, 1.6, 0.035, 0.04, 0, BODY.wallTop - 1.75 + i * 0.3, length / 2 + 0.17, m.chrome, { castShadow: false });
    }
    // 冰挂
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xb9dfe8,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.55,
    });
    for (let i = 0; i < 18; i += 1) {
      const z = -length / 2 + 0.5 + this.random() * (length - 1);
      const side = this.random() > 0.5 ? 1 : -1;
      const ice = new THREE.Mesh(new THREE.ConeGeometry(0.03 + this.random() * 0.03, 0.2 + this.random() * 0.45, 5), iceMat);
      ice.position.set(side * (width / 2 + 0.02), BODY.wallTop - 0.02 - ice.geometry.parameters.height / 2, z);
      ice.rotation.x = Math.PI;
      ice.castShadow = false;
      this.group.add(ice);
    }
  }

  buildExteriorDetails() {
    // 遮阳棚上的雪/冰挂已经处理；房车尾部小铭牌
    const plaqueMat = this.materials.gold;
    addBox(this.group, 0.6, 0.16, 0.02, 0, 1.55, BODY.halfLength + 0.08, plaqueMat, { castShadow: false });
    // 小邮箱/信箱
    const box = addBox(this.group, 0.42, 0.3, 0.3, BODY.halfWidth + 0.5, 1.65, 3.4, this.materials.wood);
    addBox(this.group, 0.28, 0.22, 0.02, BODY.halfWidth + 0.72, 1.66, 3.4, this.materials.fabricCream, { castShadow: false });
    // 柴火筐
    const basket = new THREE.Group();
    basket.position.set(BODY.halfWidth + 0.65, 0, 5.0);
    const wickerMat = this.materials.woodLight;
    addCylinder(basket, 0.34, 0.28, 0.42, 12, 0, 0.21, 0, wickerMat);
    for (let i = 0; i < 5; i += 1) {
      const log = addCylinder(basket, 0.045, 0.055, 0.5, 6, (i - 2) * 0.08, 0.48, 0, this.materials.bark, [0.2, 0, Math.PI / 2]);
      log.rotation.z = Math.PI / 2 + (i - 2) * 0.12;
    }
    this.group.add(basket);
    // 户外小椅
    const chair = new THREE.Group();
    chair.position.set(BODY.halfWidth + 2.2, 0, 5.7);
    chair.rotation.y = -0.7;
    addBox(chair, 0.55, 0.06, 0.55, 0, 0.48, 0, this.materials.wood);
    addBox(chair, 0.55, 0.55, 0.06, 0, 0.75, 0.26, this.materials.wood);
    for (const x of [-0.23, 0.23]) {
      for (const z of [-0.23, 0.23]) {
        addBox(chair, 0.035, 0.48, 0.035, x, 0.24, z, this.materials.wood, { castShadow: false });
      }
    }
    this.group.add(chair);
    // 椅背毯子
    addBox(chair, 0.45, 0.3, 0.05, 0, 0.62, 0.22, this.materials.fabricRed, { castShadow: false });
  }

  addItemLights() {
    // 车身内外的暖光已经由点光源和自发光材质提供
  }

  update(dt) {
    this.doorAngle = damp(this.doorAngle, this.doorTarget, 9, dt);
    this.doorGroup.rotation.y = this.doorAngle;
    this.fridgeAngle = damp(this.fridgeAngle, this.fridgeTarget, 8, dt);
    this.fridgeDoor.rotation.y = this.fridgeAngle;
    if (this.fridgeLight) this.fridgeLight.visible = this.fridgeOpen;
    if (this.porchLight) {
      this.porchLight.intensity = 4.2 + Math.sin(performance.now() * 0.0017) * 0.35;
    }
    if (this.awningLight) {
      this.awningLight.intensity = 4.6 + Math.sin(performance.now() * 0.0011) * 0.25;
    }
    if (this.fireLight) {
      this.fireLight.intensity = this.lightsOn ? 2.8 + Math.sin(performance.now() * 0.005) * 0.5 : 0;
    }
    if (this.windowGlow) {
      this.windowGlow.intensity = this.lightsOn ? 2.0 + Math.sin(performance.now() * 0.0012) * 0.2 : 0;
    }
    this.upperDeck?.update(dt);
    this.kitchen?.update(dt);
  }

  serialize() {
    return {
      doorOpen: this.doorOpen,
      fridgeOpen: this.fridgeOpen,
      lightsOn: this.lightsOn,
      radioOn: this.radioOn,
      cookieStock: this.cookieStock,
      fridgeSeed: this.fridgeSeed,
      fridgeTaken: [...this.fridgeTaken],
      upper: this.upperDeck?.serialize?.() || null,
      kitchen: this.kitchen?.serialize?.() || null,
    };
  }

  restore(data) {
    if (!data) return;
    this.doorOpen = data.doorOpen !== false;
    this.doorTarget = this.doorOpen ? -Math.PI * 0.52 : 0;
    this.doorAngle = this.doorTarget;
    this.doorGroup.rotation.y = this.doorAngle;
    if (this.doorCollider) this.doorCollider.enabled = !this.doorOpen;
    this.fridgeOpen = Boolean(data.fridgeOpen);
    this.fridgeTarget = this.fridgeOpen ? Math.PI * 0.92 : 0;
    this.fridgeAngle = this.fridgeTarget;
    this.fridgeDoor.rotation.y = this.fridgeAngle;
    this.lightsOn = data.lightsOn !== false;
    this.interiorLights.forEach((light) => { light.visible = this.lightsOn; });
    if (this.fireLight) this.fireLight.visible = this.lightsOn;
    if (this.windowGlow) this.windowGlow.visible = this.lightsOn;
    this.radioOn = Boolean(data.radioOn);
    this.cookieStock = Number(data.cookieStock) || 0;
    this.fridgeTaken = new Set(Array.isArray(data.fridgeTaken) ? data.fridgeTaken : []);
    this.fridgeSeed = Number.isFinite(data.fridgeSeed) ? data.fridgeSeed : this.fridgeSeed;
    this.buildFridgeItems(this.fridgeSeed);
    if (data.upper) this.upperDeck?.restore?.(data.upper);
    if (data.kitchen) this.kitchen?.restore?.(data.kitchen);
    this.world.game.audio.toggleRadio(this.radioOn);
  }
}
