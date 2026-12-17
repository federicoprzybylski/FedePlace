import { isValidLatLng } from "../../domain/place";
import type { Place } from "../../domain/place";
import { MAP_CONFIG } from "./config";

export type GeoResultSource = "saved" | "coords" | "photon" | "nominatim";

export interface GeoSearchResult {
  id: string;
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
  source: GeoResultSource;
  /** Presente cuando el resultado coincide con un pin ya guardado. */
  placeId?: string;
}

const COORD_RE = /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/;

export function parseRawCoords(query: string): { lat: number; lng: number } | null {
  const m = query.match(COORD_RE);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return isValidLatLng(lat, lng) ? { lat, lng } : null;
}

function searchSavedPlaces(query: string, savedPlaces: Place[]): GeoSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return savedPlaces
    .filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.note.toLowerCase().includes(q)
    )
    .slice(0, 4)
    .map((p) => ({
      id: `saved_${p.id}`,
      label: p.name,
      subtitle: p.kind === "store" ? "Tienda guardada" : "Lugar guardado",
      lat: p.lat,
      lng: p.lng,
      source: "saved",
      placeId: p.id,
    }));
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    city?: string;
    state?: string;
    country?: string;
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

function buildUniqueJoin(parts: Array<string | undefined>): string {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of parts) {
    const clean = raw?.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.join(", ");
}

async function queryPhoton(
  query: string,
  bias: { lat: number; lng: number } | null,
  signal: AbortSignal
): Promise<GeoSearchResult[]> {
  const url = new URL(MAP_CONFIG.PHOTON_URL);
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "6");
  if (bias) {
    url.searchParams.set("lat", bias.lat.toFixed(4));
    url.searchParams.set("lon", bias.lng.toFixed(4));
  }

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) throw new Error(`Photon HTTP ${res.status}`);
  const data = (await res.json()) as PhotonResponse;
  const features = data.features ?? [];

  const results: GeoSearchResult[] = [];
  for (let i = 0; i < features.length; i += 1) {
    const f = features[i];
    const coords = f.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    const [lng, lat] = coords;
    if (!isValidLatLng(lat, lng)) continue;

    const p = f.properties ?? {};
    const streetLine = buildUniqueJoin([
      p.street && p.housenumber ? `${p.street} ${p.housenumber}` : p.street,
    ]);
    const label = p.name?.trim() || streetLine || buildUniqueJoin([p.city, p.state]) || query;
    const subtitle = buildUniqueJoin([
      p.name ? streetLine : undefined,
      p.district,
      p.city,
      p.state,
      p.country,
    ]);

    results.push({
      id: `ph_${p.osm_type ?? "x"}${p.osm_id ?? i}_${i}`,
      label,
      subtitle: subtitle || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      lat,
      lng,
      source: "photon",
    });
  }
  return results;
}

interface NominatimItem {
  place_id?: number;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
}

async function queryNominatim(
  query: string,
  signal: AbortSignal
): Promise<GeoSearchResult[]> {
  const url = new URL(MAP_CONFIG.NOMINATIM_URL);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "6");
  url.searchParams.set("accept-language", "es");

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
  const data = (await res.json()) as NominatimItem[];

  const results: GeoSearchResult[] = [];
  for (let i = 0; i < data.length; i += 1) {
    const item = data[i];
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!isValidLatLng(lat, lng)) continue;

    const full = item.display_name?.trim() ?? "";
    const firstPart = full.split(",")[0]?.trim() ?? "";
    const rest = full.split(",").slice(1, 5).map((s) => s.trim()).join(", ");
    results.push({
      id: `nom_${item.place_id ?? i}`,
      label: item.name?.trim() || firstPart || query,
      subtitle: rest || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      lat,
      lng,
      source: "nominatim",
    });
  }
  return results;
}

export interface SearchOutcome {
  results: GeoSearchResult[];
  warning?: string;
}

export async function searchPlaces(
  query: string,
  options: {
    savedPlaces: Place[];
    bias: { lat: number; lng: number } | null;
    signal: AbortSignal;
  }
): Promise<SearchOutcome> {
  const trimmed = query.trim();
  if (!trimmed) return { results: [] };

  const localResults = searchSavedPlaces(trimmed, options.savedPlaces);
  const rawCoords = parseRawCoords(trimmed);
  if (rawCoords) {
    return {
      results: [
        {
          id: `coord_${rawCoords.lat}_${rawCoords.lng}`,
          label: `${rawCoords.lat.toFixed(6)}, ${rawCoords.lng.toFixed(6)}`,
          subtitle: "Coordenada directa (offline)",
          lat: rawCoords.lat,
          lng: rawCoords.lng,
          source: "coords",
        },
        ...localResults,
      ],
    };
  }

  if (trimmed.length < 3) {
    return { results: localResults };
  }

  try {
    const remote = await queryPhoton(trimmed, options.bias, options.signal);
    return { results: [...localResults, ...remote] };
  } catch (err) {
    if (options.signal.aborted) throw err;
    try {
      const fallback = await queryNominatim(trimmed, options.signal);
      return { results: [...localResults, ...fallback] };
    } catch (err2) {
      if (options.signal.aborted) throw err2;
      return {
        results: localResults,
        warning:
          "No se pudo consultar el buscador online. Mostrando solo lugares guardados (también podés pegar lat, lng).",
      };
    }
  }
}
