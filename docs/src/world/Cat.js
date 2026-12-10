import * as THREE from 'three';
import { makeCanvasTexture, makeFabricTexture, makeWoodTexture, mulberry32, TAU, clamp, damp } from '../utils.js';

function mat(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.9,
    metalness: options.metalness ?? 0,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    map: options.map || null,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
  });
}

function heartTexture() {
  return makeCanvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.scale(0.9, 0.9);
    ctx.fillStyle = 'rgba(255,188,177,0.92)';
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.bezierCurveTo(-26, 0, -20, -24, 0, -10);
    ctx.bezierCurveTo(20, -24, 26, 0, 0, 18);
    ctx.fill();
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}

function furTexture() {
  const texture = makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c9ac82';
    ctx.fillRect(0, 0, w, h);
    const random = mulberry32(4477);
    // 虎斑：沿着身体方向的柔和条纹
    for (let i = 0; i < 12; i += 1) {
      const x = (i / 11) * w + random() * 18;
      const width = 12 + random() * 22;
      const grad = ctx.createLinearGradient(x - width, 0, x + width, 0);
      grad.addColorStop(0, 'rgba(94,56,32,0)');
      grad.addColorStop(0.45, `rgba(94,56,32,${0.22 + random() * 0.2})`);
      grad.addColorStop(0.65, `rgba(134,80,45,${0.22 + random() * 0.16})`);
      grad.addColorStop(1, 'rgba(94,56,32,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 16, h * 0.3, x - 12, h * 0.7, x + 4, h);
      ctx.lineTo(x + 4 + width, h);
      ctx.bezierCurveTo(x - 12 + width, h * 0.7, x + 16 + width, h * 0.3, x + width, 0);
      ctx.fill();
    }
    // 细密毛发
    for (let i = 0; i < 2400; i += 1) {
      const x = random() * w;
      const y = random() * h;
      const length = 2 + random() * 9;
      ctx.strokeStyle = `rgba(${random() > 0.55 ? '92,58,35' : '228,206,166'},${0.035 + random() * 0.09})`;
      ctx.lineWidth = 0.45 + random() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + random() * 2 - 1, y + length);
      ctx.stroke();
    }
    // 腹部和胸口更浅
    const light = ctx.createRadialGradient(w * 0.5, h * 0.28, 8, w * 0.5, h * 0.28, w * 0.38);
    light.addColorStop(0, 'rgba(242,226,196,0.28)');
    light.addColorStop(1, 'rgba(242,226,196,0)');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  texture.repeat.set(1, 1);
  return texture;
}

export class Cat {
  constructor(world) {
    this.world = world;
    this.scene = world.scene;
    this.time = 0;
    this.petTimer = 0;
    this.affection = 0;
    this.cooldown = 0;
    this.heartLife = 0;
    this.random = mulberry32(2412);
    this.blink = 0;
    this.nextBlink = 2.5;
    this.stateTimer = 120;
    this.stateIndex = 0;
    this.state = 'sleep';
    this.visualPose = 'sleep';
    this.travel = null;

    this.bedGroup = new THREE.Group();
    this.bedGroup.name = 'CatBed';
    this.bedGroup.position.copy(world.positions.cat);
    this.scene.add(this.bedGroup);

    this.catRoot = new THREE.Group();
    this.catRoot.name = 'MovableCat';
    this.catRoot.position.set(world.positions.cat.x + 0.02, 0.25, world.positions.cat.z);
    this.catRoot.rotation.y = Math.PI;
    this.scene.add(this.catRoot);

    this.buildBed();
    this.buildCat();
    this.buildHearts();
    this.registerInteraction();
    this.setState('sleep', true);
    world.addCollider({
      type: 'circle',
      x: world.positions.cat.x,
      z: world.positions.cat.z,
      radius: 0.55,
      maxY: 0.45,
      tag: 'cat-bed',
    });
    this.updateAudioPosition();
  }

  get stateDefinitions() {
    const bed = this.world.positions.cat;
    const fire = this.world.positions.fire;
    const bench = { x: 6.3, y: 0.46, z: 5.05 };
    return {
      sleep: {
        label: '蜷在猫窝里睡觉',
        toast: '猫在窝里翻了个身，把尾巴盖在鼻子上。',
        x: bed.x + 0.02, y: 0.25, z: bed.z,
        yaw: Math.PI, pose: 'sleep', timer: 120,
      },
      fire: {
        label: '在篝火边取暖',
        toast: '猫慢吞吞地挪到火边，胡须被火光照成金色。',
        x: fire.x + 1.25, y: 0.02, z: fire.z + 2.35,
        yaw: Math.atan2(-(fire.x - (fire.x + 1.25)), -(fire.z - (fire.z + 2.35))),
        pose: 'loaf', timer: 120,
      },
      bench: {
        label: '坐在长椅上',
        toast: '猫跳上了篝火旁的长椅，尾巴从椅背垂下来。',
        x: bench.x, y: bench.y, z: bench.z,
        yaw: Math.atan2(-(fire.x - bench.x), -(fire.z - bench.z)),
        pose: 'sit', timer: 120,
      },
      tree: {
        label: '在圣诞树边',
        toast: '猫绕到圣诞树边，抬头看了很久那些会发光的球。',
        x: 2.55, y: 0.02, z: 5.35,
        yaw: Math.atan2(-(0 - 2.55), -(0 - 5.35)),
        pose: 'sit', timer: 120,
      },
    };
  }

  buildBed() {
    const group = this.bedGroup;
    const wicker = mat(0x8a6845, { roughness: 0.98 });
    const cushionMat = new THREE.MeshStandardMaterial({
      map: makeFabricTexture('#804343'),
      roughness: 0.98,
      color: 0xd6c3aa,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.61, 0.54, 0.15, 20), wicker);
    base.position.y = 0.085;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.59, 0.065, 8, 24), wicker);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.17;
    rim.castShadow = true;
    group.add(rim);
    const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.47, 0.11, 20), cushionMat);
    cushion.position.y = 0.18;
    cushion.castShadow = true;
    cushion.receiveShadow = true;
    group.add(cushion);
    const blanket = new THREE.Mesh(
      new THREE.PlaneGeometry(0.65, 0.45, 4, 3),
      new THREE.MeshStandardMaterial({
        map: makeFabricTexture('#baa98c'),
        roughness: 0.98,
        side: THREE.DoubleSide,
        color: 0xdbc9ac,
      }),
    );
    blanket.rotation.x = -Math.PI / 2 + 0.12;
    blanket.rotation.z = 0.3;
    blanket.position.set(0.16, 0.3, 0.12);
    group.add(blanket);

    const wood = makeWoodTexture();
    const signMat = new THREE.MeshStandardMaterial({ map: wood, color: 0xc9af8b, roughness: 0.95 });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.65, 0.07), signMat);
    post.position.set(-0.78, 0.32, 0.1);
    post.rotation.z = 0.13;
    post.castShadow = true;
    group.add(post);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, 0.045), signMat);
    sign.position.set(-0.8, 0.65, 0.1);
    sign.rotation.z = 0.1;
    sign.castShadow = true;
    group.add(sign);
    const zzzTexture = makeCanvasTexture(256, 160, (ctx, w, h) => {
      ctx.fillStyle = '#4c3a28';
      ctx.textAlign = 'center';
      ctx.font = 'italic 68px Georgia';
      ctx.fillText('Zzz…', w / 2, h / 2 + 20);
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
    const zzz = new THREE.Mesh(
      new THREE.PlaneGeometry(0.4, 0.25),
      new THREE.MeshBasicMaterial({ map: zzzTexture, transparent: true, side: THREE.DoubleSide }),
    );
    zzz.position.set(-0.8, 0.65, 0.126);
    zzz.rotation.z = 0.1;
    group.add(zzz);
    this.zzzSign = zzz;

    this.buildLantern();
  }

  buildLantern() {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3d2e22, roughness: 0.9 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x43413a, roughness: 0.48, metalness: 0.65 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.35, 6), poleMat);
    pole.position.set(1.02, 0.68, 0.35);
    pole.castShadow = true;
    this.bedGroup.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.03), poleMat);
    arm.position.set(0.89, 1.3, 0.35);
    arm.castShadow = true;
    this.bedGroup.add(arm);
    const lamp = new THREE.Group();
    lamp.position.set(0.73, 1.18, 0.35);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.16, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xffc780, transparent: true, opacity: 0.72 }),
    );
    lamp.add(glass);
    for (const x of [-0.07, 0.07]) {
      for (const z of [-0.07, 0.07]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.22, 0.014), metal);
        post.position.set(x, 0, z);
        lamp.add(post);
      }
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.025, 0.17), metal);
    top.position.y = 0.12;
    lamp.add(top);
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.025, 0.15), metal);
    bottom.position.y = -0.12;
    lamp.add(bottom);
    this.bedGroup.add(lamp);
  }

  buildCat() {
    this.cat = new THREE.Group();
    this.cat.name = 'TabbyCat';
    this.cat.scale.setScalar(0.8);
    this.catRoot.add(this.cat);

    const furMap = furTexture();
    const furCream = mat(0xffffff, { roughness: 0.98, map: furMap });
    const furOrange = mat(0xe3c59d, { roughness: 0.98, map: furMap });
    const furDark = mat(0x60442f, { roughness: 0.98 });
    const furWhite = mat(0xe9dcc4, { roughness: 0.98 });
    const noseMat = mat(0xb77d70, { roughness: 0.82 });
    const eyeWhite = mat(0xd8d4b9, { roughness: 0.35 });
    const iris = new THREE.MeshStandardMaterial({ color: 0x88a258, roughness: 0.22, emissive: 0x25351a, emissiveIntensity: 0.35 });
    const pupil = new THREE.MeshBasicMaterial({ color: 0x10130d });
    this.furMaterials = { furCream, furOrange, furDark, furWhite };

    this.bodyRig = new THREE.Group();
    this.bodyRig.position.y = 0.25;
    this.cat.add(this.bodyRig);

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.33, 20, 14), furCream);
    body.scale.set(1.38, 0.58, 0.72);
    body.castShadow = true;
    body.receiveShadow = true;
    this.bodyRig.add(body);
    this.body = body;

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), furWhite);
    chest.scale.set(0.85, 0.74, 0.62);
    chest.position.set(0, -0.03, -0.21);
    this.bodyRig.add(chest);

    // 背上的斑纹交给贴图，保持轮廓柔软
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 9), furOrange);
    shoulder.scale.set(1.0, 0.45, 0.66);
    shoulder.position.set(0, 0.14, 0.07);
    this.bodyRig.add(shoulder);
    const haunch = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 9), furOrange);
    haunch.scale.set(0.8, 0.55, 0.78);
    haunch.position.set(-0.18, 0.1, 0.16);
    this.bodyRig.add(haunch);

    // 四条腿
    this.legs = [];
    const legPositions = [
      [-0.17, 0.02, -0.22, 'front'],
      [0.17, 0.02, -0.22, 'front'],
      [-0.19, 0.02, 0.22, 'back'],
      [0.19, 0.02, 0.22, 'back'],
    ];
    for (const [x, y, z] of legPositions) {
      const leg = new THREE.Group();
      leg.position.set(x, y, z);
      leg.rotation.x = 0;
      this.bodyRig.add(leg);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.2, 8), furCream);
      upper.position.y = -0.11;
      upper.castShadow = true;
      leg.add(upper);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 7), furCream);
      paw.scale.set(1.0, 0.52, 1.25);
      paw.position.set(0, -0.23, -0.03);
      leg.add(paw);
      for (let t = 0; t < 3; t += 1) {
        const toe = new THREE.Mesh(new THREE.SphereGeometry(0.017, 5, 4), noseMat);
        toe.position.set(-0.032 + t * 0.032, -0.23, -0.1);
        leg.add(toe);
      }
      this.legs.push(leg);
    }

    // 头
    this.headRig = new THREE.Group();
    this.headRig.position.set(0, 0.12, -0.34);
    this.headRig.scale.setScalar(0.84);
    this.bodyRig.add(this.headRig);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), furCream);
    head.scale.set(1.0, 0.95, 0.92);
    head.castShadow = true;
    this.headRig.add(head);
    this.head = head;

    for (let i = 0; i < 3; i += 1) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.02, 0.13), furOrange);
      stripe.position.set(-0.07 + i * 0.07, 0.18, -0.06);
      stripe.rotation.x = -0.18;
      this.headRig.add(stripe);
    }
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), furWhite);
    muzzle.scale.set(1.12, 0.66, 0.6);
    muzzle.position.set(0, -0.06, -0.17);
    this.headRig.add(muzzle);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), noseMat);
    nose.position.set(0, -0.035, -0.248);
    nose.scale.set(1.3, 0.8, 0.72);
    this.headRig.add(nose);
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 4, 8, Math.PI), furDark);
    mouth.position.set(0, -0.078, -0.232);
    this.headRig.add(mouth);

    // 耳朵
    this.ears = [];
    for (const side of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(side * 0.13, 0.17, -0.01);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.15, 4), side < 0 ? furCream : furOrange);
      cone.position.y = 0.07;
      cone.rotation.z = side * 0.24;
      cone.castShadow = true;
      ear.add(cone);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 4), mat(0xbc8b82, { roughness: 0.95 }));
      inner.position.set(side * 0.01, 0.08, -0.02);
      inner.rotation.z = side * 0.24;
      ear.add(inner);
      this.headRig.add(ear);
      this.ears.push(ear);
    }

    // 眼睛（可以看到开合、眨眼和瞳孔）
    this.eyes = [];
    for (const side of [-1, 1]) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.078, 0.028, -0.203);
      this.headRig.add(eyeGroup);
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), eyeWhite);
      white.scale.set(1.12, 0.82, 0.38);
      eyeGroup.add(white);
      const green = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 8), iris);
      green.position.z = -0.016;
      green.scale.set(1, 1, 0.38);
      eyeGroup.add(green);
      const black = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), pupil);
      black.position.z = -0.031;
      black.scale.set(0.72, 1.35, 0.35);
      eyeGroup.add(black);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.58), furCream);
      lid.position.y = 0.011;
      lid.rotation.x = 0.1;
      eyeGroup.add(lid);
      this.eyes.push({ group: eyeGroup, lid, side });
      // 胡须
      const whiskerMat = new THREE.LineBasicMaterial({ color: 0xe6ddc8, transparent: true, opacity: 0.55 });
      for (let i = 0; i < 3; i += 1) {
        const points = [
          new THREE.Vector3(side * 0.09, -0.04 + i * 0.025, -0.2),
          new THREE.Vector3(side * 0.34, -0.035 + i * 0.055, -0.14 + i * 0.025),
        ];
        const geo = new THREE.BufferGeometry().setFromPoints(points);
        this.headRig.add(new THREE.Line(geo, whiskerMat));
      }
    }

    // 尾巴：一条柔软的曲线，整体轻轻摆动
    this.tailRoot = new THREE.Group();
    this.tailRoot.position.set(0, 0.08, 0.25);
    this.bodyRig.add(this.tailRoot);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.08, 0.02, 0.12),
      new THREE.Vector3(0.2, 0.03, 0.2),
      new THREE.Vector3(0.34, 0.02, 0.16),
      new THREE.Vector3(0.4, 0.0, 0.02),
      new THREE.Vector3(0.34, -0.01, -0.11),
    ]);
    const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 28, 0.043, 7, false), furOrange);
    tailMesh.castShadow = true;
    this.tailRoot.add(tailMesh);
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), furWhite);
    tailTip.position.set(0.34, -0.01, -0.11);
    this.tailRoot.add(tailTip);
    this.tailMesh = tailMesh;
    this.tailTip = tailTip;

    // 项圈与铃铛
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.024, 6, 16), mat(0x6d2b27, { roughness: 0.75 }));
    collar.position.set(0, -0.09, -0.03);
    collar.rotation.x = Math.PI / 2;
    this.headRig.add(collar);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), mat(0xd7ab5b, { roughness: 0.3, metalness: 0.6 }));
    bell.position.set(0, -0.14, -0.15);
    this.headRig.add(bell);

    this.cat.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  buildHearts() {
    const texture = heartTexture();
    this.hearts = [];
    for (let i = 0; i < 6; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: true,
      });
      const sprite = new THREE.Sprite(material);
      sprite.scale.setScalar(0.26);
      sprite.userData.phase = i / 6;
      sprite.raycast = () => {};
      this.catRoot.add(sprite);
      this.hearts.push(sprite);
    }
  }

  registerInteraction() {
    this.interactable = {
      id: 'sleeping-cat',
      object3D: this.catRoot,
      range: 2.7,
      getPrompt: () => {
        if (this.petTimer > 0) {
          return { key: '左键', text: '猫在你的手心里打呼噜', sub: '再摸一会儿也可以' };
        }
        if (this.travel) {
          return { key: '左键', text: '拦下这只赶路的猫', sub: '它正沿着雪地走向下一个暖和地方' };
        }
        const label = this.stateDefinitions[this.state]?.label || '猫';
        return {
          key: '左键',
          text: this.affection === 0 ? `蹲下来摸摸猫（${label}）` : `再摸摸这只懒猫（${label}）`,
          sub: this.affection === 0 ? '它睡得很沉，胡须一抖一抖' : `呼噜声 × ${this.affection}`,
        };
      },
      primary: () => this.pet(),
      secondary: () => this.pet(),
    };
    this.world.addInteractable(this.interactable);
  }

  pet() {
    if (this.cooldown > 0) return;
    this.cooldown = 1.2;
    this.petTimer = 2.7;
    this.affection += 1;
    this.heartLife = 1.7;
    const game = this.world.game;
    game.player.playAction('pet', 1.6);
    game.audio.startPurr(2.9);
    if (this.affection === 1) {
      game.ui.showToast('猫睁开一只眼，又懒洋洋地闭上了。');
    } else if (this.affection === 3) {
      game.ui.showToast('猫翻了个身，把肚皮朝向了火光。');
    } else if (this.affection === 6) {
      game.ui.showToast('它大概知道，今晚你哪儿也不会去。');
    } else {
      game.audio.playCatMeow();
      game.ui.showToast('猫的呼噜声从掌心传过来。');
    }
    for (const heart of this.hearts) {
      heart.userData.phase = Math.random() * 0.6;
      heart.position.set(
        (Math.random() - 0.5) * 0.5,
        0.5 + Math.random() * 0.15,
        (Math.random() - 0.5) * 0.4,
      );
      heart.material.opacity = 0;
    }
  }

  setState(key, immediate = false) {
    const defs = this.stateDefinitions;
    const target = defs[key];
    if (!target) return;
    this.state = key;
    const order = ['sleep', 'fire', 'bench', 'tree'];
    const orderIndex = order.indexOf(key);
    if (orderIndex >= 0) this.stateIndex = orderIndex;
    this.stateTimer = target.timer || 120;
    this.zzzSign.visible = key === 'sleep';
    if (immediate) {
      this.catRoot.position.set(target.x, target.y, target.z);
      this.catRoot.rotation.y = target.yaw;
      this.visualPose = target.pose;
      this.travel = null;
      this.updateAudioPosition();
      return;
    }
    this.visualPose = 'walk';
    const from = this.catRoot.position.clone();
    const distance = Math.hypot(target.x - from.x, target.z - from.z);
    this.travel = {
      from,
      to: new THREE.Vector3(target.x, target.y, target.z),
      elapsed: 0,
      duration: clamp(distance / 0.72, 0.5, 9.5),
      yawFrom: this.catRoot.rotation.y,
      yawTo: target.yaw,
      pose: target.pose,
      key,
    };
    const game = this.world.game;
    game.audio?.playCatMeow();
    if (game.started) game.ui.showToast(target.toast, 3600);
  }

  finishTravel() {
    if (!this.travel) return;
    const target = this.travel;
    this.catRoot.position.copy(target.to);
    this.catRoot.rotation.y = target.yawTo;
    this.visualPose = target.pose;
    this.travel = null;
    this.zzzSign.visible = this.state === 'sleep';
    this.updateAudioPosition();
  }

  nextState() {
    const order = ['sleep', 'fire', 'bench', 'tree'];
    this.stateIndex = (this.stateIndex + 1) % order.length;
    this.setState(order[this.stateIndex]);
  }

  updateAudioPosition() {
    const worldPos = this.catRoot.position;
    this.world.game.audio?.setCatPosition(new THREE.Vector3(worldPos.x, worldPos.y + 0.25, worldPos.z));
  }

  update(dt) {
    this.time += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.petTimer = Math.max(0, this.petTimer - dt);
    this.blink = Math.max(0, this.blink - dt);
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blink = 0.16;
      this.nextBlink = 2.2 + Math.random() * 3.4;
    }

    this.stateTimer -= dt;
    if (this.travel) {
      this.travel.elapsed += dt;
      const t = clamp(this.travel.elapsed / this.travel.duration, 0, 1);
      const eased = t * t * (3 - 2 * t);
      this.catRoot.position.lerpVectors(this.travel.from, this.travel.to, eased);
      this.catRoot.rotation.y = damp(this.catRoot.rotation.y, this.travel.yawTo, 5, dt);
      this.visualPose = 'walk';
      if (t >= 1) this.finishTravel();
    } else if (this.stateTimer <= 0) {
      this.nextState();
    }

    this.animate(dt);
    this.updateHearts(dt);
    this.updateAudioPosition();
  }

  animate(dt) {
    const breathing = Math.sin(this.time * 1.45) * 0.01;
    const walk = this.visualPose === 'walk';
    const sleep = this.visualPose === 'sleep';
    const sit = this.visualPose === 'sit';
    const loaf = this.visualPose === 'loaf';
    const bodyTargetY = sleep ? 0.17 : loaf ? 0.21 : sit ? 0.3 : 0.3;
    this.bodyRig.position.y = damp(this.bodyRig.position.y, bodyTargetY + breathing * 0.5, 6, dt);
    this.body.scale.x = damp(this.body.scale.x, sleep || loaf ? 1.31 : 1.18, 4, dt);
    this.body.scale.y = damp(this.body.scale.y, sleep || loaf ? 0.54 : 0.7, 4, dt);
    this.body.scale.z = damp(this.body.scale.z, sleep ? 0.95 : 0.8, 4, dt);
    this.bodyRig.rotation.x = damp(this.bodyRig.rotation.x, sit ? -0.28 : sleep ? 0.1 : 0, 4, dt);

    for (const leg of this.legs) {
      const shouldShow = walk || sit;
      leg.visible = shouldShow;
      if (walk) {
        const phase = this.time * 10 + this.legs.indexOf(leg) * Math.PI * 0.9;
        leg.rotation.x = Math.sin(phase) * 0.55;
        leg.position.y = 0.02 + Math.max(0, Math.cos(phase)) * 0.015;
      } else if (sit) {
        leg.rotation.x = leg.position.z < 0 ? 0.15 : -1.15;
      } else {
        leg.rotation.x = 0;
      }
    }

    const headTargetY = 0.15 + (sit ? 0.1 : sleep ? -0.08 : 0.02) + breathing * 0.4;
    this.headRig.position.y = damp(this.headRig.position.y, headTargetY, 5, dt);
    this.headRig.rotation.x = damp(this.headRig.rotation.x, sleep ? 0.2 : walk ? -0.06 : -0.12, 4, dt);
    this.headRig.rotation.z = damp(this.headRig.rotation.z, sleep ? 0.16 : 0, 4, dt);
    this.headRig.rotation.y = damp(this.headRig.rotation.y, this.petTimer > 0 ? Math.sin(this.time * 3) * 0.12 : 0, 5, dt);

    for (const eye of this.eyes) {
      const closed = sleep || this.blink > 0 || (loaf && Math.sin(this.time * 0.27) > 0.92);
      eye.lid.scale.y = damp(eye.lid.scale.y, closed ? 1 : 0.16, 16, dt);
      eye.lid.position.y = damp(eye.lid.position.y, closed ? -0.02 : 0.02, 16, dt);
    }

    for (const ear of this.ears) {
      ear.rotation.z = Math.sin(this.time * 0.8 + this.ears.indexOf(ear) * 1.7) * 0.035;
      if (this.petTimer > 0) ear.rotation.z += Math.sin(this.time * 5 + this.ears.indexOf(ear)) * 0.06;
    }

    const tailWave = Math.sin(this.time * (walk ? 4 : 1.7));
    this.tailRoot.rotation.y = damp(this.tailRoot.rotation.y, sleep ? 0.65 : sit ? 0.3 : walk ? 0.08 : 0.18, 3.5, dt);
    this.tailRoot.rotation.x = damp(this.tailRoot.rotation.x, sleep ? 0.08 : sit ? 0.48 : walk ? -0.2 : 0.12, 3.5, dt);
    this.tailRoot.rotation.z = tailWave * (walk ? 0.1 : 0.035);
  }

  updateHearts(dt) {
    if (this.heartLife <= 0) return;
    this.heartLife -= dt;
    for (const heart of this.hearts) {
      heart.userData.phase += dt * 0.45;
      const t = heart.userData.phase;
      if (t > 1) {
        heart.material.opacity = 0;
        continue;
      }
      heart.position.y = 0.5 + t * 1.05;
      heart.position.x += Math.sin(t * 8 + heart.userData.phase * 3) * dt * 0.065;
      heart.material.opacity = Math.sin(t * Math.PI) * 0.9;
      heart.scale.setScalar(0.16 + t * 0.24);
    }
  }

  serialize() {
    return {
      affection: this.affection,
      state: this.state,
      stateIndex: this.stateIndex,
      stateTimer: this.stateTimer,
    };
  }

  restore(data) {
    if (!data) return;
    this.affection = Number(data.affection) || 0;
    const order = ['sleep', 'fire', 'bench', 'tree'];
    const stateKey = order.includes(data.state) ? data.state : order[Number(data.stateIndex) || 0];
    const index = order.indexOf(stateKey);
    if (index >= 0) {
      this.stateIndex = index;
      this.setState(stateKey, true);
      this.stateTimer = Number.isFinite(data.stateTimer) ? data.stateTimer : 120;
    }
  }
}
