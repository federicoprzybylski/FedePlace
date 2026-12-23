/** Balance personal. La clave empieza sin "fp:", así que entra en "Guardar datos". */
export interface Mov { id: string; tipo: "ingreso" | "gasto"; nombre: string; minor: number; fecha: string; fijoId?: string }
export interface Fijo { id: string; nombre: string; dia: number; desde: string } // desde = "AAAA-MM"
export interface Balance { movs: Mov[]; fijos: Fijo[] }

const KEY = "fedeplace_balance_v1";

export function load(): Balance {
  const raw = localStorage.getItem(KEY);
  if (!raw) return { movs: [], fijos: [] };
  return JSON.parse(raw) as Balance;
}
export const save = (b: Balance) => localStorage.setItem(KEY, JSON.stringify(b));

/** Acepta "15000", "15.000", "15.000,50" y "15000.50". Devuelve centavos (0 = inválido). */
export function parseMonto(raw: string): number {
  let s = raw.replace(/[$\s]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

export const saldo = (b: Balance) =>
  b.movs.reduce((t, m) => t + (m.tipo === "ingreso" ? m.minor : -m.minor), 0);

/** Gastos fijos del mes actual que todavía no se descontaron. */
export function fijosPendientes(b: Balance, hoy: string): Fijo[] {
  const mes = hoy.slice(0, 7);
  return b.fijos.filter(
    (f) => f.desde <= mes && !b.movs.some((m) => m.fijoId === f.id && m.fecha.startsWith(mes)),
  );
}
