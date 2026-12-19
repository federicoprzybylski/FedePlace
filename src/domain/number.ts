/** Número escrito a mano: acepta coma o punto ("82,5"). null si no es un número válido (o está vacío). */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "" || t === "." || !/^\d*\.?\d*$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** 82.5 -> "82,5" (hasta 2 decimales, formato argentino). */
export function formatNumber(n: number): string {
  return n.toLocaleString("es-AR", { maximumFractionDigits: 2 });
}
