import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { hoy } from '../src/dominio/fechas';
import { topeExento } from '../src/dominio/gmf';
import { formatearPesos } from '../src/dominio/montos';
import { cargar, elegirArchivo, entrar, guardar, marcar, registrarGasto, saltarGuia, tiquete } from './ayudas';
import { archivoFicticio, copiaConHistoria, copiaFicticia } from './ficticio';

test('exportar un extracto a Excel en las fechas y la cuenta elegidas', async ({ page }) => {
  await cargar(page, copiaFicticia());
  await page.goto('/misgastos/#/');
  await page.getByRole('button', { name: 'Más opciones' }).click();
  if (process.env.CAPTURAS) { await page.waitForTimeout(400); await page.screenshot({ path: 'capturas/69-mas-del-resumen.png' }); }
  await page.getByRole('dialog').getByRole('link', { name: /Exportar a Excel/ }).click();
  await expect(page.getByText(/^\d+ movimientos?$/)).toBeVisible();
  await expect(page.getByText(/^Ingresos \$/)).toBeVisible();
  await page.getByLabel('Período').selectOption('Todo');
  const crear = page.getByRole('button', { name: 'Crear Excel' });
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/70-exportar.png' });
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  // Fechas al revés: lo dice y no deja crear el archivo.
  const hasta = await page.getByLabel('Hasta').inputValue();
  await page.getByLabel('Desde').fill(hasta);
  await expect(page.getByLabel('Período')).toHaveValue('otro');
  await page.getByLabel('Hasta').fill('2020-01-01');
  await expect(page.getByText('Debe ser igual o posterior a la primera fecha.')).toBeVisible();
  await expect(crear).toBeDisabled();
  await page.getByLabel('Desde').fill('2020-01-01');
  await expect(page.getByText('No hay movimientos en estas fechas.')).toBeVisible();
  await expect(crear).toBeDisabled();

  await page.getByLabel('Hasta').fill(hasta);
  await crear.click();
  await expect(page.getByRole('heading', { name: 'Tu Excel está listo' })).toBeVisible();
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar archivo' }).click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toBe(`extracto-2020-01-01-a-${hasta}.xlsx`);
  const bytes = await readFile(await archivo.path());
  expect(bytes.subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004');
  if (process.env.EXCEL) await archivo.saveAs(process.env.EXCEL);

  // De una sola cuenta: el nombre lo dice.
  await page.keyboard.press('Escape');
  await page.getByLabel('Cuenta').selectOption('Nequi');
  await crear.click();
  const otra = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar archivo' }).click();
  expect((await otra).suggestedFilename()).toBe(`extracto-nequi-2020-01-01-a-${hasta}.xlsx`);
});

test('registrar, editar, eliminar y deshacer', async ({ page }) => {
  await entrar(page);
  await registrarGasto(page, ['5', '0', '000'], 'Tienda Ficticia', 'Mercado');
  await expect(tiquete(page)).toContainText('$50.000');
  await expect(page.getByRole('link', { name: 'Efectivo −$50.000', exact: true })).toBeVisible();

  await page.getByRole('link', { name: /Tienda Ficticia/ }).click();
  await page.getByRole('button', { name: /^Monto/ }).click();
  await page.getByRole('button', { name: 'Borrar' }).click();
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(tiquete(page)).toContainText('$5.000');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(tiquete(page)).toContainText('$50.000');

  await page.getByRole('link', { name: /Tienda Ficticia/ }).click();
  await page.getByRole('button', { name: 'Eliminar movimiento' }).click();
  await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(page.getByText('Aún no hay movimientos')).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.getByRole('link', { name: /Tienda Ficticia/ })).toBeVisible();
  await page.reload();
  await expect(tiquete(page)).toContainText('$50.000');
});

test('valida antes de guardar y sugiere la categoría sin imponerla', async ({ page }) => {
  await page.goto('/misgastos/#/nuevo');
  await page.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(page.getByText('Escribe un monto mayor que cero.')).toBeVisible();
  await expect(page.getByText('Elige una categoría.')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await saltarGuia(page);

  await registrarGasto(page, ['8', '000'], 'Café Ficticio', 'Comidas');
  await page.getByRole('link', { name: 'Registrar movimiento' }).click();
  await page.getByLabel('Dónde o a quién').fill('cafe ficticio');
  const comidas = page.getByRole('group', { name: 'Categoría' }).getByRole('button', { name: 'Comidas' });
  await expect(comidas).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: /¿Comidas\?/ }).click();
  await expect(comidas).toHaveAttribute('aria-pressed', 'true');
});

test('cuentas, tarjeta con cuotas, pago, comisión y devolución', async ({ page }) => {
  await page.goto('/misgastos/#/cuentas');
  for (const [tipo, nombre, campo, monto] of [
    ['Banco', 'Banco Ficticio', 'Saldo al empezar', '1000000'], ['T. crédito', 'Tarjeta Ejemplo', 'Deuda al empezar', '200000'],
  ] as const) {
    await page.getByRole('button', { name: 'Agregar cuenta' }).click();
    await page.getByRole('button', { name: tipo, exact: true }).click();
    await page.getByLabel('Nombre').fill(nombre);
    await page.getByLabel(campo).fill(monto);
    if (tipo === 'T. crédito') await page.getByLabel('Cupo total').fill('2000000');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  }
  // La tarjeta queda en su propio apartado, con lo que debes y lo que queda del cupo.
  const tarjeta = page.getByRole('link', { name: /^Tarjeta Ejemplo/ });
  await expect(tarjeta).toContainText('Debes$200.000');
  await expect(tarjeta).toContainText('Cupo disponible $1.800.000 de $2.000.000');
  await expect(page.getByRole('link', { name: /^Banco Ficticio/ })).toHaveCount(0);

  // Compra a 12 cuotas: cuenta completa hoy.
  await page.getByRole('link', { name: 'Registrar movimiento' }).click();
  await marcar(page, ['6', '0', '0', '000']);
  await page.getByRole('group', { name: 'Categoría' }).getByRole('button', { name: 'Salud' }).click();
  await page.getByLabel('Cuenta', { exact: true }).selectOption({ label: 'Tarjeta Ejemplo (−$200.000)' });
  await page.getByLabel('Cuotas').fill('12');
  await guardar(page, 'Guardar gasto');
  await page.getByRole('link', { name: 'Inicio' }).click();
  // No salió de tus cuentas: está en la tarjeta.
  await expect(tiquete(page)).toContainText('Llevas gastado$0');
  await expect(tiquete(page)).toContainText('En tus cuentas$1.000.000');
  await expect(tarjeta).toContainText('Debes$800.000');
  await expect(tarjeta).toContainText('Compras del mes$600.000');


  // Pago de la tarjeta con comisión: sale de la cuenta, así que es gasto.
  await tarjeta.click();
  await page.getByRole('link', { name: 'Registrar un pago' }).click();
  await marcar(page, ['3', '0', '0', '000']);
  await expect(page.getByLabel('Sale de').locator('option:checked')).toHaveText('Banco Ficticio ($1.000.000)');
  await expect(page.getByLabel('Entra a').locator('option:checked')).toHaveText('Tarjeta Ejemplo (−$800.000)');
  await expect(page.getByText('Pago de tarjeta. Cuenta en tus gastos')).toBeVisible();
  await expect(page.getByText('Más el 4x1000: $1.200')).toBeVisible();
  await page.getByRole('button', { name: 'Agregar nota, comisión o 4x1000' }).click();
  await page.getByLabel('Comisión').fill('2500');
  await guardar(page, 'Guardar transferencia');
  // En la tarjeta entra; se puede ver solo lo comprado o solo lo pagado.
  await expect(page.locator('.saldo')).toContainText('Debes$500.000');
  const pago = page.getByRole('link', { name: /^Pago desde Banco Ficticio/ });
  await expect(pago).toContainText('+$300.000');
  await page.getByRole('button', { name: 'Compras', exact: true }).click();
  await expect(pago).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Salud/ })).toBeVisible();
  await page.getByRole('button', { name: 'Pagos', exact: true }).click();
  await expect(pago).toBeVisible();
  await expect(page.getByRole('link', { name: /^Salud/ })).toHaveCount(0);
  // En la cuenta sale en negativo y dice cuál tarjeta se pagó.
  await page.getByRole('link', { name: 'Inicio' }).click();
  await expect(tiquete(page)).toContainText('Llevas gastado$303.700');
  await expect(tiquete(page)).toContainText('Gastos−$303.700');
  await expect(page.getByRole('link', { name: /^Pago de Tarjeta Ejemplo/ })).toContainText('−$300.000');
  // Las estadísticas suman lo mismo que Inicio, y en qué compraste está en Tarjeta.
  await page.getByRole('button', { name: 'Más opciones' }).click();
  await page.getByRole('link', { name: /^Estadísticas/ }).click();
  await expect(page.locator('.mes-total')).toHaveText('$303.700');
  await expect(page.getByRole('link', { name: /^Pago de tarjeta/ })).toContainText('$300.000');
  await page.getByRole('button', { name: 'Tarjeta', exact: true }).click();
  await expect(page.locator('.mes-total')).toHaveText('$600.000');
  await page.getByRole('link', { name: /^Salud/ }).click();
  await expect(page.getByText('1 movimiento · Compras con tarjeta $600.000')).toBeVisible();
  await page.getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByRole('link', { name: /Banco Ficticio \$696\.300/ })).toBeVisible();

  // Me devuelven parte de la compra.
  await page.getByRole('link', { name: /Salud.*Tarjeta Ejemplo/ }).click();
  await page.getByRole('button', { name: 'Registrar devolución' }).click();
  await marcar(page, ['7', '0', '0', '000']);
  await page.getByRole('button', { name: 'Guardar devolución' }).click();
  await expect(page.getByText('De ese gasto quedan $600.000 por devolver.')).toBeVisible();
  await page.getByRole('button', { name: 'Borrar' }).click();
  await guardar(page, 'Guardar devolución');
  await expect(page.getByText('Devolución guardada.')).toBeVisible();
  await page.goto('/misgastos/#/');
  // La devolución baja lo comprado con la tarjeta, no lo que salió de la cuenta.
  await expect(tarjeta).toContainText('Debes$430.000');
  await expect(tiquete(page)).toContainText('Llevas gastado$303.700');
  await expect(tiquete(page)).toContainText('Ingresos$0');
});

test('desde 2027 no se cobra 4x1000 entre cuentas propias, pero sí al pagar la tarjeta', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-10T10:00:00-05:00'));
  await cargar(page, copiaFicticia());
  await page.goto('/misgastos/#/nuevo?cuenta=banco');
  await marcar(page, ['5', '0', '000']);
  await page.getByRole('button', { name: 'Transferir' }).click();
  await page.getByLabel('Entra a').selectOption('billetera');
  await expect(page.getByText('y desde 2027 no paga 4x1000.')).toBeVisible();
  await expect(page.getByText(/Más el 4x1000/)).toBeHidden();
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/79-propias-2027.png' });
  await page.getByLabel('Entra a').selectOption('credito');
  await expect(page.getByText('Más el 4x1000: $200')).toBeVisible();
  await expect(page.getByText(/no paga 4x1000/)).toBeHidden();
});

test('centavos y 4x1000: se escriben, se cobran solos y se pueden quitar', async ({ page }) => {
  await cargar(page);
  await page.goto('/misgastos/#/nuevo?cuenta=billetera');
  await marcar(page, ['4', '1', '5', '6', '5', 'Coma decimal', '6', '0']);
  await expect(page.getByRole('button', { name: 'Monto $41.565,60. Cambiar' })).toBeVisible();
  await expect(page.getByText('Más el 4x1000: $166,26')).toBeVisible();
  await page.getByRole('button', { name: 'Listo', exact: true }).click();
  await page.getByLabel('Dónde o a quién').fill('Tienda con Centavos');
  await page.getByRole('group', { name: 'Categoría' }).getByRole('button', { name: 'Mercado' }).click();
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/60-gmf.png' });
  await guardar(page, 'Guardar gasto');
  await page.goto('/misgastos/#/movimientos');
  const fila = page.getByRole('link', { name: /Tienda con Centavos/ });
  await expect(fila).toContainText('−$41.565,60');
  await expect(fila).toContainText('4x1000 $166,26');
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/61-lista-gmf.png' });

  // Se puede quitar en un movimiento, y al editarlo no vuelve solo.
  await fila.click();
  await page.getByRole('button', { name: 'Quitar 4x1000' }).click();
  await expect(page.getByText('Se guarda sin 4x1000.')).toBeVisible();
  await guardar(page, 'Guardar cambios');
  await expect(fila).not.toContainText('4x1000');
  await fila.click();
  await expect(page.getByText('Se guarda sin 4x1000.')).toBeVisible();

  // Una cuenta exenta no lo cobra.
  await page.goto('/misgastos/#/cuenta/billetera');
  await page.getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('switch', { name: /Exenta de 4x1000/ }).check();
  if (process.env.CAPTURAS) { await page.waitForTimeout(400); await page.screenshot({ path: 'capturas/62-exenta.png' }); }
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText(/Exenta de 4x1000/)).toBeVisible();
  await page.goto('/misgastos/#/nuevo?cuenta=billetera');
  await marcar(page, ['5', '0', '000']);
  await expect(page.getByRole('button', { name: 'Monto $50.000. Cambiar' })).toBeVisible();
  await expect(page.getByText(/4x1000:/)).toBeHidden();

  // Hasta el tope del mes: lo que pase sí se cobra, y la cuenta dice cuánto queda. La UVT cambia cada año.
  const tope = (cuenta: { bajoMonto?: boolean }) => formatearPesos(topeExento(cuenta, hoy()));
  await page.goto('/misgastos/#/cuenta/billetera');
  await expect(page.locator('.tope')).toContainText('sin 4x1000');
  await expect(page.locator('.tope')).toContainText(` de ${tope({})}`);
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/63-tope.png' });
  await page.goto('/misgastos/#/nuevo?cuenta=billetera');
  await marcar(page, ['2', '0', '000', '000']);
  await expect(page.getByText(/Pasaste el tope exento del mes\. Más el 4x1000:/)).toBeVisible();
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/64-pasado.png' });

  // Un depósito de bajo monto tiene un tope menor.
  await page.goto('/misgastos/#/cuenta/billetera');
  await page.getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Bajo monto · 65 UVT' }).click();
  await expect(page.getByText(`Hasta ${tope({ bajoMonto: true })} al mes`)).toBeVisible();
  if (process.env.CAPTURAS) { await page.waitForTimeout(400); await page.screenshot({ path: 'capturas/65-bajo-monto.png' }); }
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.locator('.tope')).toContainText(` de ${tope({ bajoMonto: true })}`);

  // Los campos con el teclado del iPhone también aceptan la coma.
  await page.goto('/misgastos/#/cuenta/banco');
  await page.getByRole('button', { name: 'Ajustar saldo' }).click();
  const real = page.getByLabel('Saldo real');
  await real.fill('');
  await real.pressSequentially('151597,507');
  await expect(real).toHaveValue('$151.597,50');
});

test('ajustar el saldo no crea gasto ni ingreso', async ({ page }) => {
  await page.goto('/misgastos/#/cuenta/cta-efectivo');
  await page.getByRole('button', { name: 'Ajustar saldo' }).click();
  await page.getByLabel('Saldo real').fill('80000');
  await expect(page.getByText('Se guardará un ajuste de +$80.000.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Ajustar saldo' }).click();
  await page.getByRole('link', { name: 'Inicio' }).click();
  await expect(tiquete(page)).toContainText('Ingresos$0');
  await expect(tiquete(page)).toContainText('Balance del mes$0');
  await expect(tiquete(page)).toContainText('En tus cuentas$80.000');
  await expect(page.getByRole('link', { name: /Efectivo \$80\.000/ })).toBeVisible();
});

test('crear categoría sin perder el registro, queda en orden alfabético y se elimina moviendo', async ({ page }) => {
  await page.goto('/misgastos/#/nuevo');
  await marcar(page, ['9', '000']);
  await page.getByLabel('Dónde o a quién').fill('Veterinaria Inventada');
  await page.getByRole('button', { name: 'Ver todas' }).click();
  await page.getByRole('button', { name: 'Nueva' }).click();
  await page.getByLabel('Nombre').fill('Mascotas');
  await page.getByRole('button', { name: 'mascota' }).click();
  await page.getByRole('button', { name: 'Crear categoría' }).click();
  await expect(page.getByRole('button', { name: 'Mascotas' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Dónde o a quién')).toHaveValue('Veterinaria Inventada');
  await page.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(page.getByText('Gasto guardado.')).toBeVisible();

  await page.goto('/misgastos/#/categorias');
  await expect(page.locator('.grupo .fila strong')).toHaveText([/^Com/, /^Com/, /^Edu/, /^Hog/, 'Mascotas', 'Mercado', /^Otr/, 'Ropa', /^Sal/, /^Sal/, /^Ser/, /^Sus/, /^Tra/, /^Viv/, '4x1000']);
  await page.getByRole('button', { name: 'Mascotas', exact: true }).click();
  await page.getByRole('button', { name: 'Eliminar' }).click();
  await expect(page.getByText('Hay 1 movimiento en esta categoría.')).toBeVisible();
  await page.getByRole('button', { name: 'Mover y eliminar' }).click();
  await expect(page.getByText('Elige a cuál categoría pasarlos.')).toBeVisible();
  await page.getByLabel('Mover a').selectOption('Hogar');
  await page.getByRole('button', { name: 'Mover y eliminar' }).click();
  await expect(page.getByRole('button', { name: 'Mascotas', exact: true })).toBeHidden();
  await page.getByRole('link', { name: 'Movimientos' }).click();
  await expect(page.getByRole('link', { name: /Veterinaria Inventada Hogar/ })).toBeVisible();
});

test('buscar y filtrar conserva los filtros al volver', async ({ page }) => {
  await cargar(page);
  await page.getByRole('link', { name: 'Movimientos' }).click();
  await page.getByLabel('Buscar movimientos').fill('cafe');
  await expect(page.getByText('1 movimiento ·')).toBeVisible();
  await page.getByRole('link', { name: /Café de Prueba/ }).click();
  await page.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(page.getByLabel('Buscar movimientos')).toHaveValue('cafe');
  await page.getByLabel('Buscar movimientos').fill('47.800');
  await expect(page.getByRole('link', { name: /Supermercado Ficticio/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Quitar filtros' }).click();
  await page.getByRole('button', { name: 'Filtros' }).click();
  await page.getByLabel('Tipo').selectOption('Ingreso');
  await page.getByRole('button', { name: 'Ver 2 movimientos' }).click();
  await expect(page.getByText('Ingresos $3.380.000')).toBeVisible();
});

test('copia cifrada: guardar, equivocarse de contraseña y restaurar en otro iPhone', async ({ page, browser }) => {
  await entrar(page);
  await registrarGasto(page, ['1', '2', '000'], 'Tienda Ficticia', 'Mercado');
  await page.goto('/misgastos/#/copias');
  await expect(page.getByText('Todavía no tienes copias')).toBeVisible();
  // Viene con contraseña. Sin ella, avisa que cualquiera puede leer el archivo.
  await expect(page.getByRole('switch')).toBeChecked();
  await page.getByRole('switch').uncheck();
  await expect(page.getByText('Sin contraseña, cualquiera que tenga el archivo puede ver tus movimientos')).toBeVisible();
  await page.getByRole('switch').check();
  await expect(page.getByText('nadie podrá abrir esta copia')).toBeVisible();
  await page.getByLabel('Contraseña', { exact: true }).fill('clave ficticia');
  await page.getByLabel('Repetir').fill('otra cosa');
  await page.getByRole('button', { name: 'Preparar copia' }).click();
  await expect(page.getByText('Las contraseñas no coinciden.')).toBeVisible();
  await page.getByLabel('Repetir').fill('clave ficticia');
  await page.getByRole('button', { name: 'Preparar copia' }).click();
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar archivo' }).click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toMatch(/^misgastos-\d{4}-\d\d-\d\d-cifrada\.json$/);
  const contenido = await readFile(await archivo.path());
  expect(contenido.toString()).not.toContain('Tienda Ficticia');
  await expect(page.getByText(/Última copia:/)).toBeVisible();

  const otro = await browser.newContext({ baseURL: 'http://localhost:4179' });
  const nueva = await otro.newPage();
  await nueva.goto('/misgastos/#/copias');
  await nueva.getByLabel('Archivo de copia').setInputFiles({ name: 'c.json', mimeType: 'application/json', buffer: contenido });
  await nueva.getByRole('dialog').getByLabel('Contraseña', { exact: true }).fill('equivocada');
  await nueva.getByRole('button', { name: 'Abrir copia' }).click();
  await expect(nueva.getByText('La contraseña no es correcta')).toBeVisible();
  await nueva.getByRole('dialog').getByLabel('Contraseña', { exact: true }).fill('clave ficticia');
  await nueva.getByRole('button', { name: 'Abrir copia' }).click();
  await expect(nueva.getByText('¿Reemplazar todos los datos?')).toBeVisible();
  await nueva.getByRole('button', { name: 'Reemplazar todo' }).click();
  await nueva.goto('/misgastos/#/');
  await expect(nueva.getByRole('link', { name: /Tienda Ficticia/ })).toBeVisible();
  await otro.close();
});

test('restaurar avisa qué se pierde, se puede cancelar y deshacer', async ({ page }) => {
  await entrar(page);
  await registrarGasto(page, ['1', '2', '000'], 'Tienda Ficticia', 'Mercado');
  await page.goto('/misgastos/#/copias');
  const elegir = (texto: string) => page.getByLabel('Archivo de copia').setInputFiles({ name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(texto) });
  await elegir('{"app":"Otra"}');
  await expect(page.getByText('El archivo no es una copia de MisGastos.')).toBeVisible();
  await elegir(copiaFicticia());
  await expect(page.getByText('1 movimiento de este iPhone no está en la copia y se borrará.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await elegir(copiaFicticia());
  await page.getByRole('button', { name: 'Reemplazar todo' }).click();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await page.goto('/misgastos/#/');
  await expect(page.getByRole('link', { name: /Tienda Ficticia/ })).toBeVisible();
  await expect(tiquete(page)).toContainText('$12.000');
});

test('funciona sin conexión después de la primera carga', async ({ page, context, request, browserName }, info) => {
  const app = `sin-red-${info.project.name}-${info.workerIndex}-${Date.now()}`;
  await page.goto(`/${app}/`);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await request.post(`/__version?app=${app}&carpeta=caida`);
  await expect(request.get(`/${app}/`)).rejects.toThrow();
  // En WebKit, Playwright simula la desconexión de forma que tampoco deja usar el service worker.
  if (browserName === 'chromium') await context.setOffline(true);
  await page.reload();
  await saltarGuia(page);
  await registrarGasto(page, ['7', '000'], 'Tienda Ficticia', 'Mercado');
  await page.reload();
  await expect(tiquete(page)).toContainText('$7.000');
  await page.getByRole('link', { name: 'Más', exact: true }).click();
  await expect(page.getByText('Powered by Marlon Jaraba')).toBeVisible();
  expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check("16px 'Dancing Script'"); })).toBe(true);
});

/** Publica otra versión en una copia propia del sitio, con datos ya guardados por la anterior. */
async function conVersionVieja(page: Page, request: APIRequestContext, info: TestInfo) {
  const app = `app-${info.project.name}-${info.workerIndex}-${Date.now()}`;
  await request.post(`/__version?app=${app}&carpeta=dist`);
  await cargar(page, app);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.goto(`/${app}/#/`);
  return { app, publicar: () => request.post(`/__version?app=${app}&carpeta=dist-nueva`), volverALaApp: () => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }) };
}

test('una versión nueva se instala sola al volver a la app y conserva los datos', async ({ page, request }, info) => {
  const { app, publicar, volverALaApp } = await conVersionVieja(page, request, info);
  const antes = await tiquete(page).innerText();
  await publicar();
  await volverALaApp();
  // Sin tocar nada: la baja, la instala y lo cuenta después.
  await expect(page.getByText('MisGastos se actualizó.')).toBeVisible({ timeout: 10_000 });
  expect(await tiquete(page).innerText()).toBe(antes);
  await page.goto(`/${app}/#/mas`);
  await expect(page.getByText('MisGastos 99.0.0-prueba')).toBeVisible();
  // Lo dice una vez, no cada vez que se abre.
  await page.reload();
  await expect(page.getByText('MisGastos 99.0.0-prueba')).toBeVisible();
  await expect(page.getByText('MisGastos se actualizó.')).toBeHidden();
});

test('la versión nueva espera si hay algo a medias, y también se puede pedir', async ({ page, request }, info) => {
  const { app, publicar, volverALaApp } = await conVersionVieja(page, request, info);
  await page.goto(`/${app}/#/nuevo`);
  await page.getByRole('button', { name: '7', exact: true }).click();
  await page.getByLabel('Dónde o a quién').fill('Tienda a medias');
  // Ni siquiera sin el teclado abierto: lo que importa es lo que se perdería.
  await page.getByLabel('Dónde o a quién').blur();
  await publicar();
  await volverALaApp();
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(1_200);
  await expect(page.getByLabel('Dónde o a quién')).toHaveValue('Tienda a medias');
  // Al llegar a Inicio ya no interrumpe.
  await page.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(page.getByText('MisGastos se actualizó.')).toBeVisible({ timeout: 10_000 });

  // Desde Más se pide y no hay que tocar nada más.
  const otra = await conVersionVieja(page, request, info);
  await otra.publicar();
  await page.goto(`/${otra.app}/#/mas`);
  await expect(page.getByText(/^MisGastos (?!99)\d/)).toBeVisible();
  await page.getByRole('button', { name: 'Buscar actualización' }).click();
  await expect(page.getByText('MisGastos 99.0.0-prueba')).toBeVisible({ timeout: 10_000 });
});

test('avisa si pasan más de 14 días sin copia', async ({ page }) => {
  await cargar(page);
  await page.goto('/misgastos/#/');
  await expect(page.getByText('Haz una copia de seguridad')).toBeHidden();
  await page.clock.setFixedTime(new Date(Date.now() + 15 * 86_400_000));
  await page.reload();
  await expect(page.getByText('Haz una copia de seguridad')).toBeVisible();
});

const RUTAS: Array<[ruta: string, titulo: string, abrir?: string[]]> = [
  ['', 'MisGastos', ['Más opciones']], ['movimientos', 'Movimientos', ['Filtros']], ['cuentas', 'Cuentas', ['Agregar cuenta']], ['tarjetas', 'Cuentas', ['Agregar tarjeta']],
  ['cuenta/credito', 'Tarjeta Ejemplo', ['Ajustar saldo']], ['categorias', 'Categorías', ['Nueva categoría']],
  ['copias', 'Copias de seguridad', ['Preparar copia']], ['mas', 'Más'], ['configuracion', 'Configuración'], ['exportar', 'Exportar a Excel', ['Crear Excel']], ['empezar', '¿Dónde tienes tu plata?'], ['instalar', 'Instalar en el iPhone'],
  ['pendientes', 'Por clasificar', ['Importar movimientos']], ['pendiente/prueba-2', 'Clasificar', ['Dividir en varias categorías', 'Otra parte', 'Es entre mis cuentas']],
  ['pendiente/prueba-6', 'Clasificar'], ['atajos', 'Atajos y SMS', ['Agregar banco']], ['rapido', 'Anotar sin abrir la app'], ['automatico', 'Que los pagos se anoten solos'], ['reportar', 'Reportar', ['Una idea', 'Enviar']], ['probar-sms', 'Probar un SMS', ['Ejemplo inventado', 'Ajustar la frase']],
  ['nuevo', 'Nuevo movimiento', ['Listo', 'Ver todas', 'Gasto fijo, nota, comisión o 4x1000', 'Transferir', 'Otro', 'Elegir gasto']],
  ['presupuesto', 'Presupuesto', ['Agregar categoría']], ['recurrentes', 'Recurrentes', ['Agregar recurrente']],
  ['estadisticas', 'Estadísticas', ['Meses', 'Comercio', 'Etiqueta', 'Mes anterior', 'Tarjeta', 'Ingresos']],
  ['etiquetas', 'Etiquetas'], ['extractos', 'Extractos'], ['extractos/clasificar', 'Sin clasificar'], ['hallazgos', 'Hallazgos'], ['movimientos?etiqueta=Amazon', 'Amazon'],
];

for (const tamano of [{ width: 393, height: 659 }, { width: 320, height: 568 }]) test(`a ${tamano.width} px todo cabe, los botones miden 44 px y nada sale a otro dominio`, async ({ page, browserName }) => {
  // Recorre unas 60 vistas, y en Linux WebKit dibuja las transparencias sin tarjeta gráfica.
  test.slow(browserName === 'webkit');
  const ajenas: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost:4179/') && !/^(blob|data):/.test(r.url())) ajenas.push(r.url()); });
  await cargar(page, 'misgastos', copiaConHistoria());
  await page.goto('/misgastos/#/pendientes');
  await elegirArchivo(page, archivoFicticio());
  await page.getByRole('dialog').getByRole('button', { name: 'Continuar' }).click();
  await page.setViewportSize(tamano);
  // En la pantalla angosta, además, una letra más ancha que la del iPhone.
  if (tamano.width === 320) await page.addStyleTag({ content: ':root { --texto: "DejaVu Sans", Verdana, sans-serif } body { letter-spacing: .02em }' });
  for (const [ruta, titulo, abrir = []] of RUTAS) {
    await page.goto(`/misgastos/#/${ruta}`);
    await expect(page.locator('h1')).toHaveText(titulo);
    const revisar = () => page.evaluate(async () => {
      // Dos cuadros: la pantalla ya se pintó con lo que se acaba de abrir.
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const lista: string[] = [];
      for (const el of [document.documentElement, ...document.querySelectorAll('dialog, .formulario-cuerpo')]) {
        if (el.scrollWidth > el.clientWidth) lista.push(`desborde horizontal: ${el.scrollWidth} de ${el.clientWidth}`);
      }
      for (const el of document.querySelectorAll<HTMLElement>('button, a, select, summary, input:not([hidden])')) {
        // Los enlaces dentro de un párrafo siguen el alto del texto.
        if (el.closest('p.ayuda, p.estado, .pasos') || el.hidden) continue;
        const caja = (el.matches('input') ? el.closest('label, .campo') ?? el : el).getBoundingClientRect();
        if (caja.width && (caja.height < 43.5 || caja.width < 43.5)) lista.push(`${el.textContent || el.ariaLabel}: ${Math.round(caja.width)}×${Math.round(caja.height)}`);
      }
      return lista;
    });
    expect(await revisar(), `${titulo} a ${tamano.width} px`).toEqual([]);
    for (const nombre of abrir) {
      await page.getByRole('button', { name: nombre, exact: true }).click();
      expect(await revisar(), `${titulo} › ${nombre} a ${tamano.width} px`).toEqual([]);
    }
    if (await page.getByRole('dialog').isVisible()) await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();
  }
  expect(ajenas).toEqual([]);
});

test('la hora se guarda, se corrige y ordena los movimientos del día', async ({ page }) => {
  await cargar(page);
  await registrarGasto(page, ['8', '000'], 'Café Ficticio', 'Comidas');
  await registrarGasto(page, ['1', '2', '000'], 'Tienda Ficticia', 'Mercado');
  await page.goto('/misgastos/#/movimientos');
  const filas = page.locator('main a.fila');
  await expect(filas.first()).toContainText('Tienda Ficticia');
  await filas.first().click();
  await expect(page.locator('h1')).toHaveText('Editar movimiento');
  await expect(page.getByLabel('Hora')).toHaveValue(/^\d\d:\d\d$/);
  await page.getByLabel('Hora').fill('00:01');
  if (process.env.CAPTURAS) { await page.getByLabel('Hora').scrollIntoViewIfNeeded(); await page.screenshot({ path: 'capturas/34-hora.png' }); }
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await guardar(page, 'Guardar cambios');
  await expect(page.locator('h1')).toHaveText('Movimientos');
  await expect(filas.filter({ hasText: 'Tienda Ficticia' })).toContainText('12:01 a. m.');
  const orden = (await filas.allInnerTexts()).filter((t) => /Tienda Ficticia|Café Ficticio/.test(t));
  expect(orden[0]).toContain('Café Ficticio');
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/35-lista-hora.png' });
});

test('cada cosa está en un solo lugar: en el resumen, en Presupuesto, en Estadísticas o en Más', async ({ page }) => {
  await cargar(page);
  const menu = page.getByRole('navigation', { name: 'Configuración y ayuda' });
  await page.goto('/misgastos/#/mas');
  await expect(menu.getByRole('link')).toHaveText([/^Configuración/, /^Reportar/]);
  await expect(menu.getByRole('button')).toHaveText([/^Compartir/]);
  await expect(page.getByRole('navigation')).toHaveCount(2);

  await page.goto('/misgastos/#/');
  const abrir = () => page.getByRole('button', { name: 'Más opciones' }).click();
  await abrir();
  await expect(page.getByRole('dialog').getByRole('link')).toHaveText([/^Estadísticas/, /^Extractos/, /^Exportar a Excel/]);
  await page.getByRole('link', { name: /^Extractos/ }).click();
  await expect(page.locator('h1')).toHaveText('Extractos');
  await expect(page.getByRole('link', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Volver' }).click();
  await expect(page.getByText('Llevas gastado')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Las etiquetas son otra forma de ver en qué se fue.
  await abrir();
  await page.getByRole('link', { name: /^Estadísticas/ }).click();
  await page.getByRole('button', { name: 'Etiqueta', exact: true }).click();
  if (process.env.CAPTURAS) { await page.getByRole('link', { name: 'Ver y editar mis etiquetas' }).scrollIntoViewIfNeeded(); await page.screenshot({ path: 'capturas/80-etiquetas-en-estadisticas.png' }); }
  await page.getByRole('link', { name: 'Ver y editar mis etiquetas' }).click();
  await expect(page.locator('h1')).toHaveText('Etiquetas');
  await page.getByRole('button', { name: 'Volver' }).click();
  await expect(page.locator('h1')).toHaveText('Estadísticas');

  await page.goto('/misgastos/#/');
  await page.getByRole('link', { name: /^Presupuesto/ }).click();
  await page.getByRole('link', { name: /^Recurrentes/ }).click();
  await expect(page.locator('h1')).toHaveText('Recurrentes');
  await page.getByRole('button', { name: 'Volver' }).click();
  await expect(page.locator('h1')).toHaveText('Presupuesto');
});

test('quien empieza también llega a Presupuesto desde Inicio', async ({ page }) => {
  await entrar(page);
  await expect(page.getByRole('link', { name: /^Presupuesto/ })).toBeVisible();
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/81-inicio-nuevo.png', fullPage: true });
});

test('Más: lo de configurar está aparte y el buscador encuentra cualquier opción', async ({ page }) => {
  await entrar(page);
  await page.goto('/misgastos/#/mas');
  const buscar = page.getByLabel('Buscar una opción');
  const resultados = page.getByRole('navigation', { name: 'Resultados' });
  for (const nombre of [/Atajos y SMS/, /Categorías Nombre/, /Copias de seguridad/, /Configurar paso a paso/]) await expect(page.getByRole('link', { name: nombre })).toHaveCount(0);
  await buscar.fill('respaldo');
  await expect(resultados.getByRole('link')).toHaveCount(1);
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/78-buscar.png' });
  await resultados.getByRole('link', { name: /Copias de seguridad/ }).click();
  await expect(page.locator('h1')).toHaveText('Copias de seguridad');

  // Si no existe, no deja a nadie en un callejón: se busca en los movimientos o se pide.
  await page.goBack();
  await buscar.fill('Café & té');
  await expect(page.getByText('No hay ninguna opción con «Café & té».')).toBeVisible();
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/79-sin-resultado.png' });
  await page.getByRole('link', { name: 'Pedir esta opción' }).click();
  await expect(page.getByLabel('Mensaje')).toHaveValue('Busqué «Café & té» y no lo encontré. ');
  await page.goBack();
  await buscar.fill('Café & té');
  await page.getByRole('link', { name: 'Buscarlo en mis movimientos' }).click();
  await expect(page.getByLabel('Buscar movimientos')).toHaveValue('Café & té');

  await page.goto('/misgastos/#/mas');
  await page.getByRole('link', { name: /^Configuración/ }).click();
  await expect(page.getByText('Si borras el ícono de la app, se borran sus datos.')).toBeVisible();
  await page.getByRole('link', { name: /Atajos y SMS/ }).click();
  await page.getByRole('button', { name: 'Volver' }).click();
  await expect(page.locator('h1')).toHaveText('Configuración');
});

test('la firma aparece al final de Más y cabe en pantallas angostas', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/misgastos/#/mas');
  const firma = page.getByText('Powered by Marlon Jaraba');
  await firma.scrollIntoViewIfNeeded();
  await expect(firma).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('un toque apenas se dibuja la pantalla no se pierde', async ({ page }) => {
  await page.addInitScript(() => {
    if (location.hash !== '#/mas') return;
    new MutationObserver((_, o) => {
      if (document.querySelector('h1')?.textContent !== 'Más') return;
      o.disconnect();
      location.hash = '#/cuentas';
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/misgastos/#/mas');
  await expect(page.locator('h1')).toHaveText('Cuentas');
});
