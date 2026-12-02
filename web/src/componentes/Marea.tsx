import type { PrevisionSpotWeb } from '@core/web.ts';
import { horaLocal, num } from '../formato.ts';
import { useAncho } from './GraficoDia.tsx';

/** Curva de marea entre `desde` y `hasta` (ms), con pleamares, bajamares y la hora actual. */
export function CurvaMarea({ prev, ahora, desde, hasta }: { prev: PrevisionSpotWeb; ahora: number; desde: number; hasta: number }) {
  const [ref, W] = useAncho<HTMLDivElement>();
  const zona = prev.spot.zonaHoraria;
  const puntos = prev.horas
    .filter((h) => h.marea && Date.parse(h.tiempo) >= desde && Date.parse(h.tiempo) <= hasta)
    .map((h) => ({ t: Date.parse(h.tiempo), v: h.marea!.nivel }));
  if (puntos.length < 4) return <p className="text-[13px] text-tenue">Sin datos de marea para este día.</p>;
  const H = 130;
  const M = { izq: 6, der: 6, sup: 24, inf: 22 };
  const t0 = puntos[0]!.t;
  const t1 = puntos.at(-1)!.t;
  const vmin = Math.min(...puntos.map((p) => p.v));
  const vmax = Math.max(...puntos.map((p) => p.v));
  const x = (t: number) => M.izq + ((t - t0) / (t1 - t0)) * (W - M.izq - M.der);
  const y = (v: number) => M.sup + (1 - (v - vmin) / (vmax - vmin || 1)) * (H - M.sup - M.inf);
  const linea = puntos.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = `${linea} L${x(t1)},${H - M.inf} L${x(t0)},${H - M.inf} Z`;
  const extremos = prev.mareas.filter((e) => Date.parse(e.tiempo) >= t0 && Date.parse(e.tiempo) <= t1);
  // Rótulos de pleamar/bajamar (centro y línea base), para que "ahora" no se monte encima.
  const rotulos = extremos.map((e) => {
    const alta = e.tipo === 'pleamar';
    return { e, alta, x: Math.min(Math.max(x(Date.parse(e.tiempo)), 24), W - 24), y: alta ? y(e.nivel) - 9 : y(e.nivel) + 17 };
  });
  const xa = x(ahora);
  const candidatos: Array<{ x: number; y: number; ancla: 'middle' | 'start' | 'end' }> = [
    { x: xa, y: M.sup - 8, ancla: 'middle' },
    { x: xa, y: H - 4, ancla: 'middle' },
    xa > W / 2 ? { x: xa - 5, y: M.sup - 8, ancla: 'end' } : { x: xa + 5, y: M.sup - 8, ancla: 'start' },
  ];
  const libre = (c: (typeof candidatos)[number]) => {
    const centro = c.ancla === 'middle' ? c.x : c.ancla === 'start' ? c.x + 16 : c.x - 16;
    return rotulos.every((r) => Math.abs(r.x - centro) > 40 || Math.abs(r.y - c.y) > 13);
  };
  const rotuloAhora = candidatos.find(libre) ?? candidatos[2]!;

  return (
    <figure ref={ref}>
      {W > 0 && (
        <svg width={W} height={H} className="block" role="img" aria-label="Curva de marea">
          <path d={area} fill="var(--c-marca)" opacity="0.12" />
          <path d={linea} fill="none" stroke="var(--c-marca)" strokeWidth="2" />
          {ahora >= t0 && ahora <= t1 && (
            <g>
              <line x1={x(ahora)} x2={x(ahora)} y1={M.sup - 4} y2={H - M.inf} stroke="var(--c-tinta)" strokeDasharray="3 3" />
              <text x={rotuloAhora.x} y={rotuloAhora.y} textAnchor={rotuloAhora.ancla} className="fill-tinta text-[11px] font-semibold">ahora</text>
            </g>
          )}
          {rotulos.map(({ e, alta, x: xr, y: yr }) => {
            const t = Date.parse(e.tiempo);
            return (
              <g key={e.tiempo}>
                <circle cx={x(t)} cy={y(e.nivel)} r="3.5" fill="var(--c-superficie)" stroke="var(--c-marca)" strokeWidth="2" />
                <text x={xr} y={yr} textAnchor="middle" className="fill-tinta-2 text-[11px] font-medium tabular-nums">
                  {alta ? '▲' : '▼'} {horaLocal(e.tiempo, zona)}
                </text>
              </g>
            );
          })}
        </svg>
      )}
      <figcaption className="mt-1 text-[12px] text-tenue">
        ▲ pleamar · ▼ bajamar · rango {num(vmax - vmin)} m. Modelo a ~8 km: horas orientativas, menos fiable en rías y bahías.
      </figcaption>
    </figure>
  );
}
