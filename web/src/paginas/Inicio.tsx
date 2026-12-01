import { useState } from 'react';
import { REGIONES, type Region } from '@core/spots.ts';
import { nivelDeNota } from '@core/valoracion/escala.ts';
import type { MomentoWeb, ResumenSpotWeb } from '@core/web.ts';
import { Confianza, Estrella, Viento, fondoNota, textoNota } from '../componentes/basicos.tsx';
import { NOMBRE_REGION, hh, num, referenciaCorporal, textoRango } from '../formato.ts';

export type Momento = 'proximas' | 'hoy' | 'manana';

const OPCIONES: Array<{ id: Momento; texto: string }> = [
  { id: 'proximas', texto: 'Ahora' },
  { id: 'hoy', texto: 'Hoy' },
  { id: 'manana', texto: 'Mañana' },
];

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

function SelectorMomento({ valor, cambiar }: { valor: Momento; cambiar: (m: Momento) => void }) {
  return (
    <div role="tablist" aria-label="Momento" className="flex gap-1.5">
      {OPCIONES.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={valor === o.id}
          onClick={() => cambiar(o.id)}
          className={`h-9 rounded-full px-4 text-[14px] font-semibold transition-colors ${valor === o.id ? 'bg-tinta text-fondo' : 'bg-superficie text-tinta-2 ring-1 ring-borde'}`}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

/**
 * Tarjeta de spot: barra de condición a la izquierda (color de la nota), altura grande
 * con referencia corporal, etiqueta de la nota y viento.
 */
export function TarjetaSpot({ f, favoritos, compacta = false }: { f: Fila; favoritos: Favs; compacta?: boolean }) {
  const n = f.m ? nivelDeNota(f.m.nota) : null;
  return (
    <a
      href={`#/spot/${f.spot.id}`}
      className="flex min-h-[88px] overflow-hidden rounded-xl border border-borde bg-superficie active:scale-[0.99] hover:border-tenue"
    >
      <span className="w-1.5 shrink-0" style={{ background: f.m ? fondoNota(f.m.nota) : 'var(--c-borde)' }} aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-2.5 pl-3 pr-1">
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
              <span className="rounded-md px-1.5 py-0.5 text-[12px] font-semibold" style={{ background: fondoNota(f.m.nota), color: textoNota(f.m.nota) }}>
                {num(f.m.nota)} {n!.etiqueta}
              </span>
              <span className="tabular-nums text-tenue">{hh(f.m.horaLocal)}</span>
              {f.m.viento && <Viento {...f.m.viento} compacto />}
            </div>
          </>
        ) : (
          <span className="text-[13px] text-tenue">Sin horas de luz en este periodo</span>
        )}
      </div>
      <div className="flex flex-col items-center justify-between py-1.5 pr-1">
        <Estrella activa={favoritos.esFavorito(f.spot.id)} onClick={() => favoritos.alternar(f.spot.id)} nombre={f.spot.nombre} />
        {f.m && <Confianza nivel={f.m.confianza} conTexto={false} />}
      </div>
    </a>
  );
}

export function ListaSpots({ resumen, favoritos }: { resumen: ResumenSpotWeb[]; favoritos: Favs }) {
  const [momento, setMomento] = useState<Momento>('proximas');
  const [region, setRegion] = useState<Region | 'todas'>('todas');
  const [abiertas, setAbiertas] = useState<Set<Region>>(new Set());
  const filas = resumen.map((s) => fila(s, momento));
  const favs = filas.filter((f) => favoritos.esFavorito(f.spot.id));
  const mejores = [...filas].filter((f) => f.m).sort((a, b) => b.m!.nota - a.m!.nota).slice(0, 5);
  const regiones = region === 'todas' ? REGIONES : [region];

  return (
    <div className="mx-auto max-w-6xl">
      <div className="sticky top-[52px] z-20 space-y-2.5 border-b border-borde bg-fondo/95 px-4 pb-3 pt-3 backdrop-blur">
        <SelectorMomento valor={momento} cambiar={setMomento} />
        <div className="desliza -mx-4 flex gap-1.5 overflow-x-auto px-4" role="tablist" aria-label="Región">
          {(['todas', ...REGIONES] as const).map((r) => (
            <button
              key={r}
              role="tab"
              aria-selected={region === r}
              onClick={() => setRegion(r)}
              className={`h-8 shrink-0 rounded-full px-3 text-[13px] font-medium ${region === r ? 'bg-marca text-[var(--c-superficie)]' : 'text-tinta-2 ring-1 ring-borde'}`}
            >
              {r === 'todas' ? 'Toda España' : NOMBRE_CORTO[r]}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-7 px-4 py-4">
        {region === 'todas' && favs.length > 0 && (
          <Seccion titulo="Tus favoritos">
            <Carrusel filas={favs} favoritos={favoritos} />
          </Seccion>
        )}
        {region === 'todas' && (
          <Seccion titulo={momento === 'manana' ? 'Lo mejor de mañana' : momento === 'hoy' ? 'Lo mejor de hoy' : 'Lo mejor ahora'}>
            <Carrusel filas={mejores} favoritos={favoritos} />
          </Seccion>
        )}

        {regiones.map((r) => {
          const fs = filas.filter((f) => f.spot.region === r).sort((a, b) => (b.m?.nota ?? -1) - (a.m?.nota ?? -1));
          const abierta = abiertas.has(r) || region !== 'todas';
          const mostradas = abierta ? fs : fs.slice(0, 4);
          return (
            <Seccion key={r} titulo={NOMBRE_REGION[r]} extra={`${fs.length} spots`}>
              <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {mostradas.map((f) => (
                  <TarjetaSpot key={f.spot.id} f={f} favoritos={favoritos} compacta />
                ))}
              </div>
              {!abierta && fs.length > 4 && (
                <button
                  onClick={() => setAbiertas((s) => new Set([...s, r]))}
                  className="mt-2 h-10 w-full rounded-xl text-[14px] font-semibold text-marca ring-1 ring-borde hover:bg-superficie"
                >
                  Ver los {fs.length} spots de {NOMBRE_CORTO[r]}
                </button>
              )}
            </Seccion>
          );
        })}
      </div>
    </div>
  );
}

export function Favoritos({ resumen, favoritos }: { resumen: ResumenSpotWeb[]; favoritos: Favs }) {
  const [momento, setMomento] = useState<Momento>('proximas');
  const filas = resumen.filter((s) => favoritos.esFavorito(s.id)).map((s) => fila(s, momento));
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-4">
      <h1 className="text-[30px] font-bold tracking-[-0.03em]">Favoritos</h1>
      <SelectorMomento valor={momento} cambiar={setMomento} />
      {filas.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-borde p-5 text-[14px] text-tenue">
          Aún no tienes favoritos. Toca la estrella de cualquier spot para tenerlo aquí.
        </p>
      ) : (
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {filas.map((f) => (
            <TarjetaSpot key={f.spot.id} f={f} favoritos={favoritos} />
          ))}
        </div>
      )}
    </div>
  );
}

function Seccion({ titulo, extra, children }: { titulo: string; extra?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2.5 flex items-baseline justify-between">
        <span className="text-[21px] font-bold tracking-[-0.03em]">{titulo}</span>
        {extra && <span className="text-[12.5px] text-tenue">{extra}</span>}
      </h2>
      {children}
    </section>
  );
}

function Carrusel({ filas, favoritos }: { filas: Fila[]; favoritos: Favs }) {
  return (
    <div className="desliza -mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1">
      {filas.map((f) => (
        <div key={f.spot.id} className="w-[82%] max-w-[340px] shrink-0 snap-start">
          <TarjetaSpot f={f} favoritos={favoritos} />
        </div>
      ))}
    </div>
  );
}
