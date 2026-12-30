# MisGastos

App personal de gastos e ingresos para iPhone. Se instala desde Safari, funciona sin conexión y guarda todo en el teléfono: no tiene servidor, cuentas, anuncios ni analítica.

## Estado

| Fase | Contenido | Estado |
| --- | --- | --- |
| 0 | Prueba de Atajos: guardar Apple Pay y SMS en un archivo | Probada en el iPhone |
| 1 | Registro manual, cuentas, categorías, inicio, historial y copias | Lista |
| 2 | Importar movimientos, bandeja «Por clasificar» y lectura de SMS | Lista |
| 3 | Presupuestos, recurrentes y estadísticas | Pendiente |

## Instalar en el iPhone

1. Abre <https://marlonjaraba-dot.github.io/misgastos/> en **Safari**.
2. Toca **Compartir** (cuadro con flecha hacia arriba). Si no lo ves, toca primero **•••**.
3. Elige **Agregar a inicio**.
4. Si aparece **Abrir como app web**, déjalo activado y toca **Agregar**.
5. Abre MisGastos desde el ícono nuevo, con internet la primera vez. Después funciona sin conexión.

> Registra siempre desde el ícono instalado. Safari y la app instalada guardan sus datos por separado.

> **Si borras el ícono, se borran los datos.** Haz una copia antes.

## Primeros pasos

1. En **Cuentas**, abre Efectivo y toca **Editar** para poner lo que tienes hoy.
2. Agrega tus bancos, billeteras y tarjetas de crédito con su saldo o deuda actual.
3. Registra con el botón amarillo.

Cómo cuenta cada cosa:

| Movimiento | Qué hace |
| --- | --- |
| Transferencia propia, retiro de cajero, pago de tarjeta | Cambia saldos. No es gasto ni ingreso |
| Compra a cuotas | Cuenta completa en la fecha de compra. Las cuotas son un dato |
| Devolución, o alguien me pagó su parte | Reduce el gasto original, en el mes de ese gasto |
| Préstamo | Cambia saldos y muestra quién debe a quién |
| Comisión y 4x1000 | Se guardan como gastos ligados al movimiento |
| Ajuste de saldo | Iguala la cuenta con la realidad. No es gasto ni ingreso |

## Copias de seguridad

**Guardar:** Más → Copias de seguridad → **Preparar copia** → **Guardar archivo** → **Guardar en Archivos** → iCloud Drive.

- Con **Proteger con contraseña** el archivo se cifra (AES-256). Si olvidas la contraseña, esa copia no se puede recuperar.
- La app avisa en Inicio cuando pasan más de 14 días sin copia.

**Restaurar:** Más → Copias de seguridad → **Elegir archivo de copia**. Verás qué hay ahora y qué hay en la copia. Nada cambia hasta que toques **Reemplazar todo**, y puedes deshacerlo durante unos segundos.

**CSV:** se abre en Numbers o Excel. No sirve para restaurar.

## Automatizaciones de Atajos

La guía está en [docs/atajos.md](docs/atajos.md), acción por acción: SMS, Apple Pay, lista de categorías y cómo vaciar el archivo.

Una app web no puede leer SMS ni pagos de Apple Pay, y Atajos no puede escribir en ella. Por eso Atajos guarda líneas en un archivo de iCloud Drive y la app lo importa cuando tú lo eliges:

1. Llega un SMS o pagas con Apple Pay. Atajos guarda el movimiento y pregunta «¿A qué corresponde?».
2. En **Por clasificar**, toca **Importar movimientos** y elige `misgastos-movimientos.txt`. Verás una vista previa; los repetidos se omiten.
3. Clasifica, corrige, divide, marca como transferencia propia o descarta lo que quede pendiente. Hasta entonces no cuenta en tus totales.

**Bancos.** La app entiende frases comunes de SMS bancarios, incluidos formatos de Bancolombia, Nequi, Nu y DaviPlata publicados por otros proyectos. Si tu banco escribe distinto, pega un mensaje en **Más → Atajos y SMS → Probar un SMS** y enséñale la frase. Los SMS se leen en el teléfono, sin abrir enlaces, y los números largos se ocultan. Un SMS no confirma que el dinero haya llegado.

## Publicar

GitHub Actions prueba y publica cada cambio en la rama `main`. Solo una vez, en el repositorio: **Settings → Pages → Build and deployment → Source → GitHub Actions**.

Si cambias el nombre del repositorio cambia la dirección de la app: haz antes una copia, instala la nueva y restaura.

## Desarrollo

Node 22 o posterior.

```bash
npm ci
npm run dev        # servidor local
npm run probar     # pruebas unitarias
npm run e2e        # pruebas en navegador, sin conexión y de actualización
npm run webkitgtk  # motor WebKit en Linux (requiere webkit2gtk-driver y xvfb)
```

- `src/dominio`: montos, fechas, saldos, lectura de SMS e importación, sin interfaz.
- `src/datos`: IndexedDB, copias, cifrado y CSV.
- `src/pantallas` y `src/ui`: interfaz con Preact.
- `src/pwa`: instalación, modo sin conexión y actualizaciones.

Para cambiar la forma de los datos agrega una migración al final de `MIGRACIONES` en `src/datos/bd.ts`. Nunca edites una ya publicada: también se usa para restaurar copias antiguas.

## Privacidad del repositorio

El repositorio puede ser público. No subas SMS, copias, CSV ni el archivo de movimientos; `.gitignore` bloquea los nombres habituales. Todos los datos de las pruebas son inventados.

Componentes de terceros: Preact (MIT), Lucide (ISC) y Bricolage Grotesque (OFL). Sus licencias están en `public/licencias.txt`.
