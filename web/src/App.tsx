import { creditos } from '@core/openmeteo/modelos.ts';
import { usePrevision, useResumen, useSpots, type Estado } from './api.ts';
import { Fiabilidad } from './paginas/Fiabilidad.tsx';
import { Logo } from './componentes/basicos.tsx';
import {
  PERFIL_INICIAL, useFavoritos, usePaleta, usePerfil, useRuta, useTema,
  type Paleta, type PerfilUsuario, type PreferenciaTema, type Ruta,
} from './estado.ts';
import { num } from './formato.ts';
import { Favoritos, ListaSpots } from './paginas/Inicio.tsx';
import { Suspense, lazy } from 'react';
// El mapa (MapLibre, ~1 MB) se carga solo al abrir su pestaña: la lista arranca mucho antes en el móvil.
const PaginaMapa = lazy(() => import('./paginas/PaginaMapa.tsx').then((m) => ({ default: m.PaginaMapa })));
import { Spot } from './paginas/Spot.tsx';

const SECCIONES: Array<{ id: 'spots' | 'mapa' | 'favoritos' | 'fiabilidad' | 'ajustes'; texto: string; href: string; icono: React.ReactNode }> = [
  { id: 'spots', texto: 'Spots', href: '#/', icono: <path d="M4 6h16M4 12h16M4 18h10" /> },
  { id: 'mapa', texto: 'Mapa', href: '#/mapa', icono: <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zm0 0v14m6-12v14" /> },
  { id: 'favoritos', texto: 'Favoritos', href: '#/favoritos', icono: <path d="m12 3.5 2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z" /> },
  { id: 'fiabilidad', texto: 'Fiabilidad', href: '#/fiabilidad', icono: <path d="M4 20V10m6 10V4m6 16v-7m4 7H2" /> },
  { id: 'ajustes', texto: 'Ajustes', href: '#/ajustes', icono: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></> },
];

function seccionActiva(r: Ruta): string {
  return r.pagina === 'spot' ? 'spots' : r.pagina;
}

export function App() {
  const ruta = useRuta();
  const tema = useTema();
  const favoritos = useFavoritos();
  const [paleta, setPaleta] = usePaleta();
  const [perfil, setPerfil] = usePerfil();
  const resumen = useResumen(perfil);
  const spots = useSpots();
  const activa = seccionActiva(ruta);

  return (
    <div className="min-h-dvh pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-0">
      <header className="sticky top-0 z-30 border-b border-borde bg-fondo/90 backdrop-blur">
        <div className="mx-auto flex h-[52px] max-w-6xl items-center justify-between px-4">
          <a href="#/" aria-label="Glassoff, inicio">
            <Logo />
          </a>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Secciones">
            {SECCIONES.map((s) => (
              <a
                key={s.id}
                href={s.href}
                aria-current={activa === s.id ? 'page' : undefined}
                className={`rounded-lg px-3 py-1.5 text-[14px] font-medium ${activa === s.id ? 'bg-superficie text-tinta ring-1 ring-borde' : 'text-tenue hover:text-tinta'}`}
              >
                {s.texto}
              </a>
            ))}
          </nav>
          {resumen.datos && (
            <span className="text-[11.5px] text-tenue lg:hidden" title="Hora de la última descarga de datos">
              {new Date(resumen.datos.emitida).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>
      </header>

      <main>
        {ruta.pagina === 'spot' && <PaginaSpot key={ruta.id} id={ruta.id} perfil={perfil} favoritos={favoritos} />}
        {ruta.pagina === 'spots' && (
          <Cargando estado={resumen}>{(d) => <ListaSpots resumen={d.resumen} favoritos={favoritos} />}</Cargando>
        )}
        {ruta.pagina === 'favoritos' && (
          <Cargando estado={resumen}>{(d) => <Favoritos resumen={d.resumen} favoritos={favoritos} />}</Cargando>
        )}
        {ruta.pagina === 'mapa' && (
          <Cargando estado={resumen}>
            {(d) => (
              <Suspense fallback={<div className="h-[60dvh] animate-pulse bg-superficie-2" />}>
                <PaginaMapa key={paleta} resumen={d.resumen} tema={tema.efectivo} favoritos={favoritos} />
              </Suspense>
            )}
          </Cargando>
        )}
        {ruta.pagina === 'fiabilidad' && <Fiabilidad perfil={perfil} spots={spots.datos ?? []} />}
        {ruta.pagina === 'ajustes' && (
          <Ajustes preferencia={tema.preferencia} cambiar={tema.cambiar} paleta={paleta} cambiarPaleta={setPaleta} perfil={perfil} cambiarPerfil={setPerfil} />
        )}
      </main>

      {ruta.pagina !== 'mapa' && <Pie />}

      {/* Barra inferior (móvil) */}
      <nav
        aria-label="Secciones"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-borde bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <div className="grid h-16 grid-cols-5">
          {SECCIONES.map((s) => (
            <a
              key={s.id}
              href={s.href}
              aria-current={activa === s.id ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${activa === s.id ? 'text-tinta' : 'text-tenue'}`}
            >
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={activa === s.id ? 2.2 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {s.icono}
              </svg>
              {s.texto}
            </a>
          ))}
        </div>
      </nav>
    </div>
  );
}

function PaginaSpot({
  id,
  perfil,
  favoritos,
}: {
  id: string;
  perfil: PerfilUsuario;
  favoritos: { esFavorito: (id: string) => boolean; alternar: (id: string) => void };
}) {
  const prev = usePrevision(id, perfil);
  return (
    <Cargando estado={prev}>
      {(d) => <Spot prev={d} ahora={Date.parse(d.generado)} favorito={favoritos.esFavorito(id)} onFavorito={() => favoritos.alternar(id)} perfil={perfil} />}
    </Cargando>
  );
}

/** Muestra los datos cuando llegan; mientras, un esqueleto; si falla, el error con "Reintentar". */
function Cargando<T>({ estado, children }: { estado: Estado<T>; children: (d: T) => React.ReactNode }) {
  if (estado.datos) return <>{children(estado.datos)}</>;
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
        <div key={i} className="h-[88px] animate-pulse rounded-xl bg-superficie-2" />
      ))}
    </div>
  );
}

const TEMAS: Array<{ id: PreferenciaTema; texto: string }> = [
  { id: 'auto', texto: 'Automático' },
  { id: 'claro', texto: 'Claro' },
  { id: 'oscuro', texto: 'Oscuro' },
];

const PALETAS: Array<{ id: Paleta; nombre: string; descripcion: string }> = [
  { id: 'bn', nombre: 'Blanco y negro', descripcion: 'Interfaz en blanco y negro; solo la nota tiene color' },
  { id: 'clasica', nombre: 'Clásica', descripcion: 'Tinta y papel, azul marino sobrio' },
  { id: 'mar', nombre: 'Mar', descripcion: 'Azul océano sobre gris frío' },
  { id: 'turquesa', nombre: 'Turquesa', descripcion: 'Verde agua, más tropical' },
  { id: 'indigo', nombre: 'Índigo', descripcion: 'Violeta profundo, más nocturno' },
  { id: 'arena', nombre: 'Arena', descripcion: 'Azul océano sobre fondos cálidos' },
];

const NIVELES: Array<{ nombre: string; perfil: PerfilUsuario }> = [
  { nombre: 'Iniciación', perfil: { alturaMin: 0.3, alturaMax: 0.9 } },
  { nombre: 'Principiante-intermedio', perfil: PERFIL_INICIAL },
  { nombre: 'Intermedio', perfil: { alturaMin: 0.8, alturaMax: 1.8 } },
  { nombre: 'Avanzado', perfil: { alturaMin: 1.2, alturaMax: 2.5 } },
  { nombre: 'Experto', perfil: { alturaMin: 1.8, alturaMax: 4 } },
];

const titulo = 'mb-2 text-[13px] font-semibold uppercase tracking-wide text-tenue';

function Ajustes({
  preferencia,
  cambiar,
  paleta,
  cambiarPaleta,
  perfil,
  cambiarPerfil,
}: {
  preferencia: PreferenciaTema;
  cambiar: (p: PreferenciaTema) => void;
  paleta: Paleta;
  cambiarPaleta: (p: Paleta) => void;
  perfil: PerfilUsuario;
  cambiarPerfil: (p: PerfilUsuario) => void;
}) {
  const ajustar = (campo: keyof PerfilUsuario, delta: number) => {
    const v = Math.round((perfil[campo] + delta) * 10) / 10;
    const nuevo = { ...perfil, [campo]: v };
    if (nuevo.alturaMin >= 0.1 && nuevo.alturaMax <= 8 && nuevo.alturaMax - nuevo.alturaMin >= 0.2) cambiarPerfil(nuevo);
  };
  return (
    <div className="mx-auto max-w-xl space-y-7 px-4 py-5">
      <h1 className="text-[30px] font-bold tracking-[-0.03em]">Ajustes</h1>

      <section>
        <h2 className={titulo}>Tus olas</h2>
        <div className="rounded-xl border border-borde bg-superficie p-4">
          <p className="text-[14px] text-tinta-2">Altura en rompiente con la que disfrutas. Todas las notas se calculan para ti con este rango.</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {(['alturaMin', 'alturaMax'] as const).map((campo) => (
              <div key={campo}>
                <div className="text-[12px] font-medium text-tenue">{campo === 'alturaMin' ? 'Desde' : 'Hasta'}</div>
                <div className="mt-1 flex items-center justify-between rounded-xl ring-1 ring-borde">
                  <button onClick={() => ajustar(campo, -0.1)} className="h-11 w-11 text-[20px] font-semibold" aria-label={`Bajar ${campo === 'alturaMin' ? 'mínimo' : 'máximo'}`}>−</button>
                  <span className="text-[20px] font-bold tabular-nums">{num(perfil[campo])} m</span>
                  <button onClick={() => ajustar(campo, 0.1)} className="h-11 w-11 text-[20px] font-semibold" aria-label={`Subir ${campo === 'alturaMin' ? 'mínimo' : 'máximo'}`}>+</button>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {NIVELES.map((n) => {
              const activo = n.perfil.alturaMin === perfil.alturaMin && n.perfil.alturaMax === perfil.alturaMax;
              return (
                <button
                  key={n.nombre}
                  onClick={() => cambiarPerfil(n.perfil)}
                  className={`h-8 rounded-full px-3 text-[13px] font-medium ${activo ? 'bg-tinta text-fondo' : 'text-tinta-2 ring-1 ring-borde'}`}
                >
                  {n.nombre}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section>
        <h2 className={titulo}>Apariencia</h2>
        <div role="radiogroup" className="grid grid-cols-3 gap-2">
          {TEMAS.map((t) => (
            <button
              key={t.id}
              role="radio"
              aria-checked={preferencia === t.id}
              onClick={() => cambiar(t.id)}
              className={`rounded-xl border px-3 py-3 text-[14px] font-medium ${preferencia === t.id ? 'border-tinta text-tinta' : 'border-borde text-tinta-2'}`}
            >
              {t.texto}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className={titulo}>Colores</h2>
        <div role="radiogroup" className="grid gap-2">
          {PALETAS.map((p) => (
            <button
              key={p.id}
              role="radio"
              aria-checked={paleta === p.id}
              onClick={() => cambiarPaleta(p.id)}
              data-paleta={p.id}
              className={`flex items-center gap-3 rounded-xl border p-3 text-left ${paleta === p.id ? 'border-tinta ring-1 ring-[var(--c-tinta)]' : 'border-borde'}`}
              style={{ background: 'var(--c-superficie)' }}
            >
              <span className="flex overflow-hidden rounded-md" aria-hidden="true">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <span key={i} className="h-9 w-5" style={{ background: `var(--n${i})` }} />
                ))}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-tinta">{p.nombre}</span>
                <span className="block text-[12.5px] text-tenue">{p.descripcion}</span>
              </span>
              <span className="h-8 w-8 shrink-0 rounded-full ring-1 ring-borde" style={{ background: 'var(--c-fondo)' }} aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function Pie() {
  return (
    <footer className="mt-6 border-t border-borde px-4 py-6 text-[11.5px] leading-relaxed text-tenue">
      <div className="mx-auto max-w-6xl">
        <p className="mb-1 font-medium text-tinta-2">Glassoff · uso personal, no comercial</p>
        <p>{creditos().join(' · ')}</p>
        <p>Boyas: Puertos del Estado vía Copernicus Marine Service. Mapa: © colaboradores de OpenStreetMap, teselas OpenFreeMap.</p>
      </div>
    </footer>
  );
}
