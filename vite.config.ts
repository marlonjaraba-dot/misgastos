import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const VERSION = process.env.VERSION_APP ?? (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;

const listar = (carpeta: string): string[] =>
  readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(carpeta, e.name);
    return e.isDirectory() ? listar(ruta) : [ruta];
  });

/** Escribe sw.js con la lista de archivos y una huella que cambia si cambia cualquiera. */
function servicioSinConexion(): Plugin {
  let salida = 'dist';
  return {
    name: 'misgastos-sw',
    apply: 'build',
    configResolved: (c) => { salida = resolve(c.root, c.build.outDir); },
    writeBundle: {
      order: 'post',
      async handler() {
        const { writeFileSync } = await import('node:fs');
        const huella = createHash('sha256');
        const rutas = listar(salida).filter((r) => !r.endsWith('sw.js')).sort().map((r) => {
          const nombre = relative(salida, r).split(sep).join('/');
          huella.update(nombre).update(readFileSync(r));
          return nombre === 'index.html' ? './' : `./${nombre}`;
        });
        const codigo = readFileSync('src/pwa/sw.js', 'utf8');
        huella.update(codigo);
        writeFileSync(join(salida, 'sw.js'), codigo
          .replace('self.__ARCHIVOS__', JSON.stringify(rutas))
          .replace('__HUELLA__', huella.digest('hex').slice(0, 12)));
      },
    },
  };
}

/** El navegador bloquea cualquier conexión a otro dominio, aunque el código la intentara. */
function politicaDeSeguridad(): Plugin {
  const csp = [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' data: blob:",
    "connect-src 'self'", "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'",
  ].join('; ');
  return {
    name: 'misgastos-csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }],
  };
}

export default defineConfig({
  // Rutas relativas: funciona en usuario.github.io/<cualquier-nombre>/ sin cambiar nada.
  base: './',
  define: { __VERSION__: JSON.stringify(VERSION) },
  build: { target: 'safari16.4', assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  plugins: [servicioSinConexion(), politicaDeSeguridad()],
  test: { include: ['pruebas/**/*.test.ts'], environment: 'node', env: { TZ: 'Asia/Tokyo' } },
});
