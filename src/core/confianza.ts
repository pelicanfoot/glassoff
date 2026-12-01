/**
 * Índice de confianza de una hora de previsión.
 *
 * Idea: si los modelos coinciden, la previsión es más fiable; si discrepan, hay que
 * decirlo claramente. Se miden tres dispersiones, cada una normalizada para que
 * 1 = "discrepancia grande":
 *
 *   · Altura total entre modelos de oleaje (incluido ECMWF WAM):
 *       coeficiente de variación  cv = σ(H) / max(media(H), 0,3 m)        → cv / 0,30
 *   · Nota según cada modelo de oleaje (con el viento de consenso):  σ / 1,0 puntos
 *   · Nota según cada modelo de viento (con el oleaje de consenso):  σ / 1,0 puntos
 *
 *   dispersión = máximo de las tres
 *   valor      = (1 − 0,6 · dispersión) · (1 − 0,3 · min(horizonte / 168 h, 1)),  limitado a [0, 1]
 *
 * Niveles: alta ≥ 0,65 · media ≥ 0,40 · baja < 0,40.
 * Con menos de 2 modelos de oleaje no se puede medir la dispersión: como mucho "media".
 * Los umbrales se calibrarán en la fase 3 con el error real observado.
 */
import { desviacion, limitar, media, redondear } from './matematicas.ts';

export type NivelConfianza = 'alta' | 'media' | 'baja';

export interface EntradaConfianza {
  alturasTotales: number[];
  notasPorModeloOleaje: number[];
  notasPorModeloViento: number[];
  /** Horas desde ahora hasta la hora prevista. */
  horizonteHoras: number;
}

export interface Confianza {
  valor: number;
  nivel: NivelConfianza;
  dispersionAltura: number | null;
  dispersionNotaOleaje: number | null;
  dispersionNotaViento: number | null;
  /** Explicación corta de lo que más resta confianza. */
  motivo: string;
}

export const CONFIG_CONFIANZA = {
  escalaCvAltura: 0.3,
  alturaMinimaCv: 0.3,
  escalaNota: 1,
  pesoDispersion: 0.6,
  horizonteMaxHoras: 168,
  penalizacionHorizonte: 0.3,
  umbralAlta: 0.65,
  umbralMedia: 0.4,
};

export function calcularConfianza(e: EntradaConfianza, cfg = CONFIG_CONFIANZA): Confianza {
  const sH = desviacion(e.alturasTotales);
  const mH = media(e.alturasTotales);
  const cv = e.alturasTotales.length >= 2 && sH !== null && mH !== null ? sH / Math.max(mH, cfg.alturaMinimaCv) : null;
  const sO = e.notasPorModeloOleaje.length >= 2 ? desviacion(e.notasPorModeloOleaje) : null;
  const sV = e.notasPorModeloViento.length >= 2 ? desviacion(e.notasPorModeloViento) : null;

  const partes: Array<[string, number]> = [];
  if (cv !== null) partes.push(['los modelos discrepan en la altura', cv / cfg.escalaCvAltura]);
  if (sO !== null) partes.push(['los modelos de oleaje discrepan', sO / cfg.escalaNota]);
  if (sV !== null) partes.push(['los modelos de viento discrepan', sV / cfg.escalaNota]);

  const dispersion = partes.reduce((m, [, d]) => Math.max(m, d), 0);
  const fHorizonte = 1 - cfg.penalizacionHorizonte * limitar(e.horizonteHoras / cfg.horizonteMaxHoras);
  let valor = limitar(1 - cfg.pesoDispersion * dispersion) * fHorizonte;

  const pocosModelos = e.alturasTotales.length < 2 && e.notasPorModeloOleaje.length < 2;
  if (pocosModelos) valor = Math.min(valor, cfg.umbralAlta - 0.01);

  const nivel: NivelConfianza = valor >= cfg.umbralAlta ? 'alta' : valor >= cfg.umbralMedia ? 'media' : 'baja';

  let motivo: string;
  const peor = partes.reduce<[string, number] | null>((m, p) => (m === null || p[1] > m[1] ? p : m), null);
  if (pocosModelos) motivo = 'solo hay un modelo de oleaje: no se puede contrastar';
  else if (peor && peor[1] >= 0.5) motivo = peor[0];
  else if (e.horizonteHoras > 96) motivo = 'previsión a más de 4 días';
  else motivo = 'los modelos coinciden';

  return {
    valor: redondear(valor, 2),
    nivel,
    dispersionAltura: cv === null ? null : redondear(cv, 2),
    dispersionNotaOleaje: sO === null ? null : redondear(sO, 2),
    dispersionNotaViento: sV === null ? null : redondear(sV, 2),
    motivo,
  };
}
