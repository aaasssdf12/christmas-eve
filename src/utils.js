import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function invLerp(a, b, value) {
  return (value - a) / (b - a);
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function dampAngle(current, target, lambda, dt) {
  const delta = shortestAngle(target - current);
  return current + delta * (1 - Math.exp(-lambda * dt));
}

export function shortestAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function randRange(min, max) {
  return min + Math.random() * (max - min);
}

export function pick(random, array) {
  return array[Math.floor(random() * array.length)];
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function valueNoise2(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fbm2(x, y, octaves = 4, lacunarity = 2.02, gain = 0.5) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let sum = 0;
  for (let i = 0; i < octaves; i += 1) {
    value += valueNoise2(x * frequency, y * frequency) * amplitude;
    sum += amplitude;
    frequency *= lacunarity;
    amplitude *= gain;
  }
  return value / sum;
}

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

export function makeCanvasTexture(width, height, draw, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = options.colorSpace === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.wrapS = options.wrapS || THREE.RepeatWrapping;
  texture.wrapT = options.wrapT || THREE.RepeatWrapping;
  texture.anisotropy = options.anisotropy || 8;
  if (options.repeat) {
    texture.repeat.set(options.repeat[0], options.repeat[1]);
  }
  texture.needsUpdate = true;
  return texture;
}

export function makeGlowTexture(inner = 'rgba(255,245,220,1)', outer = 'rgba(255,180,80,0)', size = 128) {
  return makeCanvasTexture(size, size, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(0.18, inner);
    gradient.addColorStop(0.52, 'rgba(255,204,130,0.32)');
    gradient.addColorStop(1, outer);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}

export function makeSoftCircleTexture(color = '255,255,255', size = 64) {
  return makeCanvasTexture(size, size, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, `rgba(${color},1)`);
    gradient.addColorStop(0.35, `rgba(${color},0.72)`);
    gradient.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}

export function makeSnowTexture() {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#dbe7eb';
    ctx.fillRect(0, 0, w, h);
    const random = mulberry32(90210);
    for (let i = 0; i < 52000; i += 1) {
      const x = random() * w;
      const y = random() * h;
      const shade = 190 + Math.floor(random() * 55);
      const alpha = 0.1 + random() * 0.32;
      ctx.fillStyle = `rgba(${shade},${Math.min(255, shade + 8)},255,${alpha})`;
      const radius = 0.4 + random() * 2.2;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fill();
    }
    for (let i = 0; i < 500; i += 1) {
      const x = random() * w;
      const y = random() * h;
      ctx.fillStyle = `rgba(255,255,255,${0.2 + random() * 0.5})`;
      ctx.fillRect(x, y, 1, 1);
    }
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, 'rgba(255,255,255,0.08)');
    gradient.addColorStop(0.52, 'rgba(178,205,216,0.12)');
    gradient.addColorStop(1, 'rgba(255,255,255,0.04)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }, { repeat: [32, 32], anisotropy: 8 });
}

export function makeFootprintTexture() {
  return makeCanvasTexture(96, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(51,76,87,0.72)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.38, w * 0.2, h * 0.25, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.8, w * 0.25, h * 0.16, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(25,43,52,0.45)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.54, w * 0.1, h * 0.16, 0, 0, TAU);
    ctx.fill();
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 1 });
}

export function makeSnowBumpTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#888';
    ctx.fillRect(0, 0, w, h);
    const random = mulberry32(7788);
    for (let i = 0; i < 9000; i += 1) {
      const x = random() * w;
      const y = random() * h;
      const value = 110 + Math.floor(random() * 80);
      ctx.fillStyle = `rgb(${value},${value},${value})`;
      ctx.beginPath();
      ctx.arc(x, y, 0.4 + random() * 2.8, 0, TAU);
      ctx.fill();
    }
  }, { repeat: [26, 26], colorSpace: false, anisotropy: 4 });
}

export function makeWoodTexture() {
  return makeCanvasTexture(512, 256, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#5b3824');
    gradient.addColorStop(0.5, '#794b2d');
    gradient.addColorStop(1, '#4b2d1e');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    const random = mulberry32(1298);
    for (let i = 0; i < 70; i += 1) {
      ctx.strokeStyle = `rgba(${30 + random() * 40},${18 + random() * 26},${10 + random() * 20},${0.08 + random() * 0.2})`;
      ctx.lineWidth = 0.6 + random() * 2.4;
      const y = random() * h;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 12) {
        const offset = Math.sin(x * 0.03 + i) * 2.5 + Math.sin(x * 0.09 + i * 2) * 1.2;
        if (x === 0) ctx.moveTo(x, y + offset);
        else ctx.lineTo(x, y + offset);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 9; i += 1) {
      const x = random() * w;
      const y = random() * h;
      ctx.strokeStyle = 'rgba(35,19,10,0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, 10 + random() * 18, 3 + random() * 5, random() * 0.2, 0, TAU);
      ctx.stroke();
    }
  }, { repeat: [2, 1] });
}

export function makeBarkTexture() {
  return makeCanvasTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#3b291c';
    ctx.fillRect(0, 0, w, h);
    const random = mulberry32(551);
    for (let i = 0; i < 760; i += 1) {
      const x = random() * w;
      const y = random() * h;
      const shade = 25 + Math.floor(random() * 45);
      ctx.strokeStyle = `rgba(${shade + 10},${shade},${shade - 7},${0.2 + random() * 0.5})`;
      ctx.lineWidth = 1 + random() * 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (random() - 0.5) * 5, y + 8 + random() * 32);
      ctx.stroke();
    }
    for (let i = 0; i < 30; i += 1) {
      ctx.fillStyle = `rgba(196,208,203,${0.04 + random() * 0.14})`;
      ctx.beginPath();
      ctx.arc(random() * w, random() * h, 1 + random() * 4, 0, TAU);
      ctx.fill();
    }
  }, { repeat: [2, 1] });
}

export function makeFabricTexture(base = '#842f2d') {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.26;
    ctx.strokeStyle = '#edd6ad';
    for (let y = 0; y < h; y += 16) {
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let x = 0; x < w; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = '#14201c';
    for (let y = 8; y < h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }, { repeat: [2, 2] });
}

export function setShadows(object, cast = true, receive = true) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return object;
}

export function makeMesh(geometry, material, shadows = true) {
  const mesh = new THREE.Mesh(geometry, material);
  if (shadows) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  return mesh;
}

export function addBox(parent, size, position, material, rotation = null) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
  mesh.position.set(position[0], position[1], position[2]);
  if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function addCylinder(parent, radiusTop, radiusBottom, height, radialSegments, position, material, rotation = null) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments), material);
  mesh.position.set(position[0], position[1], position[2]);
  if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function cylinderBetween(a, b, radius, material, radialSegments = 6) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();
  const geometry = new THREE.CylinderGeometry(radius, radius, length, radialSegments);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(start).addScaledVector(direction, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function formatTime(seconds) {
  const value = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(value / 60).toString().padStart(2, '0');
  const s = Math.floor(value % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export function formatDistance(meters) {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)}km`;
  return `${Math.round(meters)}m`;
}

export function randomInsideRing(random, min, max) {
  const angle = random() * TAU;
  const radius = Math.sqrt(lerp(min * min, max * max, random()));
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

export function colorLerp(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

export function isNightTime() {
  return true;
}

export function htmlEscape(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
  }[char]));
}

export function storageGet(key, fallback = null) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch (error) {
    return fallback;
  }
}

export function storageSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    return false;
  }
}

function isInsideExcluded(object, root, excluded) {
  let current = object;
  while (current && current !== root) {
    if (excluded.has(current)) return true;
    current = current.parent;
  }
  return false;
}

/**
 * 将一组静态网格按材质合并，减少 draw call。
 * 不会合并 Sprite、Points、Line、InstancedMesh、透明材质、被排除的组和不可见网格。
 */
export function mergeStaticMeshes(root, options = {}) {
  if (!root) return 0;
  const excluded = new Set(options.exclude || []);
  const skipTransparent = options.skipTransparent !== false;
  root.updateMatrixWorld(true);
  const inverseRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const batches = new Map();
  const candidates = [];
  const rootInteractable = root.userData?.interactable;

  root.traverse((child) => {
    if (child === root) return;
    if (!child.isMesh || child.isInstancedMesh || child.isSkinnedMesh) return;
    if (child.isSprite || child.isPoints || child.isLine) return;
    if (!child.visible) return;
    if (Array.isArray(child.material)) return;
    if (skipTransparent && child.material?.transparent) return;
    if (isInsideExcluded(child, root, excluded)) return;
    if (child.userData.interactable && child.userData.interactable !== rootInteractable) return;
    if (!child.geometry?.attributes?.position) return;

    const geometry = child.geometry.clone();
    const relative = new THREE.Matrix4().multiplyMatrices(inverseRoot, child.matrixWorld);
    geometry.applyMatrix4(relative);
    const attributeKey = Object.keys(geometry.attributes).sort().join(',');
    const key = `${child.material.uuid}|${geometry.index ? 'i' : 'n'}|${attributeKey}`;
    if (!batches.has(key)) {
      batches.set(key, {
        material: child.material,
        geometries: [],
        castShadow: false,
        receiveShadow: false,
      });
    }
    const batch = batches.get(key);
    batch.geometries.push(geometry);
    if (!batch.children) batch.children = [];
    batch.children.push(child);
    batch.castShadow = batch.castShadow || child.castShadow;
    batch.receiveShadow = batch.receiveShadow || child.receiveShadow;
  });

  let mergedCount = 0;
  const toRemove = [];
  for (const batch of batches.values()) {
    if (batch.geometries.length < 2) continue;
    const mergedGeometry = mergeGeometries(batch.geometries, false);
    if (!mergedGeometry) continue;
    const mesh = new THREE.Mesh(mergedGeometry, batch.material);
    mesh.castShadow = batch.castShadow;
    mesh.receiveShadow = batch.receiveShadow;
    mesh.name = `merged-${batch.material.name || batch.material.type}`;
    root.add(mesh);
    mergedCount += batch.geometries.length;
    toRemove.push(...batch.children);
  }

  if (toRemove.length > 0) {
    const parents = new Set();
    for (const child of toRemove) {
      if (child.parent) {
        parents.add(child.parent);
        child.parent.remove(child);
      }
    }
    // 清理因合并而变空的静态组（保留仍带有 Sprite、灯或交互物的组）
    for (const parent of parents) {
      if (parent !== root && parent.children.length === 0) parent.parent?.remove(parent);
    }
  }
  return mergedCount;
}
