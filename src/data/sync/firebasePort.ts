import { getApp, getApps, initializeApp } from "firebase/app";
import { getAnalytics, isSupported } from "firebase/analytics";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut as fbSignOut } from "firebase/auth";
import type { User } from "firebase/auth";
import { deleteDoc, doc, getDoc, initializeFirestore, runTransaction, setDoc } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import { ConflictError } from "./syncCore";
import type { CloudPort, CloudUser, RemoteMeta } from "./syncCore";

const config = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) || "AIzaSyDVmNNc9CDv9CAA5BtZnXQpvv5ILIthkT8",
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) || "fedeplace.firebaseapp.com",
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) || "fedeplace",
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined) || "fedeplace.firebasestorage.app",
  messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined) || "980183625159",
  appId: (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined) || "1:980183625159:web:aee496a9a1493e1b6dfde2",
  measurementId: (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined) || "G-ND5MNKW7CZ",
};

// Evita errores de re-inicialización en desarrollo con React
const app = getApps().length ? getApp() : initializeApp(config);
void isSupported()
  .then((supported) => {
    if (supported) getAnalytics(app);
  })
  .catch(() => {});

const toUser = (u: User | null): CloudUser | null => (u ? { uid: u.uid, email: u.email } : null);

class FirebasePort implements CloudPort {
  readonly configured = true;
  private auth = getAuth(app);
  private db: Firestore = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });

  private uid(): string {
    const u = this.auth.currentUser;
    if (!u) throw new Error("Primero iniciá sesión.");
    return u.uid;
  }
  private metaRef(uid = this.uid()) {
    return doc(this.db, "users", uid, "snapshot", "meta");
  }
  private chunkRef(uid: string, uploadId: string, n: number) {
    return doc(this.db, "users", uid, "chunks", `${uploadId}_${n}`);
  }

  restoreUser(): Promise<CloudUser | null> {
    return new Promise((resolve) => {
      const off = onAuthStateChanged(this.auth, (u) => {
        off();
        resolve(toUser(u));
      });
    });
  }
  onUser(cb: (user: CloudUser | null) => void) {
    return onAuthStateChanged(this.auth, (u) => cb(toUser(u)));
  }
  async signIn(email: string, password: string): Promise<CloudUser> {
    const cred = await signInWithEmailAndPassword(this.auth, email.trim(), password);
    return toUser(cred.user)!;
  }
  signOut() {
    return fbSignOut(this.auth);
  }

  async readMeta(): Promise<RemoteMeta | null> {
    const snap = await getDoc(this.metaRef());
    return snap.exists() ? (snap.data() as RemoteMeta) : null;
  }

  async readChunks(meta: RemoteMeta): Promise<string[]> {
    const uid = this.uid();
    const docs = await Promise.all(
      Array.from({ length: meta.chunks }, (_, n) => getDoc(this.chunkRef(uid, meta.uploadId, n))),
    );
    return docs.map((d) => {
      const t = d.exists() ? (d.data() as { t?: unknown }).t : undefined;
      if (typeof t !== "string") throw new Error("Faltan partes de la copia en la nube.");
      return t;
    });
  }

  async publish(expected: number, chunks: string[], info: { device: string; savedAt: number }): Promise<RemoteMeta> {
    const uid = this.uid();
    const uploadId = crypto.randomUUID();
    const dropChunks = (id: string, count: number) =>
      Promise.allSettled(Array.from({ length: count }, (_, n) => deleteDoc(this.chunkRef(uid, id, n))));

    for (let n = 0; n < chunks.length; n++) await setDoc(this.chunkRef(uid, uploadId, n), { t: chunks[n] });

    let previous: RemoteMeta | null = null;
    try {
      const next = await runTransaction(this.db, async (tx) => {
        const ref = this.metaRef(uid);
        const current = await tx.get(ref);
        previous = current.exists() ? (current.data() as RemoteMeta) : null;
        if ((previous?.revision ?? 0) !== expected) throw new ConflictError(previous);
        const meta: RemoteMeta = {
          revision: expected + 1,
          uploadId,
          chunks: chunks.length,
          size: chunks.reduce((sum, c) => sum + c.length, 0),
          savedAt: info.savedAt,
          device: info.device,
        };
        tx.set(ref, meta);
        return meta;
      });
      if (previous) void dropChunks((previous as RemoteMeta).uploadId, (previous as RemoteMeta).chunks);
      return next;
    } catch (e) {
      void dropChunks(uploadId, chunks.length);
      throw e;
    }
  }
}

export function createFirebasePort(): CloudPort {
  if (!config.apiKey || !config.projectId || !config.appId) return new UnconfiguredPort();
  return new FirebasePort();
}

class UnconfiguredPort implements CloudPort {
  readonly configured = false;
  private fail = (): never => {
    throw new Error("Firebase no está configurado (falta .env.local).");
  };
  restoreUser = async () => null;
  onUser = () => () => {};
  signIn = async (): Promise<CloudUser> => this.fail();
  signOut = async () => {};
  readMeta = async (): Promise<RemoteMeta | null> => this.fail();
  readChunks = async (): Promise<string[]> => this.fail();
  publish = async (): Promise<RemoteMeta> => this.fail();
}
