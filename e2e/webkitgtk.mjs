// Prueba en WebKitGTK (mismo motor que Safari) desde Linux, sin dependencias.
// Requiere: apt install webkit2gtk-driver xvfb. Uso: npm run build && npm run webkitgtk
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import assert from 'node:assert/strict';

const MINI = ['/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', '/usr/lib/aarch64-linux-gnu/webkit2gtk-4.1/MiniBrowser'].find(existsSync);
assert(MINI, 'Falta MiniBrowser: instala webkit2gtk-driver');
const PUERTO = 4181;
const APP = `http://localhost:${PUERTO}/misgastos/`;
const procesos = [];
const lanzar = (cmd, args, env = {}) => {
  const p = spawn(cmd, args, { stdio: 'ignore', env: { ...process.env, ...env } });
  procesos.push(p);
  return p;
};

lanzar('Xvfb', [':97', '-screen', '0', '900x1000x24']);
const servidor = lanzar('node', ['e2e/servidor.mjs'], { PUERTO: String(PUERTO) });
lanzar('WebKitWebDriver', ['--port=4455'], { DISPLAY: ':97', WEBKIT_DISABLE_COMPOSITING_MODE: '1', no_proxy: '*', NO_PROXY: '*', HTTPS_PROXY: '', https_proxy: '' });

let sesion = '';
async function wd(metodo, ruta, cuerpo) {
  const r = await fetch(`http://127.0.0.1:4455${sesion}${ruta}`, { method: metodo, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const { value } = await r.json();
  if (value?.error) throw new Error(`${value.error}: ${value.message}`);
  return value;
}
async function hasta(f, que, ms = 8000) {
  const fin = Date.now() + ms;
  let ultimo;
  while (Date.now() < fin) {
    try { const v = await f(); if (v) return v; } catch (e) { ultimo = e; }
    await esperar(80);
  }
  throw new Error(`No ocurrió: ${que}. ${ultimo ?? ''}`);
}
const js = (script, ...args) => wd('POST', '/execute/sync', { script, args });
const texto = () => js('return document.body.innerText');
const ve = (t) => hasta(async () => (await texto()).includes(t), `ver "${t}"`);
const elemento = (xpath) => hasta(async () => Object.values(await wd('POST', '/element', { using: 'xpath', value: xpath }))[0], xpath);
const tocar = async (nombre) => {
  const id = await elemento(`//*[self::button or self::a][@aria-label="${nombre}" or normalize-space(.)="${nombre}"]`);
  await wd('POST', `/element/${id}/click`, {});
};
const escribir = async (etiqueta, valor) => {
  const id = await elemento(`//input[@id=//label[normalize-space(.)="${etiqueta}"]/@for]`);
  await wd('POST', `/element/${id}/value`, { text: valor });
};
const foto = async (n) => writeFile(`capturas/webkit-${n}.png`, Buffer.from(await wd('GET', '/screenshot'), 'base64'));
const paso = async (nombre, f) => { await f(); console.log(`  ✓ ${nombre}`); };

let codigo = 0;
try {
  await mkdir('capturas', { recursive: true });
  const abierta = await hasta(() => wd('POST', '/session', {
    capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: MINI, args: ['--automation'] } } },
  }), 'abrir WebKit', 15000);
  sesion = `/session/${abierta.sessionId}`;
  console.log(`WebKitGTK ${abierta.capabilities.browserVersion}`);
  await wd('POST', '/window/rect', { width: 430, height: 900 });
  await wd('POST', '/url', { url: APP });

  await paso('abre y crea los datos iniciales', () => ve('Aún no hay movimientos'));
  await paso('registra un gasto con el teclado propio', async () => {
    await tocar('Registrar movimiento');
    for (const t of ['5', '0', '000']) await tocar(t);
    await foto('registrar');
    await escribir('Dónde o a quién', 'Tienda Ficticia');
    await tocar('Mercado');
    await tocar('Guardar gasto');
    await ve('Gasto guardado.');
    await ve('$50.000');
  });
  await foto('inicio');
  await paso('conserva los datos al recargar', async () => {
    await wd('POST', '/refresh', {});
    await ve('Tienda Ficticia');
  });
  await paso('crea una cuenta en una hoja inferior', async () => {
    await js("location.hash = '#/cuentas'");
    await tocar('Agregar cuenta');
    await tocar('T. crédito');
    await escribir('Nombre', 'Tarjeta Ejemplo');
    await escribir('Deuda al empezar', '200000');
    await foto('cuenta');
    await tocar('Crear cuenta');
    await ve('Debes');
    await ve('$200.000');
  });
  await paso('importa el archivo de Atajos y clasifica un SMS', async () => {
    const fecha = new Date().toISOString();
    const archivo = resolve('capturas/movimientos-ficticios.txt');
    await writeFile(archivo, [
      { v: '1', tipo: 'sms', id: 'wk-1', fecha, texto: 'Banco Ficticio: Recibiste $200.000 de "Ñoño Prueba" en tu cuenta 12345678901' },
      { v: '1', tipo: 'sms', id: 'wk-2', fecha, texto: 'Banco Ficticio: 123456 es tu código de verificación' },
    ].map((l) => JSON.stringify(l)).join('\n'));
    await js("location.hash = '#/pendientes'");
    const id = await elemento('//main[.//h1[.="Por clasificar"]]//input[@aria-label="Archivo de movimientos"]');
    await wd('POST', `/element/${id}/value`, { text: archivo });
    await ve('Código o aprobación');
    await foto('importar');
    await tocar('Continuar');
    await ve('Recibiste $200.000 de Ñoño Prueba. ¿A qué ingreso corresponde?');
    await js("location.hash = '#/pendiente/wk-1'");
    await ve('Ver mensaje');
    assert(!(await js('return document.body.innerHTML')).includes('12345678901'), 'el número de cuenta debe quedar oculto');
    await tocar('Ventas');
    const cuenta = await elemento('//select[@id=//label[normalize-space(.)="Cuenta"]/@for]/option[starts-with(., "Efectivo")]');
    await wd('POST', `/element/${cuenta}/click`, {});
    await foto('clasificar');
    await tocar('Guardar ingreso');
    await ve('No queda nada por clasificar.');
  });
  await paso('pone un presupuesto, agrega un recurrente y muestra estadísticas', async () => {
    await js("location.hash = '#/presupuesto'");
    await tocar('Poner presupuesto general');
    await escribir('Quiero gastar', '80000');
    await tocar('Guardar presupuesto');
    await ve('Gastaste $50.000 de $80.000');
    await foto('presupuesto');
    await js("location.hash = '#/recurrentes'");
    await tocar('Agregar recurrente');
    await escribir('Nombre', 'Internet Ficticio');
    await escribir('Monto', '90000');
    const servicios = await elemento('//select[@id=//label[normalize-space(.)="Categoría"]/@for]/option[.="Servicios"]');
    await wd('POST', `/element/${servicios}/click`, {});
    await foto('recurrente');
    await tocar('Guardar recurrente');
    await ve('Cada mes');
    await js("location.hash = '#/estadisticas'");
    await ve('$140.000');
    await ve('Fijos $90.000');
    await foto('estadisticas');
  });
  await paso('prepara una copia cifrada', async () => {
    await js("location.hash = '#/copias'");
    const id = await elemento('//input[@role="switch"]');
    await wd('POST', `/element/${id}/click`, {});
    await escribir('Contraseña', 'clave ficticia');
    await escribir('Repetir', 'clave ficticia');
    await foto('copias');
    await tocar('Preparar copia');
    await ve('Tu copia está lista');
    await ve('-cifrada.json');
    await tocar('Cerrar');
  });
  await paso('funciona con el servidor apagado', async () => {
    await hasta(() => js('return !!navigator.serviceWorker.controller'), 'service worker activo');
    servidor.kill();
    await hasta(() => fetch(APP).then(() => false, () => true), 'servidor apagado');
    await js("location.hash = '#/'");
    await wd('POST', '/refresh', {});
    await ve('Tienda Ficticia');
    await ve('$50.000');
  });
} catch (e) {
  codigo = 1;
  console.error('  ✘', e.message);
  if (sesion) { await foto('fallo').catch(() => {}); console.error((await texto().catch(() => '')).slice(0, 600)); }
} finally {
  if (sesion) await wd('DELETE', '').catch(() => {});
  procesos.forEach((p) => p.kill());
}
process.exit(codigo);
