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
      <div role="tablist" aria-label="Momento" className="vidrio vidrio-fuerte absolute left-3 top-3 z-10 flex gap-1 rounded-full p-1">
        {OPCIONES.map((o) => (
          <button
            key={o.id}
            role="tab"
            aria-selected={momento === o.id}
            onClick={() => setMomento(o.id)}
            className={`pulsable h-8 rounded-full px-3.5 text-[13px] font-semibold ${momento === o.id ? 'vidrio-lente text-tinta' : 'text-tinta-2'}`}
          >
            {o.texto}
          </button>
        ))}
      </div>
      {f && (
        <div className="vidrio vidrio-fuerte absolute inset-x-3 bottom-3 z-20 mx-auto max-w-md rounded-[30px] p-2">
          <TarjetaSpot f={f} favoritos={favoritos} />
          <div className="mt-2 flex gap-2">
            <a href={`#/spot/${f.spot.id}`} className="pulsable flex h-11 flex-1 items-center justify-center rounded-full bg-tinta text-[15px] font-semibold text-fondo">
              Ver previsión
            </a>
            <button onClick={() => setElegido(null)} className="vidrio-lente pulsable h-11 rounded-full px-4 text-[15px] font-medium text-tinta-2">
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
