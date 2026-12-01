import { useMemo, useState } from 'react';
import type { ResumenSpotWeb } from '@core/web.ts';
import { NOMBRE_REGION } from '../formato.ts';
import { ChipNota } from './basicos.tsx';

/** Buscador de spots a pantalla completa (nombre, localidad o región, sin tildes). */
export function Buscador({ spots, onCerrar }: { spots: ResumenSpotWeb[]; onCerrar: () => void }) {
  const [q, setQ] = useState('');
  const norm = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const res = useMemo(() => {
    const n = norm(q.trim());
    const lista = n ? spots.filter((s) => norm(`${s.nombre} ${s.localidad} ${NOMBRE_REGION[s.region]}`).includes(n)) : spots;
    return [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).slice(0, 40);
  }, [q, spots]);
  const ir = (id: string) => {
    window.location.hash = `#/spot/${id}`;
    onCerrar();
  };
  return (
    <div className="aparecer fixed inset-0 z-50 flex flex-col bg-[color:var(--vidrio-fondo-fuerte)] backdrop-blur-3xl backdrop-saturate-150" role="dialog" aria-modal="true" aria-label="Buscar spot">
      <div className="bajar flex items-center gap-2 px-3 pb-2 pt-[calc(10px+env(safe-area-inset-top))]">
        <form
          role="search"
          action="#"
          onSubmit={(e) => {
            e.preventDefault();
            if (res[0]) ir(res[0].id);
          }}
          className="vidrio flex h-12 flex-1 items-center gap-2 rounded-full px-4"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-tenue" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m20 20-4.2-4.2" />
          </svg>
          {/* El teclado sale al abrir (autoFocus, dentro del toque en la lupa). Para que iOS no
              ofrezca autorrellenar contactos: campo de búsqueda (type, role, name e id "search") y
              ningún texto que suene a formulario de dirección ("localidad", "región"…). */}
          <input
            id="search"
            name="search"
            type="search"
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && onCerrar()}
            placeholder="Busca un spot o una playa"
            aria-label="Buscar"
            className="h-full min-w-0 flex-1 appearance-none bg-transparent text-[16px] outline-none [&::-webkit-search-cancel-button]:appearance-none"
            enterKeyHint="search"
          />
        </form>
        <button onClick={onCerrar} className="h-12 px-2 text-[15px] font-medium text-tinta-2">Cancelar</button>
      </div>
      <ul className="flex-1 overflow-y-auto px-3 pb-6">
        {res.map((s) => (
          <li key={s.id}>
            <button onClick={() => ir(s.id)} className="pulsable flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-[color:var(--vidrio-lente)]">
              {s.proximas ? <ChipNota nota={s.proximas.nota} tam="sm" /> : <span className="h-6 min-w-8" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15.5px] font-semibold">{s.nombre}</span>
                <span className="block truncate text-[12.5px] text-tenue">{s.localidad} · {NOMBRE_REGION[s.region]}</span>
              </span>
            </button>
          </li>
        ))}
        {res.length === 0 && <li className="px-2 py-6 text-[14px] text-tenue">Sin resultados para «{q}».</li>}
      </ul>
    </div>
  );
}
