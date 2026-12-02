import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ResumenSpotWeb } from '@core/web.ts';
import { Lente } from '../componentes/basicos.tsx';
import { Mapa, type PuntoMapa } from '../componentes/Mapa.tsx';
import { useLocal } from '../estado.ts';
import { textoRango } from '../formato.ts';
import { useIndicador, vibrar } from '../movimiento.ts';
import { TarjetaSpot, fila, type Momento } from './Inicio.tsx';

const OPCIONES: Array<{ id: Momento; texto: string }> = [
  { id: 'proximas', texto: 'Ahora' },
  { id: 'hoy', texto: 'Hoy' },
  { id: 'manana', texto: 'Mañana' },
];

/**
 * Mapa a pantalla completa con un carrusel de tarjetas abajo, sincronizado con el mapa:
 * el carrusel muestra los spots del encuadre; al deslizarlo, el mapa marca (y sigue) el spot
 * de la tarjeta central; al tocar un punto, el carrusel va a su tarjeta.
 */
export function PaginaMapa({
  resumen,
  tema,
  favoritos,
}: {
  resumen: ResumenSpotWeb[];
  tema: 'claro' | 'oscuro';
  favoritos: { esFavorito: (id: string) => boolean; alternar: (id: string) => void; favoritos: string[] };
}) {
  const [momento, setMomento] = useState<Momento>('proximas');
  const [satelite, setSatelite] = useLocal('glassoff:satelite', false);
  const [visibles, setVisibles] = useState<string[] | null>(null);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [centrarEn, setCentrarEn] = useState<{ id: string } | null>(null);
  const segmentos = useIndicador<HTMLDivElement>(OPCIONES.findIndex((o) => o.id === momento));

  const filas = useMemo(() => resumen.map((s) => fila(s, momento)), [resumen, momento]);
  const puntos = useMemo<PuntoMapa[]>(
    () =>
      filas.map((f) => ({
        id: f.spot.id,
        nombre: f.spot.nombre,
        lat: f.spot.lat,
        lon: f.spot.lon,
        nota: f.m?.nota ?? null,
        etiqueta: f.alturaMin !== null ? `${textoRango(f.alturaMin, f.alturaMax ?? f.alturaMin)} m` : null,
      })),
    [filas],
  );
  const tarjetas = useMemo(() => {
    const dentro = visibles ? new Set(visibles) : null;
    return filas.filter((f) => !dentro || dentro.has(f.spot.id));
  }, [filas, visibles]);

  // --- Carrusel -------------------------------------------------------------
  const carrusel = useRef<HTMLDivElement>(null);
  /** Desplazamientos hechos por la app (ir a la tarjeta de un punto): no cambian la selección. */
  const desplazamientoPropio = useRef(false);

  const tarjetaDe = (id: string) => carrusel.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`) ?? null;
  /** Desplaza el carrusel (sin que cuente como gesto del usuario). */
  const desplazar = (izquierda: number, suave: boolean) => {
    const c = carrusel.current;
    if (!c) return;
    const destino = Math.max(0, Math.min(izquierda, c.scrollWidth - c.clientWidth));
    if (Math.abs(destino - c.scrollLeft) < 1) return; // ya está: no habrá evento de scroll
    desplazamientoPropio.current = true;
    c.scrollTo({ left: destino, behavior: suave ? 'smooth' : 'instant' });
  };
  const centrar = (id: string, suave: boolean) => {
    const c = carrusel.current;
    const t = tarjetaDe(id);
    if (c && t) desplazar(t.offsetLeft - (c.clientWidth - t.offsetWidth) / 2, suave);
  };

  // Mientras deslizas, la tarjeta central se marca en el mapa (con un toque de vibración por
  // tarjeta, como los rodillos de iOS); al soltar, el mapa la trae a la vista si hace falta.
  const marcada = useRef<string | null>(null);
  marcada.current = seleccion;
  useEffect(() => {
    const c = carrusel.current;
    if (!c) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    let cuadro = 0;
    const central = () => {
      const medio = c.scrollLeft + c.clientWidth / 2;
      let mejor: { id: string; d: number } | null = null;
      for (const el of c.querySelectorAll<HTMLElement>('[data-id]')) {
        const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - medio);
        if (!mejor || d < mejor.d) mejor = { id: el.dataset.id!, d };
      }
      return mejor?.id ?? null;
    };
    const alDesplazar = () => {
      if (!cuadro) {
        cuadro = requestAnimationFrame(() => {
          cuadro = 0;
          if (desplazamientoPropio.current) return;
          const id = central();
          if (id && id !== marcada.current) {
            marcada.current = id;
            vibrar();
            setSeleccion(id);
          }
        });
      }
      clearTimeout(t);
      t = setTimeout(() => {
        if (desplazamientoPropio.current) {
          desplazamientoPropio.current = false;
          return;
        }
        const id = central();
        if (id) {
          setSeleccion(id);
          setCentrarEn({ id });
        }
      }, 120);
    };
    c.addEventListener('scroll', alDesplazar, { passive: true });
    return () => {
      clearTimeout(t);
      cancelAnimationFrame(cuadro);
      c.removeEventListener('scroll', alDesplazar);
    };
  }, []);

  // Cuando cambia la lista (el usuario movió el mapa): se conserva el spot elegido si sigue a la
  // vista; si no, el carrusel vuelve al principio sin marcar ninguno hasta que lo deslices.
  useLayoutEffect(() => {
    const sigue = seleccion !== null && tarjetas.some((f) => f.spot.id === seleccion);
    if (sigue) centrar(seleccion, false);
    else {
      desplazar(0, false);
      if (seleccion !== null) setSeleccion(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tarjetas]);

  const elegirEnMapa = (id: string) => {
    if (id !== seleccion) vibrar();
    setSeleccion(id);
    centrar(id, true);
  };

  return (
    <div className="relative h-[calc(100dvh-var(--alto-cabecera))]">
      <Mapa
        puntos={puntos}
        tema={tema}
        satelite={satelite}
        seleccion={seleccion}
        centrarEn={centrarEn}
        onElegir={elegirEnMapa}
        onVisibles={setVisibles}
        className="h-full w-full"
      >
        <div className="absolute inset-x-3 top-3 z-10 flex items-start justify-between gap-2">
          <div ref={segmentos.caja} role="tablist" aria-label="Momento" className="vidrio vidrio-fuerte relative flex gap-1 rounded-full p-1">
            <Lente estilo={segmentos.estilo} animar={segmentos.animar} className="rounded-full" />
            {OPCIONES.map((o) => (
              <button
                key={o.id}
                role="tab"
                data-opcion
                aria-selected={momento === o.id}
                onClick={() => {
                  if (momento !== o.id) vibrar();
                  setMomento(o.id);
                }}
                className={`pulsable relative h-8 rounded-full px-3.5 text-[13px] font-semibold transition-colors ${momento === o.id ? 'text-tinta' : 'text-tinta-2'}`}
              >
                {o.texto}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              vibrar();
              setSatelite(!satelite);
            }}
            aria-pressed={satelite}
            aria-label={satelite ? 'Ver mapa' : 'Ver satélite'}
            title={satelite ? 'Ver mapa' : 'Ver satélite'}
            className={`pulsable grid h-10 w-10 shrink-0 place-items-center rounded-full ${satelite ? 'bg-tinta text-fondo shadow-lg' : 'vidrio vidrio-fuerte text-tinta'}`}
          >
            <svg viewBox="0 0 24 24" className="h-[19px] w-[19px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
              <path d="m12 3.5 8.5 4.6L12 12.7 3.5 8.1z" />
              <path d="m3.5 12.2 8.5 4.6 8.5-4.6" />
              <path d="m3.5 16.1 8.5 4.6 8.5-4.6" />
            </svg>
          </button>
        </div>
      </Mapa>

      {/* Carrusel de spots del encuadre */}
      <div
        ref={carrusel}
        className="sin-barra absolute inset-x-0 bottom-[calc(86px+env(safe-area-inset-bottom))] z-20 flex lg:bottom-3 snap-x snap-mandatory gap-2.5 overflow-x-auto overscroll-x-contain px-[7%] lg:px-[calc(50%-190px)]"
        aria-label="Spots en el mapa"
      >
        {tarjetas.map((f) => (
          <div key={f.spot.id} data-id={f.spot.id} className="flex w-[86%] max-w-[380px] shrink-0 snap-center [&>a]:flex-1">
            <TarjetaSpot f={f} favoritos={favoritos} />
          </div>
        ))}
      </div>
      {visibles && tarjetas.length === 0 && (
        <p className="vidrio vidrio-fuerte aparecer absolute bottom-[calc(100px+env(safe-area-inset-bottom))] left-1/2 z-20 lg:bottom-6 -translate-x-1/2 whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-medium text-tinta-2">
          No hay spots en esta zona
        </p>
      )}
    </div>
  );
}
