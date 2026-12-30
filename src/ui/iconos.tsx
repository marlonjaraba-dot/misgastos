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
    <span class="ficha" style={{ '--c': `var(--c-${color})`, '--s': `var(--s-${color})`, width: `${tam}px`, height: `${tam}px` }}>
      <Icono nombre={icono} tam={Math.round(tam * 0.5)} />
    </span>
  );
}

/** El ícono del banco si se reconoce por el nombre de la cuenta; si no, el genérico de su tipo. */
export function IconoCuenta({ cuenta, ficha }: { cuenta: Pick<Cuenta, 'nombre' | 'tipo' | 'color'>; ficha?: boolean }) {
  const banco = cuenta.tipo === 'efectivo' ? null : bancoDeCuenta(cuenta.nombre);
  const tam = ficha ? 40 : 24;
  if (banco) return <img class="logo" src={LOGOS[banco]} width={tam} height={tam} alt="" />;
  return ficha ? <Ficha icono={ICONO_CUENTA[cuenta.tipo]} color={cuenta.color} /> : <span class="mini ficha" style={{ '--s': `var(--s-${cuenta.color})` }}><Icono nombre={ICONO_CUENTA[cuenta.tipo]} tam={18} /></span>;
}
