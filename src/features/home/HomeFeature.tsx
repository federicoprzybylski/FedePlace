import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { colorHex } from "../../domain/card";
import type { BoardId } from "../../domain/card";
import { buildNotifications, moonPhase } from "../../domain/home";
import type { NotificationKind } from "../../domain/home";
import { formatElapsed, latestCompletion, parseLocalKey } from "../../domain/pending";
import { formatMoney } from "../../domain/finance/money";
import { currentWeight, isValidWeight, MAX_KG, MIN_KG, recordWeight, weightChange } from "../../domain/bodyWeight";
import { formatNumber, parseDecimal } from "../../domain/number";
import { cardRepository } from "../../data/repositories/cardRepository";
import { pendingRepository } from "../../data/repositories/pendingRepository";
import { bodyWeightRepository } from "../../data/repositories/bodyWeightRepository";
import { useNetWorth } from "../finance/useNetWorth";
import { fijosPendientes, load as loadBalance, saldo } from "../balance/store";
import { todayIso } from "../../domain/finance/money";
import { ES_CANDE } from "../../app/variant";
import "./home.css";

const TAG: Record<NotificationKind, string> = { today: "HOY", tomorrow: "MAÑANA", doing: "EN PROCESO" };
const BOARD: Record<BoardId, string> = { kanban: "Kanban", backlog: "Backlog" };
const GO: Record<NotificationKind, string> = { today: "calendario", tomorrow: "calendario", doing: "kanban" };
const MARQUEE = `${ES_CANDE ? "MIPLACE" : "FEDEPLACE"}  ✦  `.repeat(12);

/** Cuenta de 0 al valor, con frenado suave; sin animación si el sistema la desactiva. */
function useCountUp(target: number, ms = 1200): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setValue(target * (1 - Math.pow(1 - k, 4)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

/** Luna dibujada: círculo oscuro con la parte iluminada encima. */
function Moon({ p }: { p: number }) {
  const r = 40;
  const k = Math.cos(2 * Math.PI * p);
  const rx = Math.abs(k) * r;
  const waxing = p < 0.5;
  const sweep = waxing ? (k > 0 ? 0 : 1) : k > 0 ? 1 : 0;
  const outer = waxing ? 1 : 0;
  const lit = `M 0 ${-r} A ${r} ${r} 0 0 ${outer} 0 ${r} A ${rx} ${r} 0 0 ${sweep} 0 ${-r} Z`;
  return (
    <svg className="home__moon" viewBox="-48 -48 96 96" aria-hidden="true">
      <circle r={r} fill="#0a1a6e" stroke="var(--sky)" strokeWidth="2" />
      <path d={lit} fill="var(--white)" />
    </svg>
  );
}

function Patrimonio() {
  const worth = useNetWorth();
  const shown = useCountUp(worth.ready ? worth.arsMinor : 0);
  return (
    <section className="home__worth home__in" style={{ "--d": "0.25s" } as CSSProperties}>
      <span className="home__worth-label">Patrimonio total</span>
      <strong className="home__worth-value">
        {worth.ready ? formatMoney(Math.round(shown), "ARS") : "…"}
      </strong>
      <span className="home__worth-usd">{worth.ready ? formatMoney(worth.usdMinor, "USD") : ""}</span>
    </section>
  );
}

export default function HomeFeature({
  onJump,
  exiting = false,
}: {
  onJump: (tabId: string) => void;
  exiting?: boolean;
}) {
  const [now, setNow] = useState(() => new Date());
  const [cards] = useState(() => [
    ...cardRepository.load("kanban").map((card) => ({ board: "kanban" as const, card })),
    ...cardRepository.load("backlog").map((card) => ({ board: "backlog" as const, card })),
  ]);
  const [activities] = useState(() => pendingRepository.load());
  const [weights, setWeights] = useState(() => bodyWeightRepository.load());
  const [kgText, setKgText] = useState("");
  const [kgError, setKgError] = useState("");
  const [balance] = useState(() => (ES_CANDE ? loadBalance() : null));
  const fijos = balance
    ? fijosPendientes(balance, todayIso()).filter((f) => f.dia <= now.getDate())
    : [];
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const notifications = useMemo(() => buildNotifications(cards, now), [cards, now]);

  // Más atrasadas primero: la que hace más tiempo que no se hizo.
  const pending = useMemo(
    () =>
      [...activities].sort(
        (a, b) =>
          parseLocalKey(latestCompletion(a)).getTime() - parseLocalKey(latestCompletion(b)).getTime(),
      ),
    [activities],
  );

  // Flechas arriba/abajo recorren las notificaciones (izquierda/derecha ya cambian de pestaña).
  useEffect(() => {
    if (exiting || notifications.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const n = notifications.length;
      const cur = rowRefs.current.findIndex((el) => el === document.activeElement);
      const next = cur < 0 ? 0 : (cur + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
      rowRefs.current[next]?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [exiting, notifications.length]);

  const saveWeight = (e: FormEvent) => {
    e.preventDefault();
    const kg = parseDecimal(kgText);
    if (kg === null || !isValidWeight(kg)) return void setKgError(`Ingresá un peso entre ${MIN_KG} y ${MAX_KG} kg.`);
    const next = recordWeight(weights, kg);
    if (!bodyWeightRepository.save(next)) return void setKgError("No se pudo guardar el peso.");
    setWeights(next);
    setKgText("");
    setKgError("");
  };
  const weightNow = currentWeight(weights);
  const weightDelta = weightChange(weights);

  const hour = now.getHours();
  const greeting = hour < 6 ? "Buenas noches" : hour < 13 ? "Buen día" : hour < 20 ? "Buenas tardes" : "Buenas noches";
  const moon = moonPhase(now);
  const month = now.toLocaleDateString("es-AR", { month: "long" });
  const weekday = now.toLocaleDateString("es-AR", { weekday: "long" });
  const hh = String(hour).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");

  return (
    <div className="home">
      <div className="home__col home__col--left">
        <section className="home__date home__in" style={{ "--d": "0.1s" } as CSSProperties}>
          <p className="home__greet">{greeting}</p>
          <div className="home__daybox">
            <span className="home__day" key={now.getDate()}>
              {now.getDate()}
            </span>
            <div className="home__dayinfo">
              <span className="home__month">{month}</span>
              <span className="home__weekday">{weekday}</span>
              <span className="home__clock">
                {hh}
                <i>:</i>
                {mm}
              </span>
            </div>
          </div>
          <div className="home__moonrow">
            <Moon p={moon.p} />
            <span>{moon.name}</span>
          </div>
        </section>

        {balance ? (
          <section className="home__worth home__in" style={{ "--d": "0.25s" } as CSSProperties}>
            <span className="home__worth-label">Disponible</span>
            <strong className="home__worth-value">{formatMoney(saldo(balance), "ARS")}</strong>
          </section>
        ) : (
          <Patrimonio />
        )}

        {!ES_CANDE && (
        <section className="home__weight home__in" style={{ "--d": "0.4s" } as CSSProperties}>
          <span className="home__weight-label">Peso actual</span>
          <strong className="home__weight-value" key={weightNow?.kg}>
            {weightNow ? `${formatNumber(weightNow.kg)} kg` : "— kg"}
          </strong>
          <span className="home__weight-sub">
            {weightNow
              ? `${parseLocalKey(weightNow.date).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" })}${
                  weightDelta === null || weightDelta === 0
                    ? ""
                    : ` · ${weightDelta > 0 ? "+" : "−"}${formatNumber(Math.abs(weightDelta))} kg`
                }`
              : "Todavía sin registrar"}
          </span>
          <form className="home__weight-form" onSubmit={saveWeight}>
            <input
              inputMode="decimal"
              aria-label="Peso actual en kilos"
              placeholder="Ej: 82,5"
              value={kgText}
              onChange={(e) => setKgText(e.target.value)}
            />
            <button type="submit" disabled={kgText.trim() === ""}>
              Guardar
            </button>
          </form>
          {kgError && (
            <span className="home__weight-error" role="alert">
              {kgError}
            </span>
          )}
        </section>
        )}
      </div>

      <div className="home__col">
        <h2 className="home__banner home__in" style={{ "--d": "0.2s" } as CSSProperties}>
          <span>
            Notificaciones <b>{notifications.length + fijos.length}</b>
          </span>
        </h2>
        <ul className="home__list">
          {fijos.map((f) => (
            <li key={f.id}>
              <button className="home__row" style={{ "--c": "var(--gold)" } as CSSProperties} onClick={() => onJump("finanzas")}>
                <span className="home__tag home__tag--today">PAGAR</span>
                <span className="home__row-title">{f.nombre}</span>
                <small>Gasto fijo</small>
              </button>
            </li>
          ))}
          {notifications.map((n, i) => (
            <li key={n.id}>
              <button
                ref={(el) => {
                  rowRefs.current[i] = el;
                }}
                className="home__row"
                style={{ "--c": colorHex(n.color), "--i": i } as CSSProperties}
                onClick={() => onJump(GO[n.kind])}
              >
                <span className={`home__tag home__tag--${n.kind}`}>
                  {TAG[n.kind]}
                  {n.time ? ` ${n.time}` : ""}
                </span>
                <span className="home__row-title">{n.title}</span>
                <small>{BOARD[n.board]}</small>
              </button>
            </li>
          ))}
          {notifications.length + fijos.length === 0 && (
            <li className="home__empty">Sin novedades. Nada en proceso ni agendado para hoy o mañana.</li>
          )}
        </ul>
      </div>

      <div className="home__col">
        <h2 className="home__banner home__in" style={{ "--d": "0.3s" } as CSSProperties}>
          <span>
            Pendientes <b>{pending.length}</b>
          </span>
        </h2>
        <ul className="home__list">
          {pending.map((a, i) => (
            <li key={a.id}>
              <button
                className="home__row home__row--pending"
                style={{ "--c": "var(--sky)", "--i": i } as CSSProperties}
                onClick={() => onJump("pendientes")}
              >
                <span className="home__row-title">{a.name}</span>
                <small>
                  {a.completions.length > 0
                    ? `Última vez ${formatElapsed(latestCompletion(a), now)}`
                    : "Todavía sin hacer"}
                </small>
              </button>
            </li>
          ))}
          {pending.length === 0 && <li className="home__empty">Todavía no cargaste actividades.</li>}
        </ul>
      </div>

      <div className="home__band" aria-hidden="true">
        <div className="home__track">
          <span>{MARQUEE}</span>
          <span>{MARQUEE}</span>
        </div>
      </div>
    </div>
  );
}
