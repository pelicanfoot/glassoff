/** Limita x a [min, max]. */
export function limitar(x: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, x));
}

/** Interpolación suave (Hermite) de 0 a 1 entre `a` y `b`. Si a > b, es decreciente. */
export function transicion(a: number, b: number, x: number): number {
  const t = limitar((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export function media(xs: number[]): number | null {
  if (xs.length === 0) return null;
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

export function mediaPonderada(xs: number[], ws: number[]): number | null {
  let s = 0;
  let sw = 0;
  xs.forEach((x, i) => {
    const w = ws[i] ?? 0;
    s += x * w;
    sw += w;
  });
  return sw > 0 ? s / sw : null;
}

/** Desviación típica poblacional. */
export function desviacion(xs: number[]): number | null {
  const m = media(xs);
  if (m === null) return null;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
}

export function redondear(x: number, decimales = 1): number {
  const f = 10 ** decimales;
  return Math.round(x * f) / f;
}
