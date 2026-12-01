import type { Spot } from '@core/spots.ts';
import { normalizar } from '@core/angulos.ts';

/** Rosa con la ventana de swell (sector), la orientación de la playa y el viento terral. */
export function Brujula({ spot, swellActual, vientoActual }: { spot: Spot; swellActual?: number; vientoActual?: number }) {
  const R = 46;
  const c = 60;
  const pto = (g: number, r: number) => [c + r * Math.sin((g * Math.PI) / 180), c - r * Math.cos((g * Math.PI) / 180)] as const;
  const { desde, hasta } = spot.ventanaSwell;
  const ancho = normalizar(hasta - desde);
  const [x1, y1] = pto(desde, R);
  const [x2, y2] = pto(hasta, R);
  const sector = `M${c},${c} L${x1},${y1} A${R},${R} 0 ${ancho > 180 ? 1 : 0} 1 ${x2},${y2} Z`;
  const [ox, oy] = pto(spot.orientacion, R - 8);
  const flecha = (g: number, color: string, r: number) => {
    const [ax, ay] = pto(g, r);
    const [bx, by] = pto(g, r - 16);
    return <line x1={ax} y1={ay} x2={bx} y2={by} stroke={color} strokeWidth="3" strokeLinecap="round" />;
  };
  return (
    <svg viewBox="0 0 120 120" className="h-32 w-32 shrink-0" role="img" aria-label={`Ventana de swell de ${desde}° a ${hasta}°, la playa mira a ${spot.orientacion}°`}>
      <circle cx={c} cy={c} r={R} fill="var(--c-superficie-2)" stroke="var(--c-borde)" />
      <path d={sector} fill="var(--c-marca)" opacity="0.22" />
      {['N', 'E', 'S', 'O'].map((t, i) => {
        const [tx, ty] = pto(i * 90, R + 9);
        return <text key={t} x={tx} y={ty + 3.5} textAnchor="middle" className="fill-tenue text-[10px] font-semibold">{t}</text>;
      })}
      <line x1={c} y1={c} x2={ox} y2={oy} stroke="var(--c-tinta)" strokeWidth="2" />
      <circle cx={c} cy={c} r="3" fill="var(--c-tinta)" />
      {flecha(spot.vientoOffshore, 'var(--v-bien)', R + 2)}
      {swellActual !== undefined && flecha(swellActual, 'var(--c-marca)', R - 2)}
      {vientoActual !== undefined && flecha(vientoActual, 'var(--c-tinta-2)', R - 2)}
    </svg>
  );
}
