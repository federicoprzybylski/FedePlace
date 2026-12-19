import type { Snapshot } from "../persistence";

/**
 * Lógica de sincronización sin dependencias del navegador ni de Firebase,
 * para poder probarla sola. El "puerto" (CloudPort) es lo único que habla con la nube.
 */

export interface CloudUser {
  uid: string;
  email: string | null;
}

/** Datos de la última versión guardada en la nube. */
export interface RemoteMeta {
  revision: number; // 1, 2, 3… sube con cada guardado
  uploadId: string; // identifica los trozos de esa versión
  chunks: number;
  size: number; // caracteres totales, para detectar trozos faltantes
  savedAt: number; // ms desde 1970
  device: string; // desde dónde se guardó
}

export class ConflictError extends Error {
  constructor(public remote: RemoteMeta | null) {
    super("La nube tiene una versión más nueva");
  }
}

export interface CloudPort {
  readonly configured: boolean;
  /** Termina cuando se restauró la sesión guardada: devuelve el usuario o null. */
  restoreUser(): Promise<CloudUser | null>;
  onUser(cb: (user: CloudUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<CloudUser>;
  signOut(): Promise<void>;
  readMeta(): Promise<RemoteMeta | null>;
  readChunks(meta: RemoteMeta): Promise<string[]>;
  /**
   * Guarda los trozos y publica la nueva versión SOLO si la versión de la nube sigue
   * siendo `expected` (0 = todavía no hay nada). Si no, lanza ConflictError.
   */
  publish(expected: number, chunks: string[], info: { device: string; savedAt: number }): Promise<RemoteMeta>;
}

/** Cada documento de Firestore admite 1 MiB: trozos de 300.000 caracteres (hasta ~900 KB aun con tildes). */
export const CHUNK_CHARS = 300_000;

/** Parte un texto sin cortar un par sustituto UTF-16 (emoji) por la mitad. */
export function splitChunks(text: string, size = CHUNK_CHARS): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    let end = Math.min(i + size, text.length);
    if (end < text.length) {
      const last = text.charCodeAt(end - 1);
      if (last >= 0xd800 && last <= 0xdbff) end -= 1;
    }
    out.push(text.slice(i, end));
    i = end;
  }
  return out.length > 0 ? out : [""];
}

export type StartAction = "none" | "pull" | "conflict";

/**
 * ¿Qué hacer al abrir? `dirty` = este equipo tiene cambios que nunca se subieron.
 * Nunca se baja la nube encima de cambios locales sin preguntar.
 */
export function decideStart(
  remote: RemoteMeta | null,
  local: { revision: number; dirty: boolean; hasData: boolean },
): StartAction {
  if (!remote || remote.revision <= local.revision) return "none";
  if (!local.hasData) return "pull";
  return local.dirty ? "conflict" : "pull";
}

/** Huella (53 bits) del contenido, independiente del orden de las claves y de la hora. */
export function contentHash(s: Pick<Snapshot, "local" | "idb">): string {
  const canonical = JSON.stringify({
    local: Object.keys(s.local).sort().map((k) => [k, s.local[k]]),
    idb: [...s.idb]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((d) => ({ ...d, stores: [...d.stores].sort((a, b) => a.name.localeCompare(b.name)) })),
  });
  // cyrb53
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Trae y valida la versión de la nube como instantánea. */
export async function downloadSnapshot(port: CloudPort, meta: RemoteMeta): Promise<Snapshot> {
  const chunks = await port.readChunks(meta);
  const text = chunks.join("");
  if (chunks.length !== meta.chunks || text.length !== meta.size) {
    throw new Error("La copia de la nube está incompleta. Probá de nuevo.");
  }
  const snap = JSON.parse(text) as Snapshot;
  if (snap.v !== 1) throw new Error("La copia de la nube es de una versión de la app que no conozco.");
  return snap;
}

/** Sube la instantánea. `expected` es la versión de la nube que este equipo vio por última vez. */
export async function uploadSnapshot(
  port: CloudPort,
  expected: number,
  snap: Snapshot,
  device: string,
): Promise<RemoteMeta> {
  const chunks = splitChunks(JSON.stringify(snap));
  return port.publish(expected, chunks, { device, savedAt: snap.savedAt });
}
