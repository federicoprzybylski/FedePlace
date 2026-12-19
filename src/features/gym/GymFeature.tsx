import { useState } from "react";
import type { FormEvent } from "react";
import { formatNumber, parseDecimal } from "../../domain/number";
import { newSession, newSet, sessionSummary, treadmillKm } from "../../domain/gym";
import type { Exercise, GymSession, GymSet, StrengthExercise, TreadmillExercise } from "../../domain/gym";
import { parseLocalKey } from "../../domain/pending";
import { gymRepository as repo } from "../../data/repositories/gymRepository";
import "./gym.css";

const dayLabel = (key: string) =>
  parseLocalKey(key).toLocaleDateString("es-AR", { weekday: "short", day: "2-digit", month: "2-digit" });

/** Campo numérico: acepta coma o punto y no pierde lo que vas escribiendo ("82," sigue siendo "82,"). */
function NumField({ value, label, onCommit }: { value: number; label: string; onCommit: (n: number) => void }) {
  const show = (n: number) => (n ? String(n).replace(".", ",") : "");
  const [text, setText] = useState(show(value));
  return (
    <input
      className="gym__num"
      inputMode="decimal"
      aria-label={label}
      value={text}
      placeholder="0"
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const t = e.target.value;
        const n = parseDecimal(t);
        if (t.trim() !== "" && n === null) return; // ignora letras y símbolos
        setText(t);
        onCommit(n ?? 0);
      }}
      onBlur={() => setText(show(value))}
    />
  );
}

function StrengthCard({
  ex, onChange, onRemove,
}: { ex: StrengthExercise; onChange: (e: StrengthExercise) => void; onRemove: () => void }) {
  const setSet = (id: string, patch: Partial<GymSet>) =>
    onChange({ ...ex, sets: ex.sets.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  return (
    <li className="gym__ex">
      <header>
        <h3>{ex.name}</h3>
        <button className="gym__x" aria-label={`Eliminar ${ex.name}`} title="Eliminar ejercicio" onClick={onRemove}>×</button>
      </header>
      <ol className="gym__sets">
        {ex.sets.map((s, i) => (
          <li key={s.id}>
            <span className="gym__setn">Serie {i + 1}</span>
            <NumField value={s.reps} label={`Repeticiones de la serie ${i + 1}`} onCommit={(reps) => setSet(s.id, { reps })} />
            <span>reps ×</span>
            <NumField value={s.weight} label={`Peso de la serie ${i + 1}`} onCommit={(weight) => setSet(s.id, { weight })} />
            <span>kg</span>
            <button className="gym__x gym__x--small" aria-label={`Quitar serie ${i + 1}`} title="Quitar serie"
              onClick={() => onChange({ ...ex, sets: ex.sets.filter((x) => x.id !== s.id) })}>×</button>
          </li>
        ))}
      </ol>
      <button className="gym__btn gym__btn--ghost"
        onClick={() => onChange({ ...ex, sets: [...ex.sets, newSet(ex.sets[ex.sets.length - 1])] })}>
        + Serie
      </button>
    </li>
  );
}

function TreadmillCard({
  ex, onChange, onRemove,
}: { ex: TreadmillExercise; onChange: (e: TreadmillExercise) => void; onRemove: () => void }) {
  const km = treadmillKm(ex);
  return (
    <li className="gym__ex gym__ex--treadmill">
      <header>
        <h3>Cinta</h3>
        <button className="gym__x" aria-label="Eliminar cinta" title="Eliminar ejercicio" onClick={onRemove}>×</button>
      </header>
      <div className="gym__sets gym__sets--row">
        <NumField value={ex.minutes} label="Minutos en la cinta" onCommit={(minutes) => onChange({ ...ex, minutes })} />
        <span>min a</span>
        <NumField value={ex.speedKmh} label="Velocidad promedio" onCommit={(speedKmh) => onChange({ ...ex, speedKmh })} />
        <span>km/h promedio</span>
        {km > 0 && <strong className="gym__km">≈ {formatNumber(km)} km</strong>}
      </div>
    </li>
  );
}

export default function GymFeature() {
  const [sessions, setSessions] = useState<GymSession[]>(() => repo.load());
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const all = repo.load();
    return all.length ? all.reduce((a, b) => (b.number > a.number ? b : a)).id : null;
  });
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const ordered = [...sessions].sort((a, b) => b.number - a.number);
  const session = sessions.find((s) => s.id === selectedId) ?? null;

  const commit = (next: GymSession[]) => {
    if (repo.save(next)) {
      setSessions(next);
      setError("");
    } else setError("No se pudo guardar. Revisá el espacio disponible.");
  };
  const updateSession = (fn: (s: GymSession) => GymSession) =>
    session && commit(sessions.map((s) => (s.id === session.id ? fn(s) : s)));
  const updateExercise = (ex: Exercise) =>
    updateSession((s) => ({ ...s, exercises: s.exercises.map((e) => (e.id === ex.id ? ex : e)) }));

  const addSession = () => {
    const created = newSession(sessions);
    commit([...sessions, created]);
    setSelectedId(created.id);
  };
  const removeSession = () => {
    if (!session || !window.confirm(`¿Eliminar la Sesión ${session.number} con todos sus ejercicios?`)) return;
    const rest = sessions.filter((s) => s.id !== session.id);
    commit(rest);
    setSelectedId(rest.length ? rest.reduce((a, b) => (b.number > a.number ? b : a)).id : null);
  };
  const addStrength = (e: FormEvent) => {
    e.preventDefault();
    const title = name.trim();
    if (!title) return;
    const ex: StrengthExercise = { id: crypto.randomUUID(), kind: "strength", name: title, sets: [newSet()] };
    updateSession((s) => ({ ...s, exercises: [...s.exercises, ex] }));
    setName("");
  };
  const addTreadmill = () =>
    updateSession((s) => ({
      ...s,
      exercises: [...s.exercises, { id: crypto.randomUUID(), kind: "treadmill", minutes: 0, speedKmh: 0 }],
    }));

  const sum = session ? sessionSummary(session) : null;

  return (
    <div className="gym">
      <aside className="gym__side">
        <header>
          <h2>Sesiones</h2>
          <button className="gym__btn" onClick={addSession}>+ Nueva</button>
        </header>
        <ul className="gym__list">
          {ordered.map((s) => (
            <li key={s.id}>
              <button className={`gym__item${s.id === selectedId ? " is-on" : ""}`} onClick={() => setSelectedId(s.id)}>
                <span>Sesión {s.number}</span>
                <small>{dayLabel(s.date)} · {s.exercises.length} {s.exercises.length === 1 ? "ejercicio" : "ejercicios"}</small>
              </button>
            </li>
          ))}
          {ordered.length === 0 && <li className="gym__empty">Todavía no registraste ninguna sesión.</li>}
        </ul>
      </aside>

      <section className="gym__main">
        {!session ? (
          <p className="gym__empty">Creá una sesión con «+ Nueva» para empezar a cargar ejercicios.</p>
        ) : (
          <>
            <header className="gym__head">
              <h1 className="gym__title">Sesión {session.number}</h1>
              <span className="gym__date">{dayLabel(session.date)}</span>
              <button className="gym__btn gym__btn--danger" onClick={removeSession}>Eliminar sesión</button>
            </header>
            {sum && sum.exercises > 0 && (
              <p className="gym__sum">
                {sum.exercises} {sum.exercises === 1 ? "ejercicio" : "ejercicios"}
                {sum.sets > 0 && ` · ${sum.sets} series · ${formatNumber(sum.volumeKg)} kg movidos`}
                {sum.km > 0 && ` · ${formatNumber(sum.km)} km de cinta`}
              </p>
            )}
            <ul className="gym__exs">
              {session.exercises.map((ex) =>
                ex.kind === "treadmill" ? (
                  <TreadmillCard key={ex.id} ex={ex} onChange={updateExercise}
                    onRemove={() => updateSession((s) => ({ ...s, exercises: s.exercises.filter((e) => e.id !== ex.id) }))} />
                ) : (
                  <StrengthCard key={ex.id} ex={ex} onChange={updateExercise}
                    onRemove={() => updateSession((s) => ({ ...s, exercises: s.exercises.filter((e) => e.id !== ex.id) }))} />
                ),
              )}
              {session.exercises.length === 0 && <li className="gym__empty">Sin ejercicios todavía.</li>}
            </ul>
            <form className="gym__add" onSubmit={addStrength}>
              <input aria-label="Nombre del ejercicio" placeholder="Nombre del ejercicio (ej: Press banca)" value={name}
                maxLength={60} onChange={(e) => setName(e.target.value)} />
              <button className="gym__btn" type="submit" disabled={!name.trim()}>Agregar</button>
              <button className="gym__btn gym__btn--ghost" type="button" onClick={addTreadmill}>+ Cinta</button>
            </form>
          </>
        )}
        {error && <p className="gym__error" role="alert">{error}</p>}
      </section>
    </div>
  );
}
