const DB_NAME = "fedeplace_map_v2";
const DB_VERSION = 2;

export const STORE_PLACES = "places";
export const STORE_ITEMS = "items";
export const STORE_LINKS = "storeItems";
export const STORE_CATEGORIES = "itemCategories";

type StoreName =
  | typeof STORE_PLACES
  | typeof STORE_ITEMS
  | typeof STORE_LINKS
  | typeof STORE_CATEGORIES;

const FALLBACK_PREFIX = "fedeplace_map_v2_fb:";
let dbPromise: Promise<IDBDatabase | null> | null = null;

function canUseIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}

function getDb(): Promise<IDBDatabase | null> {
  if (!canUseIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PLACES)) {
          db.createObjectStore(STORE_PLACES, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_ITEMS)) {
          db.createObjectStore(STORE_ITEMS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_LINKS)) {
          const store = db.createObjectStore(STORE_LINKS, { keyPath: "key" });
          store.createIndex("placeId", "placeId", { unique: false });
          store.createIndex("itemId", "itemId", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_CATEGORIES)) {
          db.createObjectStore(STORE_CATEGORIES, { keyPath: "id" });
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

function fbRead<T>(store: StoreName): T[] {
  try {
    const raw = localStorage.getItem(FALLBACK_PREFIX + store);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function fbWrite<T>(store: StoreName, rows: T[]): void {
  try {
    localStorage.setItem(FALLBACK_PREFIX + store, JSON.stringify(rows));
  } catch {
    // Sin espacio o storage bloqueado
  }
}

export async function dbGetAll<T>(store: StoreName): Promise<T[]> {
  const db = await getDb();
  if (!db) return fbRead<T>(store);

  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error("Error leyendo IndexedDB"));
  });
}

export async function dbPut<T extends { id?: string; key?: string }>(
  store: StoreName,
  value: T
): Promise<void> {
  return dbPutMany(store, [value]);
}

export async function dbPutMany<T extends { id?: string; key?: string }>(
  store: StoreName,
  values: T[]
): Promise<void> {
  if (values.length === 0) return;
  const db = await getDb();
  if (!db) {
    const rows = fbRead<T>(store);
    const idField: "id" | "key" = store === STORE_LINKS ? "key" : "id";
    const map = new Map<string | undefined, T>(rows.map((r) => [r[idField], r]));
    for (const v of values) map.set(v[idField], v);
    fbWrite(store, Array.from(map.values()));
    return;
  }

  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const os = tx.objectStore(store);
    for (const value of values) {
      os.put(value);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Error guardando en IndexedDB"));
  });
}

export async function dbDelete(store: StoreName, key: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    const rows = fbRead<Record<string, unknown>>(store);
    const idField = store === STORE_LINKS ? "key" : "id";
    fbWrite(
      store,
      rows.filter((r) => r[idField] !== key)
    );
    return;
  }

  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Error eliminando en IndexedDB"));
  });
}

export async function dbReplaceAll<T>(store: StoreName, rows: T[]): Promise<void> {
  const db = await getDb();
  if (!db) {
    fbWrite(store, rows);
    return;
  }

  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const os = tx.objectStore(store);
    os.clear();
    for (const row of rows) {
      os.put(row);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Error reemplazando datos en IndexedDB"));
  });
}
