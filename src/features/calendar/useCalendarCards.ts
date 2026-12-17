import { useCallback, useMemo, useState } from "react";
import type { BoardId, Card } from "../../domain/card";
import { setDueDate } from "../../domain/calendar";
import { cardRepository } from "../../data/repositories/cardRepository";

export interface CalCard extends Card {
  board: BoardId;
  key: string; // único entre tableros
}

const BOARDS: BoardId[] = ["kanban", "backlog"];

/** Lee las tarjetas de ambos tableros y permite asignarles fecha. */
export function useCalendarCards() {
  const [lists, setLists] = useState<Record<BoardId, Card[]>>(() => ({
    kanban: cardRepository.load("kanban"),
    backlog: cardRepository.load("backlog"),
  }));

  const setDue = useCallback(
    (board: BoardId, id: string, due: string | null, time?: string | null) =>
      setLists((prev) => {
        const next = setDueDate(prev[board], id, due, time);
        cardRepository.save(board, next);
        return { ...prev, [board]: next };
      }),
    [],
  );

  const cards = useMemo<CalCard[]>(
    () => BOARDS.flatMap((b) => lists[b].map((c) => ({ ...c, board: b, key: `${b}:${c.id}` }))),
    [lists],
  );

  return { cards, setDue };
}
