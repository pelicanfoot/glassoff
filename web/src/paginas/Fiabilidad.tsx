import { useMemo, useState } from 'react';
import { REFERENCIAS_TAMANO } from '@core/sesiones.ts';
import { REGIONES } from '@core/spots.ts';
import { borrarSesion, useCalibracion, useFiabilidad, useSesiones, type MetricaWeb, type RespuestaCalibracion, type RespuestaFiabilidad, type SesionWeb } from '../api.ts';
import { ChipNota, Tarjeta } from '../componentes/basicos.tsx';
import { FormSesion, type SpotOpcion } from '../componentes/FormSesion.tsx';
import { useAncho } from '../componentes/GraficoDia.tsx';
import type { PerfilUsuario } from '../estado.ts';
import { NOMBRE_REGION, diaLargo, horaLocal, num } from '../formato.ts';
import { NOMBRE_CORTO } from './Inicio.tsx';

type Variable = 'altura' | 'periodo' | 'viento' | 'direccion';
const VARIABLES: Array<{ id: Variable; texto: string; unidad: string; dec: number }> = [
  { id: 'altura', texto: 'Altura', unidad: 'm', dec: 2 },
  { id: 'periodo', texto: 'Periodo', unidad: 's', dec: 1 },
  { id: 'viento', texto: 'Viento', unidad: 'km/h', dec: 0 },
  { id: 'direccion', texto: 'Dirección', unidad: '°', dec: 0 },
];

/** Modelos que se dibujan (color fijo por modelo, nunca por posición). El resto, solo en la tabla. */
const SERIES: Record<'oleaje' | 'viento', Array<{ id: string; corto: string; color: string }>> = {
  oleaje: [
    { id: 'consenso', corto: 'Consenso', color: 'var(--c-tinta)' },
    { id: 'meteofrance_wave', corto: 'MFWAM', color: 'var(--s1)' },
    { id: 'ncep_gfswave016', corto: 'GFS-Wave', color: 'var(--s2)' },
    { id: 'dwd_gwam', corto: 'GWAM', color: 'var(--s3)' },
    { id: 'ecmwf_wam', corto: 'ECMWF WAM', color: 'var(--s4)' },
  ],
  viento: [
    { id: 'consenso', corto: 'Consenso', color: 'var(--c-tinta)' },
    { id: 'ecmwf_ifs', corto: 'ECMWF IFS', color: 'var(--s1)' },
    { id: 'icon_eu', corto: 'ICON-EU', color: 'var(--s2)' },
    { id: 'gfs_seamless', corto: 'GFS', color: 'var(--s3)' },
    { id: 'meteofrance_arome_france_hd', corto: 'AROME HD', color: 'var(--s4)' },
  ],
};
const NOMBRES: Record<string, string> = {
  consenso: 'Consenso Glassoff',
  meteofrance_wave: 'Météo-France MFWAM',
  ncep_gfswave016: 'NOAA GFS-Wave',
  dwd_gwam: 'DWD GWAM',
  ecmwf_wam: 'ECMWF WAM',
  ecmwf_ifs: 'ECMWF IFS',
  icon_eu: 'ICON-EU',
  gfs_seamless: 'GFS',
  meteofrance_arome_france_hd: 'AROME HD',
  meteofrance_arome_france: 'AROME',
  knmi_harmonie_arome_europe: 'HARMONIE (KNMI)',
  dmi_harmonie_arome_europe: 'HARMONIE (DMI)',
};

export function Fiabilidad({ perfil, spots }: { perfil: PerfilUsuario; spots: SpotOpcion[] }) {
  const fiab = useFiabilidad();
  const ses = useSesiones(perfil);
  const cal = useCalibracion(perfil);
  const [formAbierto, setFormAbierto] = useState(false);

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-5">
      <div>
        <h1 className="text-[30px] font-bold tracking-[-0.03em]">Fiabilidad</h1>
        <p className="mt-1 text-[14px] text-tinta-2">Cuánto acierta Glassoff: contra lo que miden las boyas y contra tus sesiones.</p>
      </div>

      <Tarjeta
        titulo="Tus sesiones"
        extra={
          <button onClick={() => setFormAbierto(true)} className="h-9 rounded-full bg-tinta px-4 text-[13px] font-semibold text-fondo">
            + Registrar
          </button>
        }
      >
        {ses.datos ? <Sesiones datos={ses.datos} spots={spots} onCambio={ses.recargar} /> : <p className="text-[14px] text-tenue">{ses.error ?? 'Cargando…'}</p>}
      </Tarjeta>

      {fiab.datos ? <Modelos datos={fiab.datos} /> : <Tarjeta titulo="Modelos frente a boyas"><p className="text-[14px] text-tenue">{fiab.error ?? 'Calculando…'}</p></Tarjeta>}

      {cal.datos && <Calibracion datos={cal.datos} />}

      {formAbierto && (
        <FormSesion
          spots={spots}
          perfil={perfil}
          onCerrar={() => setFormAbierto(false)}
          onGuardada={() => {
            setFormAbierto(false);
            ses.recargar();
          }}
        />
      )}
    </div>
  );
}

function Sesiones({ datos, spots, onCambio }: { datos: NonNullable<ReturnType<typeof useSesiones>['datos']>; spots: SpotOpcion[]; onCambio: () => void }) {
  const { resumen: r, sesiones } = datos;
  const nombre = (id: string) => spots.find((s) => s.id === id)?.nombre ?? id;
  if (sesiones.length === 0) {
    return (
      <p className="text-[14px] text-tinta-2">
        Aún no has registrado sesiones. Después de surfear, apunta cómo estuvo de verdad: Glassoff lo comparará con lo que preveía y sabremos si es optimista o pesimista en tus spots.
      </p>
    );
  }
  const frases: string[] = [];
  if (r.sesgoNota !== null && r.comparables >= 1) {
    frases.push(
      Math.abs(r.sesgoNota) < 0.3
        ? `La nota acierta: error medio ±${num(r.maeNota)} puntos.`
        : `Glassoff es ${r.sesgoNota > 0 ? 'optimista' : 'pesimista'}: ${r.sesgoNota > 0 ? '+' : '−'}${num(Math.abs(r.sesgoNota))} puntos de media.`,
    );
  }
  if (r.ratioAltura !== null) {
    const d = Math.round((r.ratioAltura - 1) * 100);
    frases.push(Math.abs(d) < 10 ? 'El tamaño previsto en rompiente coincide con lo que viste.' : `Las olas fueron un ${Math.abs(d)} % ${d > 0 ? 'más grandes' : 'más pequeñas'} de lo previsto.`);
  }
  if (r.aciertoViento !== null) frases.push(`El tipo de viento (terral, cruzado, de mar) acertó en el ${Math.round(r.aciertoViento * 100)} % de las sesiones.`);

  return (
    <div>
      <p className="text-[13px] text-tenue">
        {r.n} {r.n === 1 ? 'sesión' : 'sesiones'}
        {r.comparables < r.n ? ` · ${r.comparables} con previsión guardada para comparar` : ''}
        {r.comparables < 10 ? ' · con menos de 10 todavía es pronto para sacar conclusiones' : ''}
      </p>
      {frases.length > 0 && (
        <ul className="mt-2 space-y-1 text-[14.5px] font-medium">
          {frases.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
      <ul className="mt-3 divide-y divide-borde">
        {sesiones.slice(0, 20).map((s) => (
          <FilaSesion key={s.id} s={s} nombre={nombre(s.spotId)} zona={spots.find((x) => x.id === s.spotId)?.zonaHoraria ?? 'Europe/Madrid'} onBorrada={onCambio} />
        ))}
      </ul>
    </div>
  );
}

function FilaSesion({ s, nombre, zona, onBorrada }: { s: SesionWeb; nombre: string; zona: string; onBorrada: () => void }) {
  const tam = REFERENCIAS_TAMANO.find((r) => r.id === s.tamano)?.texto ?? s.tamano;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14.5px] font-semibold">{nombre}</div>
        <div className="text-[12.5px] text-tenue">
          {diaLargo(new Date(s.inicio).toLocaleDateString('en-CA', { timeZone: zona }))} · {horaLocal(s.inicio, zona)} · {tam.toLowerCase()}
        </div>
      </div>
      <div className="flex items-center gap-1.5 text-[11px] text-tenue">
        <span className="flex flex-col items-center gap-0.5">
          <ChipNota nota={s.notaReal} tam="sm" />
          real
        </span>
        <span className="flex flex-col items-center gap-0.5">
          {s.previsto ? <ChipNota nota={s.previsto.nota} tam="sm" /> : <span className="grid h-6 min-w-8 place-items-center rounded-md ring-1 ring-borde">–</span>}
          previsto
        </span>
      </div>
      <button
        onClick={async () => {
          if (confirm(`¿Borrar la sesión de ${nombre}?`)) {
            await borrarSesion(s.id);
            onBorrada();
          }
        }}
        className="h-9 w-9 shrink-0 rounded-full text-tenue hover:bg-superficie-2"
        aria-label={`Borrar sesión de ${nombre}`}
      >
        ×
      </button>
    </li>
  );
}

function Modelos({ datos }: { datos: RespuestaFiabilidad }) {
  const [variable, setVariable] = useState<Variable>('altura');
  const [region, setRegion] = useState<string>('todas');
  const v = VARIABLES.find((x) => x.id === variable)!;
  const familia = variable === 'viento' ? 'viento' : 'oleaje';
  const ms = useMemo(() => datos.metricas.filter((m) => m.variable === variable && m.region === region), [datos, variable, region]);
  const conclusiones = datos.conclusiones.filter((c) => c.region === region);
  const regionesConDatos = REGIONES.filter((r) => datos.metricas.some((m) => m.region === r));

  if (datos.comparaciones === 0) {
    return (
      <Tarjeta titulo="Modelos frente a boyas">
        <p className="text-[14px] text-tinta-2">Aún no hay datos de verificación. Ejecuta <code>npm run glassoff -- verificacion</code> para descargar los últimos 60 días.</p>
      </Tarjeta>
    );
  }

  return (
    <Tarjeta titulo="Modelos frente a boyas">
      <p className="text-[13px] text-tenue">
        {datos.boyas} boyas de Puertos del Estado · {datos.desde && datos.hasta ? `del ${diaLargo(datos.desde.slice(0, 10))} al ${diaLargo(datos.hasta.slice(0, 10))}` : ''} ·{' '}
        {datos.comparaciones.toLocaleString('es-ES')} comparaciones
      </p>

      <div className="mt-3 space-y-2">
        <div className="flex gap-1.5" role="tablist" aria-label="Variable">
          {VARIABLES.map((x) => (
            <button key={x.id} role="tab" aria-selected={variable === x.id} onClick={() => setVariable(x.id)} className={`h-8 rounded-full px-3 text-[13px] font-semibold ${variable === x.id ? 'bg-tinta text-fondo' : 'text-tinta-2 ring-1 ring-borde'}`}>
              {x.texto}
            </button>
          ))}
        </div>
        <div className="desliza -mx-4 flex gap-1.5 overflow-x-auto px-4" role="tablist" aria-label="Región">
          {(['todas', ...regionesConDatos] as string[]).map((r) => (
            <button key={r} role="tab" aria-selected={region === r} onClick={() => setRegion(r)} className={`h-8 shrink-0 rounded-full px-3 text-[13px] font-medium ${region === r ? 'bg-marca text-[var(--c-superficie)]' : 'text-tinta-2 ring-1 ring-borde'}`}>
              {r === 'todas' ? 'Toda España' : NOMBRE_CORTO[r as keyof typeof NOMBRE_CORTO]}
            </button>
          ))}
        </div>
      </div>

      {conclusiones.length > 0 && variable === 'altura' && (
        <ul className="mt-4 space-y-1.5 text-[14.5px] font-medium">
          {conclusiones.map((c) => (
            <li key={c.texto}>{c.texto}</li>
          ))}
        </ul>
      )}

      <h3 className="mb-1 mt-5 text-[13px] font-semibold">
        Error medio de {v.texto.toLowerCase()} ({v.unidad}) según la antelación {region !== 'todas' && `· ${NOMBRE_REGION[region as keyof typeof NOMBRE_REGION]}`}
      </h3>
      <p className="mb-2 text-[12px] text-tenue">Cuanto más abajo, mejor. Antelación = días antes de que ocurriera.</p>
      <GraficoError metricas={ms} series={SERIES[familia]} unidad={v.unidad} dec={v.dec} />

      <TablaModelos metricas={ms} unidad={v.unidad} dec={v.dec} />
      <p className="mt-3 text-[12px] text-tenue">
        Comparación en la posición de cada boya y en mar abierto: altura significativa (Hm0), periodo medio (Tm02), dirección media y viento (corregido de 3 m a 10 m sobre el mar).
        Sesgo positivo = el modelo se pasa. Las cifras con menos de 30 comparaciones aparecen atenuadas.
      </p>
    </Tarjeta>
  );
}

function GraficoError({ metricas, series, unidad, dec }: { metricas: MetricaWeb[]; series: Array<{ id: string; corto: string; color: string }>; unidad: string; dec: number }) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const lineas = series
    .map((s) => ({ ...s, puntos: metricas.filter((m) => m.modelo === s.id && m.suficiente).sort((a, b) => a.diaPrevio - b.diaPrevio) }))
    .filter((s) => s.puntos.length >= 2);
  const H = 190;
  const M = { izq: 34, der: 96, sup: 10, inf: 26 };
  const W = ancho;
  const max = Math.max(...lineas.flatMap((l) => l.puntos.map((p) => p.mae)), 0.01);
  const paso = niceStep(max);
  const tope = Math.ceil(max / paso) * paso;
  const x = (d: number) => M.izq + (d / 7) * (W - M.izq - M.der);
  const y = (v: number) => M.sup + (1 - v / tope) * (H - M.sup - M.inf);
  // Etiquetas directas al final de cada línea, separadas para que no se pisen.
  const etiquetas = lineas
    .map((l) => ({ id: l.id, texto: l.corto, color: l.color, y: y(l.puntos.at(-1)!.mae), x: x(7) + 10 }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < etiquetas.length; i++) etiquetas[i]!.y = Math.max(etiquetas[i]!.y, etiquetas[i - 1]!.y + 13);

  return (
    <div ref={ref}>
      {W > 0 && lineas.length > 0 && (
        <svg width={W} height={H} className="block" role="img" aria-label="Error medio por modelo según la antelación">
          {Array.from({ length: Math.round(tope / paso) + 1 }, (_, i) => i * paso).map((v) => (
            <g key={v}>
              <line x1={M.izq} x2={W - M.der} y1={y(v)} y2={y(v)} stroke="var(--c-borde)" strokeWidth={v === 0 ? 1 : 0.6} />
              <text x={M.izq - 5} y={y(v) + 3.5} textAnchor="end" className="fill-tenue text-[10px] tabular-nums">{num(v, dec > 1 ? 1 : 0)}</text>
            </g>
          ))}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((d) => (
            <text key={d} x={x(d)} y={H - 8} textAnchor="middle" className="fill-tenue text-[10px] tabular-nums">{d === 0 ? '<1 d' : `${d} d`}</text>
          ))}
          {lineas.map((l) => (
            <g key={l.id}>
              <path d={l.puntos.map((p, i) => `${i ? 'L' : 'M'}${x(p.diaPrevio).toFixed(1)},${y(p.mae).toFixed(1)}`).join(' ')} fill="none" stroke={l.color} strokeWidth={l.id === 'consenso' ? 2.6 : 2} strokeLinejoin="round" />
              {l.puntos.map((p) => (
                <circle key={p.diaPrevio} cx={x(p.diaPrevio)} cy={y(p.mae)} r={l.id === 'consenso' ? 4 : 3.2} fill={l.color} stroke="var(--c-superficie)" strokeWidth="1.5">
                  <title>{`${l.corto} · ${p.diaPrevio === 0 ? 'menos de 1 día' : `${p.diaPrevio} días`}: error medio ${num(p.mae, dec)} ${unidad}, sesgo ${p.sesgo > 0 ? '+' : ''}${num(p.sesgo, dec)} ${unidad} (${p.n} comparaciones)`}</title>
                </circle>
              ))}
            </g>
          ))}
          {etiquetas.map((e) => (
            <text key={e.id} x={e.x} y={e.y + 3.5} className="text-[10.5px] font-semibold" fill={e.color === 'var(--c-tinta)' ? 'var(--c-tinta)' : 'var(--c-tinta-2)'}>
              <tspan fill={e.color}>●</tspan> {e.texto}
            </text>
          ))}
        </svg>
      )}
      {lineas.length === 0 && <p className="text-[13px] text-tenue">No hay suficientes comparaciones para dibujar esta combinación.</p>}
    </div>
  );
}

function niceStep(max: number): number {
  const bruto = max / 4;
  const p = 10 ** Math.floor(Math.log10(bruto));
  const n = bruto / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function TablaModelos({ metricas, unidad, dec }: { metricas: MetricaWeb[]; unidad: string; dec: number }) {
  const modelos = [...new Set(metricas.map((m) => m.modelo))];
  const celda = (modelo: string, dia: number) => metricas.find((m) => m.modelo === modelo && m.diaPrevio === dia);
  const filas = modelos
    .map((id) => ({ id, d1: celda(id, 1), d3: celda(id, 3), d5: celda(id, 5) }))
    .filter((f) => f.d1)
    .sort((a, b) => (a.d1?.mae ?? 99) - (b.d1?.mae ?? 99));
  const mejor = filas.find((f) => f.d1?.suficiente)?.id;
  const th = 'whitespace-nowrap pb-1 pl-2 text-right text-[11px] font-medium uppercase tracking-wide text-tenue';
  const fmt = (m: MetricaWeb | undefined, campo: 'mae' | 'sesgo') =>
    m ? <span className={m.suficiente ? '' : 'text-tenue'}>{campo === 'sesgo' && m.sesgo > 0 ? '+' : ''}{num(m[campo], dec)}</span> : <span className="text-tenue">–</span>;
  return (
    <div className="-mx-1 mt-4 overflow-x-auto px-1">
      <table className="w-full min-w-[420px] text-[13px]">
        <thead>
          <tr>
            <th className="pb-1 text-left text-[11px] font-medium uppercase tracking-wide text-tenue">Modelo</th>
            <th className={th}>Error 1 d</th>
            <th className={th}>Sesgo 1 d</th>
            <th className={th}>Error 3 d</th>
            <th className={th}>Error 5 d</th>
            <th className={th}>n (1 d)</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id} className="border-t border-borde">
              <td className={`py-1.5 ${f.id === mejor ? 'font-bold' : ''}`}>
                {NOMBRES[f.id] ?? f.id}
                {f.id === mejor && <span className="ml-1 text-[11px] font-semibold text-bien">mejor</span>}
              </td>
              <td className="py-1.5 text-right tabular-nums">{fmt(f.d1, 'mae')}</td>
              <td className="py-1.5 text-right tabular-nums">{fmt(f.d1, 'sesgo')}</td>
              <td className="py-1.5 text-right tabular-nums">{fmt(f.d3, 'mae')}</td>
              <td className="py-1.5 text-right tabular-nums">{fmt(f.d5, 'mae')}</td>
              <td className="py-1.5 text-right tabular-nums text-tenue">{f.d1?.n ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-[11.5px] text-tenue">Errores en {unidad}.</p>
    </div>
  );
}

const CORTO: Record<string, string> = { meteofrance_wave: 'MFWAM', ncep_gfswave016: 'GFS-Wave', dwd_gwam: 'GWAM', ecmwf_wam: 'ECMWF' };

/** Propuestas de ajuste: se muestran con su antes y después; no se aplican solas. */
function Calibracion({ datos }: { datos: RespuestaCalibracion }) {
  const filas = datos.pesos;
  return (
    <Tarjeta titulo="Propuestas de calibración">
      <p className="text-[13.5px] text-tinta-2">
        Glassoff no cambia nada solo. Estas son las mejoras que se podrían aplicar, medidas con los últimos 20 días (que el ajuste no ha visto).
      </p>
      {filas.length > 0 ? (
        <div className="-mx-1 mt-3 overflow-x-auto px-1">
          <table className="w-full min-w-[460px] text-[13px]">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-tenue">
                <th className="pb-1 text-left font-medium">Región</th>
                <th className="pb-1 text-right font-medium">Error hoy</th>
                <th className="pb-1 text-right font-medium">Reponderando</th>
                <th className="pb-1 text-right font-medium">+ ECMWF</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.region} className="border-t border-borde align-top">
                  <td className="py-1.5">
                    <div className="font-medium">{f.region === 'todas' ? 'Toda España' : NOMBRE_CORTO[f.region as keyof typeof NOMBRE_CORTO]}</div>
                    <div className="text-[11.5px] text-tenue">{Object.entries(f.ponderado.pesos).map(([k, v]) => `${CORTO[k] ?? k} ${Math.round(v * 100)}%`).join(' · ')}</div>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">±{num(f.actual.mae, 2)} m</td>
                  <td className="py-1.5 text-right tabular-nums">
                    ±{num(f.ponderado.mae, 2)} m
                    {f.mejora >= 0.05 && <div className="text-[11.5px] font-semibold text-bien">−{Math.round(f.mejora * 100)} %</div>}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    ±{num(f.conEcmwf.mae, 2)} m
                    {f.mejoraConEcmwf >= 0.05 && <div className="text-[11.5px] font-semibold text-bien">−{Math.round(f.mejoraConEcmwf * 100)} %</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-2 text-[13px] text-tenue">Aún no hay datos de verificación suficientes.</p>
      )}
      <p className="mt-3 text-[12px] text-tenue">
        Error de la altura del consenso a 1–3 días frente a las boyas. "Reponderando" da más peso a los modelos que más aciertan en cada región. "+ ECMWF" añade ECMWF WAM, que no separa el swell: sería un cambio de diseño (corregir la escala de la altura), solo con tu OK.
      </p>
      <h3 className="mb-1 mt-4 text-[13px] font-semibold">Con tus sesiones</h3>
      <p className="text-[13.5px] text-tinta-2">{datos.sesiones.texto}</p>
    </Tarjeta>
  );
}
