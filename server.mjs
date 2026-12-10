import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const SAVE_DIR = path.join(ROOT, 'saves');
const MAX_SAVE_BODY = 4 * 1024 * 1024;
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

fs.mkdirSync(SAVE_DIR, { recursive: true });
if (!fs.existsSync(path.join(SAVE_DIR, 'README.txt'))) {
  fs.writeFileSync(path.join(SAVE_DIR, 'README.txt'), [
    '圣诞夜 · 松雪营地 存档文件夹',
    '',
    '每个浏览器/设备第一次打开游戏时会得到一个匿名存档编号。',
    '游戏每次保存时，会在本文件夹写入一个 <存档编号>.json 文件。',
    '同一台浏览器/设备会继续使用自己的文件；不同电脑的存档互不覆盖。',
    'clear 存档会删除当前浏览器的这个文件。',
    '如果要备份，直接复制这里的 .json 文件即可。',
    '',
  ].join('\r\n'), 'utf8');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_SAVE_BODY) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw.trim()) throw new Error('empty');
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('invalid json'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function savePathFor(id) {
  return path.join(SAVE_DIR, `${id}.json`);
}

function getClientId(pathname) {
  const match = pathname.match(/^\/api\/save\/([^/]+)\/?$/);
  if (!match) return null;
  const id = decodeURIComponent(match[1]);
  return CLIENT_ID_RE.test(id) ? id : null;
}

async function handleApi(req, res, url) {
  const pathname = decodeURIComponent(url.pathname);
  if (pathname === '/api/health') {
    sendJson(res, 200, { ok: true, savesDir: 'saves', version: 1 });
    return true;
  }
  if (pathname === '/api/save' || pathname === '/api/save/') {
    sendJson(res, 200, { ok: true, message: 'POST /api/save/<clientId>' });
    return true;
  }
  if (!pathname.startsWith('/api/save/')) return false;
  const id = getClientId(pathname);
  if (!id) {
    sendJson(res, 400, { ok: false, error: 'invalid client id' });
    return true;
  }
  const filePath = savePathFor(id);
  if (req.method === 'GET') {
    try {
      const data = await fs.promises.readFile(filePath, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(data),
      });
      res.end(data);
    } catch (error) {
      if (error.code === 'ENOENT') {
        // 没有存档时用 204 而不是 404，避免浏览器控制台出现无意义的错误。
        res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
      } else {
        sendJson(res, 500, { ok: false, error: 'read failed' });
      }
    }
    return true;
  }
  if (req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      if (!body || typeof body !== 'object' || !body.version) {
        sendJson(res, 400, { ok: false, error: 'invalid save' });
        return true;
      }
      body.serverSavedAt = Date.now();
      body.playerId = id;
      const tmpPath = `${filePath}.${process.pid}.tmp`;
      await fs.promises.writeFile(tmpPath, JSON.stringify(body, null, 2), 'utf8');
      await fs.promises.rename(tmpPath, filePath);
      console.log(`[save] ${id} ${Math.round(Buffer.byteLength(JSON.stringify(body)) / 1024)} KB`);
      sendJson(res, 200, { ok: true, savedAt: body.serverSavedAt, file: path.basename(filePath) });
    } catch (error) {
      sendJson(res, error.status || 500, { ok: false, error: error.message || 'write failed' });
    }
    return true;
  }
  if (req.method === 'DELETE') {
    try {
      await fs.promises.unlink(filePath);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        sendJson(res, 500, { ok: false, error: 'delete failed' });
        return true;
      }
    }
    sendJson(res, 200, { ok: true });
    return true;
  }
  sendJson(res, 405, { ok: false, error: 'method not allowed' });
  return true;
}

function getLanAddresses() {
  const result = [];
  const interfaces = os.networkInterfaces();
  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const info of addresses || []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;
      result.push({ name, address: info.address });
    }
  }
  return result;
}

function writeAddressFile() {
  const lines = [
    '圣诞夜 · 松雪营地',
    '',
    `本机打开：http://127.0.0.1:${PORT}`,
    '',
    '同一 Wi-Fi / 局域网内的其他人打开：',
  ];
  const addresses = getLanAddresses();
  if (addresses.length === 0) {
    lines.push('  （没有检测到局域网 IPv4 地址）');
  } else {
    for (const item of addresses) lines.push(`  http://${item.address}:${PORT}   [${item.name}]`);
  }
  lines.push(
    '',
    '如果其他设备打不开，请在 Windows 防火墙中允许 Node.js，',
    '或双击项目里的「开放局域网访问.cmd」，再重试。',
    '',
    `存档文件夹：${path.join(ROOT, 'saves')}`,
    '',
  );
  try {
    fs.writeFileSync(path.join(ROOT, '访问地址.txt'), lines.join('\r\n'), 'utf8');
  } catch (error) {
    console.error('[lan] 无法写入 访问地址.txt', error.message);
  }
  return addresses;
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      handleApi(req, res, url).then((handled) => {
        if (!handled) sendJson(res, 404, { ok: false, error: 'not found' });
      }).catch((error) => {
        console.error('[api]', error);
        sendJson(res, 500, { ok: false, error: 'api failed' });
      });
      return;
    }
    // 存档只能通过 API 读取，不能被静态服务器直接下载。
    if (pathname === '/saves' || pathname.startsWith('/saves/')) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    let filePath = path.join(ROOT, pathname === '/' ? '/index.html' : pathname);
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(ROOT + path.sep) && resolved !== path.join(ROOT, 'index.html')) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      res.writeHead(404).end('Not found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    fs.createReadStream(resolved).pipe(res);
  } catch (error) {
    res.writeHead(500).end('Server error');
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用。请关闭旧的服务器，或用 set PORT=8788 && node server.mjs 换端口。`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  const addresses = writeAddressFile();
  console.log(`\n  圣诞夜：松雪营地`);
  console.log(`  本机：http://127.0.0.1:${PORT}`);
  for (const item of addresses) console.log(`  局域网：http://${item.address}:${PORT}  [${item.name}]`);
  console.log(`  存档：${SAVE_DIR}\n`);
});
