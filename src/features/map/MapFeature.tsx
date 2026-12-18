import { useEffect } from "react";
import { COLORS } from "../../domain/palette";
import BackupModal from "./BackupModal";
import { copyTextToClipboard, formatCoords } from "./format";
import ItemsDrawer from "./ItemsDrawer";
import MapCanvas from "./MapCanvas";
import PlacePanel from "./PlacePanel";
import RoutePanel from "./RoutePanel";
import SearchBar from "./SearchBar";
import { mapActions, useMapStore } from "./useMapStore";
import "./map.css";

/**
 * Mientras el panel sale con la transición de pestaña, no vale la pena
 * crear otro contexto WebGL de MapLibre.
 */
export default function MapFeature({
  exiting,
  onOpenItemsTab,
}: {
  exiting?: boolean;
  onOpenItemsTab?: () => void;
}) {
  return exiting ? <div className="map" /> : <MapWorkspace onOpenItemsTab={onOpenItemsTab} />;
}

function MapWorkspace({ onOpenItemsTab }: { onOpenItemsTab?: () => void }) {
  const state = useMapStore();

  useEffect(() => {
    void mapActions.hydrate();
  }, []);

  const draft = state.sel?.kind === "draft" ? state.sel : null;
  const selectedPlaceId = state.sel?.kind === "place" ? state.sel.id : null;
  const current = selectedPlaceId
    ? state.places.find((p) => p.id === selectedPlaceId)
    : undefined;

  const activeFilterItem = state.filterItemId
    ? state.items.find((i) => i.id === state.filterItemId)
    : undefined;

  const locateMe = () => {
    if (!navigator.geolocation) {
      mapActions.toast("Tu navegador no soporta geolocalización.");
      return;
    }
    mapActions.toast("Obteniendo ubicación…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        mapActions.setUserLocation({ lat: latitude, lng: longitude, accuracyM: accuracy });
        mapActions.flyTo(longitude, latitude, 15.5);
        mapActions.toast("Ubicación encontrada");
      },
      () => {
        mapActions.toast("No se pudo obtener tu ubicación (verificá permisos).");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="map">
      <MapCanvas />

      {/* Barra superior izquierda: Buscador + acciones rápidas */}
      <div className="map__hud-top">
        <SearchBar />
        <div className="map__toolbar">
          <button
            type="button"
            className={`hud-btn${state.drawer === "route" ? " is-on" : ""}`}
            onClick={() =>
              mapActions.setDrawer(state.drawer === "route" ? "none" : "route")
            }
          >
            Rutas{state.routeStops.length > 0 ? ` (${state.routeStops.length})` : ""}
          </button>
          <button
            type="button"
            className={`hud-btn${state.drawer === "items" ? " is-on" : ""}`}
            onClick={() =>
              mapActions.setDrawer(state.drawer === "items" ? "none" : "items")
            }
          >
            Ítems{state.items.length > 0 ? ` (${state.items.length})` : ""}
          </button>
          <button
            type="button"
            className={`hud-btn${state.showAllPins ? " is-on" : ""}`}
            onClick={() => mapActions.toggleShowAllPins()}
            title="Mostrar todos los pines sin importar el zoom"
          >
            {state.showAllPins ? "Todos: ON" : "Pines"}
          </button>
          <button type="button" className="hud-btn" onClick={locateMe}>
            Mi ubicación
          </button>
          <button
            type="button"
            className={`hud-btn${state.drawer === "backup" ? " is-on" : ""}`}
            onClick={() =>
              mapActions.setDrawer(state.drawer === "backup" ? "none" : "backup")
            }
          >
            Backup
          </button>
        </div>

        {state.routePickMode && (
          <div className="map__banner">
            Hacé clic en un pin o en el mapa para sumar una parada
            <button
              type="button"
              className="mini-btn"
              onClick={() => mapActions.setRoutePickMode(false)}
            >
              Listo
            </button>
          </div>
        )}

        {activeFilterItem && (
          <div className="map__banner map__banner--cyan">
            Filtrando tiendas con: <strong>{activeFilterItem.name}</strong>
            <button
              type="button"
              className="mini-btn mini-btn--danger"
              onClick={() => mapActions.setFilterItem(null)}
            >
              Limpiar
            </button>
          </div>
        )}

        {state.dbError && <div className="map__banner map__banner--warn">{state.dbError}</div>}
      </div>

      {/* Tarjeta inferior de resultado de búsqueda con coordenada exacta */}
      {state.searchMarker && !draft && !current && state.drawer === "none" && (
        <div className="scard" role="status">
          <div className="scard__body">
            <strong className="scard__title">{state.searchMarker.label}</strong>
            <span className="scard__sub">{state.searchMarker.subtitle}</span>
            <span className="scard__coords">
              {formatCoords(state.searchMarker.lat, state.searchMarker.lng, 6)}
            </span>
          </div>
          <div className="scard__actions">
            <button
              type="button"
              className="btn btn--sm btn--main"
              onClick={() => mapActions.saveSearchMarkerAsPlace()}
            >
              Guardar pin
            </button>
            <button
              type="button"
              className="btn btn--sm btn--cyan"
              onClick={() => {
                const m = state.searchMarker;
                if (!m) return;
                void mapActions.addRouteStop({
                  label: m.label,
                  lat: m.lat,
                  lng: m.lng,
                });
              }}
            >
              + Ruta
            </button>
            <button
              type="button"
              className="btn btn--sm"
              onClick={async () => {
                const m = state.searchMarker;
                if (!m) return;
                const ok = await copyTextToClipboard(formatCoords(m.lat, m.lng, 6));
                mapActions.toast(ok ? "Coordenada copiada" : "No se pudo copiar");
              }}
            >
              Copiar
            </button>
            <button
              type="button"
              className="mini-btn"
              aria-label="Cerrar tarjeta de búsqueda"
              onClick={() => mapActions.setSearchMarker(null)}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Paneles laterales derechos */}
      {draft && (
        <PlacePanel
          key={`d_${draft.lng}_${draft.lat}`}
          isNew
          lat={draft.lat}
          lng={draft.lng}
          initial={{
            kind: "generic",
            name: draft.prefillName ?? "",
            note: "",
            color: COLORS[0].id,
          }}
          onSave={(d) => {
            void mapActions.addPlace(d, draft.lat, draft.lng);
          }}
          onClose={() => mapActions.clearSelection()}
        />
      )}

      {current && (
        <PlacePanel
          key={current.id}
          isNew={false}
          placeId={current.id}
          lat={current.lat}
          lng={current.lng}
          initial={current}
          onSave={(d) => {
            void mapActions.updatePlace(current.id, d);
          }}
          onClose={() => mapActions.clearSelection()}
          onDelete={() => {
            void mapActions.deletePlace(current.id);
          }}
          onOpenItemsTab={onOpenItemsTab}
        />
      )}

      {state.drawer === "route" && !draft && !current && <RoutePanel />}
      {state.drawer === "items" && !draft && !current && (
        <ItemsDrawer onOpenItemsTab={onOpenItemsTab} />
      )}
      {state.drawer === "backup" && <BackupModal />}

      {state.toast && (
        <div className="map__toast" role="status" aria-live="polite">
          {state.toast}
        </div>
      )}
    </div>
  );
}
