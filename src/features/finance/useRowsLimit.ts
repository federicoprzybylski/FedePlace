import { useLayoutEffect, useRef } from "react";

/**
 * Limita una lista a la altura de sus primeras `rows` filas y deja el resto con scroll
 * vertical interno. Mide las filas reales, así sirve aunque una fila ocupe dos renglones
 * (pantalla angosta, descripciones largas). Con `rows` o menos, la lista no tiene límite.
 */
export function useRowsLimit<T extends HTMLElement>(rows: number, count: number) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => {
      if (el.children.length <= rows) {
        el.style.maxHeight = "";
        return;
      }
      const last = el.children[rows - 1] as HTMLElement;
      const bottom = last.getBoundingClientRect().bottom - el.getBoundingClientRect().top + el.scrollTop;
      el.style.maxHeight = `${Math.ceil(bottom)}px`;
    };
    apply();
    window.addEventListener("resize", apply);
    return () => window.removeEventListener("resize", apply);
  }, [rows, count]);
  return ref;
}
