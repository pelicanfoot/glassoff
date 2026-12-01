import type { NivelConfianza } from '@core/confianza.ts';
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
export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`text-[22px] font-bold leading-none tracking-[-0.045em] text-tinta ${className}`}>
      glassoff
    </span>
  );
}

/** Nota con su color y etiqueta accesible. La etiqueta textual se muestra aparte cuando cabe. */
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

export function Confianza({ nivel, motivo, conTexto = true }: { nivel: NivelConfianza; motivo?: string; conTexto?: boolean }) {
  const n = PUNTOS_CONFIANZA[nivel];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap" title={motivo}>
      <span className="inline-flex gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span key={i} className={`h-1.5 w-3 rounded-full ${i <= n ? (nivel === 'baja' ? 'bg-medio' : 'bg-tinta-2') : 'bg-borde'}`} />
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
      <svg viewBox="0 0 24 24" className={`h-5 w-5 ${latido ? 'latido' : ''}`} onAnimationEnd={() => setLatido(false)} aria-hidden="true">
        <path
          d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z"
          fill={activa ? (clara ? '#fff' : 'var(--c-marca)') : 'none'}
          stroke={activa ? (clara ? '#fff' : 'var(--c-marca)') : 'currentColor'}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

export function Tarjeta({ titulo, extra, children, className = '' }: { titulo?: string; extra?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`vidrio min-w-0 rounded-[28px] p-4 ${className}`}>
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
