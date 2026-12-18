import type {
  Account,
  CascadeConfig,
  FinanceEntity,
  FxRate,
  InvestmentInstrument,
  InvestmentTrade,
  JournalEntry,
  JournalLine,
  MarketPrice,
  MonthlySnapshot,
  PortfolioTarget,
  Venture,
  VentureTimeLog,
} from "../../domain/finance/types";
import {
  finDelete,
  finDeleteMany,
  finGetAll,
  finPutMany,
  finReplaceAll,
  finWriteTransaction,
  STORE_ACCOUNTS,
  STORE_CASCADE,
  STORE_ENTITIES,
  STORE_ENTRIES,
  STORE_FX,
  STORE_INSTRUMENTS,
  STORE_LINES,
  STORE_PRICES,
  STORE_SNAPSHOTS,
  STORE_TARGETS,
  STORE_TIMELOGS,
  STORE_TRADES,
  STORE_VENTURES,
} from "./financeDb";

export interface FinanceDataset {
  entities: FinanceEntity[];
  accounts: Account[];
  entries: JournalEntry[];
  lines: JournalLine[];
  fxRates: FxRate[];
  cascadeConfig: CascadeConfig[];
  ventures: Venture[];
  timeLogs: VentureTimeLog[];
  instruments: InvestmentInstrument[];
  trades: InvestmentTrade[];
  prices: MarketPrice[];
  targets: PortfolioTarget[];
  snapshots: MonthlySnapshot[];
}

export const financeRepository = {
  async loadAll(): Promise<FinanceDataset> {
    const [
      entities,
      accounts,
      entries,
      lines,
      fxRates,
      cascadeConfig,
      ventures,
      timeLogs,
      instruments,
      trades,
      prices,
      targets,
      snapshots,
    ] = await Promise.all([
      finGetAll<FinanceEntity>(STORE_ENTITIES),
      finGetAll<Account>(STORE_ACCOUNTS),
      finGetAll<JournalEntry>(STORE_ENTRIES),
      finGetAll<JournalLine>(STORE_LINES),
      finGetAll<FxRate>(STORE_FX),
      finGetAll<CascadeConfig>(STORE_CASCADE),
      finGetAll<Venture>(STORE_VENTURES),
      finGetAll<VentureTimeLog>(STORE_TIMELOGS),
      finGetAll<InvestmentInstrument>(STORE_INSTRUMENTS),
      finGetAll<InvestmentTrade>(STORE_TRADES),
      finGetAll<MarketPrice>(STORE_PRICES),
      finGetAll<PortfolioTarget>(STORE_TARGETS),
      finGetAll<MonthlySnapshot>(STORE_SNAPSHOTS),
    ]);

    return {
      entities,
      accounts,
      entries,
      lines,
      fxRates,
      cascadeConfig,
      ventures,
      timeLogs,
      instruments,
      trades,
      prices,
      targets,
      snapshots,
    };
  },

  async saveEntryBundles(bundles: { entry: JournalEntry; lines: JournalLine[] }[]): Promise<void> {
    const entries = bundles.map((b) => b.entry);
    const lines = bundles.flatMap((b) => b.lines);
    await finWriteTransaction([
      { store: STORE_ENTRIES, rows: entries },
      { store: STORE_LINES, rows: lines },
    ]);
  },

  async saveTradeWithEntry(
    trade: InvestmentTrade,
    entry: JournalEntry,
    lines: JournalLine[]
  ): Promise<void> {
    await finWriteTransaction([
      { store: STORE_TRADES, rows: [trade] },
      { store: STORE_ENTRIES, rows: [entry] },
      { store: STORE_LINES, rows: lines },
    ]);
  },

  async saveVentureWithEntity(
    entity: FinanceEntity,
    accounts: Account[],
    venture: Venture
  ): Promise<void> {
    await finWriteTransaction([
      { store: STORE_ENTITIES, rows: [entity] },
      { store: STORE_ACCOUNTS, rows: accounts },
      { store: STORE_VENTURES, rows: [venture] },
    ]);
  },

  async saveFxRate(fx: FxRate): Promise<void> {
    await finPutMany(STORE_FX, [fx]);
  },

  async saveAccounts(accounts: Account[]): Promise<void> {
    await finPutMany(STORE_ACCOUNTS, accounts);
  },

  async savePortfolioTargets(targets: PortfolioTarget[]): Promise<void> {
    await finPutMany(STORE_TARGETS, targets);
  },

  async saveCascadeConfig(cfg: CascadeConfig): Promise<void> {
    await finPutMany(STORE_CASCADE, [cfg]);
  },

  async saveVenture(venture: Venture): Promise<void> {
    await finPutMany(STORE_VENTURES, [venture]);
  },

  async saveTimeLog(log: VentureTimeLog): Promise<void> {
    await finPutMany(STORE_TIMELOGS, [log]);
  },

  async deleteTimeLog(id: string): Promise<void> {
    await finDelete(STORE_TIMELOGS, id);
  },

  async deleteRows(store: Parameters<typeof finDeleteMany>[0], keys: Array<string | number>): Promise<void> {
    await finDeleteMany(store, keys);
  },

  async saveInstrument(inst: InvestmentInstrument): Promise<void> {
    await finPutMany(STORE_INSTRUMENTS, [inst]);
  },

  async saveMarketPrice(price: MarketPrice): Promise<void> {
    await finPutMany(STORE_PRICES, [price]);
  },

  async saveSnapshot(snap: MonthlySnapshot): Promise<void> {
    await finPutMany(STORE_SNAPSHOTS, [snap]);
  },

  async saveEntry(entry: JournalEntry): Promise<void> {
    await finPutMany(STORE_ENTRIES, [entry]);
  },

  async seedInitial(data: {
    entity: FinanceEntity;
    accounts: Account[];
    fx: FxRate;
    cascade: CascadeConfig;
    targets: PortfolioTarget[];
  }): Promise<void> {
    await finWriteTransaction([
      { store: STORE_ENTITIES, rows: [data.entity] },
      { store: STORE_ACCOUNTS, rows: data.accounts },
      { store: STORE_FX, rows: [data.fx] },
      { store: STORE_CASCADE, rows: [data.cascade] },
      { store: STORE_TARGETS, rows: data.targets },
    ]);
  },

  async replaceDataset(data: FinanceDataset): Promise<void> {
    await Promise.all([
      finReplaceAll(STORE_ENTITIES, data.entities),
      finReplaceAll(STORE_ACCOUNTS, data.accounts),
      finReplaceAll(STORE_ENTRIES, data.entries),
      finReplaceAll(STORE_LINES, data.lines),
      finReplaceAll(STORE_FX, data.fxRates),
      finReplaceAll(STORE_CASCADE, data.cascadeConfig),
      finReplaceAll(STORE_VENTURES, data.ventures),
      finReplaceAll(STORE_TIMELOGS, data.timeLogs),
      finReplaceAll(STORE_INSTRUMENTS, data.instruments),
      finReplaceAll(STORE_TRADES, data.trades),
      finReplaceAll(STORE_PRICES, data.prices),
      finReplaceAll(STORE_TARGETS, data.targets),
      finReplaceAll(STORE_SNAPSHOTS, data.snapshots),
    ]);
  },
};
