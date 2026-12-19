import { useEffect, useRef, useState } from "react";
import type { PointerEvent as RPointerEvent } from "react";
import { STATUSES } from "../../domain/card";
import type { BoardId } from "../../domain/card";
import { MONTHS, WEEKDAYS, addDays, monthGrid, toKey, weekDays } from "../../domain/calendar";
import { useCalendarCards } from "./useCalendarCards";
import type { CalCard } from "./useCalendarCards";
import { Chip } from "./Chip";
import WeekView from "./WeekView";
import "./calendar.css";
import { armHold, lockTouchScroll, TOUCH_SCROLL_PX } from "../../app/touchDrag";
import { pendingRepository } from "../../data/repositories/pendingRepository";
import type { PendingActivity } from "../../domain/pending";

type Mode = "month" | "week";
/** date null = panel "Sin fecha" */
export interface Target {
  date: string | null;
  time?: string | null;
}
interface Drag {
  key: string;
  active: boolean;
  sx: number;
  sy: number;
  x: number;
  y: number;
  ox: number;
  oy: number;
  w: number;
  touch: boolean;
  hold: boolean;
  target: Target | null;
}

const STATUS_ORDER: Record<string, number> = Object.fromEntries(STATUSES.map((s, i) => [s.id, i]));

// Recuerda la vista aunque el panel se desmonte durante la transición de pestañas.
let remembered: { mode: Mode; anchor: Date } = { mode: "month", anchor: new Date() };

function findTarget(x: number, y: number): Target | null {
  const el = document.elementFromPoint(x, y);
  const slot = el?.closest<HTMLElement>("[data-day]");
  if (slot) {
    const { day, time } = slot.dataset;
    // Sin data-time (vista Mes) se conserva la hora; data-time="" la quita.
    return { date: day!, time: time === undefined ? undefined : time || null };
  }
  return el?.closest("[data-unscheduled]") ? { date: null } : null;
}

/** Desplaza la semana cuando se arrastra cerca del borde superior o inferior. */
function autoScroll(x: number, y: number) {
  const box = document.querySelector<HTMLElement>("[data-scroll]");
  if (!box) return;
  const r = box.getBoundingClientRect();
  const top = box.querySelector("[data-sticky]")!.getBoundingClientRect().bottom;
  if (x < r.left || x > r.right) return;
  if (y > top && y < top + 40) box.scrollTop -= 7;
  else if (y > r.bottom - 40 && y < r.bottom + 40) box.scrollTop += 7;
}

function weekTitle(days: Date[]) {
  const a = days[0];
  const b = days[6];
  const short = (d: Date) => MONTHS[d.getMonth()].slice(0, 3);
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`
    : `${a.getDate()} ${short(a)} – ${b.getDate()} ${short(b)} ${b.getFullYear()}`;
}

export default function CalendarFeature() {
  const { cards, setDue } = useCalendarCards();
  const [pendingActivities, setPendingActivities] = useState<PendingActivity[]>(() => pendingRepository.load());
  useEffect(() => pendingRepository.subscribe(setPendingActivities), []);
  const [mode, setMode] = useState<Mode>(remembered.mode);
  const [anchor, setAnchor] = useState<Date>(remembered.anchor);
  const [navDir, setNavDir] = useState<1 | -1 | 0>(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const setD = (d: Drag | null) => {
    dragRef.current = d;
    setDrag(d);
  };
  const dragKey = drag?.key;

  const view = (m: Mode, a: Date, dir: 1 | -1 | 0) => {
    remembered = { mode: m, anchor: a };
    setMode(m);
    setAnchor(a);
    setNavDir(dir);
  };
  const step = (d: 1 | -1) =>
    view(mode, mode === "month" ? new Date(anchor.getFullYear(), anchor.getMonth() + d, 1) : addDays(anchor, 7 * d), d);
  const switchMode = (m: Mode) => {
    if (m === mode) return;
    const t = new Date();
    const inThisMonth = anchor.getMonth() === t.getMonth() && anchor.getFullYear() === t.getFullYear();
    view(m, m === "week" && inThisMonth ? t : anchor, 0);
  };

  useEffect(() => {
    if (!dragKey) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dist = Math.hypot(e.clientX - d.sx, e.clientY - d.sy);
      if (d.touch && !d.hold && !d.active) {
        if (dist > TOUCH_SCROLL_PX) setD(null); // el dedo se movió antes: es scroll
        return;
      }
      const active = d.active || dist > 6;
      if (active) setD({ ...d, active, x: e.clientX, y: e.clientY, target: findTarget(e.clientX, e.clientY) });
    };
    // Cada cuadro: auto-scroll y recálculo del destino (también si se usa la rueda).
    let frame = requestAnimationFrame(function tick() {
      frame = requestAnimationFrame(tick);
      const d = dragRef.current;
      if (!d?.active) return;
      autoScroll(d.x, d.y);
      const target = findTarget(d.x, d.y);
      if (target?.date !== d.target?.date || target?.time !== d.target?.time) setD({ ...d, target });
    });
    const onUp = () => {
      const d = dragRef.current;
      setD(null);
      if (!d?.active || !d.target) return;
      const [board, id] = d.key.split(":") as [BoardId, string];
      setDue(board, id, d.target.date, d.target.time);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setD(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    const unlock = lockTouchScroll(() => dragRef.current?.active === true);
    return () => {
      unlock();
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
    };
  }, [dragKey, setDue]);

  const startDrag = (e: RPointerEvent<HTMLElement>, c: CalCard) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const r = e.currentTarget.getBoundingClientRect();
    const touch = e.pointerType === "touch";
    if (touch) {
      armHold(() => {
        const d = dragRef.current;
        if (d && d.key === c.key && !d.active) setD({ ...d, hold: true });
      });
    }
    setD({
      key: c.key, touch, hold: !touch, active: false, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY,
      ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, target: null,
    });
  };

  const dragging = drag?.active ? cards.find((c) => c.key === drag.key) : undefined;
  const over = drag?.active ? drag.target : null;
  const visible = cards.filter((c) => c.key !== dragging?.key);
  const unscheduled = visible
    .filter((c) => !c.dueDate)
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  const byDay = new Map<string, CalCard[]>();
  for (const c of visible) {
    if (!c.dueDate) continue;
    const list = byDay.get(c.dueDate);
    if (list) list.push(c);
    else byDay.set(c.dueDate, [c]);
  }
  for (const list of byDay.values()) list.sort((a, b) => (a.dueTime ?? "").localeCompare(b.dueTime ?? ""));

  const pendingByDay = new Map<string, number>();
  for (const activity of pendingActivities) {
    const dates = new Set(activity.completions.map((date) => date.slice(0, 10)));
    for (const key of dates) pendingByDay.set(key, (pendingByDay.get(key) ?? 0) + 1);
  }

  const days = mode === "month" ? monthGrid(anchor.getFullYear(), anchor.getMonth()) : weekDays(anchor);
  const title = mode === "month" ? `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}` : weekTitle(days);
  const todayKey = toKey(new Date());
  const slide = navDir > 0 ? "slide-r" : navDir < 0 ? "slide-l" : "slide-0";

  return (
    <div className="cal">
      <aside className={`cal__side${over?.date === null ? " is-over" : ""}`} data-unscheduled>
        <h2>Sin fecha</h2>
        <div className="cal__list">
          {unscheduled.map((c) => (
            <Chip key={c.key} card={c} meta onDown={(e) => startDrag(e, c)} />
          ))}
          {unscheduled.length === 0 && (
            <p className="cal__empty">
              {cards.length === 0 ? "No hay tarjetas. Creá algunas en Kanban o Backlog." : "Todas las tarjetas tienen fecha."}
            </p>
          )}
        </div>
        <p className="cal__tip">Arrastrá una tarjeta a un día (en Semana, también a una hora). Soltala acá para quitarle la fecha.</p>
      </aside>

      <section className={`cal__main${mode === "week" ? " cal__main--week" : ""}`}>
        <header className="cal__head">
          <h1 className="cal__title">{title}</h1>
          <button className="tbtn" aria-label="Anterior" onClick={() => step(-1)}>◀</button>
          <button className="tbtn" onClick={() => view(mode, new Date(), 0)}>Hoy</button>
          <button className="tbtn" aria-label="Siguiente" onClick={() => step(1)}>▶</button>
          <div className="cal__modes">
            <button className={`tbtn${mode === "month" ? " is-on" : ""}`} onClick={() => switchMode("month")}>Mes</button>
            <button className={`tbtn${mode === "week" ? " is-on" : ""}`} onClick={() => switchMode("week")}>Semana</button>
          </div>
        </header>

        {mode === "week" ? (
          <WeekView
            key={toKey(days[0])}
            className={slide}
            days={days}
            byDay={byDay}
            pendingByDay={pendingByDay}
            over={over}
            onDown={startDrag}
            onClear={(c) => setDue(c.board, c.id, null)}
          />
        ) : (
          <>
            <div className="cal__dow">
              {WEEKDAYS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>

            <div key={`${mode}-${toKey(days[0])}`} className={`cal__grid cal__grid--month ${slide}`}>
              {days.map((d) => {
                const k = toKey(d);
                const items = byDay.get(k) ?? [];
                const pendingCount = pendingByDay.get(k) ?? 0;
                const out = d.getMonth() !== anchor.getMonth();
                return (
                  <div
                    key={k}
                    data-day={k}
                    className={`day${k === todayKey ? " is-today" : ""}${out ? " is-out" : ""}${over?.date === k ? " is-over" : ""}`}
                  >
                    <span className="day__num">{d.getDate()}</span>
                    {pendingCount > 0 && (
                      <span
                        className="day__pending"
                        title={`${pendingCount} actividad${pendingCount === 1 ? "" : "es"} cumplida${pendingCount === 1 ? "" : "s"}`}
                        aria-label={`${pendingCount} actividad${pendingCount === 1 ? "" : "es"} cumplida${pendingCount === 1 ? "" : "s"}`}
                      >
                        {pendingCount}
                      </span>
                    )}
                    <div className="day__list">
                      {items.slice(0, 3).map((c) => (
                        <Chip
                          key={c.key}
                          card={c}
                          time
                          onDown={(e) => startDrag(e, c)}
                          onClear={() => setDue(c.board, c.id, null)}
                        />
                      ))}
                      {items.length > 3 && (
                        <button className="day__more" onClick={() => view("week", d, 0)}>
                          +{items.length - 3} más
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {dragging && drag && (
        <div className="cal-float" style={{ left: drag.x - drag.ox, top: drag.y - drag.oy, width: drag.w }}>
          <Chip card={dragging} meta floating />
        </div>
      )}
    </div>
  );
}
