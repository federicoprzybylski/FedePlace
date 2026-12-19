import { useState } from "react";
import type { CSSProperties } from "react";
import { STATUSES, colorHex } from "../../domain/card";
import type { BoardId } from "../../domain/card";
import { MONTHS, WEEKDAYS, monthGrid, toKey } from "../../domain/calendar";
import { useCalendarCards } from "./useCalendarCards";
import type { CalCard } from "./useCalendarCards";
import "./calendar.mobile.css";

/**
 * Calendario para celular. Es una versión aparte de CalendarFeature (la de PC no se toca):
 * grilla compacta del mes con puntitos de color + lista de tarjetas del día elegido.
 * Sin arrastrar: la fecha se cambia con el selector de fecha del teléfono.
 */

const BOARD_LABEL: Record<BoardId, string> = { kanban: "Kanban", backlog: "Backlog" };
const STATUS_LABEL: Record<string, string> = Object.fromEntries(STATUSES.map((s) => [s.id, s.label]));
const STATUS_ORDER: Record<string, number> = Object.fromEntries(STATUSES.map((s, i) => [s.id, i]));
const DAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

// Recuerda el mes y el día aunque el panel se desmonte al cambiar de pestaña.
let remembered = { anchor: new Date(), sel: toKey(new Date()) };

const parseKey = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const where = (c: CalCard) => `${BOARD_LABEL[c.board]} · ${STATUS_LABEL[c.status]}`;

export default function CalendarMobile() {
  const { cards, setDue } = useCalendarCards();
  const [anchor, setAnchor] = useState<Date>(remembered.anchor);
  const [sel, setSel] = useState<string>(remembered.sel);
  const [picking, setPicking] = useState(false);

  const go = (nextAnchor: Date, nextSel: string) => {
    remembered = { anchor: nextAnchor, sel: nextSel };
    setAnchor(nextAnchor);
    setSel(nextSel);
  };
  const firstOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
  const stepMonth = (n: number) => {
    const a = new Date(anchor.getFullYear(), anchor.getMonth() + n, 1);
    go(a, toKey(a));
  };
  const today = () => {
    const t = new Date();
    go(firstOf(t), toKey(t));
  };
  const pick = (d: Date) => go(firstOf(d), toKey(d));

  const byDay = new Map<string, CalCard[]>();
  for (const c of cards) {
    if (!c.dueDate) continue;
    const list = byDay.get(c.dueDate);
    if (list) list.push(c);
    else byDay.set(c.dueDate, [c]);
  }
  for (const list of byDay.values()) list.sort((a, b) => (a.dueTime ?? "").localeCompare(b.dueTime ?? ""));
  const unscheduled = cards
    .filter((c) => !c.dueDate)
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);

  const days = monthGrid(anchor.getFullYear(), anchor.getMonth());
  const todayKey = toKey(new Date());
  const selDate = parseKey(sel);
  const dayItems = byDay.get(sel) ?? [];

  return (
    <div className="cm">
      <header className="cm__head">
        <h1 className="cm__title">
          {MONTHS[anchor.getMonth()]} {anchor.getFullYear()}
        </h1>
        <div className="cm__nav">
          <button className="cm__tbtn" aria-label="Mes anterior" onClick={() => stepMonth(-1)}>◀</button>
          <button className="cm__tbtn" onClick={today}>Hoy</button>
          <button className="cm__tbtn" aria-label="Mes siguiente" onClick={() => stepMonth(1)}>▶</button>
        </div>
      </header>

      <div className="cm__dow" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>

      <div className="cm__grid">
        {days.map((d) => {
          const k = toKey(d);
          const items = byDay.get(k) ?? [];
          const out = d.getMonth() !== anchor.getMonth();
          const cls = `cm__day${k === todayKey ? " is-today" : ""}${k === sel ? " is-sel" : ""}${out ? " is-out" : ""}`;
          return (
            <button
              key={k}
              className={cls}
              aria-label={`${d.getDate()} de ${MONTHS[d.getMonth()]}${items.length ? `, ${items.length} tarjeta${items.length === 1 ? "" : "s"}` : ""}`}
              aria-pressed={k === sel}
              onClick={() => pick(d)}
            >
              <span className="cm__num">{d.getDate()}</span>
              <span className="cm__dots">
                {items.slice(0, 3).map((c) => (
                  <i key={c.key} style={{ "--c": colorHex(c.color) } as CSSProperties} />
                ))}
                {items.length > 3 && <b>+{items.length - 3}</b>}
              </span>
            </button>
          );
        })}
      </div>

      <section className="cm__agenda">
        <header className="cm__ahead">
          <h2>
            {DAY_NAMES[selDate.getDay()]} {selDate.getDate()} de {MONTHS[selDate.getMonth()].toLowerCase()}
          </h2>
          <button className="cm__add" onClick={() => setPicking(true)}>
            + Agregar
          </button>
        </header>

        <ul className="cm__list">
          {dayItems.map((c) => (
            <li key={c.key} className={`cm__card cm__card--${c.status}`} style={{ "--c": colorHex(c.color) } as CSSProperties}>
              <div className="cm__cardmain">
                <strong>{c.title}</strong>
                <span>
                  {c.dueTime ? `${c.dueTime} · ` : ""}
                  {where(c)}
                </span>
              </div>
              <div className="cm__actions">
                <label className="cm__btn">
                  Mover
                  <input
                    type="date"
                    value={c.dueDate ?? ""}
                    aria-label={`Cambiar la fecha de ${c.title}`}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      setDue(c.board, c.id, e.target.value);
                      pick(parseKey(e.target.value));
                    }}
                  />
                </label>
                <button className="cm__btn cm__btn--x" onClick={() => setDue(c.board, c.id, null)}>
                  Quitar
                </button>
              </div>
            </li>
          ))}
          {dayItems.length === 0 && <li className="cm__empty">Nada para este día.</li>}
        </ul>
      </section>

      {picking && (
        <div className="cm__veil" onClick={(e) => e.target === e.currentTarget && setPicking(false)}>
          <div className="cm__sheet" role="dialog" aria-modal="true" aria-label="Agregar tarjeta al día">
            <header className="cm__shead">
              <h2>Sin fecha</h2>
              <button className="cm__tbtn" onClick={() => setPicking(false)}>Cerrar</button>
            </header>
            <ul className="cm__list">
              {unscheduled.map((c) => (
                <li key={c.key}>
                  <button
                    className="cm__pick"
                    style={{ "--c": colorHex(c.color) } as CSSProperties}
                    onClick={() => {
                      setDue(c.board, c.id, sel);
                      setPicking(false);
                    }}
                  >
                    <strong>{c.title}</strong>
                    <span>{where(c)}</span>
                  </button>
                </li>
              ))}
              {unscheduled.length === 0 && (
                <li className="cm__empty">
                  {cards.length === 0 ? "No hay tarjetas. Creá algunas en Kanban o Backlog." : "Todas las tarjetas tienen fecha."}
                </li>
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
