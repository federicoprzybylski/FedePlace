export interface ItemCard {
  id: string;
  name: string;
  category: string;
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
  category: string;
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
