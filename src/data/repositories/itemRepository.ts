import { COLORS } from "../../domain/palette";
import { createId } from "../../domain/place";
import type { PinColorId } from "../../domain/place";
import { normalizeItemUrl, storeItemKey, UNCATEGORIZED_CATEGORY_ID } from "../../domain/item";
import type { ItemCard, ItemCategory, StoreItemLink } from "../../domain/item";
import {
  dbDelete,
  dbGetAll,
  dbPut,
  dbPutMany,
  dbReplaceAll,
  STORE_CATEGORIES,
  STORE_ITEMS,
  STORE_LINKS,
} from "./localDb";

function normalizeColor(raw: unknown): PinColorId {
  if (typeof raw === "string") {
    const match = COLORS.find((c) => c.id === raw);
    if (match) return match.id;
  }
  return COLORS[0].id;
}

function toOptionalPrice(raw: unknown): number | undefined {
  if (raw === null || raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

function toOrder(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

export function sanitizeCategory(raw: unknown): ItemCategory | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  const name = typeof o.name === "string" ? o.name.trim().slice(0, 40) : "";
  if (!name || id === UNCATEGORIZED_CATEGORY_ID) return null;

  const now = Date.now();
  return {
    id: id || createId("cat"),
    name,
    color: normalizeColor(o.color),
    order: toOrder(o.order, 0),
    createdAt: typeof o.createdAt === "number" && Number.isFinite(o.createdAt) ? o.createdAt : now,
    updatedAt: typeof o.updatedAt === "number" && Number.isFinite(o.updatedAt) ? o.updatedAt : now,
  };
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
    categoryId: typeof o.categoryId === "string" ? o.categoryId.trim() : "",
    color: normalizeColor(o.color),
    order: toOrder(o.order, 0),
    note: typeof o.note === "string" ? o.note.trim().slice(0, 500) : "",
    defaultPrice: toOptionalPrice(o.defaultPrice),
    imageDataUrl,
    url: normalizeItemUrl(o.url),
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
  async listCategories(): Promise<ItemCategory[]> {
    const rows = await dbGetAll<unknown>(STORE_CATEGORIES);
    return rows
      .map(sanitizeCategory)
      .filter((c): c is ItemCategory => c !== null)
      .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
  },

  async saveCategory(cat: ItemCategory): Promise<void> {
    await dbPut(STORE_CATEGORIES, cat);
  },

  async saveCategoriesBatch(cats: ItemCategory[]): Promise<void> {
    await dbPutMany(STORE_CATEGORIES, cats);
  },

  async removeCategory(id: string): Promise<void> {
    await dbDelete(STORE_CATEGORIES, id);
  },

  async replaceAllCategories(cats: ItemCategory[]): Promise<void> {
    await dbReplaceAll(STORE_CATEGORIES, cats);
  },

  async listItems(): Promise<ItemCard[]> {
    const rows = await dbGetAll<unknown>(STORE_ITEMS);
    return rows
      .map(sanitizeItem)
      .filter((i): i is ItemCard => i !== null)
      .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
  },

  async saveItem(item: ItemCard): Promise<void> {
    await dbPut(STORE_ITEMS, item);
  },

  async saveItemsBatch(items: ItemCard[]): Promise<void> {
    await dbPutMany(STORE_ITEMS, items);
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
