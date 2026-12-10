import * as THREE from 'three';
import { mulberry32 } from '../utils.js';

const vertexShader = `
  uniform vec3 uCameraPosition;
  uniform float uTime;
  uniform float uWindX;
  uniform float uWindZ;
  uniform float uFallSpeed;
  uniform float uSizeScale;
  uniform float uOpacity;
  uniform float uPixelRatio;
  uniform vec3 uBoxSize;
  attribute float aSize;
  attribute float aSpeed;
  attribute float aPhase;
  varying float vAlpha;
  varying float vGlow;

  void main() {
    vec3 p = position;
    float fall = uTime * (0.72 + aSpeed * 0.65) * uFallSpeed;
    p.y = mod(p.y - fall, uBoxSize.y);
    p.x = mod(p.x + uTime * uWindX + sin(uTime * 0.36 + aPhase) * 1.2, uBoxSize.x);
    p.z = mod(p.z + uTime * uWindZ + cos(uTime * 0.29 + aPhase * 1.7) * 1.1, uBoxSize.z);
    p += uCameraPosition;
    p.x -= uBoxSize.x * 0.5;
    p.z -= uBoxSize.z * 0.5;
    p.y -= 7.0;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    float dist = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = clamp(aSize * uSizeScale * (72.0 / max(dist, 1.0)) * uPixelRatio, 0.7, 8.5);
    float nearFade = smoothstep(0.15, 1.5, dist);
    float farFade = 1.0 - smoothstep(42.0, 70.0, dist);
    vAlpha = uOpacity * nearFade * farFade;
    vGlow = smoothstep(0.7, 2.4, aSize);
  }
`;

const fragmentShader = `
  uniform vec3 uColor;
  varying float vAlpha;
  varying float vGlow;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.08, d);
    float core = smoothstep(0.2, 0.0, d);
    float alpha = soft * vAlpha * (0.62 + core * 0.5);
    if (alpha < 0.008) discard;
    vec3 color = mix(uColor, vec3(1.0), core * 0.38 + vGlow * 0.18);
    gl_FragColor = vec4(color, alpha);
  }
`;

export class Snow {
  constructor(scene, quality = 'balanced') {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'Snowfall';
    this.scene.add(this.group);
    this.quality = quality;
    this.maxCount = this.getMaxCount(quality);
    this.currentCount = 0;
    this.targetCount = 0;
    this.time = 0;
    this.build();
  }

  getMaxCount(quality) {
    if (quality === 'high') return 22000;
    if (quality === 'low') return 7000;
    return 14000;
  }

  build() {
    if (this.points) {
      this.scene.remove(this.points);
      this.points.geometry.dispose();
      this.points.material.dispose();
      this.points = null;
    }
    this.maxCount = this.getMaxCount(this.quality);
    const random = mulberry32(4104);
    const positions = new Float32Array(this.maxCount * 3);
    const sizes = new Float32Array(this.maxCount);
    const speeds = new Float32Array(this.maxCount);
    const phases = new Float32Array(this.maxCount);
    const box = new THREE.Vector3(88, 38, 88);
    for (let i = 0; i < this.maxCount; i += 1) {
      positions[i * 3] = random() * box.x;
      positions[i * 3 + 1] = random() * box.y;
      positions[i * 3 + 2] = random() * box.z;
      sizes[i] = 0.4 + Math.pow(random(), 2.2) * 3.3;
      speeds[i] = 0.45 + random() * 1.65;
      phases[i] = random() * 20;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setDrawRange(0, 0);
    this.uniforms = {
      uCameraPosition: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uWindX: { value: 0.35 },
      uWindZ: { value: 0.08 },
      uFallSpeed: { value: 3.0 },
      uSizeScale: { value: 1.0 },
      uOpacity: { value: 0.8 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.6) },
      uBoxSize: { value: box },
      uColor: { value: new THREE.Color(0xdceef4) },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      fog: false,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    this.points.name = 'SnowParticles';
    this.scene.add(this.points);
  }

  setQuality(quality) {
    if (quality === this.quality) return;
    this.quality = quality;
    this.build();
  }

  update(dt, camera, weather) {
    if (!this.points) return;
    this.time += dt;
    const qualityFactor = this.quality === 'high' ? 1.5 : this.quality === 'low' ? 0.46 : 1;
    const level = weather?.snowParticles ?? 0;
    this.targetCount = Math.min(this.maxCount, Math.floor(level * qualityFactor));
    this.currentCount += (this.targetCount - this.currentCount) * (1 - Math.exp(-1.4 * dt));
    this.points.geometry.setDrawRange(0, Math.max(0, Math.floor(this.currentCount)));
    this.uniforms.uTime.value = this.time;
    this.uniforms.uCameraPosition.value.copy(camera.position);
    this.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 1.8 : 1.45);
    this.uniforms.uWindX.value = weather?.snowWind?.[0] ?? 0.35;
    this.uniforms.uWindZ.value = weather?.snowWind?.[1] ?? 0.08;
    this.uniforms.uFallSpeed.value = weather?.snowFallSpeed ?? 3.0;
    this.uniforms.uSizeScale.value = weather?.snowSize ?? 1.0;
    this.uniforms.uOpacity.value = weather?.snowOpacity ?? 0.82;
  }
}
