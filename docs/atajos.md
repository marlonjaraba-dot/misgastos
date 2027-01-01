# Guía de Atajos

Con esta guía, tu iPhone guarda cada pago de Apple Pay y cada SMS del banco en un archivo de tu iCloud Drive, y te pregunta a qué corresponde. MisGastos lee ese archivo cuando tocas **Importar movimientos**.

**Lo más corto es hacerlo desde la app:** abre **Más → Configuración → Configurar paso a paso**. Elige tus bancos y agrega dos atajos: **MisGastos**, que guarda solo todos los avisos, y **Nuevo movimiento**, para anotar tú sin abrir la app. No necesitas el resto de esta guía.

Lo que sigue es para quien prefiere crear los atajos a mano, acción por acción, o quiere revisar qué hacen. Si ya hiciste [la prueba de la fase 0](fase-0-atajos.md), puedes partir de los que tienes.

**Señales**

- 🍏 Lo dice la guía de Apple. La consulté en extractos, porque desde la sesión de desarrollo no se podía abrir support.apple.com.
- ⚠️ No lo pude confirmar con Apple. Si en tu iPhone se ve distinto, busca la palabra entre comillas o dímelo.

## 1. Mandar tus categorías y cuentas a Atajos

Atajos pregunta con las mismas listas de la app. Están en `misgastos-listas.txt`, en **iCloud Drive → Atajos**, y de ese archivo se encarga el atajo **Nuevo movimiento** de la sección 8:

- **La primera vez**, toca **Mandar** en **Más → Configuración → Atajos y SMS → Crear los atajos → Nuevo movimiento**. Se abre Atajos, guarda las listas y dice «Categorías al día». Si pide permiso, toca **Permitir siempre** ⚠️.
- **Las categorías que crees desde el atajo** se agregan solas.
- **Las categorías y cuentas que crees en la app** salen en un aviso en **Por clasificar**, con el botón **Poner al día**. Es un toque: iOS no deja que una app web escriba en iCloud Drive por su cuenta, pero un atajo sí puede.
- **Si no lo tocas**, todo sigue funcionando. Solo faltan esas opciones al elegir, y lo que respondas «Después» queda en **Por clasificar**.

El botón abre una dirección que [Apple documenta](https://support.apple.com/guide/shortcuts/apd624386f42/ios) para ejecutar un atajo y entregarle un texto: `shortcuts://run-shortcut?name=…&input=text&text=…`.

**Si no usas «Nuevo movimiento»**, guarda el archivo a mano: **Más → Configuración → Atajos y SMS → Guardar el archivo a mano → Guardar archivo → Guardar en Archivos → iCloud Drive → Atajos** (o **Shortcuts**). No le cambies el nombre y, si ya existe, elige **Reemplazar**.

> Hasta la versión 2.13 el archivo se llamaba `misgastos-categorias.json`. Los atajos anteriores siguen leyendo ese, sin actualizarse: la app lo detecta y te muestra en Inicio cómo cambiar el tuyo.

## 2. Atajo para SMS

Crea un atajo llamado **MisGastos SMS**, o abre el de la prueba y agrega lo que falta.

### 2A. Guardar el movimiento

Las acciones 1 a 4 son las de la prueba, con dos cambios: el número que se oculta y el nombre del archivo.

**Acción 1: «Reemplazar texto».** Oculta los números de cuenta y de tarjeta. El celular de la otra persona sí queda, para saber a quién le pagaste.

- Buscar, tal cual:

  ```text
  (?<![\d$.,P]|COP |\$ )(?!(57)?3\d{9}\b)\d{7,}
  ```

- Reemplazar con: `***`
- En: **Entrada del atajo**
- **Expresión regular**: activada ⚠️

**Acción 2: «Número aleatorio».** Entre `100000` y `999999`.

**Acción 3: «Texto».** Será el ID que une el movimiento con tu respuesta. Escribe, sin espacios: **Fecha actual**, un guion `-` y **Número aleatorio**. Toca la burbuja **Fecha actual** y elige el formato personalizado `yyyyMMddHHmmssSSS` ⚠️.

**Acción 4: «Diccionario».** Cinco elementos de tipo **Texto**:

| Clave | Valor |
| --- | --- |
| `v` | `1` |
| `tipo` | `sms` |
| `id` | **Texto** (el resultado de la acción 3) |
| `fecha` | **Fecha actual**, con formato **ISO 8601** y la hora incluida ⚠️ |
| `texto` | **Texto actualizado** (el resultado de la acción 1) |

**Acción 5: «Anexar al final».** Así aparece en iOS 27; en otras versiones puede llamarse «Agregar a archivo de texto». Es la que **agrega** texto, no la que guarda o reemplaza un archivo.

- Texto: **Diccionario**
- **Ruta de archivo**: `misgastos-movimientos.txt`
- **Crear línea nueva**: activado

Aquí el movimiento ya está a salvo. Si no respondes la pregunta, queda pendiente en la app.

### 2B. Preguntar a qué corresponde

**Acción 6: «Obtener archivo».** También puede llamarse «Obtener archivo de la carpeta» ⚠️.

- Carpeta: **Atajos**, en iCloud Drive
- Ruta: `misgastos-listas.txt`
- Si ves **Mostrar selector de documentos**, desactívalo ⚠️

**Acción 7: «Obtener diccionario de la entrada» 🍏.** Entrada: el **Archivo** de la acción 6.

**Acción 8: «Si» 🍏.** Condición: **Texto actualizado** · **contiene** · `ecibiste`. Así reconoce «Recibiste» con mayúscula o sin ella.

- Dentro de **Si**, agrega **«Obtener valor del diccionario» 🍏**: valor de la clave `ingreso`, en el diccionario de la acción 7.
- Dentro de **Si no** ⚠️, agrega otra igual, con la clave `gasto`.

**Acción 9: «Seleccionar de la lista» 🍏.** Va después de **Finalizar si** ⚠️.

- Lista: **Resultado de Si** ⚠️
- Pregunta o solicitud: `¿A qué corresponde?` ⚠️

La primera opción será **Después**.

**Acción 10: «Diccionario».** Cuatro elementos de tipo **Texto**:

| Clave | Valor |
| --- | --- |
| `v` | `1` |
| `tipo` | `respuesta` |
| `id` | **Texto** (el mismo resultado de la acción 3) |
| `categoria` | **Elemento seleccionado** (el resultado de la acción 9) ⚠️ |

**Acción 11: «archivo de texto».** Igual que la acción 5, pero con el **Diccionario** de la acción 10. Revisa que no quede puesto el de la acción 4.

### 2C. Decirle cuándo ejecutarse

Usa textos que solo aparezcan en mensajes de movimientos. Por ejemplo: `recibiste`, `compraste`, `pagaste`, `transferiste`, `retiraste` o `transferencia exitosa`. Mira tus SMS y copia las palabras de tu banco: si falta una, esos movimientos no se guardan.

> Evita filtrar **solo** por remitente: también guardaría códigos de verificación y publicidad. La app los aparta, pero quedarían escritos en el archivo.

**Con iOS 27 o posterior**

1. En el atajo, agrega una automatización **Mensaje** 🍏 con uno de los textos en **El mensaje contiene**.
2. Repite con cada texto. Un mismo atajo puede tener varias automatizaciones ⚠️.
3. Revisa que cada una quede **activada** ⚠️.
4. En la información del atajo (ⓘ), abre **Privacidad** y activa **Permitir la ejecución con el dispositivo bloqueado** 🍏.

**Con iOS 26 o anterior**

1. En **Automatización**, toca **+** y elige **Mensaje** 🍏.
2. Escribe un texto en **El mensaje contiene** y elige **Ejecutar de inmediato** ⚠️.
3. En la lista de atajos, elige **MisGastos SMS** ⚠️.
4. Repite con cada texto.

Si un SMS contiene dos de tus textos, el atajo se ejecuta dos veces. La app te preguntará si es el mismo movimiento.

### 2D. Opcional: apps que avisan sin SMS (iOS 27)

Nequi, Nu y otras apps pueden avisar con una notificación en vez de un SMS. Desde iOS 27, Atajos tiene el disparador **Notificación**: eliges la app y puedes filtrar por título, subtítulo o mensaje 🍏.

⚠️ No lo he probado en un iPhone, y las fuentes no coinciden en cuánto texto entrega. Haz primero una prueba con una sola app:

1. Duplica **MisGastos SMS** y llámalo **MisGastos avisos**.
2. Quita sus automatizaciones y agrega **Notificación**, con la app y una palabra como `recibiste` o `pagaste`.
3. En la acción 1, en vez de **Entrada del atajo**, escribe el nombre de la app, dos puntos y el **Título** y el **Mensaje** de la notificación. Por ejemplo: `Nequi: ` + **Título** + `. ` + **Mensaje**.
4. Deja `tipo` en `sms`: la app lo lee igual.
5. Espera un aviso real e importa el archivo.

Nequi avisa los envíos con el título «Envío de plata exitoso», sin decir a quién. Para ese caso usa la palabra `envío de plata`. Si la plata va a otro Nequi, el aviso dice «Envío exitoso» y **tampoco trae el valor**: usa `Envío exitoso`, y al importar la app te pregunta cuánto fue. Cuando **te llega** plata de otro Nequi, el aviso dice «ANA te envió 100»: usa `te envió`. Si pasas dinero de Nequi a un banco que te manda SMS, la app junta los dos avisos y te pregunta si fue entre tus cuentas.

Si la app está protegida con Face ID desde la pantalla de inicio, es posible que Atajos no reciba sus avisos ⚠️. No quites esa protección solo por esto. Tampoco lo actives para un banco que ya te manda SMS, o cada movimiento llegará dos veces.

### 2E. Los avisos de la app de BBVA (iOS 27)

La app de BBVA avisa de las compras, de los envíos con llave y del pago de la tarjeta de crédito, tanto de la tarjeta de crédito como de la cuenta de ahorros. La notificación trae el valor, el comercio o la persona, los últimos números de la tarjeta, la fecha y la hora, así que no hace falta el correo.

**Antes:** en la app de BBVA, revisa que las notificaciones de tus movimientos estén activadas. En **Configuración → Apps → BBVA → Notificaciones** del iPhone, permítelas.

1. En MisGastos, abre **Más → Configuración → Atajos y SMS → Crear los atajos → Avisos de BBVA** y pega el texto en Atajos.
2. Revisa el disparador **Notificación** 🍏: la app **BBVA** y los textos `exitosa`, `exitoso`, `Gracias por tu pago` (el de la tarjeta de crédito) y `recibiste`. Atajos puede crear una automatización por cada uno. No lo dejes sin texto: guardaría también los códigos y la publicidad.
3. En cada una, enciende **Automatización**. Si arriba dice «Configura "Título"» o «Configura "Subtítulo"», no se ejecuta: hay una línea vacía. Quítala con **⊖**. Si la vacía es **Título** y no tiene ese botón, toca la palabra **Título**, cámbiala por **Mensaje** y escribe ahí el texto; después quita la otra línea de **Mensaje**, que queda repetida. Al guardar, el atajo muestra **«Guardado en MisGastos»**. Después, en **ⓘ → Privacidad**, permite ejecutarlo con el iPhone bloqueado.
4. Espera el siguiente movimiento e importa.

- **Varias cuentas:** la primera vez que llegue un aviso de cada tarjeta, elige su cuenta. Después la app la reconoce por sus últimos cuatro números.
- **Pago de la tarjeta de crédito:** sale de tu cuenta, baja lo que debes y cuenta en tus gastos ese día. Las compras de la tarjeta se ven en **Cuentas → Tarjetas de crédito**.
- **Apple Pay:** si pagas con una tarjeta de BBVA desde el iPhone, llegan dos avisos. La app te pregunta si son el mismo.
- **De BBVA a otra cuenta tuya:** si el otro banco también avisa, la app junta los dos y te pregunta si fue entre tus cuentas.
- **No molestar:** no encontré si Atajos recibe los avisos silenciados ⚠️. Si falta alguno, regístralo a mano o espera el extracto.
- **Si creaste antes el atajo del correo de BBVA**, bórralo: con los dos, cada compra llega dos veces. Lo que ya guardó se puede importar.

El atajo guarda el título y el mensaje, con los números largos ocultos. La app lee bien estos avisos, pero la automatización no la he probado en un iPhone ⚠️.

## 3. Atajo para Apple Pay

Crea un atajo llamado **MisGastos Apple Pay**. Lo más rápido es duplicar el de SMS y cambiar esto:

1. **Borra** la acción «Reemplazar texto».
2. En el primer **Diccionario** (acción 4), deja estos siete elementos:

   | Clave | Valor |
   | --- | --- |
   | `v` | `1` |
   | `tipo` | `applepay` |
   | `id` | **Texto** |
   | `fecha` | **Fecha actual**, con formato **ISO 8601** y la hora |
   | `monto` | **Entrada del atajo** → **Importe** ⚠️ |
   | `comercio` | **Entrada del atajo** → **Comercio** ⚠️ |
   | `tarjeta` | **Entrada del atajo** → **Tarjeta o pase** ⚠️ |

   En los tres últimos no escribas nada: inserta la variable **Entrada del atajo**, toca la burbuja y elige la propiedad. Si la burbuja sigue diciendo solo «Entrada del atajo», llega todo junto; si está vacía o es otra variable, el pago llega sin datos.

3. **Borra** el bloque **Si** y deja una sola acción «Obtener valor del diccionario», con la clave `gasto`.
4. En «Seleccionar de la lista», usa ese valor como lista.
5. **Quita** las automatizaciones de mensajes, si se copiaron, y agrega el disparador **Transacción** 🍏 (en algunas versiones, **Cartera** o **Wallet** ⚠️). Marca solo tus tarjetas de pago.
6. Repite el permiso para ejecutarse con el iPhone bloqueado.

**Si pagas con Apple Pay y el banco también te manda un SMS**, llegarán dos avisos de la misma compra. Responde uno y elige **Después** en el otro. Al importar, la app te pregunta si son el mismo y no borra nada por su cuenta. Si te molesta, quita `compraste` de los textos del SMS.

## 4. Probar

1. Desde otro teléfono, envíate este mensaje inventado:

   ```text
   Banco Ficticio: Recibiste $50.000 de "María Ñáñez" en tu cuenta 12345678901
   ```

2. Elige una categoría. Si iOS pide permisos, toca **Permitir siempre**.
3. Bloquea el iPhone y envíalo otra vez. Es posible que la pregunta no aparezca hasta que lo desbloquees, o que no aparezca ⚠️. En los dos casos el movimiento debe quedar guardado.
4. En MisGastos, abre **Por clasificar → Importar movimientos** y toca **iCloud Drive → Atajos → misgastos-movimientos.txt**.
5. En **Por clasificar** debe haber dos movimientos de $50.000 y el número de cuenta debe verse como `***`.
6. Impórtalos y **descártalos**, porque son inventados.

Prueba Apple Pay con una compra pequeña en un datáfono. Ejecutar el atajo a mano no sirve: los datos llegan vacíos ⚠️.

Al terminar, desactiva las automatizaciones de la prueba de la fase 0 para que no se guarde todo dos veces, y borra `misgastos-prueba.txt`.

## 5. Uso diario

1. Llega el SMS o pagas. Atajos guarda el movimiento y pregunta la categoría.
2. Atajos muestra **«Guardado en MisGastos»**. Es la última acción, así que solo sale si la línea quedó en el archivo. Si no aparece, el movimiento no se guardó: anótalo a mano.
3. Cuando quieras, en MisGastos toca **Importar movimientos** y toca tu archivo. Los que ya importaste se omiten.
4. Clasifica lo que quede en **Por clasificar**.

La primera vez que uses cada tarjeta o banco, la app te pide la cuenta. Después la recuerda, y los movimientos con respuesta se guardan directamente al importar.

Si pasas dinero entre dos bancos tuyos, la app te pregunta si fue entre tus cuentas, tanto si llegan los dos avisos como si solo llega uno a tu nombre. Guarda una sola transferencia y la recuerda para la próxima vez. Si falta alguna de las dos cuentas, puedes crearla ahí mismo.

**Un SMS no confirma que el dinero haya llegado.** Revisa tu saldo en el banco. Si un mensaje trae un enlace o te pide aceptar un dinero, la app te avisa de que puede ser una estafa.

**Con No molestar o el modo Sueño,** el SMS llega y el pago se hace igual, solo que en silencio. Lo esperable es que el atajo también se ejecute, pero no lo encontré escrito en la documentación de Apple ⚠️. Compruébalo una vez: activa No molestar, envíate el mensaje de la sección 4 desde otro teléfono e importa. Si la pregunta de la categoría no aparece, el movimiento queda en **Por clasificar**.

### Cómo importa la app

El iPhone no deja que una app web abra un archivo por su cuenta: siempre pide un toque tuyo. Por eso **Importar movimientos** abre Archivos y tú tocas `misgastos-movimientos.txt`, en **iCloud Drive → Atajos**. Se importa de una vez y te lleva a lo que falta por clasificar. Archivos suele abrirse en la última carpeta que usaste ⚠️.

La otra forma es **copiar y pegar**. La eliges en **Más → Configuración → Atajos y SMS → Al importar movimientos**. El botón ejecuta el atajo, vuelves a MisGastos y tocas **Pegar movimientos** y después el globo **Pegar**. Ese globo es un permiso del iPhone y ninguna app web puede quitarlo. Copiar reemplaza lo que tenías en el portapapeles.

El atajo único **MisGastos** ya sabe copiar. Si creaste los atajos por separado, necesitas uno más, llamado exactamente **Copiar movimientos**:

- Con Apple Intelligence 🍏, toca **Más → Configuración → Atajos y SMS → Crear los atajos → Copiar movimientos** y pega el texto en Atajos.
- Sin Apple Intelligence, créalo con tres acciones: «Obtener archivo», con la ruta `misgastos-movimientos.txt`; «Obtener texto de la entrada», y «Copiar al portapapeles». En las opciones de la última, activa **Solo local** para que no pase a tus otros equipos ⚠️.

### Saber si se guardó

Los textos de la sección 7 ya incluyen el aviso. Si hiciste el atajo a mano, o antes de la versión 2.6, agrega la acción **«Mostrar notificación»** 🍏 con el texto `Guardado en MisGastos` justo después de «Agregar al archivo de texto». En el atajo único hay dos: una para Apple Pay y otra para los demás avisos.

- **No sale ningún aviso.** Revisa **Configuración → Apps → Atajos → Notificaciones**. Con No molestar puede quedar solo en el Centro de notificaciones ⚠️.
- **Atajos muestra un error.** El movimiento no se guardó. Toca el aviso para ver en qué acción falló.
- **Notificar**, el interruptor de cada automatización, solo dice que se ejecutó, no que guardó ⚠️. Puedes dejarlo apagado para no recibir dos avisos.

### Etiquetas automáticas

Si el pago o el SMS trae el comercio, la app le pone su etiqueta al clasificarlo: `AMZN Mktp US*1A2B` y `AMAZON.COM` quedan como **Amazon**. No tienes que cambiar nada en Atajos. Para ver todo lo de una etiqueta, abre **Estadísticas → Etiqueta → Ver y editar mis etiquetas**.

## 6. Vaciar el archivo

No es obligatorio, porque importar dos veces no duplica nada. Hazlo cada uno o dos meses.

1. Importa el archivo en MisGastos.
2. Haz una copia en **Más → Configuración → Copias de seguridad**.
3. Importa otra vez. Debe decir que no hay nada nuevo.
4. En **Archivos → iCloud Drive → Atajos**, mantén presionado `misgastos-movimientos.txt` y toca **Eliminar**.

Atajos crea uno nuevo con el siguiente movimiento ⚠️. El anterior queda en **Eliminados** durante 30 días ⚠️.

No borres `misgastos-listas.txt`.

## 7. Crear los atajos con una descripción

Solo con Apple Intelligence e iOS 27 🍏. En MisGastos, abre **Más → Configuración → Atajos y SMS → Crear los atajos** y toca el que quieras: se copia su texto y se abre Atajos en un atajo nuevo 🍏. Pégalo y compara el resultado con las acciones de arriba, porque puede cambiar detalles.

Incluye la pregunta de la categoría solo si activas **Preguntar la categoría**. Para eso necesitas el archivo de la sección 1.

Una app no puede instalar automatizaciones por su cuenta, y ningún enlace acepta la descripción ya escrita: por eso hay que pegarla.

**Un solo atajo para todo.** Es el que usa **Configurar paso a paso**: iOS 27 permite varias automatizaciones en el mismo atajo ⚠️. La app solo incluye las de tus bancos. Guarda cada aviso y, cuando la app lo ejecuta, copia lo guardado, por si prefieres importar pegando. No pregunta la categoría: la eliges en la app.

```text
Crea un solo atajo llamado "MisGastos" con estas automatizaciones, todas en el mismo atajo:
- Cuando reciba un mensaje que contenga "recibiste", "transferiste", "pagaste", "compraste", "retiraste" o "transferencia exitosa".
- Cuando reciba una notificación de la app Nequi, con un solo filtro: Mensaje contiene "envío de plata".
- Cuando reciba una notificación de la app Nequi, con un solo filtro: Mensaje contiene "Envío exitoso".
- Cuando reciba una notificación de la app Nequi, con un solo filtro: Mensaje contiene "te envió".
- Cuando reciba una notificación de la app Nequi, con un solo filtro: Mensaje contiene "recibiste".
- Cuando reciba una notificación de la app Nequi, con un solo filtro: Mensaje contiene "pagaste".
- Cuando reciba una notificación de la app BBVA, con un solo filtro: Título contiene "exitosa".
- Cuando reciba una notificación de la app BBVA, con un solo filtro: Título contiene "exitoso".
- Cuando reciba una notificación de la app BBVA, con un solo filtro: Título contiene "Gracias por tu pago".
- Cuando reciba una notificación de la app BBVA, con un solo filtro: Mensaje contiene "recibiste".
- Cuando haga un pago con mis tarjetas de Apple Pay.
Cada automatización de notificación lleva solo el filtro que digo. Elimina los demás: no dejes Título, Subtítulo ni Mensaje vacíos.
El atajo hace esto:
1. Si la Entrada del atajo no tiene ningún valor, obtén el texto del archivo misgastos-movimientos.txt de la carpeta Atajos de iCloud Drive, sin mostrar el selector de archivos y con la opción de mostrar un error si no se encuentra desactivada, cópialo al portapapeles solo en este iPhone y detén el atajo.
2. Genera un número aleatorio entre 100000 y 999999.
3. Crea un texto ID con la fecha actual en formato yyyyMMddHHmmssSSS, un guion y el número aleatorio.
4. Si la Entrada del atajo es un pago de Apple Pay: con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"applepay","id":"[el texto ID]","fecha":"[fecha actual en formato ISO 8601 con hora]","monto":"[la propiedad Importe de la Entrada del atajo]","comercio":"[la propiedad Comercio de la Entrada del atajo]","tarjeta":"[la propiedad Tarjeta o pase de la Entrada del atajo]"} Agrega esa línea como línea nueva al final de misgastos-movimientos.txt, en la carpeta Atajos de iCloud Drive, sin borrar lo que ya tenga. Muestra la notificación "Guardado en MisGastos". Después detén el atajo.
5. Sin usar la acción Si, crea un texto AVISO en una sola acción Texto con esta forma, aunque alguna parte quede vacía: [nombre de la app de la notificación]: [título de la notificación]. [mensaje de la notificación]. [la Entrada del atajo completa, sin elegir una propiedad].
6. En el texto AVISO, reemplaza con expresión regular (?<![\d$.,P]|COP |\$ )(?!(57)?3\d{9}\b)\d{7,} por ***
7. Con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"sms","id":"[el texto ID]","fecha":"[fecha actual en formato ISO 8601 con hora]","texto":"[el texto AVISO con los números reemplazados]"}
8. Agrega esa línea como línea nueva al final de misgastos-movimientos.txt, en la carpeta Atajos de iCloud Drive, sin borrar lo que ya tenga.
9. Muestra la notificación "Guardado en MisGastos".
No muestres nada más ni pidas confirmación.
```

Estos son los textos de los atajos por separado, con la pregunta incluida:

**Nuevo movimiento, para el Centro de control** (los pasos están en la sección 8)

```text
Crea un atajo llamado "Nuevo movimiento", sin automatización, para el Centro de control:
1. Si la Entrada del atajo tiene algún valor, guárdala como texto en el archivo misgastos-listas.txt de la carpeta Atajos de iCloud Drive, sin preguntar dónde guardar y reemplazando el archivo si ya existe; después muestra la notificación "Categorías al día" y detén el atajo. Termina ahí ese Si.
2. Crea una lista con dos elementos, Gasto e Ingreso, con mayúscula inicial. Con la acción Seleccionar de la lista, y no con un menú, pídeme elegir uno con la pregunta "¿Gasto o ingreso?". Esa palabra es el texto CLASE.
3. Pídeme un número, con decimales permitidos, con la pregunta "¿Cuánto fue?".
4. Obtén el texto del archivo misgastos-listas.txt de la carpeta Atajos de iCloud Drive, sin mostrar el selector de archivos. Ese texto es LISTAS. Después conviértelo en diccionario.
5. Sin usar la acción Si, obtén del diccionario el valor de la clave que se llama igual que el texto CLASE. Es una lista: pídeme elegir un elemento con la pregunta "¿A qué categoría corresponde?".
6. Si la categoría que elegí contiene "Crear categoría", pídeme un texto con la pregunta "¿Cómo se llama la categoría nueva?". Ese texto es NUEVA. Termina ahí ese Si: los pasos que siguen van por fuera.
7. Pídeme elegir un elemento de la lista de la clave cuentas con la pregunta "¿En efectivo o en qué cuenta?".
8. Pídeme un texto con la pregunta "¿Dónde o con quién? Puedes dejarlo vacío".
9. Genera un número aleatorio entre 100000 y 999999.
10. Crea un texto ID con la fecha actual en formato yyyyMMddHHmmssSSS, un guion y el número aleatorio.
11. Con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"manual","id":"[el texto ID]","fecha":"[fecha actual en formato ISO 8601 con hora]","operacion":"[el texto CLASE]","monto":"[el número que escribí]","categoria":"[la categoría que elegí]","nueva":"[el texto NUEVA, o nada si no lo pediste]","cuenta":"[la cuenta que elegí]","comercio":"[el texto que escribí]"}
12. Agrega esa línea como línea nueva al final de misgastos-movimientos.txt, en la carpeta Atajos de iCloud Drive, sin borrar lo que ya tenga.
13. Muestra la notificación "Guardado en MisGastos".
14. Por último, si la categoría que elegí contiene "Crear categoría": en el texto LISTAS reemplaza, sin expresión regular, la categoría que elegí por este texto, con sus comillas y su coma, cambiando cada parte entre corchetes por su valor: [la categoría que elegí]","[el texto NUEVA]. Guarda el resultado en el mismo archivo misgastos-listas.txt, sin preguntar dónde y reemplazándolo.
No abras ninguna app.
```

**SMS**

```text
Crea un solo atajo llamado "MisGastos SMS" con esta automatización:
- Cuando reciba un mensaje que contenga "recibiste", "transferiste", "pagaste", "compraste", "retiraste" o "transferencia exitosa".
El atajo hace esto:
1. En el texto del mensaje, reemplaza con expresión regular (?<![\d$.,P]|COP |\$ )(?!(57)?3\d{9}\b)\d{7,} por ***
2. Genera un número aleatorio entre 100000 y 999999.
3. Crea un texto ID con la fecha actual en formato yyyyMMddHHmmssSSS, un guion y el número aleatorio.
4. Con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"sms","id":"[el texto ID]","fecha":"[fecha actual en formato ISO 8601 con hora]","texto":"[el mensaje con los números reemplazados]"}
5. Agrega esa línea como línea nueva al final de misgastos-movimientos.txt, en la carpeta Atajos de iCloud Drive, sin borrar lo que ya tenga.
6. Muestra la notificación "Guardado en MisGastos".
7. Lee misgastos-listas.txt de la misma carpeta y conviértelo en diccionario.
8. Si el mensaje contiene "ecibiste", toma la lista de la clave ingreso. Si no, la de la clave gasto.
9. Pídeme elegir un elemento de esa lista con la pregunta "¿A qué corresponde?".
10. Con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"respuesta","id":"[el texto ID]","categoria":"[lo que elegí]"}
11. Agrega esa línea como otra línea nueva al final de misgastos-movimientos.txt.
```

**Apple Pay**

```text
Crea un solo atajo llamado "MisGastos Apple Pay" con esta automatización:
- Cuando haga un pago con mis tarjetas de Apple Pay.
El atajo hace esto:
1. Genera un número aleatorio entre 100000 y 999999.
2. Crea un texto ID con la fecha actual en formato yyyyMMddHHmmssSSS, un guion y el número aleatorio.
3. Con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"applepay","id":"[el texto ID]","fecha":"[fecha actual en formato ISO 8601 con hora]","monto":"[la propiedad Importe de la Entrada del atajo]","comercio":"[la propiedad Comercio de la Entrada del atajo]","tarjeta":"[la propiedad Tarjeta o pase de la Entrada del atajo]"}
4. Agrega esa línea como línea nueva al final de misgastos-movimientos.txt, en la carpeta Atajos de iCloud Drive, sin borrar lo que ya tenga.
5. Muestra la notificación "Guardado en MisGastos".
6. Lee misgastos-listas.txt de la misma carpeta, conviértelo en diccionario y toma la lista de la clave gasto.
7. Pídeme elegir un elemento de esa lista con la pregunta "¿A qué corresponde?".
8. Con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"respuesta","id":"[el texto ID]","categoria":"[lo que elegí]"}
9. Agrega esa línea como otra línea nueva al final de misgastos-movimientos.txt.
```

**Nequi**

```text
Crea un solo atajo llamado "MisGastos Nequi" con estas automatizaciones, todas en el mismo atajo:
- Cuando reciba una notificación de la app Nequi, con un solo filtro: Mensaje contiene "envío de plata".
- Cuando reciba una notificación de la app Nequi, con un solo filtro: Mensaje contiene "Envío exitoso".
- Cuando reciba una notificación de la app Nequi, con un solo filtro: Mensaje contiene "te envió".
- Cuando reciba una notificación de la app Nequi, con un solo filtro: Mensaje contiene "recibiste".
- Cuando reciba una notificación de la app Nequi, con un solo filtro: Mensaje contiene "pagaste".
Cada automatización de notificación lleva solo el filtro que digo. Elimina los demás: no dejes Título, Subtítulo ni Mensaje vacíos.
El atajo hace esto:
1. Crea un texto con "Nequi: ", el título de la notificación, un punto, un espacio y el mensaje de la notificación.
2. En ese texto, reemplaza con expresión regular (?<![\d$.,P]|COP |\$ )(?!(57)?3\d{9}\b)\d{7,} por ***
3. Genera un número aleatorio entre 100000 y 999999.
4. Crea un texto ID con la fecha actual en formato yyyyMMddHHmmssSSS, un guion y el número aleatorio.
5. Con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"sms","id":"[el texto ID]","fecha":"[fecha actual en formato ISO 8601 con hora]","texto":"[el texto con los números reemplazados]"}
6. Agrega esa línea como línea nueva al final de misgastos-movimientos.txt, en la carpeta Atajos de iCloud Drive, sin borrar lo que ya tenga.
7. Muestra la notificación "Guardado en MisGastos".
8. Lee misgastos-listas.txt de la misma carpeta y conviértelo en diccionario.
9. Si el mensaje contiene "ecibiste", toma la lista de la clave ingreso. Si no, la de la clave gasto.
10. Pídeme elegir un elemento de esa lista con la pregunta "¿A qué corresponde?".
11. Con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"respuesta","id":"[el texto ID]","categoria":"[lo que elegí]"}
12. Agrega esa línea como otra línea nueva al final de misgastos-movimientos.txt.
```

**Avisos de BBVA**

```text
Crea un solo atajo llamado "MisGastos BBVA" con estas automatizaciones, todas en el mismo atajo:
- Cuando reciba una notificación de la app BBVA, con un solo filtro: Título contiene "exitosa".
- Cuando reciba una notificación de la app BBVA, con un solo filtro: Título contiene "exitoso".
- Cuando reciba una notificación de la app BBVA, con un solo filtro: Título contiene "Gracias por tu pago".
- Cuando reciba una notificación de la app BBVA, con un solo filtro: Mensaje contiene "recibiste".
Cada automatización de notificación lleva solo el filtro que digo. Elimina los demás: no dejes Título, Subtítulo ni Mensaje vacíos.
El atajo hace esto:
1. Crea un texto con "BBVA: ", el título de la notificación, un punto, un espacio y el mensaje de la notificación.
2. En ese texto, reemplaza con expresión regular (?<![\d$.,P]|COP |\$ )(?!(57)?3\d{9}\b)\d{7,} por ***
3. Genera un número aleatorio entre 100000 y 999999.
4. Crea un texto ID con la fecha actual en formato yyyyMMddHHmmssSSS, un guion y el número aleatorio.
5. Con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"sms","id":"[el texto ID]","fecha":"[fecha actual en formato ISO 8601 con hora]","texto":"[el texto con los números reemplazados]"}
6. Agrega esa línea como línea nueva al final de misgastos-movimientos.txt, en la carpeta Atajos de iCloud Drive, sin borrar lo que ya tenga.
7. Muestra la notificación "Guardado en MisGastos".
8. Lee misgastos-listas.txt de la misma carpeta y conviértelo en diccionario.
9. Si el mensaje contiene "ecibiste", toma la lista de la clave ingreso. Si no, la de la clave gasto.
10. Pídeme elegir un elemento de esa lista con la pregunta "¿A qué corresponde?".
11. Con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"respuesta","id":"[el texto ID]","categoria":"[lo que elegí]"}
12. Agrega esa línea como otra línea nueva al final de misgastos-movimientos.txt.
```

**Copiar movimientos**

```text
Crea un atajo llamado "Copiar movimientos":
1. Obtén el archivo misgastos-movimientos.txt de la carpeta Atajos de iCloud Drive, sin mostrar el selector de archivos y con la opción de mostrar un error si no se encuentra desactivada.
2. Obtén el texto de ese archivo.
3. Copia el texto al portapapeles, solo en este iPhone.
No cambies ni borres el archivo, y no muestres nada.
```

### Pasarlos a otro iPhone

Desde iOS 27, un atajo compartido lleva sus automatizaciones, y llegan **desactivadas** ⚠️. Cuando el tuyo funcione, ábrelo y toca **Compartir → Copiar enlace de iCloud** 🍏. Quien tenga el enlace puede ver el contenido del atajo, así que revisa antes que no lleve nombres ni teléfonos. En el otro iPhone, abre el enlace, toca **Agregar atajo** y enciende sus automatizaciones.

Si el enlace se pone en la app, en `ENLACES` de `src/dominio/textosAtajos.ts`, **Configurar paso a paso** lo abre directamente: ya no hay que pegar ningún texto ni tener Apple Intelligence.

## 8. Anotar un gasto o un ingreso desde el Centro de control

El atajo **Nuevo movimiento** te pregunta, uno por uno, si fue gasto o ingreso, cuánto, la categoría, si fue en efectivo o en qué cuenta, y dónde o con quién. No abre MisGastos: guarda la respuesta en el mismo archivo, con la fecha y la hora de ese momento.

**Configurar paso a paso** lo incluye al final. Para agregarlo aparte, abre **Más → Configuración → Atajos y SMS → Crear los atajos → Nuevo movimiento**. Son tres pasos:

1. **Agrega el atajo.** Se copia el texto: pégalo en Atajos y envíalo. Debe quedar con el nombre **Nuevo movimiento**.
2. **Mándale tus categorías.** Un toque abre Atajos, que las guarda y avisa «Categorías al día». Acepta los permisos que pida.
3. **Ponlo en el Centro de control.** Desliza desde la esquina superior derecha, toca **+** arriba a la izquierda y después **Agregar un control** 🍏. Elige **Atajo**, toca **Elegir** y selecciona **Nuevo movimiento** 🍏.

La próxima vez que importes, el movimiento entra completo: con su categoría y su cuenta. Un gasto lleva además el 4x1000 si esa cuenta lo cobra; un ingreso nunca. Si falta un dato, queda en **Por clasificar**. Si además llega el SMS de ese movimiento, la app te pregunta si son el mismo.

- **Para crear una categoría**, elige **+ Crear categoría** y escribe el nombre. La app la crea al importar, con un ícono genérico que puedes cambiar en **Más → Configuración → Categorías**. El atajo la agrega de una vez a su propia lista: la próxima vez ya sale entre las opciones.
- **Si tenías «Nuevo gasto»**, de una versión anterior a la 2.11, sigue funcionando, pero solo anota gastos. Agrega el nuevo, pruébalo y borra el anterior.
- Con el iPhone bloqueado puede pedirte Face ID antes de preguntar ⚠️.
- El mismo atajo sirve en el **botón de acción**, en la pantalla de inicio o con «Oye Siri, Nuevo movimiento» ⚠️.

## Si algo falla

| Qué ves | Qué revisar |
| --- | --- |
| Llegó el aviso del banco, pero no «Guardado en MisGastos» | La automatización no se ejecutó o falló. Revisa que esté encendida, sin líneas vacías, y que en **ⓘ → Privacidad** se permita con el iPhone bloqueado |
| Te llegó plata de otro Nequi y no se ejecutó | Al atajo le falta el texto `te envió`. Lo trae desde la versión 2.11.2. Toca **Cambia el atajo «MisGastos»** en Inicio; si no aparece, búscalo en **Más** como «Que los pagos se anoten solos» |
| «Error de conversión» o «no pudo convertir de Texto a Diccionario» | Lo creó una versión anterior a la 2.9.6. Actualiza la app, vuelve a agregar el atajo y borra el que falla. Ese aviso no se guardó: anótalo a mano |
| «Llegó un aviso, pero sin texto» | El atajo trató el SMS como una notificación. En la acción **Texto** que tiene `:` y `.`, agrega al final un punto, un espacio y **Entrada del atajo**. O actualiza la app y vuelve a agregar el atajo |
| «El archivo no existe» al importar | Todavía no se ha guardado ningún movimiento: el archivo se crea con el primero. Toca **OK** y espera al próximo aviso. Desde la versión 2.11.1, el atajo nuevo ya no muestra ese error |
| **Importar movimientos** abre la app Atajos y se queda ahí | Está elegido copiar y pegar. En **Más → Configuración → Atajos y SMS → Al importar movimientos**, toca **Tocar el archivo** |
| La app no encuentra nada en el archivo | Elegiste otro archivo, o la automatización está desactivada |
| «Configura "Título"» o «Configura "Subtítulo"» para activar esta automatización | Hay un filtro vacío. Toca **⊖** en esa línea, o mira la sección 2E si no tiene ese botón |
| La pregunta de la categoría sale vacía o da error | Falta `misgastos-listas.txt` o se dañó. En **Más → Configuración → Atajos y SMS**, toca **Mandarlas otra vez** |
| «No se encontró el atajo» al mandar las categorías | En Atajos debe llamarse **Nuevo movimiento**, sin un número al final. Si quedó otro igual, borra el anterior |
| Todo queda por clasificar aunque respondiste | En la acción 10, `id` debe usar el mismo **Texto** que la acción 4 |
| «No entendí este mensaje» | Pega el SMS en **Más → Configuración → Atajos y SMS → Probar un SMS** y ajusta la frase |
| Una línea no se entiende | El archivo quedó cortado o con otro texto. Actualiza la app e importa otra vez: si ahora la entiende, reemplaza la anterior. Si no, decide tú |
| «Apple Pay avisó de un pago, pero sin datos» | Ejecutaste el atajo a mano, o `monto`, `comercio` y `tarjeta` no salen de **Entrada del atajo** (acción 2 de la sección 3). También puede pasar de vez en cuando con pagos reales ⚠️: completa los datos a mano |
| Un pago rechazado aparece | Atajos también avisa de esos ⚠️. Descártalo |

## Formato del archivo

Una línea JSON por evento. Estos ejemplos son inventados:

```json
{"v":"1","tipo":"applepay","id":"20260115183012345-482913","fecha":"2026-01-15T18:30:12-05:00","monto":"$ 45.900,00","comercio":"Tienda Ejemplo","tarjeta":"Tarjeta Ejemplo"}
{"v":"1","tipo":"sms","id":"20260115190500120-771204","fecha":"2026-01-15T19:05:00-05:00","texto":"Recibiste $50.000 de PERSONA PRUEBA"}
{"v":"1","tipo":"respuesta","id":"20260115190500120-771204","categoria":"Ventas"}
{"v":"1","tipo":"manual","id":"20260115201000450-118306","fecha":"2026-01-15T20:10:00-05:00","monto":"12500","categoria":"Mercado","cuenta":"Efectivo","comercio":"Tienda Ejemplo"}
```

## Fuentes

- Apple: [Agregar automatizaciones](https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios), [Disparadores de comunicación](https://support.apple.com/guide/shortcuts/communication-triggers-apdd711f9dff/ios), [Disparadores de transacción](https://support.apple.com/en-gb/guide/shortcuts/apd65c67538a/ios), [Disparadores de evento, con Notificación](https://support.apple.com/en-ca/guide/shortcuts/apd932ff833f/ios), [Diccionarios](https://support.apple.com/es-lamr/guide/shortcuts/apd43b69f337/9.0/ios/26), [Listas](https://support.apple.com/es-lamr/guide/shortcuts/apd4dcacc115/9.0/ios/26), [Acción Si](https://support.apple.com/guide/shortcuts/use-if-actions-apd83dcd1b51/ios), [Disparadores de ajustes, con App](https://support.apple.com/en-euro/guide/shortcuts/apde31e9638b/9.0/ios/26), [Atajo en la pantalla de inicio](https://support.apple.com/guide/shortcuts/add-a-shortcut-to-the-home-screen-apd735880972/ios), [Apple Intelligence en Atajos](https://support.apple.com/guide/shortcuts/use-apple-intelligence-in-shortcuts-tpg3vrvwmclv/ios), [Atajos en el Centro de control](https://support.apple.com/guide/shortcuts/run-shortcuts-from-control-center-apd06a9201d4/ios)
- Terceros: [avisos que no llegan a Atajos](https://notikeep.app/en/ios-27-notification-automation-not-working/), [varias automatizaciones en un atajo](https://www.macstories.net/stories/ios-and-ipados-27-review/13/), [Obtener archivo de la carpeta](https://matthewcassinelli.com/actions/get-file-from-folder/), [Agregar a archivo de texto](https://matthewcassinelli.com/actions/append-to-text-file/), [avisos y alertas de BBVA Colombia](https://www.bbva.com.co/personas/blog/educacion-financiera/seguridad/consejos-seguridad-financiera-vacaciones.html), [fallos del disparador de transacciones](https://developer.apple.com/forums/thread/765516)
