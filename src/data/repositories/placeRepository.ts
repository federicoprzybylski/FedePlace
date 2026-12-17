import { COLORS } from "../../domain/palette";
import { createId, isValidLatLng } from "../../domain/place";
import type { PinColorId, Place, PlaceKind } from "../../domain/place";
import { dbDelete, dbGetAll, dbPut, dbReplaceAll, STORE_PLACES } from "./localDb";

function normalizeColor(raw: unknown): PinColorId {
  if (typeof raw === "string") {
    const match = COLORS.find((c) => c.id === raw);
    if (match) return match.id;
  }
  return COLORS[0].id;
}

function normalizeKind(raw: unknown): PlaceKind {
  return raw === "store" ? "store" : "generic";
}

export function sanitizePlace(raw: unknown): Place | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const lat = Number(o.lat);
  const lng = Number(o.lng);
  if (!isValidLatLng(lat, lng)) return null;

  const name = typeof o.name === "string" ? o.name.trim().slice(0, 80) : "";
  if (!name) return null;

  const now = Date.now();
  return {
    id: typeof o.id === "string" && o.id.trim() ? o.id : createId("pl"),
    kind: normalizeKind(o.kind),
    name,
    note: typeof o.note === "string" ? o.note.trim().slice(0, 600) : "",
    color: normalizeColor(o.color),
    lat,
    lng,
    createdAt: typeof o.createdAt === "number" && Number.isFinite(o.createdAt) ? o.createdAt : now,
    updatedAt: typeof o.updatedAt === "number" && Number.isFinite(o.updatedAt) ? o.updatedAt : now,
  };
}

export const placeRepository = {
  async list(): Promise<Place[]> {
    const rows = await dbGetAll<unknown>(STORE_PLACES);
    return rows
      .map(sanitizePlace)
      .filter((p): p is Place => p !== null)
      .sort((a, b) => a.createdAt - b.createdAt);
  },

  async save(place: Place): Promise<void> {
    await dbPut(STORE_PLACES, place);
  },

  async remove(id: string): Promise<void> {
    await dbDelete(STORE_PLACES, id);
  },

  async replaceAll(places: Place[]): Promise<void> {
    await dbReplaceAll(STORE_PLACES, places);
  },

  /**
   * Utilidad opcional por si tenías pines guardados en tu versión vieja con localStorage.
   * Llamala una vez desde la app pasando la clave que usaba tu `placeRepository.ts` anterior.
   */
  async migrateFromLocalStorage(legacyKey: string): Promise<number> {
    try {
      const raw = localStorage.getItem(legacyKey);
      if (!raw) return 0;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return 0;

      const existing = await this.list();
      const existingIds = new Set(existing.map((p) => p.id));
      let imported = 0;

      for (const entry of parsed) {
        const clean = sanitizePlace(entry);
        if (clean && !existingIds.has(clean.id)) {
          await this.save(clean);
          existingIds.add(clean.id);
          imported += 1;
        }
      }
      return imported;
    } catch {
      return 0;
    }
  },
};
