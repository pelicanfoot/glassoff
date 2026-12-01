/**
 * Salida y puesta del sol (ecuación del amanecer, precisión ~1–2 min; suficiente para
 * decidir qué horas son "de día" al resumir la mejor sesión de cada jornada).
 */
const rad = (g: number) => (g * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const J2000 = 2451545;

function fechaJuliana(ms: number): number {
  return ms / 86400000 + 2440587.5;
}
function msDeJuliana(j: number): number {
  return (j - 2440587.5) * 86400000;
}

/**
 * @param fechaUtc día (se usa su fecha UTC)
 * @returns instantes de salida y puesta (UTC) o null si es día/noche polar (no ocurre en España).
 */
export function salidaPuestaSol(fechaUtc: Date, lat: number, lon: number): { salida: Date; puesta: Date } | null {
  const mediodia = Date.UTC(fechaUtc.getUTCFullYear(), fechaUtc.getUTCMonth(), fechaUtc.getUTCDate(), 12);
  const n = Math.round(fechaJuliana(mediodia) - J2000 + 0.0008);
  const jEstrella = n - lon / 360;
  const M = (357.5291 + 0.98560028 * jEstrella) % 360;
  const C = 1.9148 * Math.sin(rad(M)) + 0.02 * Math.sin(rad(2 * M)) + 0.0003 * Math.sin(rad(3 * M));
  const lambda = (M + C + 180 + 102.9372) % 360;
  const jTransito = J2000 + jEstrella + 0.0053 * Math.sin(rad(M)) - 0.0069 * Math.sin(rad(2 * lambda));
  const sinDelta = Math.sin(rad(lambda)) * Math.sin(rad(23.4397));
  const cosDelta = Math.cos(Math.asin(sinDelta));
  const cosW = (Math.sin(rad(-0.833)) - Math.sin(rad(lat)) * sinDelta) / (Math.cos(rad(lat)) * cosDelta);
  if (cosW < -1 || cosW > 1) return null;
  const w = deg(Math.acos(cosW));
  return {
    salida: new Date(msDeJuliana(jTransito - w / 360)),
    puesta: new Date(msDeJuliana(jTransito + w / 360)),
  };
}
