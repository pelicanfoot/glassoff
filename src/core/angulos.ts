/**
 * Utilidades de ángulos y geografía. Convención en todo el proyecto:
 * - Grados, 0 = norte, sentido horario.
 * - Direcciones de oleaje y viento: dirección DE DONDE VIENEN (convención meteorológica).
 * - Orientación de una playa: dirección HACIA DONDE MIRA (hacia el mar).
 */

/** Normaliza un ángulo a [0, 360). */
export function normalizar(grados: number): number {
  const r = grados % 360;
  return r < 0 ? r + 360 : r;
}

/** Diferencia angular mínima entre a y b, en [0, 180]. */
export function diferencia(a: number, b: number): number {
  const d = Math.abs(normalizar(a) - normalizar(b));
  return d > 180 ? 360 - d : d;
}

/** ¿Está `dir` dentro del arco que va de `desde` a `hasta` en sentido horario (bordes incluidos)? */
export function dentroDeArco(dir: number, desde: number, hasta: number): boolean {
  const ancho = normalizar(hasta - desde);
  return normalizar(dir - desde) <= ancho;
}

/** Grados que `dir` está fuera del arco [desde → hasta] (0 si está dentro). */
export function distanciaAlArco(dir: number, desde: number, hasta: number): number {
  if (dentroDeArco(dir, desde, hasta)) return 0;
  return Math.min(diferencia(dir, desde), diferencia(dir, hasta));
}

/** Centro del arco [desde → hasta] en sentido horario. */
export function centroDeArco(desde: number, hasta: number): number {
  return normalizar(desde + normalizar(hasta - desde) / 2);
}

const R_TIERRA_KM = 6371.0088;
const rad = (g: number) => (g * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export interface LatLon {
  lat: number;
  lon: number;
}

/** Distancia ortodrómica en km. */
export function distanciaKm(a: LatLon, b: LatLon): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_TIERRA_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rumbo inicial de a hacia b, en grados [0, 360). */
export function rumbo(a: LatLon, b: LatLon): number {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x =
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return normalizar(deg(Math.atan2(y, x)));
}

/** Punto de destino desde `origen` recorriendo `km` con rumbo `grados`. */
export function destino(origen: LatLon, grados: number, km: number): LatLon {
  const d = km / R_TIERRA_KM;
  const th = rad(grados);
  const la1 = rad(origen.lat);
  const lo1 = rad(origen.lon);
  const la2 = Math.asin(Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(th));
  const lo2 = lo1 + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(la1), Math.cos(d) - Math.sin(la1) * Math.sin(la2));
  return { lat: deg(la2), lon: ((deg(lo2) + 540) % 360) - 180 };
}

/**
 * Media vectorial de direcciones, ponderada (por ejemplo por la velocidad del viento).
 * Devuelve la dirección media y la "longitud resultante" R en [0,1]:
 * 1 = todas coinciden, 0 = se anulan (máxima dispersión).
 */
export function mediaDirecciones(dirs: number[], pesos?: number[]): { media: number; R: number } | null {
  let sx = 0;
  let sy = 0;
  let sw = 0;
  dirs.forEach((d, i) => {
    const w = pesos?.[i] ?? 1;
    sx += w * Math.sin(rad(d));
    sy += w * Math.cos(rad(d));
    sw += w;
  });
  if (sw <= 0) return null;
  const R = Math.hypot(sx, sy) / sw;
  return { media: normalizar(deg(Math.atan2(sx, sy))), R };
}

const PUNTOS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];

/** Punto cardinal en español (16 rumbos). */
export function cardinal(grados: number): string {
  return PUNTOS[Math.round(normalizar(grados) / 22.5) % 16]!;
}
