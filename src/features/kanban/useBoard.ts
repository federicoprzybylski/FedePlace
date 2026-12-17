import { useCallback, useMemo, useState } from "react";
import { COLORS, moveCard } from "../../domain/card";
import type { BoardId, Card, Status } from "../../domain/card";
import { cardRepository } from "../../data/repositories/cardRepository";

export function useBoard(board: BoardId) {
  const [cards, setCards] = useState<Card[]>(() => cardRepository.load(board));

  const update = useCallback(
    (fn: (prev: Card[]) => Card[]) =>
      setCards((prev) => {
        const next = fn(prev);
        cardRepository.save(board, next);
        return next;
      }),
    [board],
  );

  const api = useMemo(
    () => ({
      add: (title: string, status: Status) =>
        update((c) => [...c, { id: crypto.randomUUID(), title, status, color: COLORS[0].id }]),
      remove: (id: string) => update((c) => c.filter((x) => x.id !== id)),
      setColor: (id: string, color: string) =>
        update((c) => c.map((x) => (x.id === id ? { ...x, color } : x))),
      move: (id: string, status: Status, index: number) =>
        update((c) => moveCard(c, id, status, index)),
    }),
    [update],
  );

  return { cards, ...api };
}
