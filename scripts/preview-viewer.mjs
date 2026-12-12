// Local-only preview. The state feeds allow the Pages origin, not localhost.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import './build-viewer.mjs';

const root = resolve('dist-viewer');
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain',
};
export function preview(port) {
  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (/^\/api\/fire\/(nsw|qld)$/.test(path)) {
        const upstream = await fetch('https://ichenney.com' + path, {
          signal: AbortSignal.timeout(15000),
        });
        const body = await upstream.text();
        res
          .writeHead(upstream.status, { 'Content-Type': 'application/json' })
          .end(body);
        return;
      }
      const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
      if (!file.startsWith(root + sep)) throw Error();
      let body = await readFile(file);
      if (path === '/reports.js')
        body = body
          .toString()
          .replaceAll('https://ichenney.com/api/fire/', '/api/fire/');
      res
        .writeHead(200, {
          'Content-Type': types[extname(file)] || 'application/octet-stream',
        })
        .end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(port, '127.0.0.1');
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = preview(8464);
  server.on('listening', () =>
    console.log('AU Live Globe · http://127.0.0.1:8464/'),
  );
}
