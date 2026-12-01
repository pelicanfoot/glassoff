/**
 * Sensación de app nativa: respuesta al tocar, vibración sutil e indicadores que se deslizan.
 */
import { useLayoutEffect, useRef, useState } from 'react';

/**
 * iOS solo aplica el estado :active (la respuesta visual al pulsar) si la página escucha toques.
 * Sin esto, en el iPhone los botones no reaccionan hasta soltar el dedo.
 */
export function activarPulsacion(): void {
  document.addEventListener('touchstart', () => {}, { passive: true });
}

/**
 * Vibración breve al elegir algo (pestaña, favorito, nivel). Debe llamarse dentro de un toque.
 * · Android: Vibration API.
 * · iPhone (iOS 18 o posterior): Safari no tiene API de vibración, pero el interruptor nativo
 *   (<input type="checkbox" switch>) vibra al cambiar; se pulsa uno invisible. En versiones
 *   anteriores no hace nada.
 */
export function vibrar(): void {
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(8);
      return;
    }
    const etiqueta = document.createElement('label');
    etiqueta.setAttribute('aria-hidden', 'true');
    etiqueta.style.display = 'none';
    const interruptor = document.createElement('input');
    interruptor.type = 'checkbox';
    interruptor.setAttribute('switch', '');
    interruptor.tabIndex = -1;
    etiqueta.appendChild(interruptor);
    document.head.appendChild(etiqueta);
    etiqueta.click();
    etiqueta.remove();
  } catch {
    /* sin vibración: no pasa nada */
  }
}

export interface PosicionIndicador {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Posición de la opción activa dentro de un grupo (pestañas, segmentos, lista de opciones), para
 * mover hasta ella una "lente" de cristal en lugar de hacerla saltar. Las opciones se marcan con
 * `data-opcion`; el contenedor debe ser `relative` (las coordenadas son relativas a él).
 */
export function useIndicador<T extends HTMLElement>(activo: number) {
  const caja = useRef<T>(null);
  const [pos, setPos] = useState<PosicionIndicador | null>(null);
  const [animar, setAnimar] = useState(false);
  const ultima = useRef<PosicionIndicador | null>(null);

  useLayoutEffect(() => {
    const c = caja.current;
    if (!c) return;
    const medir = () => {
      const el = activo >= 0 ? c.querySelectorAll<HTMLElement>('[data-opcion]')[activo] : undefined;
      const p = el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null;
      if (p) ultima.current = p;
      setPos(p);
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(c);
    return () => ro.disconnect();
  }, [activo]);

  // La primera colocación es inmediata; a partir de ahí, cada cambio se desliza.
  useLayoutEffect(() => {
    if (animar || !pos) return;
    const id = requestAnimationFrame(() => setAnimar(true));
    return () => cancelAnimationFrame(id);
  }, [pos, animar]);

  const p = pos ?? ultima.current;
  const estilo: React.CSSProperties = p
    ? { transform: `translate3d(${p.x}px, ${p.y}px, 0)`, width: p.w, height: p.h, opacity: pos ? 1 : 0 }
    : { opacity: 0 };
  return { caja, estilo, animar };
}
