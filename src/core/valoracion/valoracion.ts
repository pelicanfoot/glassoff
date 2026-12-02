/**
 * Valoración de condiciones de surf: nota 0–5 por hora y spot.
 *
 * Es una FUNCIÓN PURA: mismas entradas → misma salida, sin red ni reloj.
 * Así se puede testear, explicar y calibrar.
 *
 * Esquema del cálculo
 * -------------------
 * 1. Dirección. Para cada componente de oleaje (swell 1/2/3, mar de viento):
 *      fDir = 1 dentro de la ventana; fuera cae suavemente hasta 0 a `caidaFueraDeVentana` grados;
 *      0 si el oleaje viene de tierra (más de `anguloTierra` grados respecto a la orientación).
 * 2. Energía de cada componente ≈ H² · T · fDir.
 * 3. Altura útil en mar abierto = √(Σ H² · fDir · cos θ)  (suma energética de lo que entra; θ es el
 *    ángulo con la orientación de la playa: el swell que entra de lado llega más pequeño).
 *    Periodo dominante = media de los periodos ponderada por la energía.
 *    Altura útil en rompiente = altura útil × factor de periodo (asomeramiento aproximado).
 * 4. Factores (0–1):
 *      dirección — calidad según cuánto entra el swell: √(Σ E·fDir / Σ E) sobre los componentes que
 *                  no vienen de tierra. Un swell que entra de refilón (refractado) llega más pequeño
 *                  (ya reflejado en la altura útil) y además menos ordenado e inconstante.
 *      tamaño  — encaje de la altura en rompiente con el perfil del usuario
 *      periodo — más periodo, mejor calidad (5 s → 0,25 · 13 s → 1)
 *      viento  — offshore suave = 1; la componente onshore/cruzada penaliza según velocidad; rachas penalizan
 *      marea   — solo si hay dato y el spot tiene preferencia
 * 5. Nota = 5 · dirección · tamaño · periodo · viento · marea.
 *
 * Todas las constantes están en ./config.ts.
 */
import { diferencia, distanciaAlArco, cardinal } from '../angulos.ts';
import { limitar, redondear, transicion } from '../matematicas.ts';
import type { Perfil } from '../perfil.ts';
import type { Spot } from '../spots.ts';
import { CONFIG_VALORACION, type ConfigValoracion } from './config.ts';
import { nivelDeNota, type Nivel } from './escala.ts';

export type TipoComponente = 'swell-1' | 'swell-2' | 'swell-3' | 'mar-de-viento' | 'total';

export interface ComponenteOleaje {
  tipo: TipoComponente;
  /** Altura significativa (m). */
  altura: number;
  /** Periodo (s). */
  periodo: number;
  /** Dirección de donde viene (grados). */
  direccion: number;
}

export interface VientoHora {
  /** km/h a 10 m. */
  velocidad: number;
  /** Dirección de donde viene (grados). */
  direccion: number;
  /** km/h; null si no hay dato. */
  rachas: number | null;
}

export interface EntradaValoracion {
  componentes: ComponenteOleaje[];
  viento: VientoHora | null;
  /** Marea relativa: 0 = bajamar, 1 = pleamar. null si no hay dato. */
  mareaRelativa: number | null;
}

export type ParametrosSpot = Pick<Spot, 'orientacion' | 'ventanaSwell' | 'vientoOffshore' | 'marea'>;

export type TipoViento = 'calma' | 'offshore' | 'cruzado' | 'onshore';

export interface ComponenteValorado extends ComponenteOleaje {
  factorDireccion: number;
  deTierra: boolean;
  /** Energía relativa ≈ H² · T · fDir. */
  energia: number;
  /** Fracción de H² que llega a la orilla por la incidencia oblicua (cos θ). */
  factorIncidencia: number;
}

export type NombreFactor = 'direccion' | 'tamano' | 'periodo' | 'viento' | 'marea';

export interface Valoracion {
  /** Nota 0–5 con un decimal. */
  nota: number;
  nivel: Nivel;
  /** Altura útil estimada en rompiente (m). */
  alturaRompiente: number;
  /** Altura útil en mar abierto: solo lo que entra por la ventana (m). */
  alturaUtil: number;
  periodoDominante: number | null;
  factores: Record<NombreFactor, number>;
  componentes: ComponenteValorado[];
  viento: { tipo: TipoViento; anguloAlOffshore: number; componenteOnshore: number } | null;
  /** Factor que más limita la nota (si alguno baja de 0,8). */
  limitante: NombreFactor | null;
  /** La ola en rompiente supera el máximo del perfil (si el tamaño limita, es por grande, no por pequeña). */
  grande: boolean;
  /** Explicación corta en español. */
  motivo: string;
}

// ---------------------------------------------------------------------------
// Factores individuales (exportados para testearlos por separado)
// ---------------------------------------------------------------------------

/** Factor de dirección de un tren de olas para un spot. */
export function factorDireccion(
  direccion: number,
  spot: Pick<Spot, 'orientacion' | 'ventanaSwell'>,
  cfg: ConfigValoracion = CONFIG_VALORACION,
): { factor: number; deTierra: boolean } {
  if (diferencia(direccion, spot.orientacion) > cfg.direccion.anguloTierra) return { factor: 0, deTierra: true };
  const fuera = distanciaAlArco(direccion, spot.ventanaSwell.desde, spot.ventanaSwell.hasta);
  if (fuera === 0) return { factor: 1, deTierra: false };
  // Coseno al cuadrado: caída suave, tangente horizontal en el borde de la ventana.
  const t = limitar(fuera / cfg.direccion.caidaFueraDeVentana);
  return { factor: Math.cos((t * Math.PI) / 2) ** 2, deTierra: false };
}

/** cos θ entre el swell y la orientación de la playa, limitado a `anguloMaxIncidencia`. */
export function factorIncidencia(direccion: number, orientacion: number, cfg: ConfigValoracion = CONFIG_VALORACION): number {
  const theta = Math.min(diferencia(direccion, orientacion), cfg.direccion.anguloMaxIncidencia);
  return Math.cos((theta * Math.PI) / 180);
}

/** Altura en mar abierto → altura aproximada en rompiente según el periodo. */
export function factorAlturaRompiente(periodo: number, cfg: ConfigValoracion = CONFIG_VALORACION): number {
  const a = cfg.alturaRompiente;
  return limitar(a.base + a.pendiente * (periodo - a.tRef), a.min, a.max);
}

/** Encaje de la altura en rompiente con el perfil (1 dentro del rango preferido). */
export function factorTamano(altura: number, perfil: Perfil, cfg: ConfigValoracion = CONFIG_VALORACION): number {
  if (altura <= cfg.tamano.plato) return 0;
  if (altura < perfil.alturaMin) {
    const inicio = Math.max(cfg.tamano.plato, perfil.alturaMin * cfg.tamano.fraccionBajoMinimo);
    return transicion(inicio, perfil.alturaMin, altura);
  }
  if (altura <= perfil.alturaMax) return 1;
  const fin = perfil.alturaMax * (1 + cfg.tamano.margenSobreMaximo);
  return 1 - transicion(perfil.alturaMax, fin, altura);
}

/** Calidad según el periodo dominante. */
export function factorPeriodo(periodo: number, cfg: ConfigValoracion = CONFIG_VALORACION): number {
  const p = cfg.periodo;
  return p.minimo + (1 - p.minimo) * transicion(p.desde, p.hasta, periodo);
}

/** Factor de viento y su clasificación respecto al offshore del spot. */
export function factorViento(
  viento: VientoHora,
  vientoOffshore: number,
  cfg: ConfigValoracion = CONFIG_VALORACION,
): { factor: number; tipo: TipoViento; anguloAlOffshore: number; componenteOnshore: number } {
  const c = cfg.viento;
  const v = Math.max(0, viento.velocidad);
  const angulo = diferencia(viento.direccion, vientoOffshore);
  const coseno = Math.cos((angulo * Math.PI) / 180);
  const tipo: TipoViento = v < c.calma ? 'calma' : angulo <= 45 ? 'offshore' : angulo <= 135 ? 'cruzado' : 'onshore';

  // Componente que sopla hacia la playa (0 con offshore puro, v con onshore puro).
  const u = tipo === 'calma' ? 0 : (v * (1 - coseno)) / 2;
  const fOnshore = Math.exp(-((u / c.escalaOnshore) ** c.exponenteOnshore));

  // Offshore demasiado fuerte.
  const vOff = Math.max(0, (v * (1 + coseno)) / 2);
  const fOffFuerte = 1 - c.offshoreFuertePenalizacionMax * transicion(c.offshoreFuerteDesde, c.offshoreFuerteHasta, vOff);

  // Rachas.
  let fRachas = 1;
  if (viento.rachas !== null && Number.isFinite(viento.rachas)) {
    const exceso = Math.max(0, viento.rachas - v);
    fRachas *= 1 - c.rachaDiferenciaPenalizacionMax * transicion(c.rachaDiferenciaDesde, c.rachaDiferenciaHasta, exceso);
    fRachas *= 1 - c.rachaAbsolutaPenalizacionMax * transicion(c.rachaAbsolutaDesde, c.rachaAbsolutaHasta, viento.rachas);
  }
  return { factor: fOnshore * fOffFuerte * fRachas, tipo, anguloAlOffshore: angulo, componenteOnshore: u };
}

/** Factor de marea según la preferencia del spot. */
export function factorMarea(
  mareaRelativa: number | null,
  marea: Spot['marea'],
  cfg: ConfigValoracion = CONFIG_VALORACION,
): number {
  if (mareaRelativa === null || !marea || marea.preferencia === 'todas') return 1;
  const rango = cfg.marea.rangos[marea.preferencia];
  if (!rango) return 1;
  const [a, b] = rango;
  const d = mareaRelativa < a ? a - mareaRelativa : mareaRelativa > b ? mareaRelativa - b : 0;
  return 1 - cfg.marea.penalizacionMax * transicion(0, cfg.marea.distanciaMax, d);
}

// ---------------------------------------------------------------------------
// Valoración completa
// ---------------------------------------------------------------------------

const NOMBRES_FACTOR: Record<NombreFactor, string> = {
  direccion: 'dirección del swell',
  tamano: 'tamaño',
  periodo: 'periodo corto',
  viento: 'viento',
  marea: 'marea',
};

export function valorarHora(
  entrada: EntradaValoracion,
  spot: ParametrosSpot,
  perfil: Perfil,
  cfg: ConfigValoracion = CONFIG_VALORACION,
): Valoracion {
  const componentes: ComponenteValorado[] = entrada.componentes
    .filter((c) => Number.isFinite(c.altura) && c.altura > 0 && Number.isFinite(c.periodo) && Number.isFinite(c.direccion))
    .map((c) => {
      const { factor, deTierra } = factorDireccion(c.direccion, spot, cfg);
      return {
        ...c,
        factorDireccion: factor,
        deTierra,
        energia: c.altura ** 2 * c.periodo * factor,
        factorIncidencia: factorIncidencia(c.direccion, spot.orientacion, cfg),
      };
    });

  const sumaH2 = componentes.reduce((s, c) => s + c.altura ** 2 * c.factorDireccion * c.factorIncidencia, 0);
  const sumaE = componentes.reduce((s, c) => s + c.energia, 0);
  const alturaUtil = Math.sqrt(sumaH2);
  const periodoDominante = sumaE > 0 ? componentes.reduce((s, c) => s + c.periodo * c.energia, 0) / sumaE : null;
  const alturaRompiente = periodoDominante === null ? 0 : alturaUtil * factorAlturaRompiente(periodoDominante, cfg);

  const vientoInfo = entrada.viento ? factorViento(entrada.viento, spot.vientoOffshore, cfg) : null;

  const expuestos = componentes.filter((c) => !c.deTierra);
  const energiaBruta = expuestos.reduce((s, c) => s + c.altura ** 2 * c.periodo, 0);
  const factores: Record<NombreFactor, number> = {
    direccion: energiaBruta > 0 ? Math.sqrt(sumaE / energiaBruta) : 0,
    tamano: factorTamano(alturaRompiente, perfil, cfg),
    periodo: periodoDominante === null ? 0 : factorPeriodo(periodoDominante, cfg),
    viento: vientoInfo ? vientoInfo.factor : 1,
    marea: factorMarea(entrada.mareaRelativa, spot.marea, cfg),
  };

  const bruta = cfg.notaMaxima * factores.direccion * factores.tamano * factores.periodo * factores.viento * factores.marea;
  const nota = redondear(limitar(bruta, 0, cfg.notaMaxima), 1);

  let limitante: NombreFactor | null = null;
  let minimo = 0.8;
  for (const k of Object.keys(factores) as NombreFactor[]) {
    if (factores[k] < minimo) {
      minimo = factores[k];
      limitante = k;
    }
  }

  return {
    nota,
    nivel: nivelDeNota(nota),
    alturaRompiente: redondear(alturaRompiente, 2),
    alturaUtil: redondear(alturaUtil, 2),
    periodoDominante: periodoDominante === null ? null : redondear(periodoDominante, 1),
    factores,
    componentes,
    viento: vientoInfo
      ? { tipo: vientoInfo.tipo, anguloAlOffshore: vientoInfo.anguloAlOffshore, componenteOnshore: vientoInfo.componenteOnshore }
      : null,
    limitante,
    grande: alturaRompiente > perfil.alturaMax,
    motivo: explicar(componentes, alturaRompiente, periodoDominante, entrada.viento, vientoInfo?.tipo ?? null, limitante),
  };
}

function explicar(
  componentes: ComponenteValorado[],
  alturaRompiente: number,
  periodo: number | null,
  viento: VientoHora | null,
  tipoViento: TipoViento | null,
  limitante: NombreFactor | null,
): string {
  const partes: string[] = [];
  const total = componentes.reduce((s, c) => s + c.altura ** 2, 0);
  if (periodo === null || alturaRompiente < 0.05) {
    partes.push(total > 0 ? 'el oleaje no entra (fuera de ventana o desde tierra)' : 'sin oleaje');
  } else {
    partes.push(`${alturaRompiente.toFixed(1).replace('.', ',')} m en rompiente`);
    partes.push(`${periodo.toFixed(0)} s`);
  }
  if (viento && tipoViento) {
    partes.push(tipoViento === 'calma' ? 'viento en calma' : `${tipoViento} ${Math.round(viento.velocidad)} km/h del ${cardinal(viento.direccion)}`);
  } else {
    partes.push('sin dato de viento');
  }
  if (limitante) partes.push(`factor limitante: ${NOMBRES_FACTOR[limitante]}`);
  return partes.join(' · ');
}
