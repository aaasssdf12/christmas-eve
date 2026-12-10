const PLAYER_ID_KEY = 'snow-camp-player-id-v1';

function makePlayerId() {
  try {
    if (globalThis.crypto?.randomUUID) return `p-${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return `p-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  } catch {
    return `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
  }
}

function getOrCreatePlayerId() {
  try {
    const existing = localStorage.getItem(PLAYER_ID_KEY);
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
    const id = makePlayerId().slice(0, 64);
    localStorage.setItem(PLAYER_ID_KEY, id);
    return id;
  } catch {
    return makePlayerId().slice(0, 64);
  }
}

/**
 * 服务端存档：每个浏览器/设备有一个随机的匿名存档编号。
 * 游戏目录下的 saves/<playerId>.json 就是这一台设备的进度。
 * 如果服务器 API 不可用，调用方仍然应保留 localStorage 兜底。
 */
export class SaveStore {
  constructor() {
    this.playerId = getOrCreatePlayerId();
    // GitHub Pages 是纯静态托管，没有 /api/save；不要在控制台反复请求 404。
    // docs/index.html 会在加载游戏前设置 __SNOW_CAMP_STATIC__。
    this.staticHost = Boolean(globalThis.__SNOW_CAMP_STATIC__);
    this.available = typeof location !== 'undefined'
      && /^https?:$/.test(location.protocol)
      && !this.staticHost;
    this.folderHint = this.staticHost ? '浏览器缓存' : 'saves/';
  }

  get url() {
    return `/api/save/${encodeURIComponent(this.playerId)}`;
  }

  async load() {
    if (!this.available) return null;
    try {
      const response = await fetch(this.url, { cache: 'no-store' });
      if (response.status === 404) return null;
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    }
  }

  async save(data) {
    if (!this.available) return false;
    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        keepalive: true,
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async clear() {
    if (!this.available) return false;
    try {
      const response = await fetch(this.url, { method: 'DELETE', keepalive: true });
      return response.ok;
    } catch {
      return false;
    }
  }
}
