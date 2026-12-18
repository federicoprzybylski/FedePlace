export type CurrencyCode = "ARS" | "USD";

export type EntityKind = "personal" | "venture";
export type EntityStatus = "active" | "paused" | "closed";

export interface FinanceEntity {
  id: string;
  kind: EntityKind;
  name: string;
  color: string;
  status: EntityStatus;
  createdAt: number;
  updatedAt: number;
}

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";
export type RiskTier = 0 | 1 | 2 | 3 | 4;

export interface Account {
  id: string;
  entityId: string;
  code: string;
  name: string;
  type: AccountType;
  currency: CurrencyCode;
  riskTier?: RiskTier;
  bucketId?: BucketId;
  isSystem: boolean;
  archived: boolean;
}

export type EntryStatus = "settled" | "pending" | "voided";
export type EntryKind =
  | "income"
  | "expense"
  | "transfer"
  | "capital_contribution"
  | "profit_withdrawal"
  | "fx_exchange"
  | "investment_buy"
  | "investment_sell"
  | "investment_income"
  | "manual";

export interface JournalEntry {
  id: string;
  entityId: string;
  date: string; // YYYY-MM-DD
  status: EntryStatus;
  dueDate?: string;
  settledAt?: number;
  kind: EntryKind;
  description: string;
  transferGroupId?: string;
  referenceId?: string;
  createdAt: number;
  updatedAt: number;
}

export type LineSide = "debit" | "credit";

export interface JournalLine {
  id: string;
  entryId: string;
  entityId: string;
  date: string;
  accountId: string;
  side: LineSide;
  currency: CurrencyCode;
  /** Monto entero en centavos de la moneda original (100 = 1.00). */
  amountMinor: number;
  /** Tipo de cambio ARS por 1 USD en millonésimas (1_000_000 = 1.000000). Para USD = 1_000_000. */
  fxRateMicros: number;
  /** Equivalente histórico en centavos de USD (100 = USD 1.00). */
  usdMinor: number;
  memo?: string;
}

export interface FxRate {
  key: string; // `${date}::ARS`
  date: string; // YYYY-MM-DD
  /** ARS por 1 USD en millonésimas (ej: 1200 ARS = 1_200_000_000). */
  rateMicros: number;
  source: "mep" | "blue" | "oficial" | "manual";
  updatedAt: number;
}

export type BucketId = "tax" | "base_cost" | "shield" | "venture_pool" | "portfolio";

export interface CascadeBucket {
  id: BucketId;
  name: string;
  hint: string;
  /** Puntos básicos (10000 = 100.00%). */
  targetBps: number;
}

export interface CascadeConfig {
  id: "default";
  monthlyBaseCostUsdMinor: number;
  shieldTargetMonths: number;
  venturePoolCapUsdMinor: number;
  dcaDayOfMonth: number;
  taxDueDayOfMonth: number;
  buckets: CascadeBucket[];
}

export interface CascadeSuggestion {
  sourceEntryId: string;
  date: string;
  netIncomeUsdMinor: number;
  allocations: {
    bucketId: BucketId;
    name: string;
    targetBps: number;
    suggestedUsdMinor: number;
  }[];
}

export type VentureStage = "idea" | "building" | "launched" | "scaling" | "paused";

export interface VentureInfraItem {
  id: string;
  name: string;
  costMinor: number;
  currency: CurrencyCode;
  cycle: "monthly" | "yearly";
  nextRenewalDate: string; // YYYY-MM-DD
}

export interface Venture {
  id: string;
  entityId: string;
  name: string;
  stage: VentureStage;
  stopLossUsdMinor: number;
  validationDeadline: string; // YYYY-MM-DD
  maxMaintHoursWeek: number;
  positiveMonthsGoal: number;
  recurringInfra: VentureInfraItem[];
  createdAt: number;
  updatedAt: number;
}

export interface VentureTimeLog {
  id: string;
  ventureId: string;
  date: string; // YYYY-MM-DD
  minutes: number;
  category: "build" | "maintenance" | "marketing" | "support";
  note: string;
}

export type AssetClass = "money_market" | "bond" | "stock" | "etf" | "cedear" | "venture";

export interface InvestmentInstrument {
  id: string;
  ticker: string;
  name: string;
  assetClass: AssetClass;
  riskTier: RiskTier;
  currency: CurrencyCode;
  couponDate?: string; // YYYY-MM-DD opcional
  active: boolean;
}

export type TradeType = "buy" | "sell" | "dividend" | "coupon" | "fee";

export interface InvestmentTrade {
  id: string;
  instrumentId: string;
  journalEntryId: string;
  date: string; // YYYY-MM-DD
  type: TradeType;
  /** Cantidad en millonésimas (1_000_000 = 1.000000 unidad). */
  qtyMicros: number;
  /** Precio unitario en centavos de la moneda de la operación. */
  unitPriceMinor: number;
  /** Comisión del broker en centavos de la moneda de la operación. */
  feeMinor: number;
  currency: CurrencyCode;
  fxRateMicros: number;
  totalUsdMinor: number;
  note?: string;
}

export interface MarketPrice {
  key: string; // `${instrumentId}::${date}`
  instrumentId: string;
  date: string;
  priceMinor: number;
  currency: CurrencyCode;
  usdPriceMinor: number;
  updatedAt: number;
}

export interface PortfolioTarget {
  riskTier: RiskTier;
  label: string;
  /** Puntos básicos (suma = 10000). */
  targetBps: number;
}

export interface MonthlySnapshot {
  month: string; // YYYY-MM
  netWorthUsdMinor: number;
  liquidUsdMinor: number;
  monthlyIncomeUsdMinor: number;
  monthlyExpenseUsdMinor: number;
  savingsRateBps: number;
  runwayMonthsTenths: number;
  createdAt: number;
}

export interface FinanceAlert {
  id: string;
  kind: "infra" | "dca" | "tax" | "stoploss" | "coupon" | "pending";
  severity: "info" | "warn" | "danger";
  title: string;
  detail: string;
  dueDate: string;
}

export const PERSONAL_ENTITY_ID = "ent_personal";
