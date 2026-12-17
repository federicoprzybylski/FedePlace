import type { RouteStop, TravelMode } from "../../domain/place";
import { MAP_CONFIG } from "./config";

export type RouteQuality = "exact" | "otp" | "estimate";

export interface RouteLeg {
  fromLabel: string;
  toLabel: string;
  distanceM: number;
  durationS: number;
  kind: "driving" | "walking" | "transit" | "estimate";
  lineName?: string;
}

export interface RouteSegmentGeo {
  kind: "main" | "walk" | "transit" | "estimate";
  coordinates: [number, number][];
}

export interface ComputedRoute {
  mode: TravelMode;
  quality: RouteQuality;
  sourceLabel: string;
  notice?: string;
  totalDistanceM: number;
  totalDurationS: number;
  legs: RouteLeg[];
  segments: RouteSegmentGeo[];
  boundsCoords: [number, number][];
  googleMapsUrl: string;
}

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function buildGoogleMapsUrl(stops: RouteStop[], mode: TravelMode): string {
  if (stops.length < 2) return "https://www.google.com/maps";
  const origin = stops[0];
  const dest = stops[stops.length - 1];
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("origin", `${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`);
  url.searchParams.set("destination", `${dest.lat.toFixed(6)},${dest.lng.toFixed(6)}`);
  url.searchParams.set("travelmode", mode);
  if (mode !== "transit" && stops.length > 2) {
    const waypoints = stops
      .slice(1, -1)
      .map((s) => `${s.lat.toFixed(6)},${s.lng.toFixed(6)}`)
      .join("|");
    url.searchParams.set("waypoints", waypoints);
  }
  return url.toString();
}

function buildEstimateRoute(
  stops: RouteStop[],
  mode: TravelMode,
  notice: string
): ComputedRoute {
  // Factores aproximados urbanos/AMBA para dar un orden de magnitud realista si no hay servidor.
  const cfg =
    mode === "walking"
      ? { factor: 1.22, speedMps: 4.8 / 3.6, legWaitS: 0, label: "Estimado offline (A pie)" }
      : mode === "transit"
        ? {
            factor: 1.35,
            speedMps: 19 / 3.6,
            legWaitS: 8 * 60, // espera promedio / posible transbordo
            label: "Estimado transporte público",
          }
        : { factor: 1.3, speedMps: 28 / 3.6, legWaitS: 0, label: "Estimado offline (Auto)" };

  const legs: RouteLeg[] = [];
  const lineCoords: [number, number][] = [];
  let totalDistanceM = 0;
  let totalDurationS = 0;

  for (let i = 0; i < stops.length; i += 1) {
    lineCoords.push([stops[i].lng, stops[i].lat]);
    if (i === 0) continue;
    const prev = stops[i - 1];
    const curr = stops[i];
    const straight = haversineMeters(prev.lat, prev.lng, curr.lat, curr.lng);
    const estDist = straight * cfg.factor;
    const estDur = estDist / cfg.speedMps + (estDist > 200 ? cfg.legWaitS : 0);
    totalDistanceM += estDist;
    totalDurationS += estDur;
    legs.push({
      fromLabel: prev.label,
      toLabel: curr.label,
      distanceM: estDist,
      durationS: estDur,
      kind: "estimate",
    });
  }

  return {
    mode,
    quality: "estimate",
    sourceLabel: cfg.label,
    notice,
    totalDistanceM,
    totalDurationS,
    legs,
    segments: [{ kind: "estimate", coordinates: lineCoords }],
    boundsCoords: lineCoords,
    googleMapsUrl: buildGoogleMapsUrl(stops, mode),
  };
}

interface OsrmResponse {
  code?: string;
  routes?: Array<{
    distance: number;
    duration: number;
    geometry?: { type: string; coordinates: [number, number][] };
    legs?: Array<{ distance: number; duration: number; summary?: string }>;
  }>;
}

async function fetchOsrm(
  baseUrl: string,
  stops: RouteStop[],
  mode: "driving" | "walking",
  signal: AbortSignal
): Promise<ComputedRoute> {
  const coordStr = stops.map((s) => `${s.lng.toFixed(6)},${s.lat.toFixed(6)}`).join(";");
  const url = `${baseUrl}/${coordStr}?overview=full&geometries=geojson&steps=false`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);

  const data = (await res.json()) as OsrmResponse;
  const route = data.routes?.[0];
  if (data.code !== "Ok" || !route || !route.geometry?.coordinates?.length) {
    throw new Error("OSRM no devolvió una ruta válida.");
  }

  const coordinates = route.geometry.coordinates;
  const legs: RouteLeg[] = (route.legs ?? []).map((leg, i) => ({
    fromLabel: stops[i]?.label ?? `Punto ${i + 1}`,
    toLabel: stops[i + 1]?.label ?? `Punto ${i + 2}`,
    distanceM: leg.distance,
    durationS: leg.duration,
    kind: mode,
  }));

  return {
    mode,
    quality: "exact",
    sourceLabel: mode === "walking" ? "OSRM (A pie)" : "OSRM (Auto)",
    totalDistanceM: route.distance,
    totalDurationS: route.duration,
    legs,
    segments: [{ kind: mode === "walking" ? "walk" : "main", coordinates }],
    boundsCoords: coordinates,
    googleMapsUrl: buildGoogleMapsUrl(stops, mode),
  };
}

/**
 * Decodifica polylines codificados (Google Encoded Polyline) usados por OpenTripPlanner.
 */
function decodePolyline(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    result = 0;
    shift = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    coords.push([lng / 1e5, lat / 1e5]);
  }
  return coords;
}

interface OtpLeg {
  mode?: string;
  distance?: number;
  duration?: number;
  routeShortName?: string;
  route?: string;
  from?: { name?: string };
  to?: { name?: string };
  legGeometry?: { points?: string };
}

interface OtpPlanResponse {
  plan?: {
    itineraries?: Array<{
      duration?: number;
      legs?: OtpLeg[];
    }>;
  };
}

/**
 * Adaptador opcional para OpenTripPlanner REST `/plan` (corriendo localmente con GTFS).
 * Si usás OTP 2.4+ con GraphQL (`/otp/gtfs/v1`), solo reemplazá este `fetch` por la query `plan`.
 */
async function fetchOtpPair(
  baseUrl: string,
  from: RouteStop,
  to: RouteStop,
  signal: AbortSignal
): Promise<{ legs: RouteLeg[]; segments: RouteSegmentGeo[]; distanceM: number; durationS: number }> {
  const url = new URL(baseUrl);
  url.searchParams.set("fromPlace", `${from.lat},${from.lng}`);
  url.searchParams.set("toPlace", `${to.lat},${to.lng}`);
  url.searchParams.set("mode", "TRANSIT,WALK");
  url.searchParams.set("numItineraries", "1");

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) throw new Error(`OTP HTTP ${res.status}`);
  const data = (await res.json()) as OtpPlanResponse;
  const itinerary = data.plan?.itineraries?.[0];
  if (!itinerary?.legs?.length) throw new Error("OTP sin itinerarios");

  const legs: RouteLeg[] = [];
  const segments: RouteSegmentGeo[] = [];
  let distanceM = 0;
  let durationS = 0;

  for (const l of itinerary.legs) {
    const isWalk = (l.mode ?? "").toUpperCase() === "WALK";
    const coords = l.legGeometry?.points ? decodePolyline(l.legGeometry.points) : [];
    if (coords.length >= 2) {
      segments.push({ kind: isWalk ? "walk" : "transit", coordinates: coords });
    }
    const d = l.distance ?? 0;
    const t = l.duration ?? 0;
    distanceM += d;
    durationS += t;
    legs.push({
      fromLabel: l.from?.name || from.label,
      toLabel: l.to?.name || to.label,
      distanceM: d,
      durationS: t,
      kind: isWalk ? "walking" : "transit",
      lineName: isWalk ? undefined : l.routeShortName || l.route || l.mode,
    });
  }

  return { legs, segments, distanceM, durationS };
}

async function fetchOtpMultiStop(
  baseUrl: string,
  stops: RouteStop[],
  signal: AbortSignal
): Promise<ComputedRoute> {
  const allLegs: RouteLeg[] = [];
  const allSegments: RouteSegmentGeo[] = [];
  const boundsCoords: [number, number][] = [];
  let totalDistanceM = 0;
  let totalDurationS = 0;

  for (let i = 1; i < stops.length; i += 1) {
    const part = await fetchOtpPair(baseUrl, stops[i - 1], stops[i], signal);
    allLegs.push(...part.legs);
    allSegments.push(...part.segments);
    totalDistanceM += part.distanceM;
    totalDurationS += part.durationS;
    for (const seg of part.segments) {
      boundsCoords.push(...seg.coordinates);
    }
  }

  return {
    mode: "transit",
    quality: "otp",
    sourceLabel: "OpenTripPlanner (local)",
    totalDistanceM,
    totalDurationS,
    legs: allLegs,
    segments: allSegments,
    boundsCoords:
      boundsCoords.length >= 2 ? boundsCoords : stops.map((s) => [s.lng, s.lat] as [number, number]),
    googleMapsUrl: buildGoogleMapsUrl(stops, "transit"),
  };
}

export async function calculateRoute(
  stops: RouteStop[],
  mode: TravelMode,
  signal: AbortSignal
): Promise<ComputedRoute> {
  if (stops.length < 2) {
    throw new Error("Agregá al menos 2 paradas para calcular la ruta.");
  }

  if (mode === "transit") {
    if (MAP_CONFIG.OTP_PLAN_URL.trim()) {
      try {
        return await fetchOtpMultiStop(MAP_CONFIG.OTP_PLAN_URL.trim(), stops, signal);
      } catch (err) {
        if (signal.aborted) throw err;
        return buildEstimateRoute(
          stops,
          mode,
          "No se pudo conectar al OpenTripPlanner local. Mostrando estimación aproximada."
        );
      }
    }
    return buildEstimateRoute(
      stops,
      mode,
      stops.length > 2
        ? "Sin servidor GTFS local: tiempo estimado (19 km/h + 8 min por tramo). El botón de Google Maps abre origen → destino final."
        : "Sin servidor GTFS local: tiempo estimado (19 km/h + 8 min espera). Abrí Google Maps para ver colectivos/trenes en horario real."
    );
  }

  const urls =
    mode === "walking" ? MAP_CONFIG.OSRM_WALKING_URLS : MAP_CONFIG.OSRM_DRIVING_URLS;

  for (const baseUrl of urls) {
    try {
      return await fetchOsrm(baseUrl, stops, mode, signal);
    } catch (err) {
      if (signal.aborted) throw err;
      // Probamos siguiente servidor o fallback offline
    }
  }

  return buildEstimateRoute(
    stops,
    mode,
    "No se pudo consultar OSRM online. Mostrando distancia y tiempo estimados offline."
  );
}
