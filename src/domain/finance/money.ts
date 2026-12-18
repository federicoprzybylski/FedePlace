import type { CurrencyCode } from "./types";

export const FX_SCALE = 1_000_000;
export const QTY_SCALE = 1_000_000;
export const BPS_SCALE = 10_000;

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function currentMonthIso(): string {
  return todayIso().slice(0, 7);
}

export function createFinanceId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/** Convierte texto ingresado por el usuario ("1500,50" o "1500.50") a centavos enteros. */
export function parseMoneyToMinor(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (!cleaned) return 0;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

/** Convierte texto de cotización ARS/USD ("1215.50") a millonésimas enteras. */
export function parseFxToMicros(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(",", ".");
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return 1_200 * FX_SCALE;
  return Math.round(n * FX_SCALE);
}

/** Convierte texto de cantidad de activos ("2.5") a millonésimas enteras. */
export function parseQtyToMicros(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(",", ".");
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * QTY_SCALE);
}

/** Convierte un monto en centavos de `currency` a centavos de USD usando `fxRateMicros` (ARS por 1 USD). */
export function toUsdMinor(
  amountMinor: number,
  currency: CurrencyCode,
  fxRateMicros: number
): number {
  if (currency === "USD") return Math.round(amountMinor);
  if (!Number.isFinite(fxRateMicros) || fxRateMicros <= 0) return 0;
  return Math.round((amountMinor * FX_SCALE) / fxRateMicros);
}

export function formatMoney(minor: number, currency: CurrencyCode = "USD"): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor) / 100;
  const formatted = new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return currency === "USD" ? `${sign}USD ${formatted}` : `${sign}$ ${formatted}`;
}

export function formatFx(rateMicros: number): string {
  const val = rateMicros / FX_SCALE;
  return new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(val);
}

export function formatQty(qtyMicros: number): string {
  const val = qtyMicros / QTY_SCALE;
  return new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  }).format(val);
}

export function formatPctFromBps(bps: number): string {
  const pct = bps / 100;
  return `${pct.toFixed(pct % 1 === 0 ? 0 : 1)}%`;
}
