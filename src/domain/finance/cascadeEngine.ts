import type { CascadeConfig, CascadeSuggestion } from "./types";
import { BPS_SCALE } from "./money";

export function calculateCascadeSuggestion(
  sourceEntryId: string,
  date: string,
  netIncomeUsdMinor: number,
  config: CascadeConfig
): CascadeSuggestion {
  let remaining = Math.max(0, Math.round(netIncomeUsdMinor));
  const allocations = config.buckets.map((b, idx) => {
    const isLast = idx === config.buckets.length - 1;
    const amount = isLast
      ? remaining
      : Math.round((netIncomeUsdMinor * b.targetBps) / BPS_SCALE);
    remaining = Math.max(0, remaining - amount);
    return {
      bucketId: b.id,
      name: b.name,
      targetBps: b.targetBps,
      suggestedUsdMinor: amount,
    };
  });

  return {
    sourceEntryId,
    date,
    netIncomeUsdMinor,
    allocations,
  };
}
