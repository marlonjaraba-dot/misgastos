# MisGastos

App personal de gastos e ingresos para iPhone. Se instala desde Safari, funciona sin conexión y guarda todo en el teléfono: no tiene servidor, cuentas, anuncios ni analítica.

## Estado

| Fase | Contenido | Estado |
| --- | --- | --- |
| 0 | Prueba de Atajos: guardar Apple Pay y SMS en un archivo | Probada en el iPhone |
| 1 | Registro manual, cuentas, categorías, inicio, historial y copias | Lista |
| 2 | Importar movimientos, bandeja «Por clasificar» y lectura de SMS | Lista |
| 3 | Presupuestos, recurrentes, etiquetas y estadísticas | Lista |
| 4 | Centavos, 4x1000 automático y extractos en PDF | Lista |

## Instalar en el iPhone

1. Abre <https://marlonjaraba-dot.github.io/misgastos/> en **Safari**.
2. Toca **Compartir** (cuadro con flecha hacia arriba). Si no lo ves, toca primero **•••**.
3. Elige **Agregar a inicio**.
4. Si aparece **Abrir como app web**, déjalo activado y toca **Agregar**.
5. Abre MisGastos desde el ícono nuevo, con internet la primera vez. Después funciona sin conexión.

> Registra siempre desde el ícono instalado. Safari y la app instalada guardan sus datos por separado.

> **Si borras el ícono, se borran los datos.** Haz una copia antes.

## Primeros pasos

La primera vez, la app te lleva paso a paso: eliges tus bancos, escribes cuánto tienes y agregas dos atajos: **MisGastos**, para que los pagos se anoten solos, y **Nuevo movimiento**, para registrar gastos e ingresos desde el Centro de control, también en efectivo, y crear categorías. Todo se puede saltar, y vuelve a abrirse en **Más → Configuración → Configurar paso a paso**.

**Para dársela a otra persona**, toca **Más → Compartir MisGastos**. Manda solo el enlace, sin tus datos. En su iPhone, el enlace le muestra cómo instalarla y la app hace el resto.

Después:

1. Agrega las cuentas que falten y tus tarjetas de crédito, con su saldo o deuda actual. Si el nombre incluye el de tu banco o billetera, como Nequi, Bancolombia, BBVA, Banco de Bogotá, Nu o Lulo, la cuenta muestra su ícono. Hay 26 entidades colombianas; las demás usan uno genérico. Los íconos son marcas de cada entidad; esta app no tiene relación con ellas.
2. Registra con el botón amarillo.

Cómo cuenta cada cosa:

| Movimiento | Qué hace |
| --- | --- |
| Transferencia propia, retiro de cajero | Cambia saldos. No es gasto ni ingreso |
| Compra con tarjeta de crédito | Sube lo que debes. No baja tus cuentas ni suma en Gastos hasta que pagas. A cuotas, la deuda sube completa el día de la compra y las cuotas son un dato |
| Pago de la tarjeta de crédito | Sale de tu cuenta, baja lo que debes y suma en Gastos ese día |
| Devolución, o alguien me pagó su parte | Reduce el gasto original, en el mes de ese gasto |
| Préstamo | Cambia saldos y muestra quién debe a quién |
| 4x1000 | Se suma solo a lo que sale de un banco o una billetera, al centavo. Se puede quitar en un movimiento |
| Transferencia entre tus cuentas, desde el 1 de enero de 2027 | No paga 4x1000 si va de un banco o billetera a otro. Los retiros en efectivo y el pago de la tarjeta de crédito sí |
| Cuenta exenta de 4x1000 | No lo cobra hasta 350 UVT al mes, o 65 UVT en un depósito de bajo monto. Después lo cobra solo sobre lo que pase |
| Comisión | Se guarda como un gasto ligado al movimiento |
| Ajuste de saldo | Iguala la cuenta con la realidad. No es gasto ni ingreso |

### Tarjetas de crédito

Van aparte, en **Cuentas → Tarjetas de crédito**. Cada una muestra lo que debes, el cupo disponible si escribiste el total, las compras y los pagos del mes.

- **Gastos es lo que sale de tus cuentas**, en Inicio, Movimientos, Estadísticas y el Excel. Por eso una compra con tarjeta cuenta cuando la pagas, y nunca dos veces.
- En **Estadísticas**, **Tarjeta** muestra en qué compraste con ella.
- El **presupuesto** sí descuenta la compra el mismo día, para avisarte antes de que llegue el cobro. El pago no descuenta otra vez.
- Si alguien te devuelve en tu cuenta su parte de una compra con tarjeta, resta de Gastos ese día.
- El cupo es el que tú escribes. El banco puede mostrar otro si hay compras en trámite, intereses o cuotas de manejo sin anotar.

### Tope exento del 4x1000

Vale solo para las cuentas que marques como exentas, y empieza de cero el primer día de cada mes.

| | Tope | 2026 (UVT $52.374) | 2027 (UVT $55.673) |
| --- | --- | --- | --- |
| Cuenta marcada como exenta | 350 UVT al mes | $18.330.900 | $19.485.550 |
| Depósito de bajo monto | 65 UVT al mes | $3.404.310 | $3.618.745 |

- La cuenta muestra cuánto te queda en el mes. Cuentan los gastos, los préstamos y las transferencias que salen de ella.
- El tope de 350 UVT es uno solo por persona. Si marcas dos cuentas, la app lo reparte entre las dos. El de bajo monto es de cada depósito.
- Desde 2027, lo que pasas entre tus cuentas no paga y tampoco gasta el tope.
- Marcarla en la app no la marca en el banco: eso se pide allá.
- La UVT cambia cada año. La de 2028 se agrega en `src/dominio/gmf.ts` cuando la DIAN la publique; mientras tanto se usa la última.

Norma: artículo 879 del Estatuto Tributario, numerales 1, 14 y 25 y parágrafo 4; [Ley 2646 de 2026](https://www.goyenlegal.com/ley-de-rescate), artículo 137, que cambió el numeral 14. La prensa da el 1 de enero de 2027 como inicio, y no encontré que nombre el pago de tarjetas de crédito ⚠️; [Concepto DIAN 362 de 2024](https://incp.org.co/publicaciones/infoincp-publicaciones/impuestos/nacionales/2024/06/cual-es-la-exencion-del-gmf-para-depositos-de-bajo-monto/); [UVT de 2027](https://actualicese.com/dian-fijo-en-55-673-el-valor-de-la-uvt-que-regira-durante-2027/).

## Presupuesto, recurrentes, etiquetas y estadísticas

**Presupuesto** (en Inicio): uno general y los que quieras por categoría, cada mes o cada semana. Inicio muestra una sola barra con cuánto te queda y cuántas categorías ya se completaron. Tócala para ver el detalle; cada categoría abre sus movimientos. Al guardar un gasto, la app avisa si pasaste del 50 %, el 80 % o el 100 %.

- En **Mi mes** eliges el día en que empieza, por ejemplo el día de pago. Eso cambia el presupuesto; el resumen de Inicio y las estadísticas siguen el mes del calendario.
- Un **gasto fijo** suma al total del mes, pero no descuenta del presupuesto.
- La barra es la del presupuesto general. Si no tienes uno, suma los de tus categorías.
- Las **categorías** van de la A a la Z en toda la app, y las que empiezan por número van al final. Al registrar salen primero las que más usas.
- Lo que esté por clasificar no descuenta hasta que lo clasifiques.

**Recurrentes** (Inicio → Presupuesto → Recurrentes): arriendo, suscripciones, salario y todo lo que se repite. También puedes abrir un movimiento y tocar **Volverlo recurrente**.

- Con **Registrarlo solo**, la app lo registra al abrirla en esa fecha o después, con la fecha que tocaba. Sin eso, te pregunta.
- Cada fecha se registra una sola vez, aunque abras la app muchas veces o elimines el movimiento.
- Si ya anotaste uno parecido con hasta 5 días de diferencia, pregunta si es el mismo. Si después llega el aviso del banco, también pregunta.
- Si toca el 31 y el mes es más corto, usa el último día.

**Etiquetas** (Estadísticas → Etiqueta → Ver y editar mis etiquetas): cada compra de Apple Pay o de un SMS queda con la etiqueta de su comercio, como Amazon, aunque el banco escriba el nombre de varias formas. Puedes quitarla, agregar las tuyas (un viaje, un proyecto), renombrarlas o unirlas. Toca una para ver todos sus movimientos y cuánto suman.

**Estadísticas** (Inicio → •••, arriba a la derecha del resumen): por categoría, comercio, etiqueta y mes. El mes en curso se compara con los mismos días del mes anterior. Toca una fila para ver sus movimientos.

## Extractos en PDF

Inicio → **•••**, arriba a la derecha del resumen → **Extractos** → **Elegir PDF**. Puedes elegir varios meses y varios bancos a la vez.

1. Descarga el extracto **en PDF** desde la app o la página del banco y guárdalo en Archivos. Una foto o una captura no sirve.
2. Si tiene clave, la app la pide. Casi siempre es tu número de documento. Solo se usa para abrir el PDF: no se guarda.
3. Revisa cada extracto. **Cuadra** significa que el saldo inicial más todos los movimientos da el saldo final que dice el banco.
4. Toca **Importar**. Lo que ya habías registrado no se repite, y lo que pasó entre dos cuentas tuyas queda como una sola transferencia.
5. Clasifica por comercio: al elegir una categoría se aplica a todos sus movimientos.

**Un extracto solo cuadra montos.** No llega en tiempo real, así que:

- **No cambia tus saldos.** Lo que agrega queda en el historial y en las estadísticas. Para corregir un saldo usa **Ajustar saldo** en la cuenta.
- **No cambia nada de otras fechas.** De lo que ya habías anotado, solo corrige los centavos cuando el día y el valor en pesos son los mismos.
- Si anotaste algo hasta 3 días antes o después que el banco, lo reconoce para no repetirlo, y lo deja como estaba.
- El 4x1000 que la app ya calculó se compara con el del banco, y solo se agrega lo que falte.

- Todo se lee en el iPhone. El PDF no se sube a ningún lado ni se guarda en la app.
- Los formatos de cuenta de ahorros de Bancolombia y BBVA se comprobaron con extractos reales, que no están en este repositorio. El de Nequi solo se probó con uno **inventado**.
- Si un extracto dice **No cuadra**, la app no entendió todo y no lo importa, salvo que actives **Importar aunque no cuadre**. Toca **Copiar muestra sin datos** para poder revisar el formato: reemplaza las letras por x y los números por 0.
- BBVA no dice a quién enviaste por Bre-B. Esos envíos quedan juntos y puedes abrir cada uno para clasificarlo aparte.
- Los extractos de tarjeta de crédito todavía no se leen.
- Los retiros quedan como transferencia a Efectivo, sin cambiar el efectivo que tienes.

## Hallazgos

En **Estadísticas**, la tarjeta del bombillo abre lo que la app encontró en tus gastos: cuánto te queda, qué categoría y qué tienda pesan más, qué subió o bajó, cobros que se repiten cada mes, compras pequeñas, y lo que pagas en comisiones y 4x1000. Usa promedios de los últimos meses completos, por eso sirve más después de importar extractos. Es una guía, no asesoría financiera.

## Actualizaciones

La app se actualiza sola. Al abrirla o al volver a ella, baja la versión nueva, la instala y dice «MisGastos se actualizó». Nunca lo hace mientras alguien está registrando algo, y los datos se conservan. También se puede pedir en **Más → Buscar actualización**.

Los atajos son distintos: iOS no deja que una app los cambie ni los borre. Si uno queda en una versión anterior, la app lo detecta y muestra en Inicio **Cambia el atajo…**, con los pasos. Por eso, siempre que se puede, los cambios van en la app y no en los atajos.

## Copias de seguridad

**Guardar:** Más → Configuración → Copias de seguridad → **Preparar copia** → **Guardar archivo** → **Guardar en Archivos** → iCloud Drive.

- **Proteger con contraseña** viene activado: el archivo se cifra (AES-256). Si olvidas la contraseña, esa copia no se puede recuperar, así que guárdala en la app Contraseñas del iPhone.
- Si lo apagas, cualquiera que tenga el archivo puede leerlo. El Excel y el CSV nunca llevan contraseña.
- La app avisa en Inicio cuando pasan más de 14 días sin copia.

**Restaurar:** Más → Configuración → Copias de seguridad → **Elegir archivo de copia**. Verás qué hay ahora y qué hay en la copia. Nada cambia hasta que toques **Reemplazar todo**, y puedes deshacerlo durante unos segundos.

**CSV:** se abre en Numbers o Excel. No sirve para restaurar.

## Seguridad

- Los datos no salen del iPhone, y el navegador bloquea cualquier conexión de la app a otro sitio.
- **La app no tiene bloqueo propio.** Quien use tu iPhone desbloqueado puede verla.
- De los SMS se quitan los enlaces y se ocultan los números de cuenta y de tarjeta. El correo o el celular de la otra persona sí se ven, para saber a quién le pagaste. El texto se borra al clasificar.
- El archivo de Atajos en iCloud Drive no va cifrado. Vacíalo de vez en cuando, después de importar y hacer una copia.
- Quien entre a la cuenta de GitHub del repositorio puede publicar otra versión de la app. Activa ahí la verificación en dos pasos.
- Abre en **Extractos** solo los PDF que descargues de tu banco.
- Al publicar, las acciones de GitHub van fijas a un commit y los paquetes se instalan sin ejecutar sus scripts.

## Reportar un problema o una idea

**Más → Reportar un problema o idea.** Se escribe qué pasó, se toca **Enviar** y se elige WhatsApp o Mensajes. Lo recibe solo la persona que se elija: la app no tiene servidor ni guarda ningún contacto. Junto al texto va la versión y si los atajos y la importación están en uso, nunca montos, cuentas ni movimientos.

## Exportar un extracto a Excel

**Inicio → •••, arriba a la derecha del resumen → Exportar a Excel.** Elige el período (este mes, el anterior, tres meses, el año, todo o tus fechas) y una cuenta o todas. Toca **Crear Excel** y guárdalo o compártelo.

- **Hoja Extracto:** como la de un banco. Empieza con el saldo anterior y sigue con cada ingreso, gasto, transferencia, devolución, préstamo o ajuste, en orden, con su entrada o salida y el saldo de esa cuenta después. También trae hora, descripción, categoría, tipo, medio de pago, etiquetas, cuotas, gasto fijo, nota y cómo se registró. La comisión y el 4x1000 van en su propia fila. Tiene filtros, y los totales suman solo lo que se vea.
- **Hoja Resumen:** ingresos, gastos y balance; saldo anterior, entradas, salidas y saldo final de cada cuenta, y totales por categoría y por mes.

Los saldos se calculan hacia atrás desde el de hoy con lo anotado en la app. En meses donde falte algo por anotar pueden no coincidir con los del banco. Lo que está **Por clasificar** no va en el archivo.

## Automatizaciones de Atajos

Lo más corto es **Más → Configuración → Configurar paso a paso**, que usa un solo atajo. La guía completa está en [docs/atajos.md](docs/atajos.md), acción por acción: SMS, Apple Pay, avisos de BBVA y Nequi, lista de categorías, cómo vaciar el archivo y cómo anotar un gasto o un ingreso desde el Centro de control.

Una app web no puede leer SMS ni pagos de Apple Pay, y Atajos no puede escribir en ella. Por eso Atajos guarda líneas en un archivo de iCloud Drive y la app las importa cuando tú lo pides:

1. Llega un SMS o pagas con Apple Pay. Atajos guarda el movimiento y avisa «Guardado en MisGastos». Si lo prefieres, también pregunta «¿A qué corresponde?».
2. En Inicio, toca **Importar movimientos** y después tu archivo `misgastos-movimientos.txt`. La app importa lo nuevo, omite los repetidos y te lleva a lo que falta por clasificar. Si prefieres copiar y pegar con un atajo, cámbialo en **Más → Configuración → Atajos y SMS**.
3. Clasifica, corrige, divide, marca como transferencia propia o descarta lo que quede pendiente. Hasta entonces no cuenta en tus totales.

**Bancos.** La app entiende frases comunes de SMS bancarios, incluidos formatos de Bancolombia, Nequi, Nu y DaviPlata publicados por otros proyectos. Si tu banco escribe distinto, pega un mensaje en **Más → Configuración → Atajos y SMS → Probar un SMS** y enséñale la frase. Los SMS se leen en el teléfono, sin abrir enlaces, y los números largos se ocultan. Un SMS no confirma que el dinero haya llegado.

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
- `src/datos`: IndexedDB, copias, cifrado, CSV, Excel y lectura de PDF (`pdfjs-dist`, solo se carga al usarla).
- `herramientas/extractos-ficticios.py`: crea los PDF inventados de `e2e/extractos`.
- `src/pantallas` y `src/ui`: interfaz con Preact.
- `src/pwa`: instalación, modo sin conexión y actualizaciones.

Para cambiar la forma de los datos agrega una migración al final de `MIGRACIONES` en `src/datos/bd.ts`. Nunca edites una ya publicada: también se usa para restaurar copias antiguas.

## Privacidad del repositorio

El repositorio puede ser público. No subas SMS, copias, CSV ni el archivo de movimientos; `.gitignore` bloquea los nombres habituales. Todos los datos de las pruebas son inventados.

Componentes de terceros: Preact (MIT), Lucide (ISC) y Dancing Script (OFL). Sus licencias están en `public/licencias.txt`.
