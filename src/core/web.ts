/**
 * Formas de datos que consume la web (y que servirá la API en la fase 2).
 * Versiones compactas de `Prevision`: solo lo que pinta la interfaz.
 */
import { distanciaKm, type LatLon } from './angulos.ts';
import type { NivelConfianza } from './confianza.ts';
import type { HoraPrevision, Prevision, ResumenDia } from './prevision.ts';
import type { Region, Spot } from './spots.ts';
import type { NombreFactor, TipoComponente, TipoViento } from './valoracion/valoracion.ts';

export interface BoyaRef {
  id: string;
  nombre: string;
  region: Region;
  red: string;
  portusId: number;
  cmems: string;
  lat: number;
  lon: number;
}

export interface MomentoWeb {
  tiempo: string;
  /** Fecha local (AAAA-MM-DD) en la zona del spot. */
  fecha: string;
  horaLocal: number;
  deDia: boolean;
  nota: number;
  alturaRompiente: number;
  viento: { velocidad: number; direccion: number; tipo: TipoViento } | null;
  confianza: NivelConfianza;
  limitante: NombreFactor | null;
  grande: boolean;
}

export interface DiaWeb {
  fecha: string;
  mejor: MomentoWeb | null;
  alturaMin: number | null;
  alturaMax: number | null;
}

export interface ResumenSpotWeb {
  id: string;
  nombre: string;
  localidad: string;
  region: Region;
  lat: number;
  lon: number;
  verificado: boolean;
  confianzaSpot: Spot['confianza'];
  ahora: MomentoWeb | null;
  /** Mejor hora de luz en las próximas 6 h. */
  proximas: MomentoWeb | null;
  hoy: DiaWeb | null;
  manana: DiaWeb | null;
  zonaHoraria: Spot['zonaHoraria'];
  /** Temperatura del agua ahora (°C). */
  agua: number | null;
  /** Próxima pleamar o bajamar (solo donde hay marea significativa). */
  proximaMarea: { tipo: 'pleamar' | 'bajamar'; tiempo: string } | null;
  /** Hoy y los 4 días siguientes, con tres tramos (mañana, mediodía, tarde). */
  dias: DiaTramosWeb[];
  /**
   * Horas desde 1 h antes de generar hasta 36 h después. Permiten recalcular "ahora" y
   * "próximas horas" en el móvil cuando el resumen publicado tiene unas horas.
   */
  horas: MomentoWeb[];
  /** Próximas pleamares y bajamares. */
  mareas: Array<{ tipo: 'pleamar' | 'bajamar'; tiempo: string }>;
}

export interface TramoWeb {
  /** Mejor nota de las horas de luz del tramo (null si no hay horas de luz). */
  nota: number | null;
  /** Viento a mitad del tramo: dirección de procedencia y tipo. */
  vientoDireccion: number | null;
  vientoTipo: TipoViento | null;
}

export interface DiaTramosWeb {
  fecha: string;
  alturaMin: number | null;
  alturaMax: number | null;
  nota: number | null;
  tramos: [TramoWeb, TramoWeb, TramoWeb];
}

/** Tramos del día (hora local): mañana 6–11, mediodía 11–16, tarde 16–21. */
export const TRAMOS_DIA: ReadonlyArray<readonly [string, number, number]> = [
  ['mañana', 6, 11],
  ['mediodía', 11, 16],
  ['tarde', 16, 21],
];

export function diasConTramos(p: Prevision, desdeFecha: string, n: number): DiaTramosWeb[] {
  return p.dias
    .filter((d) => d.fecha >= desdeFecha)
    .slice(0, n)
    .map((d) => {
      const horasDia = p.horas.filter((h) => h.local.fecha === d.fecha);
      const tramos = TRAMOS_DIA.map(([, a, b]) => {
        const hs = horasDia.filter((h) => h.local.hora >= a && h.local.hora < b);
        const luz = hs.filter((h) => h.esDeDia);
        const medio = hs.find((h) => h.local.hora === Math.floor((a + b) / 2)) ?? hs[0];
        return {
          nota: luz.length ? Math.max(...luz.map((h) => h.valoracion.nota)) : null,
          vientoDireccion: medio?.viento ? Math.round(medio.viento.direccion) : null,
          vientoTipo: medio?.valoracion.viento?.tipo ?? null,
        };
      }) as [TramoWeb, TramoWeb, TramoWeb];
      return { fecha: d.fecha, alturaMin: d.alturaMin, alturaMax: d.alturaMax, nota: d.mejor?.valoracion.nota ?? null, tramos };
    });
}

export interface HoraWeb {
  tiempo: string;
  fecha: string;
  hora: number;
  deDia: boolean;
  nota: number;
  alturaRompiente: number;
  alturaUtil: number;
  periodo: number | null;
  componentes: Array<{ tipo: TipoComponente; altura: number; periodo: number; direccion: number; factorDireccion: number; deTierra: boolean }>;
  viento: { velocidad: number; direccion: number; rachas: number | null; tipo: TipoViento } | null;
  marea: { nivel: number; relativa: number; tendencia: 'subiendo' | 'bajando' | 'estoa' } | null;
  agua: number | null;
  factores: Record<NombreFactor, number>;
  limitante: NombreFactor | null;
  grande: boolean;
  motivo: string;
  confianza: { nivel: NivelConfianza; valor: number; motivo: string };
  modelosOleaje: Array<{ modelo: string; altura: number | null; periodo: number | null; nota: number | null; separaSwell: boolean }>;
  modelosViento: Array<{ modelo: string; velocidad: number; direccion: number; nota: number }>;
}

export interface PrevisionSpotWeb {
  spot: Spot;
  emitida: string;
  horas: HoraWeb[];
  dias: DiaWeb[];
  mareas: Prevision['mareas'];
  /** Serie completa del nivel del mar (para la curva), en el eje de `horas`. */
  avisos: string[];
  boya: (BoyaRef & { distanciaKm: number }) | null;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

export function momento(h: HoraPrevision | null | undefined): MomentoWeb | null {
  if (!h) return null;
  return {
    tiempo: h.tiempo,
    fecha: h.local.fecha,
    horaLocal: h.local.hora,
    deDia: h.esDeDia,
    nota: h.valoracion.nota,
    alturaRompiente: h.valoracion.alturaRompiente,
    viento: h.viento && h.valoracion.viento
      ? { velocidad: Math.round(h.viento.velocidad), direccion: Math.round(h.viento.direccion), tipo: h.valoracion.viento.tipo }
      : null,
    confianza: h.confianza.nivel,
    limitante: h.valoracion.limitante,
    grande: h.valoracion.grande,
  };
}

function dia(d: ResumenDia | undefined): DiaWeb | null {
  if (!d) return null;
  return { fecha: d.fecha, mejor: momento(d.mejor), alturaMin: d.alturaMin, alturaMax: d.alturaMax };
}

/** Hora en curso: la última cuyo inicio ya ha pasado. */
function horaActual(p: Prevision, ahora: Date): HoraPrevision | null {
  let actual: HoraPrevision | null = null;
  for (const h of p.horas) if (Date.parse(h.tiempo) <= ahora.getTime()) actual = h;
  return actual;
}

export function resumenSpot(spot: Spot, p: Prevision, ahora: Date): ResumenSpotWeb {
  const fin6 = ahora.getTime() + 6 * 3600_000;
  const proximas = p.horas
    .filter((h) => h.esDeDia && Date.parse(h.tiempo) >= ahora.getTime() - 3600_000 && Date.parse(h.tiempo) <= fin6)
    .reduce<HoraPrevision | null>((m, h) => (!m || h.valoracion.nota > m.valoracion.nota ? h : m), null);
  const hoyFecha = horaActual(p, ahora)?.local.fecha ?? p.dias[0]?.fecha;
  const i = p.dias.findIndex((d) => d.fecha === hoyFecha);
  return {
    id: spot.id,
    nombre: spot.nombre,
    localidad: spot.localidad,
    region: spot.region,
    lat: spot.playa.lat,
    lon: spot.playa.lon,
    verificado: spot.verificado,
    confianzaSpot: spot.confianza,
    ahora: momento(horaActual(p, ahora)),
    proximas: momento(proximas),
    hoy: i >= 0 ? dia(p.dias[i]) : null,
    manana: i >= 0 ? dia(p.dias[i + 1]) : null,
    zonaHoraria: spot.zonaHoraria,
    agua: (() => {
      const a = horaActual(p, ahora)?.temperaturaAgua;
      return a === null || a === undefined ? null : Math.round(a * 10) / 10;
    })(),
    proximaMarea: (() => {
      const m = p.mareas.find((x) => Date.parse(x.tiempo) > ahora.getTime());
      return m ? { tipo: m.tipo, tiempo: m.tiempo } : null;
    })(),
    dias: hoyFecha ? diasConTramos(p, hoyFecha, 6) : [],
    horas: p.horas
      .filter((h) => Date.parse(h.tiempo) >= ahora.getTime() - 3600_000 && Date.parse(h.tiempo) <= ahora.getTime() + 36 * 3600_000)
      .map((h) => momento(h)!),
    mareas: p.mareas.filter((m) => Date.parse(m.tiempo) > ahora.getTime()).slice(0, 6).map((m) => ({ tipo: m.tipo, tiempo: m.tiempo })),
  };
}

export function boyaMasCercana(p: LatLon, boyas: BoyaRef[]): (BoyaRef & { distanciaKm: number }) | null {
  let mejor: (BoyaRef & { distanciaKm: number }) | null = null;
  for (const b of boyas) {
    const d = distanciaKm(p, b);
    if (!mejor || d < mejor.distanciaKm) mejor = { ...b, distanciaKm: Math.round(d) };
  }
  return mejor;
}

export function previsionWeb(spot: Spot, p: Prevision, emitida: string, ahora: Date, boyas: BoyaRef[]): PrevisionSpotWeb {
  const desde = ahora.getTime() - 3 * 3600_000;
  return {
    spot,
    emitida,
    horas: p.horas
      .filter((h) => Date.parse(h.tiempo) >= desde)
      .map((h) => ({
        tiempo: h.tiempo,
        fecha: h.local.fecha,
        hora: h.local.hora,
        deDia: h.esDeDia,
        nota: h.valoracion.nota,
        alturaRompiente: h.valoracion.alturaRompiente,
        alturaUtil: h.valoracion.alturaUtil,
        periodo: h.valoracion.periodoDominante,
        componentes: h.valoracion.componentes
          .filter((c) => c.altura >= 0.1)
          .map((c) => ({ tipo: c.tipo, altura: r2(c.altura), periodo: r1(c.periodo), direccion: Math.round(c.direccion), factorDireccion: r2(c.factorDireccion), deTierra: c.deTierra })),
        viento: h.viento && h.valoracion.viento
          ? { velocidad: r1(h.viento.velocidad), direccion: Math.round(h.viento.direccion), rachas: h.viento.rachas === null ? null : Math.round(h.viento.rachas), tipo: h.valoracion.viento.tipo }
          : null,
        marea: h.marea ? { nivel: r2(h.marea.nivel), relativa: r2(h.marea.relativa), tendencia: h.marea.tendencia } : null,
        agua: h.temperaturaAgua === null ? null : r1(h.temperaturaAgua),
        factores: Object.fromEntries(Object.entries(h.valoracion.factores).map(([k, v]) => [k, r2(v)])) as Record<NombreFactor, number>,
        limitante: h.valoracion.limitante,
        grande: h.valoracion.grande,
        motivo: h.valoracion.motivo,
        confianza: { nivel: h.confianza.nivel, valor: h.confianza.valor, motivo: h.confianza.motivo },
        modelosOleaje: h.porModeloOleaje.map((m) => ({
          modelo: m.modelo,
          altura: m.oleajeTotal ? r2(m.oleajeTotal.altura) : null,
          periodo: m.oleajeTotal?.periodo != null ? r1(m.oleajeTotal.periodo) : null,
          nota: m.nota,
          separaSwell: m.separaSwell,
        })),
        modelosViento: h.porModeloViento.map((m) => ({ modelo: m.modelo, velocidad: r1(m.viento.velocidad), direccion: Math.round(m.viento.direccion), nota: m.nota })),
      })),
    dias: p.dias.filter((d) => Date.parse(`${d.fecha}T23:59:59Z`) >= ahora.getTime() - 24 * 3600_000).map((d) => dia(d)!),
    mareas: p.mareas.filter((m) => Date.parse(m.tiempo) >= desde),
    avisos: p.avisos,
    boya: boyaMasCercana(spot.playa, boyas),
  };
}

/**
 * Pone al día un resumen generado antes (publicación estática): elige la hora actual,
 * las próximas 6 h, la próxima marea y, si ha cambiado el día, hoy/mañana y la tira de días.
 * Función pura: el móvil la aplica con su propio reloj.
 */
export function refrescarResumen(r: ResumenSpotWeb, ahora: Date, hoyLocal: string): ResumenSpotWeb {
  const t = ahora.getTime();
  const pasadas = r.horas.filter((h) => Date.parse(h.tiempo) <= t);
  const actual = pasadas.at(-1) ?? r.ahora;
  const ventana = r.horas.filter((h) => h.deDia && Date.parse(h.tiempo) >= t - 3600_000 && Date.parse(h.tiempo) <= t + 6 * 3600_000);
  const proximas = ventana.reduce<MomentoWeb | null>((m, h) => (!m || h.nota > m.nota ? h : m), null);
  const mareas = r.mareas.filter((m) => Date.parse(m.tiempo) > t);

  let hoy = r.hoy;
  let manana = r.manana;
  if (hoy && hoy.fecha < hoyLocal) {
    hoy = manana && manana.fecha === hoyLocal ? manana : null;
    manana = null;
  }
  // La mejor hora de hoy no puede ser una que ya pasó: se recalcula con las horas disponibles.
  if (hoy) {
    const restantes = r.horas.filter((h) => h.fecha === hoy!.fecha && h.deDia && Date.parse(h.tiempo) >= t - 3600_000);
    const mejor = restantes.reduce<MomentoWeb | null>((m, h) => (!m || h.nota > m.nota ? h : m), null);
    hoy = { ...hoy, mejor: mejor ?? (hoy.fecha === r.hoy?.fecha ? null : hoy.mejor) };
  }
  return {
    ...r,
    ahora: actual,
    proximas,
    hoy,
    manana,
    proximaMarea: mareas[0] ?? null,
    dias: r.dias.filter((d) => d.fecha >= hoyLocal).slice(0, 5),
  };
}
