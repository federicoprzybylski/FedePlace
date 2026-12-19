import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  closeDialog, openDialog, pullNow, saveNow, signIn, signOutUser, useSyncView,
} from "../../data/sync/syncService";
import "./sync.css";

const when = (ms: number) =>
  new Date(ms).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function ago(ms: number, now: number): string {
  const min = Math.floor((now - ms) / 60_000);
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.floor(min / 60)} h`;
  return when(ms);
}

function Veil({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="sync__veil" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sync__dialog" role="alertdialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

function LoginDialog({ busy, error }: { busy: boolean; error: string | null }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void signIn(email, password);
  };
  return (
    <Veil onClose={closeDialog}>
      <h2>Iniciar sesión</h2>
      <form onSubmit={submit}>
        <input type="email" autoComplete="username" placeholder="Email" value={email} autoFocus
          onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" autoComplete="current-password" placeholder="Contraseña" value={password}
          onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="sync__error" role="alert">{error}</p>}
        <div className="sync__row">
          <button className="sync__btn" type="submit" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
          <button className="sync__btn sync__btn--ghost" type="button" onClick={closeDialog}>Cancelar</button>
        </div>
      </form>
    </Veil>
  );
}

function ConflictDialog({ remote, dirty, neverSynced, busy, error }: { remote: { savedAt: number; device: string }; dirty: boolean; neverSynced: boolean; busy: boolean; error: string | null }) {
  return (
    <Veil onClose={closeDialog}>
      <h2>Hay una versión más nueva en la nube</h2>
      <p>
        Se guardó el {when(remote.savedAt)} desde «{remote.device}».
        {neverSynced
          ? " Este equipo todavía no se sincronizó y ya tiene datos propios (puede ser solo lo que la app crea al abrirse por primera vez). Si es un equipo nuevo, elegí «Traer la de la nube»."
          : dirty
            ? " Este equipo también tiene cambios que no se subieron."
            : ""}{" "}
        No se pueden mezclar: elegí cuál conservar.
      </p>
      {error && <p className="sync__error" role="alert">{error}</p>}
      <div className="sync__row">
        <button className="sync__btn" disabled={busy} onClick={() => void pullNow()}>Traer la de la nube</button>
        <button className="sync__btn sync__btn--warn" disabled={busy} onClick={() => void saveNow(true)}>Subir la de este equipo</button>
        <button className="sync__btn sync__btn--ghost" onClick={closeDialog}>Cancelar</button>
      </div>
      <p className="sync__hint">«Traer» reemplaza los datos de este equipo. «Subir» reemplaza los de la nube.</p>
    </Veil>
  );
}

function AccountDialog({ email, dirty, busy, error }: { email: string | null; dirty: boolean; busy: boolean; error: string | null }) {
  return (
    <Veil onClose={closeDialog}>
      <h2>Cuenta</h2>
      <p>{email}</p>
      {error && <p className="sync__error" role="alert">{error}</p>}
      {dirty && <p className="sync__hint">Este equipo tiene cambios sin subir: si traés la nube, se pierden.</p>}
      <div className="sync__row">
        <button className="sync__btn" disabled={busy} onClick={() => void pullNow()}>Traer datos de la nube</button>
        <button className="sync__btn sync__btn--ghost" onClick={() => void signOutUser()}>Cerrar sesión</button>
        <button className="sync__btn sync__btn--ghost" onClick={closeDialog}>Cerrar</button>
      </div>
    </Veil>
  );
}

export default function SyncChip() {
  const v = useSyncView();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const status = v.error
    ? v.error
    : v.dirty
      ? "Cambios sin subir"
      : v.syncedAt
        ? `Guardado ${ago(v.syncedAt, now)}`
        : "Todavía sin guardar";

  return (
    <>
      <div className="sync">
        {v.phase === "unconfigured" && <span className="sync__note">Nube sin configurar</span>}
        {v.phase === "signedOut" && (
          <button className="sync__btn" onClick={() => openDialog("login")}>Iniciar sesión</button>
        )}
        {v.phase === "ready" && (
          <>
            <button className="sync__btn" disabled={v.busy} onClick={() => void saveNow()}>
              {v.busy ? "Sincronizando…" : "Guardar datos"}
            </button>
            <button className={`sync__status${v.dirty ? " is-dirty" : ""}${v.error ? " is-error" : ""}`}
              title="Cuenta" onClick={() => openDialog("account")}>
              {v.dirty && <i aria-hidden="true" />}
              {status}
            </button>
          </>
        )}
      </div>
      {v.conflict && <ConflictDialog remote={v.conflict} dirty={v.dirty} neverSynced={v.syncedAt === null} busy={v.busy} error={v.error} />}
      {!v.conflict && v.dialog === "login" && <LoginDialog busy={v.busy} error={v.error} />}
      {!v.conflict && v.dialog === "account" && <AccountDialog email={v.user?.email ?? null} dirty={v.dirty} busy={v.busy} error={v.error} />}
    </>
  );
}
