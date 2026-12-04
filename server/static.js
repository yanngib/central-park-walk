// Serves the built client (npm start); in dev, Vite serves it and proxies /ws to us.
import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

// Returns the file to serve for `urlPath`, or null if it escapes `root`.
// Unknown paths fall back to index.html (single-page app).
function resolveFile(root, urlPath) {
  const file = path.normalize(path.join(root, urlPath));
  if (!file.startsWith(root)) return null;
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return path.join(root, 'index.html');
  return file;
}

export function staticHandler(root, { health }) {
  return (req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end(health());
      return;
    }
    const file = resolveFile(root, urlPath);
    if (!file) {
      res.writeHead(403).end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not built yet: run `npm run build`, or use `npm run dev`.');
        return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' }).end(data);
    });
  };
}
