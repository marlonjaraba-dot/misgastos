// Servidor de prueba: imita GitHub Pages sirviendo la app en una subcarpeta.
// Cada carpeta /app-xxx/ puede cambiar de versión con POST /__version?app=app-xxx&carpeta=dist-nueva
// Con carpeta=caida deja de responder, como si no hubiera conexión.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
const versiones = new Map();

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__version') {
    versiones.set(url.searchParams.get('app'), url.searchParams.get('carpeta'));
    return res.end('ok');
  }
  const [, app, ...resto] = url.pathname.split('/');
  if (versiones.get(app) === 'caida') return req.socket.destroy();
  const ruta = normalize(resto.join('/') || 'index.html');
  if (ruta.startsWith('..')) return res.writeHead(400).end();
  try {
    const cuerpo = await readFile(join(versiones.get(app) ?? 'dist', ruta));
    res.writeHead(200, { 'Content-Type': TIPOS[extname(ruta)] ?? 'application/octet-stream', 'Cache-Control': 'max-age=600' });
    res.end(cuerpo);
  } catch {
    res.writeHead(404).end('No existe');
  }
}).listen(Number(process.env.PUERTO ?? 4179), () => console.log('listo'));
