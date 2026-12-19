import { useSyncExternalStore } from "react";
import { COLORS } from "../../domain/palette";
import { createId } from "../../domain/place";
import type { PinColorId, Place, PlaceData, RouteStop, TravelMode } from "../../domain/place";
import { normalizeItemUrl, storeItemKey, UNCATEGORIZED_CATEGORY_ID } from "../../domain/item";
import type {
  ItemCard,
  ItemCardDraft,
  ItemCategory,
  StoreItemInput,
  StoreItemLink,
} from "../../domain/item";
import { placeRepository, sanitizePlace } from "../../data/repositories/placeRepository";
import {
  itemRepository,
  sanitizeCategory,
  sanitizeItem,
  sanitizeLink,
} from "../../data/repositories/itemRepository";
import { MAP_CONFIG } from "./config";
import { calculateRoute } from "./routingService";
import type { ComputedRoute } from "./routingService";

export type MapSelection =
  | { kind: "draft"; lng: number; lat: number; prefillName?: string }
  | { kind: "place"; id: string }
  | null;

export type DrawerMode = "none" | "route" | "items" | "backup";

export interface SearchMarkerState {
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
  placeId?: string;
}

export type CameraCommand =
  | { kind: "flyTo"; lng: number; lat: number; zoom: number; seq: number }
  | { kind: "fitBounds"; coords: [number, number][]; seq: number };

export interface MapStoreState {
  hydrated: boolean;
  hydrating: boolean;
  dbError: string | null;

  places: Place[];
  categories: ItemCategory[];
  items: ItemCard[];
  links: StoreItemLink[];

  sel: MapSelection;
  drawer: DrawerMode;
  routePickMode: boolean;
  showAllPins: boolean;
  filterItemId: string | null;

  searchMarker: SearchMarkerState | null;
  userLocation: { lat: number; lng: number; accuracyM: number } | null;

  travelMode: TravelMode;
  routeStops: RouteStop[];
  route: ComputedRoute | null;
  routeLoading: boolean;
  routeError: string | null;

  lastView: { center: [number, number]; zoom: number };
  cameraCommand: CameraCommand | null;

  toast: string | null;
}

const initialState: MapStoreState = {
  hydrated: false,
  hydrating: false,
  dbError: null,

  places: [],
  categories: [],
  items: [],
  links: [],

  sel: null,
  drawer: "none",
  routePickMode: false,
  showAllPins: false,
  filterItemId: null,

  searchMarker: null,
  userLocation: null,

  travelMode: "driving",
  routeStops: [],
  route: null,
  routeLoading: false,
  routeError: null,

  lastView: {
    center: [...MAP_CONFIG.INITIAL_CENTER] as [number, number],
    zoom: MAP_CONFIG.INITIAL_ZOOM,
  },
  cameraCommand: null,

  toast: null,
};

let state: MapStoreState = initialState;
let camSeq = 1;
let toastTimer: number | undefined;
let routeAbort: AbortController | null = null;
const listeners = new Set<() => void>();

const sortCats = (a: ItemCategory, b: ItemCategory) => a.order - b.order || a.createdAt - b.createdAt;
const sortItems = (a: ItemCard, b: ItemCard) => a.order - b.order || a.createdAt - b.createdAt;

function emit() {
  listeners.forEach((fn) => fn());
}

function setState(patch: Partial<MapStoreState>) {
  state = { ...state, ...patch };
  emit();
}

function showToast(message: string) {
  window.clearTimeout(toastTimer);
  setState({ toast: message });
  toastTimer = window.setTimeout(() => {
    setState({ toast: null });
  }, 2600);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): MapStoreState {
  return state;
}

/**
 * Store externo (`useSyncExternalStore`):
 * comparte pines, tiendas, categorías e ítems en tiempo real entre Mapa e Ítems
 * y preserva rutas, filtros y vista al cambiar de pestaña.
 */
export function useMapStore(): MapStoreState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function normalizeItemsAndCategories(
  rawCategories: ItemCategory[],
  rawItems: ItemCard[]
): {
  categories: ItemCategory[];
  items: ItemCard[];
  createdCategories: ItemCategory[];
  changedItems: ItemCard[];
} {
  const categories = [...rawCategories].sort(sortCats);
  const catById = new Map(categories.map((c) => [c.id, c]));
  const catByName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c]));
  const createdCategories: ItemCategory[] = [];
  const changedItems: ItemCard[] = [];
  let nextCatOrder = categories.reduce((m, c) => Math.max(m, c.order), -1) + 1;

  const items = rawItems.map((it) => {
    let nextCatId = it.categoryId;
    if (nextCatId !== UNCATEGORIZED_CATEGORY_ID && (!nextCatId || !catById.has(nextCatId))) {
      const legacyName = it.category.trim();
      if (legacyName) {
        const key = legacyName.toLowerCase();
        let found = catByName.get(key);
        if (!found) {
          const now = Date.now();
          found = {
            id: createId("cat"),
            name: legacyName.slice(0, 40),
            color: COLORS[nextCatOrder % COLORS.length].id,
            order: nextCatOrder++,
            createdAt: now,
            updatedAt: now,
          };
          categories.push(found);
          catById.set(found.id, found);
          catByName.set(key, found);
          createdCategories.push(found);
        }
        nextCatId = found.id;
      } else {
        nextCatId = UNCATEGORIZED_CATEGORY_ID;
      }
    }

    const nextCatName =
      nextCatId === UNCATEGORIZED_CATEGORY_ID ? "" : (catById.get(nextCatId)?.name ?? it.category);

    if (nextCatId !== it.categoryId || nextCatName !== it.category) {
      const updated: ItemCard = { ...it, categoryId: nextCatId, category: nextCatName };
      changedItems.push(updated);
      return updated;
    }
    return it;
  });

  items.sort(sortItems);
  return { categories, items, createdCategories, changedItems };
}

function nextOrderInCategory(categoryId: string, items: ItemCard[]): number {
  let max = -1;
  for (const it of items) {
    if (it.categoryId === categoryId && it.order > max) max = it.order;
  }
  return max + 1;
}

async function runRouteCalculation(stops: RouteStop[], mode: TravelMode, autoFit: boolean) {
  routeAbort?.abort();
  if (stops.length < 2) {
    setState({ route: null, routeLoading: false, routeError: null });
    return;
  }

  const controller = new AbortController();
  routeAbort = controller;
  setState({ routeLoading: true, routeError: null });

  try {
    const computed = await calculateRoute(stops, mode, controller.signal);
    if (controller.signal.aborted) return;
    setState({
      route: computed,
      routeLoading: false,
      routeError: null,
      ...(autoFit
        ? {
            cameraCommand: {
              kind: "fitBounds" as const,
              coords: computed.boundsCoords,
              seq: camSeq++,
            },
          }
        : {}),
    });
  } catch (err) {
    if (controller.signal.aborted) return;
    setState({
      route: null,
      routeLoading: false,
      routeError: err instanceof Error ? err.message : "No se pudo calcular la ruta.",
    });
  }
}

export const mapActions = {
  async hydrate(): Promise<void> {
    if (state.hydrated || state.hydrating) return;
    setState({ hydrating: true, dbError: null });
    try {
      if (MAP_CONFIG.LEGACY_PLACES_STORAGE_KEY.trim()) {
        await placeRepository.migrateFromLocalStorage(
          MAP_CONFIG.LEGACY_PLACES_STORAGE_KEY.trim()
        );
      }
      const [places, rawCategories, rawItems, links] = await Promise.all([
        placeRepository.list(),
        itemRepository.listCategories(),
        itemRepository.listItems(),
        itemRepository.listLinks(),
      ]);

      const { categories, items, createdCategories, changedItems } = normalizeItemsAndCategories(
        rawCategories,
        rawItems
      );

      setState({
        places,
        categories,
        items,
        links,
        hydrated: true,
        hydrating: false,
      });

      if (createdCategories.length > 0) {
        await itemRepository.saveCategoriesBatch(createdCategories);
      }
      if (changedItems.length > 0) {
        await itemRepository.saveItemsBatch(changedItems);
      }
    } catch (err) {
      setState({
        hydrated: true,
        hydrating: false,
        dbError:
          err instanceof Error ? err.message : "Error cargando la base local del mapa.",
      });
    }
  },

  setLastView(center: [number, number], zoom: number) {
    state = { ...state, lastView: { center, zoom } };
  },

  flyTo(lng: number, lat: number, zoom: number = MAP_CONFIG.SEARCH_FLY_ZOOM) {
    setState({ cameraCommand: { kind: "flyTo", lng, lat, zoom, seq: camSeq++ } });
  },

  fitCoords(coords: [number, number][]) {
    if (coords.length === 0) return;
    setState({ cameraCommand: { kind: "fitBounds", coords, seq: camSeq++ } });
  },

  focusPlaceOnMap(placeId: string) {
    const place = state.places.find((p) => p.id === placeId);
    if (!place) return;
    const zoom = Math.max(MAP_CONFIG.PIN_MIN_ZOOM + 1, 15.5);
    setState({
      sel: { kind: "place", id: place.id },
      drawer: "none",
      routePickMode: false,
      lastView: { center: [place.lng, place.lat], zoom },
      cameraCommand: { kind: "flyTo", lng: place.lng, lat: place.lat, zoom, seq: camSeq++ },
    });
  },

  toggleShowAllPins() {
    setState({ showAllPins: !state.showAllPins });
  },

  setDrawer(drawer: DrawerMode) {
    setState({
      drawer,
      ...(drawer !== "none" ? { sel: null } : {}),
      ...(drawer !== "route" ? { routePickMode: false } : {}),
    });
  },

  closeTop() {
    if (state.drawer === "backup") {
      setState({ drawer: "none" });
    } else if (state.sel) {
      setState({ sel: null });
    } else if (state.drawer !== "none") {
      setState({ drawer: "none", routePickMode: false });
    } else if (state.searchMarker) {
      setState({ searchMarker: null });
    }
  },

  selectDraft(lng: number, lat: number, prefillName?: string) {
    setState({
      sel: { kind: "draft", lng, lat, prefillName },
      drawer: "none",
      routePickMode: false,
    });
  },

  selectPlace(id: string) {
    const place = state.places.find((p) => p.id === id);
    if (!place) return;
    setState({
      sel: { kind: "place", id },
      drawer: "none",
      routePickMode: false,
    });
  },

  clearSelection() {
    setState({ sel: null });
  },

  setSearchMarker(marker: SearchMarkerState | null, fly = false) {
    setState({
      searchMarker: marker,
      ...(marker && fly
        ? {
            cameraCommand: {
              kind: "flyTo" as const,
              lng: marker.lng,
              lat: marker.lat,
              zoom: MAP_CONFIG.SEARCH_FLY_ZOOM,
              seq: camSeq++,
            },
          }
        : {}),
    });
  },

  saveSearchMarkerAsPlace() {
    const m = state.searchMarker;
    if (!m) return;
    if (m.placeId && state.places.some((p) => p.id === m.placeId)) {
      mapActions.selectPlace(m.placeId);
      return;
    }
    mapActions.selectDraft(m.lng, m.lat, m.label);
  },

  setUserLocation(loc: { lat: number; lng: number; accuracyM: number } | null) {
    setState({ userLocation: loc });
  },

  setFilterItem(itemId: string | null) {
    setState({ filterItemId: itemId });
    if (itemId) {
      const matchedPlaceIds = new Set(
        state.links.filter((l) => l.itemId === itemId).map((l) => l.placeId)
      );
      const coords = state.places
        .filter((p) => matchedPlaceIds.has(p.id))
        .map((p) => [p.lng, p.lat] as [number, number]);
      if (coords.length === 1) {
        mapActions.flyTo(coords[0][0], coords[0][1], Math.max(MAP_CONFIG.PIN_MIN_ZOOM + 1, 14.5));
      } else if (coords.length > 1) {
        mapActions.fitCoords(coords);
      } else {
        showToast("Ese ítem todavía no está asignado a ninguna tienda.");
      }
    }
  },

  setRoutePickMode(on: boolean) {
    setState({ routePickMode: on, ...(on ? { drawer: "route", sel: null } : {}) });
  },

  toast: showToast,

  // ---- CRUD Lugares ----
  async addPlace(data: PlaceData, lat: number, lng: number): Promise<Place> {
    const now = Date.now();
    const place: Place = {
      id: createId("pl"),
      ...data,
      lat,
      lng,
      createdAt: now,
      updatedAt: now,
    };
    const places = [...state.places, place];
    setState({
      places,
      sel: { kind: "place", id: place.id },
      searchMarker: null,
    });
    await placeRepository.save(place);
    showToast(place.kind === "store" ? "Tienda guardada" : "Lugar guardado");
    return place;
  },

  async updatePlace(id: string, data: PlaceData): Promise<void> {
    const existing = state.places.find((p) => p.id === id);
    if (!existing) return;
    const updated: Place = { ...existing, ...data, updatedAt: Date.now() };
    const places = state.places.map((p) => (p.id === id ? updated : p));
    const routeStops = state.routeStops.map((s) =>
      s.placeId === id ? { ...s, label: updated.name } : s
    );
    setState({ places, routeStops });
    await placeRepository.save(updated);
    showToast("Cambios guardados");
  },

  async deletePlace(id: string): Promise<void> {
    const places = state.places.filter((p) => p.id !== id);
    const linksToDrop = state.links.filter((l) => l.placeId === id);
    const links = state.links.filter((l) => l.placeId !== id);
    const prevRouteLen = state.routeStops.length;
    const routeStops = state.routeStops.filter((s) => s.placeId !== id);
    const sel = state.sel?.kind === "place" && state.sel.id === id ? null : state.sel;

    setState({ places, links, routeStops, sel });
    await placeRepository.remove(id);
    for (const l of linksToDrop) {
      await itemRepository.removeLink(l.placeId, l.itemId);
    }
    if (routeStops.length !== prevRouteLen) {
      await runRouteCalculation(routeStops, state.travelMode, false);
    }
    showToast("Lugar eliminado");
  },

  // ---- CRUD Categorías (columnas horizontales en pestaña Ítems) ----
  async addCategory(rawName: string, color?: PinColorId): Promise<ItemCategory | null> {
    const name = rawName.trim().slice(0, 40);
    if (!name) return null;
    const existing = state.categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      showToast(`La categoría "${existing.name}" ya existe`);
      return existing;
    }

    const now = Date.now();
    const order = state.categories.reduce((m, c) => Math.max(m, c.order), -1) + 1;
    const cat: ItemCategory = {
      id: createId("cat"),
      name,
      color: color ?? COLORS[order % COLORS.length].id,
      order,
      createdAt: now,
      updatedAt: now,
    };
    const categories = [...state.categories, cat].sort(sortCats);
    setState({ categories });
    await itemRepository.saveCategory(cat);
    showToast(`Categoría "${cat.name}" creada`);
    return cat;
  },

  async renameCategory(id: string, rawName: string): Promise<void> {
    const name = rawName.trim().slice(0, 40);
    if (!name || id === UNCATEGORIZED_CATEGORY_ID) return;
    const existing = state.categories.find((c) => c.id === id);
    if (!existing || existing.name === name) return;
    const duplicate = state.categories.find(
      (c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      showToast(`Ya existe la categoría "${duplicate.name}"`);
      return;
    }

    const now = Date.now();
    const updatedCat: ItemCategory = { ...existing, name, updatedAt: now };
    const categories = state.categories.map((c) => (c.id === id ? updatedCat : c));
    const changedItems: ItemCard[] = [];
    const items = state.items.map((it) => {
      if (it.categoryId === id) {
        const next = { ...it, category: name, updatedAt: now };
        changedItems.push(next);
        return next;
      }
      return it;
    });

    setState({ categories, items });
    await itemRepository.saveCategory(updatedCat);
    if (changedItems.length > 0) await itemRepository.saveItemsBatch(changedItems);
  },

  async setCategoryColor(id: string, color: PinColorId): Promise<void> {
    const existing = state.categories.find((c) => c.id === id);
    if (!existing) return;
    const updated: ItemCategory = { ...existing, color, updatedAt: Date.now() };
    setState({ categories: state.categories.map((c) => (c.id === id ? updated : c)) });
    await itemRepository.saveCategory(updated);
  },

  async moveCategory(id: string, delta: -1 | 1): Promise<void> {
    const sorted = [...state.categories].sort(sortCats);
    const idx = sorted.findIndex((c) => c.id === id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= sorted.length) return;
    const [cat] = sorted.splice(idx, 1);
    sorted.splice(target, 0, cat);
    const now = Date.now();
    const reindexed = sorted.map((c, i) => ({ ...c, order: i, updatedAt: now }));
    setState({ categories: reindexed });
    await itemRepository.saveCategoriesBatch(reindexed);
  },

  async deleteCategory(id: string): Promise<void> {
    if (id === UNCATEGORIZED_CATEGORY_ID) return;
    const categories = state.categories
      .filter((c) => c.id !== id)
      .sort(sortCats)
      .map((c, idx) => ({ ...c, order: idx }));

    let nextUncatOrder = nextOrderInCategory(UNCATEGORIZED_CATEGORY_ID, state.items);
    const now = Date.now();
    const changedItems: ItemCard[] = [];
    const items = state.items
      .map((it) => {
        if (it.categoryId === id) {
          const moved: ItemCard = {
            ...it,
            categoryId: UNCATEGORIZED_CATEGORY_ID,
            category: "",
            order: nextUncatOrder++,
            updatedAt: now,
          };
          changedItems.push(moved);
          return moved;
        }
        return it;
      })
      .sort(sortItems);

    setState({ categories, items });
    await itemRepository.removeCategory(id);
    if (categories.length > 0) await itemRepository.saveCategoriesBatch(categories);
    if (changedItems.length > 0) await itemRepository.saveItemsBatch(changedItems);
    showToast("Categoría eliminada");
  },

  // ---- CRUD Ítems (exclusivo desde pestaña Ítems) ----
  async addItem(draft: ItemCardDraft): Promise<ItemCard> {
    let targetCategoryId = draft.categoryId ?? "";
    let targetCategoryName = "";

    if (targetCategoryId && targetCategoryId !== UNCATEGORIZED_CATEGORY_ID) {
      const cat = state.categories.find((c) => c.id === targetCategoryId);
      if (cat) {
        targetCategoryName = cat.name;
      } else {
        targetCategoryId = UNCATEGORIZED_CATEGORY_ID;
      }
    } else if (!targetCategoryId && draft.category?.trim()) {
      const createdOrExisting = await mapActions.addCategory(draft.category.trim());
      if (createdOrExisting) {
        targetCategoryId = createdOrExisting.id;
        targetCategoryName = createdOrExisting.name;
      } else {
        targetCategoryId = UNCATEGORIZED_CATEGORY_ID;
      }
    } else {
      targetCategoryId = UNCATEGORIZED_CATEGORY_ID;
    }

    const now = Date.now();
    const item: ItemCard = {
      id: createId("it"),
      name: draft.name.trim(),
      category: targetCategoryName,
      categoryId: targetCategoryId,
      color: draft.color ?? COLORS[0].id,
      order: nextOrderInCategory(targetCategoryId, state.items),
      note: draft.note.trim(),
      defaultPrice: draft.defaultPrice,
      imageDataUrl: draft.imageDataUrl,
      url: normalizeItemUrl(draft.url),
      createdAt: now,
      updatedAt: now,
    };

    setState({ items: [...state.items, item].sort(sortItems) });
    await itemRepository.saveItem(item);
    showToast("Tarjeta de ítem creada");
    return item;
  },

  async updateItem(id: string, draft: ItemCardDraft): Promise<void> {
    const existing = state.items.find((i) => i.id === id);
    if (!existing) return;

    let targetCategoryId = draft.categoryId ?? existing.categoryId;
    if (
      targetCategoryId !== UNCATEGORIZED_CATEGORY_ID &&
      !state.categories.some((c) => c.id === targetCategoryId)
    ) {
      targetCategoryId = UNCATEGORIZED_CATEGORY_ID;
    }
    const targetCategoryName =
      targetCategoryId === UNCATEGORIZED_CATEGORY_ID
        ? ""
        : (state.categories.find((c) => c.id === targetCategoryId)?.name ?? "");

    const order =
      targetCategoryId !== existing.categoryId
        ? nextOrderInCategory(targetCategoryId, state.items)
        : existing.order;

    const updated: ItemCard = {
      ...existing,
      name: draft.name.trim(),
      category: targetCategoryName,
      categoryId: targetCategoryId,
      color: draft.color ?? existing.color,
      order,
      note: draft.note.trim(),
      defaultPrice: draft.defaultPrice,
      imageDataUrl: draft.imageDataUrl,
      url: normalizeItemUrl(draft.url),
      updatedAt: Date.now(),
    };

    const items = state.items.map((i) => (i.id === id ? updated : i)).sort(sortItems);
    setState({ items });
    await itemRepository.saveItem(updated);
    showToast("Ítem actualizado");
  },

  async setItemColor(id: string, color: PinColorId): Promise<void> {
    const existing = state.items.find((i) => i.id === id);
    if (!existing) return;
    const updated: ItemCard = { ...existing, color, updatedAt: Date.now() };
    setState({ items: state.items.map((i) => (i.id === id ? updated : i)) });
    await itemRepository.saveItem(updated);
  },

  async moveItem(itemId: string, targetCategoryId: string, targetIndex: number): Promise<void> {
    const dragged = state.items.find((it) => it.id === itemId);
    if (!dragged) return;

    const validTargetId =
      targetCategoryId === UNCATEGORIZED_CATEGORY_ID ||
      state.categories.some((c) => c.id === targetCategoryId)
        ? targetCategoryId
        : UNCATEGORIZED_CATEGORY_ID;

    const targetCatName =
      validTargetId === UNCATEGORIZED_CATEGORY_ID
        ? ""
        : (state.categories.find((c) => c.id === validTargetId)?.name ?? "");

    const sourceCategoryId = dragged.categoryId;

    const targetList = state.items
      .filter((it) => it.categoryId === validTargetId && it.id !== itemId)
      .sort(sortItems);

    const clamped = Math.max(0, Math.min(targetIndex, targetList.length));
    const movedItem: ItemCard = {
      ...dragged,
      categoryId: validTargetId,
      category: targetCatName,
      updatedAt: Date.now(),
    };
    targetList.splice(clamped, 0, movedItem);

    const changed = new Map<string, ItemCard>();
    targetList.forEach((it, idx) => {
      if (it.id === itemId || it.order !== idx) {
        changed.set(it.id, { ...it, order: idx });
      }
    });

    if (sourceCategoryId !== validTargetId) {
      const sourceList = state.items
        .filter((it) => it.categoryId === sourceCategoryId && it.id !== itemId)
        .sort(sortItems);
      sourceList.forEach((it, idx) => {
        if (it.order !== idx) {
          changed.set(it.id, { ...it, order: idx });
        }
      });
    }

    const items = state.items.map((it) => changed.get(it.id) ?? it).sort(sortItems);
    setState({ items });
    await itemRepository.saveItemsBatch(Array.from(changed.values()));
  },

  async deleteItem(id: string): Promise<void> {
    const items = state.items.filter((i) => i.id !== id);
    const linksToDrop = state.links.filter((l) => l.itemId === id);
    const links = state.links.filter((l) => l.itemId !== id);
    const filterItemId = state.filterItemId === id ? null : state.filterItemId;

    setState({ items, links, filterItemId });
    await itemRepository.removeItem(id);
    for (const l of linksToDrop) {
      await itemRepository.removeLink(l.placeId, l.itemId);
    }
    showToast("Ítem eliminado");
  },

  // ---- Relación Tienda <-> Ítem (desde el mapa solo se selecciona/vincula) ----
  async upsertStoreItem(placeId: string, itemId: string, input: StoreItemInput): Promise<void> {
    const link: StoreItemLink = {
      key: storeItemKey(placeId, itemId),
      placeId,
      itemId,
      price: input.price,
      available: input.available,
      note: input.note.trim(),
      updatedAt: Date.now(),
    };
    const next = state.links.filter((l) => l.key !== link.key);
    next.push(link);
    setState({ links: next });
    await itemRepository.saveLink(link);
  },

  async removeStoreItem(placeId: string, itemId: string): Promise<void> {
    const key = storeItemKey(placeId, itemId);
    setState({ links: state.links.filter((l) => l.key !== key) });
    await itemRepository.removeLink(placeId, itemId);
  },

  // ---- Rutas ----
  async setTravelMode(mode: TravelMode): Promise<void> {
    setState({ travelMode: mode });
    if (state.routeStops.length >= 2) {
      await runRouteCalculation(state.routeStops, mode, false);
    }
  },

  async addRouteStop(stop: Omit<RouteStop, "id">, openDrawer = true): Promise<void> {
    const newStop: RouteStop = { ...stop, id: createId("st") };
    const routeStops = [...state.routeStops, newStop];
    setState({
      routeStops,
      ...(openDrawer ? { drawer: "route", sel: null } : {}),
    });
    showToast(`Parada agregada: ${stop.label}`);
    if (routeStops.length >= 2) {
      await runRouteCalculation(routeStops, state.travelMode, true);
    }
  },

  async removeRouteStop(stopId: string): Promise<void> {
    const routeStops = state.routeStops.filter((s) => s.id !== stopId);
    setState({ routeStops });
    await runRouteCalculation(routeStops, state.travelMode, false);
  },

  async moveRouteStop(index: number, delta: -1 | 1): Promise<void> {
    const target = index + delta;
    if (target < 0 || target >= state.routeStops.length) return;
    const routeStops = [...state.routeStops];
    const [item] = routeStops.splice(index, 1);
    routeStops.splice(target, 0, item);
    setState({ routeStops });
    await runRouteCalculation(routeStops, state.travelMode, false);
  },

  async reverseRoute(): Promise<void> {
    if (state.routeStops.length < 2) return;
    const routeStops = [...state.routeStops].reverse();
    setState({ routeStops });
    await runRouteCalculation(routeStops, state.travelMode, false);
  },

  clearRoute(): void {
    routeAbort?.abort();
    setState({
      routeStops: [],
      route: null,
      routeLoading: false,
      routeError: null,
      routePickMode: false,
    });
  },

  async recalculateRoute(): Promise<void> {
    await runRouteCalculation(state.routeStops, state.travelMode, true);
  },

  // ---- Backup JSON 100% local ----
  exportBackupJson(): string {
    return JSON.stringify(
      {
        schema: "fedeplace-map-v3",
        exportedAt: new Date().toISOString(),
        places: state.places,
        categories: state.categories,
        items: state.items,
        storeItems: state.links,
      },
      null,
      2
    );
  },

  async importBackupJson(
    jsonText: string,
    mode: "merge" | "replace"
  ): Promise<{
    places: number;
    items: number;
    links: number;
  }> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new Error("El archivo no es un JSON válido.");
    }
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Estructura de backup inválida.");
    }
    const o = parsed as Record<string, unknown>;
    const rawPlaces = Array.isArray(o.places) ? o.places : [];
    const rawCats = Array.isArray(o.categories) ? o.categories : [];
    const rawItems = Array.isArray(o.items) ? o.items : [];
    const rawLinks = Array.isArray(o.storeItems)
      ? o.storeItems
      : Array.isArray(o.links)
        ? o.links
        : [];

    const inPlaces = rawPlaces.map(sanitizePlace).filter((x): x is Place => x !== null);
    const inCats = rawCats.map(sanitizeCategory).filter((x): x is ItemCategory => x !== null);
    const inItems = rawItems.map(sanitizeItem).filter((x): x is ItemCard => x !== null);
    const inLinks = rawLinks.map(sanitizeLink).filter((x): x is StoreItemLink => x !== null);

    let nextPlaces: Place[];
    let mergedCats: ItemCategory[];
    let mergedItems: ItemCard[];
    let nextLinks: StoreItemLink[];

    if (mode === "replace") {
      nextPlaces = inPlaces;
      const normalized = normalizeItemsAndCategories(inCats, inItems);
      mergedCats = normalized.categories;
      mergedItems = normalized.items;
      const validP = new Set(nextPlaces.map((p) => p.id));
      const validI = new Set(mergedItems.map((i) => i.id));
      nextLinks = inLinks.filter((l) => validP.has(l.placeId) && validI.has(l.itemId));
    } else {
      const pMap = new Map(state.places.map((p) => [p.id, p]));
      for (const p of inPlaces) pMap.set(p.id, p);
      nextPlaces = Array.from(pMap.values());

      const cMap = new Map(state.categories.map((c) => [c.id, c]));
      for (const c of inCats) cMap.set(c.id, c);

      const iMap = new Map(state.items.map((i) => [i.id, i]));
      for (const i of inItems) iMap.set(i.id, i);

      const normalized = normalizeItemsAndCategories(
        Array.from(cMap.values()),
        Array.from(iMap.values())
      );
      mergedCats = normalized.categories;
      mergedItems = normalized.items;

      const validP = new Set(nextPlaces.map((p) => p.id));
      const validI = new Set(mergedItems.map((i) => i.id));
      const lMap = new Map(state.links.map((l) => [l.key, l]));
      for (const l of inLinks) {
        if (validP.has(l.placeId) && validI.has(l.itemId)) lMap.set(l.key, l);
      }
      nextLinks = Array.from(lMap.values());
    }

    await Promise.all([
      placeRepository.replaceAll(nextPlaces),
      itemRepository.replaceAllCategories(mergedCats),
      itemRepository.replaceAllItems(mergedItems),
      itemRepository.replaceAllLinks(nextLinks),
    ]);

    setState({
      places: nextPlaces,
      categories: mergedCats,
      items: mergedItems,
      links: nextLinks,
      sel: null,
      routeStops: [],
      route: null,
      filterItemId: null,
    });
    showToast("Backup restaurado");
    return {
      places: inPlaces.length,
      items: inItems.length,
      links: inLinks.length,
    };
  },

  defaultColorId() {
    return COLORS[0].id;
  },
};
