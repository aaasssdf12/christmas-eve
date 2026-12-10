import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, damp } from '../utils.js';

function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.82,
    metalness: options.metalness ?? 0.01,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
  });
}

function roundedBox(width, height, depth, radius = 0.06, segments = 3) {
  return new RoundedBoxGeometry(width, height, depth, segments, radius);
}

function addMesh(parent, geometry, mat, position, rotation = null, shadows = true) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(...position);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  parent.add(mesh);
  return mesh;
}

export class CharacterBody {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'PlayerBody';
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);

    this.materials = {
      coat: material(0x2f4a49, { roughness: 0.92, emissive: 0x122421, emissiveIntensity: 1.15 }),
      coatDark: material(0x203533, { roughness: 0.95, emissive: 0x0a1717, emissiveIntensity: 0.85 }),
      pants: material(0x26323a, { roughness: 0.96, emissive: 0x091115, emissiveIntensity: 0.75 }),
      boot: material(0x241f1b, { roughness: 0.72, emissive: 0x070403, emissiveIntensity: 0.5 }),
      bootSole: material(0x131110, { roughness: 0.9 }),
      scarf: material(0x8b3a32, { roughness: 0.9, emissive: 0x1d0705, emissiveIntensity: 0.5 }),
      scarfLight: material(0xb45d4c, { roughness: 0.9, emissive: 0x230b07, emissiveIntensity: 0.4 }),
      skin: material(0xc99b7b, { roughness: 0.8, emissive: 0x1a0d07, emissiveIntensity: 0.25 }),
      skinWarm: material(0xd2a584, { roughness: 0.82 }),
      beanie: material(0xcfb68e, { roughness: 0.98, emissive: 0x211b10, emissiveIntensity: 0.45 }),
      beanieDark: material(0xa88e6c, { roughness: 0.98 }),
      glove: material(0x5b4634, { roughness: 0.86 }),
      metal: material(0x8d896f, { roughness: 0.42, metalness: 0.55 }),
      eye: material(0x241d18, { roughness: 0.5 }),
      button: material(0x6c5841, { roughness: 0.6, metalness: 0.15 }),
    };

    this.buildLegs();
    this.buildTorso();
    this.buildArms();
    this.buildHead();

    this.root.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    this.movePhase = 0;
    this.idleTime = 0;
    this.breath = 0;
    this.heldId = null;
    this.heldMesh = null;
    this.visibleHead = true;
    this.visibleArms = true;
    this.firstPerson = false;
    this.crouchTarget = 0;
    this.crouch = 0;
  }

  buildLegs() {
    this.legs = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.125, 0.92, 0);
      this.pivot.add(leg);

      addMesh(leg, roundedBox(0.17, 0.52, 0.18, 0.055), this.materials.pants, [0, -0.27, 0]);
      addMesh(leg, roundedBox(0.185, 0.32, 0.2, 0.055), this.materials.pants, [0, -0.63, 0.005]);
      const boot = addMesh(leg, roundedBox(0.2, 0.18, 0.31, 0.055), this.materials.boot, [0, -0.82, -0.045]);
      boot.scale.set(1, 1, 1.08);
      addMesh(leg, roundedBox(0.205, 0.035, 0.31, 0.02), this.materials.bootSole, [0, -0.9, -0.045]);
      addMesh(leg, roundedBox(0.21, 0.12, 0.2, 0.04), this.materials.boot, [0, -0.75, -0.14]);
      this.legs.push(leg);
    }

    // coat tails，让轮廓更像冬装
    this.hipCoat = addMesh(this.pivot, roundedBox(0.5, 0.22, 0.35, 0.08), this.materials.coatDark, [0, 0.83, 0.015]);
  }

  buildTorso() {
    this.torso = new THREE.Group();
    this.torso.position.y = 1.18;
    this.pivot.add(this.torso);

    addMesh(this.torso, roundedBox(0.53, 0.58, 0.35, 0.1), this.materials.coat, [0, 0.13, 0]);
    addMesh(this.torso, roundedBox(0.5, 0.22, 0.36, 0.075), this.materials.coatDark, [0, -0.17, 0.008]);
    // 拉链和口袋
    addMesh(this.torso, new THREE.BoxGeometry(0.025, 0.49, 0.012), this.materials.button, [0, 0.15, -0.18]);
    addMesh(this.torso, roundedBox(0.13, 0.09, 0.025, 0.02), this.materials.coatDark, [-0.25, 0.04, -0.19]);
    addMesh(this.torso, roundedBox(0.13, 0.09, 0.025, 0.02), this.materials.coatDark, [0.25, 0.04, -0.19]);
    for (let i = 0; i < 3; i += 1) {
      addMesh(this.torso, new THREE.SphereGeometry(0.018, 6, 4), this.materials.button, [0.04, 0.31 - i * 0.17, -0.19]);
    }

    // 围巾
    addMesh(this.torso, new THREE.TorusGeometry(0.18, 0.065, 8, 18, Math.PI * 1.18), this.materials.scarf, [0, 0.46, 0], [Math.PI / 2, 0.15, 0]).scale.set(1.1, 1, 0.8);
    const scarfTail = addMesh(this.torso, roundedBox(0.15, 0.4, 0.06, 0.03), this.materials.scarfLight, [0.13, 0.28, -0.16], [0.08, -0.08, -0.08]);
    this.scarfTail = scarfTail;
  }

  buildArms() {
    this.arms = [];
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.33, 1.47, 0);
      this.pivot.add(shoulder);
      addMesh(shoulder, roundedBox(0.16, 0.32, 0.17, 0.06), this.materials.coat, [0, -0.15, 0]);
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.29, 0);
      shoulder.add(elbow);
      addMesh(elbow, roundedBox(0.145, 0.3, 0.15, 0.055), this.materials.coatDark, [0, -0.13, 0]);
      addMesh(elbow, roundedBox(0.16, 0.12, 0.16, 0.04), this.materials.glove, [0, -0.29, -0.005]);
      addMesh(elbow, roundedBox(0.13, 0.09, 0.12, 0.035), this.materials.glove, [0, -0.355, -0.035]);
      const handMount = new THREE.Group();
      handMount.position.set(0, -0.31, -0.055);
      elbow.add(handMount);
      // 第三人称的冬用手套：手掌、四指和拇指，比一个方块更接近手
      addMesh(handMount, roundedBox(0.115, 0.08, 0.13, 0.03), this.materials.glove, [0, -0.01, -0.02]);
      for (let fingerIndex = 0; fingerIndex < 4; fingerIndex += 1) {
        const finger = new THREE.Group();
        finger.position.set(-0.041 + fingerIndex * 0.027, -0.04, -0.075);
        finger.rotation.x = 0.35;
        handMount.add(finger);
        addMesh(finger, new THREE.CapsuleGeometry(0.014, 0.05, 2, 5), this.materials.glove, [0, -0.03, 0], [Math.PI / 2, 0, 0]);
      }
      const thumb = new THREE.Group();
      thumb.position.set(side * -0.06, -0.005, -0.055);
      thumb.rotation.z = side * 0.55;
      thumb.rotation.x = 0.3;
      handMount.add(thumb);
      addMesh(thumb, new THREE.CapsuleGeometry(0.017, 0.035, 2, 5), this.materials.gloveLight || this.materials.glove, [0, -0.025, 0], [Math.PI / 2, 0, 0]);
      shoulder.userData = { elbow, handMount, side };
      this.arms.push(shoulder);
    }
    this.rightHandMount = this.arms[1].userData.handMount;
    this.leftHandMount = this.arms[0].userData.handMount;
  }

  buildHead() {
    this.headGroup = new THREE.Group();
    this.headGroup.position.y = 1.58;
    this.pivot.add(this.headGroup);

    addMesh(this.headGroup, new THREE.CylinderGeometry(0.085, 0.1, 0.1, 8), this.materials.skinWarm, [0, -0.05, 0]);
    addMesh(this.headGroup, new THREE.SphereGeometry(0.155, 16, 12), this.materials.skin, [0, 0.08, 0]);
    const face = this.headGroup.children[1];
    face.scale.set(0.94, 1.05, 0.92);

    // 毛线帽
    addMesh(this.headGroup, new THREE.SphereGeometry(0.171, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), this.materials.beanie, [0, 0.13, 0]).scale.set(1.02, 1, 0.98);
    addMesh(this.headGroup, new THREE.CylinderGeometry(0.172, 0.17, 0.09, 18), this.materials.beanieDark, [0, 0.095, 0]);
    addMesh(this.headGroup, new THREE.SphereGeometry(0.045, 8, 6), this.materials.beanieDark, [0, 0.3, 0]);

    // 眼睛与鼻尖，第三人称侧脸会有细节
    addMesh(this.headGroup, new THREE.SphereGeometry(0.013, 6, 4), this.materials.eye, [-0.055, 0.085, -0.137]);
    addMesh(this.headGroup, new THREE.SphereGeometry(0.013, 6, 4), this.materials.eye, [0.055, 0.085, -0.137]);
    addMesh(this.headGroup, new THREE.SphereGeometry(0.024, 8, 6), this.materials.skinWarm, [0, 0.045, -0.15]).scale.set(0.8, 0.8, 1);
    // 围巾遮住下半张脸
    addMesh(this.headGroup, new THREE.CylinderGeometry(0.155, 0.145, 0.11, 14, 1, true), this.materials.scarf, [0, -0.015, 0.002], [0.06, 0, 0]).scale.set(1, 1, 0.95);

    this.headGroup.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  setHeldItem(id, mesh = null) {
    if (this.heldMesh) {
      this.rightHandMount.remove(this.heldMesh);
      this.heldMesh = null;
    }
    this.heldId = id;
    if (id && mesh) {
      this.heldMesh = mesh;
      mesh.position.set(0, 0, -0.02);
      mesh.rotation.set(0.08, Math.PI / 2, 0.1);
      this.rightHandMount.add(mesh);
    }
  }

  setFirstPerson(firstPerson) {
    this.firstPerson = firstPerson;
    this.headGroup.visible = !firstPerson;
    this.torso.visible = !firstPerson;
    this.arms[0].visible = !firstPerson;
    this.arms[1].visible = !firstPerson;
    // 第一人称隐藏会贴近镜头的衣摆，只保留腿和靴子
    this.hipCoat.visible = !firstPerson;
  }

  setCrouch(crouching) {
    this.crouchTarget = crouching ? 1 : 0;
  }

  update(dt, state = {}) {
    this.idleTime += dt;
    this.crouch = damp(this.crouch, this.crouchTarget, 12, dt);
    const speed = state.speed || 0;
    const isMoving = speed > 0.18;
    const stride = clamp(speed / 4.6, 0, 1.55);
    this.movePhase += speed * dt * (speed > 5.5 ? 2.3 : 2.9);
    const amp = isMoving ? 0.34 + stride * 0.3 : 0;
    const swing = Math.sin(this.movePhase);
    const swing2 = Math.sin(this.movePhase + Math.PI);

    if (isMoving && state.grounded !== false) {
      this.legs[0].rotation.x = swing * amp;
      this.legs[1].rotation.x = swing2 * amp;
      this.legs[0].rotation.z = Math.sin(this.movePhase * 0.5) * 0.018;
      this.legs[1].rotation.z = -Math.sin(this.movePhase * 0.5) * 0.018;
    } else {
      this.legs[0].rotation.x = damp(this.legs[0].rotation.x, 0, 8, dt);
      this.legs[1].rotation.x = damp(this.legs[1].rotation.x, 0, 8, dt);
      this.legs[0].rotation.z = damp(this.legs[0].rotation.z, 0, 8, dt);
      this.legs[1].rotation.z = damp(this.legs[1].rotation.z, 0, 8, dt);
    }

    const armAmp = this.heldId ? 0.07 : amp * 0.7;
    this.arms[0].rotation.x = damp(this.arms[0].rotation.x, isMoving ? swing2 * armAmp : Math.sin(this.idleTime * 1.3) * 0.025, 10, dt);
    this.arms[0].rotation.z = damp(this.arms[0].rotation.z, -0.06 + Math.sin(this.idleTime * 0.8) * 0.015, 8, dt);
    if (this.heldId) {
      this.arms[1].rotation.x = damp(this.arms[1].rotation.x, -0.95, 10, dt);
      this.arms[1].rotation.z = damp(this.arms[1].rotation.z, 0.12, 10, dt);
      this.arms[1].userData.elbow.rotation.x = damp(this.arms[1].userData.elbow.rotation.x, -0.6, 10, dt);
    } else {
      this.arms[1].rotation.x = damp(this.arms[1].rotation.x, isMoving ? swing * armAmp : Math.sin(this.idleTime * 1.3 + 0.8) * 0.025, 10, dt);
      this.arms[1].rotation.z = damp(this.arms[1].rotation.z, 0.06 - Math.sin(this.idleTime * 0.8) * 0.015, 8, dt);
      this.arms[1].userData.elbow.rotation.x = damp(this.arms[1].userData.elbow.rotation.x, 0, 8, dt);
    }

    this.breath = Math.sin(this.idleTime * 1.55) * 0.006;
    const crouchOffset = this.crouch * -0.15;
    const bob = isMoving && state.grounded !== false ? Math.abs(Math.sin(this.movePhase)) * 0.018 : 0;
    this.torso.position.y = damp(this.torso.position.y, 1.18 + this.breath + bob + crouchOffset, 10, dt);
    this.headGroup.position.y = damp(this.headGroup.position.y, 1.58 + this.breath * 1.6 + bob + crouchOffset, 10, dt);
    this.torso.rotation.z = damp(this.torso.rotation.z, isMoving ? Math.sin(this.movePhase) * 0.018 : 0, 8, dt);
    this.headGroup.rotation.z = damp(this.headGroup.rotation.z, isMoving ? Math.sin(this.movePhase + 0.5) * 0.016 : Math.sin(this.idleTime * 0.4) * 0.012, 7, dt);
    this.scarfTail.rotation.z = Math.sin(this.idleTime * 2.1 + 1.2) * 0.045 + this.crouch * 0.08;
  }
}
