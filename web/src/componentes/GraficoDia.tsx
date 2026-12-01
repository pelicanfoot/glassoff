import { useEffect, useRef, useState } from 'react';
import type { HoraWeb } from '@core/web.ts';
import { nivelDeNota } from '@core/valoracion/escala.ts';
import { cardinal, num } from '../formato.ts';
import { fondoNota } from './basicos.tsx';

/** Ancho real del contenedor (para dibujar a tamaño 1:1 y que el texto no se escale). */
export function useAncho<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [ancho, setAncho] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setAncho(Math.round(e!.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, ancho];
}

const COLOR_VIENTO = { calma: 'var(--v-bien)', offshore: 'var(--v-bien)', cruzado: 'var(--v-medio)', onshore: 'var(--v-mal)' } as const;

/**
 * Gráfico de un día: barras de altura en rompiente (color = nota), y debajo, cada 3 h,
 * el viento (flecha coloreada + km/h) y el swell principal (flecha + altura y periodo).
 * Ocupa el ancho disponible: en móvil no hace falta desplazarse.
 */
export function GraficoDia({
  horas,
  seleccion,
  onSeleccion,
  escalaMax,
}: {
  horas: HoraWeb[];
  seleccion: string | null;
  onSeleccion: (tiempo: string) => void;
  /** Máximo del eje (m), común a todos los días para poder compararlos. */
  escalaMax: number;
}) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const EJE = 28;
  const SUP = 6;
  const ALTO = 150;
  const FILA = 40;
  const W = Math.max(0, ancho - EJE);
  const paso = horas.length ? W / horas.length : 0;
  const y = (m: number) => SUP + ALTO - (m / escalaMax) * ALTO;
  const marcas = Array.from({ length: Math.round(escalaMax / 0.5) + 1 }, (_, i) => i * 0.5);
  const yViento = SUP + ALTO + 18;
  const ySwell = yViento + FILA;
  const yHora = ySwell + FILA - 6;
  const altoTotal = yHora + 8;

  return (
    <div ref={ref} className="w-full">
      {ancho > 0 && (
        <svg width={ancho} height={altoTotal} className="block select-none" role="img" aria-label="Altura de las olas, viento y swell por horas">
          {marcas.map((v) => (
            <g key={v}>
              <line x1={EJE} x2={ancho} y1={y(v)} y2={y(v)} stroke="var(--c-borde)" strokeWidth={v === 0 ? 1 : 0.6} strokeDasharray={v === 0 ? undefined : '2 3'} />
              <text x={EJE - 5} y={y(v) + 3.5} textAnchor="end" className="fill-tenue text-[10px] tabular-nums">
                {num(v)}
              </text>
            </g>
          ))}
          {horas.map((h, i) => {
            const x = EJE + i * paso;
            const top = y(h.alturaRompiente);
            const alto = Math.max(2, SUP + ALTO - top);
            const sel = h.tiempo === seleccion;
            const s = h.componentes.find((c) => c.tipo === 'swell-1') ?? h.componentes[0];
            return (
              <g key={h.tiempo}>
                {!h.deDia && <rect x={x} y={SUP} width={paso} height={ALTO} fill="var(--c-noche)" />}
                {sel && <rect x={x} y={SUP - 4} width={paso} height={altoTotal - SUP} rx="6" fill="var(--c-superficie-2)" stroke="var(--c-tinta)" strokeWidth="1.2" />}
                <path d={barra(x + 1.5, SUP + ALTO - alto, paso - 3, alto, 4)} fill={fondoNota(h.nota)} opacity={h.deDia ? 1 : 0.5} />
                {h.hora % 3 === 0 && (
                  <>
                    {h.viento && (
                      <>
                        <Flechita cx={x + paso / 2} cy={yViento - 6} desde={h.viento.direccion} color={COLOR_VIENTO[h.viento.tipo]} />
                        <text x={x + paso / 2} y={yViento + 15} textAnchor="middle" className="fill-tinta text-[11px] font-semibold tabular-nums">
                          {Math.round(h.viento.velocidad)}
                        </text>
                      </>
                    )}
                    {s && (
                      <>
                        <Flechita cx={x + paso / 2} cy={ySwell - 6} desde={s.direccion} color="var(--c-marca)" />
                        <text x={x + paso / 2} y={ySwell + 15} textAnchor="middle" className="fill-tinta-2 text-[10.5px] tabular-nums">
                          {num(s.periodo, 0)}s
                        </text>
                      </>
                    )}
                    <text x={x + paso / 2} y={yHora} textAnchor="middle" className="fill-tenue text-[10.5px] tabular-nums">
                      {h.hora}h
                    </text>
                  </>
                )}
                <rect
                  x={x}
                  y={0}
                  width={paso}
                  height={altoTotal}
                  fill="transparent"
                  onClick={() => onSeleccion(h.tiempo)}
                  onPointerEnter={(e) => e.pointerType === 'mouse' && onSeleccion(h.tiempo)}
                >
                  <title>{`${h.hora}:00 · ${num(h.alturaRompiente)} m · nota ${num(h.nota)} (${nivelDeNota(h.nota).etiqueta})${h.viento ? ` · viento ${Math.round(h.viento.velocidad)} km/h del ${cardinal(h.viento.direccion)}` : ''}`}</title>
                </rect>
              </g>
            );
          })}
          <text x={2} y={yViento + 4} className="fill-tenue text-[9.5px]">km/h</text>
          <text x={2} y={ySwell + 4} className="fill-tenue text-[9.5px]">swell</text>
        </svg>
      )}
    </div>
  );
}

function barra(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h));
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

function Flechita({ cx, cy, desde, color }: { cx: number; cy: number; desde: number; color: string }) {
  return (
    <g transform={`translate(${cx - 8} ${cy - 8}) rotate(${desde + 180} 8 8)`}>
      <path d="M8 1.5 L12.5 10.5 L8 8.4 L3.5 10.5 Z" fill={color} />
      <path d="M8 8.3 V14.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    </g>
  );
}
