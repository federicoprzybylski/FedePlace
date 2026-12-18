import {
  PERSONAL_ENTITY_ID,
  type Account,
  type CascadeConfig,
  type FinanceAlert,
  type InvestmentInstrument,
  type JournalEntry,
  type JournalLine,
  type Venture,
} from "./types";
import { computeAccountBalancesUsd } from "./ledgerEngine";
import type { PortfolioSummary } from "./investmentEngine";
import type { VentureMetrics } from "./ventureEngine";
import { currentMonthIso, todayIso } from "./money";

export type TrafficLight = "green" | "yellow" | "red";

export interface KpiCardData {
  id: string;
  label: string;
  valueText: string;
  hint: string;
  status: TrafficLight;
}

export interface DashboardMetrics {
  netWorthUsdMinor: number;
  liquidUsdMinor: number;
  debtUsdMinor: number;
  monthlyIncomeUsdMinor: number;
  monthlyExpenseUsdMinor: number;
  kpis: KpiCardData[];
  alerts: FinanceAlert[];
}

export function computeDashboardMetrics(params: {
  accounts: Account[];
  entries: JournalEntry[];
  lines: JournalLine[];
  cascadeConfig: CascadeConfig;
  portfolio: PortfolioSummary;
  ventures: Venture[];
  ventureMetrics: Map<string, VentureMetrics>;
  instruments: InvestmentInstrument[];
}): DashboardMetrics {
  const {
    accounts,
    entries,
    lines,
    cascadeConfig,
    portfolio,
    ventures,
    ventureMetrics,
    instruments,
  } = params;

  const balances = computeAccountBalancesUsd(accounts, entries, lines, false);
  const month = currentMonthIso();
  const today = todayIso();

  let liquidUsdMinor = 0;
  let totalAssetsUsdMinor = 0;
  let debtUsdMinor = 0;
  let maxSingleAssetUsdMinor = 0;

  for (const acc of accounts) {
    if (acc.entityId !== PERSONAL_ENTITY_ID) continue;
    const bal = balances.get(acc.id) ?? 0;
    if (acc.type === "asset") {
      // Las cuentas contables de inversiones representan costo histórico.
      // Para patrimonio se reemplazan por el valor actual de las posiciones.
      if (acc.id === "acc_p_inv_rf" || acc.id === "acc_p_inv_eq") continue;
      const pos = Math.max(0, bal);
      totalAssetsUsdMinor += pos;
      if (acc.riskTier === 0 || acc.riskTier === 1) liquidUsdMinor += pos;
      if (pos > maxSingleAssetUsdMinor) maxSingleAssetUsdMinor = pos;
    } else if (acc.type === "liability") {
      debtUsdMinor += Math.max(0, bal);
    }
  }

  for (const pos of portfolio.positions) {
    totalAssetsUsdMinor += Math.max(0, pos.marketValueUsdMinor);
    if (pos.marketValueUsdMinor > maxSingleAssetUsdMinor) {
      maxSingleAssetUsdMinor = pos.marketValueUsdMinor;
    }
  }

  const netWorthUsdMinor = totalAssetsUsdMinor - debtUsdMinor;

  // Ingresos y gastos del mes actual (entidad PERSONAL, settled)
  const personalSettled = new Set(
    entries
      .filter(
        (e) =>
          e.entityId === PERSONAL_ENTITY_ID &&
          e.status === "settled" &&
          e.date.startsWith(month)
      )
      .map((e) => e.id)
  );
  const accMap = new Map(accounts.map((a) => [a.id, a]));

  let monthlyIncomeUsdMinor = 0;
  let monthlyExpenseUsdMinor = 0;
  for (const l of lines) {
    if (!personalSettled.has(l.entryId)) continue;
    const acc = accMap.get(l.accountId);
    if (!acc) continue;
    if (acc.type === "income") {
      monthlyIncomeUsdMinor += l.side === "credit" ? l.usdMinor : -l.usdMinor;
    } else if (acc.type === "expense") {
      monthlyExpenseUsdMinor += l.side === "debit" ? l.usdMinor : -l.usdMinor;
    }
  }

  // 1. Tasa de Ahorro Real
  const savingsPct =
    monthlyIncomeUsdMinor > 0
      ? ((monthlyIncomeUsdMinor - monthlyExpenseUsdMinor) / monthlyIncomeUsdMinor) * 100
      : 0;
  const savingsStatus: TrafficLight =
    savingsPct >= 25 ? "green" : savingsPct >= 10 ? "yellow" : "red";

  // 2. Runway (Supervivencia)
  const baseCost = Math.max(100, cascadeConfig.monthlyBaseCostUsdMinor);
  const runwayMonths = liquidUsdMinor / baseCost;
  const runwayStatus: TrafficLight =
    runwayMonths >= cascadeConfig.shieldTargetMonths
      ? "green"
      : runwayMonths >= 3
        ? "yellow"
        : "red";

  // 3. Endeudamiento (DTI aproximado: deuda / ingreso mensual o patrimonio)
  const dtiPct =
    monthlyIncomeUsdMinor > 0 ? (debtUsdMinor / monthlyIncomeUsdMinor) * 100 : debtUsdMinor > 0 ? 100 : 0;
  const dtiStatus: TrafficLight = dtiPct <= 20 ? "green" : dtiPct <= 35 ? "yellow" : "red";

  // 4. Independencia (FIRE)
  const annualBaseCost = baseCost * 12;
  const firePct =
    annualBaseCost > 0 ? (portfolio.totalPassiveIncomeUsdMinor / annualBaseCost) * 100 : 0;
  const fireStatus: TrafficLight = firePct >= 25 ? "green" : firePct >= 5 ? "yellow" : "red";

  // 5. Concentración
  const concPct =
    totalAssetsUsdMinor > 0 ? (maxSingleAssetUsdMinor / totalAssetsUsdMinor) * 100 : 0;
  const concStatus: TrafficLight =
    totalAssetsUsdMinor === 0 ? "yellow" : concPct <= 40 ? "green" : concPct <= 65 ? "yellow" : "red";

  const kpis: KpiCardData[] = [
    {
      id: "savings",
      label: "Tasa de Ahorro",
      valueText: `${Math.round(savingsPct)}%`,
      hint: "Porcentaje de tus ingresos del mes que no gastaste.",
      status: savingsStatus,
    },
    {
      id: "runway",
      label: "Runway (Colchón)",
      valueText: `${runwayMonths.toFixed(1)} meses`,
      hint: `Cuántos meses cubrís tu costo base con plata líquida (meta: ${cascadeConfig.shieldTargetMonths}).`,
      status: runwayStatus,
    },
    {
      id: "dti",
      label: "Endeudamiento",
      valueText: `${Math.round(dtiPct)}%`,
      hint: "Deudas respecto a tus ingresos del mes. Ideal menor a 20%.",
      status: dtiStatus,
    },
    {
      id: "fire",
      label: "Independencia (FIRE)",
      valueText: `${firePct.toFixed(1)}%`,
      hint: "Qué porcentaje de tu costo base anual cubren tus dividendos y cupones.",
      status: fireStatus,
    },
    {
      id: "concentration",
      label: "Concentración",
      valueText: `${Math.round(concPct)}%`,
      hint: "Peso de tu activo más grande sobre el total. Menos de 40% es sano.",
      status: concStatus,
    },
  ];

  // Alertas automáticas
  const alerts: FinanceAlert[] = [];

  for (const e of entries) {
    if (e.status === "pending") {
      alerts.push({
        id: `al_pend_${e.id}`,
        kind: "pending",
        severity: e.dueDate && e.dueDate <= today ? "danger" : "warn",
        title: `Pendiente: ${e.description}`,
        detail: "Movimiento por cobrar o pagar. Podés liquidarlo en Movimientos.",
        dueDate: e.dueDate ?? e.date,
      });
    }
  }

  for (const v of ventures) {
    const m = ventureMetrics.get(v.id);
    if (m?.stopLossBreached || m?.stopLossExpired) {
      alerts.push({
        id: `al_sl_${v.id}`,
        kind: "stoploss",
        severity: "danger",
        title: `Stop-Loss alcanzado: ${v.name}`,
        detail: "Revisá si conviene pivotar o pausar este proyecto.",
        dueDate: v.validationDeadline || today,
      });
    }
    for (const inf of v.recurringInfra) {
      alerts.push({
        id: `al_inf_${v.id}_${inf.id}`,
        kind: "infra",
        severity: inf.nextRenewalDate <= today ? "warn" : "info",
        title: `Renovación ${inf.name} (${v.name})`,
        detail: `Ciclo ${inf.cycle === "yearly" ? "anual" : "mensual"}.`,
        dueDate: inf.nextRenewalDate,
      });
    }
  }

  for (const inst of instruments) {
    if (inst.couponDate) {
      alerts.push({
        id: `al_cp_${inst.id}`,
        kind: "coupon",
        severity: "info",
        title: `Cupón / Renta: ${inst.ticker}`,
        detail: `Revisar acreditación de ${inst.name}.`,
        dueDate: inst.couponDate,
      });
    }
  }

  const dcaDay = String(Math.min(28, Math.max(1, cascadeConfig.dcaDayOfMonth))).padStart(2, "0");
  alerts.push({
    id: `al_dca_${month}`,
    kind: "dca",
    severity: "info",
    title: "Día de aporte mensual al Portafolio (DCA)",
    detail: `Recordatorio mensual configurado para el día ${cascadeConfig.dcaDayOfMonth}.`,
    dueDate: `${month}-${dcaDay}`,
  });

  alerts.sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return {
    netWorthUsdMinor,
    liquidUsdMinor,
    debtUsdMinor,
    monthlyIncomeUsdMinor,
    monthlyExpenseUsdMinor,
    kpis,
    alerts,
  };
}
