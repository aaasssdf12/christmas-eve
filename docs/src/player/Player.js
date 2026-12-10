import * as THREE from 'three';
import { CharacterBody } from './Character.js';
import { ViewModel } from './ViewModel.js';
import { createItemMesh } from '../data/items.js';
import { clamp, damp, lerp } from '../utils.js';

const UP = new THREE.Vector3(0, 1, 0);

export class Player {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.camera = game.camera;
    this.input = game.input;

    this.radius = 0.32;
    this.standHeight = 1.78;
    this.eyeHeight = 1.66;
    this.crouchEyeHeight = 1.12;
    this.crouch = false;
    this.position = new THREE.Vector3(-3.8, 0, 19.5);
    this.velocity = new THREE.Vector3();
    this.vy = 0;
    this.grounded = true;
    this.speed = 0;
    this.yaw = 0;
    this.pitch = -0.06;
    this.mode = 'first';
    this.viewBlend = 0;
    this.walkPhase = 0;
    this.stepDistance = 0;
    this.footSide = 0;
    this.bobTime = 0;
    this.lookDelta = { x: 0, y: 0 };
    this.heldId = null;
    this.frozen = false;
    this.flashlightOn = false;
    this.boundaryCooldown = 0;
    this.boundaryWarning = 0;
    this.headBobEnabled = true;
    this.lastFloorType = 'snow';
    this.pose = 'stand';
    this.poseEye = new THREE.Vector3();
    this.poseStandPosition = new THREE.Vector3();
    this.poseYaw = 0;
    this.poseLock = 0;
    this.poseAimPitch = -0.05;

    this.body = new CharacterBody();
    this.scene.add(this.body.root);
    this.body.setFirstPerson(true);

    this.hands = new ViewModel(this.camera);
    this.hands.setVisible(true);

    this.thirdPersonFill = new THREE.PointLight(0x9fb9cc, 1.4, 4.5, 2);
    this.thirdPersonFill.position.set(0, 0.1, 0.2);
    this.thirdPersonFill.visible = false;
    this.camera.add(this.thirdPersonFill);

    this.flashlight = new THREE.SpotLight(0xffe0b8, 0, 42, 0.5, 0.75, 1.4);
    this.flashlight.position.set(0, 0, 0);
    this.flashlight.target.position.set(0, 0, -10);
    this.camera.add(this.flashlight);
    this.camera.add(this.flashlight.target);

    this.spawn = this.position.clone();
    this.body.root.position.copy(this.position);
    this.applySavedLook();
  }

  applySavedLook() {
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
  }

  setSpawn(position, yaw = 0, pitch = -0.06) {
    this.pose = 'stand';
    this.poseLock = 0;
    this.position.copy(position);
    this.position.y = Math.max(0.03, this.position.y);
    this.yaw = yaw;
    this.pitch = pitch;
    this.vy = 0;
    this.grounded = true;
    this.body.root.visible = true;
    this.body.root.position.copy(this.position);
    this.body.root.rotation.y = this.yaw;
    this.updateCamera(1 / 60, true);
  }

  setPose(pose, options = {}) {
    if (this.pose !== 'stand') return false;
    const eye = options.eye instanceof THREE.Vector3
      ? options.eye.clone()
      : this.position.clone().add(new THREE.Vector3(0, options.eyeHeight ?? 1.15, 0));
    this.pose = pose === 'lie' ? 'lie' : 'sit';
    this.poseEye.copy(eye);
    this.poseStandPosition.copy(options.standPosition || this.position);
    this.poseStandPosition.y = Math.max(0.03, this.poseStandPosition.y);
    this.poseYaw = options.yaw ?? this.yaw;
    this.poseAimPitch = options.pitch ?? (this.pose === 'lie' ? 0.25 : -0.05);
    this.poseLock = 0.45;
    this.yaw = this.poseYaw;
    this.pitch = this.poseAimPitch;
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.grounded = true;
    this.speed = 0;
    this.crouch = false;
    this.body.root.visible = false;
    this.body.setFirstPerson(this.mode === 'first');
    this.game.audio?.playSoftClick(0.02);
    this.updateCamera(1 / 60, true);
    return true;
  }

  standUp(silent = false) {
    if (this.pose === 'stand') return;
    this.pose = 'stand';
    this.poseLock = 0;
    this.position.copy(this.poseStandPosition);
    const floor = this.game.world.getFloorHeight(
      this.position.x,
      this.position.z,
      this.position.y + 1.2,
      0.4,
      this.radius,
    );
    this.position.y = floor.y;
    this.vy = 0;
    this.grounded = true;
    this.body.root.visible = true;
    this.body.root.position.copy(this.position);
    this.body.root.rotation.y = this.yaw;
    this.body.setCrouch(false);
    this.body.setFirstPerson(this.mode === 'first');
    this.poseLock = 0;
    this.updateCamera(1 / 60, true);
    if (!silent) this.game.ui?.showToast('站起身，雪风又落回肩上。', 1800);
  }

  setFrozen(frozen) {
    this.frozen = frozen;
    if (frozen) {
      this.velocity.set(0, 0, 0);
      this.speed = 0;
    }
  }

  setHeldItem(id, meta = null) {
    const signature = id ? `${id}|${meta ? JSON.stringify(meta) : ''}` : null;
    if (signature === this.heldSignature) return;
    this.heldSignature = signature;
    this.heldId = id;
    this.heldMeta = meta;
    let viewMesh = null;
    let bodyMesh = null;
    if (id) {
      viewMesh = createItemMesh(id, { held: true, meta });
      bodyMesh = createItemMesh(id, { held: true, meta });
      bodyMesh.scale.multiplyScalar(0.92);
    }
    this.hands.setHeldItem(id, viewMesh);
    this.body.setHeldItem(id, bodyMesh);
  }

  playAction(name, duration = 1.1) {
    this.hands.setAction(name, duration);
  }

  toggleView() {
    this.mode = this.mode === 'first' ? 'third' : 'first';
    const first = this.mode === 'first';
    this.body.setFirstPerson(first);
    this.hands.setVisible(first);
    this.thirdPersonFill.visible = !first;
    this.updateCamera(1 / 60, true);
  }

  setViewMode(mode) {
    this.mode = mode === 'third' ? 'third' : 'first';
    const first = this.mode === 'first';
    this.body.setFirstPerson(first);
    this.hands.setVisible(first);
    this.thirdPersonFill.visible = !first;
  }

  toggleFlashlight() {
    this.flashlightOn = !this.flashlightOn;
    this.flashlight.intensity = this.flashlightOn ? 48 : 0;
    this.game.audio?.playClick();
    this.game.ui?.showToast(this.flashlightOn ? '手电筒亮了。' : '手电筒关了。');
  }

  handleLook(dt) {
    const { x, y } = this.input.consumeMouseDelta();
    this.lookDelta.x = x;
    this.lookDelta.y = y;
    if (this.frozen || this.game.ui?.isModalOpen()) return;
    const sensitivity = this.game.settings?.sensitivity ?? 1;
    const invert = this.game.settings?.invertY ? -1 : 1;
    const scale = 0.0022 * sensitivity;
    this.yaw -= x * scale;
    this.pitch -= y * scale * invert;
    const minPitch = this.mode === 'first' ? -1.43 : -1.15;
    const maxPitch = this.mode === 'first' ? 1.34 : 1.1;
    this.pitch = clamp(this.pitch, minPitch, maxPitch);
    if (this.game.audio && (Math.abs(x) + Math.abs(y)) > 0.5) {
      // no audio, just keep look delta for hand inertia
    }
  }

  update(dt) {
    this.handleLook(dt);
    this.boundaryCooldown = Math.max(0, this.boundaryCooldown - dt);
    this.boundaryWarning = Math.max(0, this.boundaryWarning - dt);

    if (this.pose !== 'stand') {
      this.poseLock = Math.max(0, this.poseLock - dt);
      this.velocity.set(0, 0, 0);
      this.speed = 0;
      const axis = this.input.getMovementAxis();
      const wantsUp = this.input.wasPressed('Space')
        || this.input.wasPressed('KeyC')
        || Math.abs(axis.forward) + Math.abs(axis.right) > 0;
      if (this.poseLock <= 0 && wantsUp && !this.frozen && !this.game.ui?.isModalOpen()) {
        this.standUp();
      }
      if (this.mode === 'first') {
        // 坐着/躺着时也允许鼠标环顾，但相机固定在座位/床上。
        this.pitch = clamp(this.pitch, this.pose === 'lie' ? -0.55 : -1.25, this.pose === 'lie' ? 1.12 : 1.1);
      }
    } else if (!this.frozen) {
      this.updateMovement(dt);
    } else {
      this.speed = damp(this.speed, 0, 12, dt);
    }

    this.body.root.position.copy(this.position);
    this.body.root.rotation.y = this.yaw;
    this.body.update(dt, { speed: this.speed, grounded: this.grounded });
    this.hands.update(dt, { speed: this.speed, lookDelta: this.lookDelta });
    this.updateCamera(dt);
    this.updateFlashlight();

    if (!this.frozen && this.pose === 'stand' && this.grounded && this.speed > 0.15) {
      this.bobTime += dt * (this.speed > 5 ? 10.5 : 8);
    }
  }

  updateMovement(dt) {
    const axis = this.input.getMovementAxis();
    const isCrouched = this.crouch;
    const maxSpeed = isCrouched ? 2.15 : (this.input.isDown('ShiftLeft') || this.input.isDown('ShiftRight')) ? 6.05 : 3.55;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();
    wish.addScaledVector(forward, axis.forward);
    wish.addScaledVector(right, axis.right);
    if (wish.lengthSq() > 1) wish.normalize();
    wish.multiplyScalar(maxSpeed);
    const accel = this.grounded ? 13 : 2.2;
    this.velocity.x = damp(this.velocity.x, wish.x, accel, dt);
    this.velocity.z = damp(this.velocity.z, wish.z, accel, dt);
    if (Math.abs(this.velocity.x) < 0.002) this.velocity.x = 0;
    if (Math.abs(this.velocity.z) < 0.002) this.velocity.z = 0;
    this.speed = Math.hypot(this.velocity.x, this.velocity.z);

    const dx = this.velocity.x * dt;
    const dz = this.velocity.z * dt;
    if (dx !== 0 || dz !== 0) {
      const before = this.position.clone();
      this.position.x += dx;
      this.position.z += dz;
      this.game.world.collidePlayer(this.position, this.radius, this.standHeight);
      // 若被墙挡住，速度在对应轴上衰减
      if (Math.abs(this.position.x - (before.x + dx)) > 0.001) this.velocity.x *= 0.18;
      if (Math.abs(this.position.z - (before.z + dz)) > 0.001) this.velocity.z *= 0.18;
    }

    // 空气墙
    const radial = Math.hypot(this.position.x, this.position.z);
    if (radial > 499) {
      const scale = 499 / radial;
      this.position.x *= scale;
      this.position.z *= scale;
      if (this.boundaryCooldown <= 0) {
        this.game.ui?.showToast('风雪太大，还是回到营地去吧。');
        this.boundaryCooldown = 20;
      }
      this.boundaryWarning = 2;
      this.game.audio?.playBoundary();
    }

    const stepHeight = 0.37;
    const floor = this.game.world.getFloorHeight(
      this.position.x,
      this.position.z,
      this.position.y,
      stepHeight,
      this.radius,
    );

    if (this.grounded) {
      const drop = this.position.y - floor.y;
      if (drop > 0.48) {
        this.grounded = false;
        this.vy = 0;
      } else if (floor.walkable) {
        this.position.y = floor.y;
        this.lastFloorType = floor.type;
      }
    }

    if (!this.grounded) {
      this.vy -= 18 * dt;
      this.position.y += this.vy * dt;
      const landing = this.game.world.getFloorHeight(
        this.position.x,
        this.position.z,
        this.position.y + Math.max(0, this.vy) * dt,
        stepHeight,
        this.radius,
      );
      if (this.position.y <= landing.y && this.vy <= 0) {
        this.position.y = landing.y;
        this.vy = 0;
        this.grounded = true;
        this.lastFloorType = landing.type;
        this.game.audio?.playLanding(landing.type);
      }
    } else if (this.input.wasPressed('Space')) {
      const indoor = this.game.world.isInsideRV(this.position.x, this.position.z);
      if (!indoor) {
        this.vy = 4.7;
        this.grounded = false;
        this.game.audio?.playJump();
      }
    }

    this.position.y = Math.max(this.position.y, this.game.world.getBaseGroundHeight(this.position.x, this.position.z));

    // 脚步
    if (this.grounded && this.speed > 0.45) {
      this.stepDistance += this.speed * dt;
      const stepGoal = this.speed > 5 ? 1.35 : 0.92;
      if (this.stepDistance >= stepGoal) {
        this.stepDistance = 0;
        this.footSide = 1 - this.footSide;
        this.game.audio?.playFootstep(this.lastFloorType, this.speed);
        if (this.lastFloorType === 'snow') {
          const rightX = Math.cos(this.yaw);
          const rightZ = -Math.sin(this.yaw);
          const side = this.footSide ? 0.14 : -0.14;
          this.game.world?.addFootprint(
            this.position.x + rightX * side,
            this.position.z + rightZ * side,
            this.yaw,
            this.footSide,
          );
        }
      }
    } else {
      this.stepDistance = Math.min(this.stepDistance, 0.45);
    }
  }

  updateCamera(dt, immediate = false) {
    const crouchOffset = this.crouch ? this.eyeHeight - this.crouchEyeHeight : 0;
    const bobEnabled = this.headBobEnabled && this.game.settings?.headBob !== false;
    const bobAmount = bobEnabled ? Math.sin(this.bobTime) * 0.017 + Math.sin(this.bobTime * 2) * 0.004 : 0;
    const bobSide = bobEnabled ? Math.cos(this.bobTime * 0.5) * 0.008 : 0;
    const breathing = Math.sin(performance.now() * 0.0011) * 0.003;
    const t = immediate ? 1 : 1 - Math.exp(-18 * dt);

    if (this.pose !== 'stand') {
      this.viewBlend = damp(this.viewBlend, this.mode === 'first' ? 0 : 1, 10, dt);
      const seatSway = this.pose === 'sit' ? Math.sin(performance.now() * 0.0012) * 0.0025 : 0;
      const eye = this.poseEye.clone();
      eye.y += seatSway;
      this.camera.position.lerp(eye, immediate ? 1 : 1 - Math.exp(-10 * dt));
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    } else if (this.mode === 'first') {
      this.viewBlend = damp(this.viewBlend, 0, 10, dt);
      const targetY = this.position.y + this.eyeHeight - crouchOffset + bobAmount + breathing;
      const forwardOffset = -0.16;
      this.camera.position.lerp(new THREE.Vector3(
        this.position.x + bobSide - Math.sin(this.yaw) * forwardOffset,
        targetY,
        this.position.z - Math.cos(this.yaw) * forwardOffset,
      ), t);
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    } else {
      this.viewBlend = damp(this.viewBlend, 1, 10, dt);
      const target = new THREE.Vector3(this.position.x, this.position.y + 1.36 - crouchOffset * 0.5, this.position.z);
      const cosPitch = Math.cos(this.pitch);
      const forward = new THREE.Vector3(
        -Math.sin(this.yaw) * cosPitch,
        Math.sin(this.pitch),
        -Math.cos(this.yaw) * cosPitch,
      );
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      target.addScaledVector(right, 0.33);
      target.y += 0.16 - this.pitch * 0.4;
      const desiredDistance = 3.45;
      const desired = target.clone().addScaledVector(forward, -desiredDistance);
      const safeDesired = this.game.world.clampCameraPosition(target, desired);
      this.camera.position.lerp(safeDesired, t);
      this.camera.lookAt(target);
    }

    this.body.root.visible = this.pose === 'stand';
  }

  updateFlashlight() {
    if (!this.flashlightOn) {
      this.flashlight.intensity = 0;
      return;
    }
    this.flashlight.position.set(0, -0.06, -0.05);
    this.flashlight.target.position.set(0, -0.02, -14);
  }

  setCrouch(crouching) {
    this.crouch = crouching;
    this.body.setCrouch(crouching);
  }

  getForwardVector() {
    return new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
  }

  getEyePosition() {
    return this.camera.position.clone();
  }

  serialize() {
    return {
      x: this.position.x,
      y: this.position.y,
      z: this.position.z,
      yaw: this.yaw,
      pitch: this.pitch,
      mode: this.mode,
      flashlightOn: this.flashlightOn,
      pose: this.pose,
    };
  }

  restore(data) {
    if (!data) return;
    this.pose = 'stand';
    this.poseLock = 0;
    this.position.set(data.x ?? 0, data.y ?? 0, data.z ?? 18.5);
    this.yaw = data.yaw ?? 0;
    this.pitch = data.pitch ?? -0.06;
    this.mode = data.mode === 'third' ? 'third' : 'first';
    this.flashlightOn = Boolean(data.flashlightOn);
    this.flashlight.intensity = this.flashlightOn ? 48 : 0;
    this.setViewMode(this.mode);
    this.body.root.position.copy(this.position);
    this.updateCamera(1, true);
  }

  refreshHeldItem() {
    const id = this.heldId;
    const meta = this.heldMeta;
    this.heldId = null;
    this.heldSignature = null;
    this.setHeldItem(id, meta);
  }
}
