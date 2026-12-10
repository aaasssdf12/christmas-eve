import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../utils.js';

export const WEATHER_INTERVAL = 9 * 60;
export const WEATHER_TRANSITION = 26;

export const WEATHER_STATES = {
  clear: {
    key: 'clear',
    label: '繁星点点',
    icon: '✦',
    description: '雪停了。星星像碎冰一样挂在松林上方。',
    cloudCover: 0.06,
    starVisibility: 1,
    moonVisibility: 1,
    ambientLight: 0.56,
    moonLight: 1.4,
    moonColor: 0x9bb9dc,
    skyZenith: 0x030b18,
    skyHorizon: 0x0e2632,
    cloudColor: 0x15232a,
    fogColor: 0x0a1822,
    fogDensity: 0.0018,
    snowParticles: 80,
    snowOpacity: 0.38,
    snowSize: 0.72,
    snowFallSpeed: 1.6,
    snowWind: [0.2, 0.03],
    exposure: 1.02,
  },
  light: {
    key: 'light',
    label: '小雪',
    icon: '❄',
    description: '很细的雪落下来，落在肩上，没有声音。',
    cloudCover: 0.4,
    starVisibility: 0.68,
    moonVisibility: 0.6,
    ambientLight: 0.46,
    moonLight: 1.05,
    moonColor: 0xa7c1dd,
    skyZenith: 0x06111e,
    skyHorizon: 0x18343d,
    cloudColor: 0x283b41,
    fogColor: 0x142831,
    fogDensity: 0.0032,
    snowParticles: 5200,
    snowOpacity: 0.72,
    snowSize: 0.95,
    snowFallSpeed: 2.7,
    snowWind: [0.42, 0.08],
    exposure: 1.0,
  },
  medium: {
    key: 'medium',
    label: '中雪',
    icon: '❄❄',
    description: '雪变得密了。远处的松林慢慢融进雾里。',
    cloudCover: 0.76,
    starVisibility: 0.18,
    moonVisibility: 0.18,
    ambientLight: 0.33,
    moonLight: 0.72,
    moonColor: 0xb4c8dd,
    skyZenith: 0x09151f,
    skyHorizon: 0x283b42,
    cloudColor: 0x3a4a4d,
    fogColor: 0x21363d,
    fogDensity: 0.0066,
    snowParticles: 11500,
    snowOpacity: 0.84,
    snowSize: 1.22,
    snowFallSpeed: 4.6,
    snowWind: [1.0, 0.18],
    exposure: 0.96,
  },
  heavy: {
    key: 'heavy',
    label: '大雪',
    icon: '❄❄❄',
    description: '雪落得很急，火光成了雪幕里唯一温暖的方向。',
    cloudCover: 0.97,
    starVisibility: 0,
    moonVisibility: 0,
    ambientLight: 0.24,
    moonLight: 0.42,
    moonColor: 0xc1d1df,
    skyZenith: 0x0d1a22,
    skyHorizon: 0x34464a,
    cloudColor: 0x66777a,
    fogColor: 0x2b3e43,
    fogDensity: 0.0135,
    snowParticles: 18000,
    snowOpacity: 0.95,
    snowSize: 1.7,
    snowFallSpeed: 7.2,
    snowWind: [2.2, 0.32],
    exposure: 0.92,
  },
};

const ORDER = ['clear', 'light', 'medium', 'heavy'];

function shuffle(array) {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function snapshot(state) {
  return {
    ...state,
    skyZenithColor: new THREE.Color(state.skyZenith),
    skyHorizonColor: new THREE.Color(state.skyHorizon),
    cloudColorValue: new THREE.Color(state.cloudColor),
    fogColorValue: new THREE.Color(state.fogColor),
    moonColorValue: new THREE.Color(state.moonColor),
    snowWind: [...state.snowWind],
  };
}

function mixSnapshot(a, b, t) {
  const mixed = {};
  for (const key of Object.keys(a)) {
    const va = a[key];
    const vb = b[key];
    if (typeof va === 'number' && typeof vb === 'number') mixed[key] = lerp(va, vb, t);
    else if (va instanceof THREE.Color && vb instanceof THREE.Color) mixed[key] = va.clone().lerp(vb, t);
    else if (Array.isArray(va) && Array.isArray(vb)) mixed[key] = va.map((value, index) => lerp(value, vb[index], t));
    else mixed[key] = t < 0.5 ? va : vb;
  }
  mixed.key = t < 0.5 ? a.key : b.key;
  mixed.label = t < 0.5 ? a.label : b.label;
  mixed.icon = t < 0.5 ? a.icon : b.icon;
  mixed.description = t < 0.5 ? a.description : b.description;
  mixed.snowWind = mixed.snowWind || [0, 0];
  // 保证颜色字段是可供 UI/音频使用的十六进制值
  mixed.skyZenith = mixed.skyZenithColor.getHex();
  mixed.skyHorizon = mixed.skyHorizonColor.getHex();
  mixed.cloudColor = mixed.cloudColorValue.getHex();
  mixed.fogColor = mixed.fogColorValue.getHex();
  mixed.moonColor = mixed.moonColorValue.getHex();
  return mixed;
}

export class Weather {
  constructor(options = {}) {
    this.onChange = options.onChange || null;
    this.stateName = 'light';
    this.nextStateName = 'light';
    this.state = snapshot(WEATHER_STATES.light);
    this.target = this.state;
    this.current = this.state;
    this.transitionProgress = 1;
    this.transitionDuration = WEATHER_TRANSITION;
    this.timer = 0;
    this.bag = shuffle(ORDER);
    this.lastStateName = null;
    this.listeners = [];
    this.transitioning = false;
    this.forceAfterDebug = false;
    this.elapsedTotal = 0;
  }

  get remaining() {
    return Math.max(0, WEATHER_INTERVAL - this.timer);
  }

  get progress() {
    return clamp(this.timer / WEATHER_INTERVAL, 0, 1);
  }

  update(dt) {
    this.timer += dt;
    this.elapsedTotal += dt;
    if (this.transitioning) {
      this.transitionProgress = Math.min(1, this.transitionProgress + dt / this.transitionDuration);
      const t = smoothstep(0, 1, this.transitionProgress);
      this.current = mixSnapshot(this.state, this.target, t);
      if (this.transitionProgress >= 1) {
        this.transitioning = false;
        this.state = this.target;
        this.current = this.state;
        this.stateName = this.target.key;
        this.emitChange();
      }
    } else {
      this.current = this.state;
    }

    if (this.timer >= WEATHER_INTERVAL) {
      this.timer = 0;
      this.beginNextWeather();
    }
  }

  drawNextState() {
    if (this.bag.length === 0) {
      this.bag = shuffle(ORDER);
      if (this.bag[0] === this.stateName && this.bag.length > 1) {
        [this.bag[0], this.bag[1]] = [this.bag[1], this.bag[0]];
      }
    }
    let next = this.bag.shift();
    if (next === this.stateName) {
      if (this.bag.length === 0) this.bag = shuffle(ORDER);
      next = this.bag.shift();
    }
    return next;
  }

  beginNextWeather() {
    const nextName = this.drawNextState();
    this.transitionTo(nextName);
  }

  transitionTo(name) {
    if (!WEATHER_STATES[name] || name === this.stateName) return;
    this.target = snapshot(WEATHER_STATES[name]);
    this.target.key = name;
    this.nextStateName = name;
    this.transitionProgress = 0;
    this.transitioning = true;
    this.stateNameBefore = this.state.key;
    this.stateName = name;
    this.onStateStart?.(WEATHER_STATES[name]);
    this.emitChange();
  }

  jumpTo(name) {
    if (!WEATHER_STATES[name]) return;
    this.state = snapshot(WEATHER_STATES[name]);
    this.current = this.state;
    this.target = this.state;
    this.stateName = name;
    this.nextStateName = name;
    this.transitioning = false;
    this.transitionProgress = 1;
    this.timer = 0;
    this.emitChange();
  }

  addListener(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((item) => item !== listener);
    };
  }

  emitChange() {
    for (const listener of this.listeners) listener(this.current, this.stateName);
    this.onChange?.(this.current, this.stateName);
  }

  getSkyParameters() {
    return this.current;
  }

  getSnowParameters() {
    return this.current;
  }

  getFogParameters() {
    return {
      color: this.current.fogColorValue || new THREE.Color(this.current.fogColor),
      density: this.current.fogDensity,
      exposure: this.current.exposure,
    };
  }

  applyToScene(scene) {
    const state = this.current;
    if (!scene.fog) scene.fog = new THREE.FogExp2(state.fogColor, state.fogDensity);
    scene.fog.color.copy(state.fogColorValue || new THREE.Color(state.fogColor));
    scene.fog.density = state.fogDensity;
  }

  serialize() {
    return {
      state: this.stateName,
      timer: this.timer,
      bag: [...this.bag],
      lastState: this.lastStateName,
    };
  }

  restore(data) {
    if (!data) return;
    this.timer = clamp(Number(data.timer) || 0, 0, WEATHER_INTERVAL);
    if (WEATHER_STATES[data.state]) {
      this.state = snapshot(WEATHER_STATES[data.state]);
      this.current = this.state;
      this.stateName = data.state;
      this.target = this.state;
      this.transitioning = false;
      this.transitionProgress = 1;
    }
    if (Array.isArray(data.bag)) this.bag = data.bag.filter((item) => WEATHER_STATES[item]);
    this.lastStateName = data.lastState || null;
    this.emitChange();
  }
}
