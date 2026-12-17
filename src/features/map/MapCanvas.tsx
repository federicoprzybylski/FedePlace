import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { COLORS, colorHex } from "../../domain/palette";
import type { Place } from "../../domain/place";
import { personaStyle } from "./mapStyle";
import { MAP_CONFIG } from "./config";
import { formatCoords } from "./format";
import { mapActions, useMapStore } from "./useMapStore";

maplibregl.setWorkerUrl(maplibreWorkerUrl);

const ROUTE_SOURCE_ID = "fedeplace-route";
type RouteFeatureCollection = Parameters<maplibregl.GeoJSONSource["setData"]>[0];
const EMPTY_FC: RouteFeatureCollection = { type: "FeatureCollection", features: [] };

const STORE_ICON_SVG =
  '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square" aria-hidden="true"><path d="M4 10h16l-1.5-5h-13z"/><path d="M6 10v9h12v-9"/><path d="M10 19v-5h4v5"/></svg>';

function buildPinElement(): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "pin";
  el.innerHTML =
    '<span class="pin__body"></span>' +
    `<span class="pin__store-icon">${STORE_ICON_SVG}</span>` +
    '<span class="pin__order"></span>' +
    '<span class="pin__label"></span>';
  return el;
}

function paintPin(
  el: HTMLElement,
  place: Place,
  opts: {
    selected: boolean;
    orderNumber: number | null;
    matchState: "none" | "match" | "dim";
  }
) {
  el.style.setProperty("--c", colorHex(place.color));
  el.classList.toggle("is-selected", opts.selected);
  el.classList.toggle("pin--store", place.kind === "store");
  el.classList.toggle("pin--match", opts.matchState === "match");
  el.classList.toggle("pin--dim", opts.matchState === "dim");

  // textContent garantiza que nunca se interprete HTML
  const labelEl = el.querySelector(".pin__label");
  if (labelEl) labelEl.textContent = place.name;

  const orderEl = el.querySelector(".pin__order");
  if (orderEl) orderEl.textContent = opts.orderNumber !== null ? String(opts.orderNumber) : "";
}

function buildSearchPinElement(): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "pin pin--search";
  el.innerHTML =
    '<span class="pin__ring"></span>' +
    '<span class="pin__body"></span>' +
    '<span class="pin__label"></span>';
  return el;
}

function buildUserPinElement(): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "pin-user";
  el.innerHTML = '<span class="pin-user__pulse"></span><span class="pin-user__dot"></span>';
  return el;
}

export default function MapCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef(false);
  const pinsRef = useRef(new Map<string, maplibregl.Marker>());
  const draftPinRef = useRef<maplibregl.Marker | null>(null);
  const searchPinRef = useRef<maplibregl.Marker | null>(null);
  const userPinRef = useRef<maplibregl.Marker | null>(null);
  const lastCamSeqRef = useRef(0);

  const state = useMapStore();
  const stateRef = useRef(state);
  stateRef.current = state;

  const updateVisibilityRef = useRef<() => void>(() => {});
  updateVisibilityRef.current = () => {
    const map = mapRef.current;
    if (!map) return;
    const s = stateRef.current;
    const zoomOk = s.showAllPins || map.getZoom() >= MAP_CONFIG.PIN_MIN_ZOOM;

    const routePlaceIds = new Set(
      s.routeStops.map((st) => st.placeId).filter((id): id is string => Boolean(id))
    );
    const matchedIds = s.filterItemId
      ? new Set(s.links.filter((l) => l.itemId === s.filterItemId).map((l) => l.placeId))
      : null;

    pinsRef.current.forEach((marker, id) => {
      const alwaysShow =
        (s.sel?.kind === "place" && s.sel.id === id) ||
        routePlaceIds.has(id) ||
        Boolean(matchedIds?.has(id));
      marker.getElement().style.display = zoomOk || alwaysShow ? "" : "none";
    });

    if (draftPinRef.current) {
      draftPinRef.current.getElement().style.display = "";
    }
    if (searchPinRef.current) {
      searchPinRef.current.getElement().style.display = "";
    }
  };

  // 1) Inicializar MapLibre una sola vez
  useEffect(() => {
    const initial = stateRef.current.lastView;
    const map = new maplibregl.Map({
      container: containerRef.current!,
      style: personaStyle,
      center: initial.center,
      zoom: initial.zoom,
      attributionControl: false,
    });

    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

    const syncRouteData = () => {
      if (!styleReadyRef.current) return;
      const src = map.getSource(ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      if (!src) return;
      const r = stateRef.current.route;
      if (!r) {
        src.setData(EMPTY_FC);
        return;
      }
      const fc: RouteFeatureCollection = {
        type: "FeatureCollection",
        features: r.segments
          .filter((seg) => seg.coordinates.length >= 2)
          .map((seg) => ({
            type: "Feature",
            properties: { kind: seg.kind },
            geometry: {
              type: "LineString",
              coordinates: seg.coordinates,
            },
          })),
      };
      src.setData(fc);
    };

    map.on("load", () => {
      styleReadyRef.current = true;
      if (!map.getSource(ROUTE_SOURCE_ID)) {
        map.addSource(ROUTE_SOURCE_ID, {
          type: "geojson",
          data: EMPTY_FC,
        });
        map.addLayer({
          id: "fedeplace-route-outline",
          type: "line",
          source: ROUTE_SOURCE_ID,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#050b30",
            "line-width": 10,
            "line-opacity": 0.92,
          },
        });
        map.addLayer({
          id: "fedeplace-route-core",
          type: "line",
          source: ROUTE_SOURCE_ID,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": [
              "case",
              ["==", ["get", "kind"], "walk"],
              "#3ff0ff",
              ["==", ["get", "kind"], "transit"],
              "#ffdd33",
              ["==", ["get", "kind"], "estimate"],
              "#ff9f1c",
              "#2d7dff",
            ],
            "line-width": 5,
            "line-opacity": 0.98,
          },
        });
        map.addLayer({
          id: "fedeplace-route-dash",
          type: "line",
          source: ROUTE_SOURCE_ID,
          filter: [
            "any",
            ["==", ["get", "kind"], "walk"],
            ["==", ["get", "kind"], "estimate"],
          ],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#ffffff",
            "line-width": 2.4,
            "line-dasharray": [2, 2.4],
          },
        });
      }
      syncRouteData();
      updateVisibilityRef.current();
    });

    map.on("moveend", () => {
      const c = map.getCenter();
      mapActions.setLastView([c.lng, c.lat], map.getZoom());
    });

    map.on("zoom", () => {
      updateVisibilityRef.current();
    });

    map.on("click", (e) => {
      const target = e.originalEvent.target as HTMLElement | null;
      if (target?.closest(".pin")) return;
      const { lng, lat } = e.lngLat;
      if (stateRef.current.routePickMode) {
        void mapActions.addRouteStop({
          label: `Punto (${formatCoords(lat, lng, 4)})`,
          lat,
          lng,
        });
        return;
      }
      mapActions.selectDraft(lng, lat);
    });

    mapRef.current = map;
    const registry = pinsRef.current;

    return () => {
      styleReadyRef.current = false;
      registry.clear();
      draftPinRef.current = null;
      searchPinRef.current = null;
      userPinRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 2) Cursor cuando el modo "Elegir parada en el mapa" está activo
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = state.routePickMode ? "crosshair" : "";
  }, [state.routePickMode]);

  // 3) Sincronizar pines guardados
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const orderByPlace = new Map<string, number>();
    state.routeStops.forEach((st, idx) => {
      if (st.placeId && !orderByPlace.has(st.placeId)) {
        orderByPlace.set(st.placeId, idx + 1);
      }
    });

    const matchedIds = state.filterItemId
      ? new Set(state.links.filter((l) => l.itemId === state.filterItemId).map((l) => l.placeId))
      : null;

    const seen = new Set<string>();
    for (const p of state.places) {
      seen.add(p.id);
      let marker = pinsRef.current.get(p.id);
      if (!marker) {
        const el = buildPinElement();
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const currentPlace = stateRef.current.places.find((item) => item.id === p.id);
          if (!currentPlace) return;
          if (stateRef.current.routePickMode) {
            void mapActions.addRouteStop({
              label: currentPlace.name,
              lat: currentPlace.lat,
              lng: currentPlace.lng,
              placeId: currentPlace.id,
            });
            return;
          }
          mapActions.selectPlace(currentPlace.id);
        });
        marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([p.lng, p.lat])
          .addTo(map);
        pinsRef.current.set(p.id, marker);
      }
      marker.setLngLat([p.lng, p.lat]);
      const matchState: "none" | "match" | "dim" = !matchedIds
        ? "none"
        : matchedIds.has(p.id)
          ? "match"
          : "dim";

      paintPin(marker.getElement(), p, {
        selected: state.sel?.kind === "place" && state.sel.id === p.id,
        orderNumber: orderByPlace.get(p.id) ?? null,
        matchState,
      });
    }

    pinsRef.current.forEach((marker, id) => {
      if (!seen.has(id)) {
        marker.remove();
        pinsRef.current.delete(id);
      }
    });

    updateVisibilityRef.current();
  }, [state.places, state.sel, state.routeStops, state.filterItemId, state.links, state.showAllPins]);

  // 4) Pin provisorio al crear lugar nuevo
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    draftPinRef.current?.remove();
    draftPinRef.current = null;
    if (state.sel?.kind === "draft") {
      const el = buildPinElement();
      el.classList.add("pin--draft");
      el.style.setProperty("--c", colorHex(COLORS[0].id));
      el.classList.add("is-selected");
      const labelEl = el.querySelector(".pin__label");
      if (labelEl) labelEl.textContent = state.sel.prefillName ?? "";
      draftPinRef.current = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([state.sel.lng, state.sel.lat])
        .addTo(map);
    }
  }, [state.sel]);

  // 5) Pin de resultado de búsqueda
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    searchPinRef.current?.remove();
    searchPinRef.current = null;
    if (state.searchMarker) {
      const el = buildSearchPinElement();
      const labelEl = el.querySelector(".pin__label");
      if (labelEl) labelEl.textContent = state.searchMarker.label;
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        mapActions.saveSearchMarkerAsPlace();
      });
      searchPinRef.current = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([state.searchMarker.lng, state.searchMarker.lat])
        .addTo(map);
    }
  }, [state.searchMarker]);

  // 6) Pin de ubicación actual del usuario
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    userPinRef.current?.remove();
    userPinRef.current = null;
    if (state.userLocation) {
      const el = buildUserPinElement();
      userPinRef.current = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([state.userLocation.lng, state.userLocation.lat])
        .addTo(map);
    }
  }, [state.userLocation]);

  // 7) Actualizar línea de ruta GeoJSON
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const src = map.getSource(ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    if (!state.route) {
      src.setData(EMPTY_FC);
      return;
    }
    src.setData({
      type: "FeatureCollection",
      features: state.route.segments
        .filter((seg) => seg.coordinates.length >= 2)
        .map((seg) => ({
          type: "Feature",
          properties: { kind: seg.kind },
          geometry: { type: "LineString", coordinates: seg.coordinates },
        })),
    });
  }, [state.route]);

  // 8) Ejecutar comandos de cámara (`flyTo` / `fitBounds`)
  useEffect(() => {
    const map = mapRef.current;
    const cmd = state.cameraCommand;
    if (!map || !cmd || cmd.seq === lastCamSeqRef.current) return;
    lastCamSeqRef.current = cmd.seq;

    if (cmd.kind === "flyTo") {
      map.flyTo({
        center: [cmd.lng, cmd.lat],
        zoom: cmd.zoom,
        duration: 900,
        essential: true,
      });
    } else if (cmd.kind === "fitBounds" && cmd.coords.length > 0) {
      const bounds = new maplibregl.LngLatBounds(cmd.coords[0], cmd.coords[0]);
      for (const c of cmd.coords) bounds.extend(c);
      const isNarrow = window.innerWidth < 760;
      map.fitBounds(bounds, {
        padding: isNarrow
          ? { top: 110, right: 36, bottom: 260, left: 36 }
          : { top: 100, right: 390, bottom: 110, left: 60 },
        maxZoom: 16,
        duration: 850,
      });
    }
  }, [state.cameraCommand]);

  return <div ref={containerRef} className="map__canvas" />;
}
