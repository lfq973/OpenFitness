// Dependency-free, loopback-only server. No endpoints for user data.
'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '../web');
const types = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
};
function serve(port = 0) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, 'http://localhost');
        const key = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
        const file = await fs.realpath(path.resolve(root, key));
        const type = types[path.extname(file)];
        if (req.method !== 'GET' || !file.startsWith(root + path.sep) || !type) throw Error();
        const body = await fs.readFile(file);
        res.writeHead(200, {
          'Content-Type': type,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end();
      }
    });
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () =>
      resolve({ server, url: 'http://127.0.0.1:' + server.address().port + '/' })
    );
  });
}
if (require.main === module)
  serve(Number(process.argv[2] || 8740)).then(({ url }) => console.log('OpenFitness  ' + url));
module.exports = serve;
