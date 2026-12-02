import { creditos } from '@core/openmeteo/modelos.ts';
import { usePrevision, useResumen, type Estado } from './api.ts';
import { Fiabilidad } from './paginas/Fiabilidad.tsx';
import { Lente, Logo } from './componentes/basicos.tsx';
import { useIndicador, vibrar } from './movimiento.ts';
import {
  useFavoritos, useNivel, useRuta, useTema,
  type Ruta,
} from './estado.ts';
import { num } from './formato.ts';
import { NIVELES, nivel, type IdNivel } from '@core/niveles.ts';
import type { Perfil } from '@core/perfil.ts';
import { Favoritos, ListaSpots } from './paginas/Inicio.tsx';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Buscador } from './componentes/Buscador.tsx';
// El mapa (MapLibre, ~1 MB) se carga solo al abrir su pestaña: la lista arranca mucho antes en el móvil.
const PaginaMapa = lazy(() => import('./paginas/PaginaMapa.tsx').then((m) => ({ default: m.PaginaMapa })));
import { Spot } from './paginas/Spot.tsx';

const SECCIONES: Array<{ id: 'spots' | 'mapa' | 'favoritos' | 'ajustes'; texto: string; href: string; icono: React.ReactNode }> = [
  // Spots: tres olas (propias, trazo redondeado como el resto de iconos).
  { id: 'spots', texto: 'Spots', href: '#/', icono: <path d="M3 7.5c2.2-1.6 4.3-1.6 6.5 0s4.3 1.6 6.5 0 4.3-1.6 5 -0.9M3 12.5c2.2-1.6 4.3-1.6 6.5 0s4.3 1.6 6.5 0 4.3-1.6 5-0.9M3 17.5c2.2-1.6 4.3-1.6 6.5 0s4.3 1.6 6.5 0 4.3-1.6 5-0.9" /> },
  { id: 'mapa', texto: 'Mapa', href: '#/mapa', icono: <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zm0 0v14m6-12v14" /> },
  { id: 'favoritos', texto: 'Favoritos', href: '#/favoritos', icono: <path d="m12 3.5 2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z" /> },
  { id: 'ajustes', texto: 'Ajustes', href: '#/ajustes', icono: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></> },
];

type Seccion = 'spots' | 'mapa' | 'favoritos' | 'ajustes';
const RAIZ: Record<Seccion, string> = { spots: '#/', mapa: '#/mapa', favoritos: '#/favoritos', ajustes: '#/ajustes' };
const hashDe = (r: Ruta) => (r.pagina === 'spot' ? `#/spot/${encodeURIComponent(r.id)}` : r.pagina === 'spots' ? '#/' : `#/${r.pagina}`);
/** Sección de una pantalla; un spot no tiene propia: es de la sección desde la que se abrió. */
const seccionPropia = (r: Ruta): Seccion | null => (r.pagina === 'spot' ? null : r.pagina === 'fiabilidad' ? 'ajustes' : r.pagina);

/**
 * Pestañas con memoria, como en iOS: cada sección recuerda su última pantalla (p. ej. el spot que
 * tenías abierto desde el mapa). Al cambiar de pestaña vuelves a ella; al tocar la pestaña en la
 * que ya estás, vas a su inicio.
 */
function useSecciones(ruta: Ruta) {
  const [seccion, setSeccion] = useState<Seccion>(seccionPropia(ruta) ?? 'spots');
  const [previa, setPrevia] = useState(ruta);
  /** Pestaña que se acaba de tocar: la pantalla a la que lleva es de esa sección. */
  const destino = useRef<Seccion | null>(null);
  let actual = seccion;
  if (claveRuta(previa) !== claveRuta(ruta)) {
    actual = seccionPropia(ruta) ?? destino.current ?? seccion;
    setPrevia(ruta);
    setSeccion(actual);
  }
  const ultima = useRef<Record<Seccion, string>>({ ...RAIZ });
  useEffect(() => {
    ultima.current[actual] = hashDe(ruta);
    destino.current = null;
  }, [actual, ruta]);
  /** Enlace de una pestaña: su última pantalla, o su inicio si ya estás en ella. */
  const enlace = (s: Seccion) => (s === actual ? RAIZ[s] : ultima.current[s]);
  const tocar = (s: Seccion) => {
    destino.current = s;
  };
  return { seccion: actual, enlace, tocar };
}

const PESTANAS = SECCIONES.filter((x) => x.id !== 'ajustes');
/** Profundidad de cada pantalla: entrar en un spot (o en Fiabilidad) avanza; salir, retrocede. */
const profundidad = (r: Ruta) => (r.pagina === 'spot' || r.pagina === 'fiabilidad' ? 1 : 0);
const claveRuta = (r: Ruta) => (r.pagina === 'spot' ? `spot:${r.id}` : r.pagina);

/** Animación de entrada de la pantalla nueva: lateral al avanzar o volver; suave entre pestañas. */
function useEntrada(ruta: Ruta): string {
  const [previa, setPrevia] = useState(ruta);
  const [clase, setClase] = useState('');
  if (claveRuta(previa) !== claveRuta(ruta)) {
    const d = profundidad(ruta) - profundidad(previa);
    setPrevia(ruta);
    setClase(d > 0 ? 'entrar-derecha' : d < 0 ? 'entrar-izquierda' : 'entrar-suave');
  }
  return clase;
}

export function App() {
  const ruta = useRuta();
  const tema = useTema();
  const favoritos = useFavoritos();
  const [idNivel, setNivel] = useNivel();
  const perfil = nivel(idNivel).perfil;
  const resumen = useResumen(idNivel);
  const { seccion: activa, enlace, tocar } = useSecciones(ruta);
  const [buscando, setBuscando] = useState(false);
  const entrada = useEntrada(ruta);
  const [mapaVisitado, setMapaVisitado] = useState(ruta.pagina === 'mapa');
  if (ruta.pagina === 'mapa' && !mapaVisitado) setMapaVisitado(true);
  // En el mapa la página no se desplaza: solo se mueve el mapa.
  const enMapa = ruta.pagina === 'mapa';
  useEffect(() => {
    if (!enMapa) return;
    const raiz = document.documentElement;
    raiz.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      raiz.style.overflow = '';
      document.body.style.overflow = '';
    };
  }, [enMapa]);
  const pestana = PESTANAS.findIndex((s) => s.id === activa);
  const barra = useIndicador<HTMLElement>(pestana);

  return (
    <div className={`min-h-dvh overflow-x-clip pt-[var(--alto-cabecera)] lg:pb-0 ${ruta.pagina === 'mapa' ? '' : 'pb-[calc(84px+env(safe-area-inset-bottom))]'}`}>
      {/*
        Cabecera. En el móvil no hay barra: iOS 26 difumina la zona de la barra de estado y lo que
        haya en ella (no se puede desactivar desde una web). El fondo llega hasta arriba y el
        título grande y la rueda van en el contenido, como en las apps de Apple.
        En pantallas grandes, barra completa con el logo y las secciones.
      */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 h-[var(--alto-cabecera)] lg:pointer-events-auto lg:border-b lg:border-[color:var(--c-borde-cabecera)] lg:bg-[color:var(--c-cabecera)]">
        <div className="relative mx-auto hidden h-full max-w-6xl items-center justify-between px-4 lg:flex">
          <a href={enlace('spots')} onClick={() => tocar('spots')} aria-label="Glassoff, inicio">
            <Logo />
          </a>
          <nav className="flex items-center gap-1" aria-label="Secciones">
            {SECCIONES.map((s) => (
              <a
                key={s.id}
                href={enlace(s.id)}
                onClick={() => tocar(s.id)}
                aria-current={activa === s.id ? 'page' : undefined}
                className={`rounded-full px-3.5 py-1.5 text-[14px] font-medium ${activa === s.id ? 'bg-superficie text-tinta ring-1 ring-borde' : 'text-tenue hover:text-tinta'}`}
              >
                {s.texto}
              </a>
            ))}
            <button onClick={() => setBuscando(true)} className="ml-1 rounded-full px-3.5 py-1.5 text-[14px] font-medium text-tenue hover:text-tinta">
              Buscar
            </button>
          </nav>
        </div>
      </header>

      <main key={claveRuta(ruta)} className={entrada}>
        {ruta.pagina === 'spot' && <PaginaSpot key={ruta.id} id={ruta.id} perfil={perfil} favoritos={favoritos} volver={RAIZ[activa]} />}
        {ruta.pagina === 'spots' && (
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 pt-2 lg:hidden">
            <h1 className="m-0">
              <Logo className="h-[30px]" />
            </h1>
            <a
              href={enlace('ajustes')}
              onClick={() => tocar('ajustes')}
              aria-label="Ajustes"
              className="vidrio pulsable grid h-10 w-10 place-items-center rounded-full"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                {/* Rueda dentada clásica (Ajustes): contorno fino con 8 dientes y eje. */}
                <path d="M19.05 10.11 L21.41 10.68 L21.41 13.32 L19.05 13.89 L18.32 15.65 L19.59 17.72 L17.72 19.59 L15.65 18.32 L13.89 19.05 L13.32 21.41 L10.68 21.41 L10.11 19.05 L8.35 18.32 L6.28 19.59 L4.41 17.72 L5.68 15.65 L4.95 13.89 L2.59 13.32 L2.59 10.68 L4.95 10.11 L5.68 8.35 L4.41 6.28 L6.28 4.41 L8.35 5.68 L10.11 4.95 L10.68 2.59 L13.32 2.59 L13.89 4.95 L15.65 5.68 L17.72 4.41 L19.59 6.28 L18.32 8.35 Z" strokeLinejoin="round" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </a>
          </div>
        )}
        {ruta.pagina === 'spots' && (
          <Cargando estado={resumen}>{(d) => <ListaSpots resumen={d.resumen} favoritos={favoritos} ahora={Date.parse(d.generado)} emitida={d.emitida} />}</Cargando>
        )}
        {ruta.pagina === 'favoritos' && (
          <Cargando estado={resumen}>{(d) => <Favoritos resumen={d.resumen} favoritos={favoritos} ahora={Date.parse(d.generado)} />}</Cargando>
        )}
        {ruta.pagina === 'fiabilidad' && <Fiabilidad />}
        {ruta.pagina === 'ajustes' && (
          <Ajustes nivelActual={idNivel} cambiarNivel={setNivel} />
        )}
      </main>

      {/* El mapa, una vez abierto, se queda vivo al cambiar de pestaña: al volver está al instante y
          donde lo dejaste (sin recargar MapLibre ni las teselas). */}
      {mapaVisitado && (
        <div className={ruta.pagina === 'mapa' ? entrada || 'entrar-suave' : 'hidden'} aria-hidden={ruta.pagina !== 'mapa'}>
          <Cargando estado={resumen}>
            {(d) => (
              <Suspense fallback={<div className="h-[60dvh] animate-pulse bg-superficie-2" />}>
                <PaginaMapa resumen={d.resumen} tema={tema} favoritos={favoritos} />
              </Suspense>
            )}
          </Cargando>
        </div>
      )}


      {/* Barra inferior flotante (móvil) + botón de búsqueda */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-end gap-2.5 px-3 pb-[calc(10px+env(safe-area-inset-bottom))] lg:hidden">
        <nav ref={barra.caja} aria-label="Secciones" className="vidrio vidrio-fuerte pointer-events-auto relative grid h-[64px] flex-1 grid-cols-3 rounded-full p-1.5">
          <Lente estilo={barra.estilo} animar={barra.animar} className="rounded-full" />
          {PESTANAS.map((s) => (
            <a
              key={s.id}
              data-opcion
              href={enlace(s.id)}
              onClick={() => {
                tocar(s.id);
                if (activa !== s.id) vibrar();
              }}
              aria-current={activa === s.id ? 'page' : undefined}
              className={`pulsable relative flex flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-semibold transition-colors ${activa === s.id ? 'text-tinta' : 'text-tinta-2'}`}
            >
              <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {s.icono}
              </svg>
              {s.texto}
            </a>
          ))}
        </nav>
        <button
          onClick={() => setBuscando(true)}
          aria-label="Buscar spot"
          className="vidrio vidrio-fuerte pulsable pointer-events-auto grid h-[64px] w-[64px] shrink-0 place-items-center rounded-full"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m20 20-4.2-4.2" />
          </svg>
        </button>
      </div>

      {buscando && <Buscador spots={resumen.datos?.resumen ?? []} onCerrar={() => setBuscando(false)} />}
    </div>
  );
}

function PaginaSpot({
  id,
  perfil,
  favoritos,
  volver,
}: {
  id: string;
  perfil: Perfil;
  favoritos: { esFavorito: (id: string) => boolean; alternar: (id: string) => void };
  /** Adónde lleva la flecha de volver: la sección desde la que se abrió el spot. */
  volver: string;
}) {
  const prev = usePrevision(id, perfil);
  return (
    <Cargando estado={prev}>
      {(d) => <Spot prev={d} ahora={Date.parse(d.generado)} favorito={favoritos.esFavorito(id)} onFavorito={() => favoritos.alternar(id)} volver={volver} />}
    </Cargando>
  );
}

/** Muestra los datos cuando llegan; mientras, un esqueleto; si falla, el error con "Reintentar". */
function Cargando<T>({ estado, children }: { estado: Estado<T>; children: (d: T) => React.ReactNode }) {
  // Si hubo que esperar (esqueleto), el contenido aparece con un fundido; si ya estaba, al momento.
  const espero = useRef(false);
  if (!estado.datos && !estado.error) espero.current = true;
  if (estado.datos) return <div className={espero.current ? 'aparecer' : undefined}>{children(estado.datos)}</div>;
  if (estado.error) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center">
        <p className="text-[15px] font-semibold">No se pudo cargar</p>
        <p className="mt-1 text-[14px] text-tinta-2">{estado.error}</p>
        <button onClick={estado.recargar} className="mt-4 h-10 rounded-full bg-marca px-5 text-[14px] font-semibold text-[var(--c-superficie)]">
          Reintentar
        </button>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-3xl space-y-3 px-4 py-5" aria-busy="true" aria-label="Cargando">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-[88px] animate-pulse rounded-3xl bg-superficie-2" />
      ))}
    </div>
  );
}


const titulo = 'mb-2 text-[13px] font-semibold uppercase tracking-wide text-tenue';

function Ajustes({ nivelActual, cambiarNivel }: { nivelActual: IdNivel; cambiarNivel: (n: IdNivel) => void }) {
  const lista = useIndicador<HTMLDivElement>(NIVELES.findIndex((n) => n.id === nivelActual));
  return (
    <div className="mx-auto max-w-xl space-y-7 px-4 py-5">
      <h1 className="text-[30px] font-bold tracking-[-0.03em]">Ajustes</h1>

      <section>
        <h2 className={titulo}>Tus olas</h2>
        <div className="vidrio-plano rounded-3xl p-2">
          <p className="px-2 pb-2 pt-1 text-[13.5px] text-tinta-2">
            El tamaño de ola con el que disfrutas, medido en la orilla. Las notas se calculan para tu nivel.
          </p>
          <div ref={lista.caja} role="radiogroup" aria-label="Nivel" className="relative space-y-1">
            <Lente estilo={lista.estilo} animar={lista.animar} className="rounded-2xl" />
            {NIVELES.map((n) => {
              const activo = n.id === nivelActual;
              return (
                <button
                  key={n.id}
                  role="radio"
                  aria-checked={activo}
                  data-opcion
                  onClick={() => {
                    if (!activo) vibrar();
                    cambiarNivel(n.id);
                  }}
                  className="pulsable relative flex w-full items-center justify-between rounded-2xl px-3 py-3 text-left [--pulsar:0.98]"
                >
                  <span className="text-[15px] font-semibold">{n.nombre}</span>
                  <span className="flex items-center gap-2 text-[13.5px] tabular-nums text-tinta-2">
                    {num(n.perfil.alturaMin)}–{num(n.perfil.alturaMax)} m
                    <span className={`grid h-5 w-5 place-items-center rounded-full transition-colors duration-300 ${activo ? 'bg-tinta text-fondo' : 'ring-1 ring-borde'}`} aria-hidden="true">
                      {activo && <svg viewBox="0 0 24 24" className="latido h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section>
        <h2 className={titulo}>Fiabilidad</h2>
        <a href="#/fiabilidad" className="vidrio-plano pulsable flex items-center gap-3 rounded-3xl p-4">
          <span className="vidrio-lente grid h-10 w-10 shrink-0 place-items-center rounded-full" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M4 20V10m6 10V4m6 16v-7m4 7H2" /></svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">¿Cuánto acierta Glassoff?</span>
            <span className="block text-[12.5px] text-tenue">Cada modelo frente a las boyas de Puertos del Estado y propuestas de calibración</span>
          </span>
          <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-tenue" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
        </a>
      </section>

      <section>
        <h2 className={titulo}>Fuentes de datos</h2>
        <div className="vidrio-plano space-y-2 rounded-3xl p-4 text-[12.5px] leading-relaxed text-tinta-2">
          <p className="font-semibold text-tinta">Glassoff · uso personal, no comercial</p>
          <ul className="space-y-1">
            {creditos().map((c) => (
              <li key={c}>{c}</li>
            ))}
            <li>Boyas: Puertos del Estado vía Copernicus Marine Service</li>
            <li>Fotos aéreas: PNOA cedido por © Instituto Geográfico Nacional</li>
            <li>Mapa: © colaboradores de OpenStreetMap (ODbL) · © OpenMapTiles · teselas de OpenFreeMap</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
