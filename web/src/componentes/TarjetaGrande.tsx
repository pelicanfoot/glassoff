import { etiquetaNota, nivelDeNota } from '@core/valoracion/escala.ts';
import type { ResumenSpotWeb } from '@core/web.ts';
import { cardinal, diaCorto, horaLocal, num, textoRango, TEXTO_VIENTO, COLOR_VIENTO } from '../formato.ts';
import { Estrella, Flecha, fondoNota, paso } from './basicos.tsx';
import { FotoAerea } from './FotoAerea.tsx';

/** Barra vertical de nivel: 5 segmentos, rellenos hasta la nota con su color. */
export function BarraNivel({ nota, alto = 46 }: { nota: number; alto?: number }) {
  const n = paso(nota);
  return (
    <span className="flex w-[7px] shrink-0 flex-col-reverse gap-[3px]" style={{ height: alto }} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="flex-1 rounded-full" style={{ background: i <= Math.max(1, n) ? fondoNota(nota) : 'var(--c-superficie-2)' }} />
      ))}
    </span>
  );
}

function tiempoHasta(iso: string, ahora: number): string {
  const min = Math.max(0, Math.round((Date.parse(iso) - ahora) / 60_000));
  const h = Math.floor(min / 60);
  return h ? `en ${h} h ${String(min % 60).padStart(2, '0')}` : `en ${min} min`;
}

/**
 * Tarjeta grande de spot: foto aérea, estado ahora (altura, nivel, viento, marea, agua)
 * y los próximos 5 días con tres tramos (mañana, mediodía, tarde).
 */
export function TarjetaGrande({
  s,
  favorito,
  onFavorito,
  ahora,
}: {
  s: ResumenSpotWeb;
  favorito: boolean;
  onFavorito: () => void;
  ahora: number;
}) {
  const a = s.ahora;
  return (
    <a
      href={`#/spot/${s.id}`}
      className="pulsable relative block overflow-hidden rounded-[28px] [--pulsar:0.975] [--retardo-pulsar:120ms] shadow-[0_18px_40px_-18px_rgba(0,0,0,0.55)] ring-1 ring-black/10"
    >
      {/* La foto ocupa toda la tarjeta; el panel de cristal deja ver el mar desenfocado detrás. */}
      <FotoAerea lat={s.lat} lon={s.lon} alto={560} centroY={84} atribucion="arriba" className="absolute! inset-x-0 top-0" />
      <div className="relative h-[150px]">
        <span className="vidrio-foto absolute right-3 top-3 rounded-full">
          <Estrella activa={favorito} onClick={onFavorito} nombre={s.nombre} clara />
        </span>
      </div>

      <div className="vidrio-plano mx-1.5 mb-1.5 rounded-[22px]">
      <div className="px-4 pb-3 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="truncate text-[20px] font-bold tracking-[-0.02em]">{s.nombre}</h3>
          {s.agua !== null && (
            <span className="vidrio-lente inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-medium tabular-nums">
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-marca" aria-hidden="true">
                <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
              {num(s.agua, 0)}°
            </span>
          )}
        </div>

        <div className="mt-2 flex items-center gap-3">
          {a ? (
            <div className="flex items-center gap-2.5">
              <BarraNivel nota={a.nota} />
              <div>
                <div className="whitespace-nowrap text-[27px] font-bold leading-none tracking-[-0.035em] tabular-nums">
                  {a.alturaRompiente < 0.25 ? 'Plato' : <>{textoRango(a.alturaRompiente, a.alturaRompiente)}<span className="text-[17px]">m</span></>}
                </div>
                <div className="mt-1 text-[13px] font-medium text-tinta-2">
                  {num(a.nota)} · {etiquetaNota(a.nota, a.limitante, a.alturaRompiente)}
                </div>
              </div>
            </div>
          ) : (
            <span className="text-[14px] text-tenue">Sin datos ahora</span>
          )}
          <div className="min-w-0 flex-1 space-y-1.5 text-[13px]">
            {a?.viento && (
              <div className="flex items-center gap-1.5">
                <Flecha desde={a.viento.direccion} className="h-4 w-4 shrink-0" />
                <span className="leading-tight" title={`del ${cardinal(a.viento.direccion)}`}>
                  <span className="tabular-nums">{a.viento.velocidad} km/h</span> ·{' '}
                  <span className={COLOR_VIENTO[a.viento.tipo]}>{TEXTO_VIENTO[a.viento.tipo]}</span>
                </span>
              </div>
            )}
            {s.proximaMarea && (
              <div className="flex items-center gap-1.5">
                <span className="w-4 shrink-0 text-center text-[12px]">{s.proximaMarea.tipo === 'pleamar' ? '▲' : '▼'}</span>
                <span className="leading-tight">
                  <span title={tiempoHasta(s.proximaMarea.tiempo, ahora)}>{s.proximaMarea.tipo === 'pleamar' ? 'Pleamar' : 'Bajamar'} {horaLocal(s.proximaMarea.tiempo, s.zonaHoraria)}</span>
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {s.dias.length > 0 && (
        <div className="grid grid-cols-5 border-t border-[color:var(--vidrio-borde)] px-3 pb-4 pt-3">
          {s.dias.map((d, i) => {
            const sinOla = d.alturaMax === null || d.alturaMax < 0.25;
            return (
              <div key={d.fecha} className="flex flex-col items-center gap-1 text-center">
                <span className="text-[12.5px] text-tinta-2">{i === 0 ? 'Hoy' : diaCorto(d.fecha).split(' ')[0]}</span>
                <span className="whitespace-nowrap text-[12.5px] font-bold tracking-[-0.03em] tabular-nums">
                  {sinOla ? 'Plato' : textoRango(d.alturaMin ?? d.alturaMax!, d.alturaMax!)}
                </span>
                <span className="h-4 text-[11px] tabular-nums text-tenue" title={d.nota !== null ? nivelDeNota(d.nota).etiqueta : undefined}>{d.nota !== null ? num(d.nota) : ''}</span>
                <span className="flex gap-1.5">
                  {d.tramos.map((t, k) =>
                    t.vientoDireccion !== null && t.vientoTipo ? (
                      <Flecha key={k} desde={t.vientoDireccion} className={`h-3 w-3 ${COLOR_VIENTO[t.vientoTipo]}`} titulo={`Viento ${TEXTO_VIENTO[t.vientoTipo].toLowerCase()} del ${cardinal(t.vientoDireccion)}`} />
                    ) : (
                      <span key={k} className="h-3 w-3" />
                    ),
                  )}
                </span>
                <span className="mt-0.5 flex w-full max-w-[64px] gap-[3px] px-1" aria-label={d.tramos.map((t, k) => `${['mañana', 'mediodía', 'tarde'][k]}: ${t.nota === null ? 'sin luz' : nivelDeNota(t.nota).etiqueta}`).join(', ')}>
                  {d.tramos.map((t, k) => (
                    <span key={k} className="h-[5px] flex-1 rounded-full" style={{ background: t.nota === null ? 'var(--c-superficie-2)' : fondoNota(t.nota) }} />
                  ))}
                </span>
              </div>
            );
          })}
        </div>
      )}
      </div>
    </a>
  );
}
