import type { PinColorId } from "./place";

/** Columna fija donde caen los ítems sin categoría o cuando se borra su categoría. */
export const UNCATEGORIZED_CATEGORY_ID = "cat_sin_categoria";

export interface ItemCategory {
  id: string;
  name: string;
  color: PinColorId;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface ItemCard {
  id: string;
  name: string;
  /** Nombre denormalizado / legacy para migración y búsquedas rápidas. */
  category: string;
  /** ID de la categoría (columna/tablero en la pestaña Ítems). */
  categoryId: string;
  /** Color de la franja lateral (usa `COLORS` de `domain/palette.ts`). */
  color: PinColorId;
  /** Posición vertical dentro de su categoría. */
  order: number;
  note: string;
  /** Precio de referencia opcional (ARS o la moneda que uses). */
  defaultPrice?: number;
  /** Data URL comprimida guardada 100% local en IndexedDB. */
  imageDataUrl?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ItemCardDraft {
  name: string;
  category?: string;
  categoryId?: string;
  color?: PinColorId;
  note: string;
  defaultPrice?: number;
  imageDataUrl?: string;
}

/**
 * Tabla puente N:M entre tiendas (`Place` con `kind === "store"`) y tarjetas `ItemCard`.
 * Permite que un mismo ítem exista en varias tiendas con precio/stock/nota propios.
 */
export interface StoreItemLink {
  key: string; // `${placeId}::${itemId}`
  placeId: string;
  itemId: string;
  price?: number;
  available: boolean;
  note: string;
  updatedAt: number;
}

export interface StoreItemInput {
  price?: number;
  available: boolean;
  note: string;
}

export function storeItemKey(placeId: string, itemId: string): string {
  return `${placeId}::${itemId}`;
}
