'use strict';

/**
 * 로컬 미리보기용 초경량 서버 (의존성 0개)
 * Vercel 없이도 public/ 과 api/ 를 그대로 띄워 확인할 수 있다.
 *
 *   node dev-server.js        → http://localhost:3000
 *
 * 실제 발행도 이 서버를 거쳐 Meta로 나간다 (토큰이 있어야 동작).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
};

const routes = {
  '/api/auth': require('./api/auth.js'),
  '/api/verify': require('./api/verify.js'),
  '/api/publish': require('./api/publish.js'),
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  const handler = routes[url.pathname];
  if (handler) {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {}; }
      const fakeReq = { method: req.method, body, headers: req.headers, url: req.url };
      handler(fakeReq, res).catch((err) => {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
        res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err) }));
      });
    });
    return;
  }

  let filePath = decodeURIComponent(url.pathname);
  if (filePath === '/' || filePath === '') filePath = '/index.html';
  const full = path.join(PUBLIC_DIR, path.normalize(filePath).replace(/^(\.\.[/\\])+/, ''));

  if (!full.startsWith(PUBLIC_DIR)) {
    res.statusCode = 403;
    return res.end('forbidden');
  }

  fs.readFile(full, (err, data) => {
    if (err) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end('<h1>404</h1><p>' + filePath + ' 를 찾지 못했어요.</p>');
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME[path.extname(full)] || 'application/octet-stream');
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log('ThreadsDeck dev server → http://localhost:' + PORT);
});
