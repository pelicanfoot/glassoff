import type { HoraWeb } from '@core/web.ts';
import { diaCorto, num } from '../formato.ts';
import { useAncho } from './GraficoDia.tsx';

/**
 * Dispersión entre modelos: banda min–máx de la altura total en mar abierto de los 4 modelos
 * de oleaje y la media. Una banda ancha = modelos en desacuerdo = menos confianza.
 */
export function BandaModelos({ horas }: { horas: HoraWeb[] }) {
  const [ref, W] = useAncho<HTMLElement>();
  const pts = horas
    .map((h, i) => {
      const hs = h.modelosOleaje.map((m) => m.altura).filter((v): v is number => v !== null);
      return hs.length >= 2 ? { i, min: Math.min(...hs), max: Math.max(...hs), media: hs.reduce((s, v) => s + v, 0) / hs.length, h } : null;
    })
    .filter((p) => p !== null);
  if (pts.length < 4) return null;
  const H = 130;
  const M = { izq: 30, der: 6, sup: 8, inf: 18 };
  const vmax = Math.ceil(Math.max(...pts.map((p) => p.max)) * 2) / 2;
  const x = (i: number) => M.izq + (i / (horas.length - 1)) * (W - M.izq - M.der);
  const y = (v: number) => M.sup + (1 - v / vmax) * (H - M.sup - M.inf);
  const sup = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.max).toFixed(1)}`).join(' ');
  const inf = [...pts].reverse().map((p) => `L${x(p.i).toFixed(1)},${y(p.min).toFixed(1)}`).join(' ');
  const media = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.media).toFixed(1)}`).join(' ');
  const todos = horas.map((h, i) => (i > 0 && horas[i - 1]!.fecha !== h.fecha ? i : -1)).filter((i) => i > 0);
  const dias = W / Math.max(1, todos.length) < 44 ? todos.filter((_, k) => k % 2 === 0) : todos;
  return (
    <figure ref={ref}>
      {W > 0 && (
      <svg width={W} height={H} className="block" role="img" aria-label="Rango de altura entre modelos de oleaje">
        {[0, vmax / 2, vmax].map((v) => (
          <g key={v}>
            <line x1={M.izq} x2={W - M.der} y1={y(v)} y2={y(v)} stroke="var(--c-borde)" strokeWidth="0.6" />
            <text x={M.izq - 4} y={y(v) + 3.5} textAnchor="end" className="fill-tenue text-[10px] tabular-nums">{num(v)}</text>
          </g>
        ))}
        {dias.map((i) => (
          <g key={i}>
            <line x1={x(i)} x2={x(i)} y1={M.sup} y2={H - M.inf} stroke="var(--c-borde)" strokeWidth="0.6" />
            <text x={x(i) + 3} y={H - 5} className="fill-tenue text-[10px]">{diaCorto(horas[i]!.fecha)}</text>
          </g>
        ))}
        <path d={`${sup} ${inf} Z`} fill="var(--c-marca)" opacity="0.2" />
        <path d={media} fill="none" stroke="var(--c-marca)" strokeWidth="2" />
      </svg>
      )}
      <figcaption className="mt-1 text-[12px] text-tenue">
        Altura total en mar abierto (m): línea = media de MFWAM, GFS-Wave, GWAM y ECMWF WAM; banda = del modelo más bajo al más alto.
      </figcaption>
    </figure>
  );
}
