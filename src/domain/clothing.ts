export type SlotId = "cabeza" | "abrigo" | "remera" | "accesorios" | "pantalon" | "calzado";

/** Cada cuadradito de la silueta es una carpeta de prendas. */
export const SLOTS: readonly { id: SlotId; label: string }[] = [
  { id: "cabeza", label: "Cabeza" },
  { id: "abrigo", label: "Abrigo" },
  { id: "remera", label: "Remera" },
  { id: "accesorios", label: "Accesorios" },
  { id: "pantalon", label: "Pantalón" },
  { id: "calzado", label: "Calzado" },
];

export interface Garment {
  id: string;
  slot: SlotId;
  photo: string;
}

export type Outfit = Partial<Record<SlotId, string>>;
