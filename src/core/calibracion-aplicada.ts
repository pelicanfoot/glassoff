/**
 * Calibración APLICADA a la previsión (aprobada por el usuario el 2026-12-02).
 *
 * Son valores fijos, copiados de las propuestas de calibración de ese día (verificación de 60 días
 * frente a las boyas de Puertos del Estado; ajuste con los 40 primeros días y evaluación con los
 * 20 últimos). No se recalculan solos: para actualizarlos hay que volver a aprobarlos.
 *
 * Por región:
 *  · pesosSwell — peso de cada modelo que separa el swell en el consenso de los componentes
 *    (antes, los tres pesaban lo mismo).
 *  · pesosAltura — pesos de los cuatro modelos (incluido ECMWF WAM, que no separa el swell) para
 *    la ALTURA total: los componentes se reescalan para que su altura total coincida con la media
 *    ponderada de los cuatro. Es la variante "+ ECMWF" de Fiabilidad.
 *
 * Error medio de la altura a 1–3 días en la evaluación (m): antes → después
 *   Cantábrico 0,39 → 0,31 · Galicia 0,33 → 0,28 · Atlántico sur 0,19 → 0,15 · Canarias 0,29 → 0,15
 */
import type { Region } from './spots.ts';

export interface CalibracionRegion {
  pesosSwell: Record<string, number>;
  pesosAltura: Record<string, number>;
}

export const FECHA_CALIBRACION = '2026-12-02';

export const CALIBRACION: Record<Region, CalibracionRegion> = {
  galicia: {
    pesosSwell: { meteofrance_wave: 0.48, ncep_gfswave016: 0.3, dwd_gwam: 0.22 },
    pesosAltura: { meteofrance_wave: 0.32, ncep_gfswave016: 0.2, dwd_gwam: 0.15, ecmwf_wam: 0.33 },
  },
  cantabrico: {
    pesosSwell: { meteofrance_wave: 0.47, ncep_gfswave016: 0.22, dwd_gwam: 0.31 },
    pesosAltura: { meteofrance_wave: 0.29, ncep_gfswave016: 0.13, dwd_gwam: 0.19, ecmwf_wam: 0.39 },
  },
  'atlantico-sur': {
    pesosSwell: { meteofrance_wave: 0.49, ncep_gfswave016: 0.26, dwd_gwam: 0.25 },
    pesosAltura: { meteofrance_wave: 0.31, ncep_gfswave016: 0.17, dwd_gwam: 0.16, ecmwf_wam: 0.36 },
  },
  canarias: {
    pesosSwell: { meteofrance_wave: 0.42, ncep_gfswave016: 0.52, dwd_gwam: 0.06 },
    pesosAltura: { meteofrance_wave: 0.28, ncep_gfswave016: 0.35, dwd_gwam: 0.04, ecmwf_wam: 0.34 },
  },
};

/** Límites del reescalado de altura: una corrección mayor indicaría datos raros, no calibración. */
export const ESCALA_ALTURA_MIN = 0.6;
export const ESCALA_ALTURA_MAX = 1.5;
