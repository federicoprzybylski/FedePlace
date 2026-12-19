import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { TABS } from "./tabs";

interface Props {
  active: number;
  onSelect: (index: number) => void;
}

export default function BottomNav({ active, onSelect }: Props) {
  const style = { "--i": active, "--n": TABS.length } as CSSProperties;
  const navRef = useRef<HTMLElement>(null);

  // En pantallas angostas la barra se desplaza: mantener la pestaña activa a la vista.
  useEffect(() => {
    const nav = navRef.current;
    const btn = nav?.querySelectorAll<HTMLElement>(".nav__item")[active];
    if (!nav || !btn || nav.scrollWidth <= nav.clientWidth) return;
    const left = btn.offsetLeft - (nav.clientWidth - btn.offsetWidth) / 2;
    nav.scrollTo({ left, behavior: "smooth" });
  }, [active]);

  return (
    <nav ref={navRef} className="nav" style={style} aria-label="Secciones">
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
