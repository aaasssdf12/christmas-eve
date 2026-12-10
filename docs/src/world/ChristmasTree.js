import * as THREE from 'three';
import { makeCanvasTexture, makeGlowTexture, makeBarkTexture, makeFabricTexture, mulberry32, mergeStaticMeshes, TAU, clamp } from '../utils.js';

const TREE_HEIGHT = 8.45;

function buildBranchTexture() {
  return makeCanvasTexture(1024, 1024, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const random = mulberry32(93821);
    const centerY = h * 0.535;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 主枝
    ctx.strokeStyle = '#3a291c';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(10, centerY + 12);
    ctx.quadraticCurveTo(w * 0.5, centerY + 4, w - 10, centerY - 24);
    ctx.stroke();
    ctx.strokeStyle = '#634a31';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(12, centerY + 5);
    ctx.quadraticCurveTo(w * 0.5, centerY, w - 14, centerY - 27);
    ctx.stroke();

    // 细密的松针。每个位置抽出数根针叶，靠近枝梢逐渐变短。
    for (let x = 18; x < w - 8; x += 2.2) {
      const t = x / w;
      const stemY = centerY + 9 - t * 31 + Math.sin(t * 8.5) * 4;
      const taper = Math.pow(1 - t, 0.52);
      const count = 4 + Math.floor(random() * 4);
      for (let i = 0; i < count; i += 1) {
        const upper = random() > 0.47;
        const length = (14 + random() * 46) * (0.35 + taper * 0.9);
        const angle = (upper ? -1 : 1) * (0.3 + random() * 0.7) + (upper ? -0.25 : 0.25);
        const startX = x + (random() - 0.5) * 7;
        const startY = stemY + (upper ? -1 : 1) * (1 + random() * 5);
        const endX = startX + Math.cos(angle) * length;
        const endY = startY + Math.sin(angle) * length;
        const green = 48 + Math.floor(random() * 50);
        const red = 10 + Math.floor(random() * 20);
        ctx.strokeStyle = `rgba(${red},${green},${35 + Math.floor(random() * 30)},${0.66 + random() * 0.3})`;
        ctx.lineWidth = 0.55 + random() * 0.85;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.stroke();
        if (random() > 0.62) {
          const subAngle = angle + (upper ? -0.5 : 0.5);
          ctx.strokeStyle = `rgba(${red + 8},${green + 10},${48},${0.55 + random() * 0.3})`;
          ctx.lineWidth = 0.5 + random() * 0.7;
          ctx.beginPath();
          ctx.moveTo(endX, endY);
          ctx.lineTo(endX + Math.cos(subAngle) * (3 + random() * 7), endY + Math.sin(subAngle) * (3 + random() * 7));
          ctx.stroke();
        }
      }
    }

    // 一点点雪，不抢走松针的轮廓
    for (let i = 0; i < 460; i += 1) {
      const x = 14 + random() * (w - 24);
      const t = x / w;
      const stemY = centerY + 8 - t * 28;
      const y = stemY - random() * (h * 0.25);
      const size = 0.5 + random() * 2.6;
      ctx.fillStyle = `rgba(231,242,244,${0.12 + random() * 0.42})`;
      ctx.beginPath();
      ctx.ellipse(x, y, size, size * 0.38, -0.15, 0, TAU);
      ctx.fill();
    }

    // 枝梢的雪点
    for (let i = 0; i < 130; i += 1) {
      const x = w * 0.45 + random() * w * 0.55;
      const y = centerY - 12 - random() * 36;
      ctx.fillStyle = `rgba(246,249,247,${0.2 + random() * 0.48})`;
      ctx.beginPath();
      ctx.arc(x, y, 0.5 + random() * 1.7, 0, TAU);
      ctx.fill();
    }
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 8 });
}

function buildStarGeometry() {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? 0.52 : 0.22;
    const angle = -Math.PI / 2 + (i / (points * 2)) * TAU;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    bevelSegments: 2,
    curveSegments: 2,
  });
}

function profileAt(y) {
  const t = clamp((y - 1.05) / 7.1, 0, 1);
  return 0.28 + 2.32 * Math.pow(1 - t, 0.74);
}

function makeGift(random, palette) {
  const group = new THREE.Group();
  const width = 0.26 + random() * 0.28;
  const height = 0.2 + random() * 0.22;
  const depth = 0.24 + random() * 0.26;
  const colors = palette[Math.floor(random() * palette.length)];
  const boxMat = new THREE.MeshStandardMaterial({ color: colors[0], roughness: 0.67, metalness: 0.04 });
  const ribbonMat = new THREE.MeshStandardMaterial({ color: colors[1], roughness: 0.3, metalness: 0.38 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), boxMat);
  box.position.y = height / 2 + 0.02;
  box.castShadow = true;
  box.receiveShadow = true;
  group.add(box);
  const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.045, height + 0.01, depth + 0.01), ribbonMat);
  ribbon.position.copy(box.position);
  ribbon.castShadow = true;
  group.add(ribbon);
  const ribbon2 = new THREE.Mesh(new THREE.BoxGeometry(width + 0.01, height + 0.01, 0.045), ribbonMat);
  ribbon2.position.copy(box.position);
  ribbon2.castShadow = true;
  group.add(ribbon2);
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 5, 10), ribbonMat);
  bow.rotation.x = Math.PI / 2;
  bow.position.set(0, height + 0.03, 0);
  bow.scale.set(1.2, 0.7, 1);
  bow.castShadow = true;
  group.add(bow);
  const snow = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 4),
    new THREE.MeshStandardMaterial({ color: 0xd6e3e5, roughness: 0.9 }),
  );
  snow.scale.set(width * 2.2, 0.15, depth * 1.8);
  snow.position.set(0, height + 0.035, 0);
  snow.castShadow = false;
  group.add(snow);
  return group;
}

export class ChristmasTree {
  constructor(world) {
    this.world = world;
    this.scene = world.scene;
    this.group = new THREE.Group();
    this.group.name = 'GreatChristmasTree';
    this.group.position.copy(world.positions.tree);
    this.scene.add(this.group);
    this.time = 0;
    this.lightsOn = true;
    this.random = mulberry32(31122025);
    this.pointLights = [];
    this.giftMeshes = [];
    this.build();
    world.addCollider({
      type: 'circle',
      x: world.positions.tree.x,
      z: world.positions.tree.z,
      radius: 0.62,
      maxY: TREE_HEIGHT,
      tag: 'tree',
    });
    // 树顶星、灯串、装饰球和树脚开关不参与合批
    mergeStaticMeshes(this.group, {
      exclude: [this.topper, this.switchGroup],
    });
  }

  build() {
    this.buildTrunk();
    this.buildBranches();
    this.buildOrnaments();
    this.buildGarlands();
    this.buildLights();
    this.buildTopper();
    this.buildGifts();
    this.buildSnowClumps();
    this.buildSwitch();
  }

  buildTrunk() {
    const bark = makeBarkTexture();
    const material = new THREE.MeshStandardMaterial({
      color: 0x9b7d62,
      map: bark,
      roughness: 1,
      metalness: 0,
    });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.34, TREE_HEIGHT * 0.94, 10, 5), material);
    trunk.position.y = TREE_HEIGHT * 0.47;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    this.group.add(trunk);
    for (let i = 0; i < 13; i += 1) {
      const y = 1.8 + this.random() * 4.8;
      const angle = this.random() * TAU;
      const branch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.045, 1.2 + this.random() * 0.8, 5),
        material,
      );
      branch.position.set(Math.cos(angle) * 0.18, y, Math.sin(angle) * 0.18);
      branch.rotation.z = Math.PI / 2;
      branch.rotation.y = -angle;
      branch.rotation.x = 0.5;
      branch.castShadow = true;
      this.group.add(branch);
    }

    // 深色的内层树冠，避免从缝隙看穿
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x1c3b2f,
      roughness: 0.98,
      metalness: 0,
      emissive: 0x06130d,
      emissiveIntensity: 0.35,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 7; i += 1) {
      const y = 1.05 + i * 1.02;
      const profile = profileAt(y);
      const height = 1.9 - i * 0.08;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(profile * 0.86, height, 16, 1, false), coreMat);
      cone.position.y = y + height * 0.35;
      cone.castShadow = true;
      cone.receiveShadow = true;
      this.group.add(cone);
    }
  }

  buildBranches() {
    const branchTexture = buildBranchTexture();
    const material = new THREE.MeshStandardMaterial({
      map: branchTexture,
      alphaTest: 0.28,
      side: THREE.DoubleSide,
      roughness: 0.92,
      metalness: 0,
      color: 0xffffff,
    });
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.translate(0.5, 0, 0);

    const branches = [];
    const tiers = 13;
    for (let tier = 0; tier < tiers; tier += 1) {
      const y = 1.14 + tier * 0.52;
      const count = Math.max(13, 24 - tier);
      const tierOffset = tier * 0.33;
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * TAU + tierOffset + (this.random() - 0.5) * 0.1;
        const profile = profileAt(y);
        const length = profile * (0.78 + this.random() * 0.28);
        const tilt = 0.38 + this.random() * 0.2;
        const baseRadius = 0.1 + this.random() * 0.1;
        const height = length * (0.34 + this.random() * 0.11);
        branches.push({ y, angle, length, height, tilt, baseRadius, shade: 0.84 + this.random() * 0.22 });
        // 同一方位再铺一层短枝，补足侧面厚度
        branches.push({
          y: y + 0.12 + this.random() * 0.13,
          angle: angle + 0.1 + this.random() * 0.09,
          length: length * (0.68 + this.random() * 0.16),
          height: height * (0.82 + this.random() * 0.12),
          tilt: tilt * (1.03 + this.random() * 0.18),
          baseRadius,
          shade: 0.72 + this.random() * 0.18,
        });
      }
    }

    // 内部填充枝：把树干和外层枝之间的空隙铺满，从远处看更“饱满”
    for (let i = 0; i < 210; i += 1) {
      const y = 1.3 + this.random() * 6.15;
      const profile = profileAt(y);
      const angle = this.random() * TAU;
      const length = profile * (0.33 + this.random() * 0.32);
      branches.push({
        y,
        angle,
        length,
        height: length * (0.35 + this.random() * 0.16),
        tilt: 0.55 + this.random() * 0.35,
        baseRadius: 0.06 + this.random() * 0.07,
        shade: 0.64 + this.random() * 0.16,
      });
    }

    const mesh = new THREE.InstancedMesh(geometry, material, branches.length);
    const matrix = new THREE.Matrix4();
    const base = new THREE.Vector3();
    const xAxis = new THREE.Vector3();
    const yAxis = new THREE.Vector3();
    const zAxis = new THREE.Vector3();
    const color = new THREE.Color();
    branches.forEach((branch, index) => {
      const cosA = Math.cos(branch.angle);
      const sinA = Math.sin(branch.angle);
      const cosT = Math.cos(branch.tilt);
      const sinT = Math.sin(branch.tilt);
      xAxis.set(cosA * cosT * branch.length, -sinT * branch.length, sinA * cosT * branch.length);
      yAxis.set(cosA * sinT * branch.height, cosT * branch.height, sinA * sinT * branch.height);
      zAxis.set(-sinA, 0, cosA);
      base.set(cosA * branch.baseRadius, branch.y, sinA * branch.baseRadius);
      matrix.makeBasis(xAxis, yAxis, zAxis);
      matrix.setPosition(base);
      mesh.setMatrixAt(index, matrix);
      color.setRGB(branch.shade, branch.shade * 1.05, branch.shade * 0.96);
      mesh.setColorAt(index, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.name = 'FirBranches';
    this.group.add(mesh);
    this.branches = mesh;
  }

  buildOrnaments() {
    const geometry = new THREE.SphereGeometry(1, 12, 8);
    const material = new THREE.MeshStandardMaterial({
      roughness: 0.16,
      metalness: 0.62,
      vertexColors: false,
    });
    const colors = [0xa72d2b, 0xd4a24b, 0xe9dcc4, 0x355f48, 0x7a2d37];
    const count = 210;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      const y = 1.22 + Math.pow(this.random(), 0.82) * 6.45;
      const profile = profileAt(y);
      const angle = this.random() * TAU;
      const radius = profile * (0.72 + this.random() * 0.28);
      const size = 0.045 + this.random() * 0.047;
      position.set(Math.cos(angle) * radius, y + (this.random() - 0.5) * 0.22, Math.sin(angle) * radius);
      quaternion.setFromEuler(new THREE.Euler(this.random() * 0.4, this.random() * TAU, 0));
      scale.setScalar(size);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(i, matrix);
      color.setHex(colors[Math.floor(this.random() * colors.length)]);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'TreeOrnaments';
    this.group.add(mesh);
  }

  buildGarlands() {
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xc79742, roughness: 0.32, metalness: 0.72 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0x87312f, roughness: 0.65, metalness: 0.05 });
    const makeSpiral = (turns, startY, endY, radiusScale, tube, material, twist) => {
      const points = [];
      const steps = 420;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const y = startY + (endY - startY) * t;
        const angle = t * TAU * turns + twist;
        const r = profileAt(y) * radiusScale;
        points.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
      }
      const curve = new THREE.CatmullRomCurve3(points);
      const geometry = new THREE.TubeGeometry(curve, 420, tube, 4, false);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      this.group.add(mesh);
    };
    makeSpiral(6.4, 1.2, 7.55, 0.82, 0.018, goldMat, 0.3);
    makeSpiral(5.2, 1.8, 7.2, 0.7, 0.014, redMat, 2.4);
  }

  buildLights() {
    const count = 520;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const random = this.random;
    for (let i = 0; i < count; i += 1) {
      let y;
      let angle;
      let radius;
      if (i < 380) {
        const t = i / 380;
        y = 1.18 + t * 6.5;
        angle = t * TAU * 11.4 + Math.sin(t * 18) * 0.32;
        radius = profileAt(y) * (0.82 + random() * 0.12);
      } else {
        y = 1.2 + random() * 6.45;
        angle = random() * TAU;
        radius = profileAt(y) * (0.55 + random() * 0.35);
      }
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
      phases[i] = random() * TAU;
      sizes[i] = 0.55 + random() * 0.9;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.lightUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.6) },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.lightUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uPixelRatio;
        attribute float aPhase;
        attribute float aSize;
        varying float vTwinkle;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float twinkle = 0.62 + 0.38 * sin(uTime * (1.1 + aSize * 0.6) + aPhase);
          vTwinkle = 0.65 + 0.35 * twinkle;
          gl_PointSize = aSize * uPixelRatio * (44.0 / max(-mv.z, 1.0));
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vTwinkle;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float core = smoothstep(0.22, 0.0, d);
          float halo = smoothstep(0.5, 0.08, d);
          vec3 color = mix(vec3(1.0, 0.44, 0.12), vec3(1.0, 0.88, 0.58), core);
          float alpha = (halo * 0.5 + core * 0.8) * vTwinkle * uOpacity;
          gl_FragColor = vec4(color, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.lightsPoints = new THREE.Points(geometry, material);
    this.lightsPoints.name = 'TreeFairyLights';
    this.lightsPoints.renderOrder = 4;
    this.group.add(this.lightsPoints);

    const warmLight = new THREE.PointLight(0xffb56b, 15, 14, 2);
    warmLight.position.set(0.9, 4.1, 1.3);
    warmLight.castShadow = false;
    this.group.add(warmLight);
    this.pointLights.push(warmLight);

    const baseLight = new THREE.PointLight(0xff9d4f, 9, 10, 2);
    baseLight.position.set(0, 1.15, 1.8);
    this.group.add(baseLight);
    this.pointLights.push(baseLight);

    // 树冠上方再放一层极淡的暖光，让边缘不埋在黑里
    const topLight = new THREE.PointLight(0xffd095, 8, 9, 2);
    topLight.position.set(0, 6.8, 0);
    topLight.castShadow = false;
    this.group.add(topLight);
    this.pointLights.push(topLight);
  }

  buildTopper() {
    const starGeometry = buildStarGeometry();
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xffc66d,
      emissive: 0xffa62f,
      emissiveIntensity: 1.35,
      metalness: 0.55,
      roughness: 0.22,
      toneMapped: false,
    });
    this.topper = new THREE.Group();
    this.topper.position.y = 8.38;
    const starA = new THREE.Mesh(starGeometry, starMat);
    starA.castShadow = false;
    this.topper.add(starA);
    const starB = new THREE.Mesh(starGeometry, starMat);
    starB.rotation.y = Math.PI / 2;
    starB.castShadow = false;
    this.topper.add(starB);
    this.starMaterial = starMat;

    const glowTexture = makeGlowTexture('rgba(255,245,217,0.95)', 'rgba(255,169,56,0)', 128);
    const glowMat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffc369,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    this.topperGlow = new THREE.Sprite(glowMat);
    this.topperGlow.scale.setScalar(2.2);
    this.topperGlow.position.z = 0.02;
    this.topper.add(this.topperGlow);
    this.group.add(this.topper);

  }

  buildGifts() {
    const palette = [
      [0x7e2b2c, 0xd4ad65],
      [0x2d4c3a, 0xd6b06a],
      [0xb8a382, 0x8c2f2d],
      [0x553651, 0xd8b26d],
      [0x8c3d2c, 0xead8b6],
    ];
    const count = 12;
    for (let i = 0; i < count; i += 1) {
      const gift = makeGift(this.random, palette);
      const angle = (i / count) * TAU + this.random() * 0.45;
      const radius = 2.05 + this.random() * 1.45;
      gift.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      gift.rotation.y = this.random() * TAU;
      gift.scale.setScalar(0.72 + this.random() * 0.7);
      this.group.add(gift);
      this.giftMeshes.push(gift);
    }

    const skirtTexture = makeFabricTexture('#6d292b');
    const skirtMat = new THREE.MeshStandardMaterial({
      map: skirtTexture,
      roughness: 0.92,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(1.82, 2.65, 0.045, 48, 1, true), skirtMat);
    skirt.position.y = 0.045;
    skirt.receiveShadow = true;
    this.group.add(skirt);

    // 树脚的木台与雪
    const standMat = new THREE.MeshStandardMaterial({ color: 0x543725, roughness: 0.9 });
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.92, 0.18, 12), standMat);
    stand.position.y = 0.09;
    stand.castShadow = true;
    stand.receiveShadow = true;
    this.group.add(stand);
  }

  buildSnowClumps() {
    const geometry = new THREE.IcosahedronGeometry(1, 1);
    const material = new THREE.MeshStandardMaterial({ color: 0xdce8e9, roughness: 0.9, metalness: 0 });
    const count = 70;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (let i = 0; i < count; i += 1) {
      const y = 1.35 + this.random() * 6.2;
      const profile = profileAt(y);
      const angle = this.random() * TAU;
      const radius = profile * (0.45 + this.random() * 0.52);
      position.set(Math.cos(angle) * radius, y + 0.08, Math.sin(angle) * radius);
      quaternion.setFromEuler(new THREE.Euler(this.random(), this.random() * TAU, this.random()));
      scale.set(0.04 + this.random() * 0.08, 0.015 + this.random() * 0.028, 0.03 + this.random() * 0.07);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.name = 'TreeSnow';
    this.group.add(mesh);
  }

  buildSwitch() {
    const group = new THREE.Group();
    group.position.set(-2.7, 0, 2.35);
    group.rotation.y = 0.42;
    const postMat = new THREE.MeshStandardMaterial({ color: 0x473326, roughness: 0.92 });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x5f2729, roughness: 0.6, metalness: 0.12 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd0a85c, roughness: 0.3, metalness: 0.8 });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.0, 0.11), postMat);
    post.position.y = 0.5;
    post.castShadow = true;
    post.receiveShadow = true;
    group.add(post);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.16), boxMat);
    box.position.set(0, 1.02, 0);
    box.castShadow = true;
    box.receiveShadow = true;
    group.add(box);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.012), brassMat);
    plate.position.set(0, 1.07, 0.085);
    group.add(plate);
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 8), brassMat);
    lever.position.set(0, 0.94, 0.1);
    lever.rotation.x = 0.45;
    group.add(lever);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), brassMat);
    knob.position.set(0, 0.98, 0.18);
    group.add(knob);
    group.traverse((child) => {
      if (child.isMesh) child.castShadow = true;
    });
    this.group.add(group);
    this.switchGroup = group;

    const interactable = {
      id: 'tree-switch',
      object3D: group,
      range: 3.2,
      getPrompt: () => ({
        key: '左键',
        text: this.lightsOn ? '关掉圣诞树灯' : '点亮圣诞树灯',
        sub: '树脚下的小开关',
      }),
      primary: () => {
        this.setLights(!this.lightsOn);
        this.world.game.ui.showToast(this.lightsOn ? '圣诞树亮起来了。' : '树灯暂时熄灭，星星显得更亮了。');
        this.world.game.audio.playClick();
      },
      secondary: () => {
        this.setLights(!this.lightsOn);
        this.world.game.ui.showToast(this.lightsOn ? '圣诞树亮起来了。' : '树灯暂时熄灭，星星显得更亮了。');
        this.world.game.audio.playClick();
      },
    };
    this.world.addInteractable(interactable);
  }

  setLights(on) {
    this.lightsOn = on;
    if (this.lightsPoints) this.lightsPoints.visible = on;
    this.pointLights.forEach((light) => {
      light.visible = on;
    });
    if (this.starMaterial) {
      this.starMaterial.emissiveIntensity = on ? 1.35 : 0.35;
    }
    if (this.topperGlow) this.topperGlow.material.opacity = on ? 0.62 : 0.08;
  }

  serialize() {
    return { lightsOn: this.lightsOn };
  }

  restore(data) {
    if (data && typeof data.lightsOn === 'boolean') this.setLights(data.lightsOn);
  }

  update(dt, elapsed) {
    this.time += dt;
    if (this.lightUniforms) {
      this.lightUniforms.uTime.value = this.time;
      this.lightUniforms.uOpacity.value = this.lightsOn ? 1 : 0;
      this.lightUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 1.6);
    }
    if (this.topper) {
      this.topper.rotation.y = Math.sin(this.time * 0.2) * 0.08;
      this.topperGlow.material.opacity = (this.lightsOn ? 0.55 : 0.08) + Math.sin(this.time * 2.1) * 0.04;
    }
    if (this.pointLights.length > 0 && this.lightsOn) {
      this.pointLights[0].intensity = 15 + Math.sin(this.time * 3.1) * 1.1 + Math.sin(this.time * 7.2) * 0.5;
      this.pointLights[1].intensity = 9 + Math.sin(this.time * 2.7 + 1.4) * 0.6;
    }
  }
}
