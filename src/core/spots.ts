import { z } from 'zod';
import { centroDeArco, dentroDeArco, diferencia, distanciaKm, normalizar, rumbo } from './angulos.ts';

/** Costa atlántica y Canarias (el Mediterráneo y Baleares se quitaron: allí el surf es ocasional). */
export const REGIONES = ['galicia', 'cantabrico', 'atlantico-sur', 'canarias'] as const;
export type Region = (typeof REGIONES)[number];

export const NOMBRE_REGION: Record<Region, string> = {
  galicia: 'Galicia',
  cantabrico: 'Cantábrico',
  'atlantico-sur': 'Atlántico sur (Huelva y Cádiz)',
  canarias: 'Canarias',
};

export const PREFERENCIAS_MAREA = ['baja', 'baja-media', 'media', 'media-alta', 'alta', 'todas'] as const;

const grados = z.number().min(0).max(360);
const punto = z.object({
  lat: z.number().min(27).max(44.5),
  lon: z.number().min(-18.5).max(4.5),
});

export const esquemaSpot = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'id en kebab-case ASCII'),
    nombre: z.string().min(1),
    localidad: z.string().min(1),
    provincia: z.string().min(1),
    region: z.enum(REGIONES),
    zonaHoraria: z.enum(['Europe/Madrid', 'Atlantic/Canary']),
    /** Punto de la playa donde se surfea. */
    playa: punto,
    /** Punto de consulta del modelo: 1–5 km mar adentro, en aguas abiertas. */
    consulta: punto,
    /** Hacia dónde mira la playa (grados, 0 = N). */
    orientacion: grados,
    /** Ventana de swell óptima: direcciones DE DONDE VIENE el swell, de `desde` a `hasta` en sentido horario. */
    ventanaSwell: z.object({ desde: grados, hasta: grados }),
    /** Dirección DE DONDE VIENE el viento offshore (terral). */
    vientoOffshore: grados,
    marea: z
      .object({ preferencia: z.enum(PREFERENCIAS_MAREA), nota: z.string().optional().default('') })
      .nullable(),
    fondo: z.enum(['arena', 'roca', 'arrecife', 'mixto']),
    tipoRompiente: z.enum(['playa', 'punta', 'arrecife', 'desembocadura']),
    nivel: z.array(z.enum(['principiante', 'intermedio', 'avanzado'])).min(1),
    notas: z.string(),
    confianza: z.enum(['alta', 'media', 'baja']),
    notasConfianza: z.string().optional().default(''),
    verificado: z.boolean(),
    /** Webcam pública del spot (opcional): página donde se ve en directo y quién la ofrece. */
    camara: z.object({ url: z.string().url(), fuente: z.string() }).optional(),
  })
  .strict();

export type Spot = z.infer<typeof esquemaSpot>;

export const esquemaListaSpots = z.array(esquemaSpot).superRefine((spots, ctx) => {
  const vistos = new Set<string>();
  spots.forEach((s, i) => {
    if (vistos.has(s.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [i, 'id'], message: `id duplicado: ${s.id}` });
    vistos.add(s.id);
  });
});

/** Parsea y valida una lista de spots (lanza un error legible si algo no cuadra). */
export function parsearSpots(datos: unknown): Spot[] {
  const r = esquemaListaSpots.safeParse(datos);
  if (!r.success) {
    const detalle = r.error.issues
      .slice(0, 20)
      .map((i) => `  - [${i.path.join('.')}] ${i.message}`)
      .join('\n');
    throw new Error(`spots.json no es válido:\n${detalle}`);
  }
  return r.data;
}

export type Gravedad = 'error' | 'aviso';
export interface ProblemaSpot {
  spotId: string;
  gravedad: Gravedad;
  mensaje: string;
}

/**
 * Comprobaciones de coherencia geométrica (sin red). No sustituyen la revisión
 * manual en el mapa, pero cazan los errores gordos: punto de consulta en el lado
 * equivocado, ventana de swell que no mira al mar, offshore incoherente...
 */
export function revisarCoherencia(spot: Spot): ProblemaSpot[] {
  const p: ProblemaSpot[] = [];
  const add = (gravedad: Gravedad, mensaje: string) => p.push({ spotId: spot.id, gravedad, mensaje });

  const km = distanciaKm(spot.playa, spot.consulta);
  if (km < 0.8) add('error', `punto de consulta demasiado cerca de la playa (${km.toFixed(1)} km)`);
  else if (km > 10) add('error', `punto de consulta demasiado lejos (${km.toFixed(1)} km)`);
  else if (km > 5.5) add('aviso', `punto de consulta a ${km.toFixed(1)} km (recomendado 1–5 km; justifícalo en las notas)`);

  const r = rumbo(spot.playa, spot.consulta);
  const dRumbo = diferencia(r, spot.orientacion);
  if (dRumbo > 90) add('error', `el punto de consulta está hacia tierra (rumbo ${r.toFixed(0)}°, playa mira a ${spot.orientacion}°)`);
  else if (dRumbo > 60) add('aviso', `punto de consulta desviado ${dRumbo.toFixed(0)}° de la orientación`);

  const { desde, hasta } = spot.ventanaSwell;
  const ancho = normalizar(hasta - desde);
  if (ancho === 0 || ancho > 200) add('error', `ventana de swell de ${ancho}° (¿desde/hasta invertidos?)`);
  const centro = centroDeArco(desde, hasta);
  if (!dentroDeArco(spot.orientacion, desde, hasta) && diferencia(centro, spot.orientacion) > 60) {
    add('aviso', `la ventana de swell (centro ${centro.toFixed(0)}°) no incluye la orientación (${spot.orientacion}°)`);
  }
  if (diferencia(centro, spot.orientacion) > 90) add('error', 'la ventana de swell apunta hacia tierra');

  const offEsperado = normalizar(spot.orientacion + 180);
  const dOff = diferencia(spot.vientoOffshore, offEsperado);
  if (dOff > 90) add('error', `viento offshore (${spot.vientoOffshore}°) incoherente con la orientación (esperado ≈${offEsperado}°)`);
  else if (dOff > 45) add('aviso', `viento offshore desviado ${dOff.toFixed(0)}° de orientación+180°`);

  const esperado = spot.region === 'canarias' ? 'Atlantic/Canary' : 'Europe/Madrid';
  if (spot.zonaHoraria !== esperado) add('error', `zona horaria debería ser ${esperado}`);

  if (spot.confianza !== 'alta' && !spot.notasConfianza.trim()) add('aviso', 'confianza no alta sin explicar en notasConfianza');
  return p;
}
