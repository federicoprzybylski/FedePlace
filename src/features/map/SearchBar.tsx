import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { MAP_CONFIG } from "./config";
import { formatCoords } from "./format";
import { searchPlaces } from "./geocodingService";
import type { GeoSearchResult } from "./geocodingService";
import { useEscapeStack } from "./useEscapeStack";
import { mapActions, useMapStore } from "./useMapStore";

function sourceBadge(source: GeoSearchResult["source"]): string {
  if (source === "saved") return "PIN";
  if (source === "coords") return "GPS";
  if (source === "nominatim") return "OSM";
  return "GEO";
}

export default function SearchBar() {
  const { places, lastView } = useMapStore();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeoSearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const rootRef = useRef<HTMLDivElement>(null);
  const placesRef = useRef(places);
  const biasRef = useRef({ lat: lastView.center[1], lng: lastView.center[0] });
  placesRef.current = places;
  biasRef.current = { lat: lastView.center[1], lng: lastView.center[0] };

  useEscapeStack(open, () => setOpen(false));

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setWarning(null);
      setLoading(false);
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setWarning(null);
      try {
        const outcome = await searchPlaces(trimmed, {
          savedPlaces: placesRef.current,
          bias: biasRef.current,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setResults(outcome.results);
        setWarning(outcome.warning ?? null);
        setActiveIndex(outcome.results.length > 0 ? 0 : -1);
      } catch {
        if (!controller.signal.aborted) {
          setWarning("Error buscando lugares.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, MAP_CONFIG.SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const choose = (item: GeoSearchResult) => {
    setOpen(false);
    setQuery(item.label);
    if (item.placeId) {
      mapActions.flyTo(item.lng, item.lat, Math.max(MAP_CONFIG.PIN_MIN_ZOOM + 1, 15));
      mapActions.selectPlace(item.placeId);
      return;
    }
    mapActions.setSearchMarker(
      {
        label: item.label,
        subtitle: item.subtitle,
        lat: item.lat,
        lng: item.lng,
      },
      true
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (results.length ? (prev + 1) % results.length : -1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length ? (prev - 1 + results.length) % results.length : -1
      );
    } else if (e.key === "Enter" && activeIndex >= 0 && results[activeIndex]) {
      e.preventDefault();
      choose(results[activeIndex]);
    }
  };

  return (
    <div ref={rootRef} className="msearch">
      <div className="msearch__bar">
        <span className="msearch__glyph" aria-hidden="true">
          ⌕
        </span>
        <input
          type="text"
          className="msearch__input"
          role="combobox"
          aria-expanded={open}
          aria-controls="msearch-listbox"
          aria-autocomplete="list"
          aria-label="Buscar lugar o coordenada"
          placeholder="Buscar lugar, dirección o lat, lng..."
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        {query && (
          <button
            type="button"
            className="msearch__clear"
            aria-label="Limpiar búsqueda"
            onClick={() => {
              setQuery("");
              setResults([]);
              setWarning(null);
              mapActions.setSearchMarker(null);
            }}
          >
            ×
          </button>
        )}
      </div>

      {open && (loading || warning || results.length > 0 || query.trim().length >= 2) && (
        <div id="msearch-listbox" className="msearch__drop" role="listbox">
          {loading && <div className="msearch__status">Buscando…</div>}
          {!loading && warning && <div className="msearch__warn">{warning}</div>}
          {!loading &&
            results.map((r, idx) => (
              <button
                key={r.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`msearch__opt${idx === activeIndex ? " is-active" : ""}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => choose(r)}
              >
                <span className={`msearch__badge msearch__badge--${r.source}`}>
                  {sourceBadge(r.source)}
                </span>
                <span className="msearch__text">
                  <span className="msearch__title">{r.label}</span>
                  <span className="msearch__sub">{r.subtitle}</span>
                  <span className="msearch__coords">{formatCoords(r.lat, r.lng, 5)}</span>
                </span>
              </button>
            ))}
          {!loading && !warning && results.length === 0 && query.trim().length >= 3 && (
            <div className="msearch__status">Sin resultados. Probá con ciudad o lat, lng.</div>
          )}
        </div>
      )}
    </div>
  );
}
