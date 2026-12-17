import { useEffect, useRef } from "react";

interface StackEntry {
  id: number;
  handler: () => void;
}

const stack: StackEntry[] = [];
let nextId = 1;
let listening = false;

function onWindowKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  if (stack.length === 0) return;
  const top = stack[stack.length - 1];
  e.preventDefault();
  e.stopPropagation();
  top.handler();
}

function ensureListener() {
  if (listening) return;
  window.addEventListener("keydown", onWindowKeyDown, true);
  listening = true;
}

function maybeRemoveListener() {
  if (!listening || stack.length > 0) return;
  window.removeEventListener("keydown", onWindowKeyDown, true);
  listening = false;
}

/**
 * Maneja la tecla Escape como una pila LIFO: cierra solo el panel o modal superior.
 */
export function useEscapeStack(active: boolean, onEscape: () => void): void {
  const handlerRef = useRef(onEscape);
  handlerRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    const entry: StackEntry = { id: nextId++, handler: () => handlerRef.current() };
    stack.push(entry);
    ensureListener();
    return () => {
      const idx = stack.findIndex((item) => item.id === entry.id);
      if (idx >= 0) stack.splice(idx, 1);
      maybeRemoveListener();
    };
  }, [active]);
}
