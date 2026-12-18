import { useEffect, useMemo } from "react";
import { PERSONAL_ENTITY_ID, type RiskTier } from "../../domain/finance/types";
import { computeAccountBalancesUsd } from "../../domain/finance/ledgerEngine";
import { computeVentureMetrics } from "../../domain/finance/ventureEngine";
import { computePortfolioSummary } from "../../domain/finance/investmentEngine";
import { computeDashboardMetrics } from "../../domain/finance/kpiEngine";
import { FX_SCALE } from "../../domain/finance/money";
import { financeActions, getLatestFxMicros, useFinanceStore } from "./useFinanceStore";

/**
 * Patrimonio total, calculado igual que el panel de Finanzas
 * (mismo store compartido, mismo motor de KPIs).
 */
export function useNetWorth() {
  const st = useFinanceStore();

  useEffect(() => {
    void financeActions.hydrate();
  }, []);

  const fxMicros = useMemo(() => getLatestFxMicros(st.fxRates), [st.fxRates]);

  const balances = useMemo(
    () => computeAccountBalancesUsd(st.accounts, st.entries, st.lines, false),
    [st.accounts, st.entries, st.lines],
  );

  const ventureMetrics = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeVentureMetrics>>();
    for (const v of st.ventures) {
      map.set(v.id, computeVentureMetrics(v, st.accounts, st.entries, st.lines, st.timeLogs, fxMicros));
    }
    return map;
  }, [st.ventures, st.accounts, st.entries, st.lines, st.timeLogs, fxMicros]);

  const extraTierUsd = useMemo<Record<RiskTier, number>>(() => {
    const totals: Record<RiskTier, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const acc of st.accounts) {
      if (acc.entityId !== PERSONAL_ENTITY_ID || acc.type !== "asset" || acc.riskTier === undefined) continue;
      if (acc.id === "acc_p_inv_rf" || acc.id === "acc_p_inv_eq") continue;
      totals[acc.riskTier] += Math.max(0, balances.get(acc.id) ?? 0);
    }
    return totals;
  }, [st.accounts, balances]);

  const portfolio = useMemo(
    () => computePortfolioSummary(st.instruments, st.trades, st.prices, st.targets, extraTierUsd),
    [st.instruments, st.trades, st.prices, st.targets, extraTierUsd],
  );

  const dashboard = useMemo(
    () =>
      computeDashboardMetrics({
        accounts: st.accounts,
        entries: st.entries,
        lines: st.lines,
        cascadeConfig: st.cascadeConfig,
        portfolio,
        ventures: st.ventures,
        ventureMetrics,
        instruments: st.instruments,
      }),
    [st.accounts, st.entries, st.lines, st.cascadeConfig, portfolio, st.ventures, ventureMetrics, st.instruments],
  );

  const usdMinor = dashboard.netWorthUsdMinor;
  return {
    ready: st.hydrated,
    usdMinor,
    arsMinor: Math.round((usdMinor * fxMicros) / FX_SCALE),
  };
}
