import * as THREE from 'three';

const vertexShader = `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_Position.z = gl_Position.w;
  }
`;

const fragmentShader = `
  uniform float uTime;
  uniform float uStarAlpha;
  uniform float uCloudCover;
  uniform float uMoonAlpha;
  uniform vec3 uMoonDir;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uCloudColor;
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      value += noise(p) * amp;
      p = p * 2.03 + 7.7;
      amp *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 d = normalize(vDir);
    float horizon = clamp(d.y * 1.16 - 0.01, 0.0, 1.0);
    vec3 color = mix(uHorizon, uZenith, pow(horizon, 0.52));
    color += vec3(0.012, 0.02, 0.032) * pow(1.0 - horizon, 3.0);

    vec2 uv = vec2(
      atan(d.z, d.x) * 0.15915494 + 0.5,
      asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5
    );

    float starMask = smoothstep(0.025, 0.19, d.y) * uStarAlpha * (1.0 - uCloudCover * 0.55);
    float star = 0.0;
    for (int layer = 0; layer < 2; layer++) {
      float fl = float(layer);
      float scale = layer == 0 ? 440.0 : 780.0;
      vec2 grid = uv * vec2(scale, scale * 0.52) + fl * 13.71;
      vec2 id = floor(grid);
      vec2 f = fract(grid) - 0.5;
      float rnd = hash21(id);
      float size = mix(0.055, 0.115, pow(rnd, 7.0));
      float glow = smoothstep(size, 0.0, length(f));
      float twinkle = 0.72 + 0.28 * sin(uTime * (0.55 + rnd * 2.1) + rnd * 44.0);
      star += glow * step(0.984, rnd) * twinkle * (1.0 - fl * 0.33);
    }
    vec3 starColor = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.9, 0.72), 0.28);
    color += starColor * star * starMask * 1.55;

    float band = exp(-pow((uv.y - 0.54 - 0.028 * sin(uv.x * 12.566)) * 8.2, 2.0));
    float dust = fbm(uv * vec2(9.0, 13.0) + vec2(0.0, uTime * 0.0015));
    color += vec3(0.075, 0.09, 0.135) * band * (0.35 + dust) * starMask * 0.6;

    float moonDot = dot(d, normalize(uMoonDir));
    float moonDisc = smoothstep(0.99986, 0.99994, moonDot);
    float moonHalo = pow(max(moonDot, 0.0), 220.0) * 0.38 + pow(max(moonDot, 0.0), 30.0) * 0.035;
    float moonTexture = 0.84 + 0.16 * sin(d.x * 190.0 + d.z * 110.0) * sin(d.y * 160.0 + 1.3);
    color += vec3(1.0, 0.94, 0.82) * (moonDisc * 1.25 * moonTexture + moonHalo) * uMoonAlpha;

    vec2 cuv = uv * vec2(3.1, 2.25) + vec2(uTime * 0.0035, uTime * 0.0012);
    float cloudBase = fbm(cuv * 1.25 + fbm(cuv * 2.4) * 0.72);
    float coverStart = 0.72 - uCloudCover * 0.52;
    float coverEnd = 0.965 - uCloudCover * 0.33;
    float cover = smoothstep(coverStart, coverEnd, cloudBase);
    cover *= smoothstep(-0.015, 0.12, d.y);
    vec3 cloudColor = mix(uCloudColor * 0.55, uCloudColor, smoothstep(0.25, 0.9, cloudBase));
    color = mix(color, cloudColor, cover * 0.88);
    color = mix(color, uHorizon * 0.72, pow(1.0 - horizon, 6.0) * 0.32);
    gl_FragColor = vec4(color, 1.0);
  }
`;

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.moonDir = new THREE.Vector3(-0.43, 0.4, -0.81).normalize();
    this.uniforms = {
      uTime: { value: 0 },
      uStarAlpha: { value: 1 },
      uCloudCover: { value: 0.1 },
      uMoonAlpha: { value: 1 },
      uMoonDir: { value: this.moonDir.clone() },
      uZenith: { value: new THREE.Color(0x04101d) },
      uHorizon: { value: new THREE.Color(0x102832) },
      uCloudColor: { value: new THREE.Color(0x17242a) },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(760, 48, 24), material);
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'SkyDome';
    scene.add(this.mesh);

    // 月光是场景唯一的投影方向光
    this.moonLight = new THREE.DirectionalLight(0x9bb9dc, 1.2);
    this.moonLight.position.copy(this.moonDir).multiplyScalar(90);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(1024, 1024);
    this.moonLight.shadow.camera.near = 1;
    this.moonLight.shadow.camera.far = 160;
    this.moonLight.shadow.camera.left = -36;
    this.moonLight.shadow.camera.right = 36;
    this.moonLight.shadow.camera.top = 32;
    this.moonLight.shadow.camera.bottom = -26;
    this.moonLight.shadow.bias = -0.0005;
    this.moonLight.shadow.normalBias = 0.035;
    this.moonLight.target.position.set(-3, 0, 3);
    scene.add(this.moonLight);
    scene.add(this.moonLight.target);
    this.moonLightBase = 1.2;

    this.hemi = new THREE.HemisphereLight(0x6f95b0, 0x1a2022, 0.48);
    scene.add(this.hemi);

    // 极淡的冷色补光，避免背光面完全黑掉
    this.fill = new THREE.DirectionalLight(0x5f809d, 0.32);
    this.fill.position.set(35, 38, 45);
    scene.add(this.fill);

    this.time = 0;
  }

  update(camera, dt, weather) {
    this.time += dt;
    this.mesh.position.copy(camera.position);
    this.uniforms.uTime.value = this.time;
    const cloud = weather?.cloudCover ?? 0.1;
    this.uniforms.uCloudCover.value = cloud;
    this.uniforms.uStarAlpha.value = weather?.starVisibility ?? 1;
    this.uniforms.uMoonAlpha.value = weather?.moonVisibility ?? 1;
    this.uniforms.uZenith.value.lerp(new THREE.Color(weather?.skyZenith ?? 0x04101d), 1 - Math.exp(-0.8 * dt));
    this.uniforms.uHorizon.value.lerp(new THREE.Color(weather?.skyHorizon ?? 0x102832), 1 - Math.exp(-0.8 * dt));
    this.uniforms.uCloudColor.value.lerp(new THREE.Color(weather?.cloudColor ?? 0x17242a), 1 - Math.exp(-0.8 * dt));
    this.moonLight.intensity = (weather?.moonLight ?? 1.2) * 1.0;
    this.moonLight.color.set(weather?.moonColor ?? 0x9bb9dc);
    this.hemi.intensity = weather?.ambientLight ?? 0.48;
    this.fill.intensity = 0.18 + (weather?.ambientLight ?? 0.48) * 0.26;
  }
}
