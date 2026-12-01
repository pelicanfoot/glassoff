/** Informes compartidos por la API y por la publicación estática (misma lógica, mismos números). */
import { proponerPesos } from '../core/calibracion.ts';
import { MODELOS_OLEAJE, MODELOS_VIENTO } from '../core/openmeteo/modelos.ts';
import { CONSENSO, calcularMetricas, comparaciones, conclusiones } from '../core/verificacion.ts';
import type { BoyaRef } from '../core/web.ts';
import type { BaseDeDatos } from './db.ts';

export function nombreModelo(id: string): string {
  if (id === CONSENSO) return 'el consenso de Glassoff';
  return MODELOS_OLEAJE.find((m) => m.id === id)?.nombre ?? MODELOS_VIENTO.find((m) => m.id === id)?.nombre ?? id;
}

const isoMin = (t: number) => new Date(t).toISOString().slice(0, 16) + 'Z';

export function informeFiabilidad(db: BaseDeDatos, boyas: BoyaRef[], ahora: Date, dias = 60) {
  const desde = isoMin(ahora.getTime() - dias * 86400_000);
  const regionDe = new Map(boyas.map((b) => [b.id, b.region]));
  const pares = db.paresVerificacion(desde);
  const cs = comparaciones(pares, (id) => regionDe.get(id));
  const metricas = calcularMetricas(cs);
  return {
    generado: ahora.toISOString(),
    dias,
    desde: pares.reduce<string | null>((m, p) => (m === null || p.valido < m ? p.valido : m), null),
    hasta: pares.reduce<string | null>((m, p) => (m === null || p.valido > m ? p.valido : m), null),
    boyas: new Set(pares.map((p) => p.boyaId)).size,
    comparaciones: cs.length,
    observaciones: db.rangoObservaciones().n,
    metricas,
    conclusiones: conclusiones(metricas, nombreModelo),
  };
}

export function informeCalibracion(db: BaseDeDatos, boyas: BoyaRef[], ahora: Date) {
  const regionDe = new Map(boyas.map((b) => [b.id, b.region]));
  return {
    pesos: proponerPesos(db.paresVerificacion(isoMin(ahora.getTime() - 60 * 86400_000)), (id) => regionDe.get(id)),
    nombres: Object.fromEntries([...MODELOS_OLEAJE, ...MODELOS_VIENTO].map((m) => [m.id, m.nombre])),
  };
}
