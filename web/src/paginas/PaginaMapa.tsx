import { useMemo, useState } from 'react';
import type { ResumenSpotWeb } from '@core/web.ts';
import { Lente } from '../componentes/basicos.tsx';
import { Mapa } from '../componentes/Mapa.tsx';
import { useIndicador, vibrar } from '../movimiento.ts';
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
  const segmentos = useIndicador<HTMLDivElement>(OPCIONES.findIndex((o) => o.id === momento));

  return (
    <div className="relative h-[calc(100dvh-52px-env(safe-area-inset-top)-64px-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-52px)]">
      <Mapa puntos={puntos} tema={tema} onElegir={setElegido} className="h-full w-full" />
      <div ref={segmentos.caja} role="tablist" aria-label="Momento" className="vidrio vidrio-fuerte absolute left-3 top-3 z-10 flex gap-1 rounded-full p-1">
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
      {f && (
        <div key={f.spot.id} className="vidrio vidrio-fuerte subir absolute inset-x-3 bottom-3 z-20 mx-auto max-w-md rounded-[30px] p-2">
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
