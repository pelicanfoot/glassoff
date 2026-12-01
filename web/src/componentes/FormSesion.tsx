import { useMemo, useState } from 'react';
import { REFERENCIAS_TAMANO } from '@core/sesiones.ts';
import { nivelDeNota } from '@core/valoracion/escala.ts';
import { crearSesion, type NuevaSesionWeb } from '../api.ts';
import type { PerfilUsuario } from '../estado.ts';
import { fondoNota, textoNota } from './basicos.tsx';

export interface SpotOpcion {
  id: string;
  nombre: string;
  zonaHoraria: string;
}

const VIENTOS: Array<{ id: NonNullable<NuevaSesionWeb['viento']>; texto: string }> = [
  { id: 'calma', texto: 'Calma' },
  { id: 'terral', texto: 'Terral' },
  { id: 'cruzado', texto: 'Cruzado' },
  { id: 'de-mar', texto: 'De mar' },
];
const DURACIONES = [60, 90, 120, 180];

/** Fecha y hora locales de `zona` → instante UTC (ISO). Resuelve el desfase con Intl. */
export function localAUtc(fecha: string, hora: string, zona: string): string {
  const aprox = Date.parse(`${fecha}T${hora}:00Z`);
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(aprox))
    .reduce<Record<string, string>>((o, p) => ({ ...o, [p.type]: p.value }), {});
  const comoLocal = Date.parse(`${partes.year}-${partes.month}-${partes.day}T${partes.hour}:${partes.minute}:00Z`);
  return new Date(aprox - (comoLocal - aprox)).toISOString();
}

/** Hoja inferior para registrar "cómo estuvo de verdad" una sesión. */
export function FormSesion({
  spots,
  spotInicial,
  perfil,
  onCerrar,
  onGuardada,
}: {
  spots: SpotOpcion[];
  spotInicial?: string;
  perfil: PerfilUsuario;
  onCerrar: () => void;
  onGuardada: () => void;
}) {
  const hoy = new Date();
  const [spotId, setSpotId] = useState(spotInicial ?? '');
  const [filtro, setFiltro] = useState('');
  const [fecha, setFecha] = useState(hoy.toLocaleDateString('en-CA'));
  const [hora, setHora] = useState(`${String(Math.max(6, hoy.getHours() - 2)).padStart(2, '0')}:00`);
  const [duracion, setDuracion] = useState(90);
  const [nota, setNota] = useState<number | null>(null);
  const [tamano, setTamano] = useState<string | null>(null);
  const [viento, setViento] = useState<NuevaSesionWeb['viento']>(null);
  const [comentario, setComentario] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const spot = spots.find((s) => s.id === spotId);
  const norm = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const candidatos = useMemo(() => (filtro ? spots.filter((s) => norm(s.nombre).includes(norm(filtro))).slice(0, 6) : []), [filtro, spots]);
  const listo = spot && nota !== null && tamano !== null;

  const guardar = async () => {
    if (!spot || nota === null || !tamano) return;
    setGuardando(true);
    setError(null);
    try {
      await crearSesion(
        { spotId: spot.id, inicio: localAUtc(fecha, hora, spot.zonaHoraria), duracionMin: duracion, notaReal: nota, tamano, viento, comentario },
        perfil,
      );
      onGuardada();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  const etiqueta = 'mb-1.5 block text-[12px] font-semibold uppercase tracking-wide text-tenue';
  const chip = (activo: boolean) => `h-9 rounded-full px-3 text-[13px] font-medium ${activo ? 'bg-tinta text-fondo' : 'text-tinta-2 ring-1 ring-borde'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal="true" aria-label="Registrar sesión" onClick={onCerrar}>
      <div
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-fondo px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-borde sm:hidden" />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[20px] font-bold tracking-tight">¿Cómo estuvo de verdad?</h2>
          <button onClick={onCerrar} className="h-9 px-2 text-[14px] text-tenue">Cancelar</button>
        </div>

        <div className="space-y-5">
          <section>
            <label className={etiqueta} htmlFor="spot">Spot</label>
            {spot ? (
              <div className="flex items-center justify-between rounded-xl px-3 py-2.5 ring-1 ring-borde">
                <span className="text-[15px] font-semibold">{spot.nombre}</span>
                <button className="text-[13px] font-medium text-tenue" onClick={() => setSpotId('')}>Cambiar</button>
              </div>
            ) : (
              <>
                <input
                  id="spot"
                  value={filtro}
                  onChange={(e) => setFiltro(e.target.value)}
                  placeholder="Busca un spot…"
                  className="h-11 w-full rounded-xl bg-superficie px-3 text-[15px] ring-1 ring-borde outline-none focus:ring-tinta"
                  autoComplete="off"
                />
                {candidatos.length > 0 && (
                  <ul className="mt-1 overflow-hidden rounded-xl ring-1 ring-borde">
                    {candidatos.map((s) => (
                      <li key={s.id}>
                        <button className="w-full bg-superficie px-3 py-2.5 text-left text-[14px] hover:bg-superficie-2" onClick={() => { setSpotId(s.id); setFiltro(''); }}>
                          {s.nombre}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>

          <section className="grid grid-cols-[1fr_auto] gap-3">
            <div>
              <label className={etiqueta} htmlFor="fecha">Cuándo</label>
              <div className="flex gap-2">
                <input id="fecha" type="date" value={fecha} max={hoy.toLocaleDateString('en-CA')} onChange={(e) => setFecha(e.target.value)} className="h-11 min-w-0 flex-1 rounded-xl bg-superficie px-2 text-[15px] ring-1 ring-borde" />
                <input type="time" step={900} value={hora} onChange={(e) => setHora(e.target.value)} aria-label="Hora de inicio" className="h-11 w-[92px] rounded-xl bg-superficie px-2 text-[15px] ring-1 ring-borde" />
              </div>
            </div>
            <div>
              <label className={etiqueta} htmlFor="duracion">Duración</label>
              <select id="duracion" value={duracion} onChange={(e) => setDuracion(Number(e.target.value))} className="h-11 rounded-xl bg-superficie px-2 text-[15px] ring-1 ring-borde">
                {DURACIONES.map((d) => (
                  <option key={d} value={d}>{d < 60 ? `${d} min` : `${d / 60} h`.replace('.5', ',5')}</option>
                ))}
              </select>
            </div>
          </section>

          <section>
            <span className={etiqueta}>Nota real</span>
            <div className="grid grid-cols-6 gap-1.5" role="radiogroup" aria-label="Nota real">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  role="radio"
                  aria-checked={nota === n}
                  aria-label={`${n}: ${nivelDeNota(n).etiqueta}`}
                  onClick={() => setNota(n)}
                  className={`h-12 rounded-xl text-[17px] font-bold ${nota === n ? 'ring-2 ring-tinta ring-offset-2 ring-offset-[var(--c-fondo)]' : ''}`}
                  style={{ background: fondoNota(n), color: textoNota(n) }}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="mt-1.5 h-4 text-[12.5px] text-tinta-2">{nota !== null ? nivelDeNota(nota).etiqueta : 'Con la misma escala que la app'}</p>
          </section>

          <section>
            <span className={etiqueta}>Tamaño de las olas</span>
            <div className="flex flex-wrap gap-1.5">
              {REFERENCIAS_TAMANO.map((r) => (
                <button key={r.id} onClick={() => setTamano(r.id)} className={chip(tamano === r.id)} aria-pressed={tamano === r.id}>
                  {r.texto}
                </button>
              ))}
            </div>
          </section>

          <section>
            <span className={etiqueta}>Viento</span>
            <div className="flex flex-wrap gap-1.5">
              {VIENTOS.map((v) => (
                <button key={v.id} onClick={() => setViento(viento === v.id ? null : v.id)} className={chip(viento === v.id)} aria-pressed={viento === v.id}>
                  {v.texto}
                </button>
              ))}
            </div>
          </section>

          <section>
            <label className={etiqueta} htmlFor="comentario">Comentario</label>
            <textarea
              id="comentario"
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              rows={2}
              placeholder="Bancos, corrientes, gente, marea…"
              className="w-full rounded-xl bg-superficie px-3 py-2 text-[15px] ring-1 ring-borde outline-none focus:ring-tinta"
            />
          </section>

          {error && <p className="text-[13px] text-mal">{error}</p>}
          <button
            onClick={guardar}
            disabled={!listo || guardando}
            className="h-12 w-full rounded-xl bg-marca text-[16px] font-semibold text-[var(--c-superficie)] disabled:opacity-40"
          >
            {guardando ? 'Guardando…' : 'Guardar sesión'}
          </button>
        </div>
      </div>
    </div>
  );
}
