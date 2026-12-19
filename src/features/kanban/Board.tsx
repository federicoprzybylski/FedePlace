import { Fragment, useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as RPointerEvent } from "react";
import { COLORS, STATUSES, colorHex } from "../../domain/card";
import type { BoardId, Card, Status } from "../../domain/card";
import { useBoard } from "./useBoard";
import { armHold, lockTouchScroll, TOUCH_SCROLL_PX } from "../../app/touchDrag";

interface Target {
  status: Status;
  index: number;
}
interface Drag {
  id: string;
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

/** Calcula en qué columna y posición caería la tarjeta según el puntero. */
function findTarget(x: number, y: number): Target | null {
  const col = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-col]");
  if (!col) return null;
  const slot = col.querySelector<HTMLElement>(".slot");
  const slotH = slot ? slot.offsetHeight + 10 : 0; // 10 = gap de la columna
  let index = 0;
  col.querySelectorAll<HTMLElement>("[data-card]").forEach((el) => {
    const r = el.getBoundingClientRect();
    const after = slot && slot.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING;
    if (r.top + r.height / 2 - (after ? slotH : 0) < y) index++;
  });
  return { status: col.dataset.col as Status, index };
}

interface CardProps {
  card: Card;
  floating?: boolean;
  onDown?: (e: RPointerEvent<HTMLElement>) => void;
  onColor?: (color: string) => void;
  onRemove?: () => void;
}

function CardView({ card, floating, onDown, onColor, onRemove }: CardProps) {
  const [picking, setPicking] = useState(false);
  return (
    <article
      className="card"
      data-card={card.id}
      style={{ "--c": colorHex(card.color) } as CSSProperties}
      onPointerDown={onDown}
    >
      {!floating && (
        <button className="card__x" aria-label="Eliminar tarjeta" onClick={onRemove}>
          ×
        </button>
      )}
      <p className="card__title">{card.title}</p>
      <footer className="card__foot">
        {picking ? (
          <div className="swatches">
            {COLORS.map((c) => (
              <button
                key={c.id}
                className={`dot${c.id === card.color ? " is-on" : ""}`}
                style={{ "--c": c.hex } as CSSProperties}
                aria-label={c.name}
                onClick={() => {
                  onColor?.(c.id);
                  setPicking(false);
                }}
              />
            ))}
          </div>
        ) : (
          <button className="dot" aria-label="Cambiar color" onClick={() => setPicking(true)} />
        )}
      </footer>
    </article>
  );
}

function Adder({ onAdd }: { onAdd: (title: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const close = (save: boolean) => {
    if (save && text.trim()) onAdd(text.trim());
    setText("");
    setOpen(false);
  };
  if (!open)
    return (
      <button className="add" onClick={() => setOpen(true)}>
        + Nueva tarjeta
      </button>
    );
  return (
    <input
      className="add-input"
      autoFocus
      maxLength={80}
      value={text}
      placeholder="Título y Enter"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => close(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter") close(true);
        if (e.key === "Escape") close(false);
      }}
    />
  );
}

export default function Board({
  board,
  title,
  onBack,
}: {
  board: BoardId;
  title: string;
  onBack: () => void;
}) {
  const { cards, add, remove, setColor, move } = useBoard(board);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const setD = (d: Drag | null) => {
    dragRef.current = d;
    setDrag(d);
  };
  const dragId = drag?.id;

  useEffect(() => {
    if (!dragId) return;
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
    const onUp = () => {
      const d = dragRef.current;
      setD(null);
      if (d?.active && d.target) move(d.id, d.target.status, d.target.index);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setD(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    const unlock = lockTouchScroll(() => dragRef.current?.active === true);
    return () => {
      unlock();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
    };
  }, [dragId, move]);

  const startDrag = (e: RPointerEvent<HTMLElement>, card: Card) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const r = e.currentTarget.getBoundingClientRect();
    const touch = e.pointerType === "touch";
    if (touch) {
      armHold(() => {
        const d = dragRef.current;
        if (d && d.id === card.id && !d.active) setD({ ...d, hold: true });
      });
    }
    setD({
      id: card.id, touch, hold: !touch, active: false, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY,
      ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, target: null,
    });
  };

  const dragging = drag?.active ? cards.find((c) => c.id === drag.id) : undefined;

  return (
    <div className={`board board--${board}`}>
      <header className="board__head">
        <button className="back" onClick={onBack}>
          ◀ Volver
        </button>
        <h1 className="board__title">{title}</h1>
      </header>
      <div className="cols">
        {STATUSES.map((s) => {
          const list = cards.filter((c) => c.status === s.id && c.id !== dragging?.id);
          const over = drag?.active && drag.target?.status === s.id;
          const slotAt = over ? drag!.target!.index : -1;
          return (
            <section key={s.id} className={`col col--${s.id}${over ? " is-over" : ""}`} data-col={s.id}>
              <header className="col__head">
                <h2>{s.label}</h2>
                <span>{cards.filter((c) => c.status === s.id).length}</span>
              </header>
              <div className="col__body">
                {list.map((c, i) => (
                  <Fragment key={c.id}>
                    {i === slotAt && <div className="slot" />}
                    <CardView
                      card={c}
                      onDown={(e) => startDrag(e, c)}
                      onColor={(color) => setColor(c.id, color)}
                      onRemove={() => remove(c.id)}
                    />
                  </Fragment>
                ))}
                {slotAt >= list.length && <div className="slot" />}
                <Adder onAdd={(t) => add(t, s.id)} />
              </div>
            </section>
          );
        })}
      </div>
      {dragging && drag && (
        <div className="float" style={{ left: drag.x - drag.ox, top: drag.y - drag.oy, width: drag.w }}>
          <CardView card={dragging} floating />
        </div>
      )}
    </div>
  );
}
