import { ITEMS } from '../data/items.js';
import { formatTime, formatDistance, storageGet } from '../utils.js';
import { HOTBAR_SIZE, TOTAL_SLOTS, stackDisplayName } from './Inventory.js';

const SAVE_KEY = 'snow-camp-save-v1';

export class UI {
  constructor(game) {
    this.game = game;
    this.$ = (id) => document.getElementById(id);
    this.activeModal = null;
    this.toastTimeout = null;
    this.tutorialTimeout = null;
    this.selectedInventoryIndex = null;
    this.draggedIndex = null;
    this.promptSignature = '';
    this.weatherVisible = true;
    this.cache();
    this.bind();
  }

  cache() {
    this.startScreen = this.$('start-screen');
    this.loadingScreen = this.$('loading-screen');
    this.hud = this.$('hud');
    this.inventoryScreen = this.$('inventory-screen');
    this.pauseScreen = this.$('pause-screen');
    this.settingsScreen = this.$('settings-screen');
    this.hotbar = this.$('hotbar');
    this.inventoryGrid = this.$('inventory-grid');
    this.inventoryHotbar = this.$('inventory-hotbar');
    this.prompt = this.$('interaction-prompt');
    this.promptKey = this.$('prompt-key');
    this.promptText = this.$('prompt-text');
    this.promptSub = this.$('prompt-sub');
    this.crosshair = this.$('crosshair');
    this.toastEl = this.$('toast');
    this.tutorialEl = this.$('tutorial');
    this.weatherChip = this.$('weather-chip');
    this.weatherIcon = this.$('weather-icon');
    this.weatherLabel = this.$('weather-label');
    this.weatherCount = this.$('weather-count');
    this.weatherProgress = this.$('weather-progress-fill');
    this.compassCamp = this.$('compass-camp');
    this.compassDistance = this.$('compass-distance');
    this.handMode = this.$('hand-mode');
    this.handModeIcon = this.$('hand-mode-icon');
    this.handModeLabel = this.$('hand-mode-label');
    this.cookStatus = this.$('cook-status');
    this.cookIcon = this.$('cook-icon');
    this.cookName = this.$('cook-name');
    this.cookPercent = this.$('cook-percent');
    this.cookBar = this.$('cook-bar-fill');
    this.cookHint = this.$('cook-hint');
    this.detailEmpty = this.$('item-detail-empty');
    this.detailContent = this.$('item-detail');
    this.detailIcon = this.$('detail-icon');
    this.detailKicker = this.$('detail-kicker');
    this.detailName = this.$('detail-name');
    this.detailDesc = this.$('detail-desc');
    this.detailStat = this.$('detail-stat-value');
    this.detailUse = this.$('detail-use');
    this.detailDrop = this.$('detail-drop');
    this.fade = this.$('fade');
  }

  bind() {
    this.$('btn-start').addEventListener('click', () => this.game.startNewGame());
    this.$('btn-continue').addEventListener('click', () => this.game.continueGame());
    this.$('btn-resume').addEventListener('click', () => this.game.resume());
    this.$('btn-save').addEventListener('click', () => this.game.save(true));
    this.$('btn-open-settings').addEventListener('click', () => this.game.openSettings());
    this.$('btn-settings-close').addEventListener('click', () => this.game.closeSettings());
    this.$('btn-settings-done').addEventListener('click', () => this.game.closeSettings());
    this.$('btn-inventory-close').addEventListener('click', () => this.game.closeInventory());
    this.$('btn-reset').addEventListener('click', () => {
      if (window.confirm('要重新开始这一晚吗？当前存档会被覆盖。')) {
        this.game.resetGame();
      }
    });
    this.$('btn-reload').addEventListener('click', () => window.location.reload());

    this.inventoryGrid.addEventListener('click', (event) => this.onInventoryClick(event, false));
    this.inventoryHotbar.addEventListener('click', (event) => this.onInventoryClick(event, true));
    this.inventoryGrid.addEventListener('dblclick', (event) => this.onInventoryDoubleClick(event, false));
    this.inventoryHotbar.addEventListener('dblclick', (event) => this.onInventoryDoubleClick(event, true));
    this.inventoryGrid.addEventListener('contextmenu', (event) => this.onInventoryContext(event, false));
    this.inventoryHotbar.addEventListener('contextmenu', (event) => this.onInventoryContext(event, true));
    this.bindDrag(this.inventoryGrid, false);
    this.bindDrag(this.inventoryHotbar, true);

    this.detailUse.addEventListener('click', () => {
      if (this.selectedInventoryIndex !== null) this.game.useItemAt(this.selectedInventoryIndex);
    });
    this.detailDrop.addEventListener('click', () => {
      if (this.selectedInventoryIndex !== null) this.game.dropItemAt(this.selectedInventoryIndex);
    });

    this.hotbar.addEventListener('click', (event) => {
      const slot = event.target.closest('.hot-slot');
      if (!slot || !this.game.playing) return;
      this.game.inventory.select(Number(slot.dataset.slot));
    });

    this.$('setting-sensitivity').addEventListener('input', (event) => {
      this.game.updateSettings({ sensitivity: Number(event.target.value) });
    });
    this.$('setting-volume').addEventListener('input', (event) => {
      this.game.updateSettings({ volume: Number(event.target.value) });
    });
    this.$('setting-quality').addEventListener('change', (event) => {
      this.game.updateSettings({ quality: event.target.value });
    });
    this.$('setting-invert').addEventListener('change', (event) => {
      this.game.updateSettings({ invertY: event.target.checked });
    });
    this.$('setting-weather-hud').addEventListener('change', (event) => {
      this.game.updateSettings({ weatherHud: event.target.checked });
    });
    this.$('setting-bob').addEventListener('change', (event) => {
      this.game.updateSettings({ headBob: event.target.checked });
    });
    this.$('setting-music').addEventListener('change', (event) => {
      this.game.updateSettings({ music: event.target.checked });
    });

  }

  bindDrag(container, isHotbar) {
    container.addEventListener('dragstart', (event) => {
      const slot = event.target.closest('.inventory-slot');
      if (!slot || !slot.draggable) {
        event.preventDefault();
        return;
      }
      this.draggedIndex = Number(slot.dataset.slot);
      slot.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(this.draggedIndex));
    });
    container.addEventListener('dragend', (event) => {
      event.target.closest('.inventory-slot')?.classList.remove('dragging');
      container.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
    });
    container.addEventListener('dragover', (event) => {
      const slot = event.target.closest('.inventory-slot');
      if (!slot) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      container.querySelectorAll('.drag-over').forEach((el) => {
        if (el !== slot) el.classList.remove('drag-over');
      });
      slot.classList.add('drag-over');
    });
    container.addEventListener('dragleave', (event) => {
      const slot = event.target.closest('.inventory-slot');
      if (slot) slot.classList.remove('drag-over');
    });
    container.addEventListener('drop', (event) => {
      const slot = event.target.closest('.inventory-slot');
      if (!slot) return;
      event.preventDefault();
      slot.classList.remove('drag-over');
      const from = Number(event.dataTransfer.getData('text/plain') || this.draggedIndex);
      const to = Number(slot.dataset.slot);
      if (Number.isFinite(from) && Number.isFinite(to)) {
        this.game.inventory.moveOrMerge(from, to);
        this.renderInventory();
      }
      this.draggedIndex = null;
    });
  }

  onInventoryClick(event, isHotbar) {
    const slot = event.target.closest('.inventory-slot');
    if (!slot) return;
    const index = Number(slot.dataset.slot);
    this.selectedInventoryIndex = index;
    this.renderInventory();
    this.showDetail(index);
  }

  onInventoryDoubleClick(event, isHotbar) {
    const slot = event.target.closest('.inventory-slot');
    if (!slot) return;
    event.preventDefault();
    this.game.useItemAt(Number(slot.dataset.slot));
  }

  onInventoryContext(event, isHotbar) {
    const slot = event.target.closest('.inventory-slot');
    if (!slot) return;
    event.preventDefault();
    this.selectedInventoryIndex = Number(slot.dataset.slot);
    this.renderInventory();
    this.showDetail(this.selectedInventoryIndex);
    this.game.useItemAt(this.selectedInventoryIndex);
  }

  makeSlot(index, stack, options = {}) {
    const slot = document.createElement('div');
    slot.className = `inventory-slot${this.game.inventory.selectedIndex === index ? ' selected' : ''}`;
    slot.dataset.slot = index;
    if (stack) {
      const def = ITEMS[stack.id];
      slot.draggable = true;
      slot.innerHTML = `
        <span class="slot-key">${options.hot ? index + 1 : ''}</span>
        <span class="slot-icon">${def?.icon || '·'}</span>
        ${stack.count > 1 ? `<span class="slot-count">${stack.count}</span>` : ''}
      `;
      const name = stackDisplayName(stack);
      slot.title = `${name}${stack.count > 1 ? ` × ${stack.count}` : ''}`;
    } else {
      slot.innerHTML = `<span class="slot-key">${options.hot ? index + 1 : ''}</span><span class="slot-empty">${options.hot ? '·' : ''}</span>`;
    }
    return slot;
  }

  renderInventory() {
    if (!this.game.inventory) return;
    this.inventoryGrid.replaceChildren();
    for (let i = HOTBAR_SIZE; i < TOTAL_SLOTS; i += 1) {
      this.inventoryGrid.appendChild(this.makeSlot(i, this.game.inventory.slots[i], { hot: false }));
    }
    this.inventoryHotbar.replaceChildren();
    for (let i = 0; i < HOTBAR_SIZE; i += 1) {
      this.inventoryHotbar.appendChild(this.makeSlot(i, this.game.inventory.slots[i], { hot: true }));
    }
    if (this.selectedInventoryIndex !== null) {
      this.showDetail(this.selectedInventoryIndex);
    } else {
      this.showDetailEmpty();
    }
  }

  renderHotbar() {
    if (!this.game.inventory) return;
    this.hotbar.replaceChildren();
    for (let i = 0; i < HOTBAR_SIZE; i += 1) {
      const stack = this.game.inventory.slots[i];
      const slot = document.createElement('div');
      slot.className = `hot-slot${this.game.inventory.selectedIndex === i ? ' selected' : ''}`;
      slot.dataset.slot = i;
      if (stack) {
        const def = ITEMS[stack.id];
        slot.innerHTML = `
          <span class="slot-key">${i + 1}</span>
          <span class="slot-icon">${def?.icon || '·'}</span>
          ${stack.count > 1 ? `<span class="slot-count">${stack.count}</span>` : ''}
        `;
        slot.title = stackDisplayName(stack);
      } else {
        slot.innerHTML = `<span class="slot-key">${i + 1}</span><span class="slot-empty">·</span>`;
      }
      this.hotbar.appendChild(slot);
    }
    const selected = this.game.inventory.slots[this.game.inventory.selectedIndex];
    if (selected) {
      const def = ITEMS[selected.id];
      this.setHandMode(def?.icon || '✋', stackDisplayName(selected));
    } else {
      this.setHandMode('✋', '空手');
    }
  }

  showDetail(index) {
    const stack = this.game.inventory.slots[index];
    if (!stack) {
      this.showDetailEmpty();
      return;
    }
    const def = ITEMS[stack.id];
    if (!def) {
      this.showDetailEmpty();
      return;
    }
    this.detailEmpty.classList.add('hidden');
    this.detailContent.classList.remove('hidden');
    this.detailIcon.textContent = def.icon || '·';
    this.detailKicker.textContent = def.category || '物品';
    this.detailName.textContent = stackDisplayName(stack);
    this.detailDesc.textContent = stack.description || def.description || '';
    this.detailStat.textContent = def.consumable ? (def.drink ? '可以喝' : '可以吃') : def.cookable ? '生 · 可烤制' : '可以拿在手上';
    this.detailUse.textContent = def.consumable ? (def.drink ? '喝一口' : '吃掉') : '拿在手上';
    this.detailDrop.textContent = '放下';
  }

  showDetailEmpty() {
    this.detailEmpty.classList.remove('hidden');
    this.detailContent.classList.add('hidden');
  }

  openInventoryUI() {
    this.activeModal = 'inventory';
    this.inventoryScreen.classList.remove('hidden');
    this.selectedInventoryIndex = this.game.inventory.selectedIndex;
    this.renderInventory();
    this.showDetail(this.selectedInventoryIndex);
  }

  closeInventoryUI() {
    this.activeModal = null;
    this.inventoryScreen.classList.add('hidden');
  }

  openPauseUI() {
    this.activeModal = 'pause';
    this.pauseScreen.classList.remove('hidden');
  }

  closePauseUI() {
    this.activeModal = null;
    this.pauseScreen.classList.add('hidden');
  }

  openSettingsUI() {
    this.activeModal = 'settings';
    this.settingsScreen.classList.remove('hidden');
    this.syncSettings();
  }

  closeSettingsUI() {
    this.activeModal = null;
    this.settingsScreen.classList.add('hidden');
  }

  syncSettings() {
    const settings = this.game.settings || {};
    this.$('setting-sensitivity').value = String(settings.sensitivity ?? 1);
    this.$('setting-sensitivity-value').textContent = Number(settings.sensitivity ?? 1).toFixed(2);
    this.$('setting-volume').value = String(settings.volume ?? 0.75);
    this.$('setting-volume-value').textContent = `${Math.round((settings.volume ?? 0.75) * 100)}%`;
    this.$('setting-quality').value = settings.quality || 'balanced';
    this.$('setting-invert').checked = Boolean(settings.invertY);
    this.$('setting-weather-hud').checked = settings.weatherHud !== false;
    this.$('setting-bob').checked = settings.headBob !== false;
    this.$('setting-music').checked = settings.music !== false;
    this.setWeatherHudVisible(settings.weatherHud !== false);
    this.updateSettingsLabels();
    this.game.applySettings?.();
  }

  updateSettingsLabels() {
    this.$('setting-sensitivity-value').textContent = Number(this.$('setting-sensitivity').value).toFixed(2);
    this.$('setting-volume-value').textContent = `${Math.round(Number(this.$('setting-volume').value) * 100)}%`;
  }

  updateSettingsValues() {
    this.updateSettingsLabels();
  }

  showStart(hasSave = false) {
    this.startScreen.classList.remove('hidden');
    this.$('btn-continue').classList.toggle('hidden', !hasSave);
    this.hud.classList.add('hidden');
    this.hud.setAttribute('aria-hidden', 'true');
  }

  hideStart() {
    this.startScreen.classList.add('fading');
    setTimeout(() => this.startScreen.classList.add('hidden'), 500);
  }

  showHud() {
    this.hud.classList.remove('hidden');
    this.hud.setAttribute('aria-hidden', 'false');
    this.renderHotbar();
  }

  hideHud() {
    this.hud.classList.add('hidden');
    this.hud.setAttribute('aria-hidden', 'true');
  }

  hideLoading() {
    this.loadingScreen.classList.add('fading');
    setTimeout(() => this.loadingScreen.classList.add('hidden'), 900);
  }

  setWeatherHudVisible(visible) {
    this.weatherVisible = visible;
    this.weatherChip.style.display = visible ? '' : 'none';
  }

  updateWeather({ label, icon, remaining, duration, intensity }) {
    this.weatherLabel.textContent = label;
    this.weatherIcon.textContent = icon;
    this.weatherCount.textContent = formatTime(remaining);
    const progress = Math.max(0, Math.min(1, remaining / duration));
    this.weatherProgress.style.transform = `scaleX(${progress})`;
    this.weatherChip.classList.toggle('storm', intensity !== 'clear');
  }

  updateCompass(relativeAngle, distance) {
    const proportion = 0.5 - (relativeAngle / (Math.PI * 1.05)) * 0.5;
    const left = Math.max(4, Math.min(96, proportion * 100));
    this.compassCamp.style.left = `${left}%`;
    this.compassDistance.textContent = distance < 4 ? '营地 · 到达' : `营地 ${formatDistance(distance)}`;
  }

  setHandMode(icon, label) {
    this.handModeIcon.textContent = icon;
    this.handModeLabel.textContent = label;
  }

  setCrosshairInteractive(interactive, hand = false) {
    this.crosshair.classList.toggle('interactive', Boolean(interactive));
    this.crosshair.classList.toggle('hand', Boolean(hand));
  }

  showPrompt({ key = '左键', text = '', sub = '', right = false }) {
    const signature = `${key}|${text}|${sub}|${right}`;
    if (signature === this.promptSignature) return;
    this.promptSignature = signature;
    this.promptKey.textContent = key;
    this.promptText.textContent = text;
    this.promptSub.textContent = sub;
    this.promptSub.classList.toggle('hidden', !sub);
    this.prompt.classList.toggle('right', Boolean(right));
    this.prompt.classList.remove('hidden');
    this.prompt.style.animation = 'none';
    // 触发重新播放轻微的出现动画
    void this.prompt.offsetWidth;
    this.prompt.style.animation = '';
  }

  hidePrompt() {
    if (this.prompt.classList.contains('hidden')) return;
    this.prompt.classList.add('hidden');
    this.promptSignature = '';
    this.cookStatus.classList.add('hidden');
  }

  showCookStatus({ name, icon, percent, hint, state }) {
    this.cookStatus.classList.remove('hidden');
    this.cookName.textContent = name;
    this.cookIcon.textContent = icon;
    this.cookPercent.textContent = `${Math.round(percent * 100)}%`;
    this.cookBar.style.width = `${Math.max(0, Math.min(100, percent * 100))}%`;
    this.cookHint.textContent = hint;
    this.cookStatus.classList.toggle('done', state === 'cooked');
  }

  hideCookStatus() {
    this.cookStatus.classList.add('hidden');
  }

  showToast(message, duration = 2600) {
    clearTimeout(this.toastTimeout);
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    this.toastEl.style.animation = 'none';
    void this.toastEl.offsetWidth;
    this.toastEl.style.animation = '';
    this.toastTimeout = setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, duration);
  }

  showTutorial(html, duration = 6200) {
    clearTimeout(this.tutorialTimeout);
    this.tutorialEl.innerHTML = html;
    this.tutorialEl.classList.remove('hidden');
    this.tutorialTimeout = setTimeout(() => {
      this.tutorialEl.classList.add('hidden');
    }, duration);
  }

  hideTutorial() {
    this.tutorialEl.classList.add('hidden');
  }

  fadeOut() {
    this.fade.classList.add('show');
  }

  fadeIn() {
    this.fade.classList.remove('show');
  }

  fatal(message) {
    this.$('fatal-message').textContent = message;
    this.$('fatal').classList.remove('hidden');
    this.loadingScreen.classList.add('hidden');
  }

  hasSave() {
    return Boolean(storageGet(SAVE_KEY, null));
  }

  isModalOpen() {
    return this.activeModal !== null;
  }

  setPaused(paused) {
    document.body.classList.toggle('paused', paused);
  }
}
