// Dibuja los iconos de la app y los guarda como PNG. Uso: npm run iconos
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const dientes = Array.from({ length: 6 }, (_, i) => `L${310 - i * 36 - 18} 372 L${310 - i * 36 - 36} 390`).join(' ');
/** Un tiquete con el signo de pesos: azul tinta sobre amarillo. `escala` deja aire para el recorte circular. */
const dibujo = (escala) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%">
  <rect width="512" height="512" fill="#ffc531"/>
  <g transform="translate(256 256) scale(${escala}) translate(-256 -239)">
    <g transform="rotate(-6 256 256) translate(54 0)">
      <path d="M94 104 Q94 88 110 88 L294 88 Q310 88 310 104 L310 390 ${dientes} Z" fill="#fff"/>
      <g fill="none" stroke="#1f3f99" stroke-linecap="round">
        <path d="M240 168 C228 148 164 146 164 182 C164 220 242 204 242 244 C242 282 172 280 160 256" stroke-width="22"/>
        <path d="M202 134 V292" stroke-width="16"/>
        <path d="M136 330 H268" stroke-width="16" stroke-dasharray="1 26"/>
      </g>
    </g>
  </g>
</svg>`;

await mkdir('public/iconos', { recursive: true });
const navegador = await chromium.launch();
for (const [nombre, lado, escala] of [
  ['apple-touch-icon', 180, 1.18], ['icono-192', 192, 1.18], ['icono-512', 512, 1.18], ['icono-adaptable-512', 512, 0.95],
]) {
  const pagina = await navegador.newPage({ viewport: { width: lado, height: lado } });
  await pagina.setContent(`<style>body{margin:0;height:100vh}svg{display:block}</style>${dibujo(escala)}`);
  await pagina.screenshot({ path: `public/iconos/${nombre}.png` });
  await pagina.close();
}
await navegador.close();
