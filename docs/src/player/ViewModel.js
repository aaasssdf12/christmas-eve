import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, damp } from '../utils.js';

function mat(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.86,
    metalness: options.metalness ?? 0.02,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
  });
}

function roundedBox(width, height, depth, radius = 0.04) {
  return new RoundedBoxGeometry(width, height, depth, 3, radius);
}

function addMesh(parent, geometry, material, position, rotation = null) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}

export class ViewModel {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.name = 'FirstPersonHands';
    this.root.renderOrder = 20;
    camera.add(this.root);

    this.materials = {
      sleeve: mat(0x334a46, { roughness: 0.94 }),
      sleeveDark: mat(0x243936, { roughness: 0.96 }),
      cuff: mat(0x1b2b29, { roughness: 0.94 }),
      cuffRib: mat(0x3a514b, { roughness: 0.98 }),
      glove: mat(0x5e4533, { roughness: 0.76 }),
      gloveLight: mat(0x735942, { roughness: 0.8 }),
      gloveDark: mat(0x3a2b20, { roughness: 0.88 }),
      palmPad: mat(0x493426, { roughness: 0.92 }),
      stitching: mat(0xbda37b, { roughness: 0.84 }),
      brass: mat(0x9f7b44, { roughness: 0.35, metalness: 0.5 }),
    };

    this.leftHand = this.createArm(-1);
    this.rightHand = this.createArm(1);
    this.leftItemMount = this.leftHand.userData.itemMount;
    this.rightItemMount = this.rightHand.userData.itemMount;

    this.light = new THREE.PointLight(0xffd8a3, 0.6, 1.4, 2);
    this.light.position.set(0.04, -0.06, -0.24);
    camera.add(this.light);

    this.heldId = null;
    this.heldMesh = null;
    this.action = null;
    this.actionTime = 0;
    this.actionDuration = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.speed = 0;
    this.lookX = 0;
    this.lookY = 0;
    this.time = 0;
    this.baseLeft = { pos: new THREE.Vector3(-0.52, -0.55, -0.68), rot: new THREE.Euler(-0.2, 0.18, 0.13) };
    this.baseRight = { pos: new THREE.Vector3(0.52, -0.55, -0.68), rot: new THREE.Euler(-0.2, -0.18, -0.13) };
    this.leftHand.position.copy(this.baseLeft.pos);
    this.leftHand.rotation.copy(this.baseLeft.rot);
    this.rightHand.position.copy(this.baseRight.pos);
    this.rightHand.rotation.copy(this.baseRight.rot);
    this.setItemVisibilityForCamera(false);
  }

  createArm(side) {
    const arm = new THREE.Group();
    arm.scale.setScalar(0.42);
    this.root.add(arm);

    // 袖子和前臂：用不同材质分段，袖口有针织罗纹
    addMesh(arm, roundedBox(0.14, 0.14, 0.2, 0.045), this.materials.sleeve, [0, 0, -0.1]);
    addMesh(arm, roundedBox(0.15, 0.15, 0.24, 0.045), this.materials.sleeveDark, [0, -0.003, -0.3]);
    addMesh(arm, roundedBox(0.16, 0.16, 0.05, 0.03), this.materials.cuff, [0, 0.003, -0.445]);
    for (let i = 0; i < 3; i += 1) {
      addMesh(arm, new THREE.TorusGeometry(0.07, 0.009, 5, 14), this.materials.cuffRib, [0, 0.004 + i * 0.026 - 0.026, -0.445 + i * 0.018], [Math.PI / 2, 0, 0]);
    }
    // 手掌
    addMesh(arm, roundedBox(0.155, 0.12, 0.16, 0.035), this.materials.glove, [0, 0.005, -0.54]);
    addMesh(arm, roundedBox(0.125, 0.035, 0.13, 0.02), this.materials.gloveDark, [0, 0.06, -0.565], [-0.15, 0, 0]);
    addMesh(arm, roundedBox(0.11, 0.025, 0.12, 0.018), this.materials.palmPad, [0, -0.055, -0.585], [0.08, 0, 0]);
    // 手背缝线
    addMesh(arm, new THREE.BoxGeometry(0.105, 0.01, 0.01), this.materials.stitching, [0, 0.01, -0.475]);
    addMesh(arm, new THREE.BoxGeometry(0.01, 0.01, 0.08), this.materials.stitching, [0.055, 0.01, -0.53]);

    // 四根手指，每根两节，可以随动作轻微弯曲
    const fingerRoots = [];
    const fingerXs = [-0.054, -0.018, 0.018, 0.054];
    const fingerLengths = [0.07, 0.082, 0.078, 0.064];
    for (let i = 0; i < 4; i += 1) {
      const finger = new THREE.Group();
      finger.position.set(fingerXs[i], 0.006, -0.61);
      arm.add(finger);
      const length = fingerLengths[i];
      addMesh(finger, new THREE.CapsuleGeometry(0.021, length * 0.55, 3, 6), this.materials.glove, [0, 0, -length * 0.35], [Math.PI / 2, 0, 0]);
      const joint = new THREE.Group();
      joint.position.set(0, 0, -length * 0.62);
      finger.add(joint);
      addMesh(joint, new THREE.CapsuleGeometry(0.018, length * 0.48, 3, 6), this.materials.gloveLight, [0, 0, -length * 0.25], [Math.PI / 2, 0, 0]);
      addMesh(finger, new THREE.SphereGeometry(0.023, 6, 5), this.materials.gloveDark, [0, 0.004, -length * 0.04]);
      fingerRoots.push(finger);
    }
    // 拇指：两节，朝掌心方向
    const thumb = new THREE.Group();
    thumb.position.set(-side * 0.075, 0.025, -0.51);
    thumb.rotation.set(0.25, -side * 0.45, side * 0.3);
    arm.add(thumb);
    addMesh(thumb, new THREE.CapsuleGeometry(0.024, 0.06, 3, 6), this.materials.glove, [0, 0, -0.035], [Math.PI / 2, 0, 0]);
    addMesh(thumb, new THREE.CapsuleGeometry(0.021, 0.04, 3, 6), this.materials.gloveLight, [0, -0.012, -0.09], [Math.PI / 2, 0, 0]);
    // 腕部小扣带
    addMesh(arm, new THREE.BoxGeometry(0.1, 0.024, 0.03), this.materials.brass, [side * 0.06, 0.035, -0.465], [0, 0, 0.1]);

    const itemMount = new THREE.Group();
    itemMount.position.set(0, -0.005, -0.71);
    arm.add(itemMount);
    arm.userData = { itemMount, side, fingers: fingerRoots, thumb };
    return arm;
  }

  setVisible(visible) {
    this.root.visible = visible;
    this.light.visible = visible;
  }

  setItemVisibilityForCamera(visible) {
    this.root.visible = visible;
  }

  setHeldItem(id, mesh) {
    if (this.heldMesh) {
      this.rightItemMount.remove(this.heldMesh);
      this.heldMesh = null;
    }
    this.heldId = id;
    if (mesh) {
      this.heldMesh = mesh;
      mesh.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = false;
          child.receiveShadow = false;
        }
      });
      const scale = id === 'wok' ? 0.48 : id === 'wood' ? 0.6 : 0.72;
      mesh.scale.multiplyScalar(scale);
      mesh.position.set(0.015, -0.01, -0.03);
      mesh.rotation.set(-0.12, 0.22, 0.06);
      this.rightItemMount.add(mesh);
    }
  }

  setAction(name, duration = 1.1) {
    this.action = name;
    this.actionTime = 0;
    this.actionDuration = duration;
  }

  update(dt, state = {}) {
    this.time += dt;
    this.speed = state.speed || 0;
    const look = state.lookDelta || { x: 0, y: 0 };
    this.lookX = damp(this.lookX, clamp(look.x * 0.014, -0.06, 0.06), 6, dt);
    this.lookY = damp(this.lookY, clamp(look.y * 0.014, -0.05, 0.05), 6, dt);
    const walkAmount = clamp(this.speed / 4.2, 0, 1.4);
    const bob = Math.sin(this.time * 8.6) * 0.005 * walkAmount;
    const sway = Math.sin(this.time * (4.3 + walkAmount * 2)) * 0.009 * walkAmount;
    this.swayX = damp(this.swayX, sway, 8, dt);
    this.swayY = damp(this.swayY, bob, 8, dt);

    let active = 0;
    if (this.action) {
      this.actionTime += dt;
      const t = clamp(this.actionTime / Math.max(this.actionDuration, 0.001), 0, 1);
      active = Math.sin(t * Math.PI);
      if (t >= 1) {
        this.action = null;
        this.actionTime = 0;
      }
    }

    let rightPos = this.baseRight.pos.clone();
    let rightRot = this.baseRight.rot.clone();
    let leftPos = this.baseLeft.pos.clone();
    let leftRot = this.baseLeft.rot.clone();
    rightPos.x += this.swayX * 0.5 + this.lookX;
    rightPos.y += this.swayY + this.lookY;
    leftPos.x -= this.swayX * 0.4 + this.lookX * 0.45;
    leftPos.y += this.swayY * 0.8 - this.lookY * 0.35;
    rightRot.z += this.swayX * 0.6;
    leftRot.z -= this.swayX * 0.3;

    if (this.heldId) {
      rightPos.set(0.32, -0.45, -0.59);
      rightRot.set(-0.08, -0.02, 0.02);
      if (this.action === 'eat' || this.action === 'drink') {
        rightPos.lerp(new THREE.Vector3(0.12, -0.23, -0.4), active);
        rightRot.x += active * 0.55;
        rightRot.y += active * 0.16;
      }
    }

    if (this.action === 'pet') {
      rightPos.lerp(new THREE.Vector3(0.1, -0.44, -0.68), active);
      rightRot.set(-0.8 - active * 0.15, -0.15, 0.08);
      leftPos.y -= active * 0.03;
    } else if (this.action === 'warm') {
      leftPos.lerp(new THREE.Vector3(-0.29, -0.37, -0.64), active);
      rightPos.lerp(new THREE.Vector3(0.29, -0.37, -0.64), active);
      leftRot.set(-0.55, 0.1, 0.12);
      rightRot.set(-0.55, -0.1, -0.12);
    } else if (this.action === 'throw') {
      rightPos.lerp(new THREE.Vector3(0.3, -0.22, -0.55), active);
      rightRot.set(-0.9 + active * 1.6, 0.2, 0.05);
    } else if (this.action === 'gather') {
      leftPos.lerp(new THREE.Vector3(-0.3, -0.44, -0.63), active);
      rightPos.lerp(new THREE.Vector3(0.26, -0.44, -0.63), active);
      leftRot.set(-0.4, 0.15, 0.2);
      rightRot.set(-0.4, -0.15, -0.2);
    } else if (this.action === 'wash') {
      leftPos.lerp(new THREE.Vector3(-0.26, -0.34, -0.64), active);
      rightPos.lerp(new THREE.Vector3(0.24, -0.34, -0.64), active);
      leftRot.set(-0.7, 0.1, 0.12);
      rightRot.set(-0.7, -0.1, -0.12);
    } else if (this.action === 'cut') {
      rightPos.lerp(new THREE.Vector3(0.22, -0.3 - active * 0.12, -0.62), active);
      rightRot.set(-0.2 + active * 0.7, -0.15, 0.02);
    } else if (this.action === 'crack') {
      rightPos.lerp(new THREE.Vector3(0.24, -0.34, -0.58), active);
      rightRot.set(-0.2 + active * 0.42, 0.08, -0.1);
    } else if (this.action === 'pour') {
      rightPos.lerp(new THREE.Vector3(0.26, -0.38, -0.6), active);
      rightRot.set(-0.35, -0.2, -0.25 - active * 0.65);
    } else if (this.action === 'cook') {
      rightPos.lerp(new THREE.Vector3(0.24, -0.39, -0.63), active);
      rightRot.set(-0.45, -0.15 + active * 0.45, -0.35);
    } else if (this.action === 'serve') {
      rightPos.lerp(new THREE.Vector3(0.12, -0.37, -0.63), active);
      rightRot.set(-0.55, -0.05, 0.04);
      leftPos.lerp(new THREE.Vector3(-0.18, -0.47, -0.63), active);
    } else if (this.action === 'place') {
      rightPos.lerp(new THREE.Vector3(0.2, -0.48, -0.58), active);
      rightRot.set(-0.1, -0.1, 0.02);
    }

    this.rightHand.position.lerp(rightPos, 1 - Math.exp(-14 * dt));
    this.rightHand.rotation.x = damp(this.rightHand.rotation.x, rightRot.x, 14, dt);
    this.rightHand.rotation.y = damp(this.rightHand.rotation.y, rightRot.y, 14, dt);
    this.rightHand.rotation.z = damp(this.rightHand.rotation.z, rightRot.z, 14, dt);
    this.leftHand.position.lerp(leftPos, 1 - Math.exp(-12 * dt));
    this.leftHand.rotation.x = damp(this.leftHand.rotation.x, leftRot.x, 12, dt);
    this.leftHand.rotation.y = damp(this.leftHand.rotation.y, leftRot.y, 12, dt);
    this.leftHand.rotation.z = damp(this.leftHand.rotation.z, leftRot.z, 12, dt);

    const rightCurl = this.heldId ? 0.72 : 0.2;
    const leftCurl = this.action === 'warm' || this.action === 'wash' ? 0.12 : 0.18;
    const rightHand = this.rightHand.userData;
    const leftHand = this.leftHand.userData;
    rightHand.fingers.forEach((finger, index) => {
      finger.rotation.x = damp(finger.rotation.x, rightCurl + index * 0.02 + (this.heldId ? active * 0.1 : 0), 8, dt);
      const joint = finger.children[1];
      if (joint) joint.rotation.x = -rightCurl * 0.55;
    });
    leftHand.fingers.forEach((finger, index) => {
      finger.rotation.x = damp(finger.rotation.x, leftCurl + index * 0.015, 8, dt);
      const joint = finger.children[1];
      if (joint) joint.rotation.x = -leftCurl * 0.5;
    });

    if (this.heldMesh) {
      this.heldMesh.position.y = -0.01 + Math.sin(this.time * 1.4) * 0.003;
      this.heldMesh.rotation.z = 0.06 + Math.sin(this.time * 1.1) * 0.025;
    }

    this.light.position.set(0.04 + this.swayX, -0.02 + this.swayY, -0.24);
    this.light.intensity = 0.55 + Math.sin(this.time * 1.8) * 0.04;
  }
}
