import * as THREE from 'three';
import { Terrain, terrainHeight, WORLD } from './terrain.js';
import { Sky } from './sky.js';
import { Snow } from './snow.js';
import { Forest } from './forest.js';
import { ChristmasTree } from './ChristmasTree.js';
import { Campfire } from './Campfire.js';
import { Cat } from './Cat.js';
import { Tent } from './Tent.js';
import { RV } from './RV.js';
import { Railway } from './Train.js';
import { Weather } from '../systems/Weather.js';
import {
  makeCanvasTexture,
  makeWoodTexture,
  makeSoftCircleTexture,
  makeFootprintTexture,
  clamp,
  lerp,
  TAU,
} from '../utils.js';
import { ITEMS } from '../data/items.js';
import { RV_BODY, RV_INNER } from './rvConfig.js';

const RV_FLOOR = 1.05;

export class World {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.camera = game.camera;
    this.positions = {
      tree: WORLD.tree.clone(),
      fire: WORLD.fire.clone(),
      cat: WORLD.cat.clone(),
      rv: WORLD.rv.clone(),
      trackX: WORLD.trackX,
      boundary: WORLD.boundaryRadius,
    };
    this.colliders = [];
    this.interactables = new Set();
    this.props = new THREE.Group();
    this.props.name = 'CampProps';
    this.scene.add(this.props);
    this.time = 0;

    this.weather = new Weather({
      onChange: (state, name) => this.onWeatherChange(state, name),
    });

    this.sky = new Sky(this.scene);
    this.terrain = new Terrain();
    this.scene.add(this.terrain.group);
    this.snow = new Snow(this.scene, game.settings.quality);
    this.forest = new Forest(this.scene);
    for (const collider of this.forest.colliders) this.addCollider(collider);
    this.christmasTree = new ChristmasTree(this);
    this.campfire = new Campfire(this);
    this.cat = new Cat(this);
    this.tent = new Tent(this);
    this.rv = new RV(this);
    this.railway = new Railway(this);
    this.buildProps();
    this.buildSnowPiles();
    this.buildFootprints();
    this.applyWeather(true);
    this.applyWeatherToUI();
  }

  addCollider(collider) {
    const normalized = { enabled: true, ...collider };
    this.colliders.push(normalized);
    return normalized;
  }

  addInteractable(interactable) {
    this.interactables.add(interactable);
    if (interactable.object3D) {
      interactable.object3D.traverse((child) => {
        child.userData.interactable = interactable;
      });
    }
    return interactable;
  }

  removeInteractable(interactable) {
    if (!interactable) return;
    this.interactables.delete(interactable);
    if (interactable.object3D) {
      interactable.object3D.traverse((child) => {
        if (child.userData.interactable === interactable) delete child.userData.interactable;
      });
    }
  }

  onWeatherChange(state, name) {
    const ui = this.game.ui;
    if (!ui || !this.game.started) return;
    ui.showToast(state.description, 3600);
    if (name !== 'clear') {
      ui.showTutorial(`<b>${state.label}</b><br>${state.description}`, 4200);
    }
  }

  applyWeather(force = false) {
    const state = this.weather.current;
    if (!this.scene.fog) {
      this.scene.fog = new THREE.FogExp2(state.fogColor, state.fogDensity);
    }
    this.scene.fog.color.copy(state.fogColorValue || new THREE.Color(state.fogColor));
    this.scene.fog.density = state.fogDensity;
    if (this.game.renderer) {
      this.game.renderer.toneMappingExposure = state.exposure;
    }
  }

  applyWeatherToUI() {
    if (!this.game.ui) return;
    this.game.ui.updateWeather?.({
      label: this.weather.current.label,
      icon: this.weather.current.icon,
      remaining: this.weather.remaining,
      duration: 9 * 60,
      intensity: this.weather.current.key,
    });
  }

  buildProps() {
    this.buildWelcomeSign();
    this.buildSnowman();
    this.buildWoodpile();
    this.buildMiscellaneous();
  }

  buildSnowPiles() {
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xe1edf0, roughness: 0.93 });
    const iceMat = new THREE.MeshStandardMaterial({ color: 0xc9e4ea, roughness: 0.4, metalness: 0.1 });
    const locations = [
      [-1.1, 15.2, 1.2],
      [9.2, 17.0, 0.9],
      [-16.8, 18.3, 0.8],
    ];
    locations.forEach(([x, z, size], index) => {
      const group = new THREE.Group();
      group.position.set(x, terrainHeight(x, z), z);
      const mound = new THREE.Mesh(new THREE.SphereGeometry(size, 14, 8), snowMat);
      mound.scale.set(1.2, 0.22, 0.9);
      mound.position.y = 0.03;
      mound.receiveShadow = true;
      group.add(mound);
      for (let i = 0; i < 5; i += 1) {
        const lump = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12 + Math.random() * 0.12, 1), snowMat);
        lump.position.set((Math.random() - 0.5) * 1.3, 0.16, (Math.random() - 0.5) * 0.9);
        lump.castShadow = true;
        group.add(lump);
      }
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 2), iceMat);
      ball.position.set(0.24, 0.28, -0.18);
      group.add(ball);
      this.scene.add(group);
      const interactable = {
        id: `snow-pile-${index}`,
        object3D: group,
        range: 3.0,
        getPrompt: () => ({
          key: '左键',
          text: '团一个雪球',
          sub: '拿在手上，按左键就能扔出去',
        }),
        primary: () => {
          if (!this.game.inventory.hasSpaceFor('snowball', 1)) {
            this.game.ui.showToast('背包已经满了。');
            return;
          }
          this.game.inventory.add('snowball', 1);
          this.game.audio.playPickup();
          this.game.player.playAction('gather', 0.9);
          this.game.ui.showToast('雪在掌心压成了一个结实的雪球。', 2200);
        },
        secondary: () => {
          if (!this.game.inventory.hasSpaceFor('snowball', 1)) {
            this.game.ui.showToast('背包已经满了。');
            return;
          }
          this.game.inventory.add('snowball', 1);
          this.game.audio.playPickup();
          this.game.player.playAction('gather', 0.9);
          this.game.ui.showToast('又团了一个雪球。', 1800);
        },
      };
      this.addInteractable(interactable);
      if (index === 0) this.firstSnowPile = interactable;
    });
  }

  buildFootprints() {
    const texture = makeFootprintTexture();
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      color: 0x5f7c88,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    });
    this.footprintCount = 180;
    this.footprintIndex = 0;
    const geometry = new THREE.PlaneGeometry(0.22, 0.42);
    this.footprints = new THREE.InstancedMesh(geometry, material, this.footprintCount);
    this.footprints.name = 'SnowFootprints';
    this.footprints.renderOrder = 2;
    this.footprints.frustumCulled = false;
    const matrix = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.footprintCount; i += 1) this.footprints.setMatrixAt(i, matrix);
    this.footprints.instanceMatrix.needsUpdate = true;
    this.scene.add(this.footprints);
    this.footprintQuaternion = new THREE.Quaternion();
    this.footprintFlat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    this.footprintYawQuaternion = new THREE.Quaternion();
    this.footprintMatrix = new THREE.Matrix4();
    this.footprintScale = new THREE.Vector3(1, 1, 1);
    this.footprintPosition = new THREE.Vector3();
  }

  addFootprint(x, z, yaw, side = 0) {
    if (!this.footprints) return;
    const y = terrainHeight(x, z) + 0.022;
    this.footprintPosition.set(x, y, z);
    this.footprintYawQuaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw + (side ? 0.06 : -0.06));
    this.footprintQuaternion.copy(this.footprintYawQuaternion).multiply(this.footprintFlat);
    this.footprintMatrix.compose(this.footprintPosition, this.footprintQuaternion, this.footprintScale);
    this.footprints.setMatrixAt(this.footprintIndex, this.footprintMatrix);
    this.footprintIndex = (this.footprintIndex + 1) % this.footprintCount;
    this.footprints.instanceMatrix.needsUpdate = true;
  }

  buildWelcomeSign() {
    const group = new THREE.Group();
    group.position.set(6.3, 0, 15.8);
    group.rotation.y = 0.3;
    const wood = new THREE.MeshStandardMaterial({ map: makeWoodTexture(), color: 0xc4ad8b, roughness: 0.93 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3d2b20, roughness: 0.95 });
    for (const x of [-0.65, 0.65]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), dark);
      post.position.set(x, 1.1, 0);
      post.castShadow = true;
      group.add(post);
    }
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.95, 0.09), wood);
    board.position.set(0, 1.75, 0);
    board.castShadow = true;
    board.receiveShadow = true;
    group.add(board);
    const snow = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.08, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xd4e1e4, roughness: 0.9 }),
    );
    snow.position.set(0, 2.26, 0);
    group.add(snow);
    const textTexture = makeCanvasTexture(512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#3d2a1f';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#b99565';
      ctx.lineWidth = 8;
      ctx.strokeRect(18, 18, w - 36, h - 36);
      ctx.fillStyle = '#ead8b8';
      ctx.textAlign = 'center';
      ctx.font = 'bold 58px "Microsoft YaHei", sans-serif';
      ctx.fillText('松雪营地', w / 2, 106);
      ctx.font = '22px Georgia';
      ctx.fillStyle = '#c8aa7c';
      ctx.fillText('PINE & SNOW  ·  CHRISTMAS EVE', w / 2, 152);
      ctx.font = 'italic 20px Georgia';
      ctx.fillText('welcome in, the fire is warm', w / 2, 198);
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(1.64, 0.82),
      new THREE.MeshBasicMaterial({ map: textTexture }),
    );
    label.position.set(0, 1.75, 0.051);
    group.add(label);
    // 门牌小灯
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.14), new THREE.MeshBasicMaterial({ color: 0xffc47b, toneMapped: false }));
    lamp.position.set(-0.9, 2.25, 0.15);
    group.add(lamp);
    const glow = new THREE.PointLight(0xffb364, 4, 5, 2);
    glow.position.set(-0.9, 2.2, 0.2);
    glow.visible = false;
    group.add(glow);
    this.props.add(group);
    this.worldSign = group;
  }

  buildSnowman() {
    const group = new THREE.Group();
    group.position.set(4.6, 0, 10.8);
    group.rotation.y = 0.4;
    const snow = new THREE.MeshStandardMaterial({ color: 0xdce8e9, roughness: 0.9 });
    const coal = new THREE.MeshStandardMaterial({ color: 0x1c1d1c, roughness: 0.8 });
    const carrot = new THREE.MeshStandardMaterial({ color: 0xd3752c, roughness: 0.8 });
    const scarf = new THREE.MeshStandardMaterial({ color: 0x8b2f2e, roughness: 0.94 });
    const lower = new THREE.Mesh(new THREE.SphereGeometry(0.58, 16, 10), snow);
    lower.position.y = 0.58;
    lower.scale.set(1.05, 0.9, 0.95);
    lower.castShadow = true;
    lower.receiveShadow = true;
    group.add(lower);
    const middle = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 9), snow);
    middle.position.y = 1.32;
    middle.castShadow = true;
    middle.receiveShadow = true;
    group.add(middle);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 9), snow);
    head.position.y = 1.92;
    head.castShadow = true;
    group.add(head);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), coal);
      eye.position.set(side * 0.1, 2.0, -0.27);
      group.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 7), carrot);
    nose.position.set(0, 1.92, -0.34);
    nose.rotation.x = -Math.PI / 2;
    group.add(nose);
    for (let i = 0; i < 3; i += 1) {
      const button = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), coal);
      button.position.set(0, 1.18 + i * 0.2, -0.34);
      group.add(button);
    }
    const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.075, 7, 14), scarf);
    scarfRing.position.y = 1.66;
    scarfRing.rotation.x = Math.PI / 2;
    group.add(scarfRing);
    const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.58, 0.04), scarf);
    scarfTail.position.set(0.22, 1.4, -0.25);
    scarfTail.rotation.z = -0.18;
    group.add(scarfTail);
    // 树枝手臂
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.4, 1.35, 0);
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.9, 5), new THREE.MeshStandardMaterial({ color: 0x4b3827, roughness: 1 }));
      branch.rotation.z = side * 1.15;
      branch.position.x = side * 0.35;
      arm.add(branch);
      group.add(arm);
    }
    // 小帽子
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 12), coal);
    hatBrim.position.y = 2.17;
    group.add(hatBrim);
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.35, 10), coal);
    hat.position.y = 2.36;
    group.add(hat);
    const hatSnow = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.045, 12), snow);
    hatSnow.position.y = 2.55;
    group.add(hatSnow);
    this.props.add(group);
    this.snowman = group;
    this.addCollider({
      type: 'circle',
      x: group.position.x,
      z: group.position.z,
      radius: 0.7,
      maxY: 2.6,
      tag: 'snowman',
    });
  }

  buildWoodpile() {
    const group = new THREE.Group();
    group.position.set(11.2, 0, 5.9);
    group.rotation.y = -0.35;
    const bark = new THREE.MeshStandardMaterial({ color: 0x5b402b, roughness: 1 });
    const end = new THREE.MeshStandardMaterial({ color: 0xb08c5c, roughness: 0.92 });
    for (let i = 0; i < 7; i += 1) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.9, 7), bark);
      log.position.set((i % 3 - 1) * 0.24, 0.13 + Math.floor(i / 3) * 0.19, 0);
      log.rotation.z = Math.PI / 2 + (i % 2 ? 0.12 : -0.08);
      log.castShadow = true;
      group.add(log);
      const cap = new THREE.Mesh(new THREE.CircleGeometry(0.095, 7), end);
      cap.position.set(log.position.x + 0.45, log.position.y, 0);
      cap.rotation.y = Math.PI / 2;
      group.add(cap);
    }
    const snow = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.65), new THREE.MeshStandardMaterial({ color: 0xd4e1e3, roughness: 0.9 }));
    snow.position.y = 0.61;
    group.add(snow);
    this.props.add(group);
    this.woodpileGroup = group;
    this.woodpileStock = 6;
    const interactable = {
      id: 'woodpile',
      object3D: group,
      range: 2.8,
      getPrompt: () => ({
        key: '左键',
        text: this.woodpileStock > 0 ? '拿一根松木柴' : '柴堆空了',
        sub: this.woodpileStock > 0 ? `还剩 ${this.woodpileStock} 根，可以添到篝火里` : '明天再去林子里捡一些',
      }),
      primary: () => {
        if (this.woodpileStock <= 0) return;
        if (!this.game.inventory.hasSpaceFor('wood', 1)) {
          this.game.ui.showToast('背包已经满了。');
          return;
        }
        this.woodpileStock -= 1;
        this.game.inventory.add('wood', 1);
        this.game.audio.playPickup();
        this.game.ui.showToast('拿了一根干燥的松木柴。');
      },
      secondary: () => {
        if (this.woodpileStock <= 0) return;
        if (!this.game.inventory.hasSpaceFor('wood', 1)) {
          this.game.ui.showToast('背包已经满了。');
          return;
        }
        this.woodpileStock -= 1;
        this.game.inventory.add('wood', 1);
        this.game.audio.playPickup();
        this.game.ui.showToast('拿了一根干燥的松木柴。');
      },
    };
    this.addInteractable(interactable);
    this.woodpileInteractable = interactable;
  }

  buildMiscellaneous() {
    // 雪地里的一串小灯，从营地延伸到柴堆
    const postMat = new THREE.MeshStandardMaterial({ color: 0x4b3628, roughness: 0.95 });
    const points = [
      new THREE.Vector3(2.2, 0, 8.3),
      new THREE.Vector3(3.5, 0, 9.4),
      new THREE.Vector3(4.8, 0, 10.5),
      new THREE.Vector3(6.2, 0, 11.8),
    ];
    for (let i = 0; i < points.length; i += 1) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.9, 5), postMat);
      post.position.set(points[i].x, 0.45, points[i].z);
      this.props.add(post);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 6, 5),
        new THREE.MeshBasicMaterial({ color: 0xffcb82, toneMapped: false }),
      );
      bulb.position.set(points[i].x, 0.91, points[i].z);
      this.props.add(bulb);
    }
    // 一块大石头和几株枯草
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: 0x4c5556, roughness: 0.98 }),
    );
    rock.scale.set(1.1, 0.5, 0.8);
    rock.position.set(-12.5, 0.25, 4.8);
    rock.rotation.y = 0.6;
    rock.castShadow = true;
    this.props.add(rock);
    // 露营椅上的小毛毯已经由篝火场景完成
  }

  update(dt) {
    this.time += dt;
    this.weather.update(dt);
    this.applyWeather();
    this.updateVisuals(dt);
    this.updateAmbientUI();
  }

  updatePreview(dt) {
    this.time += dt;
    this.updateVisuals(dt);
    this.updateAmbientUI(true);
  }

  updateVisuals(dt) {
    this.sky.update(this.camera, dt, this.weather.current);
    this.snow.update(dt, this.camera, this.weather.current);
    this.christmasTree.update(dt, this.time);
    this.campfire.update(dt);
    this.cat.update(dt);
    this.tent.update(dt);
    this.rv.update(dt);
    if (this.railway) {
      this.railway.update(dt);
    }
    this.weather.applyToScene(this.scene);
  }

  updateAmbientUI(preview = false) {
    if (!this.game.ui) return;
    const state = this.weather.current;
    this.game.ui.updateWeather?.({
      label: state.label,
      icon: state.icon,
      remaining: this.weather.remaining,
      duration: 9 * 60,
      intensity: state.key,
    });
  }

  getBaseGroundHeight(x, z) {
    return terrainHeight(x, z);
  }

  isInsideRV(x, z) {
    const lx = x - this.positions.rv.x;
    const lz = z - this.positions.rv.z;
    return lx > RV_INNER.xMin && lx < RV_INNER.xMax && lz > RV_INNER.zMin && lz < RV_INNER.zMax;
  }

  getFloorHeight(x, z, currentFeet, stepHeight, radius) {
    const base = terrainHeight(x, z);
    const candidates = [{ y: base, type: 'snow', inside: false }];
    const lx = x - this.positions.rv.x;
    const lz = z - this.positions.rv.z;
    let inside = false;
    if (lx > RV_INNER.xMin && lx < RV_INNER.xMax && lz > RV_INNER.zMin && lz < RV_INNER.zMax) {
      candidates.push({ y: RV_FLOOR, type: 'wood', inside: true });
      inside = true;
    }
    if (lx >= RV_INNER.xMax - 0.02 && lx <= RV_BODY.halfWidth + 0.08 && lz >= -0.82 && lz <= 0.42) {
      candidates.push({ y: RV_FLOOR, type: 'wood', inside: true });
      inside = true;
    }
    if (lz >= -0.86 && lz <= 0.46) {
      const stepStart = RV_BODY.halfWidth;
      if (lx >= stepStart && lx <= stepStart + 0.53) candidates.push({ y: 1.05, type: 'wood', inside: false });
      else if (lx > stepStart + 0.53 && lx <= stepStart + 0.99) candidates.push({ y: 0.7, type: 'wood', inside: false });
      else if (lx > stepStart + 0.99 && lx <= stepStart + 1.45) candidates.push({ y: 0.35, type: 'snow', inside: false });
    }
    if (this.rv?.getExtraFloorCandidates) {
      for (const candidate of this.rv.getExtraFloorCandidates(lx, lz)) {
        candidates.push(candidate);
        if (candidate.inside) inside = true;
      }
    }
    const limit = currentFeet + stepHeight + 0.001;
    let chosen = candidates[0];
    for (const candidate of candidates) {
      if (candidate.y <= limit && candidate.y > chosen.y) chosen = candidate;
    }
    return {
      y: chosen.y,
      type: chosen.type,
      walkable: true,
      inside: inside || chosen.inside,
      base,
    };
  }

  collidePlayer(position, radius, height) {
    for (let pass = 0; pass < 3; pass += 1) {
      for (const collider of this.colliders) {
        if (collider.enabled === false) continue;
        if (collider.type === 'box') {
          if (position.y + height <= collider.minY || position.y >= collider.maxY) continue;
          const closestX = clamp(position.x, collider.minX, collider.maxX);
          const closestZ = clamp(position.z, collider.minZ, collider.maxZ);
          let dx = position.x - closestX;
          let dz = position.z - closestZ;
          const distSq = dx * dx + dz * dz;
          if (distSq >= radius * radius) continue;
          if (distSq > 0.00001) {
            const dist = Math.sqrt(distSq);
            const push = (radius - dist) / dist;
            position.x += dx * push;
            position.z += dz * push;
          } else {
            const toMinX = position.x - collider.minX;
            const toMaxX = collider.maxX - position.x;
            const toMinZ = position.z - collider.minZ;
            const toMaxZ = collider.maxZ - position.z;
            const minimum = Math.min(toMinX, toMaxX, toMinZ, toMaxZ);
            if (minimum === toMinX) position.x = collider.minX - radius;
            else if (minimum === toMaxX) position.x = collider.maxX + radius;
            else if (minimum === toMinZ) position.z = collider.minZ - radius;
            else position.z = collider.maxZ + radius;
          }
        } else if (collider.type === 'circle') {
          if (position.y + height <= (collider.minY ?? 0) || position.y >= collider.maxY) continue;
          const dx = position.x - collider.x;
          const dz = position.z - collider.z;
          const minDist = radius + collider.radius;
          const distSq = dx * dx + dz * dz;
          if (distSq >= minDist * minDist) continue;
          const dist = Math.sqrt(distSq);
          if (dist > 0.00001) {
            const push = (minDist - dist) / dist;
            position.x += dx * push;
            position.z += dz * push;
          } else {
            position.x += minDist;
          }
        }
      }
    }
    return position;
  }

  isPointBlocked(point, margin = 0.12) {
    const ground = terrainHeight(point.x, point.z);
    if (point.y < ground + 0.22) return true;
    for (const collider of this.colliders) {
      if (collider.enabled === false) continue;
      if (collider.type === 'box') {
        if (
          point.x > collider.minX - margin && point.x < collider.maxX + margin
          && point.z > collider.minZ - margin && point.z < collider.maxZ + margin
          && point.y > collider.minY - margin && point.y < collider.maxY + margin
        ) return true;
      } else if (collider.type === 'circle') {
        if (
          point.y > (collider.minY ?? 0) - margin && point.y < collider.maxY + margin
          && Math.hypot(point.x - collider.x, point.z - collider.z) < collider.radius + margin
        ) return true;
      }
    }
    return false;
  }

  clampCameraPosition(target, desired) {
    const direction = new THREE.Vector3().subVectors(desired, target);
    const distance = direction.length();
    if (distance < 0.01) return desired.clone();
    direction.normalize();
    const steps = 20;
    let lastClear = target.clone();
    for (let i = 1; i <= steps; i += 1) {
      const t = (i / steps) * distance;
      const point = target.clone().addScaledVector(direction, t);
      if (this.isPointBlocked(point)) {
        return lastClear.clone().addScaledVector(direction, -0.08);
      }
      lastClear.copy(point);
    }
    return desired.clone();
  }

  setQuality(quality) {
    this.snow.setQuality(quality);
  }

  getAudioState() {
    return {
      weatherIntensity: this.weather.current.key === 'clear' ? 0.25 : this.weather.current.key === 'light' ? 0.6 : this.weather.current.key === 'medium' ? 1.1 : 1.6,
      fireIntensity: this.campfire.lit ? this.campfire.intensity : 0,
      trainActive: this.railway.active,
      trainDistance: this.railway.getAudioState().distance,
      radioOn: this.rv.radioOn,
    };
  }

  serialize() {
    return {
      weather: this.weather.serialize(),
      campfire: this.campfire.serialize(),
      rv: this.rv.serialize(),
      cat: this.cat.serialize(),
      tent: this.tent.serialize(),
      treeLights: this.christmasTree.lightsOn,
      woodpileStock: this.woodpileStock,
    };
  }

  restore(data) {
    if (!data) return;
    this.weather.restore(data.weather);
    this.campfire.restore(data.campfire);
    this.rv.restore(data.rv);
    this.cat.restore(data.cat);
    this.tent.restore(data.tent);
    if (typeof data.treeLights === 'boolean') this.christmasTree.setLights(data.treeLights);
    this.woodpileStock = Number.isFinite(data.woodpileStock) ? data.woodpileStock : this.woodpileStock;
    this.applyWeather(true);
    this.applyWeatherToUI();
  }
}
