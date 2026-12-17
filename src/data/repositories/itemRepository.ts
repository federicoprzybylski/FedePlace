import { createId } from "../../domain/place";
import { storeItemKey } from "../../domain/item";
import type { ItemCard, StoreItemLink } from "../../domain/item";
import {
  dbDelete,
  dbGetAll,
  dbPut,
  dbReplaceAll,
  STORE_ITEMS,
  STORE_LINKS,
} from "./localDb";

function toOptionalPrice(raw: unknown): number | undefined {
  if (raw === null || raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

export function sanitizeItem(raw: unknown): ItemCard | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const name = typeof o.name === "string" ? o.name.trim().slice(0, 80) : "";
  if (!name) return null;

  const now = Date.now();
  const imageDataUrl =
    typeof o.imageDataUrl === "string" && o.imageDataUrl.startsWith("data:image/")
      ? o.imageDataUrl
      : undefined;

  return {
    id: typeof o.id === "string" && o.id.trim() ? o.id : createId("it"),
    name,
    category: typeof o.category === "string" ? o.category.trim().slice(0, 40) : "",
    note: typeof o.note === "string" ? o.note.trim().slice(0, 500) : "",
    defaultPrice: toOptionalPrice(o.defaultPrice),
    imageDataUrl,
    createdAt: typeof o.createdAt === "number" && Number.isFinite(o.createdAt) ? o.createdAt : now,
    updatedAt: typeof o.updatedAt === "number" && Number.isFinite(o.updatedAt) ? o.updatedAt : now,
  };
}

export function sanitizeLink(raw: unknown): StoreItemLink | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const placeId = typeof o.placeId === "string" ? o.placeId.trim() : "";
  const itemId = typeof o.itemId === "string" ? o.itemId.trim() : "";
  if (!placeId || !itemId) return null;

  return {
    key: storeItemKey(placeId, itemId),
    placeId,
    itemId,
    price: toOptionalPrice(o.price),
    available: typeof o.available === "boolean" ? o.available : true,
    note: typeof o.note === "string" ? o.note.trim().slice(0, 240) : "",
    updatedAt:
      typeof o.updatedAt === "number" && Number.isFinite(o.updatedAt) ? o.updatedAt : Date.now(),
  };
}

export const itemRepository = {
  async listItems(): Promise<ItemCard[]> {
    const rows = await dbGetAll<unknown>(STORE_ITEMS);
    return rows
      .map(sanitizeItem)
      .filter((i): i is ItemCard => i !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async saveItem(item: ItemCard): Promise<void> {
    await dbPut(STORE_ITEMS, item);
  },

  async removeItem(id: string): Promise<void> {
    await dbDelete(STORE_ITEMS, id);
  },

  async replaceAllItems(items: ItemCard[]): Promise<void> {
    await dbReplaceAll(STORE_ITEMS, items);
  },

  async listLinks(): Promise<StoreItemLink[]> {
    const rows = await dbGetAll<unknown>(STORE_LINKS);
    return rows.map(sanitizeLink).filter((l): l is StoreItemLink => l !== null);
  },

  async saveLink(link: StoreItemLink): Promise<void> {
    await dbPut(STORE_LINKS, link);
  },

  async removeLink(placeId: string, itemId: string): Promise<void> {
    await dbDelete(STORE_LINKS, storeItemKey(placeId, itemId));
  },

  async replaceAllLinks(links: StoreItemLink[]): Promise<void> {
    await dbReplaceAll(STORE_LINKS, links);
  },
};
