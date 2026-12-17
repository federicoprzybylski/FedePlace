import { useState } from "react";
import type { BoardId } from "../../domain/card";
import { cardRepository } from "../../data/repositories/cardRepository";
import Board from "./Board";
import "./kanban.css";

// Recuerda la elección aunque el panel se desmonte durante la transición de pestañas.
let remembered: BoardId | null = null;

const OPTIONS: { id: BoardId; title: string; desc: string }[] = [
  { id: "kanban", title: "Kanban", desc: "Lo que estás haciendo ahora." },
  { id: "backlog", title: "Backlog", desc: "Lo que viene después." },
];

export default function KanbanFeature() {
  const [board, setBoard] = useState<BoardId | null>(remembered);
  const choose = (b: BoardId | null) => {
    remembered = b;
    setBoard(b);
  };

  if (board) {
    const title = OPTIONS.find((o) => o.id === board)!.title;
    return <Board key={board} board={board} title={title} onBack={() => choose(null)} />;
  }

  return (
    <div className="pick">
      {OPTIONS.map((o) => {
        const n = cardRepository.load(o.id).length;
        return (
          <button
            key={o.id}
            type="button"
            className={`pick__half pick__half--${o.id}`}
            onClick={() => choose(o.id)}
          >
            <span className="pick__title">{o.title}</span>
            <span className="pick__desc">{o.desc}</span>
            <span className="pick__count">{n === 1 ? "1 tarjeta" : `${n} tarjetas`}</span>
          </button>
        );
      })}
    </div>
  );
}
