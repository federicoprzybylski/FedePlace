import { invoke } from "@tauri-apps/api/core";

/**
 * Respaldo en disco de todo lo que la app guarda en la ventana
 * (localStorage + IndexedDB). Solo actúa dentro de la app de escritorio.
 *
 * - Al abrir: si el almacenamiento de la ventana está vacío (o es más viejo que el
 *   archivo), restaura desde el archivo, antes de que arranque la interfaz.
 * - Mientras se usa: ante cualquier cambio, guarda un respaldo completo (con demora).
 * - Si algo falla, avisa con una barra roja en lugar de fallar en silencio.
 *
 * Los repositorios no cambian: siguen leyendo y escribiendo como siempre.
 */

const META_KEY = "fp:savedAt";
const DEBOUNCE_MS = 700;

interface IndexDump { name: string; keyPath: string | string[]; unique: boolean; multiEntry: boolean }
interface StoreDump {
  name: string;
  keyPath: string | string[] | null;
  autoIncrement: boolean;
  indexes: IndexDump[];
  rows: { key?: IDBValidKey; value: unknown }[];
}
interface DbDump { name: string; version: number; stores: StoreDump[] }
interface Snapshot { v: 1; savedAt: number; local: Record<string, string>; idb: DbDump[] }

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Referencias originales: las escrituras propias no deben contar como cambios.
const rawSet = Storage.prototype.setItem;
const rawGet = Storage.prototype.getItem;

let ready = false; // se activa recién cuando terminó el arranque
let dirty = false;
let timer: number | undefined;
let writing = false;

function notify(text: string) {
  const el = document.createElement("div");
  el.className = "p3-alert";
  el.setAttribute("role", "alert");
  el.textContent = `${text} (tocá para cerrar)`;
  el.onclick = () => el.remove();
  document.body.appendChild(el);
}

function markDirty() {
  if (!ready) return;
  dirty = true;
  if (timer === undefined) timer = window.setTimeout(() => void flush(), DEBOUNCE_MS);
}

function watchChanges() {
  const P = Storage.prototype;
  const { removeItem, clear } = P;
  P.setItem = function (this: Storage, k: string, v: string) {
    rawSet.call(this, k, v);
    if (this === localStorage && k !== META_KEY) markDirty();
  };
  P.removeItem = function (this: Storage, k: string) {
    removeItem.call(this, k);
    if (this === localStorage && k !== META_KEY) markDirty();
  };
  P.clear = function (this: Storage) {
    clear.call(this);
    if (this === localStorage) markDirty();
  };
  for (const method of ["put", "add", "delete", "clear"] as const) {
    const original = IDBObjectStore.prototype[method] as (...a: unknown[]) => IDBRequest;
    IDBObjectStore.prototype[method] = function (this: IDBObjectStore, ...args: unknown[]) {
      markDirty();
      return original.apply(this, args);
    } as never;
  }
}

/* ---------- IndexedDB: volcado y restauración ---------- */

const wait = <T,>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("Transacción cancelada"));
  });

function openExisting(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error(`Base "${name}" bloqueada`));
  });
}

async function dumpIdb(): Promise<DbDump[]> {
  const dumps: DbDump[] = [];
  for (const info of await indexedDB.databases()) {
    if (!info.name) continue;
    const db = await openExisting(info.name);
    try {
      const names = Array.from(db.objectStoreNames);
      const stores: StoreDump[] = [];
      if (names.length > 0) {
        const tx = db.transaction(names, "readonly");
        const jobs = names.map(async (name) => {
          const os = tx.objectStore(name);
          const values = await wait(os.getAll());
          const keys = os.keyPath === null ? await wait(os.getAllKeys()) : [];
          stores.push({
            name,
            keyPath: os.keyPath,
            autoIncrement: os.autoIncrement,
            indexes: Array.from(os.indexNames).map((i) => {
              const ix = os.index(i);
              return { name: i, keyPath: ix.keyPath, unique: ix.unique, multiEntry: ix.multiEntry };
            }),
            rows: values.map((value, n) => (os.keyPath === null ? { key: keys[n], value } : { value })),
          });
        });
        await Promise.all(jobs);
        await done(tx);
      }
      dumps.push({ name: info.name, version: db.version, stores });
    } finally {
      db.close();
    }
  }
  return dumps;
}

async function deleteAllDbs() {
  for (const info of await indexedDB.databases()) {
    if (!info.name) continue;
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase(info.name!);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error(`No se pudo reemplazar "${info.name}": está en uso`));
    });
  }
}

async function restoreDb(dump: DbDump) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(dump.name, dump.version);
    req.onupgradeneeded = () => {
      for (const s of dump.stores) {
        const os = req.result.createObjectStore(s.name, {
          ...(s.keyPath === null ? {} : { keyPath: s.keyPath }),
          autoIncrement: s.autoIncrement,
        });
        for (const ix of s.indexes) os.createIndex(ix.name, ix.keyPath, { unique: ix.unique, multiEntry: ix.multiEntry });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    const withRows = dump.stores.filter((s) => s.rows.length > 0);
    if (withRows.length === 0) return;
    const tx = db.transaction(withRows.map((s) => s.name), "readwrite");
    for (const s of withRows) {
      const os = tx.objectStore(s.name);
      for (const row of s.rows) {
        if (s.keyPath === null) os.put(row.value, row.key);
        else os.put(row.value);
      }
    }
    await done(tx);
  } finally {
    db.close();
  }
}

/* ---------- Instantánea completa ---------- */

async function takeSnapshot(): Promise<Snapshot> {
  const local: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (k !== META_KEY) local[k] = localStorage.getItem(k) ?? "";
  }
  return { v: 1, savedAt: Date.now(), local, idb: await dumpIdb() };
}

const hasData = (s: Snapshot) =>
  Object.keys(s.local).length > 0 || s.idb.some((d) => d.stores.some((st) => st.rows.length > 0));

const financeEntryCount = (s: Snapshot) =>
  s.idb
    .filter((db) => db.name === "fedeplace_finance_v1")
    .flatMap((db) => db.stores)
    .filter((store) => store.name === "journalEntries")
    .reduce((total, store) => total + store.rows.length, 0);

async function restore(s: Snapshot) {
  localStorage.clear();
  for (const [k, v] of Object.entries(s.local)) rawSet.call(localStorage, k, v);
  await deleteAllDbs();
  for (const dump of s.idb) await restoreDb(dump);
  rawSet.call(localStorage, META_KEY, String(s.savedAt));
}

async function flush() {
  timer = undefined;
  if (!dirty) return;
  if (writing) {
    timer = window.setTimeout(() => void flush(), DEBOUNCE_MS);
    return;
  }
  dirty = false;
  writing = true;
  try {
    const snap = await takeSnapshot();
    if (!hasData(snap)) return; // nunca pisar un respaldo bueno con uno vacío
    await invoke("write_snapshot", { json: JSON.stringify(snap) });
    rawSet.call(localStorage, META_KEY, String(snap.savedAt));
  } catch (e) {
    dirty = true;
    notify(`No se pudo guardar el respaldo en disco: ${message(e)}`);
  } finally {
    writing = false;
  }
}

/** ¿Anda el almacenamiento de la ventana? Si no, lo que cargues se perdería al cambiar de pestaña. */
async function checkStorage(): Promise<string | null> {
  try {
    rawSet.call(localStorage, "fp:probe", "1");
    if (rawGet.call(localStorage, "fp:probe") !== "1") return "no conserva los datos";
    localStorage.removeItem("fp:probe");
    indexedDB.databases(); // falla si IndexedDB está bloqueado
    return null;
  } catch (e) {
    return message(e);
  }
}

export async function initPersistence(): Promise<void> {
  if (!isTauri()) return;
  watchChanges();
  try {
    const problem = await checkStorage();
    if (problem) {
      let where = "";
      try {
        where = ` Carpeta de datos: ${await invoke<string>("storage_dir")}`;
      } catch { /* sin carpeta */ }
      notify(`El almacenamiento de la ventana no funciona (${problem}): lo que cargues no se va a conservar.${where}`);
    }

    const raw = await invoke<string | null>("read_snapshot");
    const local = await takeSnapshot();
    const localAt = Number(rawGet.call(localStorage, META_KEY) ?? 0);
    if (raw) {
      const file = JSON.parse(raw) as Snapshot;
      const localEmpty = !hasData(local);
      const fileNewer = localAt === 0 || file.savedAt > localAt;
      const fileHasMoreFinance = financeEntryCount(file) > financeEntryCount(local);
      if (file.v === 1 && hasData(file) && (localEmpty || fileNewer || fileHasMoreFinance)) {
        if (!localEmpty) await invoke("write_backup", { label: "antes_de_restaurar", json: JSON.stringify(local) });
        await restore(file);
        return;
      }
    }
    // Todo en orden: si hay datos que todavía no están en el archivo, se guardan.
    if (hasData(local) && (!raw || localAt === 0)) {
      ready = true;
      markDirty();
    }
  } catch (e) {
    notify(`No se pudo usar el respaldo en disco: ${message(e)}`);
  } finally {
    ready = true;
    const flushNow = () => {
      if (dirty) void flush();
    };
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flushNow());
    window.addEventListener("pagehide", flushNow);
  }
}
