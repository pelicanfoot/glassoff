import { REGIONES, type Region } from '@core/spots.ts';
import { etiquetaNota } from '@core/valoracion/escala.ts';
import type { MomentoWeb, ResumenSpotWeb } from '@core/web.ts';
import { resumenTexto } from '@core/resumen-texto.ts';
import { Confianza, EscalaNotas, Estrella, Viento, fondoNota, textoNota } from '../componentes/basicos.tsx';
import { TarjetaGrande } from '../componentes/TarjetaGrande.tsx';
import { useSesion } from '../estado.ts';
import { NOMBRE_REGION, hh, num, referenciaCorporal, textoRango } from '../formato.ts';

export type Momento = 'proximas' | 'hoy' | 'manana';


export const NOMBRE_CORTO: Record<Region, string> = {
  galicia: 'Galicia',
  cantabrico: 'Cantábrico',
  'atlantico-sur': 'Atlántico sur',
  mediterraneo: 'Mediterráneo',
  baleares: 'Baleares',
  canarias: 'Canarias',
};

export interface Fila {
  spot: ResumenSpotWeb;
  m: MomentoWeb | null;
  alturaMin: number | null;
  alturaMax: number | null;
}

export function fila(s: ResumenSpotWeb, momento: Momento): Fila {
  if (momento === 'proximas') return { spot: s, m: s.proximas, alturaMin: s.proximas?.alturaRompiente ?? null, alturaMax: s.proximas?.alturaRompiente ?? null };
  const d = momento === 'hoy' ? s.hoy : s.manana;
  return { spot: s, m: d?.mejor ?? null, alturaMin: d?.alturaMin ?? null, alturaMax: d?.alturaMax ?? null };
}

type Favs = { esFavorito: (id: string) => boolean; alternar: (id: string) => void; favoritos: string[] };

/**
 * Tarjeta de spot: barra de condición a la izquierda (color de la nota), altura grande
 * con referencia corporal, etiqueta de la nota y viento.
 */
export function TarjetaSpot({ f, favoritos, compacta = false }: { f: Fila; favoritos: Favs; compacta?: boolean }) {
  return (
    <a
      href={`#/spot/${f.spot.id}`}
      className="vidrio-plano pulsable flex min-h-[88px] overflow-hidden rounded-3xl [--pulsar:0.98] [--retardo-pulsar:120ms]"
    >
      <span className="w-1.5 shrink-0" style={{ background: f.m ? fondoNota(f.m.nota) : 'var(--c-borde)' }} aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-3 pl-3.5 pr-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[16px] font-semibold leading-tight">{f.spot.nombre}</span>
          {!compacta && <span className="shrink-0 text-[12px] text-tenue">{NOMBRE_CORTO[f.spot.region]}</span>}
        </div>
        {f.m && f.alturaMin !== null ? (
          <>
            <div className="flex min-w-0 items-baseline gap-2">
              <span className="whitespace-nowrap text-[24px] font-bold leading-none tracking-[-0.03em] tabular-nums">
                {textoRango(f.alturaMin, f.alturaMax ?? f.alturaMin)}
                <span className="ml-0.5 text-[14px] font-semibold">m</span>
              </span>
              <span className="truncate text-[12.5px] text-tinta-2">{referenciaCorporal(f.alturaMax ?? f.alturaMin)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px]">
              <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold" style={{ background: fondoNota(f.m.nota), color: textoNota(f.m.nota) }}>
                {num(f.m.nota)} {etiquetaNota(f.m.nota, f.m.limitante, f.m.alturaRompiente)}
              </span>
              <span className="tabular-nums text-tenue">{hh(f.m.horaLocal)}</span>
              {f.m.viento && <Viento {...f.m.viento} compacto />}
            </div>
          </>
        ) : (
          <span className="text-[13px] text-tenue">Sin horas de luz en este periodo</span>
        )}
      </div>
      <div className="flex flex-col items-end justify-between py-2.5 pr-3.5">
        <Estrella activa={favoritos.esFavorito(f.spot.id)} onClick={() => favoritos.alternar(f.spot.id)} nombre={f.spot.nombre} />
        {f.m && <Confianza nivel={f.m.confianza} conTexto={false} />}
      </div>
    </a>
  );
}

const AMBITO: Record<Region, string> = {
  galicia: 'en Galicia',
  cantabrico: 'en el Cantábrico',
  'atlantico-sur': 'en el Atlántico sur',
  mediterraneo: 'en el Mediterráneo',
  baleares: 'en Baleares',
  canarias: 'en Canarias',
};

/** Selector de región con aspecto de píldora (el <select> nativo da la ruleta de iOS). */
function SelectorRegion({ valor, cambiar }: { valor: Region | 'todas'; cambiar: (r: Region | 'todas') => void }) {
  return (
    <label className="vidrio pulsable relative inline-flex h-10 items-center gap-2 rounded-full pl-4 pr-3">
      <span className="text-[16px] font-semibold">{valor === 'todas' ? 'Toda España' : NOMBRE_CORTO[valor]}</span>
      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <select
        aria-label="Región"
        value={valor}
        onChange={(e) => cambiar(e.target.value as Region | 'todas')}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        <option value="todas">Toda España</option>
        {REGIONES.map((r) => (
          <option key={r} value={r}>{NOMBRE_REGION[r]}</option>
        ))}
      </select>
    </label>
  );
}

/** Parte escrito: frase de resumen de la región elegida. */
function Parte({ spots, ambito, emitida }: { spots: ResumenSpotWeb[]; ambito: string; emitida: string }) {
  const t = resumenTexto(spots, ambito);
  if (!t) return null;
  const hace = Math.max(0, Math.round((Date.now() - Date.parse(emitida)) / 3600_000));
  return (
    <section className="vidrio-plano rounded-3xl p-4" aria-label="Resumen">
      <p className="flex items-center gap-2 text-[13px] text-tenue">
        <span className="font-bold tracking-[-0.04em] text-tinta">glassoff</span>
        · actualizado hace {hace === 0 ? 'menos de 1 h' : `${hace} h`}
      </p>
      <p className="mt-1.5 text-[19px] font-bold leading-snug tracking-[-0.02em]">{t.titular}</p>
      {t.detalle && <p className="mt-1 text-[15px] text-tinta-2">{t.detalle}</p>}
    </section>
  );
}

export function ListaSpots({ resumen, favoritos, ahora, emitida }: { resumen: ResumenSpotWeb[]; favoritos: Favs; ahora: number; emitida: string }) {
  // Se conservan al ir a un spot y volver (la lista queda como la dejaste).
  const [region, setRegion] = useSesion<Region | 'todas'>('region', 'todas');
  const [verTodos, setVerTodos] = useSesion('verTodos', false);
  const enRegion = region === 'todas' ? resumen : resumen.filter((s) => s.region === region);
  const favs = enRegion.filter((s) => favoritos.esFavorito(s.id));
  const porNota = [...enRegion].sort((a, b) => (b.proximas?.nota ?? -1) - (a.proximas?.nota ?? -1));
  const destacados = favs.length ? favs : porNota.slice(0, 3);
  const filas = porNota.map((s) => fila(s, 'proximas'));
  const mostradas = verTodos ? filas : filas.slice(0, 8);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 pb-6 pt-4">
      <SelectorRegion valor={region} cambiar={(r) => { setRegion(r); setVerTodos(false); }} />

      <Parte spots={enRegion} ambito={region === 'todas' ? 'en la costa española' : AMBITO[region]} emitida={emitida} />

      <EscalaNotas />

      <Seccion titulo={favs.length ? 'Tus favoritos' : 'Lo mejor ahora'} extra={favs.length ? undefined : 'Fija los tuyos con la estrella'}>
        <div className="desliza -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 pb-1 lg:grid lg:grid-cols-3 lg:overflow-visible">
          {destacados.map((s) => (
            <div key={s.id} className={`shrink-0 snap-start lg:w-auto lg:max-w-none ${destacados.length === 1 ? 'w-full' : 'w-[calc(100%-28px)] max-w-[420px]'}`}>
              <TarjetaGrande s={s} favorito={favoritos.esFavorito(s.id)} onFavorito={() => favoritos.alternar(s.id)} ahora={ahora} />
            </div>
          ))}
        </div>
      </Seccion>

      <Seccion titulo={region === 'todas' ? 'Toda la costa' : NOMBRE_REGION[region]} extra={`${filas.length} spots · ahora`}>
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {mostradas.map((f) => (
            <TarjetaSpot key={f.spot.id} f={f} favoritos={favoritos} compacta={region !== 'todas'} />
          ))}
        </div>
        {!verTodos && filas.length > 8 && (
          <button onClick={() => setVerTodos(true)} className="vidrio pulsable mt-2 h-12 w-full rounded-full text-[14px] font-semibold">
            Ver los {filas.length} spots
          </button>
        )}
      </Seccion>
    </div>
  );
}

export function Favoritos({ resumen, favoritos, ahora }: { resumen: ResumenSpotWeb[]; favoritos: Favs; ahora: number }) {
  const favs = resumen.filter((s) => favoritos.esFavorito(s.id));
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-4">
      <h1 className="text-[30px] font-bold tracking-[-0.03em]">Favoritos</h1>
      {favs.length === 0 ? (
        <p className="vidrio-plano rounded-3xl p-5 text-[14px] text-tinta-2">
          Aún no tienes favoritos. Marca la estrella de un spot para verlo aquí.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {favs.map((s) => (
            <TarjetaGrande key={s.id} s={s} favorito onFavorito={() => favoritos.alternar(s.id)} ahora={ahora} />
          ))}
        </div>
      )}
    </div>
  );
}

function Seccion({ titulo, extra, children }: { titulo: string; extra?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2.5 flex items-baseline justify-between gap-3">
        <span className="whitespace-nowrap text-[22px] font-bold tracking-[-0.03em]">{titulo}</span>
        {extra && <span className="truncate text-right text-[12.5px] text-tenue">{extra}</span>}
      </h2>
      {children}
    </section>
  );
}
