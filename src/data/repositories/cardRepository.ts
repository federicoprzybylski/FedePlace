import type { BoardId, Card } from "../../domain/card";

const key = (board: BoardId) => `cards:${board}`;

// Por ahora guarda en localStorage. En la fase de base de datos se reemplaza
// SOLO este archivo por una versión SQLite, con la misma interfaz.
export const cardRepository = {
  load(board: BoardId): Card[] {
    try {
      const raw = localStorage.getItem(key(board));
      const data = raw ? JSON.parse(raw) : [];
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  },
  save(board: BoardId, cards: Card[]) {
    try {
      localStorage.setItem(key(board), JSON.stringify(cards));
    } catch {
      /* sin espacio o sin permisos: no rompemos la UI */
    }
  },
};
