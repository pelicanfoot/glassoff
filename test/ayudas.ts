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

/** Simula Open-Meteo: devuelve datos para todos los puntos y variables pedidos. */
export function apiFalsa(opts: { nulosSiLatMenorQue?: Record<string, number>; fallos?: number } = {}) {
  let fallos = opts.fallos ?? 0;
  const urls: string[] = [];
  const impl = (async (entrada: string | URL | Request) => {
    const url = new URL(String(entrada));
    urls.push(url.toString());
    if (fallos > 0) {
      fallos--;
      return new Response('Too many requests', { status: 429 });
    }
    const lats = url.searchParams.get('latitude')!.split(',').map(Number);
    const lons = url.searchParams.get('longitude')!.split(',').map(Number);
    const vars = url.searchParams.get('hourly')!.split(',');
    const modelos = url.searchParams.get('models')!.split(',');
    const time = horasApi(24);
    const ubic = lats.map((lat, i) => {
      const hourly: Record<string, unknown> = { time };
      for (const m of modelos) {
        const nulo = opts.nulosSiLatMenorQue?.[m] !== undefined && lat < opts.nulosSiLatMenorQue[m]!;
        for (const v of vars) {
          const k = modelos.length === 1 ? v : `${v}_${m}`;
          hourly[k] = time.map(() => (nulo ? null : v.includes('direction') ? 320 : v.includes('period') ? 11 : 1));
        }
      }
      return { latitude: lat, longitude: lons[i], utc_offset_seconds: 0, hourly };
    });
    return new Response(JSON.stringify(ubic.length === 1 ? ubic[0] : ubic), { status: 200 });
  }) as typeof fetch;
  return { impl, urls };
}

