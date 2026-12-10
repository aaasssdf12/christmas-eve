import * as THREE from 'three';
import { makeFabricTexture, makeCanvasTexture, mulberry32 } from '../utils.js';

const matCache = new Map();

function mat(color, options = {}) {
  const key = `${color}-${options.roughness || 0.8}-${options.metalness || 0}-${options.emissive || ''}`;
  if (matCache.has(key)) return matCache.get(key);
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.82,
    metalness: options.metalness ?? 0.02,
    emissive: options.emissive || 0x000000,
    emissiveIntensity: options.emissiveIntensity || 0,
  });
  matCache.set(key, material);
  return material;
}

function addMesh(group, geometry, material, position, rotation = null) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const SPHERE = new THREE.SphereGeometry(0.5, 12, 8);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
const CAPSULE = new THREE.CapsuleGeometry(0.5, 1, 4, 8);

function sausageMesh(cooked = false, burnt = false) {
  const group = new THREE.Group();
  const bodyColor = burnt ? 0x2b1b14 : cooked ? 0x9c4a21 : 0xb75c58;
  const bodyMat = mat(bodyColor, { roughness: 0.62 });
  for (let i = 0; i < 2; i += 1) {
    const mesh = addMesh(
      group,
      new THREE.CapsuleGeometry(0.075, 0.25, 4, 8),
      bodyMat,
      [0, 0, i === 0 ? -0.07 : 0.07],
      [0, 0, Math.PI / 2],
    );
    if (cooked && !burnt) {
      const crustMat = mat(0x4b2410, { roughness: 0.7 });
      for (let j = 0; j < 3; j += 1) {
        const stripe = addMesh(group, new THREE.TorusGeometry(0.077, 0.008, 4, 10, Math.PI), crustMat, [(-0.16 + j * 0.16), 0, i === 0 ? -0.07 : 0.07], [0, Math.PI / 2, 0]);
        stripe.scale.y = 0.82;
      }
    }
  }
  return group;
}

function marshmallowMesh(cooked = false, burnt = false) {
  const group = new THREE.Group();
  const color = burnt ? 0x241610 : cooked ? 0xc58f47 : 0xf4ead8;
  const body = addMesh(group, new THREE.CylinderGeometry(0.115, 0.12, 0.22, 14), mat(color, { roughness: 0.92 }), [0, 0.03, 0]);
  if (cooked && !burnt) {
    addMesh(group, new THREE.CylinderGeometry(0.118, 0.118, 0.06, 14), mat(0x8f4b19, { roughness: 0.8 }), [0, 0.12, 0]);
  }
  body.rotation.z = 0.06;
  return group;
}

function potatoMesh(cooked = false, burnt = false) {
  const group = new THREE.Group();
  const color = burnt ? 0x24160e : cooked ? 0x9d5b28 : 0x9b7444;
  const geometry = new THREE.IcosahedronGeometry(0.17, 1);
  const potato = addMesh(group, geometry, mat(color, { roughness: 0.95 }), [0, 0.04, 0]);
  potato.scale.set(1.22, 0.86, 0.9);
  potato.rotation.set(0.2, 0.6, 0.03);
  const dotMat = mat(cooked ? 0xd7a866 : 0x6f4b2d, { roughness: 1 });
  for (let i = 0; i < 8; i += 1) {
    const angle = i * 2.399;
    const dot = addMesh(group, SPHERE, dotMat, [Math.cos(angle) * 0.12, 0.1 + (i % 3) * 0.02, Math.sin(angle) * 0.09]);
    dot.scale.setScalar(0.014);
  }
  return group;
}

function steakMesh(cooked = false, burnt = false) {
  const group = new THREE.Group();
  const color = burnt ? 0x22130d : cooked ? 0x6f3520 : 0x9b3e41;
  const body = addMesh(group, new THREE.BoxGeometry(0.3, 0.07, 0.22), mat(color, { roughness: 0.6 }), [0, 0.02, 0]);
  body.rotation.z = -0.06;
  const fatMat = mat(cooked ? 0xd5b287 : 0xe5c3b0, { roughness: 0.65 });
  for (let i = 0; i < 4; i += 1) {
    const fat = addMesh(group, new THREE.BoxGeometry(0.025, 0.075, 0.2), fatMat, [-0.1 + i * 0.065, 0.025, 0], [0, 0.2, 0]);
    fat.scale.y = 0.9;
  }
  return group;
}

function cocoaMesh() {
  const group = new THREE.Group();
  const mugMat = mat(0xb23f32, { roughness: 0.5 });
  const enamelMat = mat(0xe9dfcb, { roughness: 0.65 });
  addMesh(group, new THREE.CylinderGeometry(0.12, 0.105, 0.24, 16), enamelMat, [0, 0.03, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.108, 0.095, 0.17, 16), mugMat, [0, 0.04, 0]);
  addMesh(group, new THREE.TorusGeometry(0.075, 0.017, 6, 12, Math.PI * 1.6), mugMat, [0.13, 0.05, 0], [0, 0, -0.25]);
  const drink = addMesh(group, new THREE.CircleGeometry(0.105, 20), mat(0x4c281a, { roughness: 0.35 }), [0, 0.158, 0], [-Math.PI / 2, 0, 0]);
  drink.castShadow = false;
  return group;
}

function cookieMesh() {
  const group = new THREE.Group();
  const cookie = addMesh(group, new THREE.CylinderGeometry(0.14, 0.14, 0.035, 16), mat(0x9b6636, { roughness: 0.9 }), [0, 0.02, 0]);
  cookie.rotation.x = 0.08;
  const chipMat = mat(0x3a2014, { roughness: 0.8 });
  for (let i = 0; i < 7; i += 1) {
    const a = i * 2.2;
    const chip = addMesh(group, SPHERE, chipMat, [Math.cos(a) * 0.08, 0.042, Math.sin(a) * 0.08]);
    chip.scale.setScalar(0.025);
  }
  return group;
}

function woodMesh() {
  const group = new THREE.Group();
  const barkMat = mat(0x54341f, { roughness: 1 });
  const endMat = mat(0xb18955, { roughness: 0.95 });
  for (let i = 0; i < 3; i += 1) {
    const log = addMesh(group, new THREE.CylinderGeometry(0.075, 0.085, 0.55, 8), barkMat, [0, 0.03 + i * 0.02, i === 0 ? -0.08 : 0.08], [0, 0, Math.PI / 2]);
    log.rotation.y = i * 0.08;
    const capA = addMesh(group, new THREE.CircleGeometry(0.078, 8), endMat, [0.276, 0.03 + i * 0.02, i === 0 ? -0.08 : 0.08], [0, Math.PI / 2, 0]);
    capA.rotation.y = Math.PI / 2;
    const capB = addMesh(group, new THREE.CircleGeometry(0.082, 8), endMat, [-0.276, 0.03 + i * 0.02, i === 0 ? -0.08 : 0.08], [0, -Math.PI / 2, 0]);
    capB.rotation.y = -Math.PI / 2;
  }
  group.rotation.z = 0.05;
  return group;
}

function matchesMesh() {
  const group = new THREE.Group();
  addMesh(group, new THREE.BoxGeometry(0.3, 0.075, 0.2), mat(0x8d3930, { roughness: 0.85 }), [0, 0.02, 0]);
  const labelMat = mat(0xe4c88e, { roughness: 0.85 });
  addMesh(group, new THREE.BoxGeometry(0.2, 0.078, 0.12), labelMat, [0, 0.022, 0.005]);
  for (let i = 0; i < 5; i += 1) {
    const stick = addMesh(group, new THREE.CylinderGeometry(0.007, 0.007, 0.25, 5), mat(0xd9c29f, { roughness: 1 }), [-0.1 + i * 0.045, 0.09, -0.13], [Math.PI / 2, 0, 0]);
    stick.rotation.x = Math.PI / 2 + 0.08;
    addMesh(group, SPHERE, mat(0x8e2720, { roughness: 0.9 }), [-0.1 + i * 0.045, 0.09, -0.255]).scale.setScalar(0.022);
  }
  return group;
}

function appleMesh() {
  const group = new THREE.Group();
  const apple = addMesh(group, SPHERE, mat(0x9b2f2d, { roughness: 0.45 }), [0, 0.05, 0]);
  apple.scale.set(0.18, 0.18, 0.18);
  addMesh(group, new THREE.CylinderGeometry(0.01, 0.012, 0.12, 5), mat(0x4a2d17), [0, 0.2, 0], [0, 0, 0.18]);
  const leaf = addMesh(group, new THREE.SphereGeometry(0.06, 6, 4), mat(0x426135, { roughness: 0.8 }), [0.06, 0.21, 0]);
  leaf.scale.set(0.65, 0.16, 0.3);
  return group;
}

function ornamentMesh() {
  const group = new THREE.Group();
  const body = addMesh(group, SPHERE, new THREE.MeshStandardMaterial({ color: 0xa52f2d, roughness: 0.18, metalness: 0.45 }), [0, 0.02, 0]);
  body.scale.setScalar(0.26);
  addMesh(group, new THREE.TorusGeometry(0.035, 0.009, 5, 9), mat(0xd7b267, { metalness: 0.75, roughness: 0.22 }), [0, 0.22, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.025, 0.025, 0.04, 8), mat(0xd7b267, { metalness: 0.75, roughness: 0.22 }), [0, 0.18, 0]);
  return group;
}

function candyCaneMesh() {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.18, 0),
    new THREE.Vector3(0, 0.08, 0),
    new THREE.Vector3(0.02, 0.2, 0),
    new THREE.Vector3(0.12, 0.26, 0),
    new THREE.Vector3(0.19, 0.2, 0),
    new THREE.Vector3(0.19, 0.11, 0),
  ]);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.022, 6, false), mat(0xf2e9de, { roughness: 0.55 }));
  tube.castShadow = true;
  group.add(tube);
  for (let i = 0; i < 8; i += 1) {
    const t = 0.07 + i * 0.12;
    const point = curve.getPoint(t);
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.006, 4, 8), mat(0xa62d2b, { roughness: 0.5 }));
    stripe.position.copy(point);
    stripe.rotation.x = Math.PI / 2;
    group.add(stripe);
  }
  return group;
}

function bottleMesh(color = 0x8f3a2a, capColor = 0x2b2521, liquidColor = null, scale = 1) {
  const group = new THREE.Group();
  const glass = mat(color, { roughness: 0.35, metalness: 0.05 });
  addMesh(group, new THREE.CylinderGeometry(0.065, 0.075, 0.24, 12), glass, [0, 0.14, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.035, 0.055, 0.08, 12), glass, [0, 0.295, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.038, 0.038, 0.045, 10), mat(capColor, { roughness: 0.5 }), [0, 0.342, 0]);
  addMesh(group, new THREE.BoxGeometry(0.125, 0.09, 0.015), mat(0xe4d6b8, { roughness: 0.85 }), [0, 0.155, 0.071]);
  if (liquidColor !== null) {
    addMesh(group, new THREE.CylinderGeometry(0.055, 0.063, 0.12, 12), mat(liquidColor, { roughness: 0.3 }), [0, 0.105, 0]);
  }
  group.scale.setScalar(scale);
  return group;
}

function jarMesh(color = 0xe2b85d, lidColor = 0x763b2a, scale = 1) {
  const group = new THREE.Group();
  addMesh(group, new THREE.CylinderGeometry(0.12, 0.105, 0.19, 14), mat(0xd7d1c4, { roughness: 0.35, metalness: 0.05 }), [0, 0.12, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.105, 0.105, 0.12, 14), mat(color, { roughness: 0.55 }), [0, 0.1, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.115, 0.115, 0.04, 14), mat(lidColor, { roughness: 0.5, metalness: 0.25 }), [0, 0.23, 0]);
  addMesh(group, new THREE.TorusGeometry(0.115, 0.012, 4, 16), mat(0xb79f80, { roughness: 0.7 }), [0, 0.12, 0]);
  group.scale.setScalar(scale);
  return group;
}

function cartonMesh(color = 0xe8e3d4, stripe = 0x4e7a69, scale = 1) {
  const group = new THREE.Group();
  addMesh(group, new THREE.BoxGeometry(0.24, 0.37, 0.17), mat(color, { roughness: 0.82 }), [0, 0.2, 0]);
  addMesh(group, new THREE.BoxGeometry(0.245, 0.12, 0.175), mat(stripe, { roughness: 0.7 }), [0, 0.21, 0]);
  // 屋顶形纸盒上沿
  addMesh(group, new THREE.BoxGeometry(0.17, 0.06, 0.13), mat(color, { roughness: 0.82 }), [0, 0.405, 0], [0, 0, 0.2]).scale.set(0.9, 1, 0.9);
  addMesh(group, new THREE.BoxGeometry(0.17, 0.06, 0.13), mat(color, { roughness: 0.82 }), [0, 0.405, 0], [0, 0, -0.2]).scale.set(0.9, 1, 0.9);
  addMesh(group, new THREE.CylinderGeometry(0.022, 0.022, 0.035, 8), mat(0x3c6f83, { roughness: 0.45 }), [0.045, 0.445, 0]);
  addMesh(group, new THREE.TorusGeometry(0.026, 0.006, 4, 10), mat(0x3c6f83, { roughness: 0.45 }), [0.045, 0.46, 0], [Math.PI / 2, 0, 0]);
  // 正面的牛奶标签
  const labelTexture = makeCanvasTexture(256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#f2eee3';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#4d7b8c';
    ctx.fillRect(0, h * 0.17, w, h * 0.11);
    ctx.fillRect(0, h * 0.73, w, h * 0.06);
    ctx.fillStyle = '#2d4d56';
    ctx.textAlign = 'center';
    ctx.font = 'bold 42px "Microsoft YaHei", sans-serif';
    ctx.fillText('鲜牛奶', w / 2, h * 0.42);
    ctx.font = '18px Georgia';
    ctx.fillText('FRESH MILK', w / 2, h * 0.5);
    // 一头很简化的牛
    ctx.strokeStyle = '#5d8390';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.63, 48, 20, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * 0.43, h * 0.58);
    ctx.lineTo(w * 0.4, h * 0.52);
    ctx.moveTo(w * 0.57, h * 0.58);
    ctx.lineTo(w * 0.6, h * 0.52);
    ctx.stroke();
    ctx.fillStyle = '#7c8d91';
    ctx.font = '15px "Microsoft YaHei", sans-serif';
    ctx.fillText('松雪牧场 · 250ml', w / 2, h * 0.85);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.26), new THREE.MeshBasicMaterial({ map: labelTexture, toneMapped: false }));
  label.position.set(0, 0.2, 0.087);
  group.add(label);
  group.scale.setScalar(scale);
  return group;
}

const foodTextureCache = new Map();

function foodTexture(key, draw) {
  if (foodTextureCache.has(key)) return foodTextureCache.get(key);
  const texture = makeCanvasTexture(256, 256, (ctx, w, h) => {
    draw(ctx, w, h, mulberry32(key.length * 977 + key.charCodeAt(0) * 131));
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  foodTextureCache.set(key, texture);
  return texture;
}

function produceMaterial(kind, fallbackColor, roughness = 0.72) {
  const palette = {
    tomato: ['#a92f2b', '#d94b38', '#7f2423'],
    egg: ['#f2e9d9', '#ded0b8', '#c9b99e'],
    onion: ['#a8785c', '#cfb08d', '#7e503a'],
    garlic: ['#e8ddc8', '#cbbca2', '#b19c80'],
    ginger: ['#bd955c', '#e0c590', '#8f6336'],
    carrot: ['#c76a2d', '#e4944c', '#9f4b20'],
    cabbage: ['#829f62', '#b2c692', '#547b46'],
    scallion: ['#6d9146', '#e4ead2', '#3e6935'],
    mushroom: ['#8f6847', '#c1a07a', '#5e402b'],
    apple: ['#a93a32', '#d5644b', '#7d2624'],
    leafy: ['#4a713c', '#7e9f5c', '#2f522b'],
    root: ['#a9542e', '#cc7a46', '#74351e'],
  };
  const colors = palette[kind] || ['#c8a077', '#e0c29a', '#8e6544'];
  const texture = foodTexture(kind, (ctx, w, h, random) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, colors[1]);
    grad.addColorStop(0.48, colors[0]);
    grad.addColorStop(1, colors[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // 表皮斑点/纤维
    for (let i = 0; i < 280; i += 1) {
      const alpha = 0.025 + random() * 0.12;
      ctx.fillStyle = `rgba(${random() > 0.5 ? '255,244,220' : '60,35,20'},${alpha})`;
      const r = 0.6 + random() * 3;
      ctx.beginPath();
      ctx.arc(random() * w, random() * h, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // 竖向纤维/条纹，供应不同的果蔬
    if (['cabbage', 'scallion', 'leafy', 'onion', 'ginger', 'carrot', 'mushroom', 'garlic'].includes(kind)) {
      for (let i = 0; i < 18; i += 1) {
        ctx.strokeStyle = `rgba(52,38,24,${0.03 + random() * 0.1})`;
        ctx.lineWidth = 1 + random() * 3;
        const x = random() * w;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + random() * 30 - 15, h * 0.3, x + random() * 30 - 15, h * 0.7, x, h);
        ctx.stroke();
      }
    }
    if (kind === 'egg') {
      for (let i = 0; i < 60; i += 1) {
        ctx.fillStyle = `rgba(115,94,72,${0.05 + random() * 0.12})`;
        ctx.beginPath();
        ctx.arc(random() * w, random() * h, 0.6 + random() * 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    color: fallbackColor,
    roughness,
    metalness: 0.01,
  });
  return material;
}

function lumpySphere(radius, widthSegments, heightSegments, amount, seedValue) {
  const geometry = new THREE.SphereGeometry(radius, widthSegments, heightSegments);
  const position = geometry.attributes.position;
  const random = mulberry32(seedValue);
  const phases = Array.from({ length: 6 }, () => random() * Math.PI * 2);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const theta = Math.atan2(z, x);
    const phi = Math.acos(Math.max(-1, Math.min(1, y / radius)));
    const ripple = 1 + Math.sin(theta * 5 + phases[1]) * amount * 0.7 + Math.sin(phi * 6 + phases[2]) * amount * 0.35;
    position.setXYZ(i, x * ripple, y * ripple, z * ripple);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function produceMesh(color, shape = 'sphere', scale = 1, leafColor = 0x3e613b) {
  const group = new THREE.Group();
  const material = produceMaterial(shape === 'root' ? 'carrot' : shape, color, shape === 'tomato' || shape === 'apple' ? 0.44 : 0.72);
  if (shape === 'tomato') {
    const body = addMesh(group, lumpySphere(0.15, 24, 16, 0.05, 943), material, [0, 0.16, 0]);
    body.scale.set(1.03, 0.83, 1.0);
    // 绿色花萼
    const calyxMat = mat(0x3d622f, { roughness: 0.85 });
    for (let i = 0; i < 6; i += 1) {
      const leaf = addMesh(group, new THREE.ConeGeometry(0.035, 0.1, 5), calyxMat, [Math.cos(i * 1.047) * 0.055, 0.3, Math.sin(i * 1.047) * 0.055], [Math.PI / 2, i * 1.047, 0.2]);
      leaf.scale.set(1, 0.25, 1.3);
    }
    addMesh(group, new THREE.CylinderGeometry(0.011, 0.015, 0.075, 6), mat(0x35572a, { roughness: 0.8 }), [0, 0.33, 0], [0.15, 0, 0.1]);
  } else if (shape === 'egg') {
    const egg = addMesh(group, new THREE.SphereGeometry(0.1, 24, 16), produceMaterial('egg', 0xffffff, 0.5), [0, 0.12, 0]);
    egg.scale.set(0.78, 1.1, 0.78);
    egg.rotation.z = 0.04;
  } else if (shape === 'scallion') {
    for (let i = 0; i < 4; i += 1) {
      const stalk = new THREE.Group();
      const x = -0.1 + i * 0.065;
      stalk.position.set(x, 0.02, 0);
      stalk.rotation.z = (i - 1.5) * 0.06;
      stalk.rotation.y = i * 0.7;
      group.add(stalk);
      addMesh(stalk, new THREE.CylinderGeometry(0.016, 0.021, 0.22, 7), produceMaterial('scallion', 0xf1f1df, 0.85), [0, 0.14, 0]);
      const green = addMesh(stalk, new THREE.CylinderGeometry(0.014, 0.018, 0.3, 7), produceMaterial('scallion', 0x86a85b, 0.85), [0.015, 0.39, -0.01], [0.15, 0, -0.25]);
      green.scale.z = 0.6;
      addMesh(stalk, new THREE.SphereGeometry(0.025, 7, 5), mat(0x9c7f55, { roughness: 0.95 }), [0, 0.02, 0]);
    }
    // 捆扎的草绳
    addMesh(group, new THREE.TorusGeometry(0.075, 0.009, 5, 16), mat(0xc9ae76, { roughness: 0.95 }), [0, 0.17, 0], [Math.PI / 2, 0, 0]);
  } else if (shape === 'onion') {
    const body = addMesh(group, new THREE.SphereGeometry(0.14, 20, 14), produceMaterial('onion', 0xffffff, 0.72), [0, 0.15, 0]);
    body.scale.set(1, 0.95, 1);
    for (let i = 0; i < 3; i += 1) {
      const layer = addMesh(group, new THREE.SphereGeometry(0.135, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), mat(i === 1 ? 0xa8775e : 0xc6a57f, { roughness: 0.92, transparent: true, opacity: 0.8 }), [0, 0.15, 0]);
      layer.rotation.y = i * 0.8;
      layer.scale.set(1.03, 0.98, 1.03);
    }
    addMesh(group, new THREE.CylinderGeometry(0.008, 0.016, 0.06, 5), mat(0xd9c7a4, { roughness: 0.95 }), [0, 0.41, 0], [0, 0, 0.16]);
    addMesh(group, new THREE.CylinderGeometry(0.06, 0.075, 0.018, 10), mat(0x6b4a2f, { roughness: 1 }), [0, 0.02, 0]);
  } else if (shape === 'garlic') {
    addMesh(group, new THREE.SphereGeometry(0.11, 16, 12), produceMaterial('garlic', 0xffffff, 0.85), [0, 0.14, 0]).scale.set(1, 0.82, 0.9);
    for (let i = 0; i < 5; i += 1) {
      const clove = addMesh(group, new THREE.CapsuleGeometry(0.038, 0.1, 3, 7), produceMaterial('garlic', 0xf2ead9, 0.8), [Math.cos(i * 1.256) * 0.07, 0.13, Math.sin(i * 1.256) * 0.07], [0.4, i * 1.256, 0.1]);
      clove.scale.set(1, 1, 0.8);
    }
    addMesh(group, new THREE.ConeGeometry(0.03, 0.12, 6), mat(0xd6c5a6, { roughness: 0.95 }), [0, 0.28, 0]);
  } else if (shape === 'ginger') {
    const gingerMat = produceMaterial('ginger', 0xffffff, 0.82);
    for (let i = 0; i < 4; i += 1) {
      const piece = addMesh(group, new THREE.CapsuleGeometry(0.045, 0.12 + i * 0.02, 3, 7), gingerMat, [Math.cos(i * 1.5) * 0.07, 0.12 + (i % 2) * 0.035, Math.sin(i * 1.5) * 0.06], [0.5, i * 0.8, 0.7]);
      piece.scale.set(1.2, 1, 0.8);
    }
    addMesh(group, new THREE.SphereGeometry(0.06, 8, 6), gingerMat, [0.03, 0.15, 0.02]).scale.set(1.1, 0.9, 1);
  } else if (shape === 'carrot') {
    const carrot = addMesh(group, new THREE.ConeGeometry(0.085, 0.32, 14), produceMaterial('carrot', 0xffffff, 0.67), [0, 0.16, 0], [0, 0, Math.PI]);
    carrot.rotation.z = 0.04;
    for (let i = 0; i < 4; i += 1) {
      addMesh(group, new THREE.TorusGeometry(0.058 - i * 0.008, 0.007, 4, 12, Math.PI), mat(0x9d4b21, { roughness: 0.8 }), [0, 0.1 + i * 0.055, 0], [Math.PI / 2, 0.4, 0]);
    }
    for (let i = 0; i < 5; i += 1) {
      const leaf = addMesh(group, new THREE.ConeGeometry(0.025, 0.2, 4), produceMaterial('leafy', 0x5e8346, 0.9), [Math.cos(i * 1.25) * 0.045, 0.36, Math.sin(i * 1.25) * 0.04], [0, i * 1.25, 0.18]);
      leaf.scale.set(0.45, 1, 0.16);
    }
  } else if (shape === 'cabbage') {
    const core = addMesh(group, new THREE.SphereGeometry(0.1, 12, 8), produceMaterial('cabbage', 0xdde7c2, 0.9), [0, 0.16, 0]);
    const leafMat = produceMaterial('cabbage', 0xffffff, 0.9);
    for (let i = 0; i < 6; i += 1) {
      const leaf = addMesh(group, new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 1.65, 0, Math.PI * 0.65), leafMat, [Math.cos(i * 1.05) * 0.07, 0.17 + (i % 3) * 0.025, Math.sin(i * 1.05) * 0.07]);
      leaf.scale.set(0.8, 0.95, 0.8);
      leaf.rotation.set(0.12, i * 1.05, 0.16);
    }
    addMesh(group, new THREE.CylinderGeometry(0.035, 0.055, 0.08, 7), mat(0xc2d69f, { roughness: 0.9 }), [0, 0.06, 0]);
  } else if (shape === 'mushroom') {
    addMesh(group, new THREE.CylinderGeometry(0.038, 0.055, 0.13, 9), produceMaterial('mushroom', 0xf0e5cd, 0.9), [0, 0.1, 0]);
    const cap = addMesh(group, new THREE.SphereGeometry(0.13, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.5), produceMaterial('mushroom', 0xffffff, 0.8), [0, 0.18, 0]);
    cap.scale.set(1, 0.55, 1);
    const gills = addMesh(group, new THREE.CylinderGeometry(0.11, 0.055, 0.018, 18), mat(0xd8c8a8, { roughness: 0.95 }), [0, 0.155, 0]);
    for (let i = 0; i < 14; i += 1) {
      const gill = addMesh(group, new THREE.BoxGeometry(0.1, 0.005, 0.008), mat(0xa78f6b, { roughness: 0.9 }), [Math.cos(i * 0.45) * 0.06, 0.147, Math.sin(i * 0.45) * 0.06], [0, i * 0.45, 0]);
      gill.scale.x = 0.55;
    }
  } else if (shape === 'apple') {
    const body = addMesh(group, lumpySphere(0.14, 20, 14, 0.035, 411), produceMaterial('apple', 0xffffff, 0.4), [0, 0.15, 0]);
    body.scale.set(1, 0.9, 1);
    addMesh(group, new THREE.CylinderGeometry(0.007, 0.012, 0.1, 5), mat(0x4b3522, { roughness: 0.9 }), [0.01, 0.29, 0], [0, 0, 0.15]);
    const leaf = addMesh(group, new THREE.SphereGeometry(0.055, 7, 4), mat(0x52733c, { roughness: 0.9 }), [0.07, 0.3, 0]);
    leaf.scale.set(0.45, 0.12, 1);
    leaf.rotation.z = -0.4;
  } else if (shape === 'leafy') {
    const stem = addMesh(group, new THREE.CylinderGeometry(0.035, 0.06, 0.27, 8), produceMaterial('leafy', 0xe5e9d7, 0.9), [0, 0.17, 0]);
    for (let i = 0; i < 6; i += 1) {
      const leaf = addMesh(group, new THREE.SphereGeometry(0.12, 10, 6), produceMaterial('leafy', 0xffffff, 0.9), [Math.cos(i * 1.3) * 0.08, 0.25 + (i % 2) * 0.04, Math.sin(i * 1.3) * 0.08]);
      leaf.scale.set(0.42, 1.15, 0.18);
      leaf.rotation.z = i * 0.5;
      leaf.rotation.y = i * 1.3;
    }
  } else {
    const body = addMesh(group, new THREE.SphereGeometry(0.14, 14, 10), material, [0, 0.15, 0]);
    body.scale.set(1, 0.9, 1);
  }
  group.scale.setScalar(scale);
  return group;
}

function meatMesh(color = 0x9b5151) {
  const group = new THREE.Group();
  const isChicken = color === 0xc89575;
  const isPork = color === 0xb06a62;
  const kind = isChicken ? 'chicken' : isPork ? 'pork' : 'beef';
  const texture = foodTexture(`raw-${kind}`, (ctx, w, h, random) => {
    const base = isChicken ? '#d6a889' : isPork ? '#c58b83' : '#9c4144';
    const fat = isChicken ? '#f1d9b9' : '#e3c0b0';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 22; i += 1) {
      ctx.strokeStyle = `rgba(255,235,220,${0.15 + random() * 0.35})`;
      ctx.lineWidth = 1 + random() * 4;
      ctx.beginPath();
      const x = random() * w;
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + random() * 40 - 20, h * 0.3, x + random() * 40 - 20, h * 0.7, x, h);
      ctx.stroke();
    }
    for (let i = 0; i < 90; i += 1) {
      ctx.fillStyle = `rgba(255,236,218,${0.02 + random() * 0.1})`;
      ctx.fillRect(random() * w, random() * h, 1 + random() * 3, 1 + random() * 2);
    }
    ctx.fillStyle = fat;
    ctx.fillRect(0, 0, w, h * 0.08);
  });
  const material = new THREE.MeshStandardMaterial({ map: texture, color, roughness: 0.62, metalness: 0.01 });
  const body = addMesh(group, lumpySphere(0.17, 20, 10, 0.035, 771), material, [0, 0.1, 0]);
  body.scale.set(1.25, 0.34, 0.82);
  body.rotation.z = -0.06;
  // 脂肪边和大理石纹
  if (!isChicken) {
    addMesh(group, new THREE.BoxGeometry(0.31, 0.025, 0.045), mat(isPork ? 0xf0d6be : 0xe8cbb8, { roughness: 0.62 }), [0.01, 0.13, -0.1], [0, 0, -0.08]);
    addMesh(group, new THREE.BoxGeometry(0.24, 0.012, 0.025), mat(0xf2d8c8, { roughness: 0.66 }), [0.03, 0.145, 0.08], [0, 0.3, 0.02]);
  } else {
    addMesh(group, new THREE.BoxGeometry(0.23, 0.015, 0.04), mat(0xf4e2c8, { roughness: 0.75 }), [0, 0.13, 0.02], [0, -0.2, 0]);
  }
  return group;
}

function cheeseMesh() {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.15, 0);
  shape.lineTo(0.17, 0);
  shape.lineTo(0.02, 0.18);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.19, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2 });
  const material = new THREE.MeshStandardMaterial({
    color: 0xe4c35f,
    roughness: 0.7,
    map: foodTexture('cheese', (ctx, w, h, random) => {
      ctx.fillStyle = '#e8c964';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 200; i += 1) {
        ctx.fillStyle = `rgba(255,241,180,${0.05 + random() * 0.16})`;
        ctx.beginPath();
        ctx.arc(random() * w, random() * h, 0.7 + random() * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }),
  });
  const body = new THREE.Mesh(geometry, material);
  body.rotation.x = -Math.PI / 2;
  body.rotation.z = 0.1;
  body.position.set(0, 0.12, -0.04);
  body.castShadow = true;
  group.add(body);
  // 孔洞
  for (let i = 0; i < 5; i += 1) {
    const hole = addMesh(group, new THREE.SphereGeometry(0.022 + (i % 3) * 0.006, 8, 6), mat(0xb89b42, { roughness: 0.9 }), [-0.06 + i * 0.04, 0.13 + (i % 2) * 0.02, 0.06]);
    hole.scale.set(0.8, 0.4, 0.4);
  }
  // 橙色外皮
  addMesh(group, new THREE.BoxGeometry(0.33, 0.025, 0.04), mat(0xd79e35, { roughness: 0.8 }), [0, 0.12, -0.13]);
  return group;
}

function breadMesh() {
  const group = new THREE.Group();
  const crust = new THREE.MeshStandardMaterial({
    color: 0xc08b56,
    roughness: 0.92,
    map: foodTexture('bread', (ctx, w, h, random) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#d9a56a');
      grad.addColorStop(0.55, '#ad7442');
      grad.addColorStop(1, '#84502c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 600; i += 1) {
        ctx.fillStyle = `rgba(255,227,177,${0.03 + random() * 0.14})`;
        ctx.fillRect(random() * w, random() * h, 1 + random() * 2, 1 + random() * 4);
      }
      ctx.strokeStyle = 'rgba(78,43,24,0.32)';
      ctx.lineWidth = 4;
      for (let i = -1; i < 4; i += 1) {
        ctx.beginPath();
        ctx.moveTo(i * 70, h);
        ctx.lineTo(i * 70 + 80, 0);
        ctx.stroke();
      }
    }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }),
  });
  const body = addMesh(group, new THREE.CapsuleGeometry(0.13, 0.27, 6, 14), crust, [0, 0.16, 0], [0, 0, Math.PI / 2]);
  body.scale.set(1, 0.86, 0.78);
  addMesh(group, new THREE.BoxGeometry(0.25, 0.025, 0.1), mat(0xe6bf85, { roughness: 0.95 }), [0, 0.28, 0]);
  // 面粉
  for (let i = 0; i < 12; i += 1) {
    addMesh(group, new THREE.SphereGeometry(0.004 + Math.random() * 0.006, 5, 4), mat(0xefe2ca, { roughness: 1 }), [Math.sin(i * 1.4) * 0.22, 0.27 + Math.cos(i) * 0.04, Math.cos(i * 1.4) * 0.12]);
  }
  // 面包纸袋
  addMesh(group, new THREE.BoxGeometry(0.16, 0.035, 0.12), mat(0x8a5d37, { roughness: 0.95 }), [0, 0.045, 0.11]);
  return group;
}

function tofuMesh() {
  const group = new THREE.Group();
  const body = addMesh(group, new THREE.BoxGeometry(0.3, 0.16, 0.22), new THREE.MeshStandardMaterial({
    color: 0xe9dfc8,
    roughness: 0.56,
    map: foodTexture('tofu', (ctx, w, h, random) => {
      ctx.fillStyle = '#eee4cf';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i += 1) {
        ctx.fillStyle = `rgba(205,190,158,${0.04 + random() * 0.14})`;
        ctx.beginPath();
        ctx.arc(random() * w, random() * h, 1 + random() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }),
  }), [0, 0.12, 0]);
  body.rotation.y = 0.06;
  // 嫩豆腐的湿润高光
  addMesh(group, new THREE.BoxGeometry(0.28, 0.005, 0.2), new THREE.MeshStandardMaterial({ color: 0xf5ecd9, roughness: 0.12, transparent: true, opacity: 0.35 }), [0, 0.205, 0]);
  // 葱花
  for (let i = 0; i < 4; i += 1) {
    addMesh(group, new THREE.CylinderGeometry(0.007, 0.009, 0.06, 5), mat(0x6c9144, { roughness: 0.9 }), [-0.08 + i * 0.05, 0.22, -0.01], [0.3, i * 0.8, 1.1]);
  }
  return group;
}

function butterMesh() {
  const group = new THREE.Group();
  const butter = new THREE.MeshStandardMaterial({
    color: 0xefd47b,
    roughness: 0.52,
    map: foodTexture('butter', (ctx, w, h, random) => {
      ctx.fillStyle = '#f0d77f';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i += 1) {
        ctx.fillStyle = `rgba(255,247,194,${0.05 + random() * 0.15})`;
        ctx.fillRect(random() * w, random() * h, 1 + random() * 2, 1 + random() * 2);
      }
    }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }),
  });
  addMesh(group, new THREE.BoxGeometry(0.24, 0.1, 0.14), butter, [0, 0.1, 0]);
  // 两端的蜡纸和中间的包装纸带
  addMesh(group, new THREE.BoxGeometry(0.255, 0.012, 0.155), mat(0xe9dfc5, { roughness: 0.9 }), [0, 0.155, 0]);
  addMesh(group, new THREE.BoxGeometry(0.255, 0.012, 0.155), mat(0xe3d8bc, { roughness: 0.9 }), [0, 0.045, 0]);
  addMesh(group, new THREE.BoxGeometry(0.05, 0.12, 0.148), mat(0xf0e6cb, { roughness: 0.86 }), [0.08, 0.1, 0]);
  const labelTexture = makeCanvasTexture(160, 80, (ctx, w, h) => {
    ctx.fillStyle = '#e8ddc0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8b6d3d';
    ctx.textAlign = 'center';
    ctx.font = 'bold 24px "Microsoft YaHei", sans-serif';
    ctx.fillText('黄油', w / 2, h * 0.62);
    ctx.strokeStyle = '#b8985c';
    ctx.lineWidth = 3;
    ctx.strokeRect(5, 4, w - 10, h - 8);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.055), new THREE.MeshBasicMaterial({ map: labelTexture, toneMapped: false }));
  label.position.set(0, 0.1, 0.075);
  group.add(label);
  return group;
}

function riceBagMesh() {
  const group = new THREE.Group();
  addMesh(group, new THREE.BoxGeometry(0.24, 0.32, 0.14), new THREE.MeshStandardMaterial({
    color: 0xe5d9ba,
    roughness: 0.95,
    map: foodTexture('rice-bag', (ctx, w, h, random) => {
      ctx.fillStyle = '#e9dfc6';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 400; i += 1) {
        ctx.fillStyle = `rgba(160,142,108,${0.02 + random() * 0.06})`;
        ctx.fillRect(random() * w, random() * h, 1, 1 + random() * 2);
      }
    }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }),
  }), [0, 0.19, 0]);
  addMesh(group, new THREE.BoxGeometry(0.26, 0.035, 0.16), mat(0xccb98f, { roughness: 0.95 }), [0, 0.35, 0]);
  const labelTexture = makeCanvasTexture(240, 300, (ctx, w, h) => {
    ctx.fillStyle = '#f0e5cd';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#738a54';
    ctx.fillRect(0, 0, w, 54);
    ctx.fillStyle = '#f8f2e2';
    ctx.font = 'bold 34px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('松雪大米', w / 2, 40);
    ctx.fillStyle = '#4d3f2b';
    ctx.font = 'bold 54px "Microsoft YaHei", sans-serif';
    ctx.fillText('稻香', w / 2, 145);
    ctx.font = '23px "Microsoft YaHei", sans-serif';
    ctx.fillText('东北 · 5 kg', w / 2, 190);
    ctx.strokeStyle = '#8b9b6e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(w / 2, 235, 25, 0, Math.PI * 2);
    ctx.stroke();
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.25), new THREE.MeshBasicMaterial({ map: labelTexture, toneMapped: false }));
  label.position.set(0, 0.2, 0.071);
  group.add(label);
  return group;
}

function dryNoodleMesh() {
  const group = new THREE.Group();
  for (let i = 0; i < 7; i += 1) {
    addMesh(group, new THREE.CylinderGeometry(0.009, 0.011, 0.38, 5), mat(0xe2d3a5, { roughness: 0.8 }), [-0.06 + (i % 3) * 0.035, 0.2, -0.03 + Math.floor(i / 3) * 0.03], [0.02, i * 0.3, 0.015]);
  }
  addMesh(group, new THREE.CylinderGeometry(0.068, 0.068, 0.1, 10), mat(0xb14638, { roughness: 0.7 }), [0, 0.2, 0]);
  const labelTexture = makeCanvasTexture(220, 90, (ctx, w, h) => {
    ctx.fillStyle = '#b14638';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f3e4c8';
    ctx.textAlign = 'center';
    ctx.font = 'bold 28px "Microsoft YaHei", sans-serif';
    ctx.fillText('手工挂面', w / 2, h * 0.5);
    ctx.font = '15px "Microsoft YaHei", sans-serif';
    ctx.fillText('久煮不烂', w / 2, h * 0.75);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.06), new THREE.MeshBasicMaterial({ map: labelTexture, toneMapped: false }));
  label.position.set(0, 0.2, 0.07);
  group.add(label);
  return group;
}

function noodleTubMesh(lidColor = 0xb54333, labelColor = 0xe9dcc3, flavor = '面') {
  const group = new THREE.Group();
  addMesh(group, new THREE.CylinderGeometry(0.12, 0.095, 0.24, 20), mat(0xe7dfcf, { roughness: 0.78 }), [0, 0.15, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.123, 0.12, 0.17, 20), mat(labelColor, { roughness: 0.68 }), [0, 0.15, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.125, 0.125, 0.035, 20), mat(lidColor, { roughness: 0.55 }), [0, 0.29, 0]);
  addMesh(group, new THREE.TorusGeometry(0.06, 0.012, 4, 16), mat(lidColor, { roughness: 0.5 }), [0.1, 0.32, 0], [Math.PI / 2, 0, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), mat(0xf0e5d2, { roughness: 0.8 }), [0.18, 0.2, 0.06], [0, 0, 0.45]);
  // 带口味的包装标签
  const flavorColor = `#${lidColor.toString(16).padStart(6, '0')}`;
  const labelTexture = makeCanvasTexture(384, 256, (ctx, w, h) => {
    ctx.fillStyle = '#efe3ca';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = flavorColor;
    ctx.fillRect(0, 0, w, 40);
    ctx.fillRect(0, h - 38, w, 38);
    ctx.fillStyle = '#3f2d20';
    ctx.textAlign = 'center';
    ctx.font = 'bold 46px "Microsoft YaHei", sans-serif';
    ctx.fillText(flavor, w / 2, h * 0.48);
    ctx.font = '18px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#725741';
    ctx.fillText('桶装面 · 一份热汤', w / 2, h * 0.62);
    ctx.strokeStyle = '#b49a72';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.77, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '15px "Microsoft YaHei", sans-serif';
    ctx.fillText('3分钟', w / 2, h * 0.79);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.155, 0.13), new THREE.MeshBasicMaterial({ map: labelTexture, toneMapped: false }));
  label.position.set(0, 0.16, 0.123);
  group.add(label);
  return group;
}

function cupMesh(liquid = null, cupColor = 0xe9e2d3, handle = false) {
  const group = new THREE.Group();
  const m = mat(cupColor, { roughness: 0.55 });
  addMesh(group, new THREE.CylinderGeometry(0.075, 0.06, 0.19, 16), m, [0, 0.1, 0]);
  addMesh(group, new THREE.TorusGeometry(0.076, 0.008, 4, 16), mat(0xd9cdbb), [0, 0.198, 0], [Math.PI / 2, 0, 0]);
  if (liquid !== null) {
    addMesh(group, new THREE.CircleGeometry(0.064, 16), mat(liquid, { roughness: 0.28 }), [0, 0.188, 0], [-Math.PI / 2, 0, 0]);
  }
  if (handle) {
    addMesh(group, new THREE.TorusGeometry(0.062, 0.016, 5, 12, Math.PI * 1.2), m, [0.083, 0.11, 0], [0, 0, -0.2]);
  }
  return group;
}

function wokMesh() {
  const group = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x2d3330, roughness: 0.5, metalness: 0.55 });
  addMesh(group, new THREE.SphereGeometry(0.28, 20, 10, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58), iron, [0, 0.17, 0]);
  addMesh(group, new THREE.TorusGeometry(0.246, 0.018, 5, 24), iron, [0, 0.17, 0], [Math.PI / 2, 0, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.025, 0.032, 0.32, 8), mat(0x4b3425, { roughness: 0.9 }), [0.38, 0.28, 0], [0, 0, -0.25]);
  return group;
}

function knifeMesh() {
  const group = new THREE.Group();
  addMesh(group, new THREE.BoxGeometry(0.045, 0.018, 0.3), mat(0xd4d8d3, { roughness: 0.18, metalness: 0.8 }), [0, 0.03, -0.13]);
  addMesh(group, new THREE.BoxGeometry(0.042, 0.05, 0.15), mat(0x3a2720, { roughness: 0.82 }), [0, 0.03, 0.1]);
  return group;
}

function plateMesh() {
  const group = new THREE.Group();
  addMesh(group, new THREE.CylinderGeometry(0.24, 0.18, 0.035, 24), mat(0xe9e4d8, { roughness: 0.32 }), [0, 0.03, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.17, 0.16, 0.012, 24), mat(0xdcd5c7, { roughness: 0.3 }), [0, 0.052, 0]);
  return group;
}

function bowlMesh(liquidColor = null) {
  const group = new THREE.Group();
  addMesh(group, new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), mat(0xe6dfd2, { roughness: 0.46 }), [0, 0.1, 0]);
  addMesh(group, new THREE.TorusGeometry(0.135, 0.01, 4, 20), mat(0xd2c8b8), [0, 0.19, 0], [Math.PI / 2, 0, 0]);
  if (liquidColor !== null) {
    addMesh(group, new THREE.CircleGeometry(0.12, 20), mat(liquidColor, { roughness: 0.24 }), [0, 0.19, 0], [-Math.PI / 2, 0, 0]);
  }
  return group;
}

function choppedPileMesh(color = 0xc43d2e) {
  const group = new THREE.Group();
  for (let i = 0; i < 10; i += 1) {
    const piece = addMesh(
      group,
      new THREE.BoxGeometry(0.055 + Math.random() * 0.04, 0.03 + Math.random() * 0.02, 0.04 + Math.random() * 0.03),
      mat(color, { roughness: 0.72 }),
      [(Math.random() - 0.5) * 0.19, 0.03 + Math.random() * 0.04, (Math.random() - 0.5) * 0.17],
    );
    piece.rotation.set(Math.random(), Math.random() * Math.PI, Math.random());
  }
  return group;
}

function eggMixtureMesh() {
  return bowlMesh(0xe3bf4e);
}

function dishMesh(meta = {}) {
  const group = new THREE.Group();
  const tomato = meta.tomato !== false;
  addMesh(group, new THREE.CylinderGeometry(0.24, 0.18, 0.035, 24), mat(0xe9e4d8, { roughness: 0.32 }), [0, 0.03, 0]);
  const sauceMat = mat(tomato ? 0xb94f2f : 0x8c713d, { roughness: 0.45 });
  const mound = addMesh(group, new THREE.SphereGeometry(0.16, 14, 8), sauceMat, [0, 0.07, 0]);
  mound.scale.set(1.2, 0.28, 1);
  const eggs = addMesh(group, new THREE.SphereGeometry(0.1, 12, 8), mat(0xf0c855, { roughness: 0.55 }), [0.05, 0.11, -0.02]);
  eggs.scale.set(1.2, 0.45, 1);
  for (let i = 0; i < 7; i += 1) {
    const piece = addMesh(group, new THREE.BoxGeometry(0.04, 0.025, 0.03), mat(tomato ? 0xc63d2f : 0xd5b36a), [(Math.random() - 0.5) * 0.24, 0.12, (Math.random() - 0.5) * 0.18]);
    piece.rotation.set(Math.random(), Math.random(), Math.random());
  }
  return group;
}

function snowballMesh() {
  const group = new THREE.Group();
  const ball = addMesh(group, new THREE.IcosahedronGeometry(0.16, 2), mat(0xeaf4f7, { roughness: 0.95 }), [0, 0.16, 0]);
  ball.scale.set(1, 0.92, 1);
  return group;
}

function giftMesh() {
  const group = new THREE.Group();
  const boxMat = mat(0x7d302f, { roughness: 0.72 });
  addMesh(group, new THREE.BoxGeometry(0.36, 0.26, 0.3), boxMat, [0, 0.08, 0]);
  const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xd6ab63, roughness: 0.35, metalness: 0.15 });
  addMesh(group, new THREE.BoxGeometry(0.06, 0.27, 0.31), ribbonMat, [0, 0.085, 0]);
  addMesh(group, new THREE.BoxGeometry(0.37, 0.27, 0.055), ribbonMat, [0, 0.085, 0]);
  const bow = addMesh(group, new THREE.TorusGeometry(0.07, 0.025, 6, 12), ribbonMat, [0, 0.235, 0], [Math.PI / 2, 0, 0]);
  bow.scale.set(1.2, 0.7, 1);
  return group;
}

export const ITEMS = {
  sausage: {
    name: '香肠',
    icon: '🌭',
    category: '食物 · 可以烤',
    description: '从房车冰箱里拿出来的香肠。放到篝火烤架上，会慢慢变得焦香。',
    cookable: 'cookedSausage',
    burnt: 'burntSausage',
    cookTime: 20,
    burnTime: 42,
    stack: 8,
    mesh: () => sausageMesh(false, false),
  },
  cookedSausage: {
    name: '烤香肠',
    icon: '🌭',
    category: '食物 · 热腾腾',
    description: '外皮烤得微微裂开，油脂在火光里发亮。现在吃刚刚好。',
    consumable: true,
    stack: 8,
    mesh: () => sausageMesh(true, false),
  },
  burntSausage: {
    name: '烤焦的香肠',
    icon: '🖤',
    category: '食物 · 有点可惜',
    description: '它曾经是一根好香肠。也许猫会愿意闻一闻。',
    consumable: true,
    stack: 8,
    mesh: () => sausageMesh(false, true),
  },
  marshmallow: {
    name: '棉花糖',
    icon: '🍡',
    category: '食物 · 可以烤',
    description: '白胖胖的棉花糖。烤到表面金黄的时候最好吃，别忘了及时拿下来。',
    cookable: 'toastedMarshmallow',
    burnt: 'burntMarshmallow',
    cookTime: 12,
    burnTime: 27,
    stack: 12,
    mesh: () => marshmallowMesh(false, false),
  },
  toastedMarshmallow: {
    name: '烤棉花糖',
    icon: '🍡',
    category: '食物 · 热腾腾',
    description: '外面焦糖色，里面软得快要化开。甜味混着松木烟味。',
    consumable: true,
    stack: 12,
    mesh: () => marshmallowMesh(true, false),
  },
  burntMarshmallow: {
    name: '烤糊的棉花糖',
    icon: '🖤',
    category: '食物 · 有点可惜',
    description: '它变成了一小团黑色的炭。理论上，还是可以吃的。',
    consumable: true,
    stack: 12,
    mesh: () => marshmallowMesh(false, true),
  },
  potato: {
    name: '土豆',
    icon: '🥔',
    category: '食物 · 可以烤',
    description: '沉甸甸的一颗土豆。用火烤透以后，里面会变得松软滚烫。',
    cookable: 'bakedPotato',
    burnt: 'burntPotato',
    cookTime: 34,
    burnTime: 65,
    stack: 6,
    mesh: () => potatoMesh(false, false),
  },
  bakedPotato: {
    name: '烤土豆',
    icon: '🥔',
    category: '食物 · 热腾腾',
    description: '外皮焦脆，掰开时冒出热气。冬天最朴素也最踏实的一口。',
    consumable: true,
    stack: 6,
    mesh: () => potatoMesh(true, false),
  },
  burntPotato: {
    name: '烤焦的土豆',
    icon: '🖤',
    category: '食物 · 有点可惜',
    description: '外皮已经完全炭化。里面或许还有一点点能吃的地方。',
    consumable: true,
    stack: 6,
    mesh: () => potatoMesh(false, true),
  },
  steak: {
    name: '牛排',
    icon: '🥩',
    category: '食物 · 可以烤',
    description: '冰箱里冷冻着的牛排。烤到表面焦褐、中心还带一点粉色，最好。',
    cookable: 'grilledSteak',
    burnt: 'burntSteak',
    cookTime: 26,
    burnTime: 50,
    stack: 4,
    mesh: () => steakMesh(false, false),
  },
  grilledSteak: {
    name: '烤牛排',
    icon: '🥩',
    category: '食物 · 热腾腾',
    description: '表面焦香，肉汁被锁在里面。切一块，整个夜晚都慢下来。',
    consumable: true,
    stack: 4,
    mesh: () => steakMesh(true, false),
  },
  burntSteak: {
    name: '烤焦的牛排',
    icon: '🖤',
    category: '食物 · 有点可惜',
    description: '火太旺了。它现在更像一块木炭，而不是一块牛排。',
    consumable: true,
    stack: 4,
    mesh: () => steakMesh(false, true),
  },
  cocoa: {
    name: '热可可',
    icon: '☕',
    category: '饮品 · 暖手',
    description: '冲好的热可可，表面还浮着一点奶泡。捧着它，手心会慢慢暖起来。',
    consumable: true,
    drink: true,
    stack: 4,
    mesh: () => cocoaMesh(),
  },
  cookie: {
    name: '姜饼曲奇',
    icon: '🍪',
    category: '食物 · 小甜点',
    description: '房车柜子里找到的姜饼曲奇，边缘有一点焦糖香。',
    consumable: true,
    stack: 10,
    mesh: () => cookieMesh(),
  },
  apple: {
    name: '苹果',
    icon: '🍎',
    category: '食物 · 清脆',
    description: '一颗冻得微凉的苹果。咬下去的时候，会发出很清脆的声音。',
    consumable: true,
    stack: 8,
    mesh: () => produceMesh(0x9b2f2d, 'apple'),
  },
  wood: {
    name: '松木柴',
    icon: '🪵',
    category: '篝火 · 燃料',
    description: '干燥的松木柴，带着一点松脂香。扔进篝火里，火会重新旺起来。',
    stack: 10,
    mesh: () => woodMesh(),
  },
  matches: {
    name: '老式火柴',
    icon: '🔥',
    category: '工具 · 生活用品',
    description: '一盒旧火柴，侧面擦纸有些磨损。可以重新点燃快要熄灭的火。',
    stack: 4,
    mesh: () => matchesMesh(),
  },
  ornament: {
    name: '红色圣诞球',
    icon: '🔴',
    category: '装饰 · 闪闪发亮',
    description: '从圣诞树下的礼物盒里掉出来的玻璃球。也许可以挂回去。',
    stack: 6,
    mesh: () => ornamentMesh(),
  },
  candyCane: {
    name: '拐杖糖',
    icon: '🍬',
    category: '食物 · 装饰',
    description: '红白条纹的拐杖糖，甜得有些霸道。挂在树上也很合适。',
    consumable: true,
    stack: 8,
    mesh: () => candyCaneMesh(),
  },
  gift: {
    name: '小礼物',
    icon: '🎁',
    category: '装饰 · 心意',
    description: '用红纸和金色丝带包起来的小盒子。上面没有写名字。',
    stack: 2,
    mesh: () => giftMesh(),
  },
  tomato: {
    name: '西红柿',
    icon: '🍅',
    category: '食材 · 蔬果',
    description: '红透了的西红柿，拿在手里沉甸甸的。厨房的刀和案板能把它切成块。',
    stack: 8,
    mesh: () => produceMesh(0xb9362f, 'tomato'),
  },
  egg: {
    name: '鸡蛋',
    icon: '🥚',
    category: '食材 · 蛋类',
    description: '一枚普通鸡蛋。可以敲进厨房台面上的碗里，也能直接煎。',
    stack: 12,
    mesh: () => produceMesh(0xf1e7d7, 'egg'),
  },
  scallion: {
    name: '大葱',
    icon: '🌿',
    category: '食材 · 香辛',
    description: '一把青白相间的大葱，切碎以后是很重要的香味来源。',
    stack: 6,
    mesh: () => produceMesh(0x8fa95f, 'scallion'),
  },
  onion: {
    name: '洋葱',
    icon: '🧅',
    category: '食材 · 香辛',
    description: '紫皮洋葱，切开后会让人流泪。炒软以后会变甜。',
    stack: 6,
    mesh: () => produceMesh(0xa57762, 'onion'),
  },
  garlic: {
    name: '大蒜',
    icon: '🧄',
    category: '食材 · 香辛',
    description: '整头大蒜，可以拍碎后放进热油里。',
    stack: 8,
    mesh: () => produceMesh(0xe2d8c0, 'garlic', 0.9),
  },
  ginger: {
    name: '生姜',
    icon: '🫚',
    category: '食材 · 香辛',
    description: '一小块老姜，切丝或拍碎都可以。',
    stack: 6,
    mesh: () => produceMesh(0xbc8f52, 'ginger', 0.82),
  },
  chili: {
    name: '干辣椒',
    icon: '🌶️',
    category: '食材 · 辣味',
    description: '干辣椒，捏碎了会呛鼻子。',
    stack: 10,
    mesh: () => produceMesh(0x9c2824, 'root', 0.55),
  },
  cabbage: {
    name: '圆白菜',
    icon: '🥬',
    category: '食材 · 蔬菜',
    description: '一颗抱得很紧的圆白菜，叶子脆生生的。',
    stack: 4,
    mesh: () => produceMesh(0x9eaf78, 'cabbage', 1.0),
  },
  carrot: {
    name: '胡萝卜',
    icon: '🥕',
    category: '食材 · 蔬菜',
    description: '橙色的小胡萝卜，脆，甜，适合切片。',
    stack: 8,
    mesh: () => produceMesh(0xc36c2e, 'carrot'),
  },
  beef: {
    name: '牛肉',
    icon: '🥩',
    category: '食材 · 肉类',
    description: '一块新鲜牛肉。切薄片炒，或者直接煎。',
    stack: 4,
    mesh: () => meatMesh(0x963e3f),
  },
  chicken: {
    name: '鸡胸肉',
    icon: '🍗',
    category: '食材 · 肉类',
    description: '一块鸡胸肉，颜色很浅。',
    stack: 4,
    mesh: () => meatMesh(0xc89575),
  },
  pork: {
    name: '猪肉',
    icon: '🥓',
    category: '食材 · 肉类',
    description: '带一点肥边的猪肉，适合煸出油。',
    stack: 4,
    mesh: () => meatMesh(0xb06a62),
  },
  tofu: {
    name: '豆腐',
    icon: '⬜',
    category: '食材 · 豆制品',
    description: '一块嫩豆腐，放在案板上会轻轻晃。',
    stack: 6,
    mesh: () => tofuMesh(),
  },
  mushroom: {
    name: '香菇',
    icon: '🍄',
    category: '食材 · 菌菇',
    description: '几朵香菇，伞盖厚实，炒的时候会出很鲜的水。',
    stack: 8,
    mesh: () => produceMesh(0x8b6142, 'mushroom'),
  },
  cheese: {
    name: '芝士',
    icon: '🧀',
    category: '食材 · 乳制品',
    description: '一小块切达芝士，遇热会拉丝。',
    stack: 6,
    mesh: () => cheeseMesh(),
  },
  butter: {
    name: '黄油',
    icon: '🧈',
    category: '食材 · 乳制品',
    description: '一小块黄油，适合在平底锅底慢慢化开。',
    stack: 6,
    mesh: () => butterMesh(),
  },
  milk: {
    name: '牛奶',
    icon: '🥛',
    category: '饮品 · 乳制品',
    description: '一盒冷牛奶。也可以倒进咖啡里。',
    consumable: true,
    drink: true,
    stack: 3,
    mesh: () => cartonMesh(0xe8e3d4, 0x6f93a6, 1.1),
  },
  bread: {
    name: '面包',
    icon: '🍞',
    category: '食材 · 主食',
    description: '一条柔软的白面包。可以直接吃，也可以夹东西。',
    consumable: true,
    stack: 3,
    mesh: () => breadMesh(),
  },
  rice: {
    name: '大米',
    icon: '🍚',
    category: '食材 · 主食',
    description: '一袋米。厨房橱柜里还有一口小电饭锅。',
    stack: 4,
    mesh: () => riceBagMesh(),
  },
  noodles: {
    name: '挂面',
    icon: '🍜',
    category: '食材 · 主食',
    description: '一把干挂面，煮软以后可以拌酱。',
    stack: 4,
    mesh: () => dryNoodleMesh(),
  },
  rapeseedOil: {
    name: '菜籽油',
    icon: '🫗',
    category: '调料 · 油',
    description: '一壶金黄菜籽油。拿着它对炒锅按住左键，可以按时间加油。',
    stack: 2,
    mesh: () => bottleMesh(0xc8952f, 0x6f4a23, 0xd4a231, 1.1),
  },
  salt: {
    name: '盐',
    icon: '🧂',
    category: '调料 · 咸',
    description: '细盐。做菜最基本的味道。',
    stack: 4,
    mesh: () => jarMesh(0xe9e5d8, 0x77756d, 0.75),
  },
  sugar: {
    name: '糖',
    icon: '🍬',
    category: '调料 · 甜',
    description: '白糖。能提鲜，也能让西红柿的酸变得柔和。',
    stack: 4,
    mesh: () => jarMesh(0xe7e1cb, 0xded3af, 0.75),
  },
  soySauce: {
    name: '生抽',
    icon: '🧴',
    category: '调料 · 鲜咸',
    description: '生抽，颜色浅，味道鲜。炒菜时沿着锅边淋一点。',
    stack: 3,
    mesh: () => bottleMesh(0x341f1a, 0xb08d52, 0x2b1510, 0.9),
  },
  darkSoy: {
    name: '老抽',
    icon: '🫙',
    category: '调料 · 上色',
    description: '老抽，颜色很深，放一点就能让菜变得红亮。',
    stack: 3,
    mesh: () => bottleMesh(0x21110f, 0xb08d52, 0x160b09, 0.9),
  },
  vinegar: {
    name: '香醋',
    icon: '🧃',
    category: '调料 · 酸',
    description: '粮食酿的香醋，开盖就能闻到酸香。',
    stack: 3,
    mesh: () => bottleMesh(0x3d2016, 0x9d8b63, 0x2d160f, 0.9),
  },
  msg: {
    name: '味精',
    icon: '🧂',
    category: '调料 · 鲜',
    description: '白色的小结晶，放一点点就很鲜。',
    stack: 4,
    mesh: () => jarMesh(0xe9e3d6, 0x8d8b82, 0.7),
  },
  chickenEssence: {
    name: '鸡精',
    icon: '🧴',
    category: '调料 · 鲜',
    description: '鸡精，金黄的小颗粒。',
    stack: 4,
    mesh: () => jarMesh(0xd8b35d, 0x9c4a2f, 0.7),
  },
  chiliPowder: {
    name: '辣椒面',
    icon: '🌶️',
    category: '调料 · 辣',
    description: '辣椒面，热油一泼会特别香。',
    stack: 4,
    mesh: () => jarMesh(0xa63a2a, 0x6d2d22, 0.7),
  },
  sesame: {
    name: '白芝麻',
    icon: '🌾',
    category: '调料 · 香',
    description: '一小罐白芝麻，出锅前撒一把。',
    stack: 4,
    mesh: () => jarMesh(0xd8c6a0, 0x7d6b4f, 0.6),
  },
  sesameOil: {
    name: '香油',
    icon: '🫗',
    category: '调料 · 香',
    description: '几滴就够香的芝麻油。适合最后点味。',
    stack: 3,
    mesh: () => bottleMesh(0x9c6d2e, 0x7d3a2c, 0x8a5f2a, 0.75),
  },
  pepper: {
    name: '白胡椒',
    icon: '🧂',
    category: '调料 · 辛香',
    description: '白胡椒粉，味道温和但很提味。',
    stack: 4,
    mesh: () => jarMesh(0xd9d1c0, 0x4f4a43, 0.65),
  },
  cookingWine: {
    name: '料酒',
    icon: '🧴',
    category: '调料 · 去腥',
    description: '料酒，肉类下锅前淋一点。',
    stack: 3,
    mesh: () => bottleMesh(0xa47d3e, 0x6a3b2c, 0xbe933b, 0.9),
  },
  wok: {
    name: '炒锅',
    icon: '🍳',
    category: '厨具 · 炒锅',
    description: '一口铁炒锅。先在水龙头下洗净，再放到燃气灶上，就能开始做饭。',
    stack: 1,
    mesh: () => wokMesh(),
  },
  knife: {
    name: '菜刀',
    icon: '🔪',
    category: '厨具 · 刀具',
    description: '一把沉甸甸的菜刀。拿着它对案板上的西红柿按左键，就能切块。',
    stack: 1,
    mesh: () => knifeMesh(),
  },
  plate: {
    name: '餐盘',
    icon: '🍽️',
    category: '厨具 · 餐具',
    description: '一只干净的白盘子，用来盛刚出锅的菜。',
    stack: 4,
    mesh: () => plateMesh(),
  },
  bowl: {
    name: '碗',
    icon: '🥣',
    category: '厨具 · 餐具',
    description: '一只白瓷碗，可以打蛋，也可以盛面。',
    stack: 4,
    mesh: () => bowlMesh(),
  },
  eggMixture: {
    name: '蛋液',
    icon: '🥣',
    category: '厨房 · 预处理',
    description: '打散在碗里的鸡蛋液。拿着它对炒锅按左键就能倒进去。',
    stack: 2,
    mesh: () => eggMixtureMesh(),
  },
  choppedTomato: {
    name: '西红柿块',
    icon: '🍅',
    category: '厨房 · 预处理',
    description: '切好的西红柿块，可以直接下锅。',
    stack: 4,
    mesh: () => choppedPileMesh(0xc43d2e),
  },
  choppedScallion: {
    name: '葱花',
    icon: '🌿',
    category: '厨房 · 预处理',
    description: '切碎的葱花，出锅前撒一把。',
    stack: 6,
    mesh: () => choppedPileMesh(0x93b65a),
  },
  choppedOnion: {
    name: '洋葱碎',
    icon: '🧅',
    category: '厨房 · 预处理',
    description: '切碎的洋葱，炒软以后会甜。',
    stack: 6,
    mesh: () => choppedPileMesh(0xc3a5a0),
  },
  instantNoodleDry: {
    name: '桶装方便面',
    icon: '🍜',
    category: '速食 · 需要热水',
    description: '一桶干面。把面桶拿到饮水机的热水口下，就能泡开。',
    stack: 1,
    mesh: (options = {}) => noodleTubMesh(options.meta?.color || 0xb54333, 0xeadfc6, options.meta?.flavor || '面'),
  },
  instantNoodleReady: {
    name: '泡好的方便面',
    icon: '🍜',
    category: '食物 · 热腾腾',
    description: '热水泡开的方便面，汤还冒着热气。趁热吃吧。',
    consumable: true,
    stack: 1,
    mesh: (options = {}) => {
      const group = new THREE.Group();
      const tub = noodleTubMesh(0xb54333, 0xe9dcc3).children[0];
      if (tub) {
        tub.position.y = 0;
        group.add(tub);
      }
      addMesh(group, new THREE.CylinderGeometry(0.09, 0.075, 0.02, 12), mat(0xd9aa4b, { roughness: 0.35 }), [0, 0.16, 0]);
      for (let i = 0; i < 4; i += 1) {
        addMesh(group, new THREE.SphereGeometry(0.03, 6, 4), mat(0x7e4c2a), [Math.cos(i * 1.6) * 0.06, 0.18, Math.sin(i * 1.6) * 0.06]);
      }
      return group;
    },
  },
  cupEmpty: {
    name: '空水杯',
    icon: '🥛',
    category: '饮水 · 空杯',
    description: '一只干净的搪瓷杯，可以接热水或凉水。',
    stack: 2,
    mesh: () => cupMesh(null, 0xe9e2d3, true),
  },
  cupHot: {
    name: '一杯热水',
    icon: '♨️',
    category: '饮水 · 热',
    description: '冒着热气的热水。可以加咖啡粉或茶叶，也可以倒进面桶里。',
    consumable: true,
    drink: true,
    stack: 2,
    mesh: () => cupMesh(0xd8d8cc, 0xe9e2d3, true),
  },
  cupCold: {
    name: '一杯凉水',
    icon: '💧',
    category: '饮水 · 凉',
    description: '清冽的凉水，杯壁上有一层水雾。',
    consumable: true,
    drink: true,
    stack: 2,
    mesh: () => cupMesh(0xa9c7ce, 0xe9e2d3, true),
  },
  coffeePowder: {
    name: '咖啡粉',
    icon: '🫘',
    category: '饮品 · 粉末',
    description: '一罐速溶咖啡粉。加进热水里就是热咖啡。',
    stack: 4,
    mesh: () => jarMesh(0x4d2c1c, 0x9a6d42, 0.62),
  },
  teaPowder: {
    name: '茶叶',
    icon: '🍵',
    category: '饮品 · 茶叶',
    description: '一小罐红茶茶叶。热水一冲，整节车厢都会香起来。',
    stack: 4,
    mesh: () => jarMesh(0x9a7e43, 0x4c6a43, 0.62),
  },
  coffee: {
    name: '热咖啡',
    icon: '☕',
    category: '饮品 · 暖手',
    description: '一杯热咖啡，苦味里有一点回甘。',
    consumable: true,
    drink: true,
    stack: 2,
    mesh: () => cupMesh(0x3f2417, 0xe9e2d3, true),
  },
  tea: {
    name: '热茶',
    icon: '🍵',
    category: '饮品 · 暖手',
    description: '一杯热红茶。窗外的雪看着都慢了一些。',
    consumable: true,
    drink: true,
    stack: 2,
    mesh: () => cupMesh(0x9b6b2e, 0xe9e2d3, true),
  },
  homeDish: {
    name: '家常菜',
    icon: '🍲',
    category: '食物 · 刚出锅',
    description: '你亲手炒出来的一盘菜。',
    consumable: true,
    stack: 1,
    mesh: () => dishMesh(),
  },
  snowball: {
    name: '雪球',
    icon: '❄️',
    category: '雪地 · 可以扔',
    description: '团得紧紧的雪球。拿在手上按左键，就朝准星方向扔出去。',
    stack: 8,
    mesh: () => snowballMesh(),
  },
};

export function getItem(id) {
  return ITEMS[id] || null;
}

export function createItemMesh(id, options = {}) {
  const def = ITEMS[id];
  if (!def) return new THREE.Group();
  const group = def.mesh({ meta: options.meta || null, stack: options.stack || null });
  group.userData.itemId = id;
  if (options.held) {
    group.scale.setScalar(options.scale ?? 1.0);
    group.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = false;
        child.receiveShadow = false;
      }
    });
  } else {
    group.scale.setScalar(options.scale ?? 1.0);
  }
  return group;
}

export function itemBaseName(id) {
  return ITEMS[id]?.name || id;
}

export function isCookable(id) {
  return Boolean(ITEMS[id]?.cookable);
}

export function isEdible(id) {
  return Boolean(ITEMS[id]?.consumable);
}

export { makeFabricTexture };
