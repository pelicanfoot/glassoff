/**
 * Comprobaciones con red para spots.json (opcionales: `validar-spots --red`):
 * · el punto de consulta está en el mar (Open-Meteo Elevation: 0 m o menos);
 * · el modelo de oleaje principal devuelve datos y a qué distancia está su celda.
 */
import { distanciaKm } from '../core/angulos.ts';
import { MODELOS_OLEAJE, URL_MARINE } from '../core/openmeteo/modelos.ts';
import type { ProblemaSpot, Spot } from '../core/spots.ts';
import { ClienteOpenMeteo, MAX_PUNTOS_POR_PETICION, trocear } from '../server/openmeteo-cliente.ts';

const URL_ELEVACION = 'https://api.open-meteo.com/v1/elevation';

export async function comprobarPuntosEnMar(spots: Spot[]): Promise<ProblemaSpot[]> {
  const problemas: ProblemaSpot[] = [];
  for (const lote of trocear(spots, 100)) {
    const q = new URLSearchParams({
      latitude: lote.map((s) => s.consulta.lat.toFixed(4)).join(','),
      longitude: lote.map((s) => s.consulta.lon.toFixed(4)).join(','),
    });
    const r = await fetch(`${URL_ELEVACION}?${q}`, { headers: { 'user-agent': 'glassoff/0.1 (uso personal)' } });
    const { elevation } = (await r.json()) as { elevation: number[] };
    lote.forEach((s, i) => {
      const e = elevation[i];
      if (e !== undefined && e > 0) problemas.push({ spotId: s.id, gravedad: 'error', mensaje: `el punto de consulta parece estar en tierra (elevación ${e} m)` });
    });
  }
  const mf = MODELOS_OLEAJE[0]!;
  const cliente = new ClienteOpenMeteo();
  for (const lote of trocear(spots, MAX_PUNTOS_POR_PETICION)) {
    const r = await cliente.pedir({ url: URL_MARINE, puntos: lote.map((s) => s.consulta), modelos: [mf.id], variables: ['wave_height'], dias: 1 });
    lote.forEach((s, i) => {
      const serie = r.ubicaciones[i]!.get(mf.id);
      if (!serie) {
        problemas.push({ spotId: s.id, gravedad: 'error', mensaje: `${mf.id} no devuelve datos en el punto de consulta` });
        return;
      }
      const km = distanciaKm(s.consulta, serie.celda);
      if (km > 10) problemas.push({ spotId: s.id, gravedad: 'aviso', mensaje: `la celda de ${mf.id} está a ${km.toFixed(0)} km del punto de consulta` });
    });
  }
  return problemas;
}
