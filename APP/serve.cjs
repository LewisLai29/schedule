const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const wwwRoot = path.join(__dirname, 'www');
const port = Number(process.env.PORT) || 4173;
const host = process.env.HOST || '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let relativePath = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath);
  if (relativePath.endsWith('/')) relativePath += 'index.html';

  const resolved = path.resolve(wwwRoot, '.' + relativePath);
  if (!resolved.startsWith(wwwRoot + path.sep) && resolved !== wwwRoot) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.readFile(resolved, (error, content) => {
    if (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(error.code === 'ENOENT' ? 'Not Found' : 'Server Error');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
});

server.listen(port, host, () => {
  console.log(`呱旅手帖 APP 預覽伺服器已啟動：http://${host}:${port}`);
});
