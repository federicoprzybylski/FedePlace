import type {
  InvestmentInstrument,
  InvestmentTrade,
  MarketPrice,
  PortfolioTarget,
  RiskTier,
} from "./types";
import { BPS_SCALE, QTY_SCALE } from "./money";

export interface PositionSummary {
  instrument: InvestmentInstrument;
  qtyMicros: number;
  avgCostUsdMinor: number; // PPC por unidad en centavos USD
  costBasisUsdMinor: number;
  currentUnitUsdMinor: number;
  marketValueUsdMinor: number;
  unrealizedPnlUsdMinor: number;
  realizedPnlUsdMinor: number;
  passiveIncomeUsdMinor: number;
}

export interface TierAllocation {
  riskTier: RiskTier;
  label: string;
  currentUsdMinor: number;
  currentBps: number;
  targetBps: number;
  deviationBps: number;
}

export interface PortfolioSummary {
  positions: PositionSummary[];
  totalMarketValueUsdMinor: number;
  totalUnrealizedPnlUsdMinor: number;
  totalRealizedPnlUsdMinor: number;
  totalPassiveIncomeUsdMinor: number;
  tiers: TierAllocation[];
}

export function computePortfolioSummary(
  instruments: InvestmentInstrument[],
  trades: InvestmentTrade[],
  prices: MarketPrice[],
  targets: PortfolioTarget[],
  extraTierUsd: Record<RiskTier, number>
): PortfolioSummary {
  const latestPriceByInst = new Map<string, MarketPrice>();
  for (const p of prices) {
    const prev = latestPriceByInst.get(p.instrumentId);
    if (!prev || p.date > prev.date || (p.date === prev.date && p.updatedAt > prev.updatedAt)) {
      latestPriceByInst.set(p.instrumentId, p);
    }
  }

  const tradesByInst = new Map<string, InvestmentTrade[]>();
  for (const t of trades) {
    const list = tradesByInst.get(t.instrumentId) ?? [];
    list.push(t);
    tradesByInst.set(t.instrumentId, list);
  }

  const positions: PositionSummary[] = [];

  for (const inst of instruments) {
    const list = [...(tradesByInst.get(inst.id) ?? [])].sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    let qtyMicros = 0;
    let costBasisUsdMinor = 0;
    let realizedPnlUsdMinor = 0;
    let passiveIncomeUsdMinor = 0;

    for (const t of list) {
      if (t.type === "buy") {
        qtyMicros += t.qtyMicros;
        costBasisUsdMinor += t.totalUsdMinor;
      } else if (t.type === "sell" && qtyMicros > 0) {
        const sellQty = Math.min(qtyMicros, t.qtyMicros);
        const proportionalCost = Math.round((costBasisUsdMinor * sellQty) / qtyMicros);
        realizedPnlUsdMinor += t.totalUsdMinor - proportionalCost;
        qtyMicros -= sellQty;
        costBasisUsdMinor = Math.max(0, costBasisUsdMinor - proportionalCost);
      } else if (t.type === "dividend" || t.type === "coupon") {
        passiveIncomeUsdMinor += t.totalUsdMinor;
      } else if (t.type === "fee") {
        realizedPnlUsdMinor -= t.totalUsdMinor;
      }
    }

    const avgCostUsdMinor =
      qtyMicros > 0 ? Math.round((costBasisUsdMinor * QTY_SCALE) / qtyMicros) : 0;
    const latestPrice = latestPriceByInst.get(inst.id);
    const currentUnitUsdMinor = latestPrice ? latestPrice.usdPriceMinor : avgCostUsdMinor;
    const marketValueUsdMinor =
      qtyMicros > 0 ? Math.round((qtyMicros * currentUnitUsdMinor) / QTY_SCALE) : 0;
    const unrealizedPnlUsdMinor = marketValueUsdMinor - costBasisUsdMinor;

    positions.push({
      instrument: inst,
      qtyMicros,
      avgCostUsdMinor,
      costBasisUsdMinor,
      currentUnitUsdMinor,
      marketValueUsdMinor,
      unrealizedPnlUsdMinor,
      realizedPnlUsdMinor,
      passiveIncomeUsdMinor,
    });
  }

  const tierTotals: Record<RiskTier, number> = {
    0: Math.max(0, extraTierUsd[0] ?? 0),
    1: Math.max(0, extraTierUsd[1] ?? 0),
    2: Math.max(0, extraTierUsd[2] ?? 0),
    3: Math.max(0, extraTierUsd[3] ?? 0),
    4: Math.max(0, extraTierUsd[4] ?? 0),
  };

  for (const pos of positions) {
    tierTotals[pos.instrument.riskTier] += Math.max(0, pos.marketValueUsdMinor);
  }

  const grandTotal =
    tierTotals[0] +
    tierTotals[1] +
    tierTotals[2] +
    tierTotals[3] +
    tierTotals[4];

  const tiers: TierAllocation[] = targets.map((t) => {
    const cur = tierTotals[t.riskTier];
    const currentBps = grandTotal > 0 ? Math.round((cur * BPS_SCALE) / grandTotal) : 0;
    return {
      riskTier: t.riskTier,
      label: t.label,
      currentUsdMinor: cur,
      currentBps,
      targetBps: t.targetBps,
      deviationBps: currentBps - t.targetBps,
    };
  });

  return {
    positions,
    totalMarketValueUsdMinor: positions.reduce((s, p) => s + p.marketValueUsdMinor, 0),
    totalUnrealizedPnlUsdMinor: positions.reduce((s, p) => s + p.unrealizedPnlUsdMinor, 0),
    totalRealizedPnlUsdMinor: positions.reduce((s, p) => s + p.realizedPnlUsdMinor, 0),
    totalPassiveIncomeUsdMinor: positions.reduce((s, p) => s + p.passiveIncomeUsdMinor, 0),
    tiers,
  };
}
