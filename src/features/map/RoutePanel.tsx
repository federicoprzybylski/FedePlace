import type { TravelMode } from "../../domain/place";
import { formatDistance, formatDuration } from "./format";
import { useEscapeStack } from "./useEscapeStack";
import { mapActions, useMapStore } from "./useMapStore";

const MODES: Array<{ id: TravelMode; label: string }> = [
  { id: "driving", label: "Auto" },
  { id: "walking", label: "A pie" },
  { id: "transit", label: "Transporte" },
];

export default function RoutePanel() {
  const {
    routeStops,
    travelMode,
    route,
    routeLoading,
    routeError,
    routePickMode,
    places,
    userLocation,
  } = useMapStore();

  useEscapeStack(true, () => mapActions.setDrawer("none"));

  const addPlaceFromSelect = (placeId: string) => {
    const p = places.find((item) => item.id === placeId);
    if (!p) return;
    void mapActions.addRouteStop({
      label: p.name,
      lat: p.lat,
      lng: p.lng,
      placeId: p.id,
    });
  };

  return (
    <aside className="ppanel rpanel" aria-label="Planificador de rutas">
      <div className="ppanel__header-row">
        <h2 className="ppanel__title">Ruta</h2>
        <button
          type="button"
          className="mini-btn"
          onClick={() => mapActions.setDrawer("none")}
          aria-label="Cerrar panel de ruta"
        >
          ×
        </button>
      </div>

      <div className="ppanel__scroll">
        <div className="seg" role="group" aria-label="Modo de viaje">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`seg__btn${travelMode === m.id ? " is-on" : ""}`}
              aria-pressed={travelMode === m.id}
              onClick={() => void mapActions.setTravelMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="rpanel__tools">
          <button
            type="button"
            className={`btn btn--sm${routePickMode ? " btn--cyan" : ""}`}
            onClick={() => mapActions.setRoutePickMode(!routePickMode)}
          >
            {routePickMode ? "Tocando mapa…" : "+ Elegir en mapa"}
          </button>
          {userLocation && (
            <button
              type="button"
              className="btn btn--sm"
              onClick={() =>
                void mapActions.addRouteStop({
                  label: "Mi ubicación",
                  lat: userLocation.lat,
                  lng: userLocation.lng,
                })
              }
            >
              + Mi ubicación
            </button>
          )}
        </div>

        {places.length > 0 && (
          <label className="ppanel__field">
            Agregar desde tus pines
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  addPlaceFromSelect(e.target.value);
                  e.target.value = "";
                }
              }}
            >
              <option value="">Seleccioná un lugar…</option>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.kind === "store" ? "★ " : ""}
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="rpanel__stops">
          {routeStops.length === 0 ? (
            <p className="ppanel__hint">
              Agregá al menos 2 paradas desde el mapa, el buscador o tus pines para ver el recorrido y tiempo de viaje.
            </p>
          ) : (
            routeStops.map((st, idx) => (
              <div key={st.id} className="stop-row">
                <span className="stop-row__num">{idx + 1}</span>
                <span className="stop-row__label" title={st.label}>
                  {st.label}
                </span>
                <div className="stop-row__btns">
                  <button
                    type="button"
                    className="mini-btn"
                    disabled={idx === 0}
                    aria-label="Subir parada"
                    onClick={() => void mapActions.moveRouteStop(idx, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    disabled={idx === routeStops.length - 1}
                    aria-label="Bajar parada"
                    onClick={() => void mapActions.moveRouteStop(idx, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="mini-btn mini-btn--danger"
                    aria-label="Quitar parada"
                    onClick={() => void mapActions.removeRouteStop(st.id)}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {routeStops.length >= 2 && (
          <div className="rpanel__actions">
            <button
              type="button"
              className="btn btn--sm btn--main"
              onClick={() => void mapActions.recalculateRoute()}
            >
              Encuadrar
            </button>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => void mapActions.reverseRoute()}
            >
              Invertir
            </button>
            <button
              type="button"
              className="btn btn--sm btn--danger"
              onClick={() => mapActions.clearRoute()}
            >
              Limpiar
            </button>
          </div>
        )}

        {routeLoading && <div className="rpanel__status">Calculando recorrido…</div>}
        {routeError && <div className="rpanel__warn">{routeError}</div>}

        {route && !routeLoading && (
          <div className="rpanel__summary">
            <div className="rpanel__totals">
              <div>
                <span className="rpanel__k">Tiempo total</span>
                <strong className="rpanel__v">{formatDuration(route.totalDurationS)}</strong>
              </div>
              <div>
                <span className="rpanel__k">Distancia</span>
                <strong className="rpanel__v">{formatDistance(route.totalDistanceM)}</strong>
              </div>
            </div>

            <span className={`rpanel__badge rpanel__badge--${route.quality}`}>
              {route.sourceLabel}
            </span>

            {route.notice && <p className="rpanel__warn">{route.notice}</p>}

            <ol className="rpanel__legs">
              {route.legs.map((leg, idx) => (
                <li key={`${idx}-${leg.fromLabel}`} className="leg-row">
                  <div className="leg-row__title">
                    {leg.lineName ? `[${leg.lineName}] ` : ""}
                    {leg.fromLabel} → {leg.toLabel}
                  </div>
                  <div className="leg-row__meta">
                    {formatDuration(leg.durationS)} · {formatDistance(leg.distanceM)}
                  </div>
                </li>
              ))}
            </ol>

            <a
              className="btn btn--cyan rpanel__ext"
              href={route.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {travelMode === "transit"
                ? "Ver horarios reales en Google Maps ↗"
                : "Abrir ruta en Google Maps ↗"}
            </a>
          </div>
        )}
      </div>
    </aside>
  );
}
