/** Conversión de horas UTC a hora local del spot (Europe/Madrid o Atlantic/Canary). */

export interface FechaLocal {
  /** YYYY-MM-DD local. */
  fecha: string;
  hora: number;
  minuto: number;
}

const cacheFormatos = new Map<string, Intl.DateTimeFormat>();

function formato(zona: string): Intl.DateTimeFormat {
  let f = cacheFormatos.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: zona,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    cacheFormatos.set(zona, f);
  }
  return f;
}

export function aLocal(isoUtc: string | Date, zona: string): FechaLocal {
  const d = typeof isoUtc === 'string' ? new Date(isoUtc) : isoUtc;
  const p = Object.fromEntries(formato(zona).formatToParts(d).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour), minuto: Number(p.minute) };
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** "lun 1" a partir de "YYYY-MM-DD". */
export function etiquetaDia(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number) as [number, number, number];
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return `${DIAS[dia]} ${d}`;
}

export function horaMinuto(l: FechaLocal): string {
  return `${String(l.hora).padStart(2, '0')}:${String(l.minuto).padStart(2, '0')}`;
}
