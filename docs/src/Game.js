import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Input } from './systems/Input.js';
import { Inventory, stackDisplayName } from './systems/Inventory.js';
import { UI } from './systems/UI.js';
import { SoundManager } from './systems/Audio.js';
import { InteractionManager } from './systems/Interaction.js';
import { World } from './world/World.js';
import { Player } from './player/Player.js';
import { SnowballSystem } from './systems/Snowballs.js';
import { SaveStore } from './systems/SaveStore.js';
import { ITEMS, createItemMesh } from './data/items.js';
import { storageGet, storageSet, clamp, damp } from './utils.js';

const SAVE_KEY = 'snow-camp-save-v1';
const SETTINGS_KEY = 'snow-camp-settings-v1';

const DEFAULT_SETTINGS = {
  sensitivity: 1,
  quality: 'balanced',
  volume: 0.75,
  invertY: false,
  weatherHud: true,
  headBob: true,
  music: true,
};

export class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.settings = { ...DEFAULT_SETTINGS, ...(storageGet(SETTINGS_KEY, {}) || {}) };
    this.started = false;
    this.playing = false;
    this.paused = true;
    this.previewTime = 0;
    this.accumulator = 0;
    this.lastTime = performance.now();
    this.saveTimer = 0;
    this.droppedItems = [];
    this.useHintCooldown = 0;
    this.fpsTime = 0;
    this.fpsFrames = 0;
    this.fps = 60;
    this.renderScale = 1;
    this.lowFpsSamples = 0;
    this.highFpsSamples = 0;

    this.initRenderer();
    this.scene = new THREE.Scene();
    this.scene.name = 'SnowCampScene';
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.045, 1500);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.initComposer();

    this.input = new Input(this.canvas);
    this.inventory = new Inventory(() => this.onInventoryChange());
    this.audio = new SoundManager();
    this.audio.volume = this.settings.volume;
    this.audio.backgroundEnabled = this.settings.music !== false;
    this.ui = new UI(this);
    this.saveStore = new SaveStore();
    this.continuing = false;
    this.suppressSaveOnUnload = false;
    this.world = new World(this);
    this.player = new Player(this);
    this.interaction = new InteractionManager(this);
    this.snowballs = new SnowballSystem(this);
    this.world.game.player = this.player;

    this.audio.setFirePosition(new THREE.Vector3(this.world.positions.fire.x, 0.65, this.world.positions.fire.z));
    this.audio.setCatPosition(new THREE.Vector3(this.world.positions.cat.x, 0.25, this.world.positions.cat.z));
    this.audio.setTrainPosition(new THREE.Vector3(100, 2.0, 0));

    this.applySettings();
    this.bindInput();
    this.bindWindowEvents();

    this.player.position.set(-3.8, this.world.getBaseGroundHeight(-3.8, 19.5) + 0.03, 19.5);
    this.player.yaw = 0.33;
    this.player.pitch = -0.035;
    this.player.body.root.visible = false;
    this.player.hands.setVisible(false);
    this.player.applySavedLook();
    this.player.updateCamera(1, true);

    const saveSlotLabel = document.getElementById('save-slot-id');
    if (saveSlotLabel) {
      saveSlotLabel.textContent = this.saveStore.available
        ? `saves/${this.saveStore.playerId}.json`
        : '浏览器缓存（静态网页模式）';
    }
    this.ui.showStart(this.hasSave());
    this.refreshRemoteStart();
    this.ui.syncSettings();
    this.setPreviewCamera(0);
    this.world.updatePreview(0.016);
    this.composer.render();
    setTimeout(() => this.ui.hideLoading(), 650);
    this.setupDebugApi();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setClearColor(0x061019, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const ratio = this.getPixelRatio();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  initComposer() {
    this.composer = new EffectComposer(this.renderer);
    // 场景本身已经有 bloom 和柔光，关掉额外 MSAA 换取更稳定的帧率。
    this.composer.renderTarget1.samples = 0;
    this.composer.renderTarget2.samples = 0;
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.3,
      0.42,
      0.88,
    );
    this.composer.addPass(this.bloomPass);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.applyBloomSize();
  }

  applyBloomSize() {
    if (!this.bloomPass) return;
    // Bloom 是软光晕，半分辨率几乎看不出差别，却能明显减少 1600×1000 下的像素填充。
    const factor = this.settings.quality === 'high' ? 0.6 : 0.42;
    this.bloomPass.setSize(
      Math.max(1, Math.round(window.innerWidth * factor)),
      Math.max(1, Math.round(window.innerHeight * factor)),
    );
  }

  getPixelRatio() {
    const device = window.devicePixelRatio || 1;
    const base = this.settings.quality === 'high'
      ? Math.min(device, 1.75)
      : this.settings.quality === 'low'
        ? 1
        : Math.min(device, 1.3);
    return base * this.renderScale;
  }

  applyRenderScale() {
    if (!this.renderer) return;
    const ratio = this.getPixelRatio();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    if (this.composer) {
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(window.innerWidth, window.innerHeight);
      this.applyBloomSize();
    }
  }

  setupDebugApi() {
    const game = this;
    window.__SNOW_CAMP__ = {
      game,
      start: () => this.startNewGame(),
      continue: () => this.continueGame(),
      weather: (name) => this.world.weather.jumpTo(name),
      nextWeather: () => {
        const weather = this.world.weather;
        weather.beginNextWeather();
      },
      train: () => this.world.railway.startPass(1),
      teleport: (x, z, y = null) => {
        const floor = y ?? this.world.getFloorHeight(x, z, 4, 4, 0.3).y;
        this.player.position.set(x, floor, z);
        this.player.updateCamera(1, true);
        this.camera.updateMatrixWorld();
        this.interaction?.update();
      },
      look: (yaw, pitch) => {
        this.player.yaw = yaw;
        this.player.pitch = pitch;
        this.player.updateCamera(1, true);
        this.camera.updateMatrixWorld();
        this.interaction?.update();
      },
      aimAt: (x, y, z) => {
        // 由于第一人称镜头在身体前方/后方有偏移，迭代两次让准星真正落到目标点上
        for (let pass = 0; pass < 2; pass += 1) {
          const eye = this.player.camera.position;
          const dx = x - eye.x;
          const dy = y - eye.y;
          const dz = z - eye.z;
          const length = Math.hypot(dx, dy, dz);
          this.player.yaw = Math.atan2(-dx, -dz);
          this.player.pitch = Math.asin(dy / Math.max(length, 0.0001));
          this.player.updateCamera(1, true);
        }
        this.camera.updateMatrixWorld();
        this.interaction?.update();
      },
      state: () => ({
        fps: this.fps,
        started: this.started,
        paused: this.paused,
        position: this.player.position.toArray(),
        mode: this.player.mode,
        weather: this.world.weather.stateName,
        inventory: this.inventory.serialize(),
        renderScale: Number(this.renderScale.toFixed(2)),
        pixelRatio: Number(this.renderer.getPixelRatio().toFixed(2)),
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
      }),
    };
  }

  bindInput() {
    this.input.onKeyDown = (code) => this.handleKeyDown(code);
    this.input.onPrimary = () => this.handlePrimary();
    this.input.onSecondary = () => this.handleSecondary();
    this.input.onWheel = (direction) => {
      if (!this.started || this.paused || this.ui.isModalOpen()) return;
      this.inventory.cycle(direction);
      this.audio.playSoftClick(0.018);
    };
    this.input.onLockChange = (locked) => {
      if (!locked && this.started && !this.ui.isModalOpen()) {
        this.openPause();
      }
    };
    this.input.onWindowBlur = () => {
      if (this.started && !this.paused && !this.ui.isModalOpen()) {
        this.openPause();
      }
    };
  }

  bindWindowEvents() {
    window.addEventListener('resize', () => this.onResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.started && !this.paused && !this.ui.isModalOpen()) {
        this.openPause();
      }
    });
    window.addEventListener('beforeunload', () => {
      if (this.started && !this.suppressSaveOnUnload) this.save(false);
    });
    this.input.onMouseMove = () => {};
  }

  onResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const ratio = this.getPixelRatio();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
    this.applyBloomSize();
  }

  setPreviewCamera(dt) {
    this.previewTime += dt;
    const t = this.previewTime;
    const angle = Math.sin(t * 0.055) * 0.045;
    const radius = 22.5;
    this.camera.position.set(
      Math.sin(angle) * radius + 4.2,
      3.05 + Math.sin(t * 0.07) * 0.15,
      Math.cos(angle) * radius + 2.2,
    );
    this.camera.lookAt(0.3, 3.25, 0.2);
  }

  get hasSaveValue() {
    const save = storageGet(SAVE_KEY, null);
    return Boolean(save && save.version);
  }

  hasSave() {
    return this.hasSaveValue;
  }

  async refreshRemoteStart() {
    // 如果玩家清过浏览器数据，但游戏目录/saves 里还有自己的文件，
    // 打开开场界面时仍然把“继续”按钮亮起来。
    try {
      const remote = await this.saveStore.load();
      if (!remote || !remote.version) return;
      const local = storageGet(SAVE_KEY, null);
      if (!local || Number(remote.savedAt || 0) > Number(local.savedAt || 0)) {
        storageSet(SAVE_KEY, remote);
      }
      if (!this.started) this.ui.showStart(this.hasSave());
    } catch { /* 离线时继续使用 localStorage */ }
  }

  hideAllScreens() {
    this.ui.startScreen.classList.add('hidden');
    this.ui.inventoryScreen.classList.add('hidden');
    this.ui.pauseScreen.classList.add('hidden');
    this.ui.settingsScreen.classList.add('hidden');
    this.ui.activeModal = null;
  }

  startNewGame() {
    if (this.started || this.continuing) return;
    try {
      this.audio.init();
    } catch (error) {
      // 音频失败不应阻止进入游戏
    }
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (error) { /* ignore */ }
    this.inventory.clear();
    this.inventory.add('matches', 1);
    this.inventory.add('wood', 2);
    this.inventory.select(0);
    this.player.setSpawn(new THREE.Vector3(-3.8, this.world.getBaseGroundHeight(-3.8, 19.5) + 0.02, 19.5), 0.33, -0.035);
    this.player.setCrouch(false);
    this.player.flashlightOn = false;
    this.player.flashlight.intensity = 0;
    this.player.body.root.visible = true;
    this.player.hands.setVisible(true);
    this.player.frozen = false;
    this.world.weather.jumpTo('light');
    this.world.weather.timer = 0;
    this.world.christmasTree.setLights(true);
    this.world.campfire.lit = true;
    this.world.campfire.fuel = Math.max(this.world.campfire.fuel, 0.8);
    this.started = true;
    this.playing = true;
    this.paused = false;
    this.documentPlaying(true);
    this.ui.hideStart();
    this.ui.hideLoading();
    this.ui.showHud();
    this.ui.renderHotbar();
    this.ui.activeModal = null;
    this.input.enabled = true;
    this.input.keys.clear();
    this.audio.setVolume(this.settings.volume);
    this.audio.setWeather?.();
    this.saveTimer = 0;
    this.player.updateCamera(1, true);
    this.ui.showTutorial('<b>W A S D</b> 漫步 · <b>鼠标</b> 环顾<br><b>左键</b> 使用 / 拾取 · <b>右键</b> 拾取 / 放下<br>房车有两层：一楼做饭，<b>楼梯在车尾</b>，二楼是卧室与浴室<br><b>Tab</b> 行囊 · <b>V</b> 视角 · <b>F</b> 手电', 9200);
    this.ui.showToast('炉火正暖。今晚还很长。', 3400);
    this.requestLockAfterStart();
    this.save(false);
  }

  async continueGame() {
    if (this.started || this.continuing) return;
    this.continuing = true;
    let save = storageGet(SAVE_KEY, null);
    const remote = await this.saveStore.load();
    if (remote?.version) {
      if (!save || Number(remote.savedAt || 0) > Number(save.savedAt || 0)) {
        save = remote;
        storageSet(SAVE_KEY, remote);
      }
    }
    this.continuing = false;
    if (!save || !save.version) {
      this.startNewGame();
      return;
    }
    try {
      this.audio.init();
    } catch (error) { /* ignore */ }
    try {
      this.started = true;
      this.playing = true;
      this.paused = false;
      this.hideAllScreens();
      this.ui.hideStart();
      this.ui.hideLoading();
      this.ui.showHud();
      this.documentPlaying(true);
      this.input.enabled = true;
      this.input.keys.clear();
      // v2 的房车位置和内部尺寸都变了；老存档的位置可能落在新墙体里。
      // 保留物品、天气、猫和房车状态，只把玩家安全地放回营地入口。
      const legacyPosition = Number(save.version) < 2;
      if (save.player && !legacyPosition) {
        this.player.restore(save.player);
      } else {
        this.player.position.set(-3.8, 0, 19.5);
        this.player.yaw = 0.33;
        this.player.pitch = -0.04;
        this.player.body.root.position.copy(this.player.position);
        this.player.updateCamera(1, true);
      }
      if (save.inventory) {
        const restored = Inventory.fromData(save.inventory);
        this.inventory.slots = restored.slots;
        this.inventory.selectedIndex = restored.selectedIndex;
        this.inventory.touch();
      }
      if (save.world) this.world.restore(save.world);
      if (Array.isArray(save.droppedItems)) {
        for (const item of save.droppedItems) {
          if (item?.id) this.spawnDroppedItem(item.id, new THREE.Vector3(item.x, item.y, item.z), item.rotation || 0, false, item.meta || null, item.name || null, item.description || null);
        }
      }
      this.player.body.root.visible = true;
      this.player.setViewMode(this.player.mode);
      this.player.hands.setVisible(this.player.mode === 'first');
      this.player.frozen = false;
      this.player.setHeldItem(this.inventory.getSelectedId(), this.inventory.getSelectedStack()?.meta || null);
      this.audio.setVolume(this.settings.volume);
      this.audio.toggleRadio(this.world.rv.radioOn);
      this.ui.renderHotbar();
      this.ui.activeModal = null;
      this.saveTimer = 0;
      this.player.updateCamera(1, true);
      this.ui.showToast(legacyPosition ? '房车扩建了。你被放回了营地入口，行李和雪夜都还在。' : '欢迎回来。雪还在下。', 3600);
      this.requestLockAfterStart();
    } catch (error) {
      console.error(error);
      this.started = false;
      this.playing = false;
      this.paused = true;
      this.ui.fatal('存档读取失败，已回到开场。');
      setTimeout(() => window.location.reload(), 1200);
    }
  }

  documentPlaying(playing) {
    document.body.classList.toggle('playing', playing);
  }

  requestLockAfterStart() {
    this.input.requestLock().then((ok) => {
      if (!ok && this.started && !this.paused) {
        this.openPause();
      }
    });
  }

  handleKeyDown(code) {
    if (!this.started) return;
    if (this.ui.activeModal === 'inventory') {
      if (code === 'Tab' || code === 'Escape') {
        this.closeInventory();
        return;
      }
      if (code.startsWith('Digit')) {
        const n = Number(code.slice(5));
        if (n >= 1 && n <= 8) this.inventory.select(n - 1);
      }
      return;
    }
    if (this.ui.activeModal === 'settings') {
      if (code === 'Escape') this.closeSettings();
      return;
    }
    if (this.ui.activeModal === 'pause') {
      if (code === 'Escape') this.resume();
      return;
    }
    if (this.paused) return;
    if (code === 'Tab') {
      this.openInventory();
      return;
    }
    if (code === 'KeyV') {
      this.player.toggleView();
      this.audio.playSoftClick(0.022);
      return;
    }
    if (code === 'KeyF') {
      this.player.toggleFlashlight();
      return;
    }
    if (code === 'KeyC') {
      this.player.setCrouch(!this.player.crouch);
      this.audio.playSoftClick(0.012);
      return;
    }
    if (code === 'KeyE') {
      this.handlePrimary();
      return;
    }
    if (code === 'Escape') {
      this.openPause();
      return;
    }
    if (code.startsWith('Digit')) {
      const n = Number(code.slice(5));
      if (n >= 1 && n <= 8) {
        this.inventory.select(n - 1);
        this.audio.playSoftClick(0.012);
      }
    }
  }

  handlePrimary() {
    if (!this.started || this.paused || this.ui.isModalOpen()) return;
    this.useHintCooldown = Math.max(0, this.useHintCooldown - 0.01);
    const heldId = this.inventory.getSelectedId();
    if (heldId === 'snowball') {
      if (this.snowballs.throwSelected()) return;
    }
    const used = this.interaction.primary();
    if (used) return;
    const id = heldId;
    if (!id) return;
    const def = ITEMS[id];
    if (!def) return;
    if (def.consumable) {
      this.consumeItemAt(this.inventory.selectedIndex);
      return;
    }
    if (def.cookable) {
      if (this.useHintCooldown <= 0) {
        this.ui.showToast('把食物拿到篝火旁，对着烤架按左键。', 2400);
        this.useHintCooldown = 3;
      }
      return;
    }
    this.player.playAction('warm', 1.0);
  }

  handleSecondary() {
    if (!this.started || this.paused || this.ui.isModalOpen()) return;
    if (this.interaction.secondary()) return;
    if (this.inventory.getSelectedId()) {
      this.dropSelectedOne();
    }
  }

  openInventory() {
    if (!this.started || this.paused || this.ui.isModalOpen()) return;
    this.paused = true;
    this.player.frozen = true;
    this.player.velocity.set(0, 0, 0);
    this.input.keys.clear();
    this.input.mouseButtons.clear();
    this.input.exitLock(true);
    this.ui.activeModal = 'inventory';
    this.ui.openInventoryUI();
    this.documentPlaying(false);
    this.interaction.clear();
    this.audio.playClick();
  }

  closeInventory() {
    if (this.ui.activeModal !== 'inventory') return;
    this.ui.closeInventoryUI();
    this.ui.activeModal = null;
    this.paused = false;
    this.player.frozen = false;
    this.documentPlaying(true);
    this.input.keys.clear();
    this.input.mouseButtons.clear();
    this.input.requestLock().then((ok) => {
      if (!ok) this.openPause();
    });
    this.save(false);
  }

  openPause() {
    if (!this.started) return;
    if (this.ui.activeModal === 'pause' || this.ui.activeModal === 'settings') return;
    if (this.ui.activeModal === 'inventory') {
      this.ui.inventoryScreen.classList.add('hidden');
      this.ui.activeModal = null;
    }
    this.paused = true;
    this.player.frozen = true;
    this.player.velocity.set(0, 0, 0);
    this.input.keys.clear();
    this.input.mouseButtons.clear();
    this.input.exitLock(true);
    this.ui.openPauseUI();
    this.documentPlaying(false);
    this.interaction.clear();
    this.save(false);
  }

  resume() {
    if (!this.started) return;
    this.ui.settingsScreen.classList.add('hidden');
    this.ui.pauseScreen.classList.add('hidden');
    this.ui.inventoryScreen.classList.add('hidden');
    this.ui.activeModal = null;
    this.paused = false;
    this.player.frozen = false;
    this.documentPlaying(true);
    this.input.keys.clear();
    this.input.requestLock().then((ok) => {
      if (!ok) {
        this.openPause();
        this.ui.showToast('点击“回到篝火旁”重新锁定鼠标。', 3200);
      }
    });
  }

  openSettings() {
    if (!this.started) return;
    this.paused = true;
    this.player.frozen = true;
    this.ui.pauseScreen.classList.add('hidden');
    this.ui.activeModal = 'settings';
    this.ui.openSettingsUI();
  }

  closeSettings() {
    this.ui.closeSettingsUI();
    this.ui.activeModal = 'pause';
    this.ui.pauseScreen.classList.remove('hidden');
  }

  async resetGame() {
    this.suppressSaveOnUnload = true;
    this.started = false;
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (error) { /* ignore */ }
    await this.saveStore.clear();
    window.location.reload();
  }

  onInventoryChange() {
    const selected = this.inventory.getSelectedStack();
    this.player?.setHeldItem(selected?.id || null, selected?.meta || null);
    this.ui?.renderHotbar();
    if (this.ui?.activeModal === 'inventory') {
      this.ui.renderInventory();
    }
  }

  useItemAt(index) {
    if (!this.started) return;
    if (!this.inventory.slots[index]) return;
    this.inventory.select(index);
    const id = this.inventory.slots[index]?.id;
    const def = ITEMS[id];
    if (!def) return;
    const displayName = stackDisplayName(this.inventory.slots[index]);
    this.audio.playClick();
    if (def.consumable) {
      this.consumeItemAt(index);
      return;
    }
    if (this.ui.activeModal === 'inventory') {
      this.closeInventory();
      this.ui.showToast(def.cookable ? `拿着${displayName}去篝火旁吧。` : `${displayName}拿在手上了。`, 2600);
    } else {
      this.ui.showToast(`${displayName}拿在手上了。`, 2000);
    }
  }

  consumeItemAt(index) {
    const stack = this.inventory.slots[index];
    if (!stack) return;
    const def = ITEMS[stack.id];
    if (!def?.consumable) return;
    const displayName = stackDisplayName(stack);
    this.inventory.removeAt(index, 1);
    this.player.playAction(def.drink ? 'drink' : 'eat', 1.6);
    this.audio.playItemUse(Boolean(def.drink));
    if (stack.id === 'homeDish') {
      this.ui.showToast(stack.meta?.burnt ? '边缘有点焦，但这是你自己炒的。' : `${displayName}还冒着热气。你站在厨房里一口一口吃完了。`, 3800);
      this.ui.renderHotbar();
      if (this.ui.activeModal === 'inventory') this.ui.renderInventory();
      return;
    }
    if (stack.id === 'instantNoodleReady') {
      this.ui.showToast(`${displayName}的汤很烫，面条吸饱了水。窗外还在下雪。`, 3400);
      this.ui.renderHotbar();
      if (this.ui.activeModal === 'inventory') this.ui.renderInventory();
      return;
    }
    if (stack.id === 'coffee' || stack.id === 'tea' || stack.id === 'cupHot' || stack.id === 'cupCold') {
      const drinkFlavor = stack.id === 'coffee' ? '咖啡的苦香慢慢散开。' : stack.id === 'tea' ? '热茶让整个车厢都安静下来。' : stack.id === 'cupHot' ? '热水顺着喉咙暖下去。' : '凉水带着一点雪的味道。';
      this.ui.showToast(drinkFlavor, 2800);
      this.ui.renderHotbar();
      if (this.ui.activeModal === 'inventory') this.ui.renderInventory();
      return;
    }
    const flavors = {
      cookedSausage: '烤香肠的油脂在舌尖化开，整个人都暖了。',
      toastedMarshmallow: '棉花糖外脆里软，甜得刚刚好。',
      bakedPotato: '土豆很烫，但值得。',
      grilledSteak: '肉汁和松木烟味混在一起，好吃得让人眯起眼睛。',
      burntSausage: '……有点苦。但你还是吃完了。',
      burntMarshmallow: '像在嚼一小块雪夜的灰。',
      burntPotato: '外面是炭，里面居然还有点软。',
      burntSteak: '火太大了。下次早点拿下来吧。',
      cocoa: '热可可从喉咙一路暖到胃里。',
      cookie: '姜饼的香料味让人想起很远的冬天。',
      apple: '清脆的一声，凉凉的甜。',
      candyCane: '甜得有点霸道，但今天是圣诞夜，没关系。',
    };
    this.ui.showToast(flavors[stack.id] || `${displayName}的味道还不错。`, 3000);
    this.ui.renderHotbar();
    if (this.ui.activeModal === 'inventory') this.ui.renderInventory();
  }

  dropSelectedOne() {
    const index = this.inventory.selectedIndex;
    this.dropItemAt(index);
  }

  dropItemAt(index) {
    const slot = this.inventory.slots[index];
    if (!slot) return;
    const id = slot.id;
    const meta = slot.meta || null;
    const description = slot.description || null;
    const name = stackDisplayName(slot);
    const forward = new THREE.Vector3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
    const position = this.player.position.clone().addScaledVector(forward, 1.05);
    const floor = this.world.getFloorHeight(position.x, position.z, this.player.position.y + 0.5, 1.2, 0.05).y;
    position.y = floor + 0.12;
    this.inventory.removeAt(index, 1);
    this.spawnDroppedItem(id, position, this.player.yaw + (Math.random() - 0.5) * 0.7, true, meta, name, description);
    this.ui.showToast(`把${name}放下了。`, 1800);
  }

  spawnDroppedItem(id, position, rotation = 0, playSound = true, meta = null, displayName = null, description = null) {
    const def = ITEMS[id];
    if (!def) return;
    const name = displayName || def.name;
    const group = new THREE.Group();
    group.position.copy(position);
    group.rotation.y = rotation;
    const mesh = createItemMesh(id, { scale: 0.9, meta });
    mesh.position.y = 0.05;
    group.add(mesh);
    const hitbox = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 8, 6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false }),
    );
    hitbox.position.y = 0.1;
    group.add(hitbox);
    this.scene.add(group);
    const record = { id, meta, name, description, group, interactable: null, position: position.clone() };
    const pickup = () => {
      if (!this.inventory.hasSpaceFor(id, 1, meta)) {
        this.ui.showToast('背包已经满了。');
        return;
      }
      this.inventory.add(id, 1, { meta, name, description });
      this.audio.playPickup();
      this.ui.showToast(`拾取了${name}。`);
      this.removeDroppedItem(record);
    };
    const interactable = {
      id: `dropped-${id}-${Math.random().toString(36).slice(2, 8)}`,
      object3D: hitbox,
      range: 3.0,
      getPrompt: () => ({ key: '左键', text: `拾取${name}`, sub: '有人把它放在了雪地里' }),
      primary: pickup,
      secondary: pickup,
    };
    record.interactable = interactable;
    this.world.addInteractable(interactable);
    this.droppedItems.push(record);
    if (playSound) this.audio.playSoftClick(0.022);
  }

  removeDroppedItem(record) {
    if (!record) return;
    this.world.removeInteractable(record.interactable);
    this.scene.remove(record.group);
    record.group.traverse((child) => {
      if (child.isMesh) child.geometry?.dispose?.();
    });
    this.droppedItems = this.droppedItems.filter((item) => item !== record);
  }

  updateSettings(partial) {
    const qualityChanged = partial.quality && partial.quality !== this.settings.quality;
    this.settings = { ...this.settings, ...partial };
    if (qualityChanged) {
      this.renderScale = 1;
      this.lowFpsSamples = 0;
      this.highFpsSamples = 0;
    }
    storageSet(SETTINGS_KEY, this.settings);
    this.applySettings();
    this.ui.syncSettings();
  }

  applySettings() {
    if (this.input) this.input.enabled = this.started;
    if (this.audio) {
      this.audio.setVolume(this.settings.volume);
      this.audio.setBackgroundMusic(this.settings.music !== false);
    }
    if (this.player) {
      this.player.headBobEnabled = this.settings.headBob !== false;
    }
    if (this.ui) {
      this.ui.setWeatherHudVisible(this.settings.weatherHud !== false);
    }
    if (this.renderer) {
      const ratio = this.getPixelRatio();
      if (this.renderer.getPixelRatio() !== ratio) {
        this.renderer.setPixelRatio(ratio);
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        if (this.composer) {
          this.composer.setPixelRatio(ratio);
          this.composer.setSize(window.innerWidth, window.innerHeight);
        }
      }
    }
    if (this.world) this.world.setQuality(this.settings.quality);
  }

  save(showToast = false) {
    if (!this.started) return;
    const data = {
      version: 2,
      savedAt: Date.now(),
      player: this.player.serialize(),
      inventory: this.inventory.serialize(),
      world: this.world.serialize(),
      droppedItems: this.droppedItems.map((item) => ({
        id: item.id,
        meta: item.meta || null,
        name: item.name || null,
        description: item.description || null,
        x: item.group.position.x,
        y: item.group.position.y,
        z: item.group.position.z,
        rotation: item.group.rotation.y,
      })),
    };
    const ok = storageSet(SAVE_KEY, data);
    if (showToast) {
      const message = ok
        ? (this.saveStore.available ? '正在写入游戏目录的 saves 文件夹…' : '已保存到浏览器缓存。')
        : '浏览器临时存档写入失败。';
      this.ui.showToast(message, 1800);
    }
    if (this.saveStore.available) {
      this.saveStore.save(data).then((saved) => {
        if (showToast) {
          this.ui.showToast(saved
            ? '这一晚已经写入游戏目录的 saves 文件夹。'
            : '已保存到浏览器缓存；本地文件夹写入失败，请检查服务器是否还在运行。', saved ? 2800 : 4200);
        }
      }).catch(() => {
        if (showToast) this.ui.showToast('已保存到浏览器缓存；本地文件夹暂时写不进去。', 3500);
      });
    }
    return ok;
  }

  updateCompass() {
    const dx = this.world.positions.tree.x - this.player.position.x;
    const dz = this.world.positions.tree.z - this.player.position.z;
    const distance = Math.hypot(dx, dz);
    const targetYaw = Math.atan2(-dx, -dz);
    const diff = Math.atan2(Math.sin(targetYaw - this.player.yaw), Math.cos(targetYaw - this.player.yaw));
    this.ui.updateCompass(diff, distance);
  }

  fixedUpdate(dt) {
    this.player.update(dt);
    this.world.update(dt);
    this.snowballs.update(dt);
    if (this.input.isMouseDown(0) && this.interaction?.target?.holdPrimary) {
      this.holdPrimaryTimer = (this.holdPrimaryTimer || 0) + dt;
      if (this.holdPrimaryTimer >= 0.14) {
        this.holdPrimaryTimer = 0;
        this.interaction.target.holdPrimary(dt);
      }
    } else {
      this.holdPrimaryTimer = 0;
    }
    this.useHintCooldown = Math.max(0, this.useHintCooldown - dt);
    this.saveTimer += dt;
    if (this.saveTimer > 30) {
      this.saveTimer = 0;
      this.save(false);
    }
    if (this.interaction) {
      this.camera.updateMatrixWorld();
      this.interaction.update();
    }
  }

  renderFrame(dt) {
    this.audio.updateListener(this.camera);
    if (this.audio.initialized) {
      const state = this.world.getAudioState();
      this.audio.update(dt, state);
    }
    this.updateCompass();
    this.composer.render();
  }

  animate(now) {
    requestAnimationFrame(this.animate);
    const rawDelta = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDelta, 0), 0.05);

    if (!this.started) {
      this.setPreviewCamera(dt);
      this.world.updatePreview(dt);
      this.camera.updateMatrixWorld();
      this.composer.render();
      this.input.endFrame();
      return;
    }

    if (!this.paused) {
      this.accumulator += dt;
      this.fpsFrames += 1;
      this.fpsTime += dt;
      if (this.fpsTime >= 1) {
        this.fps = Math.round(this.fpsFrames / this.fpsTime);
        this.fpsFrames = 0;
        this.fpsTime = 0;
        // 轻量的动态分辨率：弱显卡优先保证流畅；UI 仍然是原生分辨率。
        if (this.fps < 55) {
          this.lowFpsSamples += 1;
          this.highFpsSamples = 0;
        } else if (this.fps >= 60) {
          this.highFpsSamples += 1;
          this.lowFpsSamples = 0;
        } else {
          this.lowFpsSamples = 0;
          this.highFpsSamples = 0;
        }
        if (this.lowFpsSamples >= 3 && this.renderScale > 0.74) {
          this.renderScale = Math.max(0.72, this.renderScale - 0.05);
          this.lowFpsSamples = 0;
          this.applyRenderScale();
        } else if (this.highFpsSamples >= 10 && this.renderScale < 0.995) {
          this.renderScale = Math.min(1, this.renderScale + 0.03);
          this.highFpsSamples = 0;
          this.applyRenderScale();
        }
      }
      let steps = 0;
      while (this.accumulator >= 1 / 60 && steps < 5) {
        this.fixedUpdate(1 / 60);
        this.accumulator -= 1 / 60;
        steps += 1;
      }
      this.renderFrame(dt);
    } else {
      this.audio.updateListener(this.camera);
      if (this.audio.initialized) {
        this.audio.update(dt * 0.15, this.world.getAudioState());
      }
      this.composer.render();
    }
    this.input.endFrame();
  }
}
