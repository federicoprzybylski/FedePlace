import type { BoardId, Card } from "./card";
import { toKey } from "./calendar";

export type NotificationKind = "today" | "tomorrow" | "doing";

export interface Notification {
  id: string;
  kind: NotificationKind;
  title: string;
  board: BoardId;
  color: string;
  time?: string; // "HH:00" si la tarea tiene hora
}

/**
 * Notificaciones de Inicio: tareas agendadas para hoy o mañana (ambos tableros,
 * salvo las finalizadas) y tareas "En proceso" del Kanban. Función pura.
 */
export function buildNotifications(
  cards: { board: BoardId; card: Card }[],
  now = new Date(),
): Notification[] {
  const today = toKey(now);
  const tomorrow = toKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const rank: Record<NotificationKind, number> = { today: 0, tomorrow: 1, doing: 2 };
  const list: Notification[] = [];

  for (const { board, card } of cards) {
    if (card.status === "done") continue;
    let kind: NotificationKind | null = null;
    if (card.dueDate === today) kind = "today";
    else if (card.dueDate === tomorrow) kind = "tomorrow";
    else if (board === "kanban" && card.status === "doing") kind = "doing";
    if (!kind) continue;
    list.push({
      id: `${board}:${card.id}`,
      kind,
      title: card.title,
      board,
      color: card.color,
      time: kind === "doing" ? undefined : card.dueTime,
    });
  }

  // Dentro de cada grupo: primero las que tienen hora, de la más temprana a la más tardía.
  return list.sort(
    (a, b) => rank[a.kind] - rank[b.kind] || (a.time ?? "99").localeCompare(b.time ?? "99"),
  );
}

const SYNODIC_DAYS = 29.530588853;
const NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14);
const PHASES = [
  "Luna nueva",
  "Luna creciente",
  "Cuarto creciente",
  "Gibosa creciente",
  "Luna llena",
  "Gibosa menguante",
  "Cuarto menguante",
  "Luna menguante",
];

/** Fase lunar aproximada: p va de 0 (nueva) a 1, pasando por 0.5 (llena). */
export function moonPhase(date: Date): { p: number; name: string } {
  const days = (date.getTime() - NEW_MOON_MS) / 86_400_000;
  const p = (((days % SYNODIC_DAYS) + SYNODIC_DAYS) % SYNODIC_DAYS) / SYNODIC_DAYS;
  return { p, name: PHASES[Math.round(p * 8) % 8] };
}
