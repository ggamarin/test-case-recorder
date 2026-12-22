import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const demo = new URL('./demo/', import.meta.url).pathname;

export async function serveDemo(port) {
  const server = createServer(async (req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    const file = { '/': 'index.html', '/catalog': 'shop.html' }[p] || (p.startsWith('/profile.html') && 'profile.html') || path.basename(p);
    const body = await readFile(demo + file).catch(() => null);
    res.writeHead(body ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(body);
  });
  await new Promise((r) => server.listen(port, r));
  return server;
}
