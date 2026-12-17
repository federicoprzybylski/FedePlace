import type { CSSProperties, PointerEvent as RPointerEvent } from "react";
import { STATUSES, colorHex } from "../../domain/card";
import type { BoardId } from "../../domain/card";
import type { CalCard } from "./useCalendarCards";

const BOARD_LABEL: Record<BoardId, string> = { kanban: "Kanban", backlog: "Backlog" };
const STATUS_LABEL: Record<string, string> = Object.fromEntries(STATUSES.map((s) => [s.id, s.label]));

interface ChipProps {
  card: CalCard;
  meta?: boolean;
  time?: boolean;
  floating?: boolean;
  onDown?: (e: RPointerEvent<HTMLElement>) => void;
  onClear?: () => void;
}

export function Chip({ card, meta, time, floating, onDown, onClear }: ChipProps) {
  const where = `${BOARD_LABEL[card.board]} / ${STATUS_LABEL[card.status]}`;
  return (
    <div
      className={`chip chip--${card.status}`}
      style={{ "--c": colorHex(card.color) } as CSSProperties}
      title={`${card.title} (${where})`}
      onPointerDown={onDown}
    >
      <span className="chip__title">
        {time && card.dueTime ? `${card.dueTime} ` : ""}
        {card.title}
      </span>
      {meta && <span className="chip__meta">{where}</span>}
      {onClear && !floating && (
        <button className="chip__x" aria-label="Quitar fecha" onClick={onClear}>
          ×
        </button>
      )}
    </div>
  );
}
