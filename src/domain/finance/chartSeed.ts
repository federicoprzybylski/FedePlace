import {
  PERSONAL_ENTITY_ID,
  type Account,
  type CascadeConfig,
  type FinanceEntity,
  type FxRate,
  type PortfolioTarget,
} from "./types";
import { FX_SCALE, todayIso } from "./money";

export function createPersonalEntity(): FinanceEntity {
  const now = Date.now();
  return {
    id: PERSONAL_ENTITY_ID,
    kind: "personal",
    name: "Personal",
    color: "cian",
    status: "active",
    createdAt: now,
    updatedAt: now,
  };
}

export function createPersonalAccounts(): Account[] {
  return [
    // Activos (1.x)
    { id: "acc_p_cash_ars", entityId: PERSONAL_ENTITY_ID, code: "1.1.01", name: "Billetera / Banco (ARS)", type: "asset", currency: "ARS", riskTier: 0, bucketId: "base_cost", isSystem: true, archived: false },
    { id: "acc_p_cash_usd", entityId: PERSONAL_ENTITY_ID, code: "1.1.02", name: "Caja / Banco (USD)", type: "asset", currency: "USD", riskTier: 1, bucketId: "shield", isSystem: true, archived: false },
    { id: "acc_p_shield", entityId: PERSONAL_ENTITY_ID, code: "1.1.03", name: "Fondo de Blindaje / Liquidez", type: "asset", currency: "USD", riskTier: 1, bucketId: "shield", isSystem: true, archived: false },
    { id: "acc_p_tax_reserve", entityId: PERSONAL_ENTITY_ID, code: "1.1.04", name: "Reserva Fiscal", type: "asset", currency: "ARS", riskTier: 1, bucketId: "tax", isSystem: true, archived: false },
    { id: "acc_p_inv_rf", entityId: PERSONAL_ENTITY_ID, code: "1.2.01", name: "Inversiones Renta Fija (N2)", type: "asset", currency: "USD", riskTier: 2, bucketId: "portfolio", isSystem: true, archived: false },
    { id: "acc_p_inv_eq", entityId: PERSONAL_ENTITY_ID, code: "1.3.01", name: "Acciones / ETFs / CEDEARs (N3)", type: "asset", currency: "USD", riskTier: 3, bucketId: "portfolio", isSystem: true, archived: false },
    { id: "acc_p_venture_cap", entityId: PERSONAL_ENTITY_ID, code: "1.4.01", name: "Capital en Proyectos (N4)", type: "asset", currency: "USD", riskTier: 4, bucketId: "venture_pool", isSystem: true, archived: false },
    // Pasivos (2.x)
    { id: "acc_p_debt", entityId: PERSONAL_ENTITY_ID, code: "2.1.01", name: "Tarjetas / Deudas", type: "liability", currency: "ARS", isSystem: true, archived: false },
    // Patrimonio (3.x)
    { id: "acc_p_equity", entityId: PERSONAL_ENTITY_ID, code: "3.1.01", name: "Patrimonio Inicial", type: "equity", currency: "USD", isSystem: true, archived: false },
    // Ingresos (4.x)
    { id: "acc_p_inc_work", entityId: PERSONAL_ENTITY_ID, code: "4.1.01", name: "Sueldo / Freelance", type: "income", currency: "ARS", isSystem: true, archived: false },
    { id: "acc_p_inc_venture", entityId: PERSONAL_ENTITY_ID, code: "4.2.01", name: "Utilidades de Proyectos", type: "income", currency: "USD", isSystem: true, archived: false },
    { id: "acc_p_inc_passive", entityId: PERSONAL_ENTITY_ID, code: "4.3.01", name: "Dividendos / Cupones", type: "income", currency: "USD", isSystem: true, archived: false },
    { id: "acc_p_inc_capgain", entityId: PERSONAL_ENTITY_ID, code: "4.4.01", name: "Ganancia Venta Inversiones", type: "income", currency: "USD", isSystem: true, archived: false },
    // Egresos (5.x)
    { id: "acc_p_exp_base", entityId: PERSONAL_ENTITY_ID, code: "5.1.01", name: "Costo de Vida Base", type: "expense", currency: "ARS", bucketId: "base_cost", isSystem: true, archived: false },
    { id: "acc_p_exp_life", entityId: PERSONAL_ENTITY_ID, code: "5.2.01", name: "Gastos Variables / Gustos", type: "expense", currency: "ARS", isSystem: true, archived: false },
    { id: "acc_p_exp_tax", entityId: PERSONAL_ENTITY_ID, code: "5.3.01", name: "Impuestos / Monotributo", type: "expense", currency: "ARS", bucketId: "tax", isSystem: true, archived: false },
    { id: "acc_p_exp_fees", entityId: PERSONAL_ENTITY_ID, code: "5.4.01", name: "Comisiones / Intereses", type: "expense", currency: "USD", isSystem: true, archived: false },
  ];
}

export function createVentureAccounts(entityId: string): Account[] {
  return [
    { id: `acc_${entityId}_cash_usd`, entityId, code: "1.1.01", name: "Caja Proyecto (USD)", type: "asset", currency: "USD", riskTier: 4, isSystem: true, archived: false },
    { id: `acc_${entityId}_cash_ars`, entityId, code: "1.1.02", name: "Caja Proyecto (ARS)", type: "asset", currency: "ARS", riskTier: 4, isSystem: true, archived: false },
    { id: `acc_${entityId}_equity`, entityId, code: "3.1.01", name: "Capital Aportado", type: "equity", currency: "USD", isSystem: true, archived: false },
    { id: `acc_${entityId}_withdraw`, entityId, code: "3.2.01", name: "Retiros a Personal", type: "equity", currency: "USD", isSystem: true, archived: false },
    { id: `acc_${entityId}_rev_mrr`, entityId, code: "4.1.01", name: "Suscripciones (MRR)", type: "income", currency: "USD", isSystem: true, archived: false },
    { id: `acc_${entityId}_rev_one`, entityId, code: "4.1.02", name: "Ventas Únicas", type: "income", currency: "USD", isSystem: true, archived: false },
    { id: `acc_${entityId}_exp_infra`, entityId, code: "5.1.01", name: "Infraestructura (Dominios/VPS/APIs)", type: "expense", currency: "USD", isSystem: true, archived: false },
    { id: `acc_${entityId}_exp_fees`, entityId, code: "5.1.02", name: "Comisiones Pasarela", type: "expense", currency: "USD", isSystem: true, archived: false },
  ];
}

export function createDefaultCascadeConfig(): CascadeConfig {
  return {
    id: "default",
    monthlyBaseCostUsdMinor: 400_00, // USD 400
    shieldTargetMonths: 6,
    venturePoolCapUsdMinor: 300_00, // USD 300 tope lean
    dcaDayOfMonth: 5,
    taxDueDayOfMonth: 20,
    buckets: [
      { id: "tax", name: "1. Fiscal / Impuestos", hint: "Apartado para monotributo o impuestos", targetBps: 1000 },
      { id: "base_cost", name: "2. Costo de Vida Base", hint: "Gastos esenciales del mes (con techo fijo)", targetBps: 4500 },
      { id: "shield", name: "3. Fondo de Blindaje", hint: "Colchón de emergencia (6 a 12 meses)", targetBps: 1500 },
      { id: "venture_pool", name: "4. Venture Pool", hint: "Capital semilla y herramientas para proyectos", targetBps: 1000 },
      { id: "portfolio", name: "5. Portafolio Largo Plazo", hint: "Inversiones para construir patrimonio", targetBps: 2000 },
    ],
  };
}

export function createDefaultPortfolioTargets(): PortfolioTarget[] {
  return [
    { riskTier: 0, label: "Nivel 0 · Bolsillo (ARS)", targetBps: 1000 },
    { riskTier: 1, label: "Nivel 1 · Liquidez / Money Market", targetBps: 2000 },
    { riskTier: 2, label: "Nivel 2 · Renta Fija (Bonos / ONs)", targetBps: 2500 },
    { riskTier: 3, label: "Nivel 3 · Crecimiento (Acciones / ETFs / CEDEARs)", targetBps: 3500 },
    { riskTier: 4, label: "Nivel 4 · Capital de Riesgo / Proyectos", targetBps: 1000 },
  ];
}

export function createDefaultFxRate(): FxRate {
  const date = todayIso();
  return {
    key: `${date}::ARS`,
    date,
    rateMicros: 1200 * FX_SCALE,
    source: "manual",
    updatedAt: Date.now(),
  };
}
