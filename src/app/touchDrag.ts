/**
 * Ayudas para arrastrar tarjetas con el dedo.
 * Con mouse el arrastre arranca al mover; con el dedo arranca tras mantener presionado
 * un instante (así deslizar el dedo sigue siendo scroll normal).
 */
export const TOUCH_HOLD_MS = 320;
/** Si el dedo se mueve más que esto antes de que termine la espera, es un scroll. */
export const TOUCH_SCROLL_PX = 10;

let holdTimer: number | undefined;

/** Llama a `onHold` tras la espera. Solo hay un arrastre a la vez, así que alcanza un timer. */
export function armHold(onHold: () => void): void {
  window.clearTimeout(holdTimer);
  holdTimer = window.setTimeout(() => {
    onHold();
    try {
      navigator.vibrate?.(15);
    } catch {
      /* sin vibración: no pasa nada */
    }
  }, TOUCH_HOLD_MS);
}

/** Mientras `isActive()` sea true, el dedo no scrollea la página. Devuelve la función de limpieza. */
export function lockTouchScroll(isActive: () => boolean): () => void {
  const block = (e: TouchEvent) => {
    if (isActive() && e.cancelable) e.preventDefault();
  };
  window.addEventListener("touchmove", block, { passive: false });
  return () => window.removeEventListener("touchmove", block);
}
