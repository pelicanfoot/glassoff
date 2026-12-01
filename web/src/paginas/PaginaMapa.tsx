import { useMemo, useState } from 'react';
import type { ResumenSpotWeb } from '@core/web.ts';
import { Mapa } from '../componentes/Mapa.tsx';
import { TarjetaSpot, fila, type Momento } from './Inicio.tsx';

const OPCIONES: Array<{ id: Momento; texto: string }> = [
  { id: 'proximas', texto: 'Ahora' },
  { id: 'hoy', texto: 'Hoy' },
  { id: 'manana', texto: 'Mañana' },
];

/** Mapa a pantalla completa. Al tocar un spot aparece su ficha abajo, sin salir del mapa. */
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
  const [elegido, setElegido] = useState<string | null>(null);
  const filas = useMemo(() => resumen.map((s) => fila(s, momento)), [resumen, momento]);
  const puntos = useMemo(() => filas.map((f) => ({ id: f.spot.id, nombre: f.spot.nombre, lat: f.spot.lat, lon: f.spot.lon, nota: f.m?.nota ?? null })), [filas]);
  const f = filas.find((x) => x.spot.id === elegido);

  return (
    <div className="relative h-[calc(100dvh-52px-64px-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-52px)]">
      <Mapa puntos={puntos} tema={tema} onElegir={setElegido} className="h-full w-full" />
      <div role="tablist" aria-label="Momento" className="absolute left-2 top-2 z-10 flex gap-1 rounded-full bg-superficie/90 p-1 shadow-sm ring-1 ring-borde backdrop-blur">
        {OPCIONES.map((o) => (
          <button
            key={o.id}
            role="tab"
            aria-selected={momento === o.id}
            onClick={() => setMomento(o.id)}
            className={`h-8 rounded-full px-3.5 text-[13px] font-semibold ${momento === o.id ? 'bg-tinta text-fondo' : 'text-tinta-2'}`}
          >
            {o.texto}
          </button>
        ))}
      </div>
      {f && (
        <div className="absolute inset-x-2 bottom-2 z-20 mx-auto max-w-md rounded-3xl bg-fondo p-2 shadow-xl ring-1 ring-borde">
          <TarjetaSpot f={f} favoritos={favoritos} />
          <div className="mt-2 flex gap-2">
            <a href={`#/spot/${f.spot.id}`} className="flex h-11 flex-1 items-center justify-center rounded-xl bg-marca text-[15px] font-semibold text-[var(--c-superficie)]">
              Ver previsión
            </a>
            <button onClick={() => setElegido(null)} className="h-11 rounded-xl px-4 text-[15px] font-medium text-tinta-2 ring-1 ring-borde">
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
