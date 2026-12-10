import { Game } from './Game.js';

function showFatal(message) {
  const fatal = document.getElementById('fatal');
  const text = document.getElementById('fatal-message');
  const loading = document.getElementById('loading-screen');
  if (text) text.textContent = message;
  if (fatal) fatal.classList.remove('hidden');
  if (loading) loading.classList.add('hidden');
  console.error(message);
}

try {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) {
    showFatal('这个浏览器暂时无法打开 3D 场景。请使用最新版 Chrome 或 Edge，并确认硬件加速已开启。');
  } else {
    const game = new Game();
    window.snowCampGame = game;
  }
} catch (error) {
  showFatal(`营地没有点亮：${error?.message || '未知错误'}`);
  console.error(error);
}

window.addEventListener('error', (event) => {
  if (event.error) {
    console.error(event.error);
  }
});
