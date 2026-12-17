import { useSyncExternalStore } from "react";
import { COLORS } from "../../domain/palette";
import { createId } from "../../domain/place";
import type { Place, PlaceData, RouteStop, TravelMode } from "../../domain/place";
import { storeItemKey } from "../../domain/item";
import type { ItemCard, ItemCardDraft, StoreItemInput, StoreItemLink } from "../../domain/item";
import { placeRepository, sanitizePlace } from "../../data/repositories/placeRepository";
import { itemRepository, sanitizeItem, sanitizeLink } from "../../data/repositories/itemRepository";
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
 * Store externo a nivel de módulo (`useSyncExternalStore`):
 * así las rutas, pines cargados, filtros y vista de cámara sobreviven
 * cuando cambiás de pestaña (Ideas, Kanban, Calendario) sin tocar `App.tsx`.
 */
export function useMapStore(): MapStoreState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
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
      const [places, items, links] = await Promise.all([
        placeRepository.list(),
        itemRepository.listItems(),
        itemRepository.listLinks(),
      ]);
      setState({
        places,
        items,
        links,
        hydrated: true,
        hydrating: false,
      });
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
      this.selectPlace(m.placeId);
      return;
    }
    this.selectDraft(m.lng, m.lat, m.label);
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
        this.flyTo(coords[0][0], coords[0][1], Math.max(MAP_CONFIG.PIN_MIN_ZOOM + 1, 14.5));
      } else if (coords.length > 1) {
        this.fitCoords(coords);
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
    // Actualiza etiqueta de paradas si este pin está en la ruta activa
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

  // ---- CRUD Ítems ----
  async addItem(draft: ItemCardDraft): Promise<ItemCard> {
    const now = Date.now();
    const item: ItemCard = {
      id: createId("it"),
      name: draft.name.trim(),
      category: draft.category.trim(),
      note: draft.note.trim(),
      defaultPrice: draft.defaultPrice,
      imageDataUrl: draft.imageDataUrl,
      createdAt: now,
      updatedAt: now,
    };
    setState({ items: [item, ...state.items] });
    await itemRepository.saveItem(item);
    showToast("Tarjeta de ítem creada");
    return item;
  },

  async updateItem(id: string, draft: ItemCardDraft): Promise<void> {
    const existing = state.items.find((i) => i.id === id);
    if (!existing) return;
    const updated: ItemCard = {
      ...existing,
      name: draft.name.trim(),
      category: draft.category.trim(),
      note: draft.note.trim(),
      defaultPrice: draft.defaultPrice,
      imageDataUrl: draft.imageDataUrl,
      updatedAt: Date.now(),
    };
    setState({
      items: state.items.map((i) => (i.id === id ? updated : i)),
    });
    await itemRepository.saveItem(updated);
    showToast("Ítem actualizado");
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

  // ---- Relación Tienda <-> Ítem ----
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
        schema: "fedeplace-map-v2",
        exportedAt: new Date().toISOString(),
        places: state.places,
        items: state.items,
        storeItems: state.links,
      },
      null,
      2
    );
  },

  async importBackupJson(jsonText: string, mode: "merge" | "replace"): Promise<{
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
    const rawItems = Array.isArray(o.items) ? o.items : [];
    const rawLinks = Array.isArray(o.storeItems)
      ? o.storeItems
      : Array.isArray(o.links)
        ? o.links
        : [];

    const inPlaces = rawPlaces.map(sanitizePlace).filter((x): x is Place => x !== null);
    const inItems = rawItems.map(sanitizeItem).filter((x): x is ItemCard => x !== null);
    const inLinks = rawLinks.map(sanitizeLink).filter((x): x is StoreItemLink => x !== null);

    let nextPlaces: Place[];
    let nextItems: ItemCard[];
    let nextLinks: StoreItemLink[];

    if (mode === "replace") {
      nextPlaces = inPlaces;
      nextItems = inItems;
      const validP = new Set(nextPlaces.map((p) => p.id));
      const validI = new Set(nextItems.map((i) => i.id));
      nextLinks = inLinks.filter((l) => validP.has(l.placeId) && validI.has(l.itemId));
    } else {
      const pMap = new Map(state.places.map((p) => [p.id, p]));
      for (const p of inPlaces) pMap.set(p.id, p);
      nextPlaces = Array.from(pMap.values());

      const iMap = new Map(state.items.map((i) => [i.id, i]));
      for (const i of inItems) iMap.set(i.id, i);
      nextItems = Array.from(iMap.values());

      const validP = new Set(nextPlaces.map((p) => p.id));
      const validI = new Set(nextItems.map((i) => i.id));
      const lMap = new Map(state.links.map((l) => [l.key, l]));
      for (const l of inLinks) {
        if (validP.has(l.placeId) && validI.has(l.itemId)) lMap.set(l.key, l);
      }
      nextLinks = Array.from(lMap.values());
    }

    await Promise.all([
      placeRepository.replaceAll(nextPlaces),
      itemRepository.replaceAllItems(nextItems),
      itemRepository.replaceAllLinks(nextLinks),
    ]);

    setState({
      places: nextPlaces,
      items: nextItems,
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
