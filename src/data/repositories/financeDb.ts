const DB_NAME = "fedeplace_finance_v1";
const DB_VERSION = 1;

export const STORE_ENTITIES = "entities";
export const STORE_ACCOUNTS = "accounts";
export const STORE_ENTRIES = "journalEntries";
export const STORE_LINES = "journalLines";
export const STORE_FX = "fxRates";
export const STORE_CASCADE = "cascadeConfig";
export const STORE_VENTURES = "ventures";
export const STORE_TIMELOGS = "timeLogs";
export const STORE_INSTRUMENTS = "instruments";
export const STORE_TRADES = "investmentTrades";
export const STORE_PRICES = "marketPrices";
export const STORE_TARGETS = "portfolioTargets";
export const STORE_SNAPSHOTS = "monthlySnapshots";

export const ALL_FINANCE_STORES = [
  STORE_ENTITIES,
  STORE_ACCOUNTS,
  STORE_ENTRIES,
  STORE_LINES,
  STORE_FX,
  STORE_CASCADE,
  STORE_VENTURES,
  STORE_TIMELOGS,
  STORE_INSTRUMENTS,
  STORE_TRADES,
  STORE_PRICES,
  STORE_TARGETS,
  STORE_SNAPSHOTS,
] as const;

export type FinanceStoreName = (typeof ALL_FINANCE_STORES)[number];

const KEY_PATHS: Record<FinanceStoreName, string> = {
  entities: "id",
  accounts: "id",
  journalEntries: "id",
  journalLines: "id",
  fxRates: "key",
  cascadeConfig: "id",
  ventures: "id",
  timeLogs: "id",
  instruments: "id",
  investmentTrades: "id",
  marketPrices: "key",
  portfolioTargets: "riskTier",
  monthlySnapshots: "month",
};

const FB_PREFIX = "fedeplace_fin_v1_fb:";
let dbPromise: Promise<IDBDatabase | null> | null = null;

function getDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of ALL_FINANCE_STORES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: KEY_PATHS[name] });
          }
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function fbRead<T>(store: FinanceStoreName): T[] {
  try {
    const raw = localStorage.getItem(FB_PREFIX + store);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function fbWrite<T>(store: FinanceStoreName, rows: T[]): void {
  try {
    localStorage.setItem(FB_PREFIX + store, JSON.stringify(rows));
  } catch {
    // Sin espacio
  }
}

export async function finGetAll<T>(store: FinanceStoreName): Promise<T[]> {
  const db = await getDb();
  if (!db) return fbRead<T>(store);
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error("Error leyendo Finanzas"));
  });
}

export async function finPutMany<T>(store: FinanceStoreName, rows: T[]): Promise<void> {
  if (rows.length === 0) return;
  const db = await getDb();
  if (!db) {
    const kp = KEY_PATHS[store];
    const current = fbRead<Record<string, unknown>>(store);
    const map = new Map(current.map((r) => [String(r[kp]), r]));
    for (const row of rows as unknown as Record<string, unknown>[]) {
      map.set(String(row[kp]), row);
    }
    fbWrite(store, Array.from(map.values()));
    return;
  }
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const os = tx.objectStore(store);
    for (const r of rows) os.put(r);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Error guardando en Finanzas"));
  });
}

export async function finDelete(store: FinanceStoreName, key: string | number): Promise<void> {
  const db = await getDb();
  if (!db) {
    const kp = KEY_PATHS[store];
    const rows = fbRead<Record<string, unknown>>(store);
    fbWrite(
      store,
      rows.filter((r) => String(r[kp]) !== String(key))
    );
    return;
  }
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Error eliminando en Finanzas"));
  });
}

export async function finDeleteMany(
  store: FinanceStoreName,
  keys: Array<string | number>
): Promise<void> {
  if (keys.length === 0) return;
  const db = await getDb();
  if (!db) {
    const kp = KEY_PATHS[store];
    const keySet = new Set(keys.map(String));
    const rows = fbRead<Record<string, unknown>>(store);
    fbWrite(
      store,
      rows.filter((r) => !keySet.has(String(r[kp])))
    );
    return;
  }
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const os = tx.objectStore(store);
    for (const key of keys) os.delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Error eliminando en Finanzas"));
  });
}

export async function finReplaceAll<T>(store: FinanceStoreName, rows: T[]): Promise<void> {
  const db = await getDb();
  if (!db) {
    fbWrite(store, rows);
    return;
  }
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const os = tx.objectStore(store);
    os.clear();
    for (const r of rows) os.put(r);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Error restaurando Finanzas"));
  });
}

/** Escribe varias tablas en una única transacción atómica de IndexedDB. */
export async function finWriteTransaction(
  ops: { store: FinanceStoreName; rows: unknown[] }[]
): Promise<void> {
  const db = await getDb();
  if (!db) {
    for (const op of ops) {
      await finPutMany(op.store, op.rows);
    }
    return;
  }
  const storeNames = Array.from(new Set(ops.map((o) => o.store)));
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeNames, "readwrite");
    for (const op of ops) {
      const os = tx.objectStore(op.store);
      for (const r of op.rows) os.put(r);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Error en transacción contable"));
  });
}
