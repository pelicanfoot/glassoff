/**
 * Catálogo de modelos de Open-Meteo usados por Glassoff.
 *
 * Identificadores comprobados con peticiones reales (diciembre 2026):
 * - `dwd_ewam` NO devuelve datos en España → descartado.
 * - `ecmwf_wam` solo da oleaje total (sin separar swell) → se usa para comparar
 *   alturas y en el índice de confianza, pero no para la nota.
 * - Viento: AROME cubre Cantábrico, Mediterráneo norte y Baleares (~58 h);
 *   HARMONIE (KNMI/DMI) cubre Galicia, Cantábrico y Cataluña (~70 h);
 *   en Cádiz, Málaga y Canarias solo hay ICON-EU, ECMWF y GFS.
 *   Fuera de su dominio, Open-Meteo omite la variable o la devuelve toda a null.
 */

export type Fuente = 'oleaje' | 'mar' | 'viento';

export interface ModeloOleaje {
  id: string;
  nombre: string;
  resolucion: string;
  /** ¿Separa swell primario/secundario/mar de viento? Solo estos entran en la nota. */
  separaSwell: boolean;
  /** Peso en el consenso (solo modelos que separan swell). */
  peso: number;
  variables: readonly string[];
  credito: string;
}

const TOTAL = ['wave_height', 'wave_period', 'wave_direction'] as const;
const SWELL = ['swell_wave_height', 'swell_wave_period', 'swell_wave_direction'] as const;
const SWELL2 = ['secondary_swell_wave_height', 'secondary_swell_wave_period', 'secondary_swell_wave_direction'] as const;
const MAR_VIENTO = ['wind_wave_height', 'wind_wave_period', 'wind_wave_direction'] as const;

export const MODELOS_OLEAJE: readonly ModeloOleaje[] = [
  {
    id: 'meteofrance_wave',
    nombre: 'Météo-France MFWAM',
    resolucion: '0,083° (~9 km)',
    separaSwell: true,
    peso: 1,
    variables: [...TOTAL, ...SWELL, ...SWELL2, ...MAR_VIENTO],
    credito: 'MFWAM: generado con información del Servicio Marino Copernicus de la UE (Météo-France)',
  },
  {
    id: 'ncep_gfswave016',
    nombre: 'NOAA GFS-Wave',
    resolucion: '0,16° (~16 km)',
    separaSwell: true,
    peso: 1,
    variables: [...TOTAL, ...SWELL, ...SWELL2, ...MAR_VIENTO],
    credito: 'GFS-Wave: NOAA NCEP',
  },
  {
    id: 'dwd_gwam',
    nombre: 'DWD GWAM',
    resolucion: '0,25° (~25 km)',
    separaSwell: true,
    peso: 1,
    variables: [...TOTAL, ...SWELL, 'swell_wave_peak_period', ...MAR_VIENTO],
    credito: 'GWAM: Servicio Meteorológico Alemán (DWD)',
  },
  {
    id: 'ecmwf_wam',
    nombre: 'ECMWF WAM',
    resolucion: '~9 km',
    separaSwell: false,
    peso: 0,
    variables: [...TOTAL, 'wave_peak_period'],
    credito: 'ECMWF WAM: Centro Europeo de Previsiones Meteorológicas a Medio Plazo (ECMWF)',
  },
];

/** Nivel del mar (marea incluida) y temperatura del agua. */
export const MODELO_MAR = {
  id: 'meteofrance_currents',
  nombre: 'Météo-France SMOC',
  resolucion: '0,08° (~8 km)',
  variables: ['sea_level_height_msl', 'sea_surface_temperature'] as const,
  credito: 'SMOC (corrientes y mareas): Servicio Marino Copernicus de la UE (Météo-France)',
};

export interface ModeloViento {
  id: string;
  nombre: string;
  resolucion: string;
  /** Peso en el consenso. Los modelos de la misma familia comparten peso para no contarlos doble. */
  peso: number;
  credito: string;
}

export const MODELOS_VIENTO: readonly ModeloViento[] = [
  { id: 'meteofrance_arome_france_hd', nombre: 'AROME HD', resolucion: '1,5 km', peso: 1, credito: 'AROME: Météo-France' },
  { id: 'meteofrance_arome_france', nombre: 'AROME', resolucion: '2,5 km', peso: 0.5, credito: 'AROME: Météo-France' },
  { id: 'knmi_harmonie_arome_europe', nombre: 'HARMONIE (KNMI)', resolucion: '5,5 km', peso: 0.5, credito: 'HARMONIE-AROME: KNMI' },
  { id: 'dmi_harmonie_arome_europe', nombre: 'HARMONIE (DMI)', resolucion: '2 km', peso: 0.5, credito: 'HARMONIE-AROME: DMI' },
  { id: 'icon_eu', nombre: 'ICON-EU', resolucion: '7 km', peso: 1, credito: 'ICON: Servicio Meteorológico Alemán (DWD)' },
  { id: 'ecmwf_ifs', nombre: 'ECMWF IFS', resolucion: '9 km', peso: 1, credito: 'IFS: ECMWF' },
  { id: 'gfs_seamless', nombre: 'GFS', resolucion: '13–25 km', peso: 0.5, credito: 'GFS: NOAA NCEP' },
];

export const VARIABLES_VIENTO = ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m'] as const;

export const URL_MARINE = 'https://marine-api.open-meteo.com/v1/marine';
export const URL_FORECAST = 'https://api.open-meteo.com/v1/forecast';

/** Días de previsión que se piden (7 días locales completos + margen). */
export const DIAS_PREVISION = 8;

export const CREDITO_OPEN_METEO = 'Datos meteorológicos: Open-Meteo.com (CC BY 4.0)';

export function creditos(): string[] {
  return [
    CREDITO_OPEN_METEO,
    ...new Set([...MODELOS_OLEAJE.map((m) => m.credito), MODELO_MAR.credito, ...MODELOS_VIENTO.map((m) => m.credito)]),
  ];
}

/**
 * Rangos físicos plausibles. Un valor fuera de rango se descarta (null) y se registra.
 * Protege la nota de datos corruptos sin ocultarlo.
 */
export const RANGOS_VALIDOS: Record<string, [number, number]> = {
  wave_height: [0, 25],
  swell_wave_height: [0, 25],
  secondary_swell_wave_height: [0, 25],
  wind_wave_height: [0, 25],
  wave_period: [0, 30],
  wave_peak_period: [0, 30],
  swell_wave_period: [0, 30],
  swell_wave_peak_period: [0, 30],
  secondary_swell_wave_period: [0, 30],
  wind_wave_period: [0, 30],
  wave_direction: [0, 360],
  swell_wave_direction: [0, 360],
  secondary_swell_wave_direction: [0, 360],
  wind_wave_direction: [0, 360],
  sea_level_height_msl: [-6, 6],
  sea_surface_temperature: [-2, 35],
  wind_speed_10m: [0, 250],
  wind_direction_10m: [0, 360],
  wind_gusts_10m: [0, 300],
};
