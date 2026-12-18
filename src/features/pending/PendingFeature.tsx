import { useEffect, useState } from "react";
import type { PendingActivity } from "../../domain/pending";
import { formatElapsed, latestCompletion } from "../../domain/pending";
import { pendingRepository } from "../../data/repositories/pendingRepository";
import "./pending.css";

export default function PendingFeature() {
  const [activities, setActivities] = useState<PendingActivity[]>(() => pendingRepository.load());
  const [name, setName] = useState("");
  const [failed, setFailed] = useState(false);
  const [, setClock] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const persist = (next: PendingActivity[]) => {
    const ok = pendingRepository.save(next);
    setFailed(!ok);
    if (ok) setActivities(next);
  };

  const addActivity = () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const activity: PendingActivity = {
      id: crypto.randomUUID(),
      name: cleanName,
      createdAt: new Date().toISOString(),
      completions: [],
    };
    persist([activity, ...activities]);
    setName("");
  };

  const complete = (id: string) => {
    const now = new Date().toISOString();
    persist(activities.map((activity) => {
      if (activity.id !== id) return activity;
      return { ...activity, completions: [now, ...activity.completions] };
    }));
  };

  const remove = (id: string) => persist(activities.filter((activity) => activity.id !== id));

  return (
    <div className="pending">
      <header className="pending__head">
        <h1 className="pending__title">Pendientes</h1>
        <div className="pending__form">
          <span className="pending__glyph" aria-hidden="true">+</span>
          <input
            aria-label="Nombre de la actividad"
            className="pending__name"
            value={name}
            maxLength={80}
            placeholder="Nueva actividad"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && addActivity()}
          />
          <button className="pending__add" onClick={addActivity} disabled={!name.trim()}>
            Agregar
          </button>
        </div>
      </header>

      <main className="pending__list">
        {activities.map((activity) => {
          return (
            <article className="pending__card" key={activity.id}>
              <div className="pending__copy">
                <h2>{activity.name}</h2>
                <p className="pending__elapsed">
                  {activity.completions.length === 0 ? "Sin completar · " : "Última vez · "}
                  {formatElapsed(latestCompletion(activity))}
                </p>
              </div>
              <button
                className="pending__complete"
                onClick={() => complete(activity.id)}
              >
                Marcar cumplida
              </button>
              <button
                className="pending__delete"
                aria-label={`Eliminar ${activity.name}`}
                onClick={() => remove(activity.id)}
              >
                ×
              </button>
            </article>
          );
        })}
        {activities.length === 0 && (
          <p className="pending__empty">Todavía no tenés actividades pendientes.</p>
        )}
        {failed && <p className="pending__error" role="alert">No se pudo guardar.</p>}
      </main>
    </div>
  );
}
