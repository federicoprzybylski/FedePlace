import { useCallback, useEffect, useRef, useState } from "react";
import BottomNav from "./BottomNav";
import { TABS } from "./tabs";
import { HomeFeature } from "../features/home";
import { FinanceFeature } from "../features/finance";
import { KanbanFeature } from "../features/kanban";
import { IdeasFeature } from "../features/ideas";
import { MapFeature } from "../features/map";
import { CalendarFeature } from "../features/calendar";
import { ItemsFeature } from "../features/items";
import { PendingFeature } from "../features/pending";
import { WardrobeFeature } from "../features/wardrobe";
import { GymFeature } from "../features/gym";
import { SyncChip } from "../features/sync";
import BalanceFeature from "../features/balance/BalanceFeature";
import { ES_CANDE } from "./variant";
import "./App.css";
import "./theme.css";
import "./mobile.css";

const SLIDE_MS = 480;

function Panel({
  index,
  className,
  onJump,
}: {
  index: number;
  className: string;
  onJump: (tabId: string) => void;
}) {
  const tab = TABS[index];
  const hidden = className.includes("exit");

  if (
    tab.id === "inicio" ||
    tab.id === "finanzas" ||
    tab.id === "ideas" ||
    tab.id === "kanban" ||
    tab.id === "mapa" ||
    tab.id === "calendario" ||
    tab.id === "pendientes" ||
    tab.id === "ropa" ||
    tab.id === "gimnasio" ||
    tab.id === "items"
  ) {
    return (
      <section className={`panel panel--full ${className}`} aria-hidden={hidden}>
        <span className="panel__ghost" aria-hidden="true">
          {tab.label}
        </span>
        {tab.id === "inicio" && <HomeFeature onJump={onJump} exiting={hidden} />}
        {tab.id === "finanzas" && ES_CANDE && <BalanceFeature />}
        {tab.id === "finanzas" && !ES_CANDE && (
          <FinanceFeature
            onJumpToCalendar={() => onJump("calendario")}
            onJumpToKanban={() => onJump("kanban")}
          />
        )}
        {tab.id === "ideas" && <IdeasFeature />}
        {tab.id === "kanban" && <KanbanFeature />}
        {tab.id === "mapa" && (
          <MapFeature exiting={hidden} onOpenItemsTab={() => onJump("items")} />
        )}
        {tab.id === "items" && (
          <ItemsFeature onJumpToMap={() => onJump("mapa")} />
        )}
        {tab.id === "calendario" && <CalendarFeature />}
        {tab.id === "pendientes" && <PendingFeature />}
        {tab.id === "ropa" && <WardrobeFeature />}
        {tab.id === "gimnasio" && <GymFeature />}
      </section>
    );
  }

  return (
    <section className={`panel ${className}`} aria-hidden={hidden}>
      <span className="panel__ghost" aria-hidden="true">
        {tab.label}
      </span>
      <h1 className="panel__title">{tab.label}</h1>
      <p className="panel__hint">{tab.hint}</p>
      <p className="panel__soon">Todavía vacío. Próxima función a programar.</p>
    </section>
  );
}

export default function App() {
  const [active, setActive] = useState(() => TABS.findIndex((tab) => tab.id === "inicio"));
  const [leaving, setLeaving] = useState<number | null>(null);
  const [dir, setDir] = useState<1 | -1>(1);
  const activeRef = useRef(active);
  const timer = useRef<number | undefined>(undefined);

  const go = useCallback((next: number, direction?: 1 | -1) => {
    const from = activeRef.current;
    if (next === from || next >= TABS.length) return;
    activeRef.current = next;
    setDir(direction ?? (next > from ? 1 : -1));
    setLeaving(from);
    setActive(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setLeaving(null), SLIDE_MS);
  }, []);

  const jumpToTabId = useCallback(
    (tabId: string) => {
      const idx = TABS.findIndex((t) => t.id === tabId);
      if (idx >= 0) go(idx);
    },
    [go]
  );

  useEffect(() => {
    const step = (d: 1 | -1) => go((activeRef.current + d + TABS.length) % TABS.length, d);
    const onKey = (e: KeyboardEvent) => {
      // No robar teclas mientras se escribe o selecciona en formularios
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, [contenteditable="true"], [role="combobox"], [role="listbox"]'
        )
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      if (k === "arrowright" || k === "e") step(1);
      else if (k === "arrowleft" || k === "q") step(-1);
      else if (/^[0-9]$/.test(k)) go(k === "0" ? 9 : Number(k) - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(timer.current);
    };
  }, [go]);

  const side = dir > 0 ? "right" : "left";
  const away = dir > 0 ? "left" : "right";

  return (
    <div className="app">
      <div className="app__bg" aria-hidden="true" />
      <main className="stage">
        {leaving !== null && (
          <Panel
            key={`out-${leaving}`}
            index={leaving}
            className={`exit to-${away}`}
            onJump={jumpToTabId}
          />
        )}
        <Panel
          key={`in-${active}`}
          index={active}
          className={`enter from-${side}`}
          onJump={jumpToTabId}
        />
        {leaving !== null && <div key={`wipe-${active}`} className={`wipe from-${side}`} />}
      </main>
      <div className="hud">
        <SyncChip />
        <p className="keys" aria-hidden="true">
          Q / E para cambiar &nbsp; 1-0 para saltar
        </p>
      </div>
      <BottomNav active={active} onSelect={(i) => go(i)} />
    </div>
  );
}
