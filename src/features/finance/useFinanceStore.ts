import { useSyncExternalStore } from "react";
import {
  PERSONAL_ENTITY_ID,
  type Account,
  type AssetClass,
  type CascadeConfig,
  type CascadeSuggestion,
  type CurrencyCode,
  type EntryStatus,
  type FinanceEntity,
  type FxRate,
  type InvestmentInstrument,
  type InvestmentTrade,
  type JournalEntry,
  type JournalLine,
  type MarketPrice,
  type MonthlySnapshot,
  type PortfolioTarget,
  type RiskTier,
  type TradeType,
  type Venture,
  type VentureInfraItem,
  type VentureStage,
  type VentureTimeLog,
} from "../../domain/finance/types";
import {
  createDefaultCascadeConfig,
  createDefaultFxRate,
  createDefaultPortfolioTargets,
  createPersonalAccounts,
  createPersonalEntity,
  createVentureAccounts,
} from "../../domain/finance/chartSeed";
import {
  buildFirewallTransferPair,
  buildSimpleEntry,
  validateEntryBundle,
} from "../../domain/finance/ledgerEngine";
import { calculateCascadeSuggestion } from "../../domain/finance/cascadeEngine";
import {
  createFinanceId,
  currentMonthIso,
  FX_SCALE,
  QTY_SCALE,
  todayIso,
  toUsdMinor,
} from "../../domain/finance/money";
import {
  financeRepository,
  type FinanceDataset,
} from "../../data/repositories/financeRepository";
import {
  STORE_ACCOUNTS,
  STORE_ENTITIES,
  STORE_ENTRIES,
  STORE_FX,
  STORE_INSTRUMENTS,
  STORE_LINES,
  STORE_PRICES,
  STORE_SNAPSHOTS,
  STORE_TIMELOGS,
  STORE_TRADES,
  STORE_VENTURES,
} from "../../data/repositories/financeDb";

export interface FinanceState {
  hydrated: boolean;
  hydrating: boolean;
  entities: FinanceEntity[];
  accounts: Account[];
  entries: JournalEntry[];
  lines: JournalLine[];
  fxRates: FxRate[];
  cascadeConfig: CascadeConfig;
  ventures: Venture[];
  timeLogs: VentureTimeLog[];
  instruments: InvestmentInstrument[];
  trades: InvestmentTrade[];
  prices: MarketPrice[];
  targets: PortfolioTarget[];
  snapshots: MonthlySnapshot[];
  lastCascadeSuggestion: CascadeSuggestion | null;
  toast: string | null;
}

const initialState: FinanceState = {
  hydrated: false,
  hydrating: false,
  entities: [],
  accounts: [],
  entries: [],
  lines: [],
  fxRates: [],
  cascadeConfig: createDefaultCascadeConfig(),
  ventures: [],
  timeLogs: [],
  instruments: [],
  trades: [],
  prices: [],
  targets: createDefaultPortfolioTargets(),
  snapshots: [],
  lastCascadeSuggestion: null,
  toast: null,
};

let state: FinanceState = initialState;
let toastTimer: number | undefined;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function setState(patch: Partial<FinanceState>) {
  state = { ...state, ...patch };
  emit();
}

function showToast(msg: string) {
  window.clearTimeout(toastTimer);
  setState({ toast: msg });
  toastTimer = window.setTimeout(() => setState({ toast: null }), 2800);
}

export function useFinanceStore(): FinanceState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state
  );
}

export function getLatestFxMicros(fxRates: FxRate[]): number {
  if (fxRates.length === 0) return 1200 * FX_SCALE;
  const sorted = [...fxRates].sort((a, b) => b.date.localeCompare(a.date));
  return sorted[0].rateMicros;
}

function inferredInstrumentRiskTier(assetClass: AssetClass): RiskTier {
  if (assetClass === "money_market") return 1;
  if (assetClass === "bond") return 2;
  if (assetClass === "venture") return 4;
  return 3;
}

export const financeActions = {
  async hydrate(): Promise<void> {
    if (state.hydrated || state.hydrating) return;
    setState({ hydrating: true });

    const data = await financeRepository.loadAll();
    if (data.entities.length === 0) {
      const entity = createPersonalEntity();
      const accounts = createPersonalAccounts();
      const fx = createDefaultFxRate();
      const cascade = createDefaultCascadeConfig();
      const targets = createDefaultPortfolioTargets();
      await financeRepository.seedInitial({ entity, accounts, fx, cascade, targets });
      setState({
        hydrated: true,
        hydrating: false,
        entities: [entity],
        accounts,
        fxRates: [fx],
        cascadeConfig: cascade,
        targets,
      });
      return;
    }

    const instruments = data.instruments.map((instrument) => {
      const expectedTier = inferredInstrumentRiskTier(instrument.assetClass);
      if (instrument.riskTier === expectedTier) return instrument;
      return { ...instrument, riskTier: expectedTier };
    });
    const accounts = data.accounts.map((account) =>
      account.id === "acc_p_cash_ars"
        ? { ...account, riskTier: 0 as RiskTier }
        : account
    );
    const targets =
      data.targets.length === 5 && data.targets.some((t) => t.riskTier === 0)
        ? data.targets
        : createDefaultPortfolioTargets();
    const activeEntityIds = new Set(data.entities.map((entity) => entity.id));
    const activeVentureEntityIds = new Set(
      data.ventures.map((venture) => venture.entityId)
    );
    const orphanEntryIds = new Set(
      data.entries
        .filter((entry) => !activeEntityIds.has(entry.entityId))
        .map((entry) => entry.id)
    );
    for (const entry of data.entries) {
      if (entry.entityId !== PERSONAL_ENTITY_ID || !entry.transferGroupId) continue;
      const pair = data.entries.filter(
        (candidate) => candidate.transferGroupId === entry.transferGroupId
      );
      const hasActiveVentureSide = pair.some(
        (candidate) =>
          candidate.entityId !== PERSONAL_ENTITY_ID &&
          activeVentureEntityIds.has(candidate.entityId)
      );
      if (!hasActiveVentureSide) {
        for (const candidate of pair) orphanEntryIds.add(candidate.id);
      }
    }
    const orphanLines = data.lines.filter((line) => orphanEntryIds.has(line.entryId));
    if (orphanEntryIds.size > 0) {
      await Promise.all([
        financeRepository.deleteRows(STORE_ENTRIES, Array.from(orphanEntryIds)),
        financeRepository.deleteRows(
          STORE_LINES,
          orphanLines.map((line) => line.id)
        ),
      ]);
    }
    const cleanedEntries = data.entries.filter((entry) => !orphanEntryIds.has(entry.id));
    const cleanedLines = data.lines.filter((line) => !orphanEntryIds.has(line.entryId));
    await Promise.all(
      [
        ...instruments
        .filter((instrument, index) =>
          instrument.riskTier !== data.instruments[index]?.riskTier
        )
        .map((instrument) => financeRepository.saveInstrument(instrument)),
        ...accounts
          .filter((account, index) => account.riskTier !== data.accounts[index]?.riskTier)
          .map((account) => financeRepository.saveAccounts([account])),
        ...(targets !== data.targets
          ? [financeRepository.savePortfolioTargets(targets)]
          : [])
      ]
    );

    setState({
      hydrated: true,
      hydrating: false,
      entities: data.entities,
      accounts,
      entries: cleanedEntries.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
      lines: cleanedLines,
      fxRates: data.fxRates.sort((a, b) => b.date.localeCompare(a.date)),
      cascadeConfig: data.cascadeConfig[0] ?? createDefaultCascadeConfig(),
      ventures: data.ventures,
      timeLogs: data.timeLogs.sort((a, b) => b.date.localeCompare(a.date)),
      instruments,
      trades: data.trades.sort((a, b) => b.date.localeCompare(a.date)),
      prices: data.prices,
      targets,
      snapshots: data.snapshots.sort((a, b) => a.month.localeCompare(b.month)),
    });
  },

  dismissCascadeSuggestion() {
    setState({ lastCascadeSuggestion: null });
  },

  async setTodayFxRate(rateMicros: number, source: FxRate["source"] = "manual"): Promise<void> {
    const date = todayIso();
    const fx: FxRate = {
      key: `${date}::ARS`,
      date,
      rateMicros,
      source,
      updatedAt: Date.now(),
    };
    const next = [fx, ...state.fxRates.filter((r) => r.key !== fx.key)];
    setState({ fxRates: next });
    await financeRepository.saveFxRate(fx);
    showToast("Cotización del dólar actualizada");
  },

  async updateCascadeConfig(cfg: CascadeConfig): Promise<void> {
    setState({ cascadeConfig: cfg });
    await financeRepository.saveCascadeConfig(cfg);
    showToast("Configuración de 5 cubetas guardada");
  },

  /** Registra un ingreso o gasto simple (la Partida Doble se arma sola). */
  async recordFlow(params: {
    entityId: string;
    flowType: "income" | "expense";
    date: string;
    status: EntryStatus;
    dueDate?: string;
    description: string;
    cashAccountId: string;
    categoryAccountId: string;
    currency: CurrencyCode;
    amountMinor: number;
    fxRateMicros: number;
  }): Promise<void> {
    const accMap = new Map(state.accounts.map((a) => [a.id, a]));
    const bundle = buildSimpleEntry({
      entityId: params.entityId,
      date: params.date,
      status: params.status,
      dueDate: params.dueDate,
      kind: params.flowType,
      description: params.description,
      debitAccountId:
        params.flowType === "income" ? params.cashAccountId : params.categoryAccountId,
      creditAccountId:
        params.flowType === "income" ? params.categoryAccountId : params.cashAccountId,
      currency: params.currency,
      amountMinor: params.amountMinor,
      fxRateMicros: params.fxRateMicros,
    });
    validateEntryBundle(bundle, accMap);
    await financeRepository.saveEntryBundles([bundle]);

    const suggestion =
      params.entityId === PERSONAL_ENTITY_ID &&
      params.flowType === "income" &&
      params.status === "settled"
        ? calculateCascadeSuggestion(
            bundle.entry.id,
            bundle.entry.date,
            bundle.lines[0].usdMinor,
            state.cascadeConfig
          )
        : state.lastCascadeSuggestion;

    setState({
      entries: [bundle.entry, ...state.entries],
      lines: [...state.lines, ...bundle.lines],
      lastCascadeSuggestion: suggestion,
    });
    showToast(params.flowType === "income" ? "Ingreso registrado" : "Gasto registrado");
  },

  /** Transferencia interna dentro de Personal (ej: pasar plata a Fondo de Blindaje). */
  async recordInternalTransfer(params: {
    entityId: string;
    date: string;
    fromAccountId: string;
    toAccountId: string;
    currency: CurrencyCode;
    amountMinor: number;
    fxRateMicros: number;
    description: string;
  }): Promise<void> {
    const accMap = new Map(state.accounts.map((a) => [a.id, a]));
    const bundle = buildSimpleEntry({
      entityId: params.entityId,
      date: params.date,
      status: "settled",
      kind: "transfer",
      description: params.description || "Movimiento entre cuentas",
      debitAccountId: params.toAccountId,
      creditAccountId: params.fromAccountId,
      currency: params.currency,
      amountMinor: params.amountMinor,
      fxRateMicros: params.fxRateMicros,
    });
    validateEntryBundle(bundle, accMap);
    await financeRepository.saveEntryBundles([bundle]);
    setState({
      entries: [bundle.entry, ...state.entries],
      lines: [...state.lines, ...bundle.lines],
    });
    showToast("Movimiento entre cuentas guardado");
  },

  /** Muro Cortafuegos: Personal <-> Proyecto. */
  async recordFirewallTransfer(params: {
    direction: "contribute" | "withdraw";
    ventureId: string;
    personalCashAccountId: string;
    date: string;
    currency: CurrencyCode;
    amountMinor: number;
    fxRateMicros: number;
    description: string;
  }): Promise<void> {
    const venture = state.ventures.find((v) => v.id === params.ventureId);
    if (!venture) return;
    const ventureCashAccountId =
      params.currency === "USD"
        ? `acc_${venture.entityId}_cash_usd`
        : `acc_${venture.entityId}_cash_ars`;

    const pair = buildFirewallTransferPair({
      direction: params.direction,
      ventureEntityId: venture.entityId,
      ventureName: venture.name,
      personalCashAccountId: params.personalCashAccountId,
      ventureCashAccountId,
      date: params.date,
      currency: params.currency,
      amountMinor: params.amountMinor,
      fxRateMicros: params.fxRateMicros,
      description: params.description,
    });

    const accMap = new Map(state.accounts.map((a) => [a.id, a]));
    validateEntryBundle(pair[0], accMap);
    validateEntryBundle(pair[1], accMap);
    await financeRepository.saveEntryBundles(pair);

    const suggestion =
      params.direction === "withdraw"
        ? calculateCascadeSuggestion(
            pair[0].entry.id,
            params.date,
            pair[0].lines[0].usdMinor,
            state.cascadeConfig
          )
        : state.lastCascadeSuggestion;

    setState({
      entries: [pair[0].entry, pair[1].entry, ...state.entries],
      lines: [...state.lines, ...pair[0].lines, ...pair[1].lines],
      lastCascadeSuggestion: suggestion,
    });
    showToast(
      params.direction === "contribute"
        ? `Capital aportado a ${venture.name}`
        : `Utilidades retiradas de ${venture.name}`
    );
  },

  async settlePendingEntry(entryId: string): Promise<void> {
    const entry = state.entries.find((e) => e.id === entryId);
    if (!entry || entry.status !== "pending") return;
    const updated: JournalEntry = {
      ...entry,
      status: "settled",
      settledAt: Date.now(),
      updatedAt: Date.now(),
    };
    await financeRepository.saveEntry(updated);
    setState({
      entries: state.entries.map((e) => (e.id === entryId ? updated : e)),
    });
    showToast("Movimiento marcado como liquidado");
  },

  async deleteEntry(entryId: string): Promise<void> {
    const entry = state.entries.find((e) => e.id === entryId);
    if (!entry) return;

    const entriesToDelete =
      entry.transferGroupId
        ? state.entries.filter((e) => e.transferGroupId === entry.transferGroupId)
        : [entry];
    const entryIds = new Set(entriesToDelete.map((e) => e.id));
    const linesToDelete = state.lines.filter((l) => entryIds.has(l.entryId));

    await Promise.all([
      financeRepository.deleteRows(STORE_ENTRIES, Array.from(entryIds)),
      financeRepository.deleteRows(
        STORE_LINES,
        linesToDelete.map((l) => l.id)
      ),
    ]);
    setState({
      entries: state.entries.filter((e) => !entryIds.has(e.id)),
      lines: state.lines.filter((l) => !entryIds.has(l.entryId)),
      lastCascadeSuggestion:
        state.lastCascadeSuggestion?.sourceEntryId &&
        entryIds.has(state.lastCascadeSuggestion.sourceEntryId)
          ? null
          : state.lastCascadeSuggestion,
    });
    showToast("Movimiento eliminado");
  },

  async deleteTimeLog(timeLogId: string): Promise<void> {
    await financeRepository.deleteRows(STORE_TIMELOGS, [timeLogId]);
    setState({ timeLogs: state.timeLogs.filter((l) => l.id !== timeLogId) });
    showToast("Registro de horas eliminado");
  },

  async deleteVenture(ventureId: string): Promise<void> {
    const venture = state.ventures.find((v) => v.id === ventureId);
    if (!venture) return;

    const accounts = state.accounts.filter((a) => a.entityId === venture.entityId);
    const timeLogs = state.timeLogs.filter((l) => l.ventureId === ventureId);
    const ventureEntries = state.entries.filter((e) => e.entityId === venture.entityId);
    const transferGroups = new Set(
      ventureEntries
        .map((e) => e.transferGroupId)
        .filter((groupId): groupId is string => Boolean(groupId))
    );
    const entryIds = new Set([
      ...ventureEntries.map((e) => e.id),
      ...state.entries
        .filter(
          (e) =>
            transferGroups.has(e.transferGroupId ?? "") ||
            e.entityId === venture.entityId
        )
        .map((e) => e.id),
    ]);
    const lines = state.lines.filter((l) => entryIds.has(l.entryId));

    await Promise.all([
      financeRepository.deleteRows(STORE_VENTURES, [ventureId]),
      financeRepository.deleteRows(STORE_ENTITIES, [venture.entityId]),
      financeRepository.deleteRows(STORE_ACCOUNTS, accounts.map((a) => a.id)),
      financeRepository.deleteRows(STORE_TIMELOGS, timeLogs.map((l) => l.id)),
      financeRepository.deleteRows(STORE_ENTRIES, Array.from(entryIds)),
      financeRepository.deleteRows(STORE_LINES, lines.map((l) => l.id)),
    ]);
    setState({
      ventures: state.ventures.filter((v) => v.id !== ventureId),
      entities: state.entities.filter((e) => e.id !== venture.entityId),
      accounts: state.accounts.filter((a) => a.entityId !== venture.entityId),
      timeLogs: state.timeLogs.filter((l) => l.ventureId !== ventureId),
      entries: state.entries.filter((e) => !entryIds.has(e.id)),
      lines: state.lines.filter((l) => !entryIds.has(l.entryId)),
    });
    showToast(`Proyecto "${venture.name}" eliminado`);
  },

  // ---- Ventures (Productos Digitales) ----
  async createVenture(params: {
    name: string;
    stage: VentureStage;
    stopLossUsdMinor: number;
    validationDeadline: string;
    maxMaintHoursWeek: number;
  }): Promise<void> {
    const now = Date.now();
    const entityId = createFinanceId("ent_v");
    const entity: FinanceEntity = {
      id: entityId,
      kind: "venture",
      name: params.name.trim(),
      color: "violeta",
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    const accounts = createVentureAccounts(entityId);
    const venture: Venture = {
      id: createFinanceId("ven"),
      entityId,
      name: params.name.trim(),
      stage: params.stage,
      stopLossUsdMinor: params.stopLossUsdMinor,
      validationDeadline: params.validationDeadline,
      maxMaintHoursWeek: Math.max(1, params.maxMaintHoursWeek),
      positiveMonthsGoal: 2,
      recurringInfra: [],
      createdAt: now,
      updatedAt: now,
    };

    await financeRepository.saveVentureWithEntity(entity, accounts, venture);
    setState({
      entities: [...state.entities, entity],
      accounts: [...state.accounts, ...accounts],
      ventures: [...state.ventures, venture],
    });
    showToast(`Proyecto "${venture.name}" creado con bolsillo separado`);
  },

  async addVentureInfra(ventureId: string, item: Omit<VentureInfraItem, "id">): Promise<void> {
    const venture = state.ventures.find((v) => v.id === ventureId);
    if (!venture) return;
    const updated: Venture = {
      ...venture,
      recurringInfra: [...venture.recurringInfra, { ...item, id: createFinanceId("inf") }],
      updatedAt: Date.now(),
    };
    await financeRepository.saveVenture(updated);
    setState({
      ventures: state.ventures.map((v) => (v.id === ventureId ? updated : v)),
    });
    showToast("Gasto de infraestructura agregado");
  },

  async logVentureTime(params: {
    ventureId: string;
    date: string;
    minutes: number;
    category: VentureTimeLog["category"];
    note: string;
  }): Promise<void> {
    const log: VentureTimeLog = {
      id: createFinanceId("tl"),
      ...params,
    };
    await financeRepository.saveTimeLog(log);
    setState({ timeLogs: [log, ...state.timeLogs] });
    showToast("Horas registradas");
  },

  // ---- Inversiones ----
  async createInstrument(params: {
    ticker: string;
    name: string;
    assetClass: AssetClass;
    riskTier: RiskTier;
    currency: CurrencyCode;
    couponDate?: string;
  }): Promise<string> {
    const inst: InvestmentInstrument = {
      id: createFinanceId("ins"),
      ticker: params.ticker.trim().toUpperCase(),
      name: params.name.trim() || params.ticker.trim().toUpperCase(),
      assetClass: params.assetClass,
      riskTier: inferredInstrumentRiskTier(params.assetClass),
      currency: params.currency,
      couponDate: params.couponDate || undefined,
      active: true,
    };
    await financeRepository.saveInstrument(inst);
    setState({ instruments: [...state.instruments, inst] });
    showToast(`Activo ${inst.ticker} agregado`);
    return inst.id;
  },

  async deleteInstrument(instrumentId: string): Promise<void> {
    const instrument = state.instruments.find((i) => i.id === instrumentId);
    if (!instrument) return;

    const trades = state.trades.filter((t) => t.instrumentId === instrumentId);
    const entryIds = new Set(trades.map((t) => t.journalEntryId));
    const lines = state.lines.filter((l) => entryIds.has(l.entryId));
    const prices = state.prices.filter((p) => p.instrumentId === instrumentId);

    await Promise.all([
      financeRepository.deleteRows(STORE_INSTRUMENTS, [instrumentId]),
      financeRepository.deleteRows(STORE_TRADES, trades.map((t) => t.id)),
      financeRepository.deleteRows(STORE_ENTRIES, Array.from(entryIds)),
      financeRepository.deleteRows(STORE_LINES, lines.map((l) => l.id)),
      financeRepository.deleteRows(STORE_PRICES, prices.map((p) => p.key)),
    ]);
    setState({
      instruments: state.instruments.filter((i) => i.id !== instrumentId),
      trades: state.trades.filter((t) => t.instrumentId !== instrumentId),
      entries: state.entries.filter((e) => !entryIds.has(e.id)),
      lines: state.lines.filter((l) => !entryIds.has(l.entryId)),
      prices: state.prices.filter((p) => p.instrumentId !== instrumentId),
    });
    showToast(`Activo ${instrument.ticker} eliminado`);
  },

  async deleteTrade(tradeId: string): Promise<void> {
    const trade = state.trades.find((t) => t.id === tradeId);
    if (!trade) return;
    const lines = state.lines.filter((l) => l.entryId === trade.journalEntryId);
    await Promise.all([
      financeRepository.deleteRows(STORE_TRADES, [tradeId]),
      financeRepository.deleteRows(STORE_ENTRIES, [trade.journalEntryId]),
      financeRepository.deleteRows(STORE_LINES, lines.map((l) => l.id)),
    ]);
    setState({
      trades: state.trades.filter((t) => t.id !== tradeId),
      entries: state.entries.filter((e) => e.id !== trade.journalEntryId),
      lines: state.lines.filter((l) => l.entryId !== trade.journalEntryId),
    });
    showToast("Operación de inversión eliminada");
  },

  async recordInvestmentTrade(params: {
    instrumentId: string;
    type: TradeType;
    date: string;
    qtyMicros: number;
    unitPriceMinor: number;
    feeMinor: number;
    currency: CurrencyCode;
    fxRateMicros: number;
    cashAccountId: string;
    note?: string;
  }): Promise<void> {
    const inst = state.instruments.find((i) => i.id === params.instrumentId);
    if (!inst) throw new Error("El activo seleccionado ya no existe.");
    if (params.unitPriceMinor <= 0) throw new Error("Ingresá un precio o monto válido.");
    if (
      (params.type === "buy" || params.type === "sell") &&
      params.qtyMicros <= 0
    ) {
      throw new Error("Ingresá una cantidad válida.");
    }
    const effectiveFx = params.currency === "USD" ? FX_SCALE : params.fxRateMicros;
    const grossMinor =
      params.type === "buy" || params.type === "sell"
        ? Math.round((params.qtyMicros * params.unitPriceMinor) / QTY_SCALE)
        : params.unitPriceMinor;
    const netMinor =
      params.type === "buy"
        ? grossMinor + params.feeMinor
        : params.type === "fee"
          ? Math.max(1, params.feeMinor > 0 ? params.feeMinor : grossMinor)
          : Math.max(1, grossMinor - params.feeMinor);
    const totalUsdMinor = toUsdMinor(netMinor, params.currency, effectiveFx);

    const invAccountId =
      inst.riskTier === 1
        ? "acc_p_shield"
        : inst.riskTier === 2
          ? "acc_p_inv_rf"
          : inst.riskTier === 3
            ? "acc_p_inv_eq"
            : "acc_p_venture_cap";

    let debitAccountId = invAccountId;
    let creditAccountId = params.cashAccountId;
    let kind: JournalEntry["kind"] = "investment_buy";

    if (params.type === "sell") {
      debitAccountId = params.cashAccountId;
      creditAccountId = invAccountId;
      kind = "investment_sell";
    } else if (params.type === "dividend" || params.type === "coupon") {
      debitAccountId = params.cashAccountId;
      creditAccountId = "acc_p_inc_passive";
      kind = "investment_income";
    } else if (params.type === "fee") {
      debitAccountId = "acc_p_exp_fees";
      creditAccountId = params.cashAccountId;
      kind = "expense";
    }

    const bundle = buildSimpleEntry({
      entityId: PERSONAL_ENTITY_ID,
      date: params.date,
      status: "settled",
      kind,
      description: `${params.type.toUpperCase()} ${inst.ticker}${params.note ? ` · ${params.note}` : ""}`,
      debitAccountId,
      creditAccountId,
      currency: params.currency,
      amountMinor: netMinor,
      fxRateMicros: effectiveFx,
      referenceId: inst.id,
    });

    const accMap = new Map(state.accounts.map((a) => [a.id, a]));
    validateEntryBundle(bundle, accMap);

    const trade: InvestmentTrade = {
      id: createFinanceId("trd"),
      instrumentId: inst.id,
      journalEntryId: bundle.entry.id,
      date: params.date,
      type: params.type,
      qtyMicros: params.qtyMicros,
      unitPriceMinor: params.unitPriceMinor,
      feeMinor: params.feeMinor,
      currency: params.currency,
      fxRateMicros: effectiveFx,
      totalUsdMinor,
      note: params.note,
    };

    await financeRepository.saveTradeWithEntry(trade, bundle.entry, bundle.lines);
    setState({
      trades: [trade, ...state.trades],
      entries: [bundle.entry, ...state.entries],
      lines: [...state.lines, ...bundle.lines],
    });
    showToast(`Operación en ${inst.ticker} registrada`);
  },

  async updateMarketPrice(
    instrumentId: string,
    priceMinor: number,
    currency: CurrencyCode,
    fxRateMicros: number
  ): Promise<void> {
    const date = todayIso();
    const usdPriceMinor = toUsdMinor(priceMinor, currency, fxRateMicros);
    const mp: MarketPrice = {
      key: `${instrumentId}::${date}`,
      instrumentId,
      date,
      priceMinor,
      currency,
      usdPriceMinor,
      updatedAt: Date.now(),
    };
    await financeRepository.saveMarketPrice(mp);
    setState({
      prices: [mp, ...state.prices.filter((p) => p.key !== mp.key)],
    });
    showToast("Cotización actualizada");
  },

  async saveMonthlySnapshot(snap: Omit<MonthlySnapshot, "month" | "createdAt">): Promise<void> {
    const month = currentMonthIso();
    const full: MonthlySnapshot = {
      ...snap,
      month,
      createdAt: Date.now(),
    };
    await financeRepository.saveSnapshot(full);
    setState({
      snapshots: [...state.snapshots.filter((s) => s.month !== month), full].sort((a, b) =>
        a.month.localeCompare(b.month)
      ),
    });
    showToast(`Foto mensual ${month} guardada`);
  },

  async deleteMonthlySnapshot(month: string): Promise<void> {
    await financeRepository.deleteRows(STORE_SNAPSHOTS, [month]);
    setState({ snapshots: state.snapshots.filter((s) => s.month !== month) });
    showToast(`Foto mensual ${month} eliminada`);
  },

  async deleteFxRate(key: string): Promise<void> {
    await financeRepository.deleteRows(STORE_FX, [key]);
    setState({ fxRates: state.fxRates.filter((r) => r.key !== key) });
    showToast("Cotización eliminada");
  },

  exportBackupJson(): string {
    const payload: FinanceDataset = {
      entities: state.entities,
      accounts: state.accounts,
      entries: state.entries,
      lines: state.lines,
      fxRates: state.fxRates,
      cascadeConfig: [state.cascadeConfig],
      ventures: state.ventures,
      timeLogs: state.timeLogs,
      instruments: state.instruments,
      trades: state.trades,
      prices: state.prices,
      targets: state.targets,
      snapshots: state.snapshots,
    };
    return JSON.stringify(
      { schema: "fedeplace-finance-v1", exportedAt: new Date().toISOString(), data: payload },
      null,
      2
    );
  },

  async importBackupJson(jsonText: string): Promise<void> {
    const parsed = JSON.parse(jsonText) as { schema?: string; data?: FinanceDataset };
    if (!parsed?.data || !Array.isArray(parsed.data.entities)) {
      throw new Error("Archivo de backup financiero inválido.");
    }
    await financeRepository.replaceDataset(parsed.data);
    state = { ...initialState };
    await financeActions.hydrate();
    showToast("Backup financiero restaurado");
  },
};
