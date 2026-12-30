import type { ComponentChildren } from 'preact';
import {
  Baby, Banknote, Beer, Bike, BookOpen, Briefcase, Bus, Camera, Car, Church, Coffee, Coins, CreditCard, Droplet,
  Dumbbell, Ellipsis, Flame, Fuel, Gamepad2, Gift, GraduationCap, Hammer, HandHeart, HeartPulse, House, Key, Landmark,
  Laptop, Music, Palette, PawPrint, Percent, PiggyBank, Pill, Pizza, Plane, Receipt, Repeat, Scissors, ShieldCheck,
  Shirt, ShoppingCart, Smartphone, Sofa, Sprout, Store, Ticket, TrendingUp, Tv, Umbrella, Users, Utensils, Wallet,
  Wifi, Wrench, Zap, type LucideIcon,
} from 'lucide-preact';
import bancolombia from '../bancos/bancolombia.webp';
import bbva from '../bancos/bbva.webp';
import daviplata from '../bancos/daviplata.webp';
import davivienda from '../bancos/davivienda.webp';
import nequi from '../bancos/nequi.webp';
import { bancoDeCuenta, type Banco } from '../dominio/bancos';
import type { Color, Cuenta, TipoCuenta } from '../dominio/tipos';

const LOGOS: Record<Banco, string> = { bancolombia, bbva, daviplata, davivienda, nequi };

/** La clave se guarda en los datos: se pueden agregar iconos, pero no renombrar claves. */
export const ICONOS: Record<string, LucideIcon> = {
  carrito: ShoppingCart, cubiertos: Utensils, cafe: Coffee, pizza: Pizza, cerveza: Beer,
  bus: Bus, carro: Car, gasolina: Fuel, bici: Bike, avion: Plane,
  casa: House, llave: Key, sofa: Sofa, rayo: Zap, gota: Droplet, llama: Flame, wifi: Wifi, celular: Smartphone, tv: Tv,
  corazon: HeartPulse, pastilla: Pill, pesa: Dumbbell, tijeras: Scissors, camiseta: Shirt,
  birrete: GraduationCap, libro: BookOpen, computador: Laptop, paleta: Palette, camara: Camera,
  boleta: Ticket, musica: Music, juegos: Gamepad2, regalo: Gift, sombrilla: Umbrella,
  bebe: Baby, familia: Users, mascota: PawPrint, planta: Sprout, iglesia: Church, donacion: HandHeart,
  martillo: Hammer, herramienta: Wrench, repetir: Repeat, escudo: ShieldCheck, recibo: Receipt,
  banco: Landmark, porcentaje: Percent, tarjeta: CreditCard, billetera: Wallet, billete: Banknote, monedas: Coins,
  alcancia: PiggyBank, inversion: TrendingUp, maletin: Briefcase, tienda: Store, puntos: Ellipsis,
};

const ICONO_CUENTA: Record<TipoCuenta, string> = {
  efectivo: 'billete', banco: 'banco', billetera: 'celular', tarjeta: 'tarjeta',
};

export function Icono({ nombre, tam = 20 }: { nombre: string; tam?: number }) {
  const Dibujo = ICONOS[nombre] ?? Ellipsis;
  return <Dibujo size={tam} strokeWidth={2} aria-hidden="true" />;
}

export function Ficha({ icono, color, tam = 40 }: { icono: string; color: Color; tam?: number }) {
  return (
    <span class="ficha" style={{ '--c': `var(--c-${color})`, width: `${tam}px`, height: `${tam}px` }}>
      <Icono nombre={icono} tam={Math.round(tam * 0.5)} />
    </span>
  );
}

export type Tono = 'coral' | 'azul' | 'violeta' | 'verde' | 'ambar' | 'cielo' | 'rosa' | 'gris';
/** Acceso a una parte de la app. */
export const Burbuja = ({ tono, children }: { tono: Tono; children: ComponentChildren }) => <span class={`burbuja ${tono}`} aria-hidden="true">{children}</span>;

/** Dibujos llenos de la barra de abajo. */
export const CasaLlena = () => (
  <svg viewBox="0 0 24 24" width="25" height="25" fill="currentColor" aria-hidden="true"><path d="M11 2.9a1.55 1.55 0 0 1 2 0l8 6.85a1.05 1.05 0 0 1-.68 1.85h-.82V18.7a2.3 2.3 0 0 1-2.3 2.3h-2.45v-4.9a1.5 1.5 0 0 0-1.5-1.5h-2.5a1.5 1.5 0 0 0-1.5 1.5V21H6.8a2.3 2.3 0 0 1-2.3-2.3v-7.1h-.82A1.05 1.05 0 0 1 3 9.75z" /></svg>
);
export const TarjetaLlena = () => (
  <svg viewBox="0 0 24 24" width="25" height="25" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M2 8.4V7.2a2.7 2.7 0 0 1 2.7-2.7h14.6A2.7 2.7 0 0 1 22 7.2v1.2zm0 2.5h20v5.9a2.7 2.7 0 0 1-2.7 2.7H4.7A2.7 2.7 0 0 1 2 16.8zm3.6 3.9a.95.95 0 0 0 0 1.9h2.6a.95.95 0 0 0 0-1.9z" /></svg>
);

/** El ícono del banco si se reconoce por el nombre de la cuenta; si no, el genérico de su tipo. */
export function IconoCuenta({ cuenta, ficha }: { cuenta: Pick<Cuenta, 'nombre' | 'tipo' | 'color'>; ficha?: boolean }) {
  const banco = cuenta.tipo === 'efectivo' ? null : bancoDeCuenta(cuenta.nombre);
  const tam = ficha ? 40 : 24;
  if (banco) return <img class="logo" src={LOGOS[banco]} width={tam} height={tam} alt="" />;
  return ficha ? <Ficha icono={ICONO_CUENTA[cuenta.tipo]} color={cuenta.color} /> : <span class="mini ficha" style={{ '--c': `var(--c-${cuenta.color})` }}><Icono nombre={ICONO_CUENTA[cuenta.tipo]} tam={18} /></span>;
}
