import { useCallback } from "react";
import type { PointerEvent as RPointerEvent } from "react";
import { HOURS, WEEKDAYS, toKey } from "../../domain/calendar";
import { Chip } from "./Chip";
import type { Target } from "./CalendarFeature";
import type { CalCard } from "./useCalendarCards";

// Recuerda hasta dónde se desplazó al cambiar de semana o de pestaña.
let rememberedScroll: number | null = null;

interface Props {
  className: string;
  days: Date[];
  byDay: Map<string, CalCard[]>;
  pendingByDay: Map<string, number>;
  over: Target | null;
  onDown: (e: RPointerEvent<HTMLElement>, card: CalCard) => void;
  onClear: (card: CalCard) => void;
}

export default function WeekView({ className, days, byDay, pendingByDay, over, onDown, onClear }: Props) {
  const now = new Date();
  const todayKey = toKey(now);
  const nowTime = HOURS[now.getHours()];

  // La primera vez arranca mostrando las 08:00.
  const scrollRef = useCallback((box: HTMLDivElement | null) => {
    if (!box) return;
    const row = box.querySelector<HTMLElement>('[data-row="08:00"]')!;
    const head = box.querySelector<HTMLElement>("[data-sticky]")!;
    box.scrollTop = rememberedScroll ?? row.offsetTop - head.offsetHeight;
  }, []);

  // time "" = fila "Sin hora"
  const cell = (d: Date, time: string) => {
    const k = toKey(d);
    const isOver = over?.date === k && over.time === (time || null);
    const isNow = k === todayKey && time === nowTime;
    return (
      <div
        key={k}
        data-day={k}
        data-time={time}
        className={`slot-h${k === todayKey ? " is-today" : ""}${isNow ? " is-now" : ""}${isOver ? " is-over" : ""}`}
      >
        {(byDay.get(k) ?? [])
          .filter((c) => (c.dueTime ?? "") === time)
          .map((c) => (
            <Chip key={c.key} card={c} onDown={(e) => onDown(e, c)} onClear={() => onClear(c)} />
          ))}
      </div>
    );
  };

  return (
    <div
      ref={scrollRef}
      data-scroll
      className={`week ${className}`}
      onScroll={(e) => (rememberedScroll = e.currentTarget.scrollTop)}
    >
      <div className="week__head" data-sticky>
        <div className="week__row">
          <span />
          {days.map((d, i) => (
            <span key={toKey(d)} className={`week__dow${toKey(d) === todayKey ? " is-today" : ""}`}>
              {WEEKDAYS[i]} {d.getDate()}
              {(pendingByDay.get(toKey(d)) ?? 0) > 0 && (
                <span className="week__pending" title="Actividades cumplidas">
                  {pendingByDay.get(toKey(d))}
                </span>
              )}
            </span>
          ))}
        </div>
        <div className="week__row week__row--allday">
          <span className="week__hour">Sin hora</span>
          {days.map((d) => cell(d, ""))}
        </div>
      </div>
      {HOURS.map((h) => (
        <div key={h} className="week__row" data-row={h}>
          <span className="week__hour">{h}</span>
          {days.map((d) => cell(d, h))}
        </div>
      ))}
    </div>
  );
}
