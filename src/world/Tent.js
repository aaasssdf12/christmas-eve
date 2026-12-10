import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeCanvasTexture, makeFabricTexture, makeWoodTexture, mergeStaticMeshes, clamp, damp, TAU } from '../utils.js';

function mat(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.9,
    metalness: options.metalness ?? 0,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    map: options.map || null,
    side: options.side ?? THREE.FrontSide,
  });
}

function addBox(parent, w, h, d, x, y, z, material, rotation = null) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.015), material);
  mesh.position.set(x, y, z);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, radius, height, x, y, z, material, rotation = null) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.04, height, 8), material);
  mesh.position.set(x, y, z);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

export class Tent {
  constructor(world) {
    this.world = world;
    this.game = world.game;
    this.scene = world.scene;
    this.group = new THREE.Group();
    this.group.name = 'WinterTent';
    this.group.position.set(16.2, world.getBaseGroundHeight(16.2, 19.0), 19.0);
    this.scene.add(this.group);
    this.open = false;
    this.lanternOn = true;
    this.stoveOn = false;
    this.crateOpened = false;
    this.doorAnimation = 0;
    this.time = 0;
    this.build();
    this.buildLiner();
    this.buildInteractions();
    this.addColliders();
    this.mergeStaticTent();
  }

  buildLiner() {
    // 内衬是一层完整的、不透明的帆布内壁；外面仍然是 A 字帐篷。
    // 这样进入帐篷后不会从墙缝或屋顶直接看到营地外景。
    const texture = makeFabricTexture('#65706a');
    const linerMat = new THREE.MeshStandardMaterial({
      map: texture,
      color: 0x6f7b72,
      roughness: 0.97,
      side: THREE.DoubleSide,
      emissive: 0x5a4530,
      emissiveIntensity: 0.52,
    });
    const liner = new THREE.Group();
    liner.name = 'TentInnerLiner';
    this.group.add(liner);

    // 内衬必须贴着 A 字屋顶的内侧，而不是竖墙 + 平顶。
    // 之前的垂直内壁会从斜屋顶里穿出来，把帐篷从外观上撑成一个“盒子”。
    const slope = Math.atan2(2.05, 1.82);
    const linerRoofLength = Math.hypot(1.82, 2.08) * 0.955;
    for (const side of [-1, 1]) {
      const panel = addBox(
        liner,
        linerRoofLength,
        0.022,
        3.82,
        side * 0.87,
        1.17,
        0,
        linerMat,
        [0, 0, side > 0 ? -slope : slope],
      );
      panel.castShadow = false;
    }
    // 后三角内衬，尺寸略小于外帐，贴在外帐内侧。
    const backShape = new THREE.Shape();
    backShape.moveTo(-1.64, 0.12);
    backShape.lineTo(1.64, 0.12);
    backShape.lineTo(0, 2.22);
    backShape.closePath();
    const backLiner = new THREE.Mesh(new THREE.ShapeGeometry(backShape), linerMat);
    backLiner.position.set(0, 0, 1.88);
    backLiner.rotation.y = Math.PI;
    backLiner.receiveShadow = true;
    liner.add(backLiner);
    // 门框内侧的两条斜边，关帘时不会从门侧缝看到外面。
    for (const side of [-1, 1]) {
      const strip = addBox(
        liner,
        0.06,
        2.25,
        0.035,
        side * 1.62,
        1.16,
        -1.9,
        linerMat,
        [0.05, 0, side * 0.035],
      );
      strip.castShadow = false;
    }
    // 内衬上的几道帆布缝线，沿斜屋顶方向布置。
    const seamMat = new THREE.MeshBasicMaterial({ color: 0x47544c, transparent: true, opacity: 0.32 });
    for (const side of [-1, 1]) {
      for (const z of [-1.2, 0, 1.2]) {
        const seam = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.018), seamMat);
        seam.position.set(side * 0.9, 1.03, z);
        seam.rotation.z = side > 0 ? -slope : slope;
        seam.rotation.y = Math.PI / 2;
        liner.add(seam);
      }
    }
    this.liner = liner;
  }

  mergeStaticTent() {
    const isDescendant = (object) => {
      let current = object;
      while (current) {
        if (current === this.group) return true;
        current = current.parent;
      }
      return false;
    };
    const interactableRoots = [...this.world.interactables]
      .map((item) => item.object3D)
      .filter((object) => object && isDescendant(object));
    mergeStaticMeshes(this.group, {
      exclude: [
        this.doorRoot,
        this.crate,
        this.stove,
        this.lantern,
        ...interactableRoots,
      ].filter(Boolean),
    });
  }

  build() {
    const canvasTexture = makeFabricTexture('#46575a');
    const canvasMat = new THREE.MeshStandardMaterial({
      map: canvasTexture,
      color: 0x94a29b,
      roughness: 0.96,
      emissive: 0x5b422b,
      emissiveIntensity: 0.92,
      side: THREE.DoubleSide,
    });
    const canvasDark = new THREE.MeshStandardMaterial({
      map: makeFabricTexture('#314044'),
      color: 0x6b7c76,
      roughness: 0.98,
      emissive: 0x211812,
      emissiveIntensity: 0.3,
      side: THREE.DoubleSide,
    });
    const wood = new THREE.MeshStandardMaterial({ map: makeWoodTexture(), color: 0x9d7c55, roughness: 0.93 });
    const darkWood = mat(0x4e3828, { roughness: 0.94 });
    const metal = mat(0x555b59, { roughness: 0.42, metalness: 0.55 });
    const snowMat = mat(0xdce9ec, { roughness: 0.92 });
    const rope = mat(0x8e8068, { roughness: 1 });

    // 地布和门槛
    addBox(this.group, 3.35, 0.035, 3.9, 0, 0.018, 0, mat(0x5d5142, { roughness: 1 }));
    addBox(this.group, 1.24, 0.025, 0.7, 0, 0.04, -1.95, mat(0x71503b, { roughness: 0.94 }));

    // 后三角墙
    const backShape = new THREE.Shape();
    backShape.moveTo(-1.82, 0.1);
    backShape.lineTo(1.82, 0.1);
    backShape.lineTo(0, 2.38);
    backShape.closePath();
    const backWall = new THREE.Mesh(new THREE.ShapeGeometry(backShape), canvasMat);
    backWall.position.set(0, 0, 1.96);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    this.group.add(backWall);

    // 两片斜屋顶
    const slope = Math.atan2(2.05, 1.82);
    const roofLength = Math.hypot(1.82, 2.08);
    const leftRoof = addBox(this.group, roofLength, 0.045, 4.02, -0.91, 1.22, 0, canvasMat, [0, 0, slope]);
    const rightRoof = addBox(this.group, roofLength, 0.045, 4.02, 0.91, 1.22, 0, canvasMat, [0, 0, -slope]);
    leftRoof.castShadow = true;
    rightRoof.castShadow = true;
    // 屋顶积雪
    const leftSnow = addBox(this.group, roofLength * 0.97, 0.055, 3.9, -0.96, 1.31, 0, snowMat, [0, 0, slope]);
    const rightSnow = addBox(this.group, roofLength * 0.97, 0.055, 3.9, 0.96, 1.31, 0, snowMat, [0, 0, -slope]);
    leftSnow.scale.x = 0.9;
    rightSnow.scale.x = 0.9;

    // 脊杆、门杆
    addCylinder(this.group, 0.045, 4.25, 0, 2.31, 0, wood, [Math.PI / 2, 0, 0]);
    for (const side of [-1, 1]) {
      addCylinder(this.group, 0.038, 2.2, side * 1.74, 1.1, -1.98, wood);
      addCylinder(this.group, 0.035, 2.2, side * 1.74, 1.1, 1.98, wood);
    }
    addCylinder(this.group, 0.038, 2.4, 1.74, 1.18, -1.98, darkWood, [0.04, 0, -0.02]);

    // 门帘：两片，绕侧边合页转开
    this.doorRoot = new THREE.Group();
    this.doorRoot.position.set(0, 0, -1.92);
    this.group.add(this.doorRoot);
    this.leftFlap = this.createFlap(-1, canvasMat, canvasDark);
    this.rightFlap = this.createFlap(1, canvasDark, canvasMat);
    this.doorRoot.add(this.leftFlap, this.rightFlap);

    // 门帘上方的三角小檐
    const topShape = new THREE.Shape();
    topShape.moveTo(-1.72, 0);
    topShape.lineTo(1.72, 0);
    topShape.lineTo(0, 0.92);
    topShape.closePath();
    const topPanel = new THREE.Mesh(new THREE.ShapeGeometry(topShape), canvasDark);
    topPanel.position.set(0, 1.27, -1.94);
    this.group.add(topPanel);

    // 拉绳和地钉
    for (const side of [-1, 1]) {
      for (const z of [-1.75, 1.75]) {
        const start = new THREE.Vector3(side * 1.25, 2.0, z);
        const end = new THREE.Vector3(side * 2.45, 0.08, z * 1.2);
        const pts = [start, end];
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        this.group.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x9c8d74, transparent: true, opacity: 0.65 })));
        addCylinder(this.group, 0.025, 0.26, end.x, 0.1, end.z, wood, [0.22, 0, 0.12]);
      }
    }

    // 内部
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 2.5),
      new THREE.MeshStandardMaterial({ map: makeFabricTexture('#6b3d33'), roughness: 1, color: 0xb28b6a }),
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.055, 0.35);
    this.group.add(rug);

    // 睡袋和气垫
    addBox(this.group, 1.2, 0.13, 2.0, 0, 0.12, 0.62, mat(0x37483e, { roughness: 0.95 }));
    addBox(this.group, 1.05, 0.18, 1.82, 0, 0.23, 0.62, mat(0x8b3e35, { roughness: 0.96 }), [0, 0, 0]);
    const pillow = addBox(this.group, 0.72, 0.14, 0.42, 0, 0.35, 1.35, mat(0xd7c6a4, { roughness: 0.98 }));
    pillow.rotation.z = 0.02;
    const bagFold = addBox(this.group, 1.05, 0.05, 0.35, 0, 0.36, -0.25, mat(0x5b2d28, { roughness: 1 }));
    bagFold.rotation.x = 0.08;

    // 折叠小桌、书、杯子
    addBox(this.group, 0.72, 0.06, 0.55, -1.1, 0.56, 0.18, wood);
    for (const [x, z] of [[-1.38, 0.36], [-0.82, 0.36], [-1.38, 0.0], [-0.82, 0.0]]) {
      addCylinder(this.group, 0.025, 0.54, x, 0.28, z, darkWood);
    }
    addBox(this.group, 0.34, 0.035, 0.25, -1.18, 0.61, 0.2, mat(0xd6c5a6, { roughness: 0.9 }), [0, 0.2, 0]);
    addMeshCup(this.group, -0.9, 0.69, 0.1, metal);

    // 露营炉和小水壶
    this.stove = new THREE.Group();
    this.stove.position.set(-1.25, 0.02, 1.38);
    this.group.add(this.stove);
    addBox(this.stove, 0.5, 0.07, 0.38, 0, 0.08, 0, metal);
    addBox(this.stove, 0.42, 0.18, 0.3, 0, 0.19, 0, mat(0x3d413d, { roughness: 0.5, metalness: 0.4 }));
    const burner = addCylinder(this.stove, 0.12, 0.035, 0, 0.3, 0, mat(0x2d3230, { roughness: 0.5 }));
    this.burner = burner;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.26, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffa24c, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    flame.position.set(0, 0.33, 0);
    this.burnerFlame = flame;
    this.stove.add(flame);
    flame.visible = false;
    addCylinder(this.stove, 0.15, 0.1, 0.04, 0.38, 0.02, metal);
    const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), metal);
    kettle.scale.set(1, 0.7, 1);
    kettle.position.set(0.04, 0.47, 0.02);
    this.stove.add(kettle);
    addCylinder(this.stove, 0.025, 0.22, 0.18, 0.5, 0.02, metal, [0, 0, -1]);
    const steam = [];
    for (let i = 0; i < 4; i += 1) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeCanvasTexture(64, 64, (ctx, w, h) => {
          ctx.clearRect(0, 0, w, h);
          const grad = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
          grad.addColorStop(0, 'rgba(235,240,240,0.55)');
          grad.addColorStop(1, 'rgba(235,240,240,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
        }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }),
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }));
      s.scale.setScalar(0.25);
      s.position.set(0.04 + (i - 1.5) * 0.04, 0.62 + i * 0.08, 0.02);
      this.stove.add(s);
      steam.push(s);
    }
    this.steam = steam;

    // 木箱、背包、灯
    this.crate = new THREE.Group();
    this.crate.position.set(1.2, 0.02, 1.3);
    this.group.add(this.crate);
    addBox(this.crate, 0.56, 0.48, 0.46, 0, 0.24, 0, wood);
    const lid = addBox(this.crate, 0.59, 0.06, 0.48, 0, 0.5, 0, darkWood);
    this.crateLid = lid;
    for (let i = 0; i < 3; i += 1) addBox(this.crate, 0.03, 0.45, 0.47, -0.21 + i * 0.21, 0.24, 0.001, darkWood);
    addBox(this.group, 0.45, 0.65, 0.28, 0.9, 0.36, -1.15, mat(0x3f4d55, { roughness: 0.95 }), [0, 0.22, 0]);
    addBox(this.group, 0.3, 0.12, 0.2, 0.9, 0.7, -1.15, mat(0x29343a, { roughness: 0.9 }), [0, 0.22, 0]);

    // 门外小灯：让帐篷在雪夜里有一个看得见的轮廓
    const porchPole = new THREE.Group();
    porchPole.position.set(-1.98, 0, -1.75);
    this.group.add(porchPole);
    addCylinder(porchPole, 0.028, 0.035, 1.45, 6, 0, 0.72, 0, wood);
    addBox(porchPole, 0.34, 0.035, 0.035, 0.16, 1.42, 0, wood);
    const porchLamp = new THREE.Group();
    porchLamp.position.set(0.3, 1.35, 0);
    porchPole.add(porchLamp);
    const porchGlass = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.19, 0.14), new THREE.MeshBasicMaterial({ color: 0xffcf8e, transparent: true, opacity: 0.92 }));
    porchLamp.add(porchGlass);
    addBox(porchLamp, 0.19, 0.035, 0.19, 0, 0.12, 0, metal);
    addBox(porchLamp, 0.17, 0.03, 0.17, 0, -0.12, 0, metal);
    const porchLight = new THREE.PointLight(0xffb76c, 5.8, 8.0, 2);
    // 放在门口内侧：既能照亮帐篷内部，也会从掀开的门帘漏到雪地上
    porchLight.position.set(0, 1.95, -1.3);
    this.group.add(porchLight);
    this.porchLight = porchLight;

    this.lantern = new THREE.Group();
    this.lantern.position.set(1.2, 0.72, 1.3);
    this.group.add(this.lantern);
    addCylinder(this.lantern, 0.07, 0.22, 0, 0, 0, metal);
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.07, 0.25, 8),
      new THREE.MeshBasicMaterial({ color: 0xffce86, transparent: true, opacity: 0.9 }),
    );
    glass.position.y = -0.16;
    this.lantern.add(glass);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 4, 12, Math.PI), metal);
    handle.position.y = 0.12;
    this.lantern.add(handle);
    this.lanternGlass = glass;
    this.lanternLight = new THREE.PointLight(0xffb86a, 5.2, 7.0, 2);
    this.lanternLight.position.set(0.2, 1.65, 0.8);
    this.lanternLight.visible = true;
    this.group.add(this.lanternLight);

    // 串灯
    for (let i = 0; i < 7; i += 1) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffca84, toneMapped: false }));
      bulb.position.set(-1.5 + i * 0.5, 1.5 + Math.sin(i / 6 * Math.PI) * 0.35, -1.15 + (i % 2) * 0.15);
      this.group.add(bulb);
    }
    // 门口的一串暖灯
    for (let i = 0; i < 9; i += 1) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffcc84, toneMapped: false }));
      bulb.position.set(-1.35 + i * 0.34, 2.38 - Math.sin((i / 8) * Math.PI) * 0.22, -1.98);
      this.group.add(bulb);
    }
    this.group.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  createFlap(side, outer, inner) {
    const flap = new THREE.Group();
    flap.position.set(side * 0.8, 0, 0);
    const panel = addBox(flap, 1.45, 1.72, 0.035, -side * 0.68, 0.87, 0, outer, [0, 0, side * 0.04]);
    panel.castShadow = true;
    addBox(flap, 1.36, 0.12, 0.04, -side * 0.68, 0.6, -0.03, inner);
    const tie = addBox(flap, 0.05, 0.18, 0.05, -side * 1.22, 0.95, -0.06, mat(0xc7a96f, { roughness: 0.95 }));
    tie.rotation.z = side * 0.3;
    return flap;
  }

  buildInteractions() {
    const doorSensor = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 1.8, 0.25),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    doorSensor.position.set(0, 0.9, -1.98);
    this.group.add(doorSensor);
    this.doorInteractable = {
      id: 'tent-door',
      object3D: doorSensor,
      range: 2.8,
      getPrompt: () => ({
        key: '左键',
        text: this.open ? '放下帐篷门帘' : '掀开帐篷门帘',
        sub: this.open ? '外面的雪会飘进来一点' : '里面有一盏暖灯和一张睡袋',
      }),
      primary: () => this.toggleDoor(),
      secondary: () => this.toggleDoor(),
    };
    this.world.addInteractable(this.doorInteractable);

    const sleepingBagSensor = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.3, 1.9),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    sleepingBagSensor.position.set(0, 0.22, 0.62);
    this.group.add(sleepingBagSensor);
    const sleepInteractable = {
      id: 'tent-sleeping-bag',
      object3D: sleepingBagSensor,
      range: 2.5,
      getPrompt: () => {
        if (this.game.player.pose !== 'stand') return null;
        if (!this.open && !this.isPlayerInside()) {
          return { key: '左键', text: '帐篷门帘关着', sub: '先在外面把门帘掀开' };
        }
        return {
          key: '左键',
          text: '躺进睡袋里',
          sub: '躺下以后按空格或移动键起身',
        };
      },
      primary: () => this.lieDown(),
      secondary: () => this.lieDown(),
    };
    this.world.addInteractable(sleepInteractable);

    const lanternSensor = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
    lanternSensor.position.set(1.2, 0.9, 1.3);
    this.group.add(lanternSensor);
    this.world.addInteractable({
      id: 'tent-lantern',
      object3D: lanternSensor,
      range: 2.4,
      getPrompt: () => ({ key: '左键', text: this.lanternOn ? '关掉帐篷灯' : '点亮帐篷灯', sub: '在雪夜里像一颗小小的橙子' }),
      primary: () => this.toggleLantern(),
      secondary: () => this.toggleLantern(),
    });

    const stoveSensor = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
    stoveSensor.position.set(-1.25, 0.4, 1.38);
    this.group.add(stoveSensor);
    this.world.addInteractable({
      id: 'tent-stove',
      object3D: stoveSensor,
      range: 2.3,
      getPrompt: () => ({ key: '左键', text: this.stoveOn ? '关小露营炉' : '点燃露营炉', sub: '水壶里还有半壶水' }),
      primary: () => this.toggleStove(),
      secondary: () => this.toggleStove(),
    });

    const crateSensor = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.6, 0.55), new THREE.MeshBasicMaterial({ visible: false }));
    crateSensor.position.set(1.2, 0.3, 1.3);
    this.group.add(crateSensor);
    this.world.addInteractable({
      id: 'tent-crate',
      object3D: crateSensor,
      range: 2.2,
      getPrompt: () => ({ key: '左键', text: this.crateOpened ? '看看木箱里还有什么' : '打开野营木箱', sub: '也许有人留了热可可' }),
      primary: () => this.openCrate(),
      secondary: () => this.openCrate(),
    });

    const bookSensor = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.35), new THREE.MeshBasicMaterial({ visible: false }));
    bookSensor.position.set(-1.18, 0.64, 0.2);
    this.group.add(bookSensor);
    this.world.addInteractable({
      id: 'tent-book',
      object3D: bookSensor,
      range: 2.1,
      getPrompt: () => ({ key: '左键', text: '翻一翻桌上的书', sub: '一本关于北方森林的旧书' }),
      primary: () => {
        this.game.audio.playSoftClick(0.015);
        this.game.ui.showToast('书里夹着一片干枯的松针。上面写着：“雪落下来的时候，时间会变慢。”', 4200);
      },
    });
  }

  addColliders() {
    const baseY = this.group.position.y;
    const cx = this.group.position.x;
    const cz = this.group.position.z;
    const add = (minX, maxX, minZ, maxZ, minY, maxY, tag) => this.world.addCollider({
      type: 'box', minX: cx + minX, maxX: cx + maxX, minZ: cz + minZ, maxZ: cz + maxZ, minY: baseY + minY, maxY: baseY + maxY, tag,
    });
    // 后墙和两侧
    add(-1.86, 1.86, 1.55, 1.9, 0.1, 2.2, 'tent-back');
    add(-1.9, -1.55, -1.9, 1.9, 0.1, 2.2, 'tent-left');
    add(1.55, 1.9, -1.9, 1.9, 0.1, 2.2, 'tent-right');
    // 门帘两侧
    add(-1.55, -0.68, -1.98, -1.68, 0.1, 2.2, 'tent-front-left');
    add(0.68, 1.55, -1.98, -1.68, 0.1, 2.2, 'tent-front-right');
    this.doorCollider = this.world.addCollider({
      type: 'box',
      minX: cx - 0.68, maxX: cx + 0.68,
      minZ: cz - 1.98, maxZ: cz - 1.62,
      minY: baseY + 0.1, maxY: baseY + 2.2,
      tag: 'tent-door',
    });
    // 桌子和木箱的小碰撞体
    add(-1.46, -0.74, -0.12, 0.48, 0.1, 0.7, 'tent-table');
    add(0.9, 1.5, 1.05, 1.55, 0.1, 0.6, 'tent-crate');
  }

  toggleDoor() {
    this.open = !this.open;
    this.doorCollider.enabled = !this.open;
    this.game.audio.playDoor();
    this.game.ui.showToast(this.open ? '门帘掀开了，里面的暖光漏出来。' : '门帘放下，帐篷里只剩下灯和雪声。', 2600);
  }

  toggleLantern() {
    this.lanternOn = !this.lanternOn;
    this.lanternLight.visible = this.lanternOn;
    this.lanternGlass.material.color.setHex(this.lanternOn ? 0xffce86 : 0x60594c);
    this.game.audio.playClick();
    this.game.ui.showToast(this.lanternOn ? '帐篷灯亮了。' : '帐篷灯熄灭了。', 1800);
  }

  toggleStove() {
    this.stoveOn = !this.stoveOn;
    this.burnerFlame.visible = this.stoveOn;
    this.game.audio.playItemUse(false);
    this.game.ui.showToast(this.stoveOn ? '露营炉发出很轻的蓝橙色火苗。' : '露营炉关掉了。', 2200);
  }

  openCrate() {
    this.crateOpened = !this.crateOpened;
    this.crateLid.rotation.x = this.crateOpened ? -0.9 : 0;
    this.game.audio.playDoor();
    if (this.crateOpened) {
      if (this.world.game.inventory.hasSpaceFor('cocoa', 1)) {
        this.world.game.inventory.add('cocoa', 1);
        this.world.game.ui.showToast('木箱里有一包热可可粉，还有一张写着“给赶路的人”的纸条。', 3600);
      } else {
        this.world.game.ui.showToast('木箱里有一包热可可粉，但背包已经满了。', 3000);
      }
    }
  }

  lieDown() {
    if (this.game.player.pose !== 'stand') return;
    if (!this.open && !this.isPlayerInside()) {
      this.game.ui.showToast('先把门帘掀开。', 1800);
      return;
    }
    const stand = new THREE.Vector3(this.group.position.x, this.group.position.y + 0.02, this.group.position.z - 1.1);
    this.game.player.setPose('lie', {
      eye: new THREE.Vector3(this.group.position.x, this.group.position.y + 0.48, this.group.position.z + 0.5),
      standPosition: stand,
      yaw: Math.PI,
      pitch: 0.55,
    });
    this.game.ui.showToast('睡袋里有淡淡的松木味。耳机里只剩雪和灯芯的声音。', 3600);
  }

  isPlayerInside() {
    const p = this.game.player.position;
    return Math.abs(p.x - this.group.position.x) < 1.45
      && p.z > this.group.position.z - 1.9
      && p.z < this.group.position.z + 1.8;
  }

  update(dt) {
    this.time += dt;
    const target = this.open ? 1 : 0;
    this.doorAnimation = damp(this.doorAnimation, target, 5, dt);
    this.leftFlap.rotation.y = -this.doorAnimation * 1.62;
    this.rightFlap.rotation.y = this.doorAnimation * 1.62;
    if (this.lanternOn) {
      this.lanternLight.intensity = 4.8 + Math.sin(this.time * 3.2) * 0.25;
      this.lanternGlass.material.opacity = 0.82 + Math.sin(this.time * 6.1) * 0.08;
    }
    if (this.stoveOn) {
      const t = this.time * 4;
      this.steam.forEach((sprite, i) => {
        sprite.position.y = 0.62 + ((this.time * 0.35 + i * 0.16) % 0.8);
        sprite.position.x = 0.04 + Math.sin(this.time * 1.8 + i) * 0.05;
        sprite.material.opacity = 0.12 + (1 - ((this.time * 0.35 + i * 0.16) % 0.8) / 0.8) * 0.22;
      });
      this.burnerFlame.scale.setScalar(0.92 + Math.sin(t) * 0.08);
    }
  }

  serialize() {
    return {
      open: this.open,
      lanternOn: this.lanternOn,
      stoveOn: this.stoveOn,
      crateOpened: this.crateOpened,
    };
  }

  restore(data) {
    if (!data) return;
    this.open = Boolean(data.open);
    this.lanternOn = data.lanternOn !== false;
    this.stoveOn = Boolean(data.stoveOn);
    this.crateOpened = Boolean(data.crateOpened);
    this.doorAnimation = this.open ? 1 : 0;
    this.doorCollider.enabled = !this.open;
    this.lanternLight.visible = this.lanternOn;
    this.lanternGlass.material.color.setHex(this.lanternOn ? 0xffce86 : 0x60594c);
    this.burnerFlame.visible = this.stoveOn;
    this.crateLid.rotation.x = this.crateOpened ? -0.9 : 0;
  }
}

function addMeshCup(parent, x, y, z, material) {
  const cup = new THREE.Group();
  cup.position.set(x, y, z);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.12, 10), material);
  body.position.y = 0.06;
  cup.add(body);
  parent.add(cup);
  return cup;
}
