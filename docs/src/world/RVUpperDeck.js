import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeCanvasTexture, makeFabricTexture, makeSoftCircleTexture, mulberry32, clamp, damp } from '../utils.js';
import { RV_BODY, RV_STAIR, RV_INNER, RV_STAIR_WELL_FRONT } from './rvConfig.js';

function mat(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.8,
    metalness: options.metalness ?? 0,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    map: options.map || null,
  });
}

function box(parent, w, h, d, x, y, z, material, options = {}) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, options.radius ?? 0.012), material);
  mesh.position.set(x, y, z);
  if (options.rotation) mesh.rotation.set(...options.rotation);
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent, rt, rb, h, seg, x, y, z, material, rotation = null, shadows = true) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  mesh.position.set(x, y, z);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  parent.add(mesh);
  return mesh;
}

function screenTexture(mode = 'tv') {
  return makeCanvasTexture(512, 288, (ctx, w, h) => {
    if (mode === 'tv') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#172c3b');
      grad.addColorStop(0.6, '#274450');
      grad.addColorStop(1, '#0d1b22');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      // 画面里是在雪地里燃烧的一小团篝火
      ctx.fillStyle = '#dfe9e9';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.82, w * 0.55, h * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 14; i += 1) {
        ctx.strokeStyle = '#334f4d';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.random() * w, 0);
        ctx.lineTo(Math.random() * w, h * 0.6);
        ctx.stroke();
      }
      const glow = ctx.createRadialGradient(w * 0.5, h * 0.7, 0, w * 0.5, h * 0.7, w * 0.16);
      glow.addColorStop(0, 'rgba(255,179,80,0.95)');
      glow.addColorStop(1, 'rgba(255,120,30,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffd08a';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.64, 22, 45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(231,240,237,0.8)';
      ctx.font = '19px Georgia';
      ctx.textAlign = 'center';
      ctx.fillText('PINE & SNOW  ·  圣诞频道', w / 2, 38);
    } else {
      ctx.fillStyle = '#10211b';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#385a4c';
      ctx.lineWidth = 5;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#c3ddc7';
      ctx.font = 'bold 25px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('松雪营地 · ROOFTOP', 28, 46);
      ctx.font = '17px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#82a68d';
      ctx.fillText('今晚外面 -12°C', 28, 80);
      const items = ['> 查看篝火', '> 播放背景音乐', '> 给猫留一条小鱼', '> 写一封没有地址的信'];
      items.forEach((item, index) => {
        ctx.fillStyle = index === 1 ? '#f2d38d' : '#6c9581';
        ctx.font = '17px "Microsoft YaHei", sans-serif';
        ctx.fillText(item, 32, 130 + index * 30);
      });
      ctx.strokeStyle = '#547b65';
      ctx.beginPath();
      ctx.moveTo(22, 105);
      ctx.lineTo(w - 22, 105);
      ctx.stroke();
      ctx.fillStyle = '#f0b45c';
      ctx.font = '14px "Microsoft YaHei", sans-serif';
      ctx.fillText('雪夜桌面 v2.4', w - 190, h - 24);
    }
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}

export class RVUpperDeck {
  constructor(rv) {
    this.rv = rv;
    this.world = rv.world;
    this.group = rv.group;
    this.m = rv.materials;
    this.time = 0;
    this.tvOn = false;
    this.computerOn = false;
    this.acOn = false;
    this.wardrobeOpen = false;
    this.bathroomDoorOpen = false;
    this.showerOn = false;
    this.sinkOn = false;
    this.hatchOpen = false;
    this.toiletUsed = false;
    this.lightOn = true;
    this.upperLights = [];
    this.doorAnimation = 0;
    this.wardrobeAnimation = 0;
    this.showerDrops = [];
    this.dynamicExclusions = [];
    this.build();
    this.buildInteractions();
    this.buildColliders();
    this.buildStairTeleport();
  }

  buildStairTeleport() {
    const S = RV_STAIR;
    const world = this.world;
    const game = this.world.game;
    const makeSensor = (id, x, y, z, top) => {
      const sensor = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.8, 0.85), new THREE.MeshBasicMaterial({ visible: false }));
      sensor.position.set(x, y, z);
      this.group.add(sensor);
      this.dynamicExclusions.push(sensor);
      world.addInteractable({
        id,
        object3D: sensor,
        range: 2.8,
        getPrompt: () => {
          if (game.player.pose !== 'stand') return null;
          if (top && game.player.position.y < 2.0) return null;
          if (!top && game.player.position.y > 2.2) return null;
          return top
            ? { key: '左键', text: '沿楼梯下到一楼', sub: '也可以直接走下去' }
            : { key: '左键', text: '沿楼梯上二楼', sub: '楼梯就在车尾，按 W 也可以一级级走上去' };
        },
        primary: () => {
          const target = top
            ? this.worldPoint(0.05, RV_BODY.floor + 0.03, S.startZ - 0.35)
            : this.worldPoint(0.65, RV_BODY.upperFloor + 0.03, S.endZ - 0.45);
          game.player.position.copy(target);
          game.player.grounded = true;
          game.player.vy = 0;
          if (!top) {
            // 上到二楼后朝向卧室，楼梯出口就在右手边�
            game.player.yaw = 0;
            game.player.pitch = -0.02;
          }
          game.player.updateCamera(1, true);
          game.audio.playSoftClick(0.02);
          game.ui.showToast(top ? '下到一楼，厨房的暖光就在前面。' : '上到二楼。卧室、浴室和车顶天窗都在这一层。', 2600);
        },
      });
    };
    // 底层传感器放在楼梯入口前，不放在台阶�
    makeSensor('rv-stairs-up', -0.8, RV_BODY.floor + 0.62, S.startZ - 0.55, false);
    makeSensor('rv-stairs-down', -0.8, RV_BODY.upperFloor + 0.62, S.endZ - 0.6, true);
    // 楼梯口的小木牌：让玩家一眼看到二楼入�
    const px = -0.05;
    const pz = S.startZ - 0.7;
    box(this.group, 0.62, 0.3, 0.035, px, 2.02, pz, this.m.wood, { castShadow: false });
    box(this.group, 0.025, 1.0, 0.025, px - 0.18, 1.52, pz, this.m.chrome, { castShadow: false });
    const signTexture = makeCanvasTexture(384, 180, (ctx, w, h) => {
      ctx.fillStyle = '#3d2b1d';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d8b76b';
      ctx.lineWidth = 6;
      ctx.strokeRect(9, 9, w - 18, h - 18);
      ctx.fillStyle = '#f0d69a';
      ctx.textAlign = 'center';
      ctx.font = 'bold 48px "Microsoft YaHei", sans-serif';
      ctx.fillText('二  楼', w / 2, h * 0.45);
      ctx.font = '28px "Microsoft YaHei", sans-serif';
      ctx.fillText('↑  STAIRS', w / 2, h * 0.76);
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.25),
      new THREE.MeshBasicMaterial({ map: signTexture, toneMapped: false }),
    );
    signFace.position.set(px, 2.02, pz - 0.02);
    signFace.rotation.y = Math.PI;
    this.group.add(signFace);
    // 二楼楼梯口：告诉玩家出口在右手边，避免顶着车尾墙以为没路
    const topTexture = makeCanvasTexture(512, 150, (ctx, w, h) => {
      ctx.fillStyle = '#3d2b1d';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d8b76b';
      ctx.lineWidth = 5;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#f0d69a';
      ctx.textAlign = 'center';
      ctx.font = 'bold 38px "Microsoft YaHei", sans-serif';
      ctx.fillText('← 卧室 · 浴室', w / 2, h * 0.58);
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
    const topSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 0.34),
      new THREE.MeshBasicMaterial({ map: topTexture, side: THREE.DoubleSide, toneMapped: false }),
    );
    topSign.position.set(-0.7, 4.45, S.endZ + 0.72);
    topSign.rotation.y = Math.PI;
    this.group.add(topSign);
    // 楼梯尽头有一扇暖色后窗，避免上楼时一直盯着一整面空墙。
    const rearWindow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 0.82),
      new THREE.MeshStandardMaterial({
        color: 0x6a8792,
        emissive: 0x1a2e36,
        emissiveIntensity: 0.5,
        roughness: 0.18,
        metalness: 0.1,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      }),
    );
    rearWindow.position.set(-0.7, 5.2, RV_BODY.halfLength - 0.16);
    rearWindow.rotation.y = Math.PI;
    this.group.add(rearWindow);
    for (const y of [4.76, 5.64]) {
      box(this.group, 1.7, 0.05, 0.06, -0.7, y, RV_BODY.halfLength - 0.2, this.m.gold, { castShadow: false });
    }
    for (const x of [-1.55, 0.15]) {
      box(this.group, 0.05, 0.9, 0.06, x, 5.2, RV_BODY.halfLength - 0.2, this.m.gold, { castShadow: false });
    }
    const moonGlow = new THREE.Mesh(
      new THREE.CircleGeometry(0.12, 16),
      new THREE.MeshBasicMaterial({ color: 0xd8edf4, toneMapped: false }),
    );
    moonGlow.position.set(-0.45, 5.25, RV_BODY.halfLength - 0.19);
    moonGlow.rotation.y = Math.PI;
    this.group.add(moonGlow);
  }

  worldPoint(x, y, z) {
    return new THREE.Vector3(this.rv.world.positions.rv.x + x, y, this.rv.world.positions.rv.z + z);
  }

  build() {
    this.buildStructure();
    this.buildStairs();
    this.buildBedroom();
    this.buildBathroom();
    this.buildRoof();
    this.buildLighting();
  }

  buildStructure() {
    const m = this.m;
    const U = RV_BODY;
    const length = U.halfLength * 2;
    const width = U.halfWidth * 2;
    const floorMat = new THREE.MeshStandardMaterial({ map: makeFabricTexture('#4b3b30'), color: 0xb49a7a, roughness: 0.96 });
    const upperWall = new THREE.MeshStandardMaterial({ color: 0xc8b898, roughness: 0.9, side: THREE.DoubleSide });
    const upperWallOuter = new THREE.MeshStandardMaterial({ color: 0xd5c5aa, roughness: 0.78 });
    const upperCeiling = new THREE.MeshStandardMaterial({ color: 0xd4c9b5, roughness: 0.93 });
    const trim = this.m.gold;
    const darkTrim = this.m.red;

    // 一楼天花板与二楼地板：只在楼梯井周围铺�
    const S = RV_STAIR;
    const innerXMin = -U.halfWidth + 0.17;
    const innerXMax = U.halfWidth - 0.17;
    const innerZMin = -U.halfLength + 0.18;
    const innerZMax = U.halfLength - 0.18;
    const holeXMin = S.xMin - 0.08;
    const holeXMax = S.xMax + 0.08;
    const holeZMin = RV_STAIR_WELL_FRONT;
    const holeZMax = S.endZ + 0.08;
    // 楼梯上空再向东挖开一块（在浴室之后），形成 L 形大开井：
    // 上楼时头顶和侧面都不会被二楼地板切到视线。
    const stairOpenXMax = 0.6;
    const stairOpenZMin = 4.35;
    const addDeckPanels = (y, thickness, material) => {
      const panel = (x0, x1, z0, z1) => {
        if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
        box(this.group, x1 - x0, thickness, z1 - z0, (x0 + x1) / 2, y, (z0 + z1) / 2, material);
      };
      // 西侧长条 / 东侧长条
      panel(innerXMin, holeXMin, innerZMin, innerZMax);
      panel(stairOpenXMax, innerXMax, innerZMin, innerZMax);
      // 楼梯井前方
      panel(holeXMin, holeXMax, innerZMin, holeZMin);
      panel(holeXMax, stairOpenXMax, innerZMin, stairOpenZMin);
      // 楼梯井后方，保留一条可以走上二楼地板的尾端过道
      panel(holeXMin, stairOpenXMax, holeZMax, innerZMax);
    };
    addDeckPanels(U.ceiling, 0.06, upperCeiling);
    addDeckPanels(U.upperFloor - 0.08, 0.16, floorMat);

    // 楼梯井上方的天窗：让仰头时看到夜空，而不是一整块“二楼地板”/顶板。
    const skyTexture = makeCanvasTexture(512, 512, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#071421');
      grad.addColorStop(0.55, '#0e2633');
      grad.addColorStop(1, '#1d3a44');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      const random = mulberry32(2468);
      for (let i = 0; i < 160; i += 1) {
        ctx.fillStyle = `rgba(235,246,255,${0.25 + random() * 0.7})`;
        ctx.beginPath();
        ctx.arc(random() * w, random() * h, 0.6 + random() * 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      // 一弯冷月
      ctx.fillStyle = '#f5f0d8';
      ctx.beginPath();
      ctx.arc(w * 0.76, h * 0.26, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0b1f2b';
      ctx.beginPath();
      ctx.arc(w * 0.795, h * 0.235, 32, 0, Math.PI * 2);
      ctx.fill();
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
    const stairSkylight = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 4.1),
      new THREE.MeshBasicMaterial({ map: skyTexture, side: THREE.DoubleSide, toneMapped: false }),
    );
    stairSkylight.rotation.x = Math.PI / 2;
    stairSkylight.position.set(-0.92, U.upperCeiling - 0.1, 4.6);
    stairSkylight.name = 'StairSkylight';
    this.group.add(stairSkylight);
    for (const x of [-2.0, 0.16]) {
      box(this.group, 0.08, 0.08, 4.18, x, U.upperCeiling - 0.09, 4.6, this.m.wood);
    }
    for (const z of [2.55, 6.65]) {
      box(this.group, 2.24, 0.08, 0.08, -0.92, U.upperCeiling - 0.09, z, this.m.wood);
    }

    // 二楼侧墙和前后墙
    const wallBottom = U.wallTop - 0.02;
    const wallHeight = U.upperWallTop - wallBottom;
    const wallCenter = (U.wallTop + U.upperWallTop) / 2;
    box(this.group, 0.13, wallHeight, length + 0.1, U.halfWidth - 0.02, wallCenter, 0, upperWallOuter);
    box(this.group, 0.13, wallHeight, length + 0.1, -U.halfWidth + 0.02, wallCenter, 0, upperWallOuter);
    box(this.group, width, wallHeight, 0.14, 0, wallCenter, -U.halfLength + 0.04, upperWallOuter);
    box(this.group, width, wallHeight, 0.14, 0, wallCenter, U.halfLength - 0.04, upperWallOuter);
    // 内衬
    box(this.group, 0.055, wallHeight - 0.1, length + 0.02, U.halfWidth - 0.10, wallCenter, 0, upperWall);
    box(this.group, 0.055, wallHeight - 0.1, length + 0.02, -U.halfWidth + 0.10, wallCenter, 0, upperWall);
    box(this.group, width - 0.1, wallHeight - 0.1, 0.05, 0, wallCenter, -U.halfLength + 0.13, upperWall);
    box(this.group, width - 0.1, wallHeight - 0.1, 0.05, 0, wallCenter, U.halfLength - 0.13, upperWall);

    // 外观腰线和顶�
    for (const side of [-1, 1]) {
      box(this.group, 0.04, 0.1, length + 0.02, side * (U.halfWidth + 0.025), 3.45, 0, darkTrim, { castShadow: false });
      box(this.group, 0.035, 0.04, length + 0.02, side * (U.halfWidth + 0.03), 3.63, 0, trim, { castShadow: false });
      box(this.group, 0.035, 0.08, length + 0.02, side * (U.halfWidth + 0.025), 5.88, 0, darkTrim, { castShadow: false });
      // 上层车窗（外玻璃 + 内侧暖光�
      for (const z of [-3.45, -1.55, 0.35, 2.25]) {
        const lit = z === -1.55 || z === 2.25;
        const glass = new THREE.Mesh(
          new THREE.PlaneGeometry(1.15, 0.82),
          new THREE.MeshStandardMaterial({
            color: lit ? 0x927556 : 0x6f9297,
            roughness: 0.16,
            metalness: 0.2,
            transparent: true,
            opacity: lit ? 0.62 : 0.4,
            emissive: 0xffc17a,
            emissiveIntensity: lit ? 0.65 : 0.16,
            side: THREE.DoubleSide,
          }),
        );
        glass.position.set(side * (U.halfWidth + 0.045), 4.72, z);
        glass.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        this.group.add(glass);
        const frame = this.m.gold;
        box(this.group, 0.04, 0.05, 1.3, side * (U.halfWidth + 0.05), 5.17, z, frame, { castShadow: false });
        box(this.group, 0.04, 0.05, 1.3, side * (U.halfWidth + 0.05), 4.27, z, frame, { castShadow: false });
        box(this.group, 0.04, 0.94, 0.045, side * (U.halfWidth + 0.05), 4.72, z - 0.64, frame, { castShadow: false });
        box(this.group, 0.04, 0.94, 0.045, side * (U.halfWidth + 0.05), 4.72, z + 0.64, frame, { castShadow: false });
        // 室内窗台和懒人窗�
        box(this.group, 0.12, 0.04, 1.3, side * (U.halfWidth - 0.14), 4.26, z, this.m.wood, { castShadow: false });
      }
      // 上层外墙的雪�
      box(this.group, 0.16, 0.05, length + 0.15, side * (U.halfWidth + 0.06), 5.98, 0, this.m.snow, { castShadow: false });
    }
    // 前后上层�
    box(this.group, width * 0.68, 0.9, 0.035, 0, 4.72, -U.halfLength - 0.01, this.m.glassWarm, { castShadow: false });
    box(this.group, width * 0.68, 0.9, 0.035, 0, 4.72, U.halfLength + 0.01, this.m.glassWarm, { castShadow: false });
    box(this.group, width * 0.7, 0.06, 0.04, 0, 5.18, -U.halfLength - 0.02, trim, { castShadow: false });
    box(this.group, width * 0.7, 0.06, 0.04, 0, 5.18, U.halfLength + 0.02, trim, { castShadow: false });

    // 二楼天花�
    box(this.group, width - 0.1, 0.1, length - 0.12, 0, U.upperCeiling, 0, upperCeiling);
    // 上层顶部外壳和雪
    box(this.group, width + 0.16, 0.18, length + 0.08, 0, 6.09, 0, this.m.cream);
    box(this.group, width + 0.2, 0.07, length + 0.12, 0, 6.2, 0, this.m.snow, { castShadow: false });
    // 二楼小阳台的栏杆在地面外�
    box(this.group, width + 0.2, 0.05, 0.08, 0, 6.27, -U.halfLength - 0.02, trim, { castShadow: false });
    // 二楼基座腰线
    // 上层基座腰线也必须给楼梯井让位，不能横跨开井。
    const trimWellXMin = S.xMin - 0.08;
    const trimWellXMax = 0.6;
    const trimWellZMin = RV_STAIR_WELL_FRONT;
    const trimWellZMax = S.endZ + 0.08;
    const trimX0 = -width / 2 - 0.02;
    const trimX1 = width / 2 + 0.02;
    const trimZ0 = -length / 2 - 0.05;
    const trimZ1 = length / 2 + 0.05;
    const trimPanel = (x0, x1, z0, z1) => {
      if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
      box(this.group, x1 - x0, 0.09, z1 - z0, (x0 + x1) / 2, U.upperFloor - 0.02, (z0 + z1) / 2, darkTrim, { castShadow: false });
    };
    trimPanel(trimX0, trimWellXMin, trimZ0, trimZ1);
    trimPanel(trimWellXMax, trimX1, trimZ0, trimZ1);
    trimPanel(trimWellXMin, trimWellXMax, trimZ0, trimWellZMin);
    trimPanel(trimWellXMin, trimWellXMax, trimWellZMax, trimZ1);
  }

  buildStairs() {
    const S = RV_STAIR;
    const stepCount = S.steps;
    const run = (S.endZ - S.startZ) / stepCount;
    const rise = (S.endY - S.startY) / stepCount;
    const width = S.xMax - S.xMin;
    const wood = this.m.wood;
    const tread = this.m.woodLight;
    for (let i = 0; i < stepCount; i += 1) {
      const top = S.startY + (i + 1) * rise;
      const z = S.startZ + (i + 0.5) * run;
      box(this.group, width, 0.055, run + 0.035, (S.xMin + S.xMax) / 2, top - 0.028, z, tread);
      box(this.group, width, top - S.startY, 0.05, (S.xMin + S.xMax) / 2, (top + S.startY) / 2 - 0.02, z + run / 2, wood);
      // 发光台阶边，夜里也能看清上楼的方�
      box(this.group, width - 0.08, 0.012, 0.025, (S.xMin + S.xMax) / 2, top - 0.005, z - run / 2 + 0.02, this.m.emitWarm, { castShadow: false });
    }
    // 楼梯侧面的斜�
    const stringer = box(this.group, 0.07, 0.17, Math.hypot(S.endZ - S.startZ, S.endY - S.startY), S.xMax - 0.02, (S.startY + S.endY) / 2, (S.startZ + S.endZ) / 2, wood, { castShadow: false });
    stringer.rotation.x = -Math.atan2(S.endY - S.startY, S.endZ - S.startZ);
    // 扶手
    for (const z of [S.startZ + 0.15, (S.startZ + S.endZ) / 2, S.endZ - 0.2]) {
      cylinder(this.group, 0.025, 0.03, 1.05, 6, S.xMax + 0.06, S.startY + 0.55 + ((z - S.startZ) / (S.endZ - S.startZ)) * (S.endY - S.startY), z, wood, null, false);
    }
    const runLength = S.endZ - S.startZ;
    const railLength = Math.hypot(runLength, S.endY - S.startY);
    const rail = cylinder(this.group, 0.025, 0.025, railLength, 6, S.xMax + 0.06, (S.startY + S.endY) / 2 + 0.55, (S.startZ + S.endZ) / 2, wood, null, false);
    rail.rotation.x = Math.PI / 2;
    rail.rotation.z = Math.atan2(S.endY - S.startY, runLength);
    // 楼梯井上层的护栏，留出靠近车尾出口的一�
    box(this.group, S.xMax - S.xMin, 0.05, 0.06, (S.xMin + S.xMax) / 2, 4.48, S.startZ + 0.02, this.m.gold, { castShadow: false });
    box(this.group, 0.05, 0.05, runLength - 0.8, S.xMax + 0.03, 4.48, S.startZ + (runLength - 0.8) / 2, this.m.gold, { castShadow: false });
    for (const z of [S.startZ, S.startZ + (runLength - 0.8) * 0.55, S.endZ - 0.8]) {
      cylinder(this.group, 0.018, 0.018, 1.0, 6, S.xMax + 0.03, 3.98, z, this.m.gold, null, false);
    }
    // 扩大开口东侧的护栏，尾端留出 0.9m 宽的二楼出口
    box(this.group, 0.05, 0.05, 2.0, 0.6, 4.48, 5.35, this.m.gold, { castShadow: false });
    for (const z of [4.4, 5.35, 6.3]) {
      cylinder(this.group, 0.018, 0.018, 1.0, 6, 0.6, 3.98, z, this.m.gold, null, false);
    }
    box(this.group, 0.76, 0.05, 0.06, 0.22, 4.48, 4.35, this.m.gold, { castShadow: false });
    for (const x of [-0.12, 0.22, 0.56]) {
      cylinder(this.group, 0.018, 0.018, 1.0, 6, x, 3.98, 4.35, this.m.gold, null, false);
    }
    // 楼梯脚下前方的开井护栏
    box(this.group, 2.05, 0.05, 0.06, -1.18, 4.48, RV_STAIR_WELL_FRONT, this.m.gold, { castShadow: false });
    for (const x of [-2.15, -1.2, -0.25]) {
      cylinder(this.group, 0.018, 0.018, 1.0, 6, x, 3.98, RV_STAIR_WELL_FRONT, this.m.gold, null, false);
    }
    // 楼梯口的小地�
    box(this.group, 1.1, 0.02, 0.75, -0.9, RV_BODY.upperFloor + 0.02, S.endZ - 0.45, this.m.fabricRed, { castShadow: false });
    // 楼梯下的小储物龛
    box(this.group, 0.72, 0.85, 0.7, -0.86, RV_BODY.floor + 0.43, S.startZ - 1.3, this.m.cabinet);
    box(this.group, 0.68, 0.04, 0.04, -0.86, RV_BODY.floor + 0.85, S.startZ - 1.6, this.m.chrome, { castShadow: false });
  }

  buildBedroom() {
    const U = RV_BODY;
    const m = this.m;
    // �
    this.bed = new THREE.Group();
    // 卧室整体前移，把中段让给书桌和通道，后段留给浴室、楼梯和开阔的尾部。
    this.bed.position.set(0, U.upperFloor, -5.2);
    this.group.add(this.bed);
    box(this.bed, 1.78, 0.26, 2.1, 0, 0.18, 0, m.wood);
    box(this.bed, 1.7, 0.25, 2.0, 0, 0.38, 0, m.mattress);
    box(this.bed, 1.68, 0.1, 1.9, 0, 0.52, 0, m.fabricRed);
    box(this.bed, 1.68, 0.11, 0.66, 0, 0.56, -0.72, m.fabricCream);
    box(this.bed, 0.66, 0.16, 0.38, -0.38, 0.68, -0.88, m.fabricCream, { rotation: [0.06, 0, 0] });
    box(this.bed, 0.66, 0.16, 0.38, 0.38, 0.68, -0.88, m.fabricCream, { rotation: [0.06, 0, 0] });
    box(this.bed, 1.9, 0.75, 0.12, 0, 0.45, -1.08, m.wood);
    // 一条浅色床尾毯，打破大面积暗红�
    box(this.bed, 1.7, 0.035, 0.62, 0, 0.59, 0.5, m.fabricCream);
    box(this.bed, 1.72, 0.012, 0.05, 0, 0.61, 0.2, m.gold, { castShadow: false });
    // 床头�
    for (const side of [-1, 1]) {
      box(this.group, 0.42, 0.52, 0.42, side * 1.05, U.upperFloor + 0.28, -6.1, m.cabinet);
      box(this.group, 0.32, 0.04, 0.32, side * 1.05, U.upperFloor + 0.57, -6.1, m.counter);
      const lamp = new THREE.Group();
      lamp.position.set(side * 1.05, U.upperFloor + 0.62, -6.1);
      cylinder(lamp, 0.08, 0.11, 0.07, 8, 0, 0.03, 0, m.gold);
      cylinder(lamp, 0.025, 0.025, 0.22, 6, 0, 0.14, 0, m.chrome);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.22, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xe8d6b2, roughness: 0.8, emissive: 0xffc57e, emissiveIntensity: 0.45, side: THREE.DoubleSide }));
      shade.position.y = 0.3;
      lamp.add(shade);
      this.group.add(lamp);
    }
    // 衣柜
    this.wardrobe = new THREE.Group();
    this.wardrobe.position.set(U.halfWidth - 0.3, U.upperFloor, -3.7);
    this.group.add(this.wardrobe);
    box(this.wardrobe, 0.45, 2.0, 1.65, 0, 1.0, 0, m.cabinet);
    for (const z of [-0.42, 0.42]) {
      const door = box(this.wardrobe, 0.04, 1.86, 0.8, 0.22, 1.0, z, m.cabinetGreen);
      door.userData.hinge = z;
    }
    box(this.wardrobe, 0.12, 0.04, 1.5, 0.28, 1.95, 0, m.gold, { castShadow: false });
    // 电视�
    this.tvGroup = new THREE.Group();
    this.tvGroup.position.set(U.halfWidth - 0.17, U.upperFloor + 1.35, -5.2);
    this.group.add(this.tvGroup);
    box(this.tvGroup, 0.12, 0.9, 1.35, 0, 0, 0, m.blackMetal);
    this.tvScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.72),
      new THREE.MeshBasicMaterial({ map: screenTexture('tv'), color: 0x444444, toneMapped: false }),
    );
    this.tvScreen.rotation.y = -Math.PI / 2;
    this.tvScreen.position.set(-0.07, 0, 0);
    this.tvGroup.add(this.tvScreen);
    this.tvGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.03, 5, 12), m.gold));
    // 电视下面的矮�
    box(this.group, 0.42, 0.55, 1.65, U.halfWidth - 0.35, U.upperFloor + 0.28, -5.2, m.cabinet);
    // 书桌与电�
    this.desk = new THREE.Group();
    this.desk.position.set(0.86, U.upperFloor, -1.0);
    this.group.add(this.desk);
    box(this.desk, 0.76, 0.06, 1.5, 0, 0.74, 0, m.counter);
    for (const z of [-0.62, 0.62]) {
      box(this.desk, 0.06, 0.74, 0.06, -0.3, 0.37, z, m.metal);
      box(this.desk, 0.06, 0.74, 0.06, 0.3, 0.37, z, m.metal);
    }
    box(this.desk, 0.62, 0.42, 0.05, 0, 1.15, -0.28, m.blackMetal);
    this.computerScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.53, 0.32),
      new THREE.MeshBasicMaterial({ map: screenTexture('pc'), color: 0x30322f, toneMapped: false }),
    );
    this.computerScreen.position.set(0, 1.15, -0.245);
    this.desk.add(this.computerScreen);
    box(this.desk, 0.46, 0.025, 0.17, 0, 0.78, 0.2, m.blackMetal);
    // 椅子（可坐）
    box(this.desk, 0.45, 0.06, 0.4, 0, 0.47, 0.56, m.fabricGreen);
    for (const x of [-0.18, 0.18]) box(this.desk, 0.04, 0.44, 0.04, x, 0.24, 0.56, m.metal);
    // 空调
    this.ac = new THREE.Group();
    this.ac.position.set(-U.halfWidth + 0.24, 5.45, -5.8);
    this.group.add(this.ac);
    box(this.ac, 0.22, 0.52, 0.95, 0, 0, 0, m.ceramic);
    for (let i = 0; i < 6; i += 1) box(this.ac, 0.03, 0.025, 0.8, 0.12, 0.15 - i * 0.06, 0, m.metal, { castShadow: false });
    // 卧室地毯、吊灯、装�
    box(this.group, 1.8, 0.025, 1.4, 0, U.upperFloor + 0.035, -4.4, m.rug, { castShadow: false });
    // 墙面相框
    for (let i = 0; i < 3; i += 1) {
      const frame = box(this.group, 0.04, 0.36, 0.28, -U.halfWidth + 0.17, 5.0 + (i % 2) * 0.3, -6.2 + i * 0.5, m.wood, { castShadow: false });
      frame.rotation.z = 0.02;
    }
    // 吊灯
    for (const z of [-4.7, -0.8]) {
      cylinder(this.group, 0.012, 0.012, 0.34, 5, 0.15, 5.78, z, m.chrome, null, false);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.25, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0xd9c39d, roughness: 0.5, side: THREE.DoubleSide, emissive: 0xffc47a, emissiveIntensity: 0.25 }));
      shade.position.set(0.15, 5.58, z);
      this.group.add(shade);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), m.emitWarm);
      bulb.position.set(0.15, 5.48, z);
      this.group.add(bulb);
    }
    // 楼梯口画与小装饰
    box(this.group, 0.05, 0.5, 0.38, U.halfWidth - 0.18, 4.55, 1.95, m.wood, { castShadow: false });
  }

  buildBathroom() {
    const U = RV_BODY;
    const m = this.m;
    const tile = new THREE.MeshStandardMaterial({ color: 0xa7b7b2, roughness: 0.55 });
    const tileDark = new THREE.MeshStandardMaterial({ color: 0x607571, roughness: 0.6 });
    // 浴室位于二楼车尾右侧；正面留出门�
    box(this.group, 0.1, 2.35, 2.1, 0.23, U.upperFloor + 1.18, 3.18, m.wallInside);
    box(this.group, 0.16, 2.35, 0.1, 1.25, U.upperFloor + 1.18, 2.18, m.wallInside);
    box(this.group, 1.15, 0.35, 0.1, 0.8, U.upperFloor + 2.18, 2.18, m.wallInside);
    box(this.group, 1.15, 2.35, 0.1, 0.8, U.upperFloor + 1.18, 4.26, tile);
    box(this.group, 0.1, 2.35, 2.1, 1.34, U.upperFloor + 1.18, 3.18, tile);
    // 浴室门（在隔墙前端）
    this.bathroomDoor = new THREE.Group();
    this.bathroomDoor.position.set(0.28, U.upperFloor, 2.2);
    this.group.add(this.bathroomDoor);
    box(this.bathroomDoor, 0.04, 1.95, 0.82, 0, 0.98, 0.41, m.cabinetGreen);
    box(this.bathroomDoor, 0.055, 0.52, 0.48, 0, 1.12, 0.4, m.glassWarm, { castShadow: false });
    cylinder(this.bathroomDoor, 0.018, 0.018, 0.12, 6, 0.06, 1.0, 0.72, m.gold, [0, 0, Math.PI / 2], false);
    this.bathroomDoor.rotation.y = 0;
    // 淋浴�
    this.shower = new THREE.Group();
    this.shower.position.set(0.86, U.upperFloor, 3.63);
    this.group.add(this.shower);
    box(this.shower, 0.82, 0.06, 0.92, 0, 0.04, 0, tileDark);
    for (const [x, z] of [[-0.39, -0.44], [0.39, -0.44], [-0.39, 0.44], [0.39, 0.44]]) {
      cylinder(this.shower, 0.012, 0.012, 1.9, 5, x, 0.95, z, m.chrome, null, false);
    }
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x9dc4c8, roughness: 0.1, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.9, 0.02), glassMat);
    glass.position.set(0, 0.95, -0.47);
    this.shower.add(glass);
    const showerHead = cylinder(this.shower, 0.12, 0.08, 0.08, 12, 0, 1.86, 0.25, m.chrome, [0.25, 0, 0]);
    showerHead.rotation.x = 0.2;
    cylinder(this.shower, 0.015, 0.015, 0.7, 5, 0, 1.62, 0.27, m.chrome, [0, 0, 0.12], false);
    // 水流粒子
    const dropGeo = new THREE.BufferGeometry();
    const dropPositions = new Float32Array(80 * 3);
    for (let i = 0; i < 80; i += 1) {
      dropPositions[i * 3] = (Math.random() - 0.5) * 0.45;
      dropPositions[i * 3 + 1] = 1.6 - Math.random() * 1.55;
      dropPositions[i * 3 + 2] = 0.1 + Math.random() * 0.2;
    }
    dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPositions, 3));
    this.showerPoints = new THREE.Points(dropGeo, new THREE.PointsMaterial({ color: 0xbfe5ea, size: 0.025, transparent: true, opacity: 0.8, depthWrite: false }));
    this.showerPoints.visible = false;
    this.shower.add(this.showerPoints);
    // 马桶
    this.toilet = new THREE.Group();
    this.toilet.position.set(0.58, U.upperFloor, 3.9);
    this.group.add(this.toilet);
    cylinder(this.toilet, 0.12, 0.16, 0.35, 12, 0, 0.18, 0, m.ceramic);
    const seat = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 6, 16), m.ceramic);
    seat.rotation.x = Math.PI / 2;
    seat.position.set(0, 0.39, 0.04);
    this.toilet.add(seat);
    box(this.toilet, 0.34, 0.58, 0.18, 0, 0.35, 0.38, m.ceramic);
    box(this.toilet, 0.13, 0.04, 0.06, 0.34, 0.36, 0.16, m.chrome);
    // 洗手台和镜子
    this.bathSink = new THREE.Group();
    this.bathSink.position.set(0.55, U.upperFloor, 2.65);
    this.group.add(this.bathSink);
    box(this.bathSink, 0.62, 0.6, 0.44, 0, 0.3, 0, m.cabinetGreen);
    box(this.bathSink, 0.66, 0.05, 0.48, 0, 0.63, 0, m.ceramic);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.08, 16), m.ceramic);
    basin.position.set(0, 0.67, 0);
    this.bathSink.add(basin);
    const faucet = cylinder(this.bathSink, 0.018, 0.018, 0.25, 6, 0, 0.8, -0.15, m.chrome, [0, 0, 0.12], false);
    faucet.rotation.x = 0.3;
    // 打开洗手台水龙头时的水柱与水花
    this.bathSinkWater = new THREE.Group();
    this.bathSinkWater.position.set(0, 0.76, -0.13);
    this.bathSinkWater.visible = false;
    this.bathSink.add(this.bathSinkWater);
    this.bathWaterTex = makeCanvasTexture(32, 128, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, 'rgba(200,240,248,0.2)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.9)');
      grad.addColorStop(1, 'rgba(200,240,248,0.2)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    const bathStream = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.024, 0.14, 8, 1, true),
      new THREE.MeshBasicMaterial({ map: this.bathWaterTex, color: 0xe6fbff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    bathStream.position.y = -0.07;
    this.bathSinkWater.add(bathStream);
    this.bathWaterRing = new THREE.Mesh(
      new THREE.RingGeometry(0.012, 0.045, 16),
      new THREE.MeshBasicMaterial({ color: 0xe1f9ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.bathWaterRing.rotation.x = -Math.PI / 2;
    this.bathWaterRing.position.y = -0.135;
    this.bathSinkWater.add(this.bathWaterRing);
    const mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.65), new THREE.MeshStandardMaterial({ color: 0x9fb5b2, roughness: 0.08, metalness: 0.8 }));
    mirror.position.set(0.57, 4.55, 2.45);
    mirror.rotation.y = 0;
    this.group.add(mirror);
    // 浴室壁灯（自发光，不额外增加实时点光�
    const bathLight = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), m.emitWarm);
    bathLight.position.set(0.75, 5.7, 3.1);
    this.group.add(bathLight);
    box(this.group, 0.22, 0.3, 0.04, 0.36, 5.15, 3.8, m.gold, { castShadow: false });
    box(this.group, 0.16, 0.22, 0.01, 0.36, 5.15, 3.78, m.emitSoft, { castShadow: false });
    // 地砖
    box(this.group, 1.0, 0.02, 2.0, 0.8, U.upperFloor + 0.03, 3.2, tile, { castShadow: false });
  }

  buildRoof() {
    const U = RV_BODY;
    const m = this.m;
    // 车顶甲板
    const roofW = U.halfWidth * 2 - 0.28;
    const roofL = U.halfLength * 2 - 0.28;
    box(this.group, roofW, 0.08, roofL, 0, 6.27, 0, new THREE.MeshStandardMaterial({ color: 0x736052, roughness: 0.9 }));
    for (let i = 0; i < 20; i += 1) {
      box(this.group, 0.8 + this.rv.random() * 1.2, 0.025, 0.5 + this.rv.random() * 0.8, -(U.halfWidth - 0.5) + this.rv.random() * (roofW - 0.5), 6.32, -(U.halfLength - 0.4) + this.rv.random() * (roofL - 0.4), m.snow, { castShadow: false });
    }
    // 屋顶栏杆
    const railX = U.halfWidth - 0.22;
    const railZ = U.halfLength - 0.22;
    for (const side of [-1, 1]) {
      for (let z = -U.halfLength + 0.4; z <= U.halfLength - 0.4; z += 1.4) {
        cylinder(this.group, 0.025, 0.032, 0.72, 6, side * railX, 6.66, z, m.chrome, null, false);
      }
      box(this.group, 0.035, 0.035, U.halfLength * 2 - 0.7, side * railX, 7.0, 0, m.chrome, { castShadow: false });
      box(this.group, 0.035, 0.035, U.halfLength * 2 - 0.7, side * railX, 6.72, 0, m.chrome, { castShadow: false });
    }
    for (const z of [-railZ, railZ]) {
      box(this.group, roofW - 0.1, 0.035, 0.035, 0, 7.0, z, m.chrome, { castShadow: false });
      box(this.group, roofW - 0.1, 0.035, 0.035, 0, 6.72, z, m.chrome, { castShadow: false });
      for (const x of [-railX, 0, railX]) cylinder(this.group, 0.025, 0.032, 0.72, 6, x, 6.66, z, m.chrome, null, false);
    }
    // 屋顶小长椅和毯子
    this.roofBench = new THREE.Group();
    this.roofBench.position.set(0.25, 6.31, -2.8);
    this.group.add(this.roofBench);
    box(this.roofBench, 1.4, 0.1, 0.48, 0, 0.32, 0, m.wood);
    for (const x of [-0.55, 0.55]) box(this.roofBench, 0.08, 0.35, 0.4, x, 0.16, 0, m.wood);
    box(this.roofBench, 1.2, 0.07, 0.42, 0, 0.4, 0, m.fabricRed, { castShadow: false });
    box(this.roofBench, 0.36, 0.2, 0.14, -0.3, 0.5, 0.08, m.fabricCream, { castShadow: false });
    // 屋顶灯串
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 6, 4), m.emitWarm, 24);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < 24; i += 1) {
      const t = i / 23;
      matrix.makeTranslation(-1.1 + t * 2.2, 6.9 - Math.sin(t * Math.PI) * 0.28, -4.0);
      bulbs.setMatrixAt(i, matrix);
    }
    bulbs.instanceMatrix.needsUpdate = true;
    this.group.add(bulbs);
    // 天窗：在二楼走廊上方
    this.hatch = new THREE.Group();
    this.hatch.position.set(-0.55, U.upperCeiling + 0.05, 0.5);
    this.group.add(this.hatch);
    box(this.hatch, 0.8, 0.06, 0.85, 0, 0, 0, m.creamDark);
    this.hatchPanel = box(this.hatch, 0.68, 0.035, 0.72, 0, 0.06, 0, m.glass);
    // 天窗�
    for (const x of [-0.42, 0.42]) box(this.group, 0.04, 0.05, 0.9, -0.55 + x, 6.08, 0.5, m.gold, { castShadow: false });
    // 车顶开口的小边�
    for (const x of [-0.4, 0.4]) box(this.group, 0.05, 0.07, 0.85, -0.55 + x, 6.31, 0.5, m.gold, { castShadow: false });
    for (const z of [0.08, 0.92]) box(this.group, 0.85, 0.07, 0.05, -0.55, 6.31, z, m.gold, { castShadow: false });
    // 梯子
    for (const x of [-0.82, -0.28]) {
      cylinder(this.group, 0.018, 0.018, 2.5, 5, x, 4.85, 1.0, m.chrome, null, false);
    }
    for (let i = 0; i < 7; i += 1) {
      box(this.group, 0.58, 0.03, 0.035, -0.55, 3.82 + i * 0.33, 1.0, m.chrome, { castShadow: false });
    }
    // 备注�
    box(this.group, 0.34, 0.22, 0.02, 0.95, 4.2, 1.3, m.wood, { castShadow: false });
  }

  buildLighting() {
    const U = RV_BODY;
    for (const z of [-4.7, 0.6, 5.7]) {
      const light = new THREE.PointLight(0xffc37a, z > 4 ? 1.4 : 1.5, 5.0, 2);
      light.position.set(0, 5.55, z);
      light.visible = this.lightOn;
      this.group.add(light);
      this.upperLights.push(light);
      this.rv.interiorLights.push(light);
    }
    // 浴室用顶灯照�?+ 自发光壁灯，不再额外消耗一盏点�
  }

  buildInteractions() {
    const U = RV_BODY;
    const world = this.world;
    const game = this.rv.world.game;
    const add = (object3D, options) => {
      this.dynamicExclusions.push(object3D);
      const interactable = { object3D, ...options };
      world.addInteractable(interactable);
      return interactable;
    };
    const noPromptIfSeated = (prompt) => () => (game.player.pose !== 'stand' ? null : prompt());

    // 大床
    const bedSensor = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 2.0), new THREE.MeshBasicMaterial({ visible: false }));
    bedSensor.position.set(0, U.upperFloor + 0.55, -5.2);
    this.group.add(bedSensor);
    this.bedInteractable = add(bedSensor, {
      id: 'rv-upper-bed',
      range: 2.7,
      getPrompt: noPromptIfSeated(() => ({ key: '左键', text: '躺到大床上', sub: '床垫很软，按空格或移动键起身' })),
      primary: () => this.lieOnBed(),
      secondary: () => this.lieOnBed(),
    });

    // 衣柜
    const wardrobeSensor = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.9, 1.65), new THREE.MeshBasicMaterial({ visible: false }));
    wardrobeSensor.position.set(U.halfWidth - 0.28, U.upperFloor + 1.0, -3.7);
    this.group.add(wardrobeSensor);
    add(wardrobeSensor, {
      id: 'rv-wardrobe',
      range: 2.4,
      getPrompt: () => ({ key: '左键', text: this.wardrobeOpen ? '关上衣柜' : '打开衣柜', sub: '里面挂着厚厚的冬衣' }),
      primary: () => this.toggleWardrobe(),
      secondary: () => this.toggleWardrobe(),
    });

    // 电视
    const tvSensor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 1.35), new THREE.MeshBasicMaterial({ visible: false }));
    tvSensor.position.set(U.halfWidth - 0.28, U.upperFloor + 1.35, -5.2);
    this.group.add(tvSensor);
    add(tvSensor, {
      id: 'rv-tv',
      range: 2.5,
      getPrompt: () => ({ key: '左键', text: this.tvOn ? '关掉电视' : '打开电视', sub: this.tvOn ? '屏幕里是雪和炉火' : '也许有圣诞夜的节目' }),
      primary: () => this.toggleTV(),
      secondary: () => this.toggleTV(),
    });

    // 电脑
    const pcSensor = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
    pcSensor.position.set(0.86, U.upperFloor + 1.15, -1.2);
    this.group.add(pcSensor);
    add(pcSensor, {
      id: 'rv-computer',
      range: 2.3,
      getPrompt: () => ({ key: '左键', text: this.computerOn ? '关掉电脑' : '打开电脑', sub: '屏幕上有一封没写完的信' }),
      primary: () => this.toggleComputer(),
      secondary: () => this.toggleComputer(),
    });

    // 空调
    const acSensor = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.6, 1.0), new THREE.MeshBasicMaterial({ visible: false }));
    acSensor.position.set(-U.halfWidth + 0.26, 5.45, -5.8);
    this.group.add(acSensor);
    add(acSensor, {
      id: 'rv-ac',
      range: 2.5,
      getPrompt: () => ({ key: '左键', text: this.acOn ? '关掉空调' : '打开空调', sub: this.acOn ? '暖风正在轻轻吹' : '车顶的雪会很厚' }),
      primary: () => this.toggleAC(),
      secondary: () => this.toggleAC(),
    });

    // 浴室�
    // 门传感器只贴着门板，不能延伸到洗手台，否则会抢走水龙头的交互。
    const bathDoorSensor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.18), new THREE.MeshBasicMaterial({ visible: false }));
    bathDoorSensor.position.set(0.4, U.upperFloor + 1.0, 2.22);
    this.group.add(bathDoorSensor);
    add(bathDoorSensor, {
      id: 'rv-bathroom-door',
      range: 2.2,
      getPrompt: () => ({ key: '左键', text: this.bathroomDoorOpen ? '关上浴室门' : '推开浴室门', sub: '里面有独立的淋浴和马桶' }),
      primary: () => this.toggleBathroomDoor(),
      secondary: () => this.toggleBathroomDoor(),
    });

    // 淋浴
    const showerSensor = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.8, 0.9), new THREE.MeshBasicMaterial({ visible: false }));
    showerSensor.position.set(0.86, U.upperFloor + 0.95, 3.63);
    this.group.add(showerSensor);
    add(showerSensor, {
      id: 'rv-shower',
      range: 2.2,
      getPrompt: () => ({ key: '左键', text: this.showerOn ? '关掉淋浴' : '打开淋浴', sub: this.showerOn ? '水声很大' : '热水器里还有热水' }),
      primary: () => this.toggleShower(),
      secondary: () => this.toggleShower(),
    });

    // 马桶
    const toiletSensor = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.9, 0.65), new THREE.MeshBasicMaterial({ visible: false }));
    toiletSensor.position.set(0.58, U.upperFloor + 0.5, 3.9);
    this.group.add(toiletSensor);
    add(toiletSensor, {
      id: 'rv-toilet',
      range: 2.0,
      getPrompt: noPromptIfSeated(() => ({ key: '左键', text: '坐在马桶上', sub: '按空格起身；右键冲水' })),
      primary: () => this.sitOnToilet(),
      secondary: () => this.flushToilet(),
    });

    // 洗手�
    const sinkSensor = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
    sinkSensor.position.set(0.55, U.upperFloor + 0.45, 2.65);
    this.group.add(sinkSensor);
    add(sinkSensor, {
      id: 'rv-bath-sink',
      range: 2.0,
      getPrompt: () => ({ key: '左键', text: this.sinkOn ? '关上水龙头' : '打开水龙头', sub: '镜子上蒙着一层白雾' }),
      primary: () => this.toggleSink(),
      secondary: () => this.toggleSink(),
    });

    // 天窗/屋顶
    const hatchSensor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.9), new THREE.MeshBasicMaterial({ visible: false }));
    hatchSensor.position.set(-0.55, 6.02, 0.5);
    this.group.add(hatchSensor);
    add(hatchSensor, {
      id: 'rv-skylight',
      range: 3.1,
      getPrompt: () => {
        if (game.player.pose !== 'stand') return null;
        const onRoof = game.player.position.y > 5.6;
        if (!this.hatchOpen) return { key: '左键', text: '打开天窗', sub: '头顶的夜空露出一条缝' };
        return { key: '左键', text: onRoof ? '从天窗下到卧室' : '爬上车顶', sub: '外面是零下十二度的雪' };
      },
      primary: () => this.useHatch(),
      secondary: () => this.useHatch(),
    });

    // 车顶长椅
    const benchSensor = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 0.6), new THREE.MeshBasicMaterial({ visible: false }));
    benchSensor.position.set(0.25, 6.65, -2.8);
    this.group.add(benchSensor);
    add(benchSensor, {
      id: 'rv-roof-bench',
      range: 2.5,
      getPrompt: noPromptIfSeated(() => ({ key: '左键', text: '坐在车顶长椅上', sub: '这里能看到整个营地的雪' })),
      primary: () => this.sitOnRoofBench(),
      secondary: () => this.sitOnRoofBench(),
    });

    // 床头�
    for (const side of [-1, 1]) {
      const sensor = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.45), new THREE.MeshBasicMaterial({ visible: false }));
      sensor.position.set(side * 1.05, U.upperFloor + 0.35, -6.1);
      this.group.add(sensor);
      add(sensor, {
        id: `rv-nightstand-${side}`,
        range: 2.0,
        getPrompt: () => ({ key: '左键', text: '拉开床头柜', sub: '里面有一本旧杂志和一颗糖' }),
        primary: () => {
          game.audio.playDoor();
          game.ui.showToast('床头柜里有一本旧杂志、一颗薄荷糖，还有一张手写的便条：“晚安。”', 4200);
        },
      });
    }

    // 书桌抽屉
    const deskSensor = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.3, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
    deskSensor.position.set(0.86, U.upperFloor + 0.45, -0.65);
    this.group.add(deskSensor);
    add(deskSensor, {
      id: 'rv-desk-drawer',
      range: 2.0,
      getPrompt: () => ({ key: '左键', text: '拉开书桌抽屉', sub: '里面有一叠信纸和钢笔' }),
      primary: () => {
        game.audio.playDoor();
        game.ui.showToast('抽屉里有一叠没用过的信纸。第一页写着：“给明天。”', 3800);
      },
    });
  }

  buildColliders() {
    const U = RV_BODY;
    const world = this.world;
    const cx = world.positions.rv.x;
    const cz = world.positions.rv.z;
    const add = (minX, maxX, minZ, maxZ, minY, maxY, tag) => world.addCollider({
      type: 'box', minX: cx + minX, maxX: cx + maxX, minZ: cz + minZ, maxZ: cz + maxZ, minY, maxY, tag,
    });
    // 上层外墙
    add(U.halfWidth - 0.16, U.halfWidth + 0.06, -U.halfLength, U.halfLength, 3.35, U.upperWallTop, 'rv-upper-wall');
    add(-U.halfWidth - 0.06, -U.halfWidth + 0.16, -U.halfLength, U.halfLength, 3.35, U.upperWallTop, 'rv-upper-wall');
    add(-U.halfWidth, U.halfWidth, -U.halfLength - 0.06, -U.halfLength + 0.16, 3.35, U.upperWallTop, 'rv-upper-wall');
    add(-U.halfWidth, U.halfWidth, U.halfLength - 0.16, U.halfLength + 0.06, 3.35, U.upperWallTop, 'rv-upper-wall');
    // 楼梯井护墙（东侧、前半段），只有顶部出口敞开
    add(RV_STAIR.xMax - 0.02, RV_STAIR.xMax + 0.08, RV_STAIR.startZ, RV_STAIR.endZ - 0.7, RV_BODY.floor, 4.7, 'rv-stair-rail');
    add(RV_STAIR.xMin, RV_STAIR.xMax, RV_STAIR.startZ - 0.02, RV_STAIR.startZ + 0.08, RV_BODY.upperFloor, 4.7, 'rv-stair-front-rail');
    // 扩大的开井东侧护栏，最后一段留作出口
    add(0.55, 0.66, 4.35, 6.35, RV_BODY.upperFloor, 4.7, 'rv-stair-well-rail');
    add(-0.16, 0.66, 4.3, 4.4, RV_BODY.upperFloor, 4.7, 'rv-stair-well-rail');
    // 开井最前端的护栏，防止在二楼直接掉进楼梯脚下。
    add(-2.23, -0.14, RV_STAIR_WELL_FRONT - 0.04, RV_STAIR_WELL_FRONT + 0.04, RV_BODY.upperFloor, 4.7, 'rv-stair-well-rail');
    // �
    add(-0.95, 0.95, -6.25, -4.15, U.upperFloor, U.upperFloor + 0.72, 'rv-upper-bed');
    // 衣柜、电视柜、书桌、椅�
    add(U.halfWidth - 0.45, U.halfWidth - 0.02, -4.55, -2.85, U.upperFloor, U.upperFloor + 2.05, 'rv-wardrobe');
    add(U.halfWidth - 0.46, U.halfWidth - 0.08, -6.05, -4.35, U.upperFloor, U.upperFloor + 1.85, 'rv-tvcabinet');
    add(0.45, 1.28, -1.78, -0.22, U.upperFloor, U.upperFloor + 0.82, 'rv-desk');
    // 浴室隔墙
    add(0.18, 0.3, 2.18, 4.3, U.upperFloor, U.upperFloor + 2.4, 'rv-bath-wall');
    add(1.26, 1.36, 2.18, 4.3, U.upperFloor, U.upperFloor + 2.4, 'rv-bath-wall');
    // 淋浴、马桶、洗手台（淋浴间可以走进去，不设置整间碰撞）
    add(0.3, 0.9, 3.55, 4.25, U.upperFloor, U.upperFloor + 0.6, 'rv-toilet');
    add(0.25, 0.9, 2.4, 2.95, U.upperFloor, U.upperFloor + 0.7, 'rv-bath-sink');
    // 车顶护栏，防止从车顶掉下�
    add(-U.halfWidth + 0.12, -U.halfWidth + 0.28, -U.halfLength + 0.2, U.halfLength - 0.2, 6.3, 7.05, 'rv-roof-rail');
    add(U.halfWidth - 0.28, U.halfWidth - 0.12, -U.halfLength + 0.2, U.halfLength - 0.2, 6.3, 7.05, 'rv-roof-rail');
    add(-U.halfWidth + 0.12, U.halfWidth - 0.12, -U.halfLength + 0.2, -U.halfLength + 0.36, 6.3, 7.05, 'rv-roof-rail');
    add(-U.halfWidth + 0.12, U.halfWidth - 0.12, U.halfLength - 0.36, U.halfLength - 0.2, 6.3, 7.05, 'rv-roof-rail');
    // 浴室门只有在关上时才阻挡；开门后可以走进�
    this.bathDoorCollider = world.addCollider({
      type: 'box',
      minX: cx + 0.3, maxX: cx + 1.3,
      minZ: cz + 2.14, maxZ: cz + 2.24,
      minY: U.upperFloor, maxY: U.upperFloor + 2.4,
      tag: 'rv-bathroom-door', enabled: !this.bathroomDoorOpen,
    });
    // 交互用的动态对象不能进入静态合�
    this.dynamicExclusions.push(
      this.wardrobe,
      this.bathroomDoor,
      this.showerPoints,
      this.bathSinkWater,
      this.tvScreen,
      this.computerScreen,
      this.ac,
      this.hatch,
    );
  }

  lieOnBed() {
    const game = this.rv.world.game;
    if (game.player.pose !== 'stand') return;
    const U = RV_BODY;
    game.player.setPose('lie', {
      eye: this.worldPoint(0, U.upperFloor + 0.86, -5.05),
      standPosition: this.worldPoint(0, U.upperFloor + 0.02, -3.5),
      yaw: Math.PI,
      pitch: 0.55,
    });
    game.ui.showToast('大床软得陷下去一点。车顶的雪把声音都吸走了。', 3600);
  }

  sitOnToilet() {
    const game = this.rv.world.game;
    if (game.player.pose !== 'stand') return;
    const U = RV_BODY;
    game.player.setPose('sit', {
      eye: this.worldPoint(0.58, U.upperFloor + 1.02, 3.78),
      standPosition: this.worldPoint(0.15, U.upperFloor + 0.02, 3.35),
      yaw: Math.PI,
      pitch: -0.04,
    });
    game.ui.showToast('独立卫浴里很安静。可以按空格起身，右键冲水。', 3400);
  }

  sitOnRoofBench() {
    const game = this.rv.world.game;
    if (game.player.pose !== 'stand') return;
    game.player.setPose('sit', {
      eye: this.worldPoint(0.25, 6.31 + 1.18, -2.8),
      standPosition: this.worldPoint(-0.35, 6.31, -1.9),
      yaw: Math.PI,
      pitch: -0.03,
    });
    game.ui.showToast('坐在车顶，整个营地都变成了脚下的一小片灯光。', 3800);
  }

  toggleWardrobe() {
    this.wardrobeOpen = !this.wardrobeOpen;
    this.wardrobe.children.forEach((child) => {
      if (child.userData.hinge !== undefined) child.rotation.y = this.wardrobeOpen ? child.userData.hinge * 1.4 : 0;
    });
    this.rv.world.game.audio.playDoor();
    this.rv.world.game.ui.showToast(this.wardrobeOpen ? '衣柜打开了，里面有厚毛衣和一件旧大衣。' : '衣柜门关上了。', 2200);
  }

  toggleTV() {
    this.tvOn = !this.tvOn;
    this.tvScreen.material.color.setHex(this.tvOn ? 0xffffff : 0x3a3a36);
    this.tvScreen.material.emissive?.setHex?.(this.tvOn ? 0x66513a : 0x000000);
    this.rv.world.game.audio.playClick();
    this.rv.world.game.ui.showToast(this.tvOn ? '电视里正放着雪夜的壁炉频道。' : '电视关掉了。', 2200);
  }

  toggleComputer() {
    this.computerOn = !this.computerOn;
    this.computerScreen.material.color.setHex(this.computerOn ? 0xffffff : 0x30322f);
    this.rv.world.game.audio.playClick();
    this.rv.world.game.ui.showToast(this.computerOn ? '电脑屏幕亮起来，桌面是松雪营地的照片。' : '电脑睡眠了。', 2200);
  }

  toggleAC() {
    this.acOn = !this.acOn;
    this.rv.world.game.audio.playClick();
    this.rv.world.game.ui.showToast(this.acOn ? '空调送出一点点暖风。' : '空调关掉了。', 1800);
  }

  toggleBathroomDoor() {
    this.bathroomDoorOpen = !this.bathroomDoorOpen;
    this.bathroomDoor.rotation.y = this.bathroomDoorOpen ? -1.15 : 0;
    if (this.bathDoorCollider) this.bathDoorCollider.enabled = !this.bathroomDoorOpen;
    this.rv.world.game.audio.playDoor();
    this.rv.world.game.ui.showToast(this.bathroomDoorOpen ? '浴室门推开了。' : '浴室门关上了。', 1800);
  }

  toggleShower() {
    this.showerOn = !this.showerOn;
    this.showerPoints.visible = this.showerOn;
    this.rv.world.game.audio.playShower(this.showerOn);
    this.rv.world.game.ui.showToast(this.showerOn ? '热水从花洒里落下来，玻璃蒙上白雾。' : '淋浴关掉了。', 2200);
  }

  toggleSink() {
    this.sinkOn = !this.sinkOn;
    if (this.bathSinkWater) this.bathSinkWater.visible = this.sinkOn;
    this.rv.world.game.audio.playWater(this.sinkOn ? 0.035 : 0.0001, 0.6);
    this.rv.world.game.ui.showToast(this.sinkOn ? '水柱落进洗手台，镜子上蒙起一层水汽。' : '水龙头关上了。', 1600);
  }

  flushToilet() {
    this.toiletUsed = !this.toiletUsed;
    this.rv.world.game.audio.playWater(0.05, 1.1);
    this.rv.world.game.ui.showToast('马桶冲水的声音在小小的浴室里回响。', 1800);
  }

  toggleHatch() {
    this.hatchOpen = !this.hatchOpen;
    this.hatchPanel.rotation.x = this.hatchOpen ? -1.1 : 0;
    this.rv.world.game.audio.playDoor();
    this.rv.world.game.ui.showToast(this.hatchOpen ? '天窗打开了，冷空气和星光一起落进来。' : '天窗关上了，二楼又暖起来。', 2600);
  }

  useHatch() {
    const game = this.rv.world.game;
    if (!this.hatchOpen) {
      this.toggleHatch();
      return;
    }
    if (game.player.position.y < 5.6) {
      const p = this.worldPoint(-0.55, 6.33, 0.5);
      game.player.position.set(p.x, p.y, p.z);
      game.player.grounded = true;
      game.player.vy = 0;
      game.player.updateCamera(1, true);
      game.ui.showToast('顺着梯子爬上车顶。雪在脚下发出很轻的咯吱声。', 3000);
    } else {
      const p = this.worldPoint(-0.55, RV_BODY.upperFloor + 0.02, 1.0);
      game.player.position.set(p.x, p.y, p.z);
      game.player.grounded = true;
      game.player.vy = 0;
      game.player.updateCamera(1, true);
      game.ui.showToast('从天窗回到二楼。', 2200);
    }
  }

  update(dt) {
    this.time += dt;
    this.doorAnimation = damp(this.doorAnimation, this.bathroomDoorOpen ? 1 : 0, 6, dt);
    this.bathroomDoor.rotation.y = -this.doorAnimation * 1.15;
    if (this.tvOn) {
      this.tvScreen.material.color.setHex(0xffffff);
    }
    if (this.showerOn) {
      const positions = this.showerPoints.geometry.attributes.position.array;
      for (let i = 0; i < positions.length; i += 3) {
        positions[i + 1] -= dt * 1.5;
        if (positions[i + 1] < 0.1) positions[i + 1] = 1.6;
      }
      this.showerPoints.geometry.attributes.position.needsUpdate = true;
    }
    if (this.acOn) {
      this.ac.rotation.z = Math.sin(this.time * 1.5) * 0.008;
    }
    if (this.hatchOpen) {
      this.hatchPanel.material.opacity = 0.2;
    }
    if (this.bathSinkWater) {
      this.bathSinkWater.visible = this.sinkOn;
      if (this.sinkOn) {
        this.bathWaterTex.offset.y -= dt * 3.2;
        this.bathWaterRing.scale.setScalar(0.85 + Math.sin(this.time * 10) * 0.18);
        this.bathWaterRing.material.opacity = 0.28 + Math.sin(this.time * 10) * 0.1;
      }
    }
  }

  serialize() {
    return {
      tvOn: this.tvOn,
      computerOn: this.computerOn,
      acOn: this.acOn,
      wardrobeOpen: this.wardrobeOpen,
      bathroomDoorOpen: this.bathroomDoorOpen,
      showerOn: this.showerOn,
      sinkOn: this.sinkOn,
      hatchOpen: this.hatchOpen,
    };
  }

  restore(data) {
    if (!data) return;
    this.tvOn = Boolean(data.tvOn);
    this.computerOn = Boolean(data.computerOn);
    this.acOn = Boolean(data.acOn);
    this.wardrobeOpen = Boolean(data.wardrobeOpen);
    this.bathroomDoorOpen = Boolean(data.bathroomDoorOpen);
    this.showerOn = Boolean(data.showerOn);
    this.hatchOpen = Boolean(data.hatchOpen);
    this.tvScreen.material.color.setHex(this.tvOn ? 0xffffff : 0x3a3a36);
    this.computerScreen.material.color.setHex(this.computerOn ? 0xffffff : 0x30322f);
    this.bathroomDoor.rotation.y = this.bathroomDoorOpen ? -1.15 : 0;
    if (this.bathDoorCollider) this.bathDoorCollider.enabled = !this.bathroomDoorOpen;
    this.doorAnimation = this.bathroomDoorOpen ? 1 : 0;
    this.showerPoints.visible = this.showerOn;
    this.sinkOn = Boolean(data.sinkOn);
    if (this.bathSinkWater) this.bathSinkWater.visible = this.sinkOn;
    this.hatchPanel.rotation.x = this.hatchOpen ? -1.1 : 0;
    this.wardrobe.children.forEach((child) => {
      if (child.userData.hinge !== undefined) child.rotation.y = this.wardrobeOpen ? child.userData.hinge * 1.4 : 0;
    });
  }
}

