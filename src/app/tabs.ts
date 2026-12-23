import { ES_CANDE } from "./variant";

export interface TabDef {
  id: string;
  label: string;
  /** Texto de la pantalla vacía hasta que exista el feature real. */
  hint: string;
}

// Orden = orden de la barra inferior. Agregar una pestaña es agregar una línea acá.
const TODAS: readonly TabDef[] = [
  { id: "finanzas", label: "Finanzas", hint: "Acá van tus ingresos y gastos." },
  { id: "ideas", label: "Ideas", hint: "Acá guardás lo que se te ocurre." },
  { id: "kanban", label: "Kanban", hint: "Acá van tus tareas: por hacer, en proceso y hechas." },
  { id: "calendario", label: "Calendario", hint: "Acá ves tus vencimientos." },
  { id: "inicio", label: "Inicio", hint: "Acá ves lo que tenés que atender hoy." },
  { id: "pendientes", label: "Pendientes", hint: "Acá seguís tus actividades periódicas." },
  { id: "mapa", label: "Mapa", hint: "Acá marcás tus lugares y notas." },
  { id: "items", label: "Ítems", hint: "Tarjetas organizadas por categoría." },
  { id: "ropa", label: "Ropa", hint: "Acá organizás tu guardarropa." },
  { id: "gimnasio", label: "Gimnasio", hint: "Acá registrás tus sesiones de entrenamiento." },
];

const OCULTAS = ["mapa", "items", "ropa", "gimnasio"];
export const TABS = ES_CANDE ? TODAS.filter((t) => !OCULTAS.includes(t.id)) : TODAS;
