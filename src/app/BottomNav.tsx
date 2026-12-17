import type { CSSProperties } from "react";
import { TABS } from "./tabs";

interface Props {
  active: number;
  onSelect: (index: number) => void;
}

export default function BottomNav({ active, onSelect }: Props) {
  const style = { "--i": active, "--n": TABS.length } as CSSProperties;

  return (
    <nav className="nav" style={style} aria-label="Secciones">
      {/* Un único bloque que se desliza hasta la pestaña activa */}
      <div className="nav__cursor" aria-hidden="true" />
      {TABS.map((tab, i) => (
        <button
          key={tab.id}
          type="button"
          className={`nav__item${i === active ? " is-active" : ""}`}
          aria-current={i === active ? "page" : undefined}
          onClick={() => onSelect(i)}
        >
          <span className="nav__text">{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
