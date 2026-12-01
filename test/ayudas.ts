import type { Spot } from '../src/core/spots.ts';

export const SPOT_PRUEBA: Spot = {
  id: 'prueba',
  nombre: 'Playa de Prueba',
  localidad: 'Donostia',
  provincia: 'Gipuzkoa',
  region: 'cantabrico',
  zonaHoraria: 'Europe/Madrid',
  playa: { lat: 43.326, lon: -1.975 },
  consulta: { lat: 43.353, lon: -1.975 },
  orientacion: 0,
  ventanaSwell: { desde: 290, hasta: 20 },
  vientoOffshore: 180,
  marea: { preferencia: 'media', nota: '' },
  fondo: 'arena',
  tipoRompiente: 'playa',
  nivel: ['principiante', 'intermedio'],
  notas: '',
  confianza: 'alta',
  notasConfianza: '',
  verificado: false,
};

/** n horas desde 2026-12-01T00:00Z, formato de Open-Meteo con timezone=GMT. */
export const horasApi = (n: number) =>
  Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 11, 1, i)).toISOString().slice(0, 16));
