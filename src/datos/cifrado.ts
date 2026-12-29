/** Copia cifrada: PBKDF2-SHA-256 para derivar la clave y AES-GCM de 256 bits. */
export const ITERACIONES = 600_000;
export const CLAVE_MINIMA = 8;

export interface Sobre {
  app: 'MisGastos';
  cifrado: true;
  formato: 1;
  iteraciones: number;
  sal: string;
  iv: string;
  contenido: string;
}

export class ClaveIncorrecta extends Error {
  constructor() {
    super('La contraseña no es correcta o el archivo está dañado.');
  }
}

function aBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const deBase64 = (texto: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));

async function derivar(clave: string, sal: Uint8Array<ArrayBuffer>, iteraciones: number): Promise<CryptoKey> {
  // NFC: "ñ" puede escribirse de dos formas y deben dar la misma clave.
  const base = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(clave.normalize('NFC')), 'PBKDF2', false, ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

export async function cifrar(texto: string, clave: string, iteraciones = ITERACIONES): Promise<Sobre> {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const llave = await derivar(clave, sal, iteraciones);
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, llave, new TextEncoder().encode(texto));
  return {
    app: 'MisGastos', cifrado: true, formato: 1, iteraciones,
    sal: aBase64(sal), iv: aBase64(iv), contenido: aBase64(new Uint8Array(cifrado)),
  };
}

export async function descifrar(sobre: Sobre, clave: string): Promise<string> {
  try {
    const llave = await derivar(clave, deBase64(sobre.sal), sobre.iteraciones);
    const plano = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: deBase64(sobre.iv) }, llave, deBase64(sobre.contenido),
    );
    return new TextDecoder().decode(plano);
  } catch {
    throw new ClaveIncorrecta();
  }
}
