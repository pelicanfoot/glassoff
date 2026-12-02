/**
 * Detalle del spot por horas: trenes de swell, viento con rachas y luz, neopreno, cuándo
 * funciona el spot y la boya de las últimas 48 h.
 */
import type { HoraWeb } from '@core/web.ts';
import type { Spot } from '@core/spots.ts';
import { salidaPuestaSol } from '@core/sol.ts';
import { useSerieBoya } from '../api.ts';
import { cardinal, hh, horaLocal, num } from '../formato.ts';
import { useAncho } from './GraficoDia.tsx';

/** Flecha en SVG que apunta hacia donde va (viento u oleaje que viene de `desde`). */
function FlechaSvg({ x, y, desde, color, tam = 1 }: { x: number; y: number; desde: number; color: string; tam?: number }) {
  return (
    <path
      d="M0,-6 L4.2,4 L0,1.8 L-4.2,4 Z"
      transform={`translate(${x},${y}) rotate(${desde + 180}) scale(${tam})`}
      fill={color}
      aria-hidden="true"
    />
  );
}

const SERIES = [
  { tipo: 'swell-1', nombre: 'Swell principal', color: 'var(--s1)' },
  { tipo: 'swell-2', nombre: 'Swell secundario', color: 'var(--s2)' },
  { tipo: 'mar-de-viento', nombre: 'Mar de viento', color: 'var(--s3)' },
] as const;

/**
 * Trenes de oleaje del día por separado (como la pestaña "Swells" de las apps de surf): altura
 * de cada uno a lo largo del día y, en la leyenda, su periodo y dirección a la hora elegida.
 */
export function GraficoSwells({ horas, seleccion }: { horas: HoraWeb[]; seleccion: HoraWeb | undefined }) {
  const [ref, W] = useAncho<HTMLDivElement>();
  if (horas.length < 2) return null;
  const H = 120;
  const M = { izq: 28, der: 8, sup: 8, inf: 20 };
  const alturas = horas.flatMap((h) => h.componentes.map((c) => c.altura));
  const ymax = Math.max(0.5, Math.ceil(Math.max(0, ...alturas) * 2) / 2);
  const n = horas.length;
  const x = (i: number) => M.izq + (i / (n - 1)) * (W - M.izq - M.der);
  const y = (v: number) => M.sup + (1 - v / ymax) * (H - M.sup - M.inf);
  const iSel = seleccion ? horas.findIndex((h) => h.tiempo === seleccion.tiempo) : -1;
  const lineas = SERIES.map((s) => {
    const pts = horas.map((h, i) => {
      const c = h.componentes.find((k) => k.tipo === s.tipo);
      return c ? { i, v: c.altura } : null;
    });
    let d = '';
    let abierto = false;
    for (const p of pts) {
      if (!p) {
        abierto = false;
        continue;
      }
      d += `${abierto ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`;
      abierto = true;
    }
    return { ...s, d, hay: pts.some(Boolean) };
  }).filter((s) => s.hay);
  const marcas = [0, ymax / 2, ymax];

  return (
    <figure ref={ref}>
      {W > 0 && (
        <svg width={W} height={H} className="block" role="img" aria-label="Altura de cada tren de oleaje a lo largo del día">
          {marcas.map((m) => (
            <g key={m}>
              <line x1={M.izq} x2={W - M.der} y1={y(m)} y2={y(m)} stroke="var(--c-borde)" strokeDasharray={m ? '2 4' : undefined} />
              <text x={M.izq - 6} y={y(m) + 4} textAnchor="end" className="fill-tenue text-[10px] tabular-nums">{num(m)}</text>
            </g>
          ))}
          {horas.map((h, i) =>
            h.hora % 3 === 0 ? (
              <text key={h.tiempo} x={x(i)} y={H - 4} textAnchor="middle" className="fill-tenue text-[10px] tabular-nums">{h.hora}h</text>
            ) : null,
          )}
          {iSel >= 0 && <line x1={x(iSel)} x2={x(iSel)} y1={M.sup} y2={H - M.inf} stroke="var(--c-tinta)" strokeOpacity="0.35" />}
          {lineas.map((l) => (
            <path key={l.tipo} d={l.d} fill="none" stroke={l.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {iSel >= 0 &&
            lineas.map((l) => {
              const c = horas[iSel]!.componentes.find((k) => k.tipo === l.tipo);
              return c ? <circle key={l.tipo} cx={x(iSel)} cy={y(c.altura)} r="4" fill={l.color} stroke="var(--c-superficie)" strokeWidth="2" /> : null;
            })}
        </svg>
      )}
      <ul className="mt-2 space-y-1.5">
        {lineas.map((l) => {
          const c = seleccion?.componentes.find((k) => k.tipo === l.tipo);
          return (
            <li key={l.tipo} className="flex items-center gap-2 text-[13px]">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: l.color }} />
              <span className="min-w-0 flex-1 text-tinta-2">{l.nombre}</span>
              {c ? (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <strong>{num(c.altura)} m</strong> · {num(c.periodo, 0)} s ·
                  <svg viewBox="-8 -8 16 16" className="h-3.5 w-3.5" aria-hidden="true">
                    <FlechaSvg x={0} y={0} desde={c.direccion} color="currentColor" tam={0.9} />
                  </svg>
                  {cardinal(c.direccion)}
                </span>
              ) : (
                <span className="text-tenue">—</span>
              )}
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

const COLOR_TIPO = { calma: 'var(--v-bien)', offshore: 'var(--v-bien)', cruzado: 'var(--v-medio)', onshore: 'var(--v-mal)' } as const;

/** Salida y puesta del sol del día, y la luz útil (crepúsculo civil, ~30 min antes y después). */
export function luzDelDia(fecha: string, lat: number, lon: number, zona: string) {
  const sol = salidaPuestaSol(new Date(`${fecha}T12:00:00Z`), lat, lon);
  if (!sol) return null;
  const crep = 28 * 60_000;
  const f = (d: Date) => horaLocal(d.toISOString(), zona);
  return {
    primeraLuz: f(new Date(sol.salida.getTime() - crep)),
    salida: f(sol.salida),
    puesta: f(sol.puesta),
    ultimaLuz: f(new Date(sol.puesta.getTime() + crep)),
  };
}

/** Viento por horas: barras de velocidad (color = terral, cruzado o de mar), rachas y dirección. */
export function GraficoViento({ horas, seleccion }: { horas: HoraWeb[]; seleccion: HoraWeb | undefined }) {
  const [ref, W] = useAncho<HTMLDivElement>();
  const conViento = horas.filter((h) => h.viento);
  if (conViento.length < 2) return <p className="text-[13px] text-tenue">Sin datos de viento para este día.</p>;
  const H = 132;
  const M = { izq: 28, der: 8, sup: 10, inf: 40 };
  const vmax = Math.max(20, Math.ceil(Math.max(...conViento.map((h) => h.viento!.rachas ?? h.viento!.velocidad)) / 10) * 10);
  const n = horas.length;
  const paso = (W - M.izq - M.der) / n;
  const x = (i: number) => M.izq + i * paso + paso / 2;
  const y = (v: number) => M.sup + (1 - v / vmax) * (H - M.sup - M.inf);
  const base = H - M.inf;
  const ancho = Math.max(3, paso - 3);

  return (
    <figure ref={ref}>
      {W > 0 && (
        <svg width={W} height={H} className="block" role="img" aria-label="Viento y rachas por horas">
          {[0, vmax / 2, vmax].map((m) => (
            <g key={m}>
              <line x1={M.izq} x2={W - M.der} y1={y(m)} y2={y(m)} stroke="var(--c-borde)" strokeDasharray={m ? '2 4' : undefined} />
              <text x={M.izq - 6} y={y(m) + 4} textAnchor="end" className="fill-tenue text-[10px] tabular-nums">{m}</text>
            </g>
          ))}
          {horas.map((h, i) => {
            if (!h.viento) return null;
            const sel = seleccion?.tiempo === h.tiempo;
            const color = COLOR_TIPO[h.viento.tipo];
            return (
              <g key={h.tiempo} opacity={h.deDia ? 1 : 0.4}>
                <rect x={x(i) - ancho / 2} y={y(h.viento.velocidad)} width={ancho} height={base - y(h.viento.velocidad)} rx="2" fill={color} opacity={sel ? 1 : 0.75} />
                {h.viento.rachas !== null && h.viento.rachas > h.viento.velocidad + 2 && (
                  <line x1={x(i) - ancho / 2} x2={x(i) + ancho / 2} y1={y(h.viento.rachas)} y2={y(h.viento.rachas)} stroke={color} strokeWidth="2" strokeLinecap="round" />
                )}
                {h.hora % 3 === 0 && (
                  <>
                    <FlechaSvg x={x(i)} y={base + 11} desde={h.viento.direccion} color={color} />
                    <text x={x(i)} y={H - 4} textAnchor="middle" className="fill-tenue text-[10px] tabular-nums">{h.hora}h</text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {seleccion?.viento && (
        <p className="mt-1 text-[13px] text-tinta-2">
          A las {hh(seleccion.hora)}: <strong className="text-tinta">{Math.round(seleccion.viento.velocidad)} km/h</strong> del {cardinal(seleccion.viento.direccion)}
          {seleccion.viento.rachas !== null && <> · rachas de {Math.round(seleccion.viento.rachas)} km/h</>}
        </p>
      )}
      <p className="mt-1 text-[12px] text-tenue">km/h · barra = viento medio; raya = rachas · verde terral, ámbar cruzado, rojo de mar</p>
    </figure>
  );
}

/** Neopreno recomendado según la temperatura del agua (orientativo; cada uno es más o menos friolero). */
export function neopreno(agua: number | null): { traje: string; extra: string | null } | null {
  if (agua === null) return null;
  if (agua >= 24) return { traje: 'Licra o bañador', extra: null };
  if (agua >= 21) return { traje: 'Shorty o 2/2 mm', extra: null };
  if (agua >= 18) return { traje: '3/2 mm', extra: null };
  if (agua >= 15) return { traje: '4/3 mm', extra: 'escarpines si eres friolero' };
  if (agua >= 12) return { traje: '5/4 mm', extra: 'escarpines' };
  return { traje: '5/4 o 6/5 mm', extra: 'escarpines, guantes y capucha' };
}

const MAREA_TEXTO = {
  baja: 'con marea baja',
  'baja-media': 'de bajamar a media marea',
  media: 'a media marea',
  'media-alta': 'de media marea a pleamar',
  alta: 'con marea alta',
  todas: 'con cualquier marea',
} as const;

/** "Cuándo funciona" en una frase, a partir de la ficha del spot. */
export function cuandoFunciona(spot: Spot): string {
  const swell = `swell del ${cardinal(spot.ventanaSwell.desde)} al ${cardinal(spot.ventanaSwell.hasta)}`;
  const viento = `viento del ${cardinal(spot.vientoOffshore)} (terral) o calma`;
  const marea = spot.marea ? MAREA_TEXTO[spot.marea.preferencia] : 'sin que importe la marea';
  return `Funciona con ${swell}, ${viento} y ${marea}.`;
}

/**
 * Boya en las últimas 48 h: altura medida y su tendencia (¿está entrando el swell o bajando?).
 * Una sola escala (altura); el periodo va en texto para no mezclar dos ejes.
 */
export function GraficoBoya({ id, zona }: { id: string; zona: string }) {
  const { datos } = useSerieBoya(id);
  const [ref, W] = useAncho<HTMLDivElement>();
  const serie = (datos?.serie ?? []).filter((p) => p.hs !== null) as Array<{ t: string; hs: number; tp: number | null; tm: number | null }>;
  if (serie.length < 3) return null;
  const H = 96;
  const M = { izq: 28, der: 8, sup: 8, inf: 18 };
  const t0 = Date.parse(serie[0]!.t);
  const t1 = Date.parse(serie.at(-1)!.t);
  const hmax = Math.max(1, Math.ceil(Math.max(...serie.map((p) => p.hs)) * 2) / 2);
  const x = (t: number) => M.izq + ((t - t0) / (t1 - t0 || 1)) * (W - M.izq - M.der);
  const y = (v: number) => M.sup + (1 - v / hmax) * (H - M.sup - M.inf);
  const linea = serie.map((p, i) => `${i ? 'L' : 'M'}${x(Date.parse(p.t)).toFixed(1)},${y(p.hs).toFixed(1)}`).join(' ');
  const area = `${linea} L${x(t1)},${H - M.inf} L${x(t0)},${H - M.inf} Z`;

  // Tendencia: media de las últimas 6 h frente a las 6 h anteriores.
  const media = (desde: number, hasta: number) => {
    const v = serie.filter((p) => Date.parse(p.t) > desde && Date.parse(p.t) <= hasta).map((p) => p.hs);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const reciente = media(t1 - 6 * 3600_000, t1);
  const anterior = media(t1 - 12 * 3600_000, t1 - 6 * 3600_000);
  const dif = reciente !== null && anterior !== null ? reciente - anterior : null;
  const tendencia = dif === null ? null : dif > 0.15 ? 'subiendo' : dif < -0.15 ? 'bajando' : 'estable';
  const ultimo = serie.at(-1)!;
  const periodo = (p: { tp: number | null; tm: number | null }) => p.tp ?? p.tm;
  const pAntes = serie.find((p) => Date.parse(p.t) >= t1 - 12 * 3600_000);

  return (
    <figure ref={ref} className="mt-3">
      {tendencia && (
        <p className="mb-1 text-[13px]">
          <strong>{tendencia === 'subiendo' ? '↗ Está subiendo' : tendencia === 'bajando' ? '↘ Está bajando' : '→ Estable'}</strong>
          <span className="text-tinta-2">
            {' '}
            · {num(ultimo.hs)} m ahora
            {pAntes && periodo(pAntes) !== null && periodo(ultimo) !== null && <>, periodo de {num(periodo(pAntes), 0)} a {num(periodo(ultimo), 0)} s en 12 h</>}
          </span>
        </p>
      )}
      {W > 0 && (
        <svg width={W} height={H} className="block" role="img" aria-label="Altura medida por la boya en las últimas 48 horas">
          {[0, hmax].map((m) => (
            <g key={m}>
              <line x1={M.izq} x2={W - M.der} y1={y(m)} y2={y(m)} stroke="var(--c-borde)" strokeDasharray={m ? '2 4' : undefined} />
              <text x={M.izq - 6} y={y(m) + 4} textAnchor="end" className="fill-tenue text-[10px] tabular-nums">{num(m)}</text>
            </g>
          ))}
          <path d={area} fill="var(--s1)" opacity="0.15" />
          <path d={linea} fill="none" stroke="var(--s1)" strokeWidth="2" strokeLinejoin="round" />
          <circle cx={x(t1)} cy={y(ultimo.hs)} r="3.5" fill="var(--s1)" stroke="var(--c-superficie)" strokeWidth="2" />
          <text x={M.izq} y={H - 3} className="fill-tenue text-[10px]">hace 48 h</text>
          <text x={W - M.der} y={H - 3} textAnchor="end" className="fill-tenue text-[10px]">{horaLocal(ultimo.t, zona)}</text>
        </svg>
      )}
    </figure>
  );
}
