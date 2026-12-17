import type { COLORS } from "./palette";

/**
 * Se infiere dinámicamente desde `COLORS` en `palette.ts` para mantener
 * compatibilidad sin importar si está declarado con `as const` o como `string`.
 */
export type PinColorId = (typeof COLORS)[number]["id"];

export type PlaceKind = "generic" | "store";

export interface PlaceData {
  kind: PlaceKind;
  name: string;
  note: string;
  color: PinColorId;
}

export interface Place extends PlaceData {
  id: string;
  lat: number;
  lng: number;
  createdAt: number;
  updatedAt: number;
}

export type TravelMode = "driving" | "walking" | "transit";

export interface RouteStop {
  id: string;
  label: string;
  lng: number;
  lat: number;
  /** Si la parada proviene de un pin guardado, se guarda su id. */
  placeId?: string;
}

export function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}
