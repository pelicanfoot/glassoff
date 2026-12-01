/**
 * Cliente HTTP de Open-Meteo: agrupa coordenadas, limita el ritmo, reintenta y
 * contabiliza las "llamadas" según las reglas del plan gratuito.
 *
 * Plan gratuito (comprobado dic. 2026): 600 llamadas/min, 5.000/h, 10.000/día, uso no comercial.
 * Una petición con más de 10 variables o más de 2 semanas cuenta como varias llamadas
 * (fraccional). No está documentado cómo cuentan varias coordenadas; por prudencia
 * estimamos el peor caso: una llamada por coordenada.
 */
import { gzipSync } from 'node:zlib';
import type { LatLon } from '../core/angulos.ts';
import { DIAS_PREVISION } from '../core/openmeteo/modelos.ts';
import { parsearRespuesta, type ResultadoParseo } from '../core/openmeteo/parse.ts';

export interface PeticionOpenMeteo {
  url: string;
  puntos: LatLon[];
  modelos: readonly string[];
  variables: readonly string[];
  dias?: number;
}

export interface RespuestaCruda {
  url: string;
  cuerpoGzip: Buffer;
  estado: number;
}

export interface OpcionesCliente {
  /** Pausa mínima entre peticiones (ms). */
  pausaMs?: number;
  reintentos?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Para tests: sustituye a setTimeout. */
  esperar?: (ms: number) => Promise<void>;
  registro?: (msg: string) => void;
}

/** Máximo de coordenadas por petición (mantiene la URL corta y la respuesta manejable). */
export const MAX_PUNTOS_POR_PETICION = 50;

export function estimarLlamadas(p: PeticionOpenMeteo): number {
  const nVars = p.variables.length * p.modelos.length;
  const factorVars = Math.max(1, nVars / 10);
  const factorDias = Math.max(1, (p.dias ?? DIAS_PREVISION) / 14);
  return p.puntos.length * factorVars * factorDias;
}

export function construirUrl(p: PeticionOpenMeteo): string {
  const q = new URLSearchParams({
    latitude: p.puntos.map((x) => x.lat.toFixed(4)).join(','),
    longitude: p.puntos.map((x) => x.lon.toFixed(4)).join(','),
    hourly: p.variables.join(','),
    models: p.modelos.join(','),
    forecast_days: String(p.dias ?? DIAS_PREVISION),
    timezone: 'GMT',
    cell_selection: 'sea',
    wind_speed_unit: 'kmh',
  });
  return `${p.url}?${q.toString()}`;
}

export function trocear<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

export class ClienteOpenMeteo {
  private ultima = 0;
  llamadasEstimadas = 0;
  peticiones = 0;
  readonly crudas: RespuestaCruda[] = [];
  private readonly o: Required<Omit<OpcionesCliente, 'registro'>> & Pick<OpcionesCliente, 'registro'>;

  constructor(opciones: OpcionesCliente = {}) {
    this.o = {
      pausaMs: opciones.pausaMs ?? 400,
      reintentos: opciones.reintentos ?? 3,
      timeoutMs: opciones.timeoutMs ?? 30_000,
      fetchImpl: opciones.fetchImpl ?? fetch,
      esperar: opciones.esperar ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      registro: opciones.registro,
    };
  }

  async pedir(p: PeticionOpenMeteo): Promise<ResultadoParseo> {
    const url = construirUrl(p);
    const json = await this.obtenerJson(url);
    this.llamadasEstimadas += estimarLlamadas(p);
    return parsearRespuesta(json, p.modelos, p.variables);
  }

  private async obtenerJson(url: string): Promise<unknown> {
    let ultimoError: unknown;
    for (let intento = 0; intento <= this.o.reintentos; intento++) {
      const espera = this.ultima + this.o.pausaMs - Date.now();
      if (espera > 0) await this.o.esperar(espera);
      if (intento > 0) await this.o.esperar(2000 * 2 ** (intento - 1));
      this.ultima = Date.now();
      this.peticiones++;
      try {
        const res = await this.o.fetchImpl(url, {
          signal: AbortSignal.timeout(this.o.timeoutMs),
          headers: { 'user-agent': 'glassoff/0.1 (uso personal)' },
        });
        const texto = await res.text();
        this.crudas.push({ url, estado: res.status, cuerpoGzip: gzipSync(texto) });
        if (res.status === 429 || res.status >= 500) {
          ultimoError = new Error(`HTTP ${res.status}`);
          this.o.registro?.(`  ⚠ HTTP ${res.status}, reintento ${intento + 1}/${this.o.reintentos}`);
          continue;
        }
        // 400 trae {error, reason}: lo interpreta el parseo y lanza un error legible.
        return JSON.parse(texto);
      } catch (e) {
        ultimoError = e;
        this.o.registro?.(`  ⚠ ${(e as Error).message}, reintento ${intento + 1}/${this.o.reintentos}`);
      }
    }
    throw new Error(`Open-Meteo no responde tras ${this.o.reintentos + 1} intentos: ${(ultimoError as Error)?.message}`);
  }
}
