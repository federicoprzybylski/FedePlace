import { useSyncExternalStore } from "react";
import { flushNow, hasData, onLocalChange, restore, takeSnapshot } from "../persistence";
import { ConflictError, contentHash, decideStart, downloadSnapshot, uploadSnapshot } from "./syncCore";
import type { CloudPort, CloudUser, RemoteMeta } from "./syncCore";
import { createFirebasePort } from "./firebasePort";

/**
 * Sincronización manual con la nube: "Guardar datos" sube todo; al abrir la app se
 * baja lo más nuevo si este equipo no tiene cambios propios. Los datos locales siguen
 * siendo la fuente con la que trabaja la app: la nube es un punto de encuentro.
 */

const KEY = "fp:sync";

interface LocalSync {
  uid: string;
  revision: number; // última versión de la nube que este equipo subió o bajó
  syncedAt: number | null;
  hash: string | null; // huella del contenido en ese momento
}

export interface SyncView {
  phase: "booting" | "unconfigured" | "signedOut" | "ready";
  user: CloudUser | null;
  busy: boolean;
  dirty: boolean; // hay cambios que no se subieron
  syncedAt: number | null;
  error: string | null;
  conflict: RemoteMeta | null; // la nube tiene una versión más nueva
  dialog: "login" | "account" | null;
}

let view: SyncView = {
  phase: "booting", user: null, busy: false, dirty: false, syncedAt: null, error: null, conflict: null, dialog: null,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<SyncView>) => {
  view = { ...view, ...patch };
  listeners.forEach((l) => l());
};
export const useSyncView = (): SyncView =>
  useSyncExternalStore((cb) => (listeners.add(cb), () => void listeners.delete(cb)), () => view);

/** Punto de inyección para pruebas; en la app real se usa Firebase. */
let port: CloudPort | null = null;
export function setCloudPort(p: CloudPort) {
  port = p;
}
const getPort = () => (port ??= createFirebasePort());

function readLocal(uid: string): LocalSync {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as LocalSync | null;
    if (raw && raw.uid === uid) return raw;
  } catch { /* estado ilegible: se trata como "nunca sincronizado" */ }
  return { uid, revision: 0, syncedAt: null, hash: null };
}
const writeLocal = (s: LocalSync) => localStorage.setItem(KEY, JSON.stringify(s));

function deviceName(): string {
  const desktop = "__TAURI_INTERNALS__" in window;
  const phone = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent);
  return `${desktop ? "App de escritorio" : "Navegador"}${phone ? " (celular)" : ""}`;
}

function friendly(e: unknown): string {
  const code = (e as { code?: string }).code ?? (e instanceof Error ? e.message : "");
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found")
    return "Email o contraseña incorrectos.";
  if (code === "auth/too-many-requests") return "Demasiados intentos. Esperá unos minutos.";
  if (code === "auth/network-request-failed" || code === "unavailable" || code === "firestore/unavailable")
    return "No hay conexión con Firebase.";
  if (code === "permission-denied") return "Firebase rechazó el acceso: revisá las reglas de Firestore.";
  return e instanceof Error ? e.message : String(e);
}

const timeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("Sin respuesta de la nube")), ms))]);

async function refreshDirty() {
  if (!view.user) return;
  const snap = await takeSnapshot();
  const local = readLocal(view.user.uid);
  set({ dirty: local.hash === null ? hasData(snap) : contentHash(snap) !== local.hash });
}

async function applyCloud(meta: RemoteMeta, user: CloudUser) {
  const snap = await downloadSnapshot(getPort(), meta);
  await restore(snap);
  await flushNow(); // el respaldo en archivo de la app de escritorio queda al día
  writeLocal({ uid: user.uid, revision: meta.revision, syncedAt: meta.savedAt, hash: contentHash(await takeSnapshot()) });
}

/** Compara con la nube. En el arranque no hace falta recargar; después de iniciar sesión sí. */
async function checkCloud(user: CloudUser, reloadAfterPull: boolean) {
  const meta = await timeout(getPort().readMeta(), 6000);
  const local = readLocal(user.uid);
  const snap = await takeSnapshot();
  const has = hasData(snap);
  const dirty = local.hash === null ? has : contentHash(snap) !== local.hash;
  const action = decideStart(meta, { revision: local.revision, dirty, hasData: has });
  if (action === "pull") {
    await applyCloud(meta!, user);
    if (reloadAfterPull) location.reload();
  } else if (action === "conflict") {
    set({ conflict: meta });
  }
}

let changeTimer: number | undefined;

/** Se llama una vez al arrancar, antes de mostrar la interfaz. Nunca debe trabarla. */
export async function initSync(): Promise<void> {
  const p = getPort();
  if (!p.configured) return void set({ phase: "unconfigured" });
  onLocalChange(() => {
    window.clearTimeout(changeTimer);
    changeTimer = window.setTimeout(() => void refreshDirty().catch(() => {}), 1500);
  });
  p.onUser((u) => {
    if (!u && view.user) set({ user: null, phase: "signedOut", dirty: false, conflict: null, syncedAt: null });
  });
  try {
    const user = await timeout(p.restoreUser(), 5000);
    if (!user) return void set({ phase: "signedOut" });
    set({ user, phase: "ready", syncedAt: readLocal(user.uid).syncedAt });
    await checkCloud(user, false);
    set({ syncedAt: readLocal(user.uid).syncedAt }); // si se bajó la nube al abrir, ya cuenta como sincronizado
  } catch (e) {
    if (!view.user) set({ phase: "signedOut" });
    else set({ error: `No se pudo comprobar la nube (${friendly(e)}). Se usan los datos de este equipo.` });
  }
  await refreshDirty().catch(() => {});
}

export async function signIn(email: string, password: string): Promise<void> {
  set({ busy: true, error: null });
  try {
    const user = await getPort().signIn(email, password);
    set({ user, phase: "ready", dialog: null, syncedAt: readLocal(user.uid).syncedAt });
    await checkCloud(user, true);
    await refreshDirty();
  } catch (e) {
    set({ error: friendly(e) });
  } finally {
    set({ busy: false });
  }
}

export async function signOutUser(): Promise<void> {
  await getPort().signOut();
  set({ user: null, phase: "signedOut", dirty: false, conflict: null, syncedAt: null, dialog: null, error: null });
}

/** "Guardar datos". `force` = reemplazar la versión de la nube aunque sea más nueva. */
export async function saveNow(force = false): Promise<void> {
  const user = view.user;
  if (!user || view.busy) return;
  set({ busy: true, error: null });
  try {
    const p = getPort();
    const remote = await p.readMeta();
    if (!force && remote && remote.revision > readLocal(user.uid).revision) return void set({ conflict: remote });
    const snap = await takeSnapshot();
    if (!hasData(snap)) throw new Error("Todavía no hay datos para guardar.");
    let meta: RemoteMeta;
    try {
      meta = await uploadSnapshot(p, remote?.revision ?? 0, snap, deviceName());
    } catch (e) {
      if (e instanceof ConflictError) return void set({ conflict: e.remote });
      throw e;
    }
    writeLocal({ uid: user.uid, revision: meta.revision, syncedAt: meta.savedAt, hash: contentHash(snap) });
    set({ dirty: false, syncedAt: meta.savedAt, conflict: null });
    await refreshDirty(); // por si se editó algo mientras se subía
  } catch (e) {
    set({ error: friendly(e) });
  } finally {
    set({ busy: false });
  }
}

/** Reemplaza los datos de este equipo por los de la nube y recarga la app. */
export async function pullNow(): Promise<void> {
  const user = view.user;
  if (!user || view.busy) return;
  set({ busy: true, error: null });
  try {
    const meta = await getPort().readMeta();
    if (!meta) throw new Error("Todavía no hay nada guardado en la nube.");
    await applyCloud(meta, user);
    location.reload();
  } catch (e) {
    set({ error: friendly(e), busy: false });
  }
}

export const openDialog = (dialog: "login" | "account") => set({ dialog, error: null });
export const closeDialog = () => set({ dialog: null, conflict: null, error: null });
