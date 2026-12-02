/**
 * Construye la previsión horaria y diaria de un spot a partir de las series de
 * cada modelo. Función pura: recibe datos y `ahora`, no hace red.
 *
 * Consenso (lo que da la nota principal)
 * --------------------------------------
 * · Oleaje: para cada tipo de componente (swell 1, swell 2, mar de viento) se promedia
 *   entre los modelos que separan el swell (MFWAM, GFS-Wave, GWAM), con su peso:
 *   altura y periodo, media ponderada; dirección, media vectorial ponderada por energía.
 * · Viento: velocidad y rachas, media ponderada por el peso de cada modelo; dirección,
 *   media vectorial ponderada por peso × velocidad. Cada hora usa los modelos que tengan dato
 *   (los de alta resolución solo llegan a ~2–3 días).
 * · Además se calcula la nota con cada modelo por separado para la comparación y la confianza.
 */
import { distanciaKm, mediaDirecciones } from './angulos.ts';
import { CALIBRACION, ESCALA_ALTURA_MAX, ESCALA_ALTURA_MIN } from './calibracion-aplicada.ts';
import { calcularConfianza, type Confianza } from './confianza.ts';
import { mediaPonderada, redondear } from './matematicas.ts';
import { estadoMarea, extremosMarea, type EstadoMarea, type ExtremoMarea } from './marea.ts';
import { MODELOS_OLEAJE, MODELOS_VIENTO } from './openmeteo/modelos.ts';
import { valor, type Serie } from './openmeteo/parse.ts';
import type { Perfil } from './perfil.ts';
import { salidaPuestaSol } from './sol.ts';
import type { Spot } from './spots.ts';
import { aLocal, type FechaLocal } from './tiempo.ts';
import {
  valorarHora, type ComponenteOleaje, type TipoComponente, type Valoracion, type VientoHora,
} from './valoracion/valoracion.ts';

export interface DatosSpot {
  /** modelo → serie */
  oleaje: Map<string, Serie>;
  mar: Serie | null;
  viento: Map<string, Serie>;
}

export interface OleajeTotal {
  altura: number;
  periodo: number | null;
  direccion: number | null;
}

export interface HoraPrevision {
  tiempo: string;
  local: FechaLocal;
  esDeDia: boolean;
  horizonteHoras: number;
  valoracion: Valoracion;
  /** Componentes de consenso usados en la nota. */
  componentes: ComponenteOleaje[];
  oleajeTotal: OleajeTotal | null;
  viento: VientoHora | null;
  marea: EstadoMarea | null;
  temperaturaAgua: number | null;
  porModeloOleaje: Array<{ modelo: string; nota: number | null; oleajeTotal: OleajeTotal | null; separaSwell: boolean }>;
  porModeloViento: Array<{ modelo: string; nota: number; viento: VientoHora }>;
  confianza: Confianza;
}

export interface ResumenDia {
  fecha: string;
  /** Mejor hora de luz del día (null si no hay datos de día). */
  mejor: HoraPrevision | null;
  notaMedia: number | null;
  alturaMin: number | null;
  alturaMax: number | null;
  salidaSol: string | null;
  puestaSol: string | null;
}

export interface Prevision {
  spotId: string;
  horas: HoraPrevision[];
  dias: ResumenDia[];
  mareas: ExtremoMarea[];
  avisos: string[];
}

const PARTICIONES: Array<[TipoComponente, string]> = [
  ['swell-1', 'swell_wave'],
  ['swell-2', 'secondary_swell_wave'],
  ['mar-de-viento', 'wind_wave'],
];

/** Componentes de un modelo de oleaje en el índice i. */
export function componentesDeModelo(serie: Serie, i: number, separaSwell: boolean): ComponenteOleaje[] {
  const out: ComponenteOleaje[] = [];
  const prefijos: Array<[TipoComponente, string]> = separaSwell ? PARTICIONES : [['total', 'wave']];
  for (const [tipo, p] of prefijos) {
    const altura = valor(serie, `${p}_height`, i);
    const periodo = valor(serie, `${p}_period`, i);
    const direccion = valor(serie, `${p}_direction`, i);
    // Se conservan también alturas 0: un modelo que dice "no hay swell secundario" debe pesar en el consenso.
    if (altura !== null && periodo !== null && direccion !== null && altura >= 0) out.push({ tipo, altura, periodo, direccion });
  }
  return out;
}

function oleajeTotalDe(serie: Serie, i: number): OleajeTotal | null {
  const altura = valor(serie, 'wave_height', i);
  if (altura === null) return null;
  return { altura, periodo: valor(serie, 'wave_period', i), direccion: valor(serie, 'wave_direction', i) };
}

/** Por debajo de esta altura (m) un componente de consenso se descarta por irrelevante. */
export const ALTURA_MINIMA_COMPONENTE = 0.1;

/**
 * Media de componentes por tipo entre modelos (pesos por modelo), conservando la energía:
 *   altura  = √(Σ w·H² / Σ w)          (media energética; un modelo con H = 0 la reduce)
 *   periodo = Σ w·H²·T / Σ w·H²        (ponderado por energía: un componente nulo no arrastra el periodo)
 *   dirección = media vectorial ponderada por w·H²·T
 */
export function consensoComponentes(porModelo: Array<{ peso: number; componentes: ComponenteOleaje[] }>): ComponenteOleaje[] {
  const tipos = new Set(porModelo.flatMap((m) => m.componentes.map((c) => c.tipo)));
  const out: ComponenteOleaje[] = [];
  for (const tipo of tipos) {
    const cs = porModelo.flatMap((m) => m.componentes.filter((c) => c.tipo === tipo).map((c) => ({ c, w: m.peso })));
    const sw = cs.reduce((s, x) => s + x.w, 0);
    const e = cs.reduce((s, x) => s + x.w * x.c.altura ** 2, 0);
    if (sw <= 0 || e <= 0) continue;
    const altura = Math.sqrt(e / sw);
    if (altura < ALTURA_MINIMA_COMPONENTE) continue;
    const periodo = cs.reduce((s, x) => s + x.w * x.c.altura ** 2 * x.c.periodo, 0) / e;
    const dir = mediaDirecciones(cs.map((x) => x.c.direccion), cs.map((x) => x.w * x.c.altura ** 2 * x.c.periodo));
    if (!dir) continue;
    out.push({ tipo, altura, periodo, direccion: dir.media });
  }
  return out;
}

/** Viento de consenso entre modelos (pesos por modelo). */
export function consensoViento(vientos: Array<{ peso: number; viento: VientoHora }>): VientoHora | null {
  if (vientos.length === 0) return null;
  const velocidad = mediaPonderada(vientos.map((v) => v.viento.velocidad), vientos.map((v) => v.peso))!;
  const dir = mediaDirecciones(vientos.map((v) => v.viento.direccion), vientos.map((v) => v.peso * Math.max(v.viento.velocidad, 0.1)));
  const conRachas = vientos.filter((v) => v.viento.rachas !== null);
  const rachas = conRachas.length ? mediaPonderada(conRachas.map((v) => v.viento.rachas!), conRachas.map((v) => v.peso)) : null;
  return { velocidad, direccion: dir?.media ?? 0, rachas };
}

function vientoDe(serie: Serie, i: number): VientoHora | null {
  const velocidad = valor(serie, 'wind_speed_10m', i);
  const direccion = valor(serie, 'wind_direction_10m', i);
  if (velocidad === null || direccion === null) return null;
  return { velocidad, direccion, rachas: valor(serie, 'wind_gusts_10m', i) };
}

/** Índice horario por tiempo para cada serie (por si los ejes no coinciden). */
function indexar(serie: Serie): Map<string, number> {
  return new Map(serie.tiempos.map((t, i) => [t, i]));
}

export const DISTANCIA_CELDA_AVISO_KM = 10;

export function construirPrevision(spot: Spot, datos: DatosSpot, perfil: Perfil, ahora: Date): Prevision {
  const avisos: string[] = [];
  const modelosOleaje = MODELOS_OLEAJE.filter((m) => datos.oleaje.has(m.id));
  const modelosViento = MODELOS_VIENTO.filter((m) => datos.viento.has(m.id));

  for (const [fuente, mapa] of [['oleaje', datos.oleaje], ['viento', datos.viento]] as const) {
    for (const s of mapa.values()) {
      const km = distanciaKm(spot.consulta, s.celda);
      if (km > DISTANCIA_CELDA_AVISO_KM) avisos.push(`${fuente} ${s.modelo}: la celda del modelo está a ${km.toFixed(0)} km del punto de consulta`);
    }
  }
  if (!modelosOleaje.some((m) => m.separaSwell)) avisos.push('ningún modelo de oleaje con swell separado tiene datos');
  if (modelosViento.length === 0) avisos.push('sin datos de viento');

  // Eje de tiempos: el del modelo de oleaje principal disponible.
  const ejeSerie = datos.oleaje.get('meteofrance_wave') ?? [...datos.oleaje.values()][0];
  if (!ejeSerie) return { spotId: spot.id, horas: [], dias: [], mareas: [], avisos: [...avisos, 'sin datos de oleaje'] };

  const idxOleaje = new Map([...datos.oleaje].map(([k, s]) => [k, indexar(s)]));
  const idxViento = new Map([...datos.viento].map(([k, s]) => [k, indexar(s)]));
  const idxMar = datos.mar ? indexar(datos.mar) : null;
  const nivelesMar = datos.mar?.valores['sea_level_height_msl'] ?? null;
  let mareaSignificativa = false;

  const horas: HoraPrevision[] = [];
  for (const tiempo of ejeSerie.tiempos) {
    const porModelo = modelosOleaje.map((m) => {
      const s = datos.oleaje.get(m.id)!;
      const i = idxOleaje.get(m.id)!.get(tiempo);
      return {
        modelo: m,
        componentes: i === undefined ? [] : componentesDeModelo(s, i, m.separaSwell),
        total: i === undefined ? null : oleajeTotalDe(s, i),
      };
    });
    const conSwell = porModelo.filter((p) => p.modelo.separaSwell && p.componentes.length > 0);
    // Calibración aplicada (ver calibracion-aplicada.ts): pesos por región para los modelos con swell.
    const cal = CALIBRACION[spot.region];
    let componentes = consensoComponentes(conSwell.map((p) => ({ peso: cal?.pesosSwell[p.modelo.id] ?? p.modelo.peso, componentes: p.componentes })));
    if (componentes.length === 0) {
      // Respaldo: oleaje total de cualquier modelo (peor calidad, se refleja en la confianza).
      componentes = consensoComponentes(porModelo.filter((p) => p.componentes.length).map((p) => ({ peso: 1, componentes: p.componentes })));
    } else if (cal) {
      // Escala de la altura: la altura total de los componentes pasa a ser la media ponderada de la
      // altura total de los cuatro modelos (incluido ECMWF WAM), que es la que mejor acierta.
      const conTotal = porModelo.filter((p) => p.total && cal.pesosAltura[p.modelo.id] !== undefined);
      const w = conTotal.reduce((s, p) => s + cal.pesosAltura[p.modelo.id]!, 0);
      const hComp = Math.sqrt(componentes.reduce((s, c) => s + c.altura ** 2, 0));
      if (conTotal.length >= 2 && w > 0 && hComp > 0.05) {
        const hCal = conTotal.reduce((s, p) => s + cal.pesosAltura[p.modelo.id]! * p.total!.altura, 0) / w;
        const f = Math.min(ESCALA_ALTURA_MAX, Math.max(ESCALA_ALTURA_MIN, hCal / hComp));
        componentes = componentes.map((c) => ({ ...c, altura: c.altura * f }));
      }
    }

    const vientos = modelosViento.flatMap((m) => {
      const i = idxViento.get(m.id)!.get(tiempo);
      const v = i === undefined ? null : vientoDe(datos.viento.get(m.id)!, i);
      return v ? [{ modelo: m, peso: m.peso, viento: v }] : [];
    });
    const viento = consensoViento(vientos);

    const iMar = idxMar?.get(tiempo);
    const marea = nivelesMar && iMar !== undefined ? estadoMarea(nivelesMar, iMar) : null;
    if (marea) mareaSignificativa = true;
    const temperaturaAgua = datos.mar && iMar !== undefined ? valor(datos.mar, 'sea_surface_temperature', iMar) : null;

    const v = valorarHora({ componentes, viento, mareaRelativa: marea?.relativa ?? null }, spot, perfil);

    const porModeloOleaje = porModelo.map((p) => ({
      modelo: p.modelo.id,
      separaSwell: p.modelo.separaSwell,
      oleajeTotal: p.total,
      nota: p.componentes.length
        ? valorarHora({ componentes: p.componentes, viento, mareaRelativa: marea?.relativa ?? null }, spot, perfil).nota
        : null,
    }));
    const porModeloViento = vientos.map((x) => ({
      modelo: x.modelo.id,
      viento: x.viento,
      nota: valorarHora({ componentes, viento: x.viento, mareaRelativa: marea?.relativa ?? null }, spot, perfil).nota,
    }));

    const alturas = porModelo.flatMap((p) => (p.total ? [p.total.altura] : []));
    const totales = porModelo.flatMap((p) => (p.total ? [p.total] : []));
    const oleajeTotal: OleajeTotal | null = totales.length
      ? {
          altura: redondear(alturas.reduce((s, x) => s + x, 0) / alturas.length, 2),
          periodo: mediaPonderada(totales.filter((t) => t.periodo !== null).map((t) => t.periodo!), totales.filter((t) => t.periodo !== null).map(() => 1)),
          direccion: mediaDirecciones(totales.filter((t) => t.direccion !== null).map((t) => t.direccion!))?.media ?? null,
        }
      : null;

    const horizonteHoras = (Date.parse(tiempo) - ahora.getTime()) / 3600_000;
    const confianza = calcularConfianza({
      alturasTotales: alturas,
      notasPorModeloOleaje: porModeloOleaje.filter((p) => p.separaSwell && p.nota !== null).map((p) => p.nota!),
      notasPorModeloViento: porModeloViento.map((p) => p.nota),
      horizonteHoras: Math.max(0, horizonteHoras),
    });

    horas.push({
      tiempo,
      local: aLocal(tiempo, spot.zonaHoraria),
      esDeDia: false, // se rellena abajo
      horizonteHoras,
      valoracion: v,
      componentes,
      oleajeTotal,
      viento,
      marea,
      temperaturaAgua,
      porModeloOleaje,
      porModeloViento,
      confianza,
    });
  }

  if (spot.marea && spot.marea.preferencia !== 'todas' && !mareaSignificativa && nivelesMar) {
    avisos.push('el spot tiene preferencia de marea pero el modelo no muestra marea significativa aquí');
  }

  const dias = resumirDias(spot, horas, ahora);
  const mareas = datos.mar && nivelesMar && mareaSignificativa ? extremosMarea(datos.mar.tiempos, nivelesMar) : [];
  return { spotId: spot.id, horas, dias, mareas, avisos };
}

/**
 * Resumen por día local. Solo cuentan las horas de luz que no han pasado (la hora en curso sí cuenta):
 * la "mejor hora de hoy" nunca debe ser una que ya pasó.
 */
function resumirDias(spot: Spot, horas: HoraPrevision[], ahora: Date): ResumenDia[] {
  const desde = ahora.getTime() - 3600_000;
  const porFecha = new Map<string, HoraPrevision[]>();
  for (const h of horas) {
    const l = porFecha.get(h.local.fecha) ?? [];
    l.push(h);
    porFecha.set(h.local.fecha, l);
  }
  const dias: ResumenDia[] = [];
  for (const [fecha, hs] of porFecha) {
    // Día local completo solamente (evita medio día al final de la serie).
    const sol = salidaPuestaSol(new Date(`${fecha}T12:00:00Z`), spot.playa.lat, spot.playa.lon);
    for (const h of hs) {
      const t = Date.parse(h.tiempo);
      // Una hora cuenta como "de luz" si su intervalo [t, t+1h) se solapa al menos media hora con el día.
      h.esDeDia = sol ? t + 1800_000 >= sol.salida.getTime() && t + 1800_000 <= sol.puesta.getTime() : true;
    }
    const deDia = hs.filter((h) => h.esDeDia && Date.parse(h.tiempo) > desde);
    const mejor = deDia.reduce<HoraPrevision | null>((m, h) => (m === null || h.valoracion.nota > m.valoracion.nota ? h : m), null);
    const notas = deDia.map((h) => h.valoracion.nota);
    const alturas = deDia.map((h) => h.valoracion.alturaRompiente);
    dias.push({
      fecha,
      mejor,
      notaMedia: notas.length ? redondear(notas.reduce((s, x) => s + x, 0) / notas.length, 1) : null,
      alturaMin: alturas.length ? Math.min(...alturas) : null,
      alturaMax: alturas.length ? Math.max(...alturas) : null,
      salidaSol: sol?.salida.toISOString() ?? null,
      puestaSol: sol?.puesta.toISOString() ?? null,
    });
  }
  return dias;
}
