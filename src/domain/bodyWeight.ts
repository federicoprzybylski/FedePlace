import { toKey } from "./calendar";

export interface WeightEntry {
  date: string; // YYYY-MM-DD
  kg: number;
  at: number; // cuándo se cargó (ms)
}

export const MIN_KG = 20;
export const MAX_KG = 400;
export const isValidWeight = (kg: number) => kg >= MIN_KG && kg <= MAX_KG;

/** Un registro por día: si ya cargaste hoy, se reemplaza. Queda ordenado de más viejo a más nuevo. */
export function recordWeight(entries: WeightEntry[], kg: number, now = new Date()): WeightEntry[] {
  const date = toKey(now);
  return [...entries.filter((e) => e.date !== date), { date, kg, at: now.getTime() }].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
}

export const currentWeight = (entries: WeightEntry[]): WeightEntry | null => entries[entries.length - 1] ?? null;

/** Diferencia con el registro anterior (null si hay menos de dos). */
export function weightChange(entries: WeightEntry[]): number | null {
  if (entries.length < 2) return null;
  return Math.round((entries[entries.length - 1].kg - entries[entries.length - 2].kg) * 100) / 100;
}
