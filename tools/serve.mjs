// 本機測試用的小型伺服器（不需要安裝任何套件）
//   node tools/serve.mjs         只有這台電腦能開：http://localhost:5173
//   node tools/serve.mjs --lan   同一個 Wi-Fi 的手機也能開（但手機上沒有離線功能，正式安裝請用網址）

import http from 'node:http';
import os from 'node:os';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const lan = process.argv.includes('--lan');
const port = Number(process.env.PORT) || 5173;
const host = lan ? '0.0.0.0' : '127.0.0.1';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.md': 'text/plain; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  try {
    let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = resolve(root, `.${pathname}`);
    const inside = file.startsWith(root + sep);
    const hidden = file.slice(root.length).split(sep).some((part) => part.startsWith('.') || part === 'tools');
    if (!inside || hidden) throw new Error('forbidden');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('找不到這個檔案');
  }
});

server.listen(port, host, () => {
  console.log(`收支記帳 測試伺服器：http://localhost:${port}/`);
  if (lan) {
    for (const nets of Object.values(os.networkInterfaces())) {
      for (const n of nets ?? []) {
        if (n.family === 'IPv4' && !n.internal) console.log(`  手機（同一個 Wi-Fi）：http://${n.address}:${port}/`);
      }
    }
  }
});
