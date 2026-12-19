import type { GymSession } from "../../domain/gym";

const KEY = "gym-sessions";

// Mismo patrón que el resto: al pasar a otra base se reemplaza solo este archivo.
export const gymRepository = {
  load(): GymSession[] {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      return Array.isArray(data) ? (data as GymSession[]) : [];
    } catch {
      return [];
    }
  },
  /** false si no se pudo guardar (por ejemplo, sin espacio). */
  save(items: GymSession[]): boolean {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
      return true;
    } catch {
      return false;
    }
  },
};
