import type { WeightEntry } from "../../domain/bodyWeight";

const KEY = "body-weight";

// Mismo patrón que el resto: al pasar a otra base se reemplaza solo este archivo.
export const bodyWeightRepository = {
  load(): WeightEntry[] {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      return Array.isArray(data) ? (data as WeightEntry[]) : [];
    } catch {
      return [];
    }
  },
  /** false si no se pudo guardar (por ejemplo, sin espacio). */
  save(items: WeightEntry[]): boolean {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
      return true;
    } catch {
      return false;
    }
  },
};
