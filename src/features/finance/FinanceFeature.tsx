import { useEffect, useMemo, useRef, useState } from "react";
import {
  PERSONAL_ENTITY_ID,
  type AssetClass,
  type CurrencyCode,
  type RiskTier,
  type TradeType,
  type VentureStage,
} from "../../domain/finance/types";
import { computeAccountBalancesUsd } from "../../domain/finance/ledgerEngine";
import { computeVentureMetrics } from "../../domain/finance/ventureEngine";
import { computePortfolioSummary } from "../../domain/finance/investmentEngine";
import { computeDashboardMetrics } from "../../domain/finance/kpiEngine";
import {
  formatFx,
  formatMoney,
  formatPctFromBps,
  formatQty,
  parseFxToMicros,
  parseMoneyToMinor,
  parseQtyToMicros,
  FX_SCALE,
  toUsdMinor,
  todayIso,
} from "../../domain/finance/money";
import {
  financeActions,
  getLatestFxMicros,
  useFinanceStore,
} from "./useFinanceStore";
import { useRowsLimit } from "./useRowsLimit";
import { NetWorthHistoryChart, RiskAllocationChart } from "./components/FinanceCharts";
import "./finance.css";

type LiquidIncomeSource = "sueldo" | "dividendo" | "venta" | "otro";
type MoneyAction = "ingreso" | "gasto" | "transferencia";

interface Props {
  onJumpToCalendar?: () => void;
  onJumpToKanban?: () => void;
}

export default function FinanceFeature(_props: Props = {}) {
  const st = useFinanceStore();
  const movementsRef = useRowsLimit<HTMLUListElement>(5, st.entries.length);
  const [moneyAction, setMoneyAction] = useState<MoneyAction>("ingreso");
  const [liquidAmount, setLiquidAmount] = useState("");
  const [liquidCurrency, setLiquidCurrency] = useState<CurrencyCode>("ARS");
  const [liquidSource, setLiquidSource] = useState<LiquidIncomeSource>("sueldo");
  const [liquidNote, setLiquidNote] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCurrency, setExpenseCurrency] = useState<CurrencyCode>("ARS");
  const [expenseNote, setExpenseNote] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [transferCurrency, setTransferCurrency] = useState<CurrencyCode>("ARS");
  const [transferVentureId, setTransferVentureId] = useState("");
  const [transferDirection, setTransferDirection] = useState<"contribute" | "withdraw">("contribute");
  const [transferNote, setTransferNote] = useState("");
  const [flowError, setFlowError] = useState("");

  const [vName, setVName] = useState("");
  const [vStage, setVStage] = useState<VentureStage>("building");
  const [vStopLoss, setVStopLoss] = useState("100");
  const [vDeadline, setVDeadline] = useState("");

  const [instTicker, setInstTicker] = useState("");
  const [instName, setInstName] = useState("");
  const [instClass, setInstClass] = useState<AssetClass>("cedear");
  const [tradeInstId, setTradeInstId] = useState("");
  const [tradeType, setTradeType] = useState<TradeType>("buy");
  const [tradeQty, setTradeQty] = useState("1");
  const [tradePrice, setTradePrice] = useState("");
  const [tradeFee, setTradeFee] = useState("0");
  const [tradeCurrency, setTradeCurrency] = useState<CurrencyCode>("ARS");
  const [tradeError, setTradeError] = useState("");
  const [openPositionId, setOpenPositionId] = useState<string | null>(null);
  const [marketPriceInputs, setMarketPriceInputs] = useState<Record<string, string>>({});
  const [marketPriceCurrencies, setMarketPriceCurrencies] = useState<
    Record<string, CurrencyCode>
  >({});

  const [showSettings, setShowSettings] = useState(false);
  const [fxInput, setFxInput] = useState("");
  const [baseCostInput, setBaseCostInput] = useState("");
  const [shieldMonthsInput, setShieldMonthsInput] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void financeActions.hydrate();
  }, []);

  const latestFxMicros = useMemo(() => getLatestFxMicros(st.fxRates), [st.fxRates]);
  const balances = useMemo(
    () => computeAccountBalancesUsd(st.accounts, st.entries, st.lines, false),
    [st.accounts, st.entries, st.lines]
  );
  const arsMinorFromUsdMinor = (usdMinor: number) =>
    Math.round((usdMinor * latestFxMicros) / FX_SCALE);
  const formatArs = (usdMinor: number) => formatMoney(arsMinorFromUsdMinor(usdMinor), "ARS");
  const pocketArsMinor = Math.max(0, balances.get("acc_p_cash_ars") ?? 0);
  const pocketLiquidUsdMinor =
    pocketArsMinor + Math.max(0, balances.get("acc_p_cash_usd") ?? 0);
  const pocketArsFromBoth = arsMinorFromUsdMinor(pocketLiquidUsdMinor);
  const pocketUsdMinor = Math.max(0, balances.get("acc_p_cash_usd") ?? 0);

  const ventureMetrics = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeVentureMetrics>>();
    for (const v of st.ventures) {
      map.set(
        v.id,
        computeVentureMetrics(v, st.accounts, st.entries, st.lines, st.timeLogs, latestFxMicros)
      );
    }
    return map;
  }, [st.ventures, st.accounts, st.entries, st.lines, st.timeLogs, latestFxMicros]);

  const extraTierUsd = useMemo<Record<RiskTier, number>>(() => {
    const totals: Record<RiskTier, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const acc of st.accounts) {
      if (
        acc.entityId !== PERSONAL_ENTITY_ID ||
        acc.type !== "asset" ||
        acc.riskTier === undefined
      ) continue;
      if (acc.id === "acc_p_inv_rf" || acc.id === "acc_p_inv_eq") continue;
      totals[acc.riskTier] += Math.max(0, balances.get(acc.id) ?? 0);
    }
    return totals;
  }, [st.accounts, balances]);

  const portfolio = useMemo(
    () => computePortfolioSummary(st.instruments, st.trades, st.prices, st.targets, extraTierUsd),
    [st.instruments, st.trades, st.prices, st.targets, extraTierUsd]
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
    [st.accounts, st.entries, st.lines, st.cascadeConfig, portfolio, st.ventures, ventureMetrics, st.instruments]
  );

  const effectiveTradeInstId = st.instruments.some((i) => i.id === tradeInstId)
    ? tradeInstId
    : st.instruments[0]?.id ?? "";
  const effectiveTransferVentureId =
    st.ventures.some((v) => v.id === transferVentureId)
      ? transferVentureId
      : st.ventures[0]?.id ?? "";

  const incomeCategoryId =
    liquidSource === "dividendo"
      ? "acc_p_inc_passive"
      : liquidSource === "venta"
        ? "acc_p_inc_capgain"
        : liquidSource === "sueldo"
          ? "acc_p_inc_work"
          : "acc_p_inc_work";

  const sourceLabel: Record<LiquidIncomeSource, string> = {
    sueldo: "Sueldo",
    dividendo: "Dividendo",
    venta: "Venta de activo",
    otro: "Otro ingreso",
  };

  const saveIncome = async () => {
    setFlowError("");
    const amountMinor = parseMoneyToMinor(liquidAmount);
    if (amountMinor <= 0) {
      setFlowError("Ingresá un importe líquido válido.");
      return;
    }
    try {
      await financeActions.recordFlow({
        entityId: PERSONAL_ENTITY_ID,
        flowType: "income",
        date: todayIso(),
        status: "settled",
        description: `${sourceLabel[liquidSource]}${liquidNote.trim() ? ` · ${liquidNote.trim()}` : ""}`,
        cashAccountId:
          liquidCurrency === "ARS" ? "acc_p_cash_ars" : "acc_p_cash_usd",
        categoryAccountId: incomeCategoryId,
        currency: liquidCurrency,
        amountMinor,
        fxRateMicros: latestFxMicros,
      });
      setLiquidAmount("");
      setLiquidNote("");
    } catch (err) {
      setFlowError(err instanceof Error ? err.message : "No se pudo registrar el ingreso.");
    }
  };

  const saveExpense = async () => {
    setFlowError("");
    const amountMinor = parseMoneyToMinor(expenseAmount);
    if (amountMinor <= 0) {
      setFlowError("Ingresá un gasto válido.");
      return;
    }
    const amountUsdMinor = toUsdMinor(amountMinor, expenseCurrency, latestFxMicros);
    const availableUsdMinor =
      expenseCurrency === "ARS"
        ? pocketArsMinor
        : pocketUsdMinor;
    if (amountUsdMinor > availableUsdMinor) {
      setFlowError("No podés gastar más de lo que tenés líquido en el bolsillo.");
      return;
    }
    try {
      await financeActions.recordFlow({
        entityId: PERSONAL_ENTITY_ID,
        flowType: "expense",
        date: todayIso(),
        status: "settled",
        description: expenseNote.trim() || "Gasto personal",
        cashAccountId:
          expenseCurrency === "ARS" ? "acc_p_cash_ars" : "acc_p_cash_usd",
        categoryAccountId: "acc_p_exp_life",
        currency: expenseCurrency,
        amountMinor,
        fxRateMicros: latestFxMicros,
      });
      setExpenseAmount("");
      setExpenseNote("");
    } catch (err) {
      setFlowError(err instanceof Error ? err.message : "No se pudo registrar el gasto.");
    }
  };

  const saveTransfer = async () => {
    setFlowError("");
    const amountMinor = parseMoneyToMinor(transferAmount);
    if (amountMinor <= 0) {
      setFlowError("Ingresá un importe válido.");
      return;
    }
    if (!effectiveTransferVentureId) {
      setFlowError("Creá primero un proyecto.");
      return;
    }
    const transferUsdMinor = toUsdMinor(amountMinor, transferCurrency, latestFxMicros);
    const availableTransferUsdMinor =
      transferCurrency === "ARS" ? pocketArsMinor : pocketUsdMinor;
    if (transferDirection === "contribute" && transferUsdMinor > availableTransferUsdMinor) {
      setFlowError("No podés aportar más de lo que tenés líquido.");
      return;
    }
    try {
      await financeActions.recordFirewallTransfer({
        direction: transferDirection,
        ventureId: effectiveTransferVentureId,
        personalCashAccountId:
          transferCurrency === "ARS" ? "acc_p_cash_ars" : "acc_p_cash_usd",
        date: todayIso(),
        currency: transferCurrency,
        amountMinor,
        fxRateMicros: latestFxMicros,
        description: transferNote.trim(),
      });
      setTransferAmount("");
      setTransferNote("");
    } catch (err) {
      setFlowError(err instanceof Error ? err.message : "No se pudo mover la plata.");
    }
  };

  const saveSnapshot = () =>
    financeActions.saveMonthlySnapshot({
      netWorthUsdMinor: dashboard.netWorthUsdMinor,
      liquidUsdMinor: dashboard.liquidUsdMinor,
      monthlyIncomeUsdMinor: dashboard.monthlyIncomeUsdMinor,
      monthlyExpenseUsdMinor: dashboard.monthlyExpenseUsdMinor,
      savingsRateBps:
        dashboard.monthlyIncomeUsdMinor > 0
          ? Math.round(
              ((dashboard.monthlyIncomeUsdMinor - dashboard.monthlyExpenseUsdMinor) /
                dashboard.monthlyIncomeUsdMinor) *
                10000
            )
          : 0,
      runwayMonthsTenths: Math.round(
        (dashboard.liquidUsdMinor /
          Math.max(100, st.cascadeConfig.monthlyBaseCostUsdMinor)) *
          10
      ),
    });

  return (
    <div className="fin fin--dashboard">
      <header className="fin__head">
        <div>
          <h1 className="fin__title">Finanzas</h1>
          <p className="fin__subtitle">
            Base: <strong>USD</strong> · Dólar: <strong>$ {formatFx(latestFxMicros)}</strong>
          </p>
        </div>
        <button
          type="button"
          className="fin-btn fin-btn--cyan"
          onClick={() => setShowSettings((value) => !value)}
        >
          Ajustes
        </button>
      </header>

      <div className="fin__body">
        {showSettings && (
          <section className="fin-panel fin-settings">
            <div className="fin-section-head">
              <div>
                <p className="fin-eyebrow">Configuración</p>
                <h2>Ajustes rápidos</h2>
              </div>
              <button
                type="button"
                className="fin-icon-button"
                aria-label="Cerrar ajustes"
                onClick={() => setShowSettings(false)}
              >
                ×
              </button>
            </div>
            <div className="fin-grid-3">
              <label className="fin-field">
                Cotización USD (ARS)
                <input
                  type="text"
                  inputMode="decimal"
                  value={fxInput}
                  placeholder={formatFx(latestFxMicros)}
                  onChange={(e) => setFxInput(e.target.value)}
                />
              </label>
              <label className="fin-field">
                Costo base mensual (ARS)
                <input
                  type="text"
                  inputMode="decimal"
                  value={baseCostInput}
                  placeholder={String(
                    Math.round(
                      (st.cascadeConfig.monthlyBaseCostUsdMinor * latestFxMicros) /
                        FX_SCALE /
                        100
                    )
                  )}
                  onChange={(e) => setBaseCostInput(e.target.value)}
                />
              </label>
              <label className="fin-field">
                Meta de blindaje (meses)
                <input
                  type="number"
                  min={3}
                  max={24}
                  value={shieldMonthsInput}
                  placeholder={String(st.cascadeConfig.shieldTargetMonths)}
                  onChange={(e) => setShieldMonthsInput(e.target.value)}
                />
              </label>
            </div>
            <div className="fin-actions-row">
              <button
                type="button"
                className="fin-btn fin-btn--main"
                onClick={async () => {
                  if (fxInput.trim()) {
                    await financeActions.setTodayFxRate(parseFxToMicros(fxInput));
                  }
                  await financeActions.updateCascadeConfig({
                    ...st.cascadeConfig,
                    monthlyBaseCostUsdMinor: baseCostInput.trim()
                      ? toUsdMinor(
                          parseMoneyToMinor(baseCostInput),
                          "ARS",
                          latestFxMicros
                        )
                      : st.cascadeConfig.monthlyBaseCostUsdMinor,
                    shieldTargetMonths: shieldMonthsInput.trim()
                      ? Math.max(3, Number(shieldMonthsInput) || 6)
                      : st.cascadeConfig.shieldTargetMonths,
                  });
                  setFxInput("");
                  setBaseCostInput("");
                  setShieldMonthsInput("");
                }}
              >
                Guardar ajustes
              </button>
              <label className="fin-btn fin-btn--cyan">
                Importar backup
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json"
                  hidden
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    await financeActions.importBackupJson(await file.text());
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                className="fin-btn"
                onClick={() => {
                  const blob = new Blob([financeActions.exportBackupJson()], {
                    type: "application/json",
                  });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = `fedeplace-finanzas-${todayIso()}.json`;
                  link.click();
                  URL.revokeObjectURL(url);
                }}
              >
                Exportar backup
              </button>
            </div>
          </section>
        )}

        <section className="fin-hero-row">
          <article className="fin-stat fin-stat--hero">
            <span>Patrimonio total</span>
            <strong>{formatArs(dashboard.netWorthUsdMinor)}</strong>
            <small>
              Líquido + posiciones + proyectos − deudas
            </small>
          </article>
          <article className="fin-stat fin-stat--liquid">
            <span>Plata líquida</span>
            <strong>{formatMoney(pocketArsFromBoth, "ARS")}</strong>
            <small>Billetera ARS + caja USD</small>
          </article>
          <article className="fin-stat">
            <span>Ingresos del mes</span>
            <strong>{formatArs(dashboard.monthlyIncomeUsdMinor)}</strong>
            <small>Ingresos líquidos confirmados</small>
          </article>
          <article className="fin-stat">
            <span>Gastos del mes</span>
            <strong>{formatArs(dashboard.monthlyExpenseUsdMinor)}</strong>
            <small>Movimientos personales</small>
          </article>
        </section>

        {st.lastCascadeSuggestion && (
          <section className="fin-cascade-banner">
            <div className="fin-row-between">
              <div>
                <p className="fin-eyebrow">Sugerencia automática</p>
                <h2>Cubetas para tu último ingreso</h2>
              </div>
              <button
                type="button"
                className="fin-btn"
                onClick={() => financeActions.dismissCascadeSuggestion()}
              >
                Entendido
              </button>
            </div>
            <div className="fin-buckets">
              {st.lastCascadeSuggestion.allocations.map((allocation) => (
                <div key={allocation.bucketId} className="fin-bucket">
                  <span>{allocation.name}</span>
                  <strong>{formatMoney(allocation.suggestedUsdMinor, "USD")}</strong>
                  <small>{formatPctFromBps(allocation.targetBps)}</small>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="fin-panel">
          <div className="fin-section-head">
            <div>
              <p className="fin-eyebrow">Caja principal</p>
              <h2>Plata líquida</h2>
            </div>
            <strong className="fin-big-balance">{formatMoney(pocketArsFromBoth, "ARS")}</strong>
          </div>
          <div className="fin-action-tabs" role="tablist" aria-label="Acción de caja">
            {([
              ["ingreso", "+ Ingreso"],
              ["gasto", "− Gasto"],
              ["transferencia", "↔ Proyecto"],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={moneyAction === value ? "is-on" : ""}
                onClick={() => {
                  setMoneyAction(value);
                  setFlowError("");
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {moneyAction === "ingreso" && (
            <div className="fin-grid-3">
              <label className="fin-field">
                Importe líquido
                <input
                  type="text"
                  inputMode="decimal"
                  value={liquidAmount}
                  placeholder="Ej: 500"
                  onChange={(e) => setLiquidAmount(e.target.value)}
                />
              </label>
              <label className="fin-field">
                Moneda
                <select
                  value={liquidCurrency}
                  onChange={(e) => setLiquidCurrency(e.target.value as CurrencyCode)}
                >
                  <option value="ARS">Pesos (ARS)</option>
                  <option value="USD">Dólares (USD)</option>
                </select>
              </label>
              <label className="fin-field">
                Origen
                <select
                  value={liquidSource}
                  onChange={(e) => setLiquidSource(e.target.value as LiquidIncomeSource)}
                >
                  <option value="sueldo">Sueldo</option>
                  <option value="dividendo">Dividendo</option>
                  <option value="venta">Venta</option>
                  <option value="otro">Otro</option>
                </select>
              </label>
              <label className="fin-field">
                Nota
                <input
                  type="text"
                  value={liquidNote}
                  placeholder="Ej: Cliente enero"
                  onChange={(e) => setLiquidNote(e.target.value)}
                />
              </label>
              <button type="button" className="fin-btn fin-btn--main" onClick={() => void saveIncome()}>
                Cargar ingreso líquido
              </button>
            </div>
          )}

          {moneyAction === "gasto" && (
            <div className="fin-grid-3">
              <label className="fin-field">
                Gasto
                <input
                  type="text"
                  inputMode="decimal"
                  value={expenseAmount}
                  placeholder="Ej: 80"
                  onChange={(e) => setExpenseAmount(e.target.value)}
                />
              </label>
              <label className="fin-field">
                Moneda
                <select
                  value={expenseCurrency}
                  onChange={(e) => setExpenseCurrency(e.target.value as CurrencyCode)}
                >
                  <option value="ARS">Pesos (ARS)</option>
                  <option value="USD">Dólares (USD)</option>
                </select>
              </label>
              <label className="fin-field">
                Concepto
                <input
                  type="text"
                  value={expenseNote}
                  placeholder="Ej: Supermercado"
                  onChange={(e) => setExpenseNote(e.target.value)}
                />
              </label>
              <button type="button" className="fin-btn fin-btn--main" onClick={() => void saveExpense()}>
                Registrar gasto
              </button>
            </div>
          )}

          {moneyAction === "transferencia" && (
            <div className="fin-grid-3">
              <label className="fin-field">
                Importe
                <input
                  type="text"
                  inputMode="decimal"
                  value={transferAmount}
                  placeholder="Ej: 200"
                  onChange={(e) => setTransferAmount(e.target.value)}
                />
              </label>
              <label className="fin-field">
                Moneda
                <select
                  value={transferCurrency}
                  onChange={(e) => setTransferCurrency(e.target.value as CurrencyCode)}
                >
                  <option value="ARS">Pesos (ARS)</option>
                  <option value="USD">Dólares (USD)</option>
                </select>
              </label>
              <label className="fin-field">
                Movimiento
                <select
                  value={transferDirection}
                  onChange={(e) =>
                    setTransferDirection(e.target.value as "contribute" | "withdraw")
                  }
                >
                  <option value="contribute">Aportar a proyecto</option>
                  <option value="withdraw">Retirar de proyecto</option>
                </select>
              </label>
              <label className="fin-field">
                Proyecto
                <select
                  value={effectiveTransferVentureId}
                  onChange={(e) => setTransferVentureId(e.target.value)}
                  disabled={st.ventures.length === 0}
                >
                  {st.ventures.map((venture) => (
                    <option key={venture.id} value={venture.id}>
                      {venture.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fin-field">
                Nota
                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="Opcional"
                />
              </label>
              <button type="button" className="fin-btn fin-btn--main" onClick={() => void saveTransfer()}>
                Mover al proyecto
              </button>
            </div>
          )}
          {flowError && <p className="fin-error" role="alert">{flowError}</p>}
        </section>

        <section className="fin-kpis">
          {dashboard.kpis.map((kpi) => (
            <article key={kpi.id} className={`fin-kpi fin-kpi--${kpi.status}`}>
              <div className="fin-row-between">
                <span className="fin-kpi__label">{kpi.label}</span>
                <span className={`fin-light fin-light--${kpi.status}`} />
              </div>
              <strong className="fin-kpi__val">{kpi.valueText}</strong>
              <p className="fin-kpi__hint">{kpi.hint}</p>
            </article>
          ))}
        </section>

        <section className="fin-panel">
          <div className="fin-section-head">
            <div>
              <p className="fin-eyebrow">Historial</p>
              <h2>Últimos movimientos</h2>
            </div>
            <strong className="fin-pocket-label">{st.entries.length} movimientos</strong>
          </div>
          {st.entries.length === 0 ? (
            <p className="fin-muted">Todavía no cargaste movimientos.</p>
          ) : (
            <ul className="fin-list fin-list--scroll" ref={movementsRef}>
              {st.entries.slice(0, 100).map((entry) => {
                const line = st.lines.find((item) => item.entryId === entry.id);
                const entity = st.entities.find((item) => item.id === entry.entityId);
                const linkedTrade = st.trades.find(
                  (trade) => trade.journalEntryId === entry.id
                );
                return (
                  <li key={entry.id} className="fin-movement-row">
                    <div className="fin-movement-main">
                      <strong>{entry.description}</strong>
                      <small>
                        {entry.date} · {entity?.name ?? "Personal"} ·{" "}
                        {entry.status === "pending" ? "PENDIENTE" : "Confirmado"}
                      </small>
                    </div>
                    {line && (
                      <strong className="fin-movement-amount">
                        {formatMoney(line.amountMinor, line.currency)}
                        <small>{formatMoney(line.usdMinor, "USD")}</small>
                      </strong>
                    )}
                    <div className="fin-movement-actions">
                      {entry.status === "pending" && (
                        <button
                          type="button"
                          className="fin-btn fin-btn--cyan"
                          onClick={() => void financeActions.settlePendingEntry(entry.id)}
                        >
                          Liquidar
                        </button>
                      )}
                      <button
                        type="button"
                        className="fin-icon-button fin-icon-button--danger"
                        aria-label={`Eliminar ${entry.description}`}
                        title="Eliminar movimiento"
                        onClick={() => {
                          if (!window.confirm(`¿Eliminar "${entry.description}"?`)) return;
                          if (linkedTrade) {
                            void financeActions.deleteTrade(linkedTrade.id);
                          } else {
                            void financeActions.deleteEntry(entry.id);
                          }
                        }}
                      >
                        ×
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="fin-dashboard-grid">
          <section className="fin-panel">
            <div className="fin-section-head">
              <div>
                <p className="fin-eyebrow">Distribución</p>
                <h2>Niveles de riesgo</h2>
              </div>
            </div>
            <RiskAllocationChart tiers={portfolio.tiers} fxMicros={latestFxMicros} />
          </section>

          <section className="fin-panel">
            <div className="fin-section-head">
              <div>
                <p className="fin-eyebrow">Historial</p>
                <h2>Evolución mensual</h2>
              </div>
              <button type="button" className="fin-btn fin-btn--cyan" onClick={() => void saveSnapshot()}>
                Guardar mes
              </button>
            </div>
            <NetWorthHistoryChart snapshots={st.snapshots} />
          </section>
        </div>

        <div className="fin-dashboard-grid">
          <section className="fin-panel">
            <div className="fin-section-head">
              <div>
                <p className="fin-eyebrow">Proyecto</p>
                <h2>Crear proyecto</h2>
              </div>
            </div>
            <div className="fin-grid-2">
              <label className="fin-field">
                Nombre
                <input value={vName} onChange={(e) => setVName(e.target.value)} placeholder="Ej: Micro-SaaS" />
              </label>
              <label className="fin-field">
                Etapa
                <select value={vStage} onChange={(e) => setVStage(e.target.value as VentureStage)}>
                  <option value="idea">Idea</option>
                  <option value="building">Construcción</option>
                  <option value="launched">Lanzado</option>
                  <option value="scaling">Escalando</option>
                  <option value="paused">Pausado</option>
                </select>
              </label>
              <label className="fin-field">
                Stop-loss (USD)
                <input value={vStopLoss} onChange={(e) => setVStopLoss(e.target.value)} />
              </label>
              <label className="fin-field">
                Fecha límite
                <input type="date" value={vDeadline} onChange={(e) => setVDeadline(e.target.value)} />
              </label>
            </div>
            <button
              type="button"
              className="fin-btn fin-btn--main"
              disabled={!vName.trim()}
              onClick={async () => {
                await financeActions.createVenture({
                  name: vName,
                  stage: vStage,
                  stopLossUsdMinor: parseMoneyToMinor(vStopLoss),
                  validationDeadline: vDeadline,
                  maxMaintHoursWeek: 5,
                });
                setVName("");
              }}
            >
              Crear proyecto
            </button>
            {st.ventures.length > 0 && (
              <ul className="fin-list fin-project-list">
                {st.ventures.map((venture) => (
                  <li key={venture.id} className="fin-project-row">
                    <div>
                      <strong>{venture.name}</strong>
                      <small>{venture.stage}</small>
                    </div>
                    <button
                      type="button"
                      className="fin-icon-button fin-icon-button--danger"
                      aria-label={`Eliminar proyecto ${venture.name}`}
                      onClick={() => {
                        if (window.confirm(`¿Eliminar el proyecto "${venture.name}" y sus movimientos?`)) {
                          void financeActions.deleteVenture(venture.id);
                        }
                      }}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="fin-panel">
            <div className="fin-section-head">
              <div>
                <p className="fin-eyebrow">Activo</p>
                <h2>Agregar activo</h2>
              </div>
            </div>
            <div className="fin-grid-2">
              <label className="fin-field">
                Ticker
                <input value={instTicker} onChange={(e) => setInstTicker(e.target.value)} placeholder="Ej: SPY" />
              </label>
              <label className="fin-field">
                Nombre
                <input value={instName} onChange={(e) => setInstName(e.target.value)} placeholder="Ej: S&P 500" />
              </label>
              <label className="fin-field">
                Tipo
                <select
                  value={instClass}
                  onChange={(e) => setInstClass(e.target.value as AssetClass)}
                >
                  <option value="money_market">Money Market</option>
                  <option value="bond">Bono / ON / Letra</option>
                  <option value="cedear">CEDEAR</option>
                  <option value="etf">ETF</option>
                  <option value="stock">Acción</option>
                  <option value="venture">Proyecto</option>
                </select>
              </label>
            </div>
            <button
              type="button"
              className="fin-btn fin-btn--main"
              disabled={!instTicker.trim()}
              onClick={async () => {
                const instrumentId = await financeActions.createInstrument({
                  ticker: instTicker,
                  name: instName,
                  assetClass: instClass,
                  riskTier:
                    instClass === "money_market"
                      ? 1
                      : instClass === "bond"
                        ? 2
                        : instClass === "venture"
                          ? 4
                          : 3,
                  currency: "USD",
                });
                setTradeInstId(instrumentId);
                setInstTicker("");
                setInstName("");
              }}
            >
              Agregar activo
            </button>
          </section>
        </div>

        <section className="fin-panel">
          <div className="fin-section-head">
            <div>
              <p className="fin-eyebrow">Operación</p>
              <h2>Comprar, vender o cobrar</h2>
            </div>
            <strong className="fin-pocket-label">
              Bolsillo: {formatMoney(pocketArsFromBoth, "ARS")}
            </strong>
          </div>
          {st.instruments.length === 0 ? (
            <p className="fin-muted">Agregá primero un activo para registrar operaciones.</p>
          ) : (
            <div className="fin-grid-4">
              <label className="fin-field">
                Activo
                <select
                  value={effectiveTradeInstId}
                  onChange={(e) => setTradeInstId(e.target.value)}
                >
                  {st.instruments.map((instrument) => (
                    <option key={instrument.id} value={instrument.id}>
                      {instrument.ticker} · {instrument.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fin-field">
                Operación
                <select value={tradeType} onChange={(e) => setTradeType(e.target.value as TradeType)}>
                  <option value="buy">Compra</option>
                  <option value="sell">Venta</option>
                  <option value="dividend">Dividendo</option>
                  <option value="coupon">Cupón / Renta</option>
                  <option value="fee">Comisión</option>
                </select>
              </label>
              <label className="fin-field">
                Cantidad
                <input
                  type="text"
                  inputMode="decimal"
                  value={tradeQty}
                  onChange={(e) => setTradeQty(e.target.value)}
                />
              </label>
              <label className="fin-field">
                Precio / monto
                <input
                  type="text"
                  inputMode="decimal"
                  value={tradePrice}
                  placeholder="Ej: 45.50"
                  onChange={(e) => setTradePrice(e.target.value)}
                />
              </label>
              <label className="fin-field">
                Moneda
                <select
                  value={tradeCurrency}
                  onChange={(e) => setTradeCurrency(e.target.value as CurrencyCode)}
                >
                  <option value="ARS">Pesos (ARS)</option>
                  <option value="USD">Dólares (USD)</option>
                </select>
              </label>
              <label className="fin-field">
                Comisión USD
                <input
                  type="text"
                  inputMode="decimal"
                  value={tradeFee}
                  onChange={(e) => setTradeFee(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="fin-btn fin-btn--main fin-operation-save"
                disabled={parseMoneyToMinor(tradePrice) <= 0}
                onClick={async () => {
                  setTradeError("");
                  try {
                    const amountMinor = parseMoneyToMinor(tradePrice);
                    const grossMinor =
                      tradeType === "buy" || tradeType === "sell"
                        ? Math.round((parseQtyToMicros(tradeQty) * amountMinor) / 1_000_000)
                        : amountMinor;
                    const feeMinor = parseMoneyToMinor(tradeFee);
                    const requiredMinor = tradeType === "buy" ? grossMinor + feeMinor : 0;
                    const requiredUsdMinor = toUsdMinor(
                      requiredMinor,
                      tradeCurrency,
                      latestFxMicros
                    );
                    const availableTradeUsdMinor =
                      tradeCurrency === "ARS" ? pocketArsMinor : pocketUsdMinor;
                    if (tradeType === "buy" && requiredUsdMinor > availableTradeUsdMinor) {
                      throw new Error("No tenés suficiente plata líquida para esta compra.");
                    }
                    await financeActions.recordInvestmentTrade({
                      instrumentId: effectiveTradeInstId,
                      type: tradeType,
                      date: todayIso(),
                      qtyMicros: parseQtyToMicros(tradeQty),
                      unitPriceMinor: amountMinor,
                      feeMinor,
                      currency: tradeCurrency,
                      fxRateMicros: latestFxMicros,
                      cashAccountId:
                        tradeCurrency === "ARS" ? "acc_p_cash_ars" : "acc_p_cash_usd",
                    });
                    setTradePrice("");
                  } catch (err) {
                    setTradeError(err instanceof Error ? err.message : "No se pudo guardar la operación.");
                  }
                }}
              >
                Guardar operación
              </button>
            </div>
          )}
          {tradeError && <p className="fin-error" role="alert">{tradeError}</p>}
        </section>

        <section className="fin-panel">
          <div className="fin-section-head">
            <div>
              <p className="fin-eyebrow">Portafolio</p>
              <h2>Posiciones</h2>
            </div>
            <strong className="fin-pocket-label">
              Pasivos: {formatMoney(portfolio.totalPassiveIncomeUsdMinor, "USD")}
            </strong>
          </div>
          {portfolio.positions.length === 0 ? (
            <p className="fin-muted">Todavía no tenés posiciones registradas.</p>
          ) : (
            <ul className="fin-list">
              {portfolio.positions.map((position) => {
                const isOpen = openPositionId === position.instrument.id;
                const trades = st.trades
                  .filter((trade) => trade.instrumentId === position.instrument.id)
                  .sort((a, b) => b.date.localeCompare(a.date));
                return (
                  <li key={position.instrument.id} className="fin-position">
                    <div className="fin-entry-row">
                      <button
                        type="button"
                        className="fin-position__main"
                        onClick={() => setOpenPositionId(isOpen ? null : position.instrument.id)}
                      >
                        <strong>{position.instrument.ticker} · {position.instrument.name}</strong>
                        <small>
                          Cantidad {formatQty(position.qtyMicros)} · PPC{" "}
                          {formatMoney(position.avgCostUsdMinor, "USD")} · Mercado{" "}
                          {formatMoney(position.marketValueUsdMinor, "USD")}
                        </small>
                      </button>
                      <div className="fin-position__actions">
                        <strong>{formatMoney(position.marketValueUsdMinor, "USD")}</strong>
                        <button
                          type="button"
                          className="fin-position__toggle"
                          aria-label={isOpen ? "Ocultar movimientos" : "Ver movimientos"}
                          onClick={() => setOpenPositionId(isOpen ? null : position.instrument.id)}
                        >
                          {isOpen ? "▲" : "▼"}
                        </button>
                        <button
                          type="button"
                          className="fin-icon-button fin-icon-button--danger"
                          aria-label={`Eliminar posición ${position.instrument.ticker}`}
                          onClick={() => {
                            if (window.confirm(`¿Eliminar ${position.instrument.ticker} y todos sus movimientos?`)) {
                              setOpenPositionId(null);
                              void financeActions.deleteInstrument(position.instrument.id);
                            }
                          }}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                    {isOpen && (
                      <div className="fin-market-price-editor">
                        <label className="fin-field">
                          Valor actual por unidad
                          <input
                            type="text"
                            inputMode="decimal"
                            value={marketPriceInputs[position.instrument.id] ?? ""}
                            placeholder={formatMoney(position.currentUnitUsdMinor, "USD")}
                            onChange={(e) =>
                              setMarketPriceInputs((current) => ({
                                ...current,
                                [position.instrument.id]: e.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="fin-field">
                          Moneda
                          <select
                            value={marketPriceCurrencies[position.instrument.id] ?? "ARS"}
                            onChange={(e) =>
                              setMarketPriceCurrencies((current) => ({
                                ...current,
                                [position.instrument.id]: e.target.value as CurrencyCode,
                              }))
                            }
                          >
                            <option value="ARS">Pesos (ARS)</option>
                            <option value="USD">Dólares (USD)</option>
                          </select>
                        </label>
                        <button
                          type="button"
                          className="fin-btn fin-btn--cyan"
                          disabled={
                            parseMoneyToMinor(
                              marketPriceInputs[position.instrument.id] ?? ""
                            ) <= 0
                          }
                          onClick={() => {
                            const raw = marketPriceInputs[position.instrument.id] ?? "";
                            const currency =
                              marketPriceCurrencies[position.instrument.id] ?? "ARS";
                            const priceMinor = parseMoneyToMinor(raw);
                            if (priceMinor <= 0) return;
                            void financeActions.updateMarketPrice(
                              position.instrument.id,
                              priceMinor,
                              currency,
                              latestFxMicros
                            );
                            setMarketPriceInputs((current) => ({
                              ...current,
                              [position.instrument.id]: "",
                            }));
                          }}
                        >
                          Actualizar valor
                        </button>
                      </div>
                    )}
                    {isOpen && (
                      <div className="fin-position__history">
                        <h3>Movimientos ({trades.length})</h3>
                        {trades.length === 0 ? (
                          <p className="fin-muted">Todavía no hay movimientos.</p>
                        ) : (
                          <ul className="fin-list">
                            {trades.map((trade) => (
                              <li key={trade.id} className="fin-trade-row">
                                <div>
                                  <strong>
                                    {trade.type === "buy"
                                      ? "Compra"
                                      : trade.type === "sell"
                                        ? "Venta"
                                        : trade.type === "dividend"
                                          ? "Dividendo"
                                          : trade.type === "coupon"
                                            ? "Cupón"
                                            : "Comisión"}
                                  </strong>
                                  <small>
                                    {trade.date} · {formatQty(trade.qtyMicros)} unidades ·{" "}
                                    {formatMoney(trade.totalUsdMinor, "USD")}
                                  </small>
                                  <small>
                                    {trade.type === "buy"
                                      ? "Precio de compra"
                                      : trade.type === "sell"
                                        ? "Precio de venta"
                                        : "Precio / monto"}
                                    :{" "}
                                    {formatMoney(trade.unitPriceMinor, trade.currency)}
                                    {trade.currency === "USD" &&
                                      ` · ${formatMoney(
                                        Math.round(
                                          (trade.unitPriceMinor * trade.fxRateMicros) / 1_000_000
                                        ),
                                        "ARS"
                                      )}`}
                                    {trade.feeMinor > 0 &&
                                      ` · Comisión ${formatMoney(trade.feeMinor, trade.currency)}`}
                                  </small>
                                </div>
                                <button
                                  type="button"
                                  className="fin-icon-button fin-icon-button--danger"
                                  aria-label="Eliminar movimiento"
                                  onClick={() => {
                                    if (window.confirm("¿Eliminar este movimiento de la posición?")) {
                                      void financeActions.deleteTrade(trade.id);
                                    }
                                  }}
                                >
                                  ×
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {st.toast && (
        <div className="fin__toast" role="status" aria-live="polite">
          {st.toast}
        </div>
      )}
    </div>
  );
}
