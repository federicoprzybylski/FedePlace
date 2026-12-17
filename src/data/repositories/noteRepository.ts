import type { Note } from "../../domain/note";

const KEY = "notes";

// Igual que cardRepository: al pasar a SQLite se reemplaza solo este archivo.
export const noteRepository = {
  load(): Note[] {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  },
  /** Devuelve false si no se pudo guardar, para no dar por guardada una nota. */
  save(notes: Note[]): boolean {
    try {
      localStorage.setItem(KEY, JSON.stringify(notes));
      return true;
    } catch {
      return false;
    }
  },
};
