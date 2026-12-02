import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ResumenSpotWeb } from '@core/web.ts';
import { aLocal } from '@core/tiempo.ts';
import { Lente } from '../componentes/basicos.tsx';
import { ESCALA_OLEAJE, Mapa, type PuntoMapa } from '../componentes/Mapa.tsx';
import { useOleaje } from '../api.ts';
import { useLocal } from '../estado.ts';
import { diaCorto, horaLocal, textoRango } from '../formato.ts';
import { useIndicador, vibrar } from '../movimiento.ts';
import { TarjetaSpot, fila, type Momento } from './Inicio.tsx';

/** Margen izquierdo del carrusel (el mismo que el resto de la pantalla): las tarjetas se alinean ahí. */
const MARGEN_CARRUSEL = 16;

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
  const [satelite, setSatelite] = useLocal('satelite', false);
  const [capaOleaje, setCapaOleaje] = useLocal('capaOleaje', false);
  const [menuCapas, setMenuCapas] = useState(false);
  const oleaje = useOleaje(capaOleaje).datos;
  // Fotograma de la capa de oleaje: empieza en la hora actual; ▶︎ lo reproduce en bucle.
  const [fotograma, setFotograma] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(false);
  useEffect(() => {
    if (!oleaje) return;
    const ahora = Date.now();
    const i = oleaje.tiempos.findIndex((t) => Date.parse(t) > ahora);
    setFotograma(Math.max(0, (i < 0 ? oleaje.tiempos.length : i) - 1));
  }, [oleaje]);
  useEffect(() => {
    if (!reproduciendo || !oleaje) return;
    const t = setInterval(() => setFotograma((f) => (f + 1) % oleaje.tiempos.length), 650);
    return () => clearInterval(t);
  }, [reproduciendo, oleaje]);
  const [ubicacion, setUbicacion] = useState<{ lon: number; lat: number } | null>(null);
  const [buscandoYo, setBuscandoYo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);
  const irAMiUbicacion = () => {
    vibrar();
    if (!('geolocation' in navigator)) {
      setAviso('Este navegador no permite conocer tu ubicación.');
      return;
    }
    setBuscandoYo(true);
    setAviso('Buscando tu ubicación…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBuscandoYo(false);
        setAviso(null);
        setUbicacion({ lon: p.coords.longitude, lat: p.coords.latitude });
      },
      (e) => {
        setBuscandoYo(false);
        setAviso(
          e.code === e.PERMISSION_DENIED
            ? 'Sin permiso de ubicación. En el iPhone: Ajustes → Privacidad y seguridad → Localización → activa «Sitios web de Safari» (o la app glassoff) y vuelve a tocar el botón.'
            : 'No se pudo obtener tu ubicación ahora mismo. Inténtalo de nuevo.',
        );
      },
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 300_000 },
    );
  };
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
    if (c && t) desplazar(t.offsetLeft - MARGEN_CARRUSEL, suave);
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
      // Tarjeta "activa": la alineada al margen izquierdo (o la última, si ya no se puede avanzar).
      const max = c.scrollWidth - c.clientWidth;
      let mejor: { id: string; d: number } | null = null;
      for (const el of c.querySelectorAll<HTMLElement>('[data-id]')) {
        const d = Math.abs(Math.min(max, el.offsetLeft - MARGEN_CARRUSEL) - c.scrollLeft);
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
        oleaje={oleaje}
        fotograma={fotograma}
        capaOleaje={capaOleaje}
        ubicacion={ubicacion}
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
          <div className="flex shrink-0 flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                vibrar();
                setMenuCapas(!menuCapas);
              }}
              aria-expanded={menuCapas}
              aria-label="Capas del mapa"
              title="Capas del mapa"
              className={`pulsable grid h-10 w-10 place-items-center rounded-full ${menuCapas ? 'bg-tinta text-fondo shadow-lg' : 'vidrio vidrio-fuerte text-tinta'}`}
            >
              <svg viewBox="0 0 24 24" className="h-[19px] w-[19px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                <path d="m12 3.5 8.5 4.6L12 12.7 3.5 8.1z" />
                <path d="m3.5 12.2 8.5 4.6 8.5-4.6" />
                <path d="m3.5 16.1 8.5 4.6 8.5-4.6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={irAMiUbicacion}
              aria-label="Ir a mi ubicación"
              title="Mi ubicación"
              className="vidrio vidrio-fuerte pulsable grid h-10 w-10 place-items-center rounded-full text-tinta"
            >
              <svg viewBox="0 0 24 24" className={`h-[18px] w-[18px] ${buscandoYo ? 'animate-pulse' : ''}`} fill={ubicacion ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
                <path d="M20.2 3.8 3.9 10.3l6.4 1.8 1.8 6.4z" />
              </svg>
            </button>
          </div>
        </div>

        {/* Aviso (ubicación) */}
        {aviso && (
          <p role="status" className="vidrio vidrio-fuerte bajar absolute left-3 right-16 top-[104px] z-30 rounded-2xl px-3.5 py-2.5 text-[13px] leading-snug">
            {aviso}
          </p>
        )}

        {/* Menú de capas */}
        {menuCapas && (
          <div className="vidrio vidrio-fuerte bajar absolute right-3 top-[112px] z-20 w-56 rounded-3xl p-3">
            <p className="mb-2 px-1 text-[11.5px] font-semibold uppercase tracking-wide text-tenue">Mapa base</p>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { v: false, t: 'Mapa' },
                { v: true, t: 'Satélite' },
              ].map((o) => (
                <button
                  key={o.t}
                  onClick={() => {
                    if (satelite !== o.v) vibrar();
                    setSatelite(o.v);
                  }}
                  aria-pressed={satelite === o.v}
                  className={`pulsable h-9 rounded-full text-[13px] font-semibold ${satelite === o.v ? 'bg-tinta text-fondo' : 'vidrio-lente text-tinta-2'}`}
                >
                  {o.t}
                </button>
              ))}
            </div>
            <p className="mb-2 mt-3 px-1 text-[11.5px] font-semibold uppercase tracking-wide text-tenue">Capas</p>
            <button
              role="switch"
              aria-checked={capaOleaje}
              onClick={() => {
                vibrar();
                setCapaOleaje(!capaOleaje);
                setReproduciendo(false);
              }}
              className="pulsable flex w-full items-center justify-between rounded-2xl px-1 py-1.5 text-left text-[14px] font-medium [--pulsar:0.98]"
            >
              <span>
                Oleaje
                <span className="block text-[11.5px] font-normal text-tenue">Altura y dirección, 72 h</span>
              </span>
              <span className={`relative h-[26px] w-[44px] rounded-full transition-colors ${capaOleaje ? 'bg-[color:var(--n2)]' : 'bg-[color:var(--c-borde)]'}`}>
                <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-transform duration-300 ${capaOleaje ? 'translate-x-[21px]' : 'translate-x-[3px]'}`} />
              </span>
            </button>
          </div>
        )}

        {/* Control de tiempo de la capa de oleaje */}
        {capaOleaje && oleaje && (
          <div className="vidrio vidrio-fuerte aparecer absolute left-3 right-16 top-[104px] z-10 rounded-2xl px-2.5 py-2">
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  vibrar();
                  setReproduciendo(!reproduciendo);
                }}
                aria-label={reproduciendo ? 'Pausar' : 'Reproducir'}
                className="pulsable grid h-8 w-8 shrink-0 place-items-center rounded-full bg-tinta text-fondo"
              >
                {reproduciendo ? (
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" className="ml-0.5 h-3.5 w-3.5" fill="currentColor" aria-hidden="true"><path d="M6 4l14 8-14 8z" /></svg>
                )}
              </button>
              <span className="w-[78px] shrink-0 text-[12.5px] font-semibold tabular-nums">
                {diaCorto(aLocal(new Date(oleaje.tiempos[fotograma]!), 'Europe/Madrid').fecha)} {horaLocal(oleaje.tiempos[fotograma]!, 'Europe/Madrid')}
              </span>
              <input
                type="range"
                min={0}
                max={oleaje.tiempos.length - 1}
                value={fotograma}
                onChange={(e) => {
                  setReproduciendo(false);
                  setFotograma(Number(e.target.value));
                }}
                aria-label="Hora de la capa de oleaje"
                className="deslizador min-w-0 flex-1"
              />
            </div>
            <div className="mt-1.5 flex items-center gap-2 px-0.5">
              <span
                className="h-1.5 flex-1 rounded-full"
                style={{ background: `linear-gradient(90deg, ${ESCALA_OLEAJE.filter(([h]) => h <= 4).map(([h, c]) => `${c} ${(h / 4) * 100}%`).join(', ')})` }}
              />
              <span className="text-[10.5px] tabular-nums text-tenue">0 · 1 · 2 · 3 · 4+ m</span>
            </div>
          </div>
        )}
      </Mapa>

      {/* Carrusel de spots del encuadre */}
      <div
        ref={carrusel}
        className="sin-barra absolute inset-x-0 bottom-[calc(86px+env(safe-area-inset-bottom))] z-20 flex scroll-px-4 snap-x snap-mandatory gap-2.5 overflow-x-auto overscroll-x-contain px-4 lg:bottom-3"
        aria-label="Spots en el mapa"
      >
        {tarjetas.map((f) => (
          <div key={f.spot.id} data-id={f.spot.id} className="flex w-[86%] max-w-[380px] shrink-0 snap-start [&>a]:flex-1">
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
