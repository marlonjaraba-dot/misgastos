# Fase 0: prueba de Atajos

> Esta prueba ya cumplió su objetivo. Para las automatizaciones definitivas sigue la [guía de Atajos](atajos.md).

Objetivo: comprobar en tu iPhone que Atajos puede guardar un pago con Apple Pay y un SMS como una línea en un archivo de iCloud Drive. Todavía no pregunta categorías ni se conecta con la app; eso llega en la fase 2.

Cada línea debe quedar así (ejemplo ficticio):

```json
{"v":"1","tipo":"sms","id":"20260115183012345-482913","fecha":"2026-01-15T18:30:12-05:00","texto":"Recibiste $50.000 de PERSONA PRUEBA"}
```

**Señales usadas en esta guía**

- 🍏 Lo dice la guía de Apple. La consulté con un buscador, en extractos, porque desde la sesión de desarrollo no se podía abrir support.apple.com.
- ⚠️ No lo pude confirmar con Apple. Sale de guías de terceros o de cómo ha funcionado Atajos. Si en tu iPhone se ve distinto, dímelo.

Los nombres de las acciones cambian un poco según la versión y la región. Si no encuentras una, busca la palabra que aparece entre comillas.

## Antes de empezar

1. Mira tu versión en **Configuración → General → Información → Versión de iOS**. Desde iOS 27 las automatizaciones se crean dentro de cada atajo 🍏; hasta iOS 26 tienen su propia pestaña 🍏.
2. En **Archivos → iCloud Drive** debe existir la carpeta **Atajos** (o **Shortcuts**). Si no está, se crea al guardar el primer archivo ⚠️.

## Prueba 1: SMS

Empieza por esta, porque la puedes repetir sin gastar dinero.

### 1A. Crear la automatización

**Con iOS 27 o posterior**

1. Abre **Atajos** y toca **+** para crear un atajo.
2. Toca **Automatización** y elige **Mensaje** 🍏.
3. En **El mensaje contiene** escribe `PRUEBA MISGASTOS`. Deja el remitente vacío 🍏.
4. Revisa que la automatización quede **activada** ⚠️. Algunas guías dicen que nace apagada.

**Con iOS 26 o anterior**

1. Abre **Atajos → Automatización → +** y elige **Mensaje**.
2. En **El mensaje contiene** escribe `PRUEBA MISGASTOS`. Deja el remitente vacío 🍏.
3. Elige **Ejecutar de inmediato** (o **Ejecutar inmediatamente**) y toca **Siguiente** ⚠️.
4. Toca **Crear nuevo atajo** (o **Nueva automatización en blanco**) ⚠️.

### 1B. Agregar las 4 acciones, en este orden

**Acción 1: «Reemplazar texto».** Oculta los números de cuenta.

- Buscar: `(?<![\d$.,]|COP |\$ )\d{7,}` (cópialo de aquí tal cual)
- Reemplazar con: `***`
- En: la variable **Entrada del atajo**
- Abre las opciones de la acción y activa **Expresión regular** ⚠️

**Acción 2: «Número aleatorio».** Entre `100000` y `999999`.

**Acción 3: «Diccionario».** Agrega 5 elementos de tipo **Texto**:

| Clave | Valor |
| --- | --- |
| `v` | `1` |
| `tipo` | `sms` |
| `id` | **Fecha actual**, un guion `-` y **Número aleatorio** |
| `fecha` | **Fecha actual** |
| `texto` | **Texto actualizado** (el resultado de la acción 1) |

Para el formato de las fechas, toca la burbuja **Fecha actual** ya puesta ⚠️:

- En `id`: formato **Personalizado**, con `yyyyMMddHHmmssSSS`
- En `fecha`: formato **ISO 8601**, con la hora incluida

**Acción 4: «archivo de texto».** Elige la que **agrega** texto (Agregar, Añadir o Adjuntar a archivo de texto), no la que guarda o reemplaza un archivo.

- Texto: la variable **Diccionario**
- Ruta del archivo: `misgastos-prueba.txt`
- **Crear línea nueva**: activado ⚠️

### 1C. Permitir que funcione con el iPhone bloqueado

- **iOS 27:** en el atajo, toca **Editar → botón de información (ⓘ) → Privacidad** y activa la opción de permitir la ejecución con el dispositivo bloqueado 🍏. Si ves **Confirmar antes de ejecutar**, desactívala ⚠️.
- **iOS 26 o anterior:** basta con **Ejecutar de inmediato** ⚠️.

### 1D. Probar

Desde **otro teléfono**, envíate este mensaje por SMS o iMessage. Tiene a propósito comillas, tildes, un salto de línea y un número de cuenta falso:

```text
PRUEBA MISGASTOS: Recibiste $50.000 de "María Ñáñez"
en tu cuenta 12345678901
```

1. Envíalo con tu iPhone **desbloqueado**. Si iOS pide permisos, elige **Permitir siempre**.
2. Bloquea el iPhone, espera un minuto y envíalo **otra vez**.
3. Abre **Archivos → iCloud Drive → Atajos → misgastos-prueba.txt**.

Debe haber **dos líneas**, cada una con un `id` distinto. El número de cuenta debe verse como `***` y el salto de línea como `\n`.

## Prueba 2: Apple Pay

### 2A. Crear la automatización

Igual que en 1A, pero elige el disparador **Transacción** 🍏. En algunas versiones aparece como **Cartera** o **Wallet** ⚠️. Marca solo tus tarjetas de pago, no pases ni tarjetas de transporte.

### 2B. Agregar las 3 acciones

**Acción 1: «Número aleatorio».** Entre `100000` y `999999`.

**Acción 2: «Diccionario».** Agrega 7 elementos de tipo **Texto**:

| Clave | Valor |
| --- | --- |
| `v` | `1` |
| `tipo` | `applepay` |
| `id` | igual que en la prueba 1 |
| `fecha` | igual que en la prueba 1 |
| `monto` | **Entrada del atajo** → toca la burbuja → **Importe** ⚠️ |
| `comercio` | **Entrada del atajo** → toca la burbuja → **Comercio** ⚠️ |
| `tarjeta` | **Entrada del atajo** → toca la burbuja → **Tarjeta o pase** ⚠️ |

**Acción 3: «archivo de texto».** Igual que en la prueba 1, con el mismo archivo `misgastos-prueba.txt`.

Después repite el paso **1C** en este atajo.

### 2C. Probar

Haz una compra pequeña **en un datáfono** acercando el iPhone. Ejecutar el atajo a mano no sirve: los datos llegan vacíos ⚠️. Las compras por internet no lo activan ⚠️. La línea puede tardar si el banco se demora en avisarle a Cartera ⚠️.

## Qué contarme

1. Tu versión de iOS.
2. SMS desbloqueado: ¿apareció la línea?
3. SMS bloqueado: ¿apareció la línea sin tocar nada?
4. ¿Cada registro quedó en **una sola línea**, con `\n` y `\"` dentro del texto?
5. ¿Se ocultó el número de cuenta?
6. Apple Pay: ¿llegaron monto, comercio, tarjeta y fecha?
7. Cómo se escribe exactamente el `monto` (símbolos, puntos, comas y espacios). Cambia los dígitos si quieres, pero conserva el formato.

**No pegues SMS reales de tu banco sin cambiar nombres, montos y números.** Para la fase 2 también necesitaré uno o dos ejemplos anonimizados por banco: compra, transferencia enviada, transferencia recibida y un mensaje que se deba ignorar.

## Al terminar

Borra `misgastos-prueba.txt` y desactiva la automatización de SMS de prueba. Las automatizaciones definitivas usarán otro archivo.

## Límites conocidos

- Un foro de desarrolladores de Apple reporta que el disparador de transacciones a veces falla por tiempo de espera y que también se activa con pagos **rechazados** ⚠️. Por eso todo quedará como pendiente hasta que tú lo confirmes.
- Un SMS detectado no confirma que el dinero haya llegado.

## Fuentes

- Apple: [Agregar automatizaciones](https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios), [Disparadores de comunicación](https://support.apple.com/guide/shortcuts/communication-triggers-apdd711f9dff/ios), [Disparadores de transacción](https://support.apple.com/en-gb/guide/shortcuts/apd65c67538a/ios), [Diccionarios](https://support.apple.com/guide/shortcuts/dictionaries-apd43b69f337/ios)
- Terceros: [Agregar a archivo de texto](https://matthewcassinelli.com/actions/append-to-text-file/), [fallos del disparador de transacciones](https://developer.apple.com/forums/thread/765516), [nombres de los menús en español](https://github.com/blandisc/centavo-ios/pull/28)
