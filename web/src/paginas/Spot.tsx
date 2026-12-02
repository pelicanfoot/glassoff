import { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import type { DiaWeb, HoraWeb, PrevisionSpotWeb } from '@core/web.ts';
import type { NombreFactor } from '@core/valoracion/valoracion.ts';
import { etiquetaNota, nivelDeNota } from '@core/valoracion/escala.ts';
import { BandaModelos } from '../componentes/BandaModelos.tsx';
import { Brujula } from '../componentes/Brujula.tsx';
import { ChipNota, Confianza, Estrella, Flecha, Lente, Tarjeta, Viento, fondoNota, textoNota } from '../componentes/basicos.tsx';
import { useDeslizarParaVolver, useIndicador, useTituloGrande, vibrar } from '../movimiento.ts';

// Mapa satélite a pantalla completa: MapLibre se descarga solo al abrirlo.
const MapaSpot = lazy(() => import('../componentes/MapaSpot.tsx'));
import { GraficoDia } from '../componentes/GraficoDia.tsx';
import { GraficoBoya, GraficoSwells, GraficoViento, cuandoFunciona, luzDelDia, neopreno } from '../componentes/Detalle.tsx';
import { useBoya } from '../api.ts';
import { CurvaMarea } from '../componentes/Marea.tsx';
import { FotoAerea } from '../componentes/FotoAerea.tsx';
import { NOMBRE_REGION, cardinal, diaCorto, diaLargo, hh, horaLocal, nombreModelo, num, referenciaCorporal, textoRango, urlComoLlegar } from '../formato.ts';

const NOMBRE_FACTOR: Record<NombreFactor, string> = {
  direccion: 'Dirección del swell',
  tamano: 'Tamaño para tu nivel',
  periodo: 'Periodo',
  viento: 'Viento',
  marea: 'Marea',
};
const NOMBRE_COMPONENTE = { 'swell-1': 'Swell principal', 'swell-2': 'Swell secundario', 'swell-3': 'Swell terciario', 'mar-de-viento': 'Mar de viento', total: 'Oleaje total' } as const;

/** Tramos del día para la barra de condición de cada pestaña. */
const TRAMOS: Array<[string, number, number]> = [
  ['mañana', 6, 11],
  ['mediodía', 11, 16],
  ['tarde', 16, 21],
];

export function Spot({
  prev,
  ahora,
  favorito,
  onFavorito,
  volver = '#/',
}: {
  prev: PrevisionSpotWeb;
  ahora: number;
  favorito: boolean;
  onFavorito: () => void;
  volver?: string;
}) {
  const { spot, horas } = prev;
  const iAhora = Math.max(0, horas.findLastIndex((h) => Date.parse(h.tiempo) <= ahora));
  const actual = horas[iAhora]!;
  const dias = prev.dias.filter((d) => d.fecha >= actual.fecha).slice(0, 7);
  const [fecha, setFecha] = useState(actual.fecha);
  const horasDia = useMemo(() => horas.filter((h) => h.fecha === fecha && h.hora >= 5 && h.hora <= 22), [horas, fecha]);
  const dia = dias.find((d) => d.fecha === fecha);
  const pestanas = useIndicador<HTMLDivElement>(dias.findIndex((d) => d.fecha === fecha));
  const [sel, setSel] = useState<string | null>(null);
  const [mapaAbierto, setMapaAbierto] = useState(false);
  const cerrarMapa = useCallback(() => setMapaAbierto(false), []);
  const hSel = horasDia.find((h) => h.tiempo === sel) ?? horasDia.find((h) => h.tiempo === dia?.mejor?.tiempo) ?? horasDia[0];
  const escalaMax = Math.max(1.5, Math.ceil(Math.max(...horas.map((h) => h.alturaRompiente)) * 2) / 2);
  const inicioDia = Date.parse(`${fecha}T00:00:00Z`) - 2 * 3600_000;
  const luz = luzDelDia(fecha, spot.playa.lat, spot.playa.lon, spot.zonaHoraria);
  const titulo = useTituloGrande<HTMLHeadingElement>(spot.nombre);
  const pantalla = useDeslizarParaVolver<HTMLDivElement>(() => {
    window.location.hash = volver;
  });
  const traje = neopreno(actual.agua);

  return (
    <div ref={pantalla} className="mx-auto max-w-3xl pb-6">
      {/* Cabecera del spot: foto aérea */}
      <div className="px-4 pt-3">
        <div className="pulsable overflow-hidden rounded-3xl ring-1 ring-borde [--pulsar:0.985]">
          <FotoAerea lat={spot.playa.lat} lon={spot.playa.lon} alto={210}>
            {/* Toda la foto abre el mapa satélite (los botones de encima tienen prioridad). */}
            <button
              type="button"
              onClick={() => {
                vibrar();
                setMapaAbierto(true);
              }}
              aria-label="Abrir el mapa satélite del spot"
              className="absolute inset-0 cursor-zoom-in"
            />
            <span className="vidrio-foto pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-semibold">
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
              </svg>
              Mapa
            </span>
            <a href={volver} className="vidrio-foto pulsable absolute left-3 top-3 grid h-10 w-10 place-items-center rounded-full" aria-label="Volver">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </a>
            <span className="vidrio-foto absolute right-3 top-3 rounded-full">
              <Estrella activa={favorito} onClick={onFavorito} nombre={spot.nombre} clara />
            </span>
          </FotoAerea>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 ref={titulo} className="truncate text-[28px] font-bold leading-tight tracking-[-0.03em]">{spot.nombre}</h1>
            <p className="truncate text-[13.5px] text-tenue">{spot.localidad} · {NOMBRE_REGION[spot.region]}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
          {spot.camara && (
            <a
              href={spot.camara.url}
              target="_blank"
              rel="noopener noreferrer"
              title={`Cámara en directo (${spot.camara.fuente})`}
              aria-label={`Ver la cámara en directo (${spot.camara.fuente})`}
              className="vidrio vidrio-fuerte pulsable grid h-10 w-10 shrink-0 place-items-center rounded-full"
            >
              <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="6.5" width="13" height="11" rx="2.5" />
                <path d="m16 10.5 5-3v9l-5-3z" />
              </svg>
            </a>
          )}
          <a
            href={urlComoLlegar(spot.playa.lat, spot.playa.lon, spot.nombre)}
            target="_blank"
            rel="noopener noreferrer"
            className="vidrio vidrio-fuerte pulsable inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full pl-3 pr-3.5 text-[13.5px] font-semibold"
          >
            <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="currentColor" aria-hidden="true">
              <path d="M20.2 3.8a.9.9 0 0 0-1-.2L3.9 10.3a.9.9 0 0 0 .1 1.7l6.3 1.7 1.7 6.3a.9.9 0 0 0 1.7.1l6.7-15.3a.9.9 0 0 0-.2-1z" />
            </svg>
            Cómo llegar
          </a>
          </div>
        </div>
      </div>

      {/* Ahora */}
      <section className="mt-3 px-4" aria-labelledby="ahora">
        <div className="vidrio-plano overflow-hidden rounded-[28px]">
          <div className="flex items-center justify-between px-4 py-2.5" style={{ background: fondoNota(actual.nota), color: textoNota(actual.nota) }}>
            <span id="ahora" className="text-[13px] font-semibold uppercase tracking-wide opacity-90">Ahora · {hh(actual.hora)}</span>
            <span className="text-[15px] font-bold">
              {num(actual.nota)} · {etiquetaNota(actual.nota, actual.limitante, actual.alturaRompiente)}
            </span>
          </div>
          <div className="px-4 pb-4 pt-3">
            <div className="whitespace-nowrap text-[48px] font-bold leading-none tracking-[-0.04em] tabular-nums">
              {textoRango(actual.alturaRompiente, actual.alturaRompiente)}
              <span className="ml-1 text-[24px] font-semibold">m</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-3">
              <span className="truncate text-[15px] font-medium text-tinta-2">{referenciaCorporal(actual.alturaRompiente)}</span>
              <Confianza nivel={actual.confianza.nivel} />
            </div>
            <div className="mt-5 grid grid-cols-2 gap-x-5 gap-y-3">
              <Mini titulo="Swell">
                {actual.componentes[0] ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Flecha desde={actual.componentes[0].direccion} className="h-4 w-4 text-marca" />
                    {num(actual.componentes[0].altura)} m · {num(actual.componentes[0].periodo, 0)} s {cardinal(actual.componentes[0].direccion)}
                  </span>
                ) : '–'}
              </Mini>
              <Mini titulo="Viento">{actual.viento ? <Viento {...actual.viento} compacto /> : '–'}</Mini>
              <Mini titulo="Marea">
                {actual.marea ? `${Math.round(actual.marea.relativa * 100)} % · ${actual.marea.tendencia}` : spot.marea ? 'sin dato' : 'apenas hay'}
              </Mini>
              <Mini titulo="Agua">{actual.agua !== null ? `${num(actual.agua)} °C` : '–'}</Mini>
            </div>
            <details className="group mt-4 border-t border-borde pt-3">
              <summary className="flex cursor-pointer list-none items-center justify-between text-[14px] font-medium">
                <span>Por qué esta nota</span>
                <span className="text-[12.5px] text-tenue group-open:hidden">{actual.limitante ? `Factor limitante: ${NOMBRE_FACTOR[actual.limitante].toLowerCase()}` : 'Ver detalle'}</span>
              </summary>
              <div className="mt-3">
                <Factores h={actual} />
              </div>
            </details>
          </div>
        </div>
        {!spot.verificado && (
          <p className="mt-2 px-1 text-[12px] text-tenue">
            Spot sin verificar (confianza {spot.confianza}): orientación, ventana y marea son estimaciones.
          </p>
        )}
      </section>

      {/* Pestañas de días */}
      <nav className="sticky top-[var(--alto-cabecera)] z-20 mt-5 border-y border-[color:var(--vidrio-borde)] bg-[color:var(--vidrio-fondo)] backdrop-blur-2xl backdrop-saturate-150" aria-label="Días">
        <div ref={pestanas.caja} className="desliza relative flex gap-1 overflow-x-auto overscroll-x-contain px-3 py-2">
          <Lente estilo={pestanas.estilo} animar={pestanas.animar} className="rounded-2xl" />
          {dias.map((d) => (
            <PestanaDia
              key={d.fecha}
              d={d}
              horas={horas}
              hoy={d.fecha === actual.fecha}
              activa={d.fecha === fecha}
              onClick={() => {
                if (d.fecha !== fecha) vibrar();
                setFecha(d.fecha);
                setSel(null);
              }}
            />
          ))}
        </div>
      </nav>

      {/* Día elegido */}
      <section className="space-y-4 px-4 pt-4" aria-label={`Previsión del ${diaLargo(fecha)}`}>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[22px] font-bold tracking-[-0.03em] first-letter:uppercase">{diaLargo(fecha)}</h2>
          {dia?.mejor && (
            <span className="text-right text-[13px] text-tinta-2">
              mejor a las <strong>{hh(dia.mejor.horaLocal)}</strong>
            </span>
          )}
        </div>

        <Tarjeta titulo="Surf" extra={<span className="text-[12px] text-tenue">Toca una hora para ver el detalle</span>}>
          {hSel && <LecturaHora h={hSel} />}
          <div className="mt-3">
            <GraficoDia horas={horasDia} seleccion={hSel?.tiempo ?? null} onSeleccion={setSel} escalaMax={escalaMax} />
          </div>
          <Leyenda />
        </Tarjeta>

        <Tarjeta titulo="Swells" extra={hSel && <span className="text-[12px] text-tenue">a las {hh(hSel.hora)}</span>}>
          <GraficoSwells horas={horasDia} seleccion={hSel} />
        </Tarjeta>

        <Tarjeta titulo="Viento" extra={luz && <span className="text-[12px] tabular-nums text-tenue">☀︎ {luz.salida} – {luz.puesta}</span>}>
          <GraficoViento horas={horasDia} seleccion={hSel} />
          {luz && (
            <p className="mt-2 text-[12.5px] text-tinta-2">
              Primera luz <strong className="tabular-nums text-tinta">{luz.primeraLuz}</strong> · última luz <strong className="tabular-nums text-tinta">{luz.ultimaLuz}</strong>
            </p>
          )}
        </Tarjeta>

        <Tarjeta titulo="Marea">
          {spot.marea && prev.mareas.length > 0 ? (
            <CurvaMarea prev={prev} ahora={ahora} desde={inicioDia} hasta={inicioDia + 26 * 3600_000} />
          ) : (
            <p className="text-[14px] text-tinta-2">{spot.marea ? 'El modelo no muestra marea significativa aquí.' : 'Aquí la marea apenas influye (pocos centímetros).'}</p>
          )}
        </Tarjeta>

        {hSel && (
          <Tarjeta titulo={`Oleaje a las ${hh(hSel.hora)}`}>
            <div className="flex gap-3">
              <ul className="min-w-0 flex-1 space-y-2.5">
                {hSel.componentes.length === 0 && <li className="text-[14px] text-tenue">Sin oleaje significativo</li>}
                {hSel.componentes.map((c) => (
                  <li key={c.tipo} className={`flex items-center gap-2.5 ${c.deTierra || c.factorDireccion < 0.2 ? 'opacity-50' : ''}`}>
                    <Flecha desde={c.direccion} className="h-5 w-5 text-marca" />
                    <div className="min-w-0">
                      <div className="text-[14px]">
                        <strong className="tabular-nums">{num(c.altura)} m</strong> · {num(c.periodo, 0)} s · {cardinal(c.direccion)}
                      </div>
                      <div className="text-[12px] text-tenue">
                        {NOMBRE_COMPONENTE[c.tipo]} · {c.deTierra ? 'no llega: viene de tierra' : c.factorDireccion >= 0.99 ? 'dentro de la ventana' : `aprovechamiento del ${Math.round(c.factorDireccion * 100)} %`}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <Brujula spot={spot} swellActual={hSel.componentes[0]?.direccion} />
            </div>
          </Tarjeta>
        )}

        {hSel && (
          <Tarjeta titulo={`Modelos a las ${hh(hSel.hora)}`} extra={<Confianza nivel={hSel.confianza.nivel} />}>
            <ComparaModelos h={hSel} />
          </Tarjeta>
        )}

        <Tarjeta titulo="¿Coinciden los modelos? · 7 días">
          <BandaModelos horas={horas} />
        </Tarjeta>

        <div className="grid gap-4 md:grid-cols-2">
          <Tarjeta titulo="Boya más cercana">
            {prev.boya ? (
              <>
                <Boya boya={prev.boya} zona={spot.zonaHoraria} ahora={ahora} />
                <GraficoBoya id={prev.boya.id} zona={spot.zonaHoraria} />
              </>
            ) : (
              <p className="text-[14px] text-tenue">Sin boyas cerca.</p>
            )}
          </Tarjeta>
          <Tarjeta titulo="Ficha del spot">
            <p className="mb-3 text-[14px] leading-snug">{cuandoFunciona(spot)}</p>
            {traje && (
              <div className="mb-3 flex items-center gap-3 rounded-2xl bg-[color:var(--vidrio-lente)] px-3 py-2.5">
                <span className="text-[22px]" aria-hidden="true">🌊</span>
                <div className="min-w-0 text-[13.5px]">
                  <div>
                    Agua a <strong className="tabular-nums">{num(actual.agua!)} °C</strong> → <strong>{traje.traje}</strong>
                  </div>
                  {traje.extra && <div className="text-[12.5px] text-tinta-2">Y {traje.extra}.</div>}
                </div>
              </div>
            )}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13.5px]">
              <Dato titulo="Mira hacia">{cardinal(spot.orientacion)} ({spot.orientacion}°)</Dato>
              <Dato titulo="Ventana">{spot.ventanaSwell.desde}°–{spot.ventanaSwell.hasta}°</Dato>
              <Dato titulo="Terral">del {cardinal(spot.vientoOffshore)}</Dato>
              <Dato titulo="Marea ideal">{spot.marea?.preferencia ?? 'no aplica'}</Dato>
              <Dato titulo="Fondo">{spot.fondo}</Dato>
              <Dato titulo="Nivel">{spot.nivel.join(', ')}</Dato>
            </dl>
            {spot.notas && <p className="mt-3 text-[13.5px] text-tinta-2">{spot.notas}</p>}
          </Tarjeta>
        </div>

        {/* Los avisos técnicos (p. ej. distancia a la celda del modelo) son diagnóstico: se ven
            en la CLI (glassoff prevision), no en la app. */}
        <p className="pt-1 text-center text-[12px] text-tenue">
          Previsión emitida el {diaLargo(prev.emitida.slice(0, 10))} a las {horaLocal(prev.emitida, spot.zonaHoraria)}
        </p>
      </section>

      {mapaAbierto && (
        <Suspense fallback={<div className="fixed inset-0 z-[60] bg-[#14181b]" />}>
          <MapaSpot nombre={spot.nombre} lat={spot.playa.lat} lon={spot.playa.lon} onCerrar={cerrarMapa} />
        </Suspense>
      )}
    </div>
  );
}

function PestanaDia({ d, horas, hoy, activa, onClick }: { d: DiaWeb; horas: HoraWeb[]; hoy: boolean; activa: boolean; onClick: () => void }) {
  const tramos = TRAMOS.map(([nombre, a, b]) => {
    const hs = horas.filter((h) => h.fecha === d.fecha && h.hora >= a && h.hora < b && h.deDia);
    return { nombre, nota: hs.length ? Math.max(...hs.map((h) => h.nota)) : null };
  });
  return (
    <button
      data-opcion
      onClick={onClick}
      aria-pressed={activa}
      className="pulsable relative flex w-[74px] shrink-0 flex-col gap-1.5 rounded-2xl px-2 py-1.5 text-left"
    >
      <span className={`text-[13px] ${activa ? 'font-bold' : 'font-medium text-tinta-2'}`}>{hoy ? 'Hoy' : diaCorto(d.fecha)}</span>
      <span className="flex gap-0.5" aria-label={tramos.map((t) => `${t.nombre}: ${t.nota === null ? 'sin dato' : nivelDeNota(t.nota).etiqueta}`).join(', ')}>
        {tramos.map((t) => (
          <span key={t.nombre} className="h-2 flex-1 rounded-full" style={{ background: t.nota === null ? 'var(--c-borde)' : fondoNota(t.nota) }} />
        ))}
      </span>
      <span className="whitespace-nowrap text-[12px] tabular-nums text-tenue">{d.alturaMin !== null ? textoRango(d.alturaMin, d.alturaMax!) : '–'}</span>
    </button>
  );
}

function LecturaHora({ h }: { h: HoraWeb }) {
  return (
    <div className="flex items-center gap-3">
      <ChipNota nota={h.nota} tam="lg" />
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold">
          {hh(h.hora)} · {textoRango(h.alturaRompiente, h.alturaRompiente)} m · {etiquetaNota(h.nota, h.limitante, h.alturaRompiente)}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 text-[12.5px] text-tinta-2">
          <span>{referenciaCorporal(h.alturaRompiente)}</span>
          {h.viento && <Viento {...h.viento} compacto />}
          {h.marea && <span>marea {Math.round(h.marea.relativa * 100)} %</span>}
        </div>
      </div>
    </div>
  );
}

function Mini({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-borde pt-2">
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-tenue">{titulo}</div>
      <div className="mt-0.5 text-[14px] font-medium tabular-nums">{children}</div>
    </div>
  );
}

function Dato({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11.5px] font-medium uppercase tracking-wide text-tenue">{titulo}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function Factores({ h }: { h: HoraWeb }) {
  const orden: NombreFactor[] = ['direccion', 'tamano', 'periodo', 'viento', 'marea'];
  return (
    <div>
      <ul className="space-y-1.5">
        {orden.map((k) => {
          const v = h.factores[k];
          const limita = h.limitante === k;
          return (
            <li key={k} className="grid grid-cols-[8.5rem_1fr_2.5rem] items-center gap-2 text-[13px]">
              <span className={limita ? 'font-semibold' : 'text-tinta-2'}>{NOMBRE_FACTOR[k]}</span>
              <span className="h-2 overflow-hidden rounded-full bg-superficie ring-1 ring-borde">
                <span className="block h-full rounded-full" style={{ width: `${Math.round(v * 100)}%`, background: limita ? 'var(--v-medio)' : 'var(--c-marca)' }} />
              </span>
              <span className="text-right tabular-nums text-tinta-2">{Math.round(v * 100)}%</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[12px] text-tenue">{h.motivo}</p>
    </div>
  );
}

function ComparaModelos({ h }: { h: HoraWeb }) {
  const th = 'pb-1 text-left text-[11.5px] font-medium uppercase tracking-wide text-tenue';
  return (
    <div className="space-y-4 text-[13.5px]">
      <table className="w-full">
        <thead>
          <tr>
            <th className={th}>Oleaje</th>
            <th className={`${th} text-right`}>Mar abierto</th>
            <th className={`${th} text-right`}>Nota</th>
          </tr>
        </thead>
        <tbody>
          {h.modelosOleaje.map((m) => (
            <tr key={m.modelo} className="border-t border-borde">
              <td className="py-1.5">{nombreModelo(m.modelo)}</td>
              <td className="py-1.5 text-right tabular-nums">{m.altura !== null ? `${num(m.altura)} m · ${num(m.periodo, 0)} s` : '–'}</td>
              <td className="py-1.5 text-right">{m.separaSwell && m.nota !== null ? <ChipNota nota={m.nota} tam="sm" /> : <span className="text-[11.5px] text-tenue">solo total</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="w-full">
        <thead>
          <tr>
            <th className={th}>Viento</th>
            <th className={`${th} text-right`}>km/h</th>
            <th className={`${th} text-right`}>Nota</th>
          </tr>
        </thead>
        <tbody>
          {h.modelosViento.map((m) => (
            <tr key={m.modelo} className="border-t border-borde">
              <td className="py-1.5">{nombreModelo(m.modelo)}</td>
              <td className="py-1.5 text-right tabular-nums">
                <Flecha desde={m.direccion} className="mr-1 h-3.5 w-3.5 text-tinta-2" />
                {Math.round(m.velocidad)} {cardinal(m.direccion)}
              </td>
              <td className="py-1.5 text-right"><ChipNota nota={m.nota} tam="sm" /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[12px] text-tenue">Cada fila muestra la nota que resultaría con ese modelo. Cuanto más difieren, menor es la fiabilidad ({h.confianza.motivo}).</p>
    </div>
  );
}

function Leyenda() {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-tinta-2">
      {[0, 1, 2, 3, 4, 5].map((p) => (
        <span key={p} className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: `var(--n${p})` }} />
          {nivelDeNota(p).etiqueta}
        </span>
      ))}
      <span className="text-tenue">
        · viento: <span className="text-bien">terral</span>, <span className="text-medio">cruzado</span>, <span className="text-mal">de mar</span>
      </span>
    </div>
  );
}

/** Último dato medido por la boya más cercana (Puertos del Estado vía Copernicus). */
function Boya({ boya, zona, ahora }: { boya: NonNullable<PrevisionSpotWeb['boya']>; zona: string; ahora: number }) {
  const { datos, error } = useBoya(boya.id);
  const o = datos?.observacion ?? null;
  const horas = o ? Math.round((ahora - Date.parse(o.tiempo)) / 3600_000) : null;
  return (
    <div className="text-[14px]">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{boya.nombre}</span>
        <span className="text-[12.5px] text-tenue">a {boya.distanciaKm} km</span>
      </div>
      {o ? (
        <>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <Mini titulo="Altura">
              <span className="text-[18px] font-bold">{num(o.alturaSignificativa)}</span> m
            </Mini>
            <Mini titulo="Periodo">
              <span className="text-[18px] font-bold">{num(o.periodoPico, 0)}</span> s
            </Mini>
            <Mini titulo="Dirección">
              {o.direccionMedia !== null ? (
                <span className="inline-flex items-center gap-1">
                  <Flecha desde={o.direccionMedia} className="h-4 w-4 text-marca" />
                  {cardinal(o.direccionMedia)}
                </span>
              ) : '–'}
            </Mini>
          </div>
          {o.vientoVelocidad !== null && o.vientoDireccion !== null && (
            <p className="mt-2 text-[13px] text-tinta-2">
              Viento medido: {Math.round(o.vientoVelocidad)} km/h del {cardinal(o.vientoDireccion)}
            </p>
          )}
          <p className="mt-2 text-[12px] text-tenue">
            Medido a las {horaLocal(o.tiempo, zona)}{horas !== null && horas >= 1 ? ` (hace ${horas} h)` : ''} en mar abierto: altura significativa, no la de la orilla.
          </p>
        </>
      ) : (
        <p className="mt-2 text-[13px] text-tenue">{error ? 'No se pudo consultar la boya.' : datos ? 'Sin datos recientes (puede estar fuera de servicio).' : 'Consultando…'}</p>
      )}
      <p className="mt-2 text-[11.5px] text-tenue">
        Fuente: Puertos del Estado · Copernicus Marine Service.{' '}
        <a className="font-medium text-marca hover:underline" href="https://portus.puertos.es" target="_blank" rel="noreferrer">
          PORTUS ↗
        </a>
      </p>
    </div>
  );
}
