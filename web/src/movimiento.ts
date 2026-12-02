/**
 * Sensación de app nativa: respuesta al tocar, vibración sutil e indicadores que se deslizan.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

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

// --- Título en la barra (como el título grande de iOS al hacer scroll) ---------
let tituloBarra: string | null = null;
const oyentes = new Set<() => void>();
function ponerTituloBarra(t: string | null) {
  if (t === tituloBarra) return;
  tituloBarra = t;
  oyentes.forEach((f) => f());
}
/** Título que la cabecera muestra en pequeño (null = solo el logo). */
export function useTituloBarra(): string | null {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => tituloBarra,
  );
}
/** Cuando el título grande (`ref`) sale por arriba, su texto pasa a la barra. */
export function useTituloGrande<T extends HTMLElement>(texto: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => ponerTituloBarra(e!.isIntersecting ? null : texto), {
      rootMargin: '-110px 0px 0px 0px',
    });
    io.observe(el);
    return () => {
      io.disconnect();
      ponerTituloBarra(null);
    };
  }, [texto]);
  return ref;
}

/**
 * Deslizar desde el borde izquierdo para volver (como en iOS): la pantalla sigue al dedo y, si
 * se suelta pasada la mitad del gesto (o con impulso), se vuelve; si no, regresa a su sitio.
 */
export function useDeslizarParaVolver<T extends HTMLElement>(volver: () => void) {
  const ref = useRef<T>(null);
  const volverRef = useRef(volver);
  volverRef.current = volver;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let x0 = 0;
    let y0 = 0;
    let t0 = 0;
    let activo = false;
    let horizontal: boolean | null = null;
    const poner = (dx: number, animar: boolean) => {
      el.style.transition = animar ? 'transform 280ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 280ms ease' : 'none';
      el.style.transform = dx ? `translate3d(${dx}px, 0, 0)` : '';
      el.style.opacity = dx ? String(1 - Math.min(0.35, dx / window.innerWidth / 1.5)) : '';
    };
    const inicio = (e: TouchEvent) => {
      const t = e.touches[0]!;
      activo = e.touches.length === 1 && t.clientX < 28;
      horizontal = null;
      x0 = t.clientX;
      y0 = t.clientY;
      t0 = performance.now();
    };
    const mover = (e: TouchEvent) => {
      if (!activo) return;
      const t = e.touches[0]!;
      const dx = t.clientX - x0;
      const dy = t.clientY - y0;
      if (horizontal === null && Math.hypot(dx, dy) > 8) horizontal = Math.abs(dx) > Math.abs(dy) * 1.3;
      if (horizontal) poner(Math.max(0, dx), false);
    };
    const fin = (e: TouchEvent) => {
      if (!activo || !horizontal) return;
      activo = false;
      const dx = (e.changedTouches[0]?.clientX ?? x0) - x0;
      const rapido = dx / Math.max(1, performance.now() - t0) > 0.5;
      if (dx > window.innerWidth * 0.4 || (rapido && dx > 40)) {
        poner(window.innerWidth, true);
        vibrar();
        setTimeout(() => volverRef.current(), 200);
      } else poner(0, true);
    };
    document.addEventListener('touchstart', inicio, { passive: true });
    document.addEventListener('touchmove', mover, { passive: true });
    document.addEventListener('touchend', fin, { passive: true });
    document.addEventListener('touchcancel', fin, { passive: true });
    return () => {
      document.removeEventListener('touchstart', inicio);
      document.removeEventListener('touchmove', mover);
      document.removeEventListener('touchend', fin);
      document.removeEventListener('touchcancel', fin);
    };
  }, []);
  return ref;
}
