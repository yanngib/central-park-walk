import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Offline mode: writes /sw.js (from src/serviceWorker.js) listing every file of the build, so
// the service worker can keep them all. Its version changes whenever any file does, so
// browsers pick up each new build.
function serviceWorker() {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const publicDir = path.resolve('public');
      const publicFiles = fs
        .readdirSync(publicDir, { recursive: true })
        .filter((f) => fs.statSync(path.join(publicDir, f)).isFile() && !f.endsWith('.txt'))
        .map((f) => f.split(path.sep).join('/'));
      const files = ['index.html', ...Object.keys(bundle), ...publicFiles].filter((f) => f !== 'sw.js');
      const unique = [...new Set(files)].sort();
      const hash = crypto.createHash('sha256');
      for (const f of unique) {
        const item = bundle[f];
        hash.update(f);
        if (item) hash.update(item.type === 'chunk' ? item.code : item.source);
        else if (fs.existsSync(path.join(publicDir, f))) hash.update(fs.readFileSync(path.join(publicDir, f)));
      }
      const source = fs
        .readFileSync(path.resolve('src/serviceWorker.js'), 'utf8')
        .replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('__FILES__', JSON.stringify(unique.map((f) => `/${f}`)));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: {
    host: true, // reachable from other devices on the local network
    proxy: {
      '/ws': { target: 'ws://localhost:3001', ws: true },
      '/activity': 'http://localhost:3001', // solo games' analytics
    },
  },
});
