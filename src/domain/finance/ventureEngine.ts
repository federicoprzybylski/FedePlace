import type {
  Account,
  JournalEntry,
  JournalLine,
  Venture,
  VentureTimeLog,
} from "./types";
import { currentMonthIso, toUsdMinor } from "./money";

export interface VentureMetrics {
  ventureId: string;
  totalRevenueUsdMinor: number;
  monthlyRevenueUsdMinor: number;
  totalExpenseUsdMinor: number;
  monthlyInfraUsdMinor: number;
  netProfitUsdMinor: number;
  monthlyNetProfitUsdMinor: number;
  capitalContributedUsdMinor: number;
  roiPct: number | null;
  paybackMonths: number | null;
  totalHours: number;
  monthlyHours: number;
  hourlyRateUsdMinor: number | null;
  lossUsedUsdMinor: number;
  stopLossBreached: boolean;
  stopLossExpired: boolean;
  coversInfra: boolean;
  readyToStack: boolean;
}

export function computeVentureMetrics(
  venture: Venture,
  accounts: Account[],
  entries: JournalEntry[],
  lines: JournalLine[],
  timeLogs: VentureTimeLog[],
  latestFxMicros: number
): VentureMetrics {
  const month = currentMonthIso();
  const today = new Date().toISOString().slice(0, 10);
  const settledIds = new Set(
    entries
      .filter((e) => e.entityId === venture.entityId && e.status === "settled")
      .map((e) => e.id)
  );
  const accMap = new Map(accounts.filter((a) => a.entityId === venture.entityId).map((a) => [a.id, a]));

  let totalRevenueUsdMinor = 0;
  let monthlyRevenueUsdMinor = 0;
  let totalExpenseUsdMinor = 0;
  let monthlyExpenseUsdMinor = 0;
  let capitalContributedUsdMinor = 0;

  for (const l of lines) {
    if (l.entityId !== venture.entityId || !settledIds.has(l.entryId)) continue;
    const acc = accMap.get(l.accountId);
    if (!acc) continue;

    if (acc.type === "income") {
      const val = l.side === "credit" ? l.usdMinor : -l.usdMinor;
      totalRevenueUsdMinor += val;
      if (l.date.startsWith(month)) monthlyRevenueUsdMinor += val;
    } else if (acc.type === "expense") {
      const val = l.side === "debit" ? l.usdMinor : -l.usdMinor;
      totalExpenseUsdMinor += val;
      if (l.date.startsWith(month)) monthlyExpenseUsdMinor += val;
    } else if (acc.id === `acc_${venture.entityId}_equity`) {
      const val = l.side === "credit" ? l.usdMinor : -l.usdMinor;
      capitalContributedUsdMinor += val;
    }
  }

  const recurringMonthlyInfra = venture.recurringInfra.reduce((sum, item) => {
    const usd = toUsdMinor(item.costMinor, item.currency, latestFxMicros);
    return sum + (item.cycle === "yearly" ? Math.round(usd / 12) : usd);
  }, 0);

  const monthlyInfraUsdMinor = Math.max(monthlyExpenseUsdMinor, recurringMonthlyInfra);
  const netProfitUsdMinor = totalRevenueUsdMinor - totalExpenseUsdMinor;
  const monthlyNetProfitUsdMinor = monthlyRevenueUsdMinor - monthlyExpenseUsdMinor;

  const roiPct =
    capitalContributedUsdMinor > 0
      ? Math.round((netProfitUsdMinor / capitalContributedUsdMinor) * 1000) / 10
      : null;

  const paybackMonths =
    capitalContributedUsdMinor > 0 && monthlyNetProfitUsdMinor > 0
      ? Math.round((capitalContributedUsdMinor / monthlyNetProfitUsdMinor) * 10) / 10
      : null;

  const vLogs = timeLogs.filter((t) => t.ventureId === venture.id);
  const totalMinutes = vLogs.reduce((s, t) => s + t.minutes, 0);
  const monthlyMinutes = vLogs
    .filter((t) => t.date.startsWith(month))
    .reduce((s, t) => s + t.minutes, 0);
  const totalHours = Math.round((totalMinutes / 60) * 10) / 10;
  const monthlyHours = Math.round((monthlyMinutes / 60) * 10) / 10;

  const hourlyRateUsdMinor =
    monthlyHours > 0 ? Math.round(monthlyNetProfitUsdMinor / monthlyHours) : null;

  const lossUsedUsdMinor = netProfitUsdMinor < 0 ? Math.abs(netProfitUsdMinor) : 0;
  const stopLossBreached =
    venture.stopLossUsdMinor > 0 && lossUsedUsdMinor >= venture.stopLossUsdMinor;
  const stopLossExpired =
    Boolean(venture.validationDeadline) &&
    venture.validationDeadline < today &&
    monthlyNetProfitUsdMinor <= 0;

  const coversInfra =
    monthlyRevenueUsdMinor > 0 && monthlyRevenueUsdMinor >= monthlyInfraUsdMinor;
  const weeklyMaintHours = monthlyHours / 4.33;
  const readyToStack =
    coversInfra &&
    monthlyNetProfitUsdMinor > 0 &&
    weeklyMaintHours <= venture.maxMaintHoursWeek &&
    !stopLossBreached;

  return {
    ventureId: venture.id,
    totalRevenueUsdMinor,
    monthlyRevenueUsdMinor,
    totalExpenseUsdMinor,
    monthlyInfraUsdMinor,
    netProfitUsdMinor,
    monthlyNetProfitUsdMinor,
    capitalContributedUsdMinor,
    roiPct,
    paybackMonths,
    totalHours,
    monthlyHours,
    hourlyRateUsdMinor,
    lossUsedUsdMinor,
    stopLossBreached,
    stopLossExpired,
    coversInfra,
    readyToStack,
  };
}
