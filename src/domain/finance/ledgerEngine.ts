import {
  PERSONAL_ENTITY_ID,
  type Account,
  type CurrencyCode,
  type EntryKind,
  type EntryStatus,
  type JournalEntry,
  type JournalLine,
} from "./types";
import { createFinanceId, FX_SCALE, toUsdMinor } from "./money";

export interface BuiltEntryBundle {
  entry: JournalEntry;
  lines: JournalLine[];
}

/**
 * Valida las 2 reglas de oro del sistema:
 * 1) Partida Doble: suma(débitos USD) === suma(créditos USD).
 * 2) Muro Cortafuegos: todas las cuentas pertenecen a la misma entidad.
 */
export function validateEntryBundle(
  bundle: BuiltEntryBundle,
  accountById: Map<string, Account>
): void {
  const { entry, lines } = bundle;
  if (lines.length < 2) {
    throw new Error("Un movimiento contable requiere al menos 2 líneas.");
  }

  let debitUsd = 0;
  let creditUsd = 0;

  for (const line of lines) {
    if (line.entityId !== entry.entityId) {
      throw new Error("Muro cortafuegos violado: las líneas pertenecen a entidades distintas.");
    }
    const acc = accountById.get(line.accountId);
    if (!acc) {
      throw new Error(`Cuenta inexistente: ${line.accountId}`);
    }
    if (acc.entityId !== entry.entityId) {
      throw new Error(
        `Muro cortafuegos violado: la cuenta "${acc.name}" no pertenece a esta entidad.`
      );
    }
    if (!Number.isInteger(line.amountMinor) || line.amountMinor <= 0) {
      throw new Error("El monto debe ser un número entero mayor a 0.");
    }
    if (!Number.isInteger(line.usdMinor) || line.usdMinor <= 0) {
      throw new Error("El equivalente en USD debe ser mayor a 0.");
    }
    if (line.side === "debit") debitUsd += line.usdMinor;
    else creditUsd += line.usdMinor;
  }

  if (debitUsd !== creditUsd) {
    throw new Error(
      `Partida doble desbalanceada: débitos (${debitUsd}) ≠ créditos (${creditUsd}).`
    );
  }
}

export function buildSimpleEntry(params: {
  entityId: string;
  date: string;
  status: EntryStatus;
  dueDate?: string;
  kind: EntryKind;
  description: string;
  debitAccountId: string;
  creditAccountId: string;
  currency: CurrencyCode;
  amountMinor: number;
  fxRateMicros: number;
  transferGroupId?: string;
  referenceId?: string;
}): BuiltEntryBundle {
  const now = Date.now();
  const entryId = createFinanceId("je");
  const effectiveFx = params.currency === "USD" ? FX_SCALE : params.fxRateMicros;
  const usdMinor = toUsdMinor(params.amountMinor, params.currency, effectiveFx);

  const entry: JournalEntry = {
    id: entryId,
    entityId: params.entityId,
    date: params.date,
    status: params.status,
    dueDate: params.status === "pending" ? params.dueDate ?? params.date : undefined,
    settledAt: params.status === "settled" ? now : undefined,
    kind: params.kind,
    description: params.description.trim() || "Movimiento",
    transferGroupId: params.transferGroupId,
    referenceId: params.referenceId,
    createdAt: now,
    updatedAt: now,
  };

  const lines: JournalLine[] = [
    {
      id: createFinanceId("jl"),
      entryId,
      entityId: params.entityId,
      date: params.date,
      accountId: params.debitAccountId,
      side: "debit",
      currency: params.currency,
      amountMinor: params.amountMinor,
      fxRateMicros: effectiveFx,
      usdMinor,
    },
    {
      id: createFinanceId("jl"),
      entryId,
      entityId: params.entityId,
      date: params.date,
      accountId: params.creditAccountId,
      side: "credit",
      currency: params.currency,
      amountMinor: params.amountMinor,
      fxRateMicros: effectiveFx,
      usdMinor,
    },
  ];

  return { entry, lines };
}

/**
 * Crea un par atómico de asientos que respeta el Muro Cortafuegos:
 * - "contribute": PERSONAL -> PROYECTO (permuta activos, NO es gasto personal).
 * - "withdraw": PROYECTO -> PERSONAL (retiro de utilidades / honorarios).
 */
export function buildFirewallTransferPair(params: {
  direction: "contribute" | "withdraw";
  ventureEntityId: string;
  ventureName: string;
  personalCashAccountId: string;
  ventureCashAccountId: string;
  date: string;
  currency: CurrencyCode;
  amountMinor: number;
  fxRateMicros: number;
  description: string;
}): [BuiltEntryBundle, BuiltEntryBundle] {
  const groupId = createFinanceId("fw");

  if (params.direction === "contribute") {
    const personalBundle = buildSimpleEntry({
      entityId: PERSONAL_ENTITY_ID,
      date: params.date,
      status: "settled",
      kind: "capital_contribution",
      description: params.description || `Aporte de capital a ${params.ventureName}`,
      debitAccountId: "acc_p_venture_cap",
      creditAccountId: params.personalCashAccountId,
      currency: params.currency,
      amountMinor: params.amountMinor,
      fxRateMicros: params.fxRateMicros,
      transferGroupId: groupId,
    });

    const ventureBundle = buildSimpleEntry({
      entityId: params.ventureEntityId,
      date: params.date,
      status: "settled",
      kind: "capital_contribution",
      description: params.description || "Aporte de capital desde Personal",
      debitAccountId: params.ventureCashAccountId,
      creditAccountId: `acc_${params.ventureEntityId}_equity`,
      currency: params.currency,
      amountMinor: params.amountMinor,
      fxRateMicros: params.fxRateMicros,
      transferGroupId: groupId,
    });

    return [personalBundle, ventureBundle];
  }

  const ventureBundle = buildSimpleEntry({
    entityId: params.ventureEntityId,
    date: params.date,
    status: "settled",
    kind: "profit_withdrawal",
    description: params.description || "Retiro de utilidades hacia Personal",
    debitAccountId: `acc_${params.ventureEntityId}_withdraw`,
    creditAccountId: params.ventureCashAccountId,
    currency: params.currency,
    amountMinor: params.amountMinor,
    fxRateMicros: params.fxRateMicros,
    transferGroupId: groupId,
  });

  const personalBundle = buildSimpleEntry({
    entityId: PERSONAL_ENTITY_ID,
    date: params.date,
    status: "settled",
    kind: "profit_withdrawal",
    description: params.description || `Utilidades recibidas de ${params.ventureName}`,
    debitAccountId: params.personalCashAccountId,
    creditAccountId: "acc_p_inc_venture",
    currency: params.currency,
    amountMinor: params.amountMinor,
    fxRateMicros: params.fxRateMicros,
    transferGroupId: groupId,
  });

  return [personalBundle, ventureBundle];
}

/** Calcula saldo neto en centavos USD de cada cuenta (solo asientos settled por defecto). */
export function computeAccountBalancesUsd(
  accounts: Account[],
  entries: JournalEntry[],
  lines: JournalLine[],
  includePending = false
): Map<string, number> {
  const validEntries = new Set(
    entries
      .filter((e) => e.status === "settled" || (includePending && e.status === "pending"))
      .map((e) => e.id)
  );
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const totals = new Map<string, number>();

  for (const a of accounts) totals.set(a.id, 0);

  for (const l of lines) {
    if (!validEntries.has(l.entryId)) continue;
    const acc = accMap.get(l.accountId);
    if (!acc) continue;
    const isDebitNormal = acc.type === "asset" || acc.type === "expense";
    const delta =
      (isDebitNormal && l.side === "debit") || (!isDebitNormal && l.side === "credit")
        ? l.usdMinor
        : -l.usdMinor;
    totals.set(acc.id, (totals.get(acc.id) ?? 0) + delta);
  }

  return totals;
}
