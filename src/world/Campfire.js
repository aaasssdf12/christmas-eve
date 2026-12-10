import * as THREE from 'three';
import { makeBarkTexture, makeFabricTexture, makeGlowTexture, makeSoftCircleTexture, makeCanvasTexture, mulberry32, mergeStaticMeshes, TAU, clamp, damp } from '../utils.js';
import { ITEMS, createItemMesh } from '../data/items.js';

const FIRE_SLOTS = [
  { x: -0.28, z: 0.22, angle: 0.4 },
  { x: 0.18, z: -0.18, angle: -0.8 },
  { x: 0.38, z: 0.26, angle: 1.5 },
];

const flameVertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const flameFragment = `
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      value += noise(p) * amp;
      p = p * 2.07 + 9.2;
      amp *= 0.5;
    }
    return value;
  }

  void main() {
    vec2 p = vUv;
    float n = fbm(vec2(p.x * 2.5 + p.y * 1.5, p.y * 3.6 - uTime * 1.8));
    float sway = sin(p.y * 5.0 + uTime * 1.7) * 0.07 * (1.0 - p.y);
    float width = mix(0.53, 0.19, pow(p.y, 0.62));
    float column = smoothstep(width, width * 0.15, abs(p.x - 0.5 + sway));
    float top = smoothstep(1.0, 0.12, p.y);
    float tongue = smoothstep(0.2, 0.8, n + (1.0 - p.y) * 0.28);
    float baseGlow = smoothstep(0.35, 0.0, p.y) * smoothstep(0.38, 0.0, abs(p.x - 0.5));
    float alpha = column * top * (0.28 + tongue * 0.9) * uIntensity;
    alpha += baseGlow * 0.35 * uIntensity;
    if (alpha < 0.008) discard;
    vec3 outer = vec3(0.8, 0.1, 0.008);
    vec3 inner = vec3(1.0, 0.38, 0.035);
    vec3 core = vec3(1.0, 0.68, 0.2);
    vec3 color = mix(outer, inner, smoothstep(0.05, 0.65, 1.0 - p.y));
    color = mix(color, core, smoothstep(0.58, 1.0, tongue) * (1.0 - p.y * 0.55) * 0.7);
    alpha = clamp(alpha, 0.0, 1.0) * 0.58;
    gl_FragColor = vec4(color, alpha);
  }
`;

export class Campfire {
  constructor(world) {
    this.world = world;
    this.scene = world.scene;
    this.group = new THREE.Group();
    this.group.name = 'Campfire';
    this.group.position.copy(world.positions.fire);
    this.scene.add(this.group);
    this.fuel = 0.84;
    this.lit = true;
    this.intensity = 0.8;
    this.time = 0;
    this.slots = FIRE_SLOTS.map((slot) => ({
      ...slot,
      state: null,
      elapsed: 0,
      visual: null,
      interactable: null,
    }));
    this.embers = null;
    this.smoke = [];
    this.random = mulberry32(81223);
    this.build();
    this.buildFire();
    this.buildBenches();
    this.buildKettle();
    this.addCollider();
    this.registerFireInteractable();
    // 火焰、烟、火星和核心辉光保持独立；石圈、柴堆和烤架合批
    mergeStaticMeshes(this.group, {
      exclude: [this.coreEmber, ...this.benches],
    });
    this.registerBenchInteractions();
  }

  registerBenchInteractions() {
    const fireWorld = new THREE.Vector3(
      this.world.positions.fire.x,
      this.world.getBaseGroundHeight(this.world.positions.fire.x, this.world.positions.fire.z),
      this.world.positions.fire.z,
    );
    this.benches.forEach((bench, index) => {
      const world = bench.getWorldPosition(new THREE.Vector3());
      const yaw = Math.atan2(-(fireWorld.x - world.x), -(fireWorld.z - world.z));
      const seatGround = this.world.getBaseGroundHeight(world.x, world.z);
      const interactable = {
        id: `campfire-bench-${index}`,
        object3D: bench,
        range: 2.6,
        getPrompt: () => {
          if (this.world.game.player.pose !== 'stand') return null;
          return {
            key: '左键',
            text: index === 0 ? '坐在铺着毯子的长椅上' : '在篝火边坐下',
            sub: '坐下以后按空格或移动键起身',
          };
        },
        primary: () => {
          const game = this.world.game;
          if (game.player.pose !== 'stand') return;
          const eye = new THREE.Vector3(world.x, seatGround + 1.3, world.z);
          game.player.setPose('sit', {
            eye,
            standPosition: game.player.position.clone(),
            yaw,
            pitch: -0.07,
          });
          game.player.playAction('warm', 1.4);
          game.audio.playSoftClick(0.018);
          game.ui.showToast('坐下以后，火光正好落在膝盖上。', 2600);
        },
        secondary: () => {
          const game = this.world.game;
          if (game.player.pose !== 'stand') return;
          game.player.setPose('sit', {
            eye: new THREE.Vector3(world.x, seatGround + 1.3, world.z),
            standPosition: game.player.position.clone(),
            yaw,
            pitch: -0.07,
          });
          game.player.playAction('warm', 1.4);
          game.audio.playSoftClick(0.018);
        },
      };
      this.world.addInteractable(interactable);
    });
  }

  addCollider() {
    this.world.addCollider({
      type: 'circle',
      x: this.world.positions.fire.x,
      z: this.world.positions.fire.z,
      radius: 1.02,
      maxY: 1.6,
      tag: 'campfire',
    });
  }

  build() {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x424c4d, roughness: 0.98, metalness: 0 });
    const rockGeometry = new THREE.DodecahedronGeometry(0.165, 0);
    const random = this.random;
    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * TAU + random() * 0.12;
      const radius = 0.98 + random() * 0.14;
      const stone = new THREE.Mesh(rockGeometry, rockMat);
      stone.position.set(Math.cos(angle) * radius, 0.09 + random() * 0.035, Math.sin(angle) * radius);
      stone.rotation.set(random() * TAU, random() * TAU, random() * TAU);
      stone.scale.set(1.0 + random() * 0.45, 0.62 + random() * 0.22, 0.9 + random() * 0.35);
      stone.castShadow = true;
      stone.receiveShadow = true;
      this.group.add(stone);
    }

    const ash = new THREE.Mesh(
      new THREE.CircleGeometry(0.9, 32),
      new THREE.MeshStandardMaterial({ color: 0x28211c, roughness: 1, transparent: true, opacity: 0.92 }),
    );
    ash.rotation.x = -Math.PI / 2;
    ash.position.y = 0.025;
    this.group.add(ash);

    const bark = makeBarkTexture();
    const logMat = new THREE.MeshStandardMaterial({ color: 0x5a402c, map: bark, roughness: 0.95 });
    const charMat = new THREE.MeshStandardMaterial({ color: 0x231b16, roughness: 0.98, emissive: 0x241108, emissiveIntensity: 0.55 });
    for (let i = 0; i < 4; i += 1) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 1.05, 7), i % 2 ? logMat : charMat);
      log.position.set((i - 1.5) * 0.11, 0.17 + i * 0.022, 0);
      log.rotation.set(0, (i / 4) * Math.PI + 0.2, Math.PI / 2);
      log.rotation.y = (i / 4) * Math.PI;
      log.castShadow = true;
      log.receiveShadow = true;
      this.group.add(log);
    }

    const grate = new THREE.Group();
    grate.position.y = 1.36;
    const metal = new THREE.MeshStandardMaterial({ color: 0x4b4b48, roughness: 0.5, metalness: 0.72 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.025, 6, 20), metal);
    ring.rotation.x = Math.PI / 2;
    grate.add(ring);
    for (let i = 0; i < 7; i += 1) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.05, 5), metal);
      bar.position.y = 0.015;
      bar.position.x = -0.42 + i * 0.14;
      bar.rotation.z = Math.PI / 2;
      grate.add(bar);
    }
    for (let i = 0; i < 4; i += 1) {
      const angle = (i / 4) * TAU + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.75, 5), metal);
      leg.position.set(Math.cos(angle) * 0.44, -0.37, Math.sin(angle) * 0.44);
      leg.rotation.z = Math.cos(angle) * 0.16;
      leg.rotation.x = -Math.sin(angle) * 0.16;
      grate.add(leg);
    }
    grate.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    this.group.add(grate);
    this.grate = grate;
  }

  buildFire() {
    this.buildFlameSprites();
    this.fireLight = new THREE.PointLight(0xff8c3d, 22, 17, 2);
    this.fireLight.position.set(0, 0.9, 0);
    this.fireLight.castShadow = false;
    this.group.add(this.fireLight);

    this.coreEmber = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 10, 6),
      new THREE.MeshBasicMaterial({ color: 0xff6d1a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.coreEmber.position.y = 0.14;
    this.coreEmber.scale.set(1.3, 0.42, 1);
    this.group.add(this.coreEmber);

    this.buildEmbers();
    this.buildSmoke();
  }

  buildFlameSprites() {
    if (!this.flameTexture) {
      this.flameTexture = makeCanvasTexture(128, 256, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        const gradient = ctx.createLinearGradient(0, h, 0, 0);
        gradient.addColorStop(0, 'rgba(255,236,177,1)');
        gradient.addColorStop(0.28, 'rgba(255,176,72,1)');
        gradient.addColorStop(0.68, 'rgba(244,83,23,0.8)');
        gradient.addColorStop(1, 'rgba(170,29,5,0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.moveTo(w * 0.5, h * 0.98);
        ctx.bezierCurveTo(w * 0.18, h * 0.76, w * 0.28, h * 0.43, w * 0.44, h * 0.3);
        ctx.bezierCurveTo(w * 0.52, h * 0.15, w * 0.66, h * 0.23, w * 0.68, h * 0.38);
        ctx.bezierCurveTo(w * 0.88, h * 0.3, w * 0.83, h * 0.57, w * 0.73, h * 0.64);
        ctx.bezierCurveTo(w * 0.82, h * 0.54, w * 0.9, h * 0.66, w * 0.79, h * 0.8);
        ctx.bezierCurveTo(w * 0.72, h * 0.9, w * 0.6, h * 0.96, w * 0.5, h * 0.98);
        ctx.closePath();
        ctx.fill();
        // 内焰
        const inner = ctx.createLinearGradient(0, h * 0.8, 0, h * 0.35);
        inner.addColorStop(0, 'rgba(255,249,215,1)');
        inner.addColorStop(0.55, 'rgba(255,213,112,0.9)');
        inner.addColorStop(1, 'rgba(255,152,45,0)');
        ctx.fillStyle = inner;
        ctx.beginPath();
        ctx.moveTo(w * 0.5, h * 0.86);
        ctx.bezierCurveTo(w * 0.32, h * 0.72, w * 0.4, h * 0.54, w * 0.5, h * 0.4);
        ctx.bezierCurveTo(w * 0.61, h * 0.52, w * 0.68, h * 0.67, w * 0.5, h * 0.86);
        ctx.closePath();
        ctx.fill();
      }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 1 });
    }
    this.flameSprites = [];
    const definitions = [
      { x: -0.08, z: 0.08, scale: 0.85, opacity: 0.72, color: 0xff9a3d, rise: 0.05, speed: 1.6 },
      { x: 0.1, z: -0.04, scale: 0.72, opacity: 0.68, color: 0xffb255, rise: 0.12, speed: 1.35 },
      { x: -0.18, z: -0.12, scale: 0.58, opacity: 0.62, color: 0xff7b21, rise: 0.18, speed: 1.9 },
      { x: 0.17, z: 0.1, scale: 0.52, opacity: 0.58, color: 0xffd074, rise: 0.07, speed: 1.5 },
      { x: 0, z: 0, scale: 0.62, opacity: 0.8, color: 0xffecb0, rise: 0.02, speed: 2.1 },
    ];
    definitions.forEach((definition, index) => {
      const material = new THREE.SpriteMaterial({
        map: this.flameTexture,
        color: definition.color,
        transparent: true,
        opacity: definition.opacity,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(definition.x, 0.45, definition.z);
      sprite.scale.set(definition.scale, definition.scale * 2.0, 1);
      sprite.renderOrder = 5;
      sprite.userData = {
        ...definition,
        phase: this.random() * TAU,
        index,
      };
      sprite.raycast = () => {};
      this.group.add(sprite);
      this.flameSprites.push(sprite);
    });
    // 一圈暖色底光
    this.fireGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture('rgba(255,214,145,0.95)', 'rgba(255,105,17,0)', 128),
      color: 0xff7d25,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.fireGlow.position.set(0, 0.35, 0);
    this.fireGlow.scale.set(2.4, 1.7, 1);
    this.fireGlow.renderOrder = 3;
    this.group.add(this.fireGlow);
  }

  updateFlames(dt) {
    if (!this.flameSprites) return;
    const intensity = this.lit ? this.intensity : 0;
    for (const sprite of this.flameSprites) {
      const data = sprite.userData;
      data.phase += dt * data.speed;
      const t = data.phase;
      const flicker = 0.72 + Math.sin(t * 2.1) * 0.14 + Math.sin(t * 5.7) * 0.08;
      const baseY = 0.3 + data.rise;
      sprite.position.y = baseY + Math.sin(t * 1.25) * 0.1;
      sprite.position.x = data.x + Math.sin(t * 0.9 + data.index) * 0.035;
      sprite.position.z = data.z + Math.cos(t * 0.8 + data.index) * 0.025;
      const scale = data.scale * (0.76 + intensity * 0.55);
      sprite.scale.set(scale, scale * (1.8 + Math.sin(t * 1.8 + data.index) * 0.16), 1);
      sprite.material.opacity = data.opacity * intensity * flicker;
    }
    if (this.fireGlow) {
      this.fireGlow.material.opacity = 0.34 * intensity * (0.9 + Math.sin(this.time * 5.3) * 0.08);
      this.fireGlow.scale.set(2.2 + intensity * 0.5, 1.55 + intensity * 0.35, 1);
    }
  }

  buildEmbers() {
    const count = 46;
    const positions = new Float32Array(count * 3);
    this.emberData = [];
    for (let i = 0; i < count; i += 1) {
      this.emberData.push({
        x: (this.random() - 0.5) * 0.9,
        y: 0.25 + this.random() * 1.3,
        z: (this.random() - 0.5) * 0.9,
        speed: 0.25 + this.random() * 0.75,
        drift: (this.random() - 0.5) * 0.18,
        phase: this.random() * 10,
        life: this.random(),
      });
      positions[i * 3] = this.emberData[i].x;
      positions[i * 3 + 1] = this.emberData[i].y;
      positions[i * 3 + 2] = this.emberData[i].z;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0xffb14f,
      size: 0.035,
      map: makeGlowTexture('rgba(255,240,190,1)', 'rgba(255,114,17,0)', 64),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      opacity: 0.8,
    });
    this.embers = new THREE.Points(geometry, material);
    this.embers.frustumCulled = false;
    this.embers.renderOrder = 4;
    this.group.add(this.embers);
  }

  buildSmoke() {
    const texture = makeSoftCircleTexture('200,210,208', 64);
    for (let i = 0; i < 9; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: texture,
        color: 0x9ca9a7,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(material);
      sprite.scale.setScalar(0.8 + this.random() * 1.4);
      sprite.userData.phase = this.random();
      sprite.userData.speed = 0.12 + this.random() * 0.12;
      sprite.position.set((this.random() - 0.5) * 0.5, 1.2 + this.random() * 2.5, (this.random() - 0.5) * 0.4);
      sprite.raycast = () => {};
      this.group.add(sprite);
      this.smoke.push(sprite);
    }
  }

  buildBenches() {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3d27, roughness: 0.94 });
    const fabric = makeFabricTexture('#7c2f2e');
    const blanketMat = new THREE.MeshStandardMaterial({ map: fabric, roughness: 0.96, side: THREE.DoubleSide });
    const positions = [
      { x: 2.05, z: 1.25, angle: -1.15 },
      { x: -1.9, z: 1.45, angle: 1.12 },
      { x: 0.1, z: -2.3, angle: Math.PI },
    ];
    this.benches = [];
    for (let i = 0; i < positions.length; i += 1) {
      const bench = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 1.65, 7), woodMat);
      seat.rotation.z = Math.PI / 2;
      seat.position.y = 0.42;
      seat.castShadow = true;
      seat.receiveShadow = true;
      bench.add(seat);
      for (const side of [-0.58, 0.58]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.4, 6), woodMat);
        leg.position.set(side, 0.2, 0);
        leg.castShadow = true;
        bench.add(leg);
      }
      if (i === 0) {
        const blanket = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.55, 1, 1), blanketMat);
        blanket.position.set(0.15, 0.58, 0);
        blanket.rotation.x = -Math.PI / 2 + 0.12;
        blanket.rotation.z = 0.06;
        blanket.castShadow = true;
        bench.add(blanket);
      }
      bench.position.set(positions[i].x, 0, positions[i].z);
      bench.rotation.y = positions[i].angle;
      this.group.add(bench);
      this.benches.push(bench);
    }
  }

  buildKettle() {
    const group = new THREE.Group();
    group.position.set(0.92, 0.3, -0.28);
    group.scale.setScalar(0.75);
    const metal = new THREE.MeshStandardMaterial({ color: 0x353c3b, roughness: 0.38, metalness: 0.72 });
    const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 9), metal);
    kettle.scale.set(0.9, 0.72, 0.9);
    kettle.castShadow = true;
    group.add(kettle);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.04, 0.3, 7), metal);
    spout.position.set(0.2, 0.06, 0);
    spout.rotation.z = -0.9;
    group.add(spout);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 5, 12, Math.PI), metal);
    handle.position.y = 0.21;
    handle.rotation.z = 0.05;
    group.add(handle);
    this.group.add(group);
    this.kettle = group;
    const steamTex = makeSoftCircleTexture('225,235,233', 64);
    this.kettleSteam = [];
    for (let i = 0; i < 4; i += 1) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: steamTex,
        color: 0xd8e2df,
        opacity: 0,
        transparent: true,
        depthWrite: false,
      }));
      sprite.scale.setScalar(0.5 + i * 0.16);
      sprite.position.set(0.22 + i * 0.05, 0.45 + i * 0.15, 0.03);
      sprite.userData.phase = i * 0.23;
      group.add(sprite);
      this.kettleSteam.push(sprite);
    }
  }

  registerFireInteractable() {
    this.fireInteractable = {
      id: 'campfire',
      object3D: this.group,
      range: 3.35,
      getPrompt: () => this.getPrompt(),
      primary: () => this.primaryAction(),
      secondary: () => this.secondaryAction(),
    };
    this.world.addInteractable(this.fireInteractable);
  }

  getPrompt() {
    const inventory = this.world.game.inventory;
    const selectedId = inventory?.getSelectedId?.();
    const def = selectedId ? ITEMS[selectedId] : null;
    if (!selectedId && this.lit) {
      const ready = this.slots.find((slot) => slot.state === 'cooked' || slot.state === 'burnt');
      if (ready) {
        const displayId = this.finalId(ready);
        return {
          key: '左键',
          text: `取下${ITEMS[displayId]?.name || '食物'}`,
          sub: '烤架上还有食物',
        };
      }
      const cooking = this.slots.find((slot) => slot.state === 'raw');
      if (cooking) {
        const displayDef = ITEMS[cooking.id];
        return { key: '左键', text: `${displayDef?.name || '食物'}还在烤`, sub: '再等一会儿，或者把手伸近火边' };
      }
    }
    if (!this.lit) {
      if (selectedId === 'matches') {
        return { key: '左键', text: '重新点燃篝火', sub: '用一根火柴' };
      }
      if (selectedId === 'wood') {
        return { key: '左键', text: '把松木柴放进火堆', sub: '先要有一盒火柴' };
      }
      return { key: '左键', text: '篝火熄灭了', sub: '需要火柴和木柴' };
    }
    if (def?.cookable) {
      return {
        key: '左键',
        text: `把${def.name}放上烤架`,
        sub: this.getFreeSlot() ? `火焰正旺 · 空位 ${this.getFreeSlotCount()}` : '烤架已经满了',
      };
    }
    if (selectedId === 'wood') {
      return { key: '左键', text: '添一根松木柴', sub: `火焰 ${Math.round(this.intensity * 100)}%` };
    }
    if (selectedId === 'matches') {
      return { key: '左键', text: '拨一拨火', sub: '让火烧得更旺' };
    }
    return { key: '左键', text: '在火边暖暖手', sub: '还能把食物放上烤架' };
  }

  primaryAction() {
    const game = this.world.game;
    const inventory = game.inventory;
    const selectedId = inventory?.getSelectedId?.();
    const def = selectedId ? ITEMS[selectedId] : null;
    if (selectedId === 'matches') {
      if (!this.lit) {
        this.lit = true;
        this.fuel = Math.max(0.28, this.fuel);
        inventory.consumeSelected(1);
        game.audio.playItemUse(false);
        game.ui.showToast('火柴擦亮，篝火重新烧起来了。');
      } else {
        this.fuel = clamp(this.fuel + 0.1, 0, 1.2);
        inventory.consumeSelected(1);
        game.audio.playItemUse(false);
        game.ui.showToast('火舌被拨得更旺了一些。');
      }
      return;
    }
    if (selectedId === 'wood') {
      if (!this.lit) {
        game.ui.showToast('得先用火柴点燃。');
        return;
      }
      this.fuel = clamp(this.fuel + 0.37, 0, 1.2);
      this.intensity = clamp(0.35 + this.fuel * 0.7, 0, 1);
      inventory.consumeSelected(1);
      game.audio.playItemUse(false);
      game.audio.playCrackle();
      game.ui.showToast('松木柴落进火里，火星跳了起来。');
      return;
    }
    if (def?.cookable) {
      const slot = this.getFreeSlot();
      if (!slot) {
        game.ui.showToast('烤架已经放满了。');
        return;
      }
      inventory.consumeSelected(1);
      this.placeFood(slot, selectedId);
      game.audio.playCookSizzle(1.5);
      game.ui.showToast(`把${def.name}放上了烤架。`);
      return;
    }
    if (!this.lit) {
      game.ui.showToast('火已经熄了，需要火柴和木柴。');
      return;
    }
    const ready = this.slots.find((slot) => slot.state === 'cooked' || slot.state === 'burnt');
    if (ready) {
      this.takeFood(ready);
      return;
    }
    if (this.slots.some((slot) => slot.state === 'raw')) {
      game.player.playAction('warm', 1.8);
      game.ui.showToast('再等一会儿，香味已经出来了。', 2000);
      return;
    }
    game.player.playAction('warm', 2.8);
    game.audio.playCrackle();
    game.ui.showToast('火光暖着手心，雪声好像也轻了一点。');
  }

  secondaryAction() {
    const game = this.world.game;
    if (!this.lit) return;
    if (this.world.game.inventory?.getSelectedId?.() === 'wood') {
      this.primaryAction();
    } else {
      game.player.playAction('warm', 2.2);
    }
  }

  getFreeSlot() {
    return this.slots.find((slot) => !slot.state);
  }

  getFreeSlotCount() {
    return this.slots.filter((slot) => !slot.state).length;
  }

  createSlotVisual(slot) {
    slot.visual = new THREE.Group();
    slot.visual.position.set(slot.x, 1.34, slot.z);
    slot.visual.rotation.y = slot.angle;
    slot.foodMount = new THREE.Group();
    slot.visual.add(slot.foodMount);
    const hitbox = new THREE.Mesh(
      new THREE.SphereGeometry(0.29, 8, 6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
    );
    hitbox.position.y = 0.1;
    hitbox.name = 'CookHitbox';
    slot.visual.add(hitbox);
    this.group.add(slot.visual);
    return hitbox;
  }

  placeFood(slot, id) {
    const def = ITEMS[id];
    slot.state = 'raw';
    slot.id = id;
    slot.elapsed = 0;
    const hitbox = this.createSlotVisual(slot);
    const interactable = {
      id: `cook-slot-${this.slots.indexOf(slot)}`,
      object3D: hitbox,
      range: 3.3,
      getPrompt: () => this.getFoodPrompt(slot),
      primary: () => this.takeFood(slot),
      secondary: () => this.takeFood(slot),
    };
    slot.interactable = interactable;
    this.world.addInteractable(interactable);
    this.updateSlotVisual(slot);
    this.world.game?.ui?.showToast(`${def.name}开始烤了。`);
  }

  getFoodPrompt(slot) {
    const cookDef = ITEMS[slot.id] || ITEMS.sausage;
    const displayId = this.finalId(slot);
    const displayDef = ITEMS[displayId] || cookDef;
    const cookTime = cookDef.cookTime || 20;
    const status = slot.state === 'raw' ? (this.lit ? '正在烤制' : '火灭了，烤制暂停') : slot.state === 'cooked' ? '刚刚好，可以吃了' : '已经烤焦了';
    return {
      key: '左键',
      text: `取下${displayDef.name}`,
      sub: status,
      cook: {
        name: displayDef.name,
        icon: displayDef.icon,
        percent: Math.min(1, slot.elapsed / (slot.state === 'burnt' ? (cookDef.burnTime || 50) : cookTime)),
        hint: status,
        state: slot.state,
      },
    };
  }

  takeFood(slot) {
    if (!slot.state) return;
    const game = this.world.game;
    const inventory = game.inventory;
    const finalId = this.finalId(slot);
    if (!inventory.hasSpaceFor(finalId, 1)) {
      game.ui.showToast('背包已经满了，先腾出一点空间吧。');
      return;
    }
    const def = ITEMS[finalId];
    inventory.add(finalId, 1);
    game.audio.playPickup();
    game.ui.showToast(`取下了${def.name}。`);
    if (slot.interactable) {
      this.world.removeInteractable(slot.interactable);
      slot.interactable = null;
    }
    if (slot.visual) {
      this.group.remove(slot.visual);
      slot.visual = null;
      slot.foodMount = null;
    }
    slot.state = null;
    slot.id = null;
    slot.elapsed = 0;
  }

  finalId(slot) {
    if (slot.state === 'burnt') {
      const def = ITEMS[slot.id];
      return def?.burnt || slot.id;
    }
    if (slot.state === 'cooked') {
      const def = ITEMS[slot.id];
      return def?.cookable || slot.id;
    }
    return slot.id;
  }

  updateSlotVisual(slot) {
    if (!slot.visual || !slot.foodMount) return;
    const targetId = this.finalId(slot);
    if (slot.visual.userData.currentId === targetId && slot.visual.userData.currentState === slot.state) return;
    slot.visual.userData.currentId = targetId;
    slot.visual.userData.currentState = slot.state;
    slot.foodMount.clear();
    const mesh = createItemMesh(targetId, { scale: 0.82 });
    mesh.position.y = 0.02;
    slot.foodMount.add(mesh);
    if (slot.state === 'burnt') {
      const smokeMat = new THREE.SpriteMaterial({
        map: makeSoftCircleTexture('120,130,128', 32),
        color: 0x3d3a34,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(smokeMat);
      sprite.position.set(0, 0.22, 0);
      sprite.scale.setScalar(0.2);
      slot.foodMount.add(sprite);
    }
  }

  update(dt) {
    this.time += dt;
    if (this.lit) {
      this.fuel = Math.max(0, this.fuel - dt / 1450);
      if (this.fuel <= 0.001) {
        this.fuel = 0;
        this.lit = false;
        this.intensity = 0;
        this.world.game?.ui?.showToast('篝火慢慢熄灭了。');
      }
    }
    this.intensity = damp(this.intensity, this.lit ? clamp(0.34 + this.fuel * 0.72, 0.12, 1.08) : 0, 3, dt);
    const flicker = 0.86 + Math.sin(this.time * 9.1) * 0.04 + Math.sin(this.time * 23.7 + 1.4) * 0.025 + Math.sin(this.time * 4.3) * 0.03;
    this.updateFlames(dt);
    if (this.fireLight) {
      this.fireLight.intensity = this.lit ? 16 * this.intensity * flicker + 4 : 0;
      this.fireLight.position.x = Math.sin(this.time * 7.1) * 0.05;
      this.fireLight.position.z = Math.cos(this.time * 5.8) * 0.05;
    }
    if (this.coreEmber) this.coreEmber.material.opacity = this.lit ? 0.2 + this.intensity * 0.22 + Math.sin(this.time * 6) * 0.025 : 0;
    this.updateEmbers(dt);
    this.updateSmoke(dt);
    this.updateFood(dt);
    this.updateKettle(dt);
  }

  updateEmbers(dt) {
    if (!this.embers) return;
    const positions = this.embers.geometry.attributes.position.array;
    for (let i = 0; i < this.emberData.length; i += 1) {
      const ember = this.emberData[i];
      ember.life -= dt * ember.speed * (0.25 + this.intensity * 0.45);
      if (ember.life <= 0 || ember.y > 2.7) {
        ember.x = (this.random() - 0.5) * 0.8;
        ember.y = 0.2 + this.random() * 0.35;
        ember.z = (this.random() - 0.5) * 0.8;
        ember.life = 1;
      }
      ember.y += dt * (0.22 + ember.speed * 0.5) * (0.5 + this.intensity);
      ember.x += Math.sin(this.time * 2.1 + ember.phase) * dt * 0.08 + ember.drift * dt;
      ember.z += Math.cos(this.time * 1.7 + ember.phase) * dt * 0.06;
      positions[i * 3] = ember.x;
      positions[i * 3 + 1] = ember.y;
      positions[i * 3 + 2] = ember.z;
    }
    this.embers.geometry.attributes.position.needsUpdate = true;
    this.embers.material.opacity = this.lit ? 0.28 + this.intensity * 0.62 : 0;
  }

  updateSmoke(dt) {
    for (let i = 0; i < this.smoke.length; i += 1) {
      const sprite = this.smoke[i];
      sprite.userData.phase += dt * sprite.userData.speed;
      if (sprite.userData.phase > 1) sprite.userData.phase -= 1;
      const t = sprite.userData.phase;
      sprite.position.y = 1.25 + t * 3.2;
      sprite.position.x = Math.sin(t * 5 + i * 2) * 0.3;
      sprite.position.z = Math.cos(t * 4 + i) * 0.2;
      sprite.scale.setScalar(0.65 + t * 2.1);
      sprite.material.opacity = this.lit ? Math.sin(t * Math.PI) * 0.09 * (0.4 + this.intensity) : 0;
    }
  }

  updateKettle(dt) {
    if (!this.lit) {
      this.kettleSteam.forEach((sprite) => { sprite.material.opacity = 0; });
      return;
    }
    this.kettleSteam.forEach((sprite, index) => {
      sprite.userData.phase += dt * 0.25;
      if (sprite.userData.phase > 1) sprite.userData.phase -= 1;
      const t = sprite.userData.phase;
      sprite.position.y = 0.45 + t * 0.85;
      sprite.position.x = 0.22 + Math.sin(t * 4 + index) * 0.08;
      sprite.material.opacity = Math.sin(t * Math.PI) * 0.14;
    });
  }

  updateFood(dt) {
    for (const slot of this.slots) {
      if (!slot.state) continue;
      if (this.lit && slot.state !== 'burnt') {
        const def = ITEMS[slot.id];
        slot.elapsed += dt * (0.32 + this.intensity * 1.1);
        if (slot.elapsed >= (def.burnTime || 50)) {
          slot.state = 'burnt';
          this.updateSlotVisual(slot);
          this.world.game?.audio?.playCookSizzle(0.4);
        } else if (slot.elapsed >= (def.cookTime || 20) && slot.state === 'raw') {
          slot.state = 'cooked';
          this.updateSlotVisual(slot);
          this.world.game?.audio?.playCookSizzle(0.8);
          if (this.world.game?.player.position.distanceTo(this.group.position) < 7) {
            this.world.game?.ui?.showToast(`${def.name}烤好了。`);
          }
        }
      }
      if (slot.visual) {
        slot.visual.position.y = 1.34 + Math.sin(this.time * 2 + slot.angle) * 0.004;
      }
    }
  }

  serialize() {
    return {
      fuel: this.fuel,
      lit: this.lit,
      slots: this.slots.map((slot) => (slot.state ? { id: slot.id, state: slot.state, elapsed: slot.elapsed } : null)),
    };
  }

  restore(data) {
    if (!data) return;
    this.fuel = clamp(Number(data.fuel) ?? 0.84, 0, 1.2);
    this.lit = data.lit !== false;
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot.interactable) {
        this.world.removeInteractable(slot.interactable);
        slot.interactable = null;
      }
      if (slot.visual) {
        this.group.remove(slot.visual);
        slot.visual = null;
      }
      slot.state = null;
      slot.id = null;
      slot.elapsed = 0;
    }
    if (Array.isArray(data.slots)) {
      data.slots.forEach((saved, index) => {
        if (!saved || !this.slots[index]) return;
        const slot = this.slots[index];
        slot.id = saved.id;
        slot.state = saved.state;
        slot.elapsed = saved.elapsed;
        const hitbox = this.createSlotVisual(slot);
        const interactable = {
          id: `cook-slot-${index}`,
          object3D: hitbox,
          range: 3.3,
          getPrompt: () => this.getFoodPrompt(slot),
          primary: () => this.takeFood(slot),
          secondary: () => this.takeFood(slot),
        };
        slot.interactable = interactable;
        this.world.addInteractable(interactable);
        this.updateSlotVisual(slot);
      });
    }
    this.intensity = this.lit ? clamp(0.34 + this.fuel * 0.72, 0.12, 1.08) : 0;
  }
}
