import { useEffect, useState } from "react";
import type { Note } from "../../domain/note";
import { noteRepository } from "../../data/repositories/noteRepository";
import "./ideas.css";

interface Draft {
  id: string | null; // null = nota nueva, todavía sin guardar
  title: string;
  body: string;
}

const EMPTY: Draft = { id: null, title: "", body: "" };

// El borrador sobrevive aunque cambies de pestaña (el panel se desmonta).
let remembered: Draft = EMPTY;

export default function IdeasFeature() {
  const [notes, setNotes] = useState<Note[]>(() => noteRepository.load());
  const [draft, setDraftState] = useState<Draft>(remembered);
  const [pending, setPending] = useState<Draft | null>(null); // nota que se quiere abrir
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const setDraft = (d: Draft) => {
    remembered = d;
    setDraftState(d);
  };

  const saved = notes.find((n) => n.id === draft.id) ?? EMPTY;
  const dirty = draft.title !== saved.title || draft.body !== saved.body;

  const save = (): boolean => {
    if (!dirty) return true;
    const note: Note = { ...draft, id: draft.id ?? crypto.randomUUID(), updatedAt: Date.now() };
    const next = [note, ...notes.filter((n) => n.id !== note.id)];
    const ok = noteRepository.save(next);
    setFailed(!ok);
    if (ok) {
      setNotes(next);
      setDraft({ id: note.id, title: note.title, body: note.body });
    }
    return ok;
  };

  const removeNote = (id: string) => {
    const next = notes.filter((n) => n.id !== id);
    const ok = noteRepository.save(next);
    setFailed(!ok);
    setConfirmDeleteId(null);
    if (ok) {
      setNotes(next);
      if (draft.id === id) setDraft(EMPTY);
    }
  };

  const show = (d: Draft) => {
    setDraft({ id: d.id, title: d.title, body: d.body });
    setPending(null);
    setFailed(false);
  };

  const open = (d: Draft) => {
    if (d.id !== null && d.id === draft.id) return;
    if (dirty) setPending(d);
    else show(d);
  };

  // Ctrl+S / Cmd+S guarda; Escape cierra modales.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!pending && !confirmDeleteId) save();
      } else if (e.key === "Escape") {
        setPending(null);
        setConfirmDeleteId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="ideas">
      <h1 className="ideas__heading">Ideas</h1>
      <section className="ideas__pad">
        <header className="ideas__head">
          <input
            className="ideas__title"
            aria-label="Título"
            placeholder="Título"
            maxLength={80}
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <button className="ideas__btn" onClick={save} disabled={!dirty}>
            Guardar
          </button>
          {draft.id && (
            <button className="ideas__btn" onClick={() => setConfirmDeleteId(draft.id)}>
              Eliminar
            </button>
          )}
        </header>
        <textarea
          className="ideas__body"
          aria-label="Nota"
          placeholder="Escribí tu idea…"
          value={draft.body}
          onChange={(e) => setDraft({ ...draft, body: e.target.value })}
        />
        <p className="ideas__status" role="status">
          {failed ? "No se pudo guardar. Copiá el texto para no perderlo." : dirty ? "Cambios sin guardar" : draft.id ? "Guardada" : ""}
        </p>
      </section>

      <aside className="ideas__side">
        <header className="ideas__side-head">
          <h2>Anotaciones</h2>
          <button className="ideas__btn" onClick={() => open(EMPTY)}>
            + Nueva
          </button>
        </header>
        <ul className="ideas__list">
          {notes.map((n) => (
            <li key={n.id}>
              <button className={`ideas__item${n.id === draft.id ? " is-on" : ""}`} onClick={() => open(n)}>
                <span>{n.title.trim() || "Sin título"}</span>
                <small>{new Date(n.updatedAt).toLocaleDateString("es-AR")}</small>
              </button>
            </li>
          ))}
          {notes.length === 0 && <li className="ideas__empty">Todavía no guardaste ninguna.</li>}
        </ul>
      </aside>

      {pending && (
        <div className="ideas__veil">
          <div className="ideas__dialog" role="alertdialog" aria-modal="true" aria-labelledby="ideas-warn">
            <p id="ideas-warn">Tenés cambios sin guardar. Si seguís sin guardar, se pierden.</p>
            {failed && <p>No se pudo guardar.</p>}
            <div>
              <button className="ideas__btn" onClick={() => save() && show(pending)}>
                Guardar y seguir
              </button>
              <button className="ideas__btn" onClick={() => show(pending)}>
                Descartar
              </button>
              <button className="ideas__btn" autoFocus onClick={() => setPending(null)}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteId && (
        <div className="ideas__veil">
          <div className="ideas__dialog" role="alertdialog" aria-modal="true" aria-labelledby="ideas-del">
            <p id="ideas-del">¿Querés eliminar esta nota? Esta acción no se puede deshacer.</p>
            <div>
              <button className="ideas__btn" onClick={() => removeNote(confirmDeleteId)}>
                Eliminar
              </button>
              <button className="ideas__btn" autoFocus onClick={() => setConfirmDeleteId(null)}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}