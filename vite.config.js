import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// The bucket grants browser access to GitHub Pages. During local development
// and preview, stream only exact known catalog entries from that bucket.
// The production build and published catalog stay untouched.
function localCatalog(server) {
  const catalog = JSON.parse(
    readFileSync(resolve(import.meta.dirname, 'public/specimens.json'), 'utf8'),
  );
  const files = new Map();
  for (const row of catalog.specimens) {
    if (!row.file.startsWith('https://pub-ee29ee8d5c934b6d97bd0be2926bf31d.r2.dev/models/')) continue;
    const path = 'catalog-scans/' + row.sha256 + '.glb';
    files.set('/' + path, row.file);
    row.file = path;
  }
  server.middlewares.use(async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.url === '/specimens.json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-cache');
      return res.end(JSON.stringify(catalog));
    }
    const file = files.get(req.url);
    if (!file) return next();
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    try {
      const upstream = await fetch(file, {
        method: req.method,
        redirect: 'error',
        signal: controller.signal,
        headers: { 'Accept-Encoding': 'identity' },
      });
      if (!upstream.ok) {
        res.writeHead(upstream.status);
        return res.end();
      }
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
      const size = upstream.headers.get('content-length');
      if (size && !upstream.headers.has('content-encoding')) res.setHeader('Content-Length', size);
      if (!upstream.body) return res.end();
      await pipeline(Readable.fromWeb(upstream.body), res);
    } catch {
      if (res.destroyed) return;
      if (!res.headersSent) res.writeHead(502);
      res.end();
    }
  });
}

export default defineConfig({
  plugins: [
    { name: 'local-catalog', configureServer: localCatalog, configurePreviewServer: localCatalog },
  ],
  build: {
    rollupOptions: {
      input: {
        comparison: resolve(import.meta.dirname, 'compare.html'),
        main: resolve(import.meta.dirname, 'index.html'),
        drift: resolve(import.meta.dirname, 'drift.html'),
      },
    },
  },
});
