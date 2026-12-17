export type BoardId = "kanban" | "backlog";
export type Status = "prep" | "doing" | "done";

export interface Card {
  id: string;
  title: string;
  status: Status;
  color: string; // id de COLORS
  dueDate?: string; // fecha límite "YYYY-MM-DD" (hora local); la asigna el Calendario
  dueTime?: string; // hora "HH:00"; solo tiene sentido junto con dueDate
}

export const STATUSES: readonly { id: Status; label: string }[] = [
  { id: "prep", label: "Preparación" },
  { id: "doing", label: "En proceso" },
  { id: "done", label: "Finalizado" },
];

export { COLORS, colorHex } from "./palette";

/** Mueve una tarjeta a `status` en la posición `index` de esa columna. Función pura. */
export function moveCard(cards: Card[], id: string, status: Status, index: number): Card[] {
  const moved = cards.find((c) => c.id === id);
  if (!moved) return cards;
  const rest = cards.filter((c) => c.id !== id);
  const column = rest.filter((c) => c.status === status);
  const updated = { ...moved, status };
  if (column.length === 0) return [...rest, updated];
  const at = Math.min(Math.max(index, 0), column.length);
  const pos = at === column.length ? rest.indexOf(column[at - 1]) + 1 : rest.indexOf(column[at]);
  return [...rest.slice(0, pos), updated, ...rest.slice(pos)];
}
