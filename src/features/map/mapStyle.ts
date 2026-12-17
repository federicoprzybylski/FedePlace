import type { LayerSpecification, StyleSpecification } from "maplibre-gl";

const SRC = "openmaptiles";
const NAME = ["coalesce", ["get", "name:es"], ["get", "name"]];
const road = (id: string, classes: string[], color: string, w: [number, number]): LayerSpecification => ({
  id,
  type: "line",
  source: SRC,
  "source-layer": "transportation",
  filter: ["in", ["get", "class"], ["literal", classes]],
  layout: { "line-cap": "round", "line-join": "round" },
  paint: {
    "line-color": color,
    "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 8, w[0], 18, w[1]],
  },
});


// ---------- Lugares de interés (hospitales, supermercados, etc.) ----------
const expr = (e: unknown) => e as never; // las expresiones de MapLibre son demasiado flexibles para TS

// subclass (valor original de OpenStreetMap) -> nombre en español.
// Si un tipo no está acá, el lugar se muestra solo con su nombre.
const CATEGORY_ES: Record<string, string> = {
  hospital: "Hospital", clinic: "Clínica", doctors: "Consultorio", pharmacy: "Farmacia",
  dentist: "Dentista", veterinary: "Veterinaria",
  supermarket: "Supermercado", convenience: "Almacén", marketplace: "Mercado",
  department_store: "Tienda", bakery: "Panadería", greengrocer: "Verdulería",
  butcher: "Carnicería", kiosk: "Kiosco",
  school: "Escuela", kindergarten: "Jardín de infantes", university: "Universidad",
  college: "Instituto", library: "Biblioteca",
  restaurant: "Restaurante", cafe: "Café", fast_food: "Comida rápida", bar: "Bar",
  pub: "Pub", ice_cream: "Heladería",
  bank: "Banco", atm: "Cajero", post_office: "Correo", police: "Policía",
  fire_station: "Bomberos", townhall: "Municipalidad",
  fuel: "Estación de servicio", bus_station: "Terminal de ómnibus",
  bus_stop: "Parada de colectivo", station: "Estación de tren", halt: "Estación",
  subway: "Subte",
  park: "Parque", playground: "Juegos", stadium: "Estadio", sports_centre: "Club deportivo",
  swimming_pool: "Pileta", pitch: "Cancha",
  place_of_worship: "Lugar de culto", museum: "Museo", cinema: "Cine", theatre: "Teatro",
  hotel: "Hotel", hostel: "Hostel", hairdresser: "Peluquería", clothes: "Ropa",
};
const CATEGORY = ["match", ["get", "subclass"], ...Object.entries(CATEGORY_ES).flat(), ""];

// Color del punto según el rubro
const DOT_COLORS: [string[], string][] = [
  [["hospital", "clinic", "doctors", "pharmacy", "dentist", "veterinary"], "#ff3b5c"],
  [["supermarket", "convenience", "marketplace", "department_store", "bakery", "greengrocer", "butcher", "kiosk"], "#ffd62e"],
  [["school", "kindergarten", "university", "college", "library"], "#8a5cff"],
  [["restaurant", "cafe", "fast_food", "bar", "pub", "ice_cream"], "#ff8a1f"],
  [["bus_station", "bus_stop", "station", "halt", "subway", "fuel"], "#b6f23a"],
  [["bank", "atm", "post_office", "police", "fire_station", "townhall"], "#3ff0ff"],
  [["park", "playground", "stadium", "sports_centre", "swimming_pool", "pitch"], "#19d47a"],
];
const DOT_COLOR = ["match", ["get", "subclass"], ...DOT_COLORS.flatMap(([k, c]) => [k, c]), "#f4fbff"];

function poiLayers(): LayerSpecification[] {
  return [
    {
      id: "poi-dot-all", type: "circle", source: SRC, "source-layer": "poi", minzoom: 12,
      filter: expr(["has", "name"]),
      paint: {
        "circle-color": expr(DOT_COLOR),
        "circle-radius": expr(["interpolate", ["linear"], ["zoom"], 13, 3.5, 18, 7]),
        "circle-stroke-color": "#020618",
        "circle-stroke-width": 2,
      },
    },
    {
      id: "poi-label-all", type: "symbol", source: SRC, "source-layer": "poi", minzoom: 12,
      filter: expr(["has", "name"]),
      layout: {
        "text-field": expr(["format", NAME, {}, "\n", {}, CATEGORY, { "font-scale": 0.8, "text-color": "#7fa0ff" }]),
        "text-font": ["Noto Sans Regular"],
        "text-size": 12,
        "text-anchor": "top",
        "text-offset": [0, 0.8],
        "text-max-width": 8,
        "symbol-sort-key": expr(["get", "rank"]),
      },
      paint: { "text-color": "#f4fbff", "text-halo-color": "#020618", "text-halo-width": 2 },
    },
  ] as unknown as LayerSpecification[];
}

// Estilo propio con la paleta del menú: navy, azul eléctrico y cian.
// Usa el esquema OpenMapTiles de los tiles gratuitos de OpenFreeMap.
export const personaStyle: StyleSpecification = {
  version: 8,
  sources: {
    [SRC]: {
      type: "vector",
      url: "https://tiles.openfreemap.org/planet",
      attribution:
        '&copy; <a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
  },
  glyphs: "https://fonts.openmaptiles.org/{fontstack}/{range}.pbf",
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#050b30" } },
    {
      id: "landcover", type: "fill", source: SRC, "source-layer": "landcover",
      paint: { "fill-color": "#07205f", "fill-opacity": 0.6 },
    },
    {
      id: "park", type: "fill", source: SRC, "source-layer": "park",
      paint: { "fill-color": "#0a2a7a", "fill-opacity": 0.55 },
    },
    {
      id: "water", type: "fill", source: SRC, "source-layer": "water",
      paint: { "fill-color": "#020618", "fill-outline-color": "rgba(63,240,255,0.6)" },
    },
    {
      id: "waterway", type: "line", source: SRC, "source-layer": "waterway",
      paint: { "line-color": "#0d34c4", "line-width": 1.5 },
    },
    {
      id: "boundary", type: "line", source: SRC, "source-layer": "boundary",
      filter: ["<=", ["get", "admin_level"], 4],
      paint: { "line-color": "#3ff0ff", "line-opacity": 0.4, "line-dasharray": [3, 2] },
    },
    {
      id: "building", type: "fill", source: SRC, "source-layer": "building", minzoom: 13,
      paint: { "fill-color": "#0d34c4", "fill-opacity": 0.55, "fill-outline-color": "rgba(63,240,255,0.5)" },
    },
    road("road-minor", ["minor", "service"], "#1c3fb8", [0.3, 8]),
    road("road-main", ["primary", "secondary", "tertiary"], "#7fa0ff", [0.6, 12]),
    road("road-major", ["motorway", "trunk"], "#3ff0ff", [0.9, 16]),
    {
      id: "road-name", type: "symbol", source: SRC, "source-layer": "transportation_name", minzoom: 14,
      layout: {
        "symbol-placement": "line",
        "text-field": ["coalesce", ["get", "name:es"], ["get", "name"]],
        "text-font": ["Noto Sans Italic"],
        "text-size": 11,
      },
      paint: { "text-color": "#7fa0ff", "text-halo-color": "#020618", "text-halo-width": 1.5 },
    },
    ...poiLayers(),
    {
      id: "place-small", type: "symbol", source: SRC, "source-layer": "place", minzoom: 11,
      filter: ["in", ["get", "class"], ["literal", ["suburb", "village", "neighbourhood", "hamlet"]]],
      layout: {
        "text-field": ["coalesce", ["get", "name:es"], ["get", "name"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 11, 11, 16, 16],
      },
      paint: { "text-color": "#7fa0ff", "text-halo-color": "#020618", "text-halo-width": 2 },
    },
    {
      id: "place-big", type: "symbol", source: SRC, "source-layer": "place",
      filter: ["in", ["get", "class"], ["literal", ["city", "town"]]],
      layout: {
        "text-field": ["coalesce", ["get", "name:es"], ["get", "name"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 4, 12, 12, 22],
      },
      paint: { "text-color": "#f4fbff", "text-halo-color": "#020618", "text-halo-width": 2.5 },
    },
  ],
};
