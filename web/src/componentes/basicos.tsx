import type { NivelConfianza } from '@core/confianza.ts';
import { Star } from 'lucide-react';
import { TRAZO_ICONO } from './Iconos.tsx';
import { nivelDeNota } from '@core/valoracion/escala.ts';
import type { TipoViento } from '@core/valoracion/valoracion.ts';
import { useState } from 'react';
import { COLOR_VIENTO, TEXTO_VIENTO, cardinal, nudos, num } from '../formato.ts';
import { vibrar } from '../movimiento.ts';

/** Índice de la escala (0–5) para una nota continua. */
export const paso = (nota: number) => nivelDeNota(nota).valor;
export const fondoNota = (nota: number) => `var(--n${paso(nota)})`;
export const textoNota = (nota: number) => `var(--n${paso(nota)}-t)`;

/** Marca: solo el nombre, en la tinta del tema. */
/**
 * Marca: "glassoff" en SF Pro Bold, en trazos vectoriales (no texto): en iOS 26, el texto en la
 * zona de la barra de estado se veía borroso; los trazos se dibujan nítidos, como los iconos.
 */
const TRAZO_LOGO =
  'M29.1 18.2Q21.9 18.2 16.6 16.2Q11.2 14.2 8.1 10.9Q4.9 7.5 4.2 3.3L4.2 2.8L18.1 2.8L18.2 3.2Q19.1 5.1 21.9 6.6Q24.6 8.0 29.1 8.0Q34.6 8.0 37.5 5.4Q40.4 2.7 40.4 -1.6L40.4 -9.7L40.1 -9.7Q38.7 -6.9 36.4 -4.9Q34.0 -2.9 30.9 -1.8Q27.7 -0.7 23.9 -0.7Q17.4 -0.7 12.6 -3.9Q7.8 -7.0 5.3 -12.8Q2.7 -18.6 2.7 -26.7L2.7 -26.8Q2.7 -35.2 5.3 -41.1Q7.9 -47.0 12.7 -50.2Q17.5 -53.4 24.1 -53.4Q27.9 -53.4 30.9 -52.2Q34.0 -51.0 36.3 -48.7Q38.6 -46.5 40.1 -43.4L40.4 -43.4L40.4 -52.3L54.6 -52.3L54.6 -1.5Q54.6 4.4 51.5 8.8Q48.4 13.2 42.7 15.7Q36.9 18.2 29.1 18.2ZM28.9 -11.2Q32.3 -11.2 34.9 -13.0Q37.5 -14.9 39.0 -18.3Q40.4 -21.7 40.4 -26.4L40.4 -26.4Q40.4 -31.1 39.0 -34.5Q37.5 -37.9 34.9 -39.8Q32.3 -41.6 28.9 -41.6Q25.3 -41.6 22.7 -39.8Q20.1 -37.9 18.6 -34.6Q17.2 -31.2 17.2 -26.5L17.2 -26.4Q17.2 -21.7 18.6 -18.3Q20.0 -14.9 22.7 -13.0Q25.3 -11.2 28.9 -11.2ZM59.8 0.0L59.8 -70.5L74.0 -70.5L74.0 0.0ZM94.7 0.8Q89.5 0.8 85.5 -1.2Q81.6 -3.2 79.4 -6.8Q77.1 -10.4 77.1 -15.0L77.1 -15.1Q77.1 -19.8 79.5 -23.2Q81.9 -26.6 86.5 -28.6Q91.0 -30.6 97.5 -31.0L117.9 -32.3L117.9 -23.4L99.7 -22.2Q95.5 -21.9 93.4 -20.3Q91.2 -18.6 91.2 -15.8L91.2 -15.7Q91.2 -12.8 93.5 -11.2Q95.7 -9.6 99.3 -9.6Q102.5 -9.6 105.1 -10.8Q107.6 -12.1 109.0 -14.2Q110.5 -16.4 110.5 -19.1L110.5 -35.0Q110.5 -38.5 108.2 -40.5Q106.0 -42.5 101.8 -42.5Q97.9 -42.5 95.5 -40.9Q93.1 -39.2 92.6 -36.7L92.5 -36.2L79.5 -36.2L79.5 -36.8Q79.9 -41.7 82.7 -45.4Q85.6 -49.1 90.5 -51.3Q95.5 -53.4 102.5 -53.4Q109.2 -53.4 114.2 -51.2Q119.2 -49.0 122.0 -45.1Q124.7 -41.2 124.7 -35.9L124.7 0.0L110.5 0.0L110.5 -7.8L110.2 -7.8Q108.7 -5.1 106.4 -3.2Q104.1 -1.2 101.1 -0.2Q98.2 0.8 94.7 0.8ZM150.9 1.1Q143.7 1.1 138.6 -1.0Q133.5 -3.1 130.7 -6.8Q127.8 -10.6 127.2 -15.5L127.2 -16.0L141.1 -16.0L141.2 -15.5Q141.9 -12.5 144.3 -10.7Q146.6 -9.0 150.9 -9.0Q153.6 -9.0 155.5 -9.7Q157.4 -10.3 158.5 -11.6Q159.5 -12.8 159.5 -14.5L159.5 -14.5Q159.5 -16.6 158.0 -17.9Q156.5 -19.2 152.7 -20.0L143.8 -21.9Q138.7 -23.0 135.3 -25.0Q131.9 -27.1 130.2 -30.1Q128.5 -33.1 128.5 -37.0L128.5 -37.0Q128.5 -42.0 131.2 -45.7Q133.9 -49.4 138.8 -51.4Q143.8 -53.4 150.4 -53.4Q157.3 -53.4 162.2 -51.2Q167.1 -49.0 169.7 -45.2Q172.3 -41.5 172.4 -36.9L172.4 -36.4L159.3 -36.4L159.3 -36.8Q158.9 -39.6 156.6 -41.5Q154.4 -43.3 150.4 -43.3Q148.0 -43.3 146.1 -42.7Q144.3 -42.0 143.4 -40.7Q142.4 -39.5 142.4 -37.8L142.4 -37.7Q142.4 -36.4 143.1 -35.4Q143.7 -34.3 145.3 -33.5Q146.9 -32.7 149.5 -32.2L158.4 -30.3Q163.8 -29.1 167.2 -27.2Q170.6 -25.3 172.2 -22.6Q173.8 -19.8 173.8 -16.0L173.8 -15.9Q173.8 -10.8 170.9 -7.0Q167.9 -3.1 162.8 -1.0Q157.6 1.1 150.9 1.1ZM197.8 1.1Q190.6 1.1 185.5 -1.0Q180.5 -3.1 177.6 -6.8Q174.8 -10.6 174.2 -15.5L174.1 -16.0L188.1 -16.0L188.2 -15.5Q188.8 -12.5 191.2 -10.7Q193.6 -9.0 197.9 -9.0Q200.6 -9.0 202.5 -9.7Q204.4 -10.3 205.4 -11.6Q206.5 -12.8 206.5 -14.5L206.5 -14.5Q206.5 -16.6 205.0 -17.9Q203.5 -19.2 199.6 -20.0L190.7 -21.9Q185.7 -23.0 182.3 -25.0Q178.9 -27.1 177.1 -30.1Q175.4 -33.1 175.4 -37.0L175.4 -37.0Q175.4 -42.0 178.1 -45.7Q180.8 -49.4 185.8 -51.4Q190.7 -53.4 197.4 -53.4Q204.3 -53.4 209.2 -51.2Q214.0 -49.0 216.6 -45.2Q219.2 -41.5 219.4 -36.9L219.4 -36.4L206.3 -36.4L206.2 -36.8Q205.9 -39.6 203.6 -41.5Q201.3 -43.3 197.4 -43.3Q194.9 -43.3 193.1 -42.7Q191.3 -42.0 190.3 -40.7Q189.3 -39.5 189.3 -37.8L189.3 -37.7Q189.3 -36.4 190.0 -35.4Q190.7 -34.3 192.3 -33.5Q193.8 -32.7 196.4 -32.2L205.3 -30.3Q210.8 -29.1 214.2 -27.2Q217.6 -25.3 219.2 -22.6Q220.7 -19.8 220.7 -16.0L220.7 -15.9Q220.7 -10.8 217.8 -7.0Q214.9 -3.1 209.7 -1.0Q204.6 1.1 197.8 1.1ZM247.3 1.1Q239.4 1.1 233.5 -2.2Q227.7 -5.4 224.5 -11.5Q221.4 -17.7 221.4 -26.1L221.4 -26.2Q221.4 -34.7 224.6 -40.8Q227.8 -46.9 233.6 -50.1Q239.5 -53.4 247.3 -53.4Q255.1 -53.4 261.0 -50.2Q266.8 -46.9 270.0 -40.8Q273.2 -34.7 273.2 -26.2L273.2 -26.1Q273.2 -17.6 270.0 -11.5Q266.9 -5.4 261.0 -2.2Q255.2 1.1 247.3 1.1ZM247.3 -10.1Q250.8 -10.1 253.4 -12.0Q255.9 -13.9 257.3 -17.5Q258.7 -21.0 258.7 -26.1L258.7 -26.2Q258.7 -31.3 257.3 -34.9Q255.9 -38.5 253.3 -40.4Q250.7 -42.2 247.3 -42.2Q243.9 -42.2 241.3 -40.3Q238.7 -38.5 237.3 -34.9Q235.9 -31.3 235.9 -26.2L235.9 -26.1Q235.9 -21.0 237.3 -17.5Q238.7 -13.9 241.3 -12.0Q243.8 -10.1 247.3 -10.1ZM279.9 0.0L279.9 -41.6L272.8 -41.6L272.8 -52.3L279.9 -52.3L279.9 -56.5Q279.9 -61.6 281.6 -65.0Q283.4 -68.3 287.1 -69.9Q290.9 -71.5 297.1 -71.5Q299.1 -71.5 301.1 -71.4Q303.1 -71.2 304.3 -70.9L304.3 -61.5Q303.6 -61.6 302.6 -61.7Q301.6 -61.8 300.6 -61.8Q297.1 -61.8 295.4 -60.3Q293.8 -58.8 293.8 -56.0L293.8 -52.3L304.2 -52.3L304.2 -41.6L294.1 -41.6L294.1 0.0ZM310.9 0.0L310.9 -41.6L303.8 -41.6L303.8 -52.3L310.9 -52.3L310.9 -56.5Q310.9 -61.6 312.7 -65.0Q314.4 -68.3 318.2 -69.9Q322.0 -71.5 328.2 -71.5Q330.1 -71.5 332.1 -71.4Q334.1 -71.2 335.4 -70.9L335.4 -61.5Q334.6 -61.6 333.7 -61.7Q332.7 -61.8 331.7 -61.8Q328.2 -61.8 326.5 -60.3Q324.8 -58.8 324.8 -56.0L324.8 -52.3L335.2 -52.3L335.2 -41.6L325.2 -41.6L325.2 0.0Z';

export function Logo({ className = 'h-5' }: { className?: string }) {
  return (
    <svg viewBox="2.7 -71.5 332.7 89.7" className={`w-auto text-tinta ${className}`} role="img" aria-label="glassoff">
      <path d={TRAZO_LOGO} fill="currentColor" />
    </svg>
  );
}

/** Nota con su color y etiqueta accesible. La etiqueta textual se muestra aparte cuando cabe. */
/**
 * Cómo leer los colores: la escala completa en una tira (0 = plato … 5 = de recuerdo), siempre
 * calculada para tu nivel de "Tus olas".
 */
export function EscalaNotas({ className = '' }: { className?: string }) {
  return (
    <div className={className} aria-label="Escala de notas de 0 a 5">
      <div className="grid grid-cols-6 gap-1.5">
        {[0, 1, 2, 3, 4, 5].map((p) => (
          <div key={p} className="min-w-0 text-center">
            <div className="flex h-7 items-center justify-center rounded-full text-[13px] font-bold tabular-nums" style={{ background: `var(--n${p})`, color: `var(--n${p}-t)` }}>
              {p}
            </div>
            {/* Mismo alto para todos los nombres (2 líneas): nada queda descolocado. */}
            <div className="mt-1.5 flex h-[26px] items-start justify-center text-[10.5px] font-medium leading-[13px] text-tinta-2">{nivelDeNota(p).etiqueta}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChipNota({ nota, tam = 'md' }: { nota: number; tam?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const n = nivelDeNota(nota);
  const clases = {
    sm: 'h-6 min-w-8 text-[12px] rounded-md',
    md: 'h-8 min-w-10 text-[14px] rounded-lg',
    lg: 'h-11 min-w-14 text-[19px] rounded-xl',
    xl: 'h-16 min-w-20 text-[30px] rounded-2xl',
  }[tam];
  return (
    <span
      role="img"
      aria-label={`Nota ${num(nota)} de 5: ${n.etiqueta}`}
      className={`inline-flex shrink-0 items-center justify-center px-1.5 font-semibold tabular-nums ${clases}`}
      style={{ background: fondoNota(nota), color: textoNota(nota) }}
    >
      {num(nota)}
    </span>
  );
}

/**
 * Flecha que apunta hacia donde VA el viento o el oleaje (dirección de origen + 180°).
 * Es la lectura más intuitiva en un mapa: "el swell viene del NO y empuja hacia el SE".
 */
export function Flecha({ desde, className = 'h-4 w-4', titulo }: { desde: number; className?: string; titulo?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`inline-block shrink-0 ${className}`} role="img" aria-label={titulo ?? `del ${cardinal(desde)}`}>
      <g transform={`rotate(${desde + 180} 12 12)`}>
        <path d="M12 3 L18 15 L12 12.2 L6 15 Z" fill="currentColor" />
        <path d="M12 12 V21" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function Viento({
  velocidad,
  direccion,
  tipo,
  rachas,
  compacto = false,
}: {
  velocidad: number;
  direccion: number;
  tipo: TipoViento;
  rachas?: number | null;
  compacto?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Flecha desde={direccion} className={`h-4 w-4 ${COLOR_VIENTO[tipo]}`} titulo={`Viento del ${cardinal(direccion)}`} />
      <span className="tabular-nums">
        {Math.round(velocidad)}
        <span className="text-tenue"> km/h</span>
        {!compacto && <span className="text-tenue"> · {nudos(velocidad)} kn</span>}
        {!compacto && rachas != null && <span className="text-tenue"> · rachas {rachas}</span>}
      </span>
      <span className={`text-[12px] font-medium ${COLOR_VIENTO[tipo]}`}>{TEXTO_VIENTO[tipo]}</span>
    </span>
  );
}

const PUNTOS_CONFIANZA: Record<NivelConfianza, number> = { alta: 3, media: 2, baja: 1 };

/** Confianza en 3 pastillas neutras (el color de la app es solo para la nota). */
export function Confianza({ nivel, motivo, conTexto = true }: { nivel: NivelConfianza; motivo?: string; conTexto?: boolean }) {
  const n = PUNTOS_CONFIANZA[nivel];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap" title={motivo}>
      <span className="inline-flex gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span key={i} className={`h-1.5 w-3 rounded-full ${i <= n ? 'bg-tinta-2' : 'bg-borde'}`} />
        ))}
      </span>
      {conTexto && <span className="text-[12px] text-tenue">confianza {nivel}</span>}
      {!conTexto && <span className="sr-only">confianza {nivel}</span>}
    </span>
  );
}

/** "Lente" de cristal que se desliza hasta la opción activa (ver useIndicador). */
export function Lente({ estilo, animar, className = '' }: { estilo: React.CSSProperties; animar: boolean; className?: string }) {
  return <span aria-hidden="true" className={`vidrio-lente pointer-events-none absolute left-0 top-0 ${animar ? 'deslizar' : ''} ${className}`} style={estilo} />;
}

export function Estrella({ activa, onClick, nombre, clara = false }: { activa: boolean; onClick: () => void; nombre: string; clara?: boolean }) {
  const [latido, setLatido] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        vibrar();
        if (!activa) setLatido(true);
        onClick();
      }}
      aria-pressed={activa}
      aria-label={activa ? `Quitar ${nombre} de favoritos` : `Añadir ${nombre} a favoritos`}
      className={`pulsable grid h-9 w-9 shrink-0 place-items-center rounded-full [--pulsar:0.85] ${clara ? 'text-white' : 'text-tenue hover:bg-superficie-2 hover:text-tinta'}`}
    >
      <Star
        className={`h-5 w-5 ${latido ? 'latido' : ''} ${activa && !clara ? 'text-marca' : ''}`}
        strokeWidth={TRAZO_ICONO}
        fill={activa ? 'currentColor' : 'none'}
        onAnimationEnd={() => setLatido(false)}
        aria-hidden="true"
      />
    </button>
  );
}

export function Tarjeta({ titulo, extra, children, className = '' }: { titulo?: string; extra?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`vidrio-plano min-w-0 rounded-3xl p-4 ${className}`}>
      {(titulo || extra) && (
        <header className="mb-3 flex items-baseline justify-between gap-3">
          {titulo && <h2 className="text-[13px] font-semibold uppercase tracking-wide text-tenue">{titulo}</h2>}
          {extra}
        </header>
      )}
      {children}
    </section>
  );
}
