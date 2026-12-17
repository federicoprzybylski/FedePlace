// Los 10 colores compartidos por tarjetas y pines.
export const COLORS = [
  { id: "blanco", name: "Blanco", hex: "#f4fbff" },
  { id: "rojo", name: "Rojo", hex: "#ff3b5c" },
  { id: "naranja", name: "Naranja", hex: "#ff8a1f" },
  { id: "amarillo", name: "Amarillo", hex: "#ffd62e" },
  { id: "lima", name: "Lima", hex: "#b6f23a" },
  { id: "verde", name: "Verde", hex: "#19d47a" },
  { id: "cian", name: "Cian", hex: "#3ff0ff" },
  { id: "azul", name: "Azul", hex: "#3b82ff" },
  { id: "violeta", name: "Violeta", hex: "#8a5cff" },
  { id: "rosa", name: "Rosa", hex: "#ff5cc8" },
] as const;

export const colorHex = (id: string) => COLORS.find((c) => c.id === id)?.hex ?? COLORS[0].hex;
