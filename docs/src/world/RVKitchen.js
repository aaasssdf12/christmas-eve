import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeCanvasTexture, makeSoftCircleTexture, damp, mergeStaticMeshes } from '../utils.js';
import { RV_FLOOR, RV_BODY } from './rvConfig.js';
import { createItemMesh, ITEMS } from '../data/items.js';

function mat(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.8,
    metalness: options.metalness ?? 0,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    map: options.map || null,
    side: options.side ?? THREE.FrontSide,
  });
}

function box(parent, w, h, d, x, y, z, material, options = {}) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, options.radius ?? 0.01), material);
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

const CONDIMENTS = [
  { id: 'rapeseedOil', name: '菜籽油', color: 0xd2a12e, cap: 0x6f4a23, label: 0xe7d4a1 },
  { id: 'salt', name: '盐', color: 0xe8e4d8, cap: 0x77756d, label: 0xece9df },
  { id: 'sugar', name: '糖', color: 0xddd5bd, cap: 0xded3af, label: 0xece5d1 },
  { id: 'soySauce', name: '生抽', color: 0x33201a, cap: 0xb08d52, label: 0xd9bc82 },
  { id: 'darkSoy', name: '老抽', color: 0x1f100d, cap: 0xb08d52, label: 0xd9bc82 },
  { id: 'vinegar', name: '香醋', color: 0x3c1f15, cap: 0x9d8b63, label: 0xd9bc82 },
  { id: 'msg', name: '味精', color: 0xe8e2d4, cap: 0x8d8b82, label: 0xece6d9 },
  { id: 'chickenEssence', name: '鸡精', color: 0xd5b05d, cap: 0x9c4a2f, label: 0xe4c27a },
  { id: 'chiliPowder', name: '辣椒面', color: 0xa63a2a, cap: 0x6d2d22, label: 0xd9a16d },
  { id: 'sesame', name: '白芝麻', color: 0xd8c6a0, cap: 0x7d6b4f, label: 0xe6d5b5 },
  { id: 'pepper', name: '白胡椒', color: 0xd9d1c0, cap: 0x4f4a43, label: 0xe9e1d0 },
  { id: 'cookingWine', name: '料酒', color: 0xa47d3e, cap: 0x6a3b2c, label: 0xddb76b },
];

const SEASONING_IDS = new Set(CONDIMENTS.map((item) => item.id));

function condimentMesh(def) {
  const group = new THREE.Group();
  const bodyMat = mat(def.color, { roughness: 0.4, metalness: 0.05 });
  const capMat = mat(def.cap, { roughness: 0.55 });
  cylinder(group, 0.055, 0.065, 0.2, 10, 0, 0.12, 0, bodyMat);
  cylinder(group, 0.035, 0.05, 0.055, 10, 0, 0.25, 0, bodyMat);
  cylinder(group, 0.038, 0.038, 0.035, 8, 0, 0.29, 0, capMat);
  box(group, 0.09, 0.075, 0.01, 0, 0.12, 0.058, mat(def.label, { roughness: 0.9 }), { castShadow: false });
  return group;
}

export class RVKitchen {
  constructor(rv) {
    this.rv = rv;
    this.world = rv.world;
    this.game = rv.world.game;
    this.group = rv.group;
    this.m = rv.materials;
    this.root = new THREE.Group();
    this.root.name = 'RVKitchenAndCooking';
    this.group.add(this.root);
    this.time = 0;
    this.wokPlaced = false;
    this.wokClean = false;
    this.wokOwned = false;
    this.oil = 0;
    this.heat = 0;
    this.ingredients = [];
    this.seasonings = [];
    this.cookProgress = 0;
    this.ready = false;
    this.burnt = false;
    this.sizzleCooldown = 0;
    this.boardItem = 'tomato';
    this.eggMixture = false;
    this.cabinetOpen = false;
    this.sinkOn = false;
    this.flameMeshes = [];
    this.steam = [];
    this.sensors = [];
    this.build();
    this.buildStations();
    this.buildPantry();
    this.buildWaterDispenser();
    this.buildNoodleCrate();
    this.buildSinkWater();
    this.updateBoardVisual();
    this.updateEggVisual();
    this.updateWokVisuals();
    this.mergeKitchenStatic();
  }

  mergeKitchenStatic() {
    const isDescendant = (object) => {
      let current = object;
      while (current) {
        if (current === this.root) return true;
        current = current.parent;
      }
      return false;
    };
    const interactableRoots = [...this.world.interactables]
      .map((item) => item.object3D)
      .filter((object) => object && isDescendant(object));
    const exclusions = [
      ...interactableRoots,
      this.hangingWok,
      this.board,
      this.eggBowl,
      this.cabinetDoor,
      this.wokOnStove,
      this.wokFood,
      this.servedPlate,
      this.sinkWater,
      ...this.flameMeshes,
      ...this.steam,
    ].filter(Boolean);
    mergeStaticMeshes(this.root, { exclude: exclusions });
  }

  localPoint(x, y, z) {
    return new THREE.Vector3(this.rv.world.positions.rv.x + x, y, this.rv.world.positions.rv.z + z);
  }

  build() {
    const m = this.m;
    const top = RV_FLOOR + 0.98;
    // 案板
    this.board = new THREE.Group();
    this.board.position.set(-0.82, top, 1.34);
    this.board.rotation.y = Math.PI / 2;
    this.root.add(this.board);
    box(this.board, 0.63, 0.045, 0.42, 0, 0, 0, mat(0xb08355, { roughness: 0.88 }));
    box(this.board, 0.56, 0.012, 0.35, 0, 0.031, 0, mat(0xcaa473, { roughness: 0.86 }), { castShadow: false });
    // 鸡蛋碗
    this.eggBowl = new THREE.Group();
    // 蛋碗和碗摞都放回灶台/水槽之间的真实台面，不再悬在餐桌上。
    this.eggBowl.position.set(-1.1, RV_FLOOR + 0.99, 0.52);
    this.root.add(this.eggBowl);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.12, 16), m.ceramic);
    bowl.position.y = 0.06;
    this.eggBowl.add(bowl);
    // 刀架
    this.knifeBlock = new THREE.Group();
    this.knifeBlock.position.set(-0.82, top, -0.32);
    this.root.add(this.knifeBlock);
    box(this.knifeBlock, 0.2, 0.24, 0.15, 0, 0.12, 0, m.wood);
    for (let i = 0; i < 3; i += 1) {
      box(this.knifeBlock, 0.015, 0.22, 0.02, -0.06 + i * 0.06, 0.27, 0, m.chrome, { castShadow: false });
    }
    // 墙上的炒锅挂钩
    this.wokHook = new THREE.Group();
    this.wokHook.position.set(-1.29, RV_FLOOR + 1.25, -0.58);
    this.root.add(this.wokHook);
    cylinder(this.wokHook, 0.018, 0.018, 0.28, 5, 0.05, 0.1, 0, m.chrome, [0, 0, Math.PI / 2], false);
    const hangingWok = createItemMesh('wok', { scale: 0.74 });
    hangingWok.rotation.set(0, 0, Math.PI / 2);
    hangingWok.position.set(0.15, -0.02, 0);
    this.wokHook.add(hangingWok);
    this.hangingWok = hangingWok;
    // 盘子/碗
    // 盘子上墙：台面留给备菜、灶具和水槽，盘子放在水槽上方的浅木架上。
    const plateStack = new THREE.Group();
    plateStack.position.set(-1.22, RV_FLOOR + 1.43, 1.35);
    this.root.add(plateStack);
    box(this.root, 0.34, 0.04, 0.62, -1.28, RV_FLOOR + 1.39, 1.35, this.m.woodLight, { castShadow: false });
    box(this.root, 0.3, 0.03, 0.03, -1.28, RV_FLOOR + 1.34, 1.66, this.m.wood, { castShadow: false });
    for (let i = 0; i < 3; i += 1) {
      cylinder(plateStack, 0.19, 0.15, 0.028, 20, 0, i * 0.035, 0, m.ceramic);
    }
    const plateHit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
    plateHit.position.y = 0.08;
    plateStack.add(plateHit);
    this.plateStack = plateStack;
    const bowlStack = new THREE.Group();
    // 碗摞移到餐桌一角，台面只留案板、蛋碗、盘子和锅具。
    bowlStack.position.set(-0.25, RV_FLOOR + 0.81, 2.58);
    this.root.add(bowlStack);
    for (let i = 0; i < 3; i += 1) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.06, 16), m.ceramic);
      b.position.y = i * 0.045;
      bowlStack.add(b);
    }
    const bowlHit = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.25, 0.4), new THREE.MeshBasicMaterial({ visible: false }));
    bowlHit.position.y = 0.07;
    bowlStack.add(bowlHit);
    // 洗洁精
    const soap = new THREE.Group();
    soap.position.set(-1.26, RV_FLOOR + 1.06, 1.13);
    this.root.add(soap);
    cylinder(soap, 0.045, 0.055, 0.16, 8, 0, 0.08, 0, mat(0xd5b24c, { roughness: 0.35 }));
    cylinder(soap, 0.02, 0.025, 0.07, 8, 0, 0.19, 0, mat(0xe9e2d4, { roughness: 0.4 }));
    // 烹饪区的锅和食物
    this.wokOnStove = createItemMesh('wok', { scale: 0.98 });
    this.wokOnStove.position.set(-1.02, RV_FLOOR + 1.0, 0.1);
    this.wokOnStove.rotation.set(0, 0.3, 0);
    this.wokOnStove.visible = false;
    this.root.add(this.wokOnStove);
    this.wokFood = new THREE.Group();
    this.wokFood.position.set(-1.02, RV_FLOOR + 1.08, 0.1);
    this.wokFood.visible = false;
    this.root.add(this.wokFood);
    // 蓝色和橙色火焰
    for (const z of [-0.08, 0.27]) {
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.095, 0.22, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x66b9e8, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      flame.position.set(-1.02, RV_FLOOR + 1.02, z);
      flame.visible = false;
      this.root.add(flame);
      this.flameMeshes.push(flame);
      const outer = new THREE.Mesh(
        new THREE.ConeGeometry(0.13, 0.1, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffa347, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      outer.position.set(-1.02, RV_FLOOR + 0.99, z);
      outer.visible = false;
      this.root.add(outer);
      this.flameMeshes.push(outer);
    }
    // 灶台旋钮
    for (let i = 0; i < 3; i += 1) {
      const knob = cylinder(this.root, 0.03, 0.03, 0.04, 10, -0.69, RV_FLOOR + 1.0, -0.18 + i * 0.16, m.gold, [0, 0, Math.PI / 2], false);
      knob.userData.knob = i;
    }
    // 烹饪蒸汽
    for (let i = 0; i < 5; i += 1) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeSoftCircleTexture('245,240,230', 64),
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      }));
      s.scale.setScalar(0.2);
      s.position.set(-1.02, RV_FLOOR + 1.3, 0.1);
      s.visible = false;
      this.root.add(s);
      this.steam.push(s);
    }
    // 成菜盘
    this.servedPlate = new THREE.Group();
    this.servedPlate.position.set(-0.62, top + 0.02, 1.24);
    this.servedPlate.visible = false;
    this.root.add(this.servedPlate);
    // 橱柜门（可开合）
    this.cabinetDoor = new THREE.Group();
    this.cabinetDoor.position.set(-0.69, RV_FLOOR + 0.55, 0.55);
    this.root.add(this.cabinetDoor);
    box(this.cabinetDoor, 0.035, 0.72, 1.5, 0, 0, 0, m.cabinetGreen);
    cylinder(this.cabinetDoor, 0.018, 0.018, 0.1, 6, 0.045, 0.1, 0.45, m.chrome, [0, 0, Math.PI / 2], false);
  }

  buildStations() {
    const addSensor = (id, geometry, position, options) => {
      const sensor = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ visible: false }));
      sensor.position.copy(position);
      this.root.add(sensor);
      this.sensors.push(sensor);
      const interactable = { id, object3D: sensor, ...options };
      this.world.addInteractable(interactable);
      return interactable;
    };

    // 水槽：洗锅、开水龙头
    this.sinkInteractable = addSensor(
      'rv-kitchen-sink',
      new THREE.BoxGeometry(0.5, 0.4, 0.5),
      new THREE.Vector3(-1.03, RV_FLOOR + 1.1, 1.0),
      {
        range: 2.7,
        getPrompt: () => {
          if (this.game.inventory.getSelectedId() === 'wok') {
            return {
              key: '左键',
              text: this.wokClean ? '冲一冲炒锅' : '在水龙头下洗净炒锅',
              sub: '旁边有洗洁精，洗过的锅才能上灶',
            };
          }
          return { key: '左键', text: this.sinkOn ? '关上水龙头' : '打开水龙头', sub: '洗菜、洗锅，或者只是听听水声' };
        },
        primary: () => this.useSink(),
        secondary: () => this.useSink(),
      },
    );

    // 灶台：放锅、加油、调火、下料、盛盘
    this.stoveInteractable = addSensor(
      'rv-kitchen-stove',
      new THREE.BoxGeometry(0.55, 0.22, 0.55),
      new THREE.Vector3(-1.02, RV_FLOOR + 1.08, 0.1),
      {
        range: 2.8,
        getPrompt: () => this.stovePrompt(),
        primary: () => this.useStove(),
        secondary: () => this.takeWokBack(),
        holdPrimary: () => this.holdOil(),
      },
    );

    // 案板
    this.boardInteractable = addSensor(
      'rv-kitchen-board',
      new THREE.BoxGeometry(0.5, 0.2, 0.4),
      new THREE.Vector3(-0.82, RV_FLOOR + 1.06, 1.34),
      {
        range: 2.5,
        getPrompt: () => this.boardPrompt(),
        primary: () => this.useBoard(),
        secondary: () => this.useBoard(),
      },
    );

    // 打蛋碗
    this.eggInteractable = addSensor(
      'rv-kitchen-egg-bowl',
      new THREE.BoxGeometry(0.3, 0.26, 0.3),
      new THREE.Vector3(-1.1, RV_FLOOR + 1.07, 0.52),
      {
        range: 2.4,
        getPrompt: () => {
          if (this.eggMixture) return { key: '左键', text: '端起蛋液', sub: '倒进炒锅，或者先放在一边' };
          if (this.game.inventory.getSelectedId() === 'egg') return { key: '左键', text: '把鸡蛋打进碗里', sub: '蛋壳敲开，蛋液落进碗中' };
          return { key: '左键', text: '碗里空空的', sub: '先把鸡蛋拿过来' };
        },
        primary: () => this.useEggBowl(),
        secondary: () => this.useEggBowl(),
      },
    );

    // 墙上的调料架
    this.condimentRack = new THREE.Group();
    this.condimentRack.position.set(-1.28, RV_FLOOR + 1.0, 0.5);
    this.root.add(this.condimentRack);
    box(this.condimentRack, 0.16, 0.04, 1.35, 0, 0.02, 0, this.m.wood, { castShadow: false });
    box(this.condimentRack, 0.16, 0.04, 1.35, 0, 0.34, 0, this.m.wood, { castShadow: false });
    CONDIMENTS.forEach((def, index) => {
      const row = index < 6 ? 0 : 1;
      const z = -0.55 + (index % 6) * 0.22;
      const bottle = condimentMesh(def);
      bottle.position.set(0.01, row === 0 ? 0.075 : 0.395, z);
      bottle.scale.setScalar(0.78);
      this.condimentRack.add(bottle);
      const sensor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.26), new THREE.MeshBasicMaterial({ visible: false }));
      sensor.position.set(0.03, row === 0 ? 0.19 : 0.51, z);
      this.condimentRack.add(sensor);
      this.sensors.push(sensor);
      this.world.addInteractable({
        id: `rv-condiment-${def.id}`,
        object3D: sensor,
        range: 2.5,
        getPrompt: () => ({ key: '左键', text: `拿取${def.name}`, sub: '调料就在手边，做菜不用来回跑' }),
        primary: () => this.giveItem(def.id, def.name),
        secondary: () => this.giveItem(def.id, def.name),
      });
    });

    // 门垫
    const matMesh = box(this.root, 0.9, 0.025, 1.15, 0.62, RV_FLOOR + 0.035, 0.15, this.m.rug, { castShadow: false });
    this.world.addInteractable({
      id: 'rv-entry-mat',
      object3D: matMesh,
      range: 2.0,
      getPrompt: () => ({ key: '左键', text: '在门垫上蹭蹭鞋', sub: '把雪留在门外' }),
      primary: () => {
        this.game.audio.playItemUse(false);
        this.game.ui.showToast('鞋底的雪蹭掉了，地毯上留下一点湿印。', 2200);
      },
    });

    // 餐区长凳坐下
    const benchSensor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 1.3), new THREE.MeshBasicMaterial({ visible: false }));
    benchSensor.position.set(0.88, RV_FLOOR + 0.62, 2.9);
    this.root.add(benchSensor);
    this.sensors.push(benchSensor);
    this.world.addInteractable({
      id: 'rv-dining-bench',
      object3D: benchSensor,
      range: 2.2,
      getPrompt: () => (this.game.player.pose !== 'stand' ? null : { key: '左键', text: '坐在餐桌旁', sub: '按空格或移动键起身' }),
      primary: () => {
        if (this.game.player.pose !== 'stand') return;
        this.game.player.setPose('sit', {
          eye: this.localPoint(0.88, RV_FLOOR + 1.36, 2.9),
          standPosition: this.localPoint(0.05, RV_FLOOR + 0.02, 2.2),
          yaw: -Math.PI / 2,
          pitch: -0.05,
        });
        this.game.ui.showToast('坐在餐桌旁，厨房的暖光落在桌布上。', 2600);
      },
    });

    // 沙发坐下
    const sofaSensor = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.7, 0.65), new THREE.MeshBasicMaterial({ visible: false }));
    sofaSensor.position.set(-0.02, RV_FLOOR + 0.5, -2.5);
    this.root.add(sofaSensor);
    this.sensors.push(sofaSensor);
    this.world.addInteractable({
      id: 'rv-sofa',
      object3D: sofaSensor,
      range: 2.3,
      getPrompt: () => (this.game.player.pose !== 'stand' ? null : { key: '左键', text: '在沙发上坐下', sub: '按空格或移动键起身' }),
      primary: () => {
        if (this.game.player.pose !== 'stand') return;
        this.game.player.setPose('sit', {
          eye: this.localPoint(-0.02, RV_FLOOR + 1.18, -2.58),
          standPosition: this.localPoint(-0.02, RV_FLOOR + 0.02, -1.35),
          yaw: Math.PI,
          pitch: -0.02,
        });
        this.game.ui.showToast('沙发很软，窗外的雪落在玻璃上。', 2600);
      },
    });

    // 橱柜门
    const cabinetSensor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.8, 1.6), new THREE.MeshBasicMaterial({ visible: false }));
    cabinetSensor.position.set(-0.68, RV_FLOOR + 0.55, 0.55);
    this.root.add(cabinetSensor);
    this.sensors.push(cabinetSensor);
    this.world.addInteractable({
      id: 'rv-kitchen-cabinet',
      object3D: cabinetSensor,
      range: 2.3,
      getPrompt: () => ({ key: '左键', text: this.cabinetOpen ? '关上橱柜' : '打开橱柜', sub: '里面有锅盖、保鲜盒和一小袋米' }),
      primary: () => this.toggleCabinet(),
      secondary: () => this.toggleCabinet(),
    });

    // 炒锅挂钩
    const wokSensor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.35), new THREE.MeshBasicMaterial({ visible: false }));
    wokSensor.position.set(-1.15, RV_FLOOR + 1.42, -0.58);
    this.root.add(wokSensor);
    this.sensors.push(wokSensor);
    this.world.addInteractable({
      id: 'rv-wok-hook',
      object3D: wokSensor,
      range: 2.5,
      getPrompt: () => ({ key: '左键', text: '取下墙上的炒锅', sub: this.wokPlaced ? '灶台上已经有一口锅了' : '做一顿热饭，从洗锅开始' }),
      primary: () => this.takeWok(),
      secondary: () => this.takeWok(),
    });

    // 菜刀
    const knifeSensor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.3), new THREE.MeshBasicMaterial({ visible: false }));
    knifeSensor.position.set(-0.82, RV_FLOOR + 1.18, -0.32);
    this.root.add(knifeSensor);
    this.sensors.push(knifeSensor);
    this.world.addInteractable({
      id: 'rv-knife',
      object3D: knifeSensor,
      range: 2.3,
      getPrompt: () => ({ key: '左键', text: '拿起菜刀', sub: '刀柄握起来很稳' }),
      primary: () => this.giveItem('knife', '菜刀'),
      secondary: () => this.giveItem('knife', '菜刀'),
    });

    // 盘子、碗
    this.world.addInteractable({
      id: 'rv-plates',
      object3D: this.plateStack,
      range: 2.2,
      getPrompt: () => ({ key: '左键', text: '拿一只餐盘', sub: '干净的，盛菜刚刚好' }),
      primary: () => this.giveItem('plate', '餐盘'),
      secondary: () => this.giveItem('plate', '餐盘'),
    });
    // 碗摞在餐桌靠里的角落；用一个独立的小命中盒，避免被桌沿挡住射线。
    const bowlSensor = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.38, 0.48), new THREE.MeshBasicMaterial({ visible: false }));
    bowlSensor.position.set(-0.25, 1.96, 2.58);
    this.root.add(bowlSensor);
    this.sensors.push(bowlSensor);
    this.world.addInteractable({
      id: 'rv-bowls',
      object3D: bowlSensor,
      range: 2.3,
      getPrompt: () => ({ key: '左键', text: '拿一只碗', sub: '可以打蛋，也可以盛面' }),
      primary: () => this.giveItem('bowl', '碗'),
      secondary: () => this.giveItem('bowl', '碗'),
    });
  }

  buildSinkWater() {
    const streamTexture = makeCanvasTexture(48, 192, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, 'rgba(205,240,248,0.25)');
      grad.addColorStop(0.45, 'rgba(235,252,255,0.95)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.9)');
      grad.addColorStop(1, 'rgba(190,232,244,0.3)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 10; i += 1) {
        ctx.strokeStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.35})`;
        ctx.lineWidth = 0.6 + Math.random() * 2.2;
        const x = Math.random() * w;
        ctx.beginPath();
        ctx.moveTo(x, Math.random() * h * 0.4);
        ctx.lineTo(x + Math.random() * 4 - 2, h);
        ctx.stroke();
      }
    }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, repeat: [1, 2] });
    this.sinkWater = new THREE.Group();
    this.sinkWater.position.set(-1.03, RV_FLOOR + 1.32, 1.0);
    this.sinkWater.visible = false;
    this.root.add(this.sinkWater);
    const waterMat = new THREE.MeshBasicMaterial({
      map: streamTexture,
      color: 0xc9f0f8,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.sinkWaterTexture = streamTexture;
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.036, 0.32, 10, 1, true), waterMat);
    stream.position.y = -0.16;
    this.sinkWater.add(stream);
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.014, 0.31, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    core.position.y = -0.16;
    this.sinkWater.add(core);
    // 水落到水槽底部的溅起水花
    this.sinkSplash = [];
    for (let i = 0; i < 5; i += 1) {
      const splash = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeSoftCircleTexture('235,252,255', 32),
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
      splash.scale.setScalar(0.06 + Math.random() * 0.05);
      splash.position.set((Math.random() - 0.5) * 0.1, -0.27, (Math.random() - 0.5) * 0.1);
      this.sinkWater.add(splash);
      this.sinkSplash.push({ sprite: splash, phase: Math.random() * 6.28, baseY: -0.27 });
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.02, 0.065, 18),
      new THREE.MeshBasicMaterial({ color: 0xdff8ff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.27;
    this.sinkWater.add(ring);
    this.sinkWaterRing = ring;
  }

  buildPantry() {
    // 餐桌上的小菜篮
    this.pantry = new THREE.Group();
    this.pantry.position.set(0.06, RV_FLOOR + 0.82, 3.15);
    this.root.add(this.pantry);
    box(this.pantry, 0.52, 0.09, 0.45, 0, 0.045, 0, this.m.wood);
    const items = [
      { id: 'tomato', x: -0.15, z: -0.08, color: 0xb9362f, name: '西红柿' },
      { id: 'egg', x: 0.13, z: -0.08, color: 0xf1e7d7, name: '鸡蛋' },
      { id: 'scallion', x: -0.12, z: 0.12, color: 0x6b8b47, name: '大葱' },
      { id: 'onion', x: 0.14, z: 0.12, color: 0xa57762, name: '洋葱' },
    ];
    for (const item of items) {
      const produce = createItemMesh(item.id, { scale: 0.72 });
      produce.position.set(item.x, 0.11, item.z);
      produce.rotation.y = item.x * 2.7;
      this.pantry.add(produce);
      const sensor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.24), new THREE.MeshBasicMaterial({ visible: false }));
      sensor.position.set(item.x, 0.18, item.z);
      this.pantry.add(sensor);
      this.sensors.push(sensor);
      this.world.addInteractable({
        id: `rv-pantry-${item.id}`,
        object3D: sensor,
        range: 2.5,
        getPrompt: () => ({ key: '左键', text: `拿${item.name}`, sub: '案板和碗就在旁边' }),
        primary: () => this.giveItem(item.id, item.name),
        secondary: () => this.giveItem(item.id, item.name),
      });
    }
  }

  buildWaterDispenser() {
    const g = new THREE.Group();
    // 车尾东侧：远离入车门，和咖啡/茶、面桶组成一个饮水角。
    g.position.set(1.9, RV_FLOOR, 4.35);
    this.root.add(g);
    box(g, 0.4, 1.48, 0.48, 0, 0.74, 0, this.m.cream);
    box(g, 0.43, 0.08, 0.5, 0, 1.52, 0, this.m.counter);
    cylinder(g, 0.19, 0.19, 0.52, 12, 0, 1.82, 0, mat(0x87b9c4, { roughness: 0.25, transparent: true, opacity: 0.55 }));
    cylinder(g, 0.07, 0.07, 0.12, 10, 0, 2.1, 0, mat(0x4a7d94, { roughness: 0.4 }));
    for (const [i, color] of [[0, 0xd75a45], [1, 0x4b87a5]].entries()) {
      const tap = new THREE.Group();
      tap.position.set(-0.18, 1.35 - i * 0.24, 0.08);
      box(tap, 0.16, 0.06, 0.12, 0, 0, 0, this.m.chrome);
      cylinder(tap, 0.014, 0.014, 0.18, 6, -0.02, -0.08, 0.03, this.m.chrome, [0, 0, Math.PI / 2]);
      const colorDot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
      colorDot.position.set(0.04, 0.05, 0.02);
      tap.add(colorDot);
      g.add(tap);
    }
    const hotSensor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.35, 0.32), new THREE.MeshBasicMaterial({ visible: false }));
    hotSensor.position.set(-0.11, 1.36, 0.08);
    g.add(hotSensor);
    const coldSensor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.35, 0.32), new THREE.MeshBasicMaterial({ visible: false }));
    coldSensor.position.set(-0.11, 1.12, 0.08);
    g.add(coldSensor);
    this.sensors.push(hotSensor, coldSensor);
    this.world.addInteractable({
      id: 'rv-water-hot',
      object3D: hotSensor,
      range: 2.4,
      getPrompt: () => this.waterPrompt(true),
      primary: () => this.useWater(true),
      secondary: () => this.useWater(true),
    });
    this.world.addInteractable({
      id: 'rv-water-cold',
      object3D: coldSensor,
      range: 2.4,
      getPrompt: () => this.waterPrompt(false),
      primary: () => this.useWater(false),
      secondary: () => this.useWater(false),
    });
    // 水杯
    const cupGroup = new THREE.Group();
    cupGroup.position.set(-0.18, 1.6, 0.12);
    for (let i = 0; i < 3; i += 1) {
      const cup = createItemMesh('cupEmpty', { scale: 0.8 });
      cup.position.set(0, i * 0.05, 0);
      cupGroup.add(cup);
    }
    const cupHit = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.35), new THREE.MeshBasicMaterial({ visible: false }));
    cupHit.position.set(0, 0.1, 0);
    cupGroup.add(cupHit);
    g.add(cupGroup);
    this.world.addInteractable({
      id: 'rv-cups',
      object3D: cupGroup,
      range: 2.2,
      getPrompt: () => ({ key: '左键', text: '拿一只空水杯', sub: '先接水，再决定加什么' }),
      primary: () => this.giveItem('cupEmpty', '空水杯'),
      secondary: () => this.giveItem('cupEmpty', '空水杯'),
    });
    // 咖啡和茶放在饮水机旁的小搁板上，和水杯、面桶分开
    const jarStation = new THREE.Group();
    jarStation.position.set(2.16, 1.95, 3.35);
    this.root.add(jarStation);
    box(jarStation, 0.2, 0.035, 0.46, 0, 0.0, 0, this.m.woodLight, { castShadow: false });
    for (const [id, name, z, color] of [['coffeePowder', '咖啡', -0.12, 0x4d2c1c], ['teaPowder', '茶', 0.14, 0x6f7d3f]]) {
      const jar = new THREE.Group();
      jar.position.set(0, 0.02, z);
      jarStation.add(jar);
      cylinder(jar, 0.06, 0.06, 0.14, 10, 0, 0.07, 0, mat(color, { roughness: 0.6 }));
      cylinder(jar, 0.065, 0.065, 0.025, 10, 0, 0.15, 0, this.m.chrome);
      const sensor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.24), new THREE.MeshBasicMaterial({ visible: false }));
      sensor.position.set(0, 0.14, z);
      jarStation.add(sensor);
      this.sensors.push(sensor);
      this.cupJar = this.cupJar || {};
      this.cupJar[id] = sensor;
      this.world.addInteractable({
        id: `rv-${id}`,
        object3D: sensor,
        range: 2.3,
        getPrompt: () => {
          if (this.game.inventory.getSelectedId() === 'cupHot') {
            return { key: '左键', text: `把热水冲成${name}`, sub: id === 'coffeePowder' ? '咖啡香气会漫开来' : '茶叶在杯里慢慢舒展开' };
          }
          return { key: '左键', text: `拿一点${name}`, sub: '也可以先接一杯热水再来' };
        },
        primary: () => this.useCupPowder(id),
        secondary: () => this.useCupPowder(id),
      });
    }
  }

  buildNoodleCrate() {
    const g = new THREE.Group();
    // 面桶箱放在车头右侧的窗下，不挡车门到中央走道。
    g.position.set(1.82, RV_FLOOR, -3.15);
    this.root.add(g);
    box(g, 0.62, 0.32, 0.48, 0, 0.16, 0, this.m.wood);
    box(g, 0.64, 0.04, 0.5, 0, 0.34, 0, this.m.counter);
    const flavors = [
      { name: '红烧牛肉面', color: 0xa4382f },
      { name: '老坛酸菜面', color: 0x678b45 },
      { name: '香辣牛肉面', color: 0xb45527 },
      { name: '番茄鸡蛋面', color: 0xb54a3d },
    ];
    flavors.forEach((flavor, index) => {
      const tub = new THREE.Group();
      tub.position.set(-0.21 + (index % 2) * 0.42, 0.38, -0.12 + Math.floor(index / 2) * 0.24);
      g.add(tub);
      cylinder(tub, 0.075, 0.065, 0.16, 12, 0, 0.08, 0, mat(0xe8dfcf, { roughness: 0.75 }));
      cylinder(tub, 0.08, 0.08, 0.05, 12, 0, 0.17, 0, mat(flavor.color, { roughness: 0.6 }));
      box(tub, 0.13, 0.08, 0.01, 0, 0.09, 0.065, mat(0xf0e3c8, { roughness: 0.85 }), { castShadow: false });
      const sensor = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.28, 0.19), new THREE.MeshBasicMaterial({ visible: false }));
      sensor.position.set(0, 0.1, 0);
      tub.add(sensor);
      this.sensors.push(sensor);
      this.world.addInteractable({
        id: `rv-noodle-${index}`,
        object3D: sensor,
        range: 2.4,
        getPrompt: () => ({ key: '左键', text: `拿一桶${flavor.name}`, sub: '需要热水；饮水机在车尾右侧' }),
        primary: () => this.giveNoodle(flavor),
        secondary: () => this.giveNoodle(flavor),
      });
    });
    // 给木箱加点标识
    box(g, 0.5, 0.08, 0.015, 0, 0.44, 0.25, mat(0xd9c199, { roughness: 0.9 }), { castShadow: false });
  }

  giveItem(id, name) {
    if (!this.game.inventory.hasSpaceFor(id, 1)) {
      this.game.ui.showToast('背包已经满了。');
      return;
    }
    this.game.inventory.add(id, 1);
    this.game.audio.playPickup();
    this.game.ui.showToast(`拿起了${name}。`, 1600);
  }

  giveNoodle(flavor) {
    if (!this.game.inventory.hasSpaceFor('instantNoodleDry', 1, { flavor: flavor.name })) {
      this.game.ui.showToast('背包已经满了。');
      return;
    }
    this.game.inventory.add('instantNoodleDry', 1, {
      name: `桶装${flavor.name}`,
      meta: { flavor: flavor.name, color: flavor.color },
    });
    this.game.audio.playPickup();
    this.game.ui.showToast(`拿了一桶${flavor.name}。接热水就能泡开。`, 2400);
  }

  takeWok() {
    if (this.wokPlaced) {
      this.game.ui.showToast('炒锅已经在灶台上了。');
      return;
    }
    if (this.game.inventory.count('wok') > 0) {
      this.game.ui.showToast('炒锅已经在你手上了。');
      return;
    }
    if (!this.game.inventory.hasSpaceFor('wok', 1)) {
      this.game.ui.showToast('背包已经满了。');
      return;
    }
    this.game.inventory.add('wok', 1);
    this.wokOwned = true;
    this.wokClean = false;
    this.hangingWok.visible = false;
    this.game.audio.playPickup();
    this.game.ui.showToast('取下了炒锅。锅底有点灰，先去水槽洗一洗。', 3400);
  }

  takeWokBack() {
    if (!this.wokPlaced) return;
    if (!this.game.inventory.hasSpaceFor('wok', 1)) {
      this.game.ui.showToast('背包已经满了。');
      return;
    }
    this.game.inventory.add('wok', 1);
    this.wokPlaced = false;
    this.wokOnStove.visible = false;
    this.wokFood.visible = false;
    this.game.audio.playPickup();
    this.game.ui.showToast('把炒锅端了回来。', 1800);
    this.updateWokVisuals();
  }

  useSink() {
    const selected = this.game.inventory.getSelectedId();
    if (selected === 'wok') {
      if (this.wokClean) {
        this.game.ui.showToast('锅已经很干净了。');
      } else {
        this.wokClean = true;
        this.game.player.playAction('wash', 1.0);
        this.game.audio.playWater(0.045, 1.0);
        this.game.ui.showToast('炒锅洗得干干净净，锅沿还挂着水珠。现在可以放上灶台了。', 3400);
      }
      return;
    }
    this.sinkOn = !this.sinkOn;
    this.game.audio.playWater(this.sinkOn ? 0.035 : 0.0001, 0.6);
    this.game.ui.showToast(this.sinkOn ? '水龙头哗哗响着，水槽里冒起一点白汽。' : '关上了水龙头。', 1800);
  }

  boardPrompt() {
    const selected = this.game.inventory.getSelectedId();
    if (selected === 'knife' && this.boardItem === 'tomato') {
      return { key: '左键', text: '切西红柿', sub: '按住或点按都行，切完可以拿走' };
    }
    if (selected === 'tomato' && this.boardItem === null) {
      return { key: '左键', text: '把西红柿放上案板', sub: '然后拿起菜刀' };
    }
    if (this.boardItem === 'choppedTomato' && !selected) {
      return { key: '左键', text: '拿走西红柿块', sub: '倒进炒锅，或者先放在一边' };
    }
    if (this.boardItem === 'tomato' && !selected) {
      return { key: '左键', text: '拿起西红柿', sub: '先把它放回菜篮里，或者拿刀来切' };
    }
    return { key: '左键', text: '案板', sub: this.boardItem === 'tomato' ? '拿起菜刀来切西红柿' : '放一颗西红柿上来' };
  }

  useBoard() {
    const selected = this.game.inventory.getSelectedId();
    if (selected === 'knife' && this.boardItem === 'tomato') {
      this.boardItem = 'choppedTomato';
      this.game.player.playAction('cut', 1.0);
      this.game.audio.playItemUse(false);
      this.game.ui.showToast('西红柿切成了小块，汁水留在案板上。', 2600);
      this.updateBoardVisual();
      return;
    }
    if (selected === 'tomato' && this.boardItem === null) {
      this.game.inventory.removeAt(this.game.inventory.selectedIndex, 1);
      this.boardItem = 'tomato';
      this.game.ui.showToast('把西红柿放上了案板。现在拿菜刀来切。', 2400);
      this.updateBoardVisual();
      return;
    }
    if (this.boardItem === 'choppedTomato' && !selected) {
      if (this.game.inventory.hasSpaceFor('choppedTomato', 1)) {
        this.game.inventory.add('choppedTomato', 1);
        this.boardItem = null;
        this.game.audio.playPickup();
        this.game.ui.showToast('端起了切好的西红柿块。', 2000);
      } else {
        this.game.ui.showToast('背包已经满了。');
      }
      this.updateBoardVisual();
      return;
    }
    if (this.boardItem === 'tomato' && !selected) {
      this.game.ui.showToast('拿刀来切，或者把西红柿拿回菜篮。');
      return;
    }
    this.game.ui.showToast('案板上现在没有需要切的东西。');
  }

  updateBoardVisual() {
    while (this.board.children.length > 2) {
      const last = this.board.children[this.board.children.length - 1];
      this.board.remove(last);
      last.traverse?.((child) => { if (child.isMesh) child.geometry?.dispose?.(); });
    }
    if (this.boardItem === 'tomato') {
      const tomato = createItemMesh('tomato', { scale: 0.7 });
      tomato.position.set(0, 0.06, 0);
      this.board.add(tomato);
    } else if (this.boardItem === 'choppedTomato') {
      const pile = createItemMesh('choppedTomato', { scale: 0.7 });
      pile.position.set(0, 0.06, 0);
      this.board.add(pile);
    }
  }

  useEggBowl() {
    const selected = this.game.inventory.getSelectedId();
    if (this.eggMixture && !selected) {
      if (this.game.inventory.hasSpaceFor('eggMixture', 1)) {
        this.game.inventory.add('eggMixture', 1);
        this.eggMixture = false;
        this.updateEggVisual();
        this.game.audio.playPickup();
        this.game.ui.showToast('端起了打散的蛋液。', 1800);
      } else {
        this.game.ui.showToast('背包已经满了。');
      }
      return;
    }
    if (selected === 'egg') {
      this.game.inventory.removeAt(this.game.inventory.selectedIndex, 1);
      this.eggMixture = true;
      this.game.player.playAction('crack', 0.8);
      this.game.audio.playItemUse(false);
      this.game.ui.showToast('鸡蛋在碗沿上敲开，蛋液落进碗里。', 2600);
      this.updateEggVisual();
      return;
    }
    this.game.ui.showToast(this.eggMixture ? '碗里有蛋液，端起它倒进炒锅。' : '把一颗鸡蛋拿过来。');
  }

  updateEggVisual() {
    while (this.eggBowl.children.length > 1) {
      const last = this.eggBowl.children[this.eggBowl.children.length - 1];
      this.eggBowl.remove(last);
      last.traverse?.((child) => { if (child.isMesh) child.geometry?.dispose?.(); });
    }
    if (this.eggMixture) {
      const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.105, 16), mat(0xe3bf4e, { roughness: 0.3 }));
      liquid.rotation.x = -Math.PI / 2;
      liquid.position.y = 0.105;
      this.eggBowl.add(liquid);
    }
  }

  stovePrompt() {
    const selected = this.game.inventory.getSelectedId();
    if (!this.wokPlaced) {
      if (selected === 'wok') {
        return {
          key: '左键',
          text: this.wokClean ? '把炒锅放上灶台' : '锅还没洗',
          sub: this.wokClean ? '锅底擦干了吗？' : '先去水槽边洗净，再上灶',
        };
      }
      return { key: '左键', text: '燃气灶', sub: '先把墙上的炒锅洗干净拿过来' };
    }
    const cook = this.cookPrompt();
    if (selected === 'rapeseedOil') {
      return {
        key: '左键',
        text: `往锅里倒菜籽油（${Math.round(this.oil)}%）`,
        sub: '按住左键连续倒油，松开停止；油热了再下菜',
        cook,
      };
    }
    if (selected && ITEMS[selected]?.cookable) {
      return { key: '左键', text: `把${ITEMS[selected].name}下锅`, sub: '锅热了，油也够了', cook };
    }
    if (selected && selected !== 'wok') {
      return { key: '左键', text: `把${ITEMS[selected].name}放进锅里`, sub: '如果这是调味料，会改变菜的最终味道', cook };
    }
    if (this.ready) {
      return { key: '左键', text: '盛到餐盘里', sub: '锅里的菜已经熟了，趁热', cook };
    }
    return {
      key: '左键',
      text: `调火力 · ${['关火', '小火', '中火', '大火'][this.heat]}`,
      sub: this.oil < 8 ? '锅里还没什么油' : '再点一下切换火力；翻炒时需要看着火候',
      cook,
    };
  }

  cookPrompt() {
    if (!this.wokPlaced || this.ingredients.length === 0) return null;
    const percent = Math.min(1, this.cookProgress / 100);
    const name = this.ingredients.map((id) => ITEMS[id]?.name || id).slice(0, 3).join(' · ');
    return {
      name: this.ready ? (this.burnt ? '有点焦了' : '炒锅里的菜') : `炒锅 · ${name}`,
      icon: this.ready ? '🍲' : '🍳',
      percent,
      hint: this.ready ? '已经熟了，可以盛盘' : (this.burnt ? '火太大了' : `火力：${['关火', '小', '中', '大'][this.heat]} · ${this.oil > 10 ? '油已热' : '油还不多'}`),
      state: this.ready ? 'cooked' : 'cooking',
    };
  }

  useStove() {
    const selected = this.game.inventory.getSelectedId();
    if (!this.wokPlaced) {
      if (selected === 'wok') {
        if (!this.wokClean) {
          this.game.ui.showToast('锅还没洗，先去水槽边洗一洗。');
          return;
        }
        this.game.inventory.removeAt(this.game.inventory.selectedIndex, 1);
        this.wokPlaced = true;
        this.wokClean = true;
        this.oil = 0;
        this.heat = 0;
        this.ingredients = [];
        this.seasonings = [];
        this.cookProgress = 0;
        this.ready = false;
        this.wokOnStove.visible = true;
        this.updateWokVisuals();
        this.game.player.playAction('place', 0.7);
        this.game.audio.playItemUse(false);
        this.game.ui.showToast('炒锅稳稳落在灶眼上，锅底还有一点水。', 2800);
        return;
      }
      this.game.ui.showToast('先把炒锅放上灶台。');
      return;
    }
    if (selected === 'rapeseedOil') {
      this.addOil(8);
      return;
    }
    if (selected === 'egg' || selected === 'tomato') {
      this.game.ui.showToast(selected === 'egg' ? '先把鸡蛋打进旁边的碗里。' : '先把西红柿放到案板上切块。');
      return;
    }
    if (selected && this.canAddToWok(selected)) {
      this.addToWok(selected);
      return;
    }
    if (!selected) {
      if (this.ready) {
        this.serveDish();
        return;
      }
      this.heat = (this.heat + 1) % 4;
      this.game.audio.playClick();
      this.setFlames();
      this.game.ui.showToast(`燃气灶火力：${['关火', '小火', '中火', '大火'][this.heat]}。`, 1600);
      return;
    }
    this.game.ui.showToast(`${ITEMS[selected]?.name || '这个'}现在还不适合放进锅里。`);
  }

  holdOil() {
    if (!this.wokPlaced || this.game.inventory.getSelectedId() !== 'rapeseedOil') return;
    this.addOil(2.2);
  }

  addOil(amount) {
    if (this.oil >= 100) {
      this.game.ui.showToast('油已经够多了，再倒就太腻了。');
      return;
    }
    this.oil = Math.min(100, this.oil + amount);
    this.game.audio.playItemUse(false);
    this.game.player.playAction('pour', 0.55);
    this.game.ui.showToast(`菜籽油 ${Math.round(this.oil)}%。${this.oil >= 35 ? '可以下菜了。' : '再按住左键可以多倒一点。'}`, 1400);
  }

  canAddToWok(id) {
    return id !== 'wok' && id !== 'knife' && id !== 'plate' && id !== 'bowl' && id !== 'cupEmpty'
      && id !== 'cupHot' && id !== 'cupCold' && id !== 'instantNoodleDry' && id !== 'instantNoodleReady'
      && ITEMS[id] != null;
  }

  addToWok(id) {
    if (this.ingredients.length >= 8) {
      this.game.ui.showToast('锅里放不下更多东西了。');
      return;
    }
    this.game.inventory.removeAt(this.game.inventory.selectedIndex, 1);
    const isSeasoning = SEASONING_IDS.has(id);
    if (isSeasoning) {
      this.seasonings.push(id);
      this.game.ui.showToast(`加了一点${ITEMS[id].name}。`, 1400);
    } else {
      this.ingredients.push(id);
      this.game.ui.showToast(`${ITEMS[id].name}下锅了。${this.heat === 0 ? '别忘了开火。' : ''}`, 1800);
    }
    this.game.player.playAction('cook', 0.7);
    this.updateWokVisuals();
  }

  setFlames() {
    const visible = this.heat > 0 && this.wokPlaced;
    this.flameMeshes.forEach((mesh, index) => {
      mesh.visible = visible;
      mesh.scale.setScalar(visible ? 0.75 + this.heat * 0.14 + (index % 2) * 0.1 : 1);
    });
  }

  updateWokVisuals() {
    this.wokOnStove.visible = this.wokPlaced;
    this.setFlames();
    while (this.wokFood.children.length > 0) {
      const last = this.wokFood.children[this.wokFood.children.length - 1];
      this.wokFood.remove(last);
    }
    if (this.ingredients.length > 0) {
      this.wokFood.visible = true;
      const hasTomato = this.ingredients.some((id) => id.includes('tomato') || id === 'tomato');
      const hasEgg = this.ingredients.includes('eggMixture') || this.ingredients.includes('egg');
      const color = hasTomato ? 0xb84933 : hasEgg ? 0xe0b54f : 0x8d6b43;
      for (let i = 0; i < Math.min(10, this.ingredients.length + 2); i += 1) {
        const piece = new THREE.Mesh(
          new THREE.BoxGeometry(0.06 + Math.random() * 0.05, 0.025, 0.05 + Math.random() * 0.04),
          mat(i % 3 === 0 && hasEgg ? 0xe6bf55 : color, { roughness: 0.65 }),
        );
        piece.position.set((Math.random() - 0.5) * 0.22, 0.05 + Math.random() * 0.03, (Math.random() - 0.5) * 0.18);
        piece.rotation.y = Math.random() * Math.PI;
        this.wokFood.add(piece);
      }
    } else {
      this.wokFood.visible = false;
    }
    this.steam.forEach((sprite) => { sprite.visible = this.heat > 0 && this.ingredients.length > 0; });
  }

  updateBoardAndEggOnInit() {
    this.updateBoardVisual();
    this.updateEggVisual();
  }

  dishName() {
    const ids = new Set(this.ingredients);
    const has = (id) => ids.has(id);
    if (has('choppedTomato') && has('eggMixture')) return '西红柿炒鸡蛋';
    if (has('eggMixture') && has('choppedOnion')) return '洋葱炒蛋';
    if (has('choppedTomato') && has('egg')) return '番茄炒鸡蛋';
    if (has('choppedTomato') && has('choppedScallion')) return '葱香番茄';
    if (has('eggMixture')) return '炒鸡蛋';
    if (has('choppedTomato')) return '炒西红柿';
    if (has('potato') && has('choppedOnion') && (has('chiliPowder') || has('chili'))) return '酸辣土豆丝';
    if (has('beef') && has('choppedOnion')) return '洋葱炒牛肉';
    if (has('chicken') && has('chili')) return '辣子鸡丁';
    if (has('tofu') && has('choppedScallion')) return '小葱拌豆腐';
    return this.ingredients.length > 2 ? '雪夜杂蔬' : '家常小炒';
  }

  serveDish() {
    if (!this.ready) {
      this.game.ui.showToast('还没熟，再等一会儿。');
      return;
    }
    if (!this.game.inventory.hasSpaceFor('homeDish', 1)) {
      this.game.ui.showToast('背包已经满了，先腾个位置。');
      return;
    }
    const name = this.burnt ? `有点焦的${this.dishName()}` : this.dishName();
    const seasoningNames = this.seasonings.map((id) => ITEMS[id]?.name || id);
    const sequence = this.ingredients.map((id) => ITEMS[id]?.name || id).join(' → ');
    const description = `你亲手炒的${name}。下锅顺序：${sequence || '无'}${seasoningNames.length ? `；调味：${seasoningNames.join('、')}` : ''}。油量 ${Math.round(this.oil)}%。`;
    this.game.inventory.add('homeDish', 1, {
      name,
      description,
      meta: {
        dishName: name,
        ingredients: [...this.ingredients],
        sequence,
        seasonings: [...this.seasonings],
        oil: Math.round(this.oil),
        burnt: this.burnt,
      },
    });
    this.game.player.playAction('serve', 0.9);
    this.game.audio.playItemUse(false);
    this.game.ui.showToast(`盛出了一盘${name}。${this.burnt ? '火候有点过了。' : '趁热吃吧。'}`, 3800);
    // 餐盘视觉
    this.servedPlate.visible = true;
    while (this.servedPlate.children.length > 0) this.servedPlate.remove(this.servedPlate.children[0]);
    this.servedPlate.add(createItemMesh('homeDish', { scale: 0.7 }));
    this.ingredients = [];
    this.seasonings = [];
    this.oil = 0;
    this.heat = 0;
    this.cookProgress = 0;
    this.ready = false;
    this.burnt = false;
    this.wokClean = false;
    this.updateWokVisuals();
    this.game.ui.renderHotbar();
  }

  toggleCabinet() {
    this.cabinetOpen = !this.cabinetOpen;
    this.cabinetDoor.rotation.y = this.cabinetOpen ? -1.1 : 0;
    this.game.audio.playDoor();
    this.game.ui.showToast(this.cabinetOpen ? '橱柜里有锅盖、保鲜盒和一小袋米。' : '橱柜门关上了。', 2200);
  }

  waterPrompt(hot) {
    const selected = this.game.inventory.getSelectedId();
    if (selected === 'instantNoodleDry') {
      return { key: '左键', text: '用热水泡开方便面', sub: '热水注进面桶，等一会儿就能吃' };
    }
    if (selected === 'cupEmpty') {
      return { key: '左键', text: hot ? '接一杯热水' : '接一杯凉水', sub: hot ? '小心烫手' : '水很凉，杯壁会起雾' };
    }
    if (selected === 'cupHot' && !hot) return { key: '左键', text: '杯子里已经有热水了', sub: '喝吧，或者加点咖啡粉' };
    return {
      key: '左键',
      text: hot ? '饮水机 · 热水' : '饮水机 · 凉水',
      sub: this.game.inventory.count('cupEmpty') > 0 ? '拿着空杯就能接水' : '先去拿一只空水杯',
    };
  }

  useWater(hot) {
    const selected = this.game.inventory.getSelectedStack();
    if (!selected) {
      this.game.ui.showToast('先拿一只空水杯，或者把面桶拿过来。');
      return;
    }
    if (selected.id === 'instantNoodleDry') {
      const flavor = selected.meta?.flavor || '红烧牛肉面';
      this.game.inventory.removeAt(this.game.inventory.selectedIndex, 1);
      this.game.inventory.add('instantNoodleReady', 1, {
        name: `泡好的${flavor}`,
        meta: { flavor },
      });
      this.game.player.playAction('pour', 0.8);
      this.game.audio.playWater(0.045, 1.2);
      this.game.ui.showToast(`热水注进面桶，${flavor}的香气慢慢升起来。`, 3000);
      return;
    }
    if (selected.id === 'cupEmpty') {
      this.game.inventory.removeAt(this.game.inventory.selectedIndex, 1);
      this.game.inventory.add(hot ? 'cupHot' : 'cupCold', 1);
      this.game.player.playAction('pour', 0.5);
      this.game.audio.playWater(0.035, 0.9);
      this.game.ui.showToast(hot ? '接了一杯热水，杯壁有点烫。' : '接了一杯凉水，杯壁起了白雾。', 1800);
      return;
    }
    this.game.ui.showToast('杯子里已经有水了。');
  }

  useCupPowder(id) {
    const selected = this.game.inventory.getSelectedStack();
    if (selected?.id === 'cupHot') {
      this.game.inventory.removeAt(this.game.inventory.selectedIndex, 1);
      const item = id === 'coffeePowder' ? 'coffee' : 'tea';
      this.game.inventory.add(item, 1);
      this.game.player.playAction('pour', 0.5);
      this.game.audio.playItemUse(true);
      this.game.ui.showToast(id === 'coffeePowder' ? '热水冲开咖啡粉，苦香一下子漫出来。' : '茶叶在热水里舒展开来，杯口浮起一层热气。', 2600);
      return;
    }
    this.giveItem(id, id === 'coffeePowder' ? '咖啡粉' : '茶叶');
  }

  update(dt) {
    this.time += dt;
    if (this.wokPlaced && this.heat > 0 && this.ingredients.length > 0) {
      const rate = this.heat * 3.6 * (this.oil > 8 ? 1 : 0.55);
      this.cookProgress = Math.min(180, this.cookProgress + rate * dt);
      this.burnt = this.cookProgress >= 160;
      this.ready = this.cookProgress >= 100;
      this.sizzleCooldown = Math.max(0, this.sizzleCooldown - dt);
      if (this.sizzleCooldown <= 0 && this.heat > 0) {
        this.sizzleCooldown = 2.6;
        this.game.audio.playCookSizzle(0.5);
      }
    }
    if (this.steam.length > 0) {
      this.steam.forEach((sprite, index) => {
        const t = (this.time * 0.22 + index * 0.16) % 1;
        sprite.position.set(-1.02 + Math.sin(this.time * 1.3 + index) * 0.08, RV_FLOOR + 1.28 + t * 0.55, 0.1 + Math.cos(index) * 0.05);
        sprite.material.opacity = this.heat > 0 ? 0.06 + (1 - t) * 0.12 : 0;
        sprite.visible = this.heat > 0 && this.ingredients.length > 0;
        sprite.scale.setScalar(0.15 + t * 0.25);
      });
    }
    if (this.sinkOn && Math.random() < dt * 3) this.game.audio.playWater(0.007, 0.12);
    if (this.sinkWater) {
      this.sinkWater.visible = this.sinkOn;
      if (this.sinkOn) {
        this.sinkWaterTexture.offset.y -= dt * 2.6;
        this.sinkWater.children[0].material.opacity = 0.72 + Math.sin(this.time * 15) * 0.08;
        for (const item of this.sinkSplash) {
          const t = (this.time * 2.6 + item.phase) % 1;
          item.sprite.position.y = item.baseY + t * 0.13;
          item.sprite.position.x = Math.sin(item.phase + this.time * 2.1) * 0.06;
          item.sprite.material.opacity = (1 - t) * 0.6;
          item.sprite.scale.setScalar(0.04 + t * 0.065);
        }
        this.sinkWaterRing.scale.setScalar(0.8 + Math.sin(this.time * 9) * 0.18);
        this.sinkWaterRing.material.opacity = 0.25 + Math.sin(this.time * 9) * 0.1;
      }
    }
    if (this.heat > 0) {
      const flicker = 0.9 + Math.sin(this.time * 18) * 0.08;
      this.flameMeshes.forEach((mesh) => { mesh.scale.set(0.85 * flicker, 0.85 * flicker, 0.85 * flicker); });
    }
  }

  serialize() {
    return {
      wokPlaced: this.wokPlaced,
      wokClean: this.wokClean,
      wokOwned: this.wokOwned,
      oil: this.oil,
      heat: this.heat,
      ingredients: [...this.ingredients],
      seasonings: [...this.seasonings],
      cookProgress: this.cookProgress,
      ready: this.ready,
      burnt: this.burnt,
      boardItem: this.boardItem,
      eggMixture: this.eggMixture,
      cabinetOpen: this.cabinetOpen,
      sinkOn: this.sinkOn,
    };
  }

  restore(data) {
    if (!data) return;
    this.wokPlaced = Boolean(data.wokPlaced);
    this.wokClean = Boolean(data.wokClean);
    this.wokOwned = Boolean(data.wokOwned);
    this.oil = Number(data.oil) || 0;
    this.heat = Number(data.heat) || 0;
    this.ingredients = Array.isArray(data.ingredients) ? data.ingredients : [];
    this.seasonings = Array.isArray(data.seasonings) ? data.seasonings : [];
    this.cookProgress = Number(data.cookProgress) || 0;
    this.ready = Boolean(data.ready);
    this.burnt = Boolean(data.burnt);
    this.boardItem = data.boardItem ?? 'tomato';
    this.eggMixture = Boolean(data.eggMixture);
    this.cabinetOpen = Boolean(data.cabinetOpen);
    this.sinkOn = Boolean(data.sinkOn);
    if (this.sinkWater) this.sinkWater.visible = this.sinkOn;
    this.cabinetDoor.rotation.y = this.cabinetOpen ? -1.1 : 0;
    this.hangingWok.visible = !this.wokPlaced && !this.wokOwned;
    this.wokOnStove.visible = this.wokPlaced;
    this.setFlames();
    this.updateBoardVisual();
    this.updateEggVisual();
    this.updateWokVisuals();
  }
}
