import { expect, test, type Page } from '@playwright/test';
import { cargar, entrar, guardar, registrarGasto, tiquete } from './ayudas';
import { hoy, sumarDias } from '../src/dominio/fechas';
import { copiaConHistoria } from './ficticio';

const abrir = (page: Page, ruta: string) => page.goto(`/misgastos/#/${ruta}`);
const avanzarA = async (page: Page, fecha: string) => { await page.clock.setFixedTime(new Date(`${fecha}T09:00:00-05:00`)); await page.reload(); };

test('presupuesto: ponerlo, ver cuánto queda, avisos al 50, 80 y 100 % y gastos fijos', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-10T09:00:00-05:00'));
  await entrar(page);
  await registrarGasto(page, ['4', '0', '000'], 'Tienda Ficticia', 'Mercado');
  await page.getByRole('link', { name: /Pon un límite/ }).click();
  await page.getByRole('button', { name: 'Poner presupuesto general' }).click();
  await page.getByRole('button', { name: 'Guardar presupuesto' }).click();
  await expect(page.getByText('Escribe un monto mayor que cero.')).toBeVisible();
  await page.getByLabel('Quiero gastar').fill('100000');
  await page.getByRole('button', { name: 'Guardar presupuesto' }).click();
  await expect(page.getByText('Gastaste $40.000 de $100.000')).toBeVisible();
  await page.getByText('Presupuesto guardado.').click();

  // Una categoría aparte, por semana.
  await page.getByRole('button', { name: 'Agregar categoría' }).click();
  await page.getByLabel('Categoría', { exact: true }).selectOption('Comidas');
  await page.getByRole('button', { name: 'Cada semana' }).click();
  await page.getByLabel('Quiero gastar').fill('20000');
  await page.getByRole('button', { name: 'Guardar presupuesto' }).click();
  await expect(page.getByText('Quedan $20.000 de $20.000 esta semana')).toBeVisible();

  await abrir(page, '');
  const gastar = async (miles: string[], donde: string, categoria: string, aviso: string) => {
    await page.getByRole('link', { name: 'Registrar movimiento' }).click();
    for (const t of [...miles, '000']) await page.getByRole('button', { name: t, exact: true }).click();
    await page.getByLabel('Dónde o a quién').fill(donde);
    await page.getByRole('group', { name: 'Categoría' }).getByRole('button', { name: categoria }).click();
    await page.getByRole('button', { name: 'Guardar gasto' }).click();
    await expect(page.getByRole('status')).toContainText(aviso);
  };
  await gastar(['1', '5'], 'Tienda Dos', 'Mercado', 'Gasto guardado. Ya usaste el 55 % del presupuesto del mes.');
  await gastar(['2', '6'], 'Fogón Ficticio', 'Comidas', 'Te pasaste por $6.000 del presupuesto de Comidas.');
  // En Inicio va una sola barra; el detalle se abre al tocarla.
  const barra = page.getByRole('region', { name: 'Presupuesto' }).getByRole('button');
  await expect(barra).toContainText('1 de 1 ítem ejecutado · 1 se pasó');
  await expect(barra).toContainText('Quedan $19.000');
  await expect(page.getByRole('link', { name: /Comidas.*Te pasaste/ })).toHaveCount(0);
  await barra.click();
  await expect(barra).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText(/Gastaste \$81\.000 de \$100\.000\. Puedes gastar .* por día hasta el 30 de abr\./)).toBeVisible();
  await expect(page.getByRole('link', { name: /Comidas.*Te pasaste.*\$6\.000 de más, de \$20\.000 esta semana/ })).toBeVisible();
  await page.getByRole('link', { name: /Comidas.*Te pasaste/ }).click();
  await expect(page.getByText('Fogón Ficticio')).toBeVisible();
  await expect(page.getByText('Tienda Dos')).toHaveCount(0);
  await page.goBack();
  // Al volver sigue abierto.
  await expect(barra).toHaveAttribute('aria-expanded', 'true');
  await gastar(['2', '0'], 'Tienda Tres', 'Mercado', 'Te pasaste por $1.000 del presupuesto del mes.');

  // Al marcarlo como fijo sigue en el total del mes, pero ya no descuenta.
  await page.getByRole('link', { name: /Tienda Tres/ }).click();
  await page.getByRole('button', { name: 'Gasto fijo, nota, comisión o 4x1000' }).click();
  await page.getByRole('switch', { name: /Gasto fijo/ }).check();
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(tiquete(page)).toContainText('$101.000');
  await expect(barra).toContainText('Quedan $19.000');

  // El mes puede empezar el día de pago: el 10 de abril aún es el mes que empezó el 15 de marzo.
  await abrir(page, 'presupuesto');
  await expect(page.getByText('Aparte van $20.000 en gastos fijos')).toBeVisible();
  await page.getByLabel('Empieza el').selectOption('Día 15');
  await expect(page.getByText('Este va del 15 de mar al 14 de abr.')).toBeVisible();
  await avanzarA(page, '2026-04-15');
  await expect(page.getByText('Gastaste $0 de $100.000')).toBeVisible();
});

test('se puede crear una categoría desde la lista de un presupuesto, un recurrente o un gasto dividido', async ({ page }) => {
  await entrar(page);
  const nueva = page.getByRole('dialog', { name: /Nueva categoría de/ });
  const crear = async (nombre: string) => {
    await nueva.getByLabel('Nombre').fill(nombre);
    await nueva.getByRole('button', { name: 'Crear categoría' }).click();
    await expect(nueva).toHaveCount(0);
  };
  await abrir(page, 'presupuesto');
  await page.getByRole('button', { name: 'Agregar categoría' }).click();
  const lista = page.getByLabel('Categoría', { exact: true });
  // Cerrar sin crear deja la lista como estaba.
  await lista.selectOption('+ Crear categoría');
  await nueva.getByRole('button', { name: 'Cerrar' }).click();
  await expect(lista).toHaveValue('');
  await page.getByLabel('Quiero gastar').fill('50000');
  await lista.selectOption('+ Crear categoría');
  if (process.env.CAPTURAS) for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `capturas/37-crear-en-lista-${colorScheme}.png` });
  }
  await crear('Mascotas');
  await expect(lista.locator('option:checked')).toHaveText('Mascotas');
  await expect(page.getByLabel('Quiero gastar')).toHaveValue(/50\.000/);
  await page.getByRole('button', { name: 'Guardar presupuesto' }).click();
  await expect(page.getByRole('button', { name: /Mascotas/ })).toContainText('Quedan $50.000 de $50.000');

  await abrir(page, 'recurrentes');
  await page.getByRole('button', { name: 'Agregar recurrente' }).click();
  await page.getByRole('button', { name: 'Ingreso', exact: true }).click();
  await lista.selectOption('+ Crear categoría');
  await expect(nueva).toHaveAccessibleName('Nueva categoría de ingreso');
  await crear('Clases');
  await expect(lista.locator('option:checked')).toHaveText('Clases');

  await abrir(page, 'nuevo');
  for (const t of ['9', '000', 'Listo']) await page.getByRole('button', { name: t, exact: true }).click();
  await page.getByRole('button', { name: 'Dividir en varias categorías' }).click();
  await page.getByLabel('Parte 2').selectOption('+ Crear categoría');
  await crear('Regalos');
  await expect(page.getByLabel('Parte 2').locator('option:checked')).toHaveText('Regalos');
  await expect(page.getByLabel('Parte 1').locator('option:checked')).toHaveText('Elegir');
});

test('recurrente: se registra solo en su fecha, una vez, y se puede eliminar sin que vuelva', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-10T09:00:00-05:00'));
  await entrar(page);
  await registrarGasto(page, ['8', '0', '000'], 'Internet Ficticio', 'Servicios');
  await page.getByRole('link', { name: /Internet Ficticio/ }).click();
  await page.getByRole('button', { name: 'Volverlo recurrente' }).click();
  const hoja = page.getByRole('dialog');
  await expect(hoja.getByLabel('Nombre')).toHaveValue('Internet Ficticio');
  await expect(hoja.getByLabel('Próxima fecha')).toHaveValue('2026-05-10');
  await hoja.getByRole('button', { name: 'Guardar recurrente' }).click();
  await expect(page.getByRole('button', { name: /Internet Ficticio.*Cada mes/ })).toBeVisible();

  await abrir(page, '');
  await avanzarA(page, '2026-05-09');
  await expect(page.getByText('Toca mañana')).toBeVisible();
  await expect(tiquete(page)).toContainText('$0');
  await avanzarA(page, '2026-05-10');
  await expect(page.getByRole('status')).toContainText('Se registró Internet Ficticio: $80.000.');
  await expect(tiquete(page)).toContainText('$80.000');
  for (let i = 0; i < 2; i++) await avanzarA(page, '2026-05-10');
  await expect(tiquete(page)).toContainText('$80.000');
  await abrir(page, 'movimientos');
  await expect(page.getByRole('link', { name: /Internet Ficticio/ })).toHaveCount(2);

  await page.getByRole('link', { name: /Internet Ficticio/ }).first().click();
  await expect(page.getByText('Es de tu recurrente')).toBeVisible();
  await page.getByRole('button', { name: 'Eliminar movimiento' }).click();
  await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('eliminado');
  await avanzarA(page, '2026-05-11');
  await abrir(page, 'movimientos');
  await expect(page.getByRole('link', { name: /Internet Ficticio/ })).toHaveCount(1);
});

test('recurrente que pregunta: registrar con otro monto, omitir, pausar y no duplicar lo ya registrado', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-10T09:00:00-05:00'));
  await page.goto('/misgastos/#/recurrentes');
  await page.getByRole('button', { name: 'Agregar recurrente' }).click();
  await page.getByRole('button', { name: 'Guardar recurrente' }).click();
  await expect(page.getByText('Escribe un monto mayor que cero.')).toBeVisible();
  await page.getByLabel('Nombre').fill('Energía Ficticia');
  await page.getByLabel('Monto').fill('90000');
  await page.getByLabel('Categoría').selectOption('Servicios');
  await page.getByRole('switch', { name: /Registrarlo solo/ }).uncheck();
  await page.getByRole('button', { name: 'Guardar recurrente' }).click();

  const tarjeta = page.getByRole('region', { name: 'Recurrente por confirmar: Energía Ficticia' });
  await expect(tarjeta).toContainText('$90.000, toca hoy.');
  await tarjeta.getByRole('button', { name: 'Otro monto' }).click();
  await page.getByRole('button', { name: /^Monto/ }).click();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Borrar' }).click();
  for (const t of ['7', '000']) await page.getByRole('button', { name: t, exact: true }).click();
  await guardar(page, 'Guardar gasto');
  await expect(tarjeta).toBeHidden();
  await abrir(page, 'recurrentes');
  await expect(page.getByRole('button', { name: /Energía Ficticia.*10 de may/ })).toContainText('$90.000');

  // En mayo se omite; en junio ya estaba anotado a mano.
  await avanzarA(page, '2026-05-12');
  await expect(tarjeta).toContainText('tocaba el 10 de may');
  await tarjeta.getByRole('button', { name: 'Esta vez no' }).click();
  await expect(tarjeta).toBeHidden();
  await avanzarA(page, '2026-06-09');
  await registrarGasto(page, ['8', '8', '000'], 'energia ficticia', 'Servicios');
  await abrir(page, '');
  await avanzarA(page, '2026-06-10');
  await expect(tarjeta).toContainText('¿Ya registraste Energía Ficticia?');
  await tarjeta.getByRole('button', { name: 'Sí, es ese' }).click();
  await expect(tarjeta).toBeHidden();
  await expect(tiquete(page)).toContainText('$88.000');

  await abrir(page, 'recurrentes');
  await page.getByRole('button', { name: /Energía Ficticia/ }).click();
  await page.getByRole('button', { name: 'Pausar' }).click();
  await expect(page.getByRole('heading', { name: 'En pausa' })).toBeVisible();
  await avanzarA(page, '2026-09-20');
  await expect(tarjeta).toBeHidden();
  await page.getByRole('button', { name: /Energía Ficticia/ }).click();
  await page.getByRole('button', { name: 'Reanudar' }).click();
  await expect(page.getByRole('button', { name: /Energía Ficticia.*10 de oct/ })).toBeVisible();
});

test('estadísticas: cambiar de mes, agrupar y abrir el detalle sin perder dónde estabas', async ({ page }) => {
  await cargar(page, 'misgastos', copiaConHistoria());
  await abrir(page, '');
  await page.getByRole('button', { name: 'Más opciones' }).click();
  await page.getByRole('link', { name: /^Estadísticas/ }).click();
  const total = page.locator('.mes-total');
  const esteMes = await total.innerText();
  await page.getByRole('button', { name: 'Mes anterior' }).click();
  await expect(total).not.toHaveText(esteMes);
  // Dos meses atrás solo hay historia: los primeros días del mes, lo reciente cae en el anterior.
  await page.getByRole('button', { name: 'Mes anterior' }).click();
  await expect(page.locator('.mes-cambio')).toContainText(/(más|menos) que en/);
  const deCategoria = page.getByRole('link', { name: /^Vivienda/ });
  await expect(deCategoria).toContainText('$1.100.000');
  await page.getByRole('button', { name: 'Comercio' }).click();
  await page.getByRole('link', { name: /^Supermercado Ficticio/ }).click();
  await expect(page.getByText('1 movimiento ·')).toBeVisible();
  await page.getByRole('link', { name: /Supermercado Ficticio/ }).click();
  await page.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(page.getByText('1 movimiento ·')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Comercio' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Mes siguiente' })).toBeEnabled();
  // Los filtros que abre una estadística no se quedan pegados en la pestaña.
  await page.getByRole('link', { name: 'Movimientos', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Quitar filtros' })).toBeHidden();
});

test('hallazgos: dice en qué se va el dinero y cada uno abre sus movimientos', async ({ page }) => {
  await cargar(page, 'misgastos', copiaConHistoria());
  await page.goto('/misgastos/#/estadisticas');
  await page.getByRole('link', { name: /Ver \d+ hallazgos/ }).click();
  await expect(page.locator('h1')).toHaveText('Hallazgos');
  await expect(page.getByText(/^Promedios de 5 meses completos/)).toBeVisible();
  const uno = (texto: string | RegExp) => page.locator('.hallazgo').filter({ hasText: texto });
  // Una de este mes fue hace cinco días: si el mes acaba de empezar, es del anterior.
  const compras = sumarDias(hoy(), -5).slice(0, 7) === hoy().slice(0, 7) ? 5 : 6;
  await expect(uno(/Vivienda es el \d+\s%/)).toBeVisible();
  await expect(uno('Donde más compras es Supermercado Ficticio')).toContainText(`${compras} compras`);
  await expect(uno(/Si bajas Mercado un 10\s%/)).toBeVisible();
  await uno('Donde más compras').getByRole('link', { name: 'Ver' }).click();
  await expect(page.locator('main')).toContainText('Supermercado Ficticio');
  await expect(page.locator('main')).not.toContainText('Arriendo');
});

test('hallazgos sin datos invita a subir extractos', async ({ page }) => {
  await page.goto('/misgastos/#/hallazgos');
  await page.getByRole('link', { name: 'Subir extractos' }).click();
  await expect(page.locator('h1')).toHaveText('Extractos');
});
