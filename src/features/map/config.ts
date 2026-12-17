/**
 * Configuración central de la feature de mapa (100% cliente).
 *
 * IMPORTANTE sobre servidores públicos y uso local:
 * - Photon / Nominatim / OSRM públicos son servicios comunitarios gratuitos con límites de uso.
 *   Para uso personal/local van muy bien, pero pueden limitar o caerse momentáneamente.
 *   Por eso tanto geocodificación como ruteo incluyen fallback automático sin romper la app.
 * - Para TRANSPORTE PÚBLICO real 100% local sin APIs comerciales:
 *   podés levantar tu propio servidor OpenTripPlanner (OTP) con feeds GTFS del AMBA
 *   y completar `OTP_PLAN_URL` abajo. Mientras esté vacío, la app muestra un tiempo
 *   estimado marcado claramente como tal + botón directo a Google Maps Transit.
 */
export const MAP_CONFIG = {
  /** Vista inicial (Berazategui). */
  INITIAL_CENTER: [-58.21, -34.76] as [number, number],
  INITIAL_ZOOM: 12,
  /** Zoom mínimo para mostrar todos los pines automáticamente. */
  PIN_MIN_ZOOM: 13,
  /** Zoom al viajar hacia un resultado de búsqueda. */
  SEARCH_FLY_ZOOM: 15.5,
  /** Debounce del buscador (ms) para respetar los servicios públicos. */
  SEARCH_DEBOUNCE_MS: 380,
  /** Opcional: si tenés pines previos guardados en localStorage, poné aquí su clave para migrarlos una sola vez. */
  LEGACY_PLACES_STORAGE_KEY: "",

  /** Geocodificación principal (Photon / OpenStreetMap). */
  PHOTON_URL: "https://photon.komoot.io/api/",
  /** Geocodificación de respaldo (Nominatim / OpenStreetMap). */
  NOMINATIM_URL: "https://nominatim.openstreetmap.org/search",

  /**
   * Motores OSRM públicos (podés reemplazarlos por tu propio OSRM/Valhalla local).
   */
  OSRM_DRIVING_URLS: [
    "https://routing.openstreetmap.de/routed-car/route/v1/driving",
    "https://router.project-osrm.org/route/v1/driving",
  ],
  OSRM_WALKING_URLS: [
    "https://routing.openstreetmap.de/routed-foot/route/v1/foot",
  ],

  /**
   * Opcional: endpoint REST `/plan` de un OpenTripPlanner local/propio (p.ej.
   * "http://localhost:8080/otp/routers/default/plan").
   * Si queda vacío, transporte público usa estimación local + acceso directo a Google Maps.
   * (Nota: OTP 2.4+ usa GraphQL por defecto en `/otp/gtfs/v1`; ver comentario en routingService.ts.)
   */
  OTP_PLAN_URL: "",
} as const;

export const ITEM_CATEGORY_SUGGESTIONS = [
  "Comida",
  "Supermercado",
  "Herramientas",
  "Tecnología",
  "Ropa",
  "Farmacia",
  "Gaming",
  "Hogar",
  "Otros",
] as const;
