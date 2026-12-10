import * as THREE from 'three';

const clamp01 = (value) => Math.max(0, Math.min(1, value));
const randomBetween = (a, b) => a + Math.random() * (b - a);

export class SoundManager {
  constructor() {
    this.ctx = null;
    this.initialized = false;
    this.volume = 0.75;
    this.master = null;
    this.noiseBuffer = null;
    this.windGain = null;
    this.windFilter = null;
    this.fireGain = null;
    this.firePanner = null;
    this.fireCrackleTimer = 0.5;
    this.fireIntensity = 1;
    this.purrTimer = 0;
    this.purrNodes = null;
    this.trainRumbleGain = null;
    this.trainPanner = null;
    this.trainHornCooldown = 0;
    this.musicGain = null;
    this.musicBuffer = null;
    this.backgroundGain = null;
    this.backgroundEnabled = true;
    this.showerGain = null;
    this.showerSource = null;
    this.weatherIntensity = 0.7;
    this.listenerPosition = new THREE.Vector3();
    this.tmpForward = new THREE.Vector3();
    this.tmpUp = new THREE.Vector3();
    this.firePosition = new THREE.Vector3(8, 0.4, 4);
    this.catPosition = new THREE.Vector3(5, 0.3, 5);
    this.trainPosition = new THREE.Vector3(100, 1.5, 0);
    this.enabled = true;
  }

  init() {
    if (this.initialized) {
      this.ctx?.resume?.();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume * 0.9;
    this.master.connect(this.ctx.destination);
    this.noiseBuffer = this.createNoiseBuffer(2.5);
    this.setupAmbience();
    this.setupFire();
    this.setupTrain();
    this.setupBackgroundMusic();
    this.initialized = true;
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  createNoiseBuffer(seconds = 2.5) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = last * 0.985 + white * 0.015;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  setupAmbience() {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.3;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.12;
    source.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    source.start();

    // 很低的雪地环境层
    const snowSource = this.ctx.createBufferSource();
    snowSource.buffer = this.noiseBuffer;
    snowSource.loop = true;
    const snowFilter = this.ctx.createBiquadFilter();
    snowFilter.type = 'highpass';
    snowFilter.frequency.value = 3400;
    const snowGain = this.ctx.createGain();
    snowGain.gain.value = 0.014;
    snowSource.connect(snowFilter);
    snowFilter.connect(snowGain);
    snowGain.connect(this.master);
    snowSource.start();
  }

  setupFire() {
    this.firePanner = this.ctx.createPanner();
    this.firePanner.panningModel = 'equalpower';
    this.firePanner.distanceModel = 'inverse';
    this.firePanner.refDistance = 2.5;
    this.firePanner.maxDistance = 45;
    this.firePanner.rolloffFactor = 1.4;
    this.firePanner.positionX.value = this.firePosition.x;
    this.firePanner.positionY.value = this.firePosition.y;
    this.firePanner.positionZ.value = this.firePosition.z;
    this.firePanner.connect(this.master);

    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.42;
    this.fireGain = this.ctx.createGain();
    this.fireGain.gain.value = 0.1;
    source.connect(filter);
    filter.connect(this.fireGain);
    this.fireGain.connect(this.firePanner);
    source.start();
  }

  setupTrain() {
    this.trainPanner = this.ctx.createPanner();
    this.trainPanner.panningModel = 'equalpower';
    this.trainPanner.distanceModel = 'inverse';
    this.trainPanner.refDistance = 12;
    this.trainPanner.maxDistance = 340;
    this.trainPanner.rolloffFactor = 1.1;
    this.trainPanner.connect(this.master);

    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 160;
    this.trainRumbleGain = this.ctx.createGain();
    this.trainRumbleGain.gain.value = 0;
    source.connect(filter);
    filter.connect(this.trainRumbleGain);
    this.trainRumbleGain.connect(this.trainPanner);
    source.start();

    const low = this.ctx.createOscillator();
    low.type = 'sine';
    low.frequency.value = 42;
    const lowGain = this.ctx.createGain();
    lowGain.gain.value = 0;
    low.connect(lowGain);
    lowGain.connect(this.trainPanner);
    low.start();
    this.trainLowGain = lowGain;
  }

  setVolume(value) {
    this.volume = clamp01(value);
    if (this.master) this.master.gain.setTargetAtTime(this.volume * 0.9, this.ctx.currentTime, 0.05);
  }

  setFirePosition(position) {
    this.firePosition.copy(position);
    if (this.firePanner) {
      this.firePanner.positionX.value = position.x;
      this.firePanner.positionY.value = position.y;
      this.firePanner.positionZ.value = position.z;
    }
  }

  setCatPosition(position) {
    this.catPosition.copy(position);
  }

  setTrainPosition(position) {
    this.trainPosition.copy(position);
    if (this.trainPanner) {
      this.trainPanner.positionX.value = position.x;
      this.trainPanner.positionY.value = position.y;
      this.trainPanner.positionZ.value = position.z;
    }
  }

  updateListener(camera) {
    if (!this.initialized) return;
    camera.getWorldPosition(this.listenerPosition);
    camera.getWorldDirection(this.tmpForward);
    this.tmpUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(this.listenerPosition.x, t);
      l.positionY.setValueAtTime(this.listenerPosition.y, t);
      l.positionZ.setValueAtTime(this.listenerPosition.z, t);
      l.forwardX.setValueAtTime(this.tmpForward.x, t);
      l.forwardY.setValueAtTime(this.tmpForward.y, t);
      l.forwardZ.setValueAtTime(this.tmpForward.z, t);
      l.upX.setValueAtTime(this.tmpUp.x, t);
      l.upY.setValueAtTime(this.tmpUp.y, t);
      l.upZ.setValueAtTime(this.tmpUp.z, t);
    } else {
      l.setPosition(this.listenerPosition.x, this.listenerPosition.y, this.listenerPosition.z);
      l.setOrientation(this.tmpForward.x, this.tmpForward.y, this.tmpForward.z, this.tmpUp.x, this.tmpUp.y, this.tmpUp.z);
    }
  }

  update(dt, state = {}) {
    if (!this.initialized) return;
    this.trainHornCooldown = Math.max(0, this.trainHornCooldown - dt);
    const now = this.ctx.currentTime;
    const weather = state.weatherIntensity ?? this.weatherIntensity;
    this.weatherIntensity = weather;
    const windTarget = 0.045 + weather * 0.085;
    const filterTarget = 300 + weather * 260;
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(windTarget, now, 0.7);
      this.windFilter.frequency.setTargetAtTime(filterTarget, now, 1.2);
    }
    this.fireIntensity = state.fireIntensity ?? 1;
    if (this.fireGain) {
      this.fireGain.gain.setTargetAtTime(0.07 + this.fireIntensity * 0.07, now, 0.4);
    }

    // 篝火噼啪声
    this.fireCrackleTimer -= dt;
    if (this.fireCrackleTimer <= 0) {
      this.fireCrackleTimer = randomBetween(0.14, 0.6) / Math.max(0.4, this.fireIntensity);
      this.playCrackle();
    }

    // 猫的呼噜声
    if (this.purrTimer > 0) {
      this.purrTimer -= dt;
      if (this.purrTimer <= 0) this.stopPurr();
    }

    // 火车
    if (this.trainPanner) {
      this.trainPanner.positionX.value = this.trainPosition.x;
      this.trainPanner.positionY.value = this.trainPosition.y;
      this.trainPanner.positionZ.value = this.trainPosition.z;
    }
    const trainDistance = state.trainDistance ?? 999;
    const trainGain = state.trainActive ? Math.max(0, 1 - trainDistance / 280) * 0.3 : 0;
    if (this.trainRumbleGain) {
      this.trainRumbleGain.gain.setTargetAtTime(trainGain, now, 0.3);
      this.trainLowGain.gain.setTargetAtTime(trainGain * 0.55, now, 0.3);
    }

    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(state.radioOn ? 0.16 : 0, now, 0.4);
    }
    if (this.backgroundGain) {
      const bgLevel = this.backgroundEnabled ? (state.radioOn ? 0.026 : 0.052) : 0;
      this.backgroundGain.gain.setTargetAtTime(bgLevel, now, 1.4);
    }
  }

  setBackgroundMusic(enabled) {
    this.backgroundEnabled = Boolean(enabled);
    if (this.backgroundGain && this.ctx) {
      this.backgroundGain.gain.setTargetAtTime(this.backgroundEnabled ? 0.052 : 0, this.ctx.currentTime, 0.8);
    }
  }

  playCrackle() {
    if (!this.ctx || !this.firePanner) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.playbackRate.value = randomBetween(0.85, 1.4);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = randomBetween(900, 2600);
    filter.Q.value = 1.2;
    const gain = this.ctx.createGain();
    const level = randomBetween(0.02, 0.075) * Math.max(0.45, this.fireIntensity);
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + randomBetween(0.035, 0.11));
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.firePanner);
    source.start(now, Math.random() * 2);
    source.stop(now + 0.14);
  }

  playFootstep(surface = 'snow', speed = 3.5) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.playbackRate.value = randomBetween(0.8, 1.15);
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    if (surface === 'wood') {
      filter.type = 'lowpass';
      filter.frequency.value = randomBetween(220, 340);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    } else {
      filter.type = 'bandpass';
      filter.frequency.value = randomBetween(680, 1400);
      filter.Q.value = 0.7;
      gain.gain.setValueAtTime(0.02 + speed * 0.0035, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    }
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(now, Math.random() * 1.7);
    source.stop(now + 0.18);
  }

  playLanding(surface = 'snow') {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = surface === 'wood' ? 260 : 620;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(now, Math.random());
    source.stop(now + 0.25);
  }

  playJump() {
    this.playSoftClick(0.018);
  }

  playSoftClick(level = 0.03) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.08);
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playClick() {
    this.playSoftClick(0.03);
  }

  playPickup() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    [523, 659, 784].forEach((freq, index) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const t = now + index * 0.035;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.022, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  playDoor() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.playbackRate.value = 0.6;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(190, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + 0.4);
    filter.Q.value = 2.2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(now);
    source.stop(now + 0.5);
  }

  playFridge() {
    this.playDoor();
    setTimeout(() => this.playSoftClick(0.02), 70);
  }

  playItemUse(drink = false) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.playbackRate.value = drink ? 0.7 : 1.2;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = drink ? 500 : 900;
    filter.Q.value = 0.9;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (drink ? 0.4 : 0.18));
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(now);
    source.stop(now + 0.5);
  }

  playCookSizzle(duration = 1) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.playbackRate.value = 1.2;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1500;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.025, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.3, duration));
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.firePanner || this.master);
    source.start(now);
    source.stop(now + duration + 0.1);
  }

  playCatMeow() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(390, now);
    osc.frequency.linearRampToValueAtTime(520, now + 0.12);
    osc.frequency.linearRampToValueAtTime(340, now + 0.38);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.035, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  startPurr(duration = 2.8) {
    if (!this.initialized || this.purrNodes) return;
    const now = this.ctx.currentTime;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = 1.2;
    panner.maxDistance = 12;
    panner.positionX.value = this.catPosition.x;
    panner.positionY.value = this.catPosition.y;
    panner.positionZ.value = this.catPosition.z;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 54;
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 24;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.022;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.034;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.12, now + 0.6);
    masterGain.gain.setValueAtTime(0.12, now + Math.max(0.7, duration - 0.5));
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    masterGain.connect(panner);
    panner.connect(this.master);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + duration + 0.05);
    lfo.stop(now + duration + 0.05);
    this.purrNodes = { osc, lfo, gain: masterGain };
    this.purrTimer = duration;
  }

  stopPurr() {
    this.purrNodes = null;
    this.purrTimer = 0;
  }

  playTrainHorn(distance = 100) {
    if (!this.initialized) return;
    if (this.trainHornCooldown > 0) return;
    this.trainHornCooldown = 6;
    const now = this.ctx.currentTime;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = 30;
    panner.maxDistance = 500;
    panner.rolloffFactor = 0.9;
    panner.positionX.value = this.trainPosition.x;
    panner.positionY.value = this.trainPosition.y;
    panner.positionZ.value = this.trainPosition.z;
    panner.connect(this.master);
    [220, 277, 330].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 2 ? 'sawtooth' : 'triangle';
      osc.frequency.value = freq;
      const start = now + 0.02 * i;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.022 - i * 0.004, start + 0.12);
      gain.gain.setValueAtTime(0.022 - i * 0.004, start + 1.2);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 2.4);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      osc.start(start);
      osc.stop(start + 2.5);
    });
    this.trainHornCooldown = Math.min(20, 6);
  }

  playBoundary() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(now);
    source.stop(now + 1.9);
  }

  toggleRadio(on) {
    if (!this.initialized) return;
    if (!this.musicGain) this.setupMusic();
    if (!this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(on ? 0.13 : 0, this.ctx.currentTime, 0.5);
    if (on && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setupBackgroundMusic() {
    if (!this.ctx || this.backgroundGain) return;
    try {
      // 原创的雪夜环境曲：Fmaj7 - Cmaj7 - Dm7 - Am7 的慢速铺底，
      // 加上很稀疏的五声音阶钟琴。不是任何现成作品的旋律。
      const duration = 32;
      const sampleRate = 22050;
      const length = Math.floor(sampleRate * duration);
      const buffer = this.ctx.createBuffer(2, length, sampleRate);
      const chords = [
        [174.61, 220.0, 261.63, 329.63],
        [130.81, 196.0, 261.63, 329.63],
        [146.83, 174.61, 220.0, 261.63],
        [110.0, 130.81, 164.81, 196.0],
      ];
      const chordLength = duration / chords.length;
      const melody = [
        [1.2, 523.25, 2.4], [4.4, 659.25, 2.0], [7.2, 783.99, 3.0],
        [10.4, 659.25, 2.2], [13.0, 587.33, 2.1], [15.8, 523.25, 3.4],
        [19.2, 440.0, 2.0], [21.8, 523.25, 2.8], [24.5, 466.16, 2.2],
        [27.4, 392.0, 2.8], [30.0, 349.23, 2.0],
      ];
      for (let channel = 0; channel < 2; channel += 1) {
        const data = buffer.getChannelData(channel);
        const pan = channel === 0 ? 0.96 : 1.04;
        for (let c = 0; c < chords.length; c += 1) {
          const start = Math.floor(c * chordLength * sampleRate);
          const end = Math.min(length, Math.floor((c + 1) * chordLength * sampleRate));
          chords[c].forEach((freq, n) => {
            const chordDuration = chordLength;
            const padGain = n === 0 ? 0.045 : n === 3 ? 0.018 : 0.03;
            for (let i = start; i < end; i += 1) {
              const t = (i - start) / sampleRate;
              const attack = Math.min(1, t / 1.8);
              const release = Math.min(1, (chordDuration - t) / 2.4);
              const env = Math.max(0, Math.min(attack, release));
              const local = i - start;
              const phase = (2 * Math.PI * freq * pan * local) / sampleRate;
              data[i] += (
                Math.sin(phase) * 0.55 +
                Math.sin(phase * 2.002) * 0.18 +
                Math.sin(phase * 0.501) * 0.16
              ) * padGain * env;
            }
          });
          // 低音弦乐根音
          const root = chords[c][0] / 2;
          for (let i = start; i < end; i += 1) {
            const t = (i - start) / sampleRate;
            const env = Math.min(1, t / 1.1) * Math.min(1, (chordLength - t) / 2.1);
            data[i] += Math.sin((2 * Math.PI * root * (i - start)) / sampleRate) * 0.024 * Math.max(0, env);
          }
        }
        // 钟琴旋律与两次轻微回声
        for (const [start, freq, noteLength] of melody) {
          const startIndex = Math.floor(start * sampleRate);
          for (let echo = 0; echo < 2; echo += 1) {
            const offset = Math.floor(echo * 0.34 * sampleRate);
            const gain = echo === 0 ? 0.075 : echo === 1 ? 0.024 : 0;
            for (let i = 0; i < Math.floor(noteLength * sampleRate * (echo === 0 ? 1 : 0.5)); i += 1) {
              const idx = startIndex + offset + i;
              if (idx >= length) break;
              const t = i / sampleRate;
              const env = Math.min(1, t * 26) * Math.exp(-t * (echo === 0 ? 1.25 : 2.2));
              const phase = (2 * Math.PI * freq * pan * i) / sampleRate;
              data[idx] += (Math.sin(phase) * 0.8 + Math.sin(phase * 2.005) * 0.22) * gain * env;
            }
          }
        }
        // 一条很轻的高频空气层，像远处雪粒摩擦
        for (let i = 0; i < length; i += 1) {
          const t = i / sampleRate;
          data[i] += (Math.random() * 2 - 1) * 0.0014 * (0.7 + Math.sin(t * 0.09) * 0.3);
        }
      }
      // 用两个简单延迟模拟雪地里的空间感
      for (let channel = 0; channel < 2; channel += 1) {
        const data = buffer.getChannelData(channel);
        const copy = data.slice();
        const delay = Math.floor(0.19 * sampleRate);
        for (let i = delay; i < length; i += 1) data[i] += copy[i - delay] * 0.12;
      }
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2850;
      filter.Q.value = 0.4;
      this.backgroundGain = this.ctx.createGain();
      this.backgroundGain.gain.value = 0;
      source.connect(filter);
      filter.connect(this.backgroundGain);
      this.backgroundGain.connect(this.master);
      source.start();
      this.backgroundGain.gain.setTargetAtTime(this.backgroundEnabled ? 0.052 : 0, this.ctx.currentTime, 2.2);
    } catch (error) {
      this.backgroundGain = null;
    }
  }

  playSnowballImpact() {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.playbackRate.value = 1.3;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.24);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(now);
    source.stop(now + 0.3);
  }

  playWater(level = 0.04, duration = 0.8) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    source.playbackRate.value = 1.8;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400;
    filter.Q.value = 1.4;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(level, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.2, duration));
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(now);
    source.stop(now + duration + 0.1);
  }

  playShower(on) {
    if (!this.initialized || !this.ctx) return;
    if (on) {
      if (this.showerGain) return;
      const source = this.ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800;
      filter.Q.value = 0.6;
      this.showerGain = this.ctx.createGain();
      this.showerGain.gain.value = 0.0001;
      source.connect(filter);
      filter.connect(this.showerGain);
      this.showerGain.connect(this.master);
      source.start();
      this.showerGain.gain.setTargetAtTime(0.045, this.ctx.currentTime, 0.2);
      this.showerSource = source;
    } else if (this.showerGain) {
      this.showerGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.18);
      const source = this.showerSource;
      setTimeout(() => { try { source?.stop(); } catch (error) { /* ignore */ } }, 500);
      this.showerGain = null;
      this.showerSource = null;
    }
  }

  setupMusic() {
    if (!this.ctx) return;
    try {
      const duration = 18;
      const sampleRate = 22050;
      const length = Math.floor(sampleRate * duration);
      const buffer = this.ctx.createBuffer(2, length, sampleRate);
      const notes = [
        [0, 392.0, 0.9], [0.75, 392.0, 0.9], [1.5, 440.0, 1.4], [3.0, 392.0, 1.4],
        [4.5, 523.25, 1.4], [6.0, 493.88, 1.2], [7.2, 440.0, 1.0], [8.2, 392.0, 1.4],
        [9.8, 349.23, 1.2], [11.0, 392.0, 1.0], [12.0, 440.0, 1.4], [13.5, 392.0, 1.8],
        [15.5, 349.23, 0.8], [16.3, 392.0, 1.2],
      ];
      for (let channel = 0; channel < 2; channel += 1) {
        const data = buffer.getChannelData(channel);
        for (const [start, freq, lengthSeconds] of notes) {
          const startIndex = Math.floor(start * sampleRate);
          const noteLength = Math.floor(Math.min(lengthSeconds, duration - start) * sampleRate);
          const pan = channel === 0 ? 0.9 : 1.1;
          for (let i = 0; i < noteLength; i += 1) {
            const t = i / sampleRate;
            const env = Math.exp(-t * 2.5) * Math.min(1, t * 80);
            const sample = (
              Math.sin(2 * Math.PI * freq * pan * t) * 0.42 +
              Math.sin(2 * Math.PI * freq * 2.01 * t) * 0.17 +
              Math.sin(2 * Math.PI * freq * 3.02 * t) * 0.08
            ) * env * 0.22;
            const idx = startIndex + i;
            if (idx < length) data[idx] += sample;
          }
        }
      }
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2400;
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      source.connect(filter);
      filter.connect(this.musicGain);
      this.musicGain.connect(this.master);
      source.start();
    } catch (error) {
      this.musicGain = null;
    }
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }
}
