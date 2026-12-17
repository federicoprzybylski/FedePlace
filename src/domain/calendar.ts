import type { Card } from "./card";

export const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
export const MONTHS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

// Las fechas se guardan como "YYYY-MM-DD" en hora local: sin husos horarios, sin sorpresas.
export const toKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** La semana empieza el lunes. */
export const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

/** 6 semanas completas (42 días) que cubren el mes, para que la grilla no cambie de alto. */
export function monthGrid(year: number, month: number): Date[] {
  const start = startOfWeek(new Date(year, month, 1));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function weekDays(anchor: Date): Date[] {
  const start = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

/**
 * Asigna (o quita, con null) la fecha y la hora de una tarjeta. Función pura.
 * time: undefined conserva la hora actual, null la quita. Sin fecha no hay hora.
 */
export function setDueDate(cards: Card[], id: string, due: string | null, time?: string | null): Card[] {
  return cards.map((c) => {
    if (c.id !== id) return c;
    const { dueDate: _date, dueTime, ...rest } = c;
    if (!due) return rest;
    const nextTime = time === undefined ? dueTime : time;
    return nextTime ? { ...rest, dueDate: due, dueTime: nextTime } : { ...rest, dueDate: due };
  });
}
