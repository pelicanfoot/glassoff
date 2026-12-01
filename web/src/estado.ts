import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/** Estado persistente en localStorage (favoritos, perfil, tema). */
export function useLocal<T>(clave: string, inicial: T): [T, (v: T) => void] {
  const [valor, setValor] = useState<T>(() => {
    try {
      const v = localStorage.getItem(`glassoff:${clave}`);
      return v === null ? inicial : (JSON.parse(v) as T);
    } catch {
      return inicial;
    }
  });
  const guardar = useCallback(
    (v: T) => {
      setValor(v);
      localStorage.setItem(`glassoff:${clave}`, JSON.stringify(v));
    },
    [clave],
  );
  return [valor, guardar];
}

export type PreferenciaTema = 'auto' | 'claro' | 'oscuro';

function oscuroDelSistema(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Aplica el tema al <html> y devuelve el efectivo. */
export function useTema(): { preferencia: PreferenciaTema; efectivo: 'claro' | 'oscuro'; cambiar: (p: PreferenciaTema) => void } {
  const [preferencia, cambiar] = useLocal<PreferenciaTema>('tema', 'auto');
  const sistema = useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia('(prefers-color-scheme: dark)');
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    oscuroDelSistema,
  );
  const efectivo = preferencia === 'auto' ? (sistema ? 'oscuro' : 'claro') : preferencia;
  useEffect(() => {
    document.documentElement.dataset.tema = efectivo;
  }, [efectivo]);
  return { preferencia, efectivo, cambiar };
}

export function useFavoritos(): { favoritos: string[]; esFavorito: (id: string) => boolean; alternar: (id: string) => void } {
  const [favoritos, guardar] = useLocal<string[]>('favoritos', []);
  return {
    favoritos,
    esFavorito: (id) => favoritos.includes(id),
    alternar: (id) => guardar(favoritos.includes(id) ? favoritos.filter((f) => f !== id) : [...favoritos, id]),
  };
}

/** Rutas por hash (#/ y #/spot/<id>): funciona en cualquier alojamiento estático. */
export type Ruta =
  | { pagina: 'spots' }
  | { pagina: 'mapa' }
  | { pagina: 'favoritos' }
  | { pagina: 'fiabilidad' }
  | { pagina: 'spot'; id: string }
  | { pagina: 'ajustes' };

function leerRuta(): Ruta {
  const h = window.location.hash.replace(/^#\/?/, '');
  const [a, b] = h.split('/');
  if (a === 'spot' && b) return { pagina: 'spot', id: decodeURIComponent(b) };
  if (a === 'mapa' || a === 'favoritos' || a === 'ajustes' || a === 'fiabilidad') return { pagina: a };
  return { pagina: 'spots' };
}

export function useRuta(): Ruta {
  const [ruta, setRuta] = useState(leerRuta);
  useEffect(() => {
    const f = () => {
      setRuta(leerRuta());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return ruta;
}

/** ¿Se cumple la media query? (p. ej. escritorio) */
export function useMedia(consulta: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(consulta);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(consulta).matches,
  );
}

export type Paleta = 'bn' | 'clasica' | 'mar' | 'turquesa' | 'indigo' | 'arena';

/** Paleta de colores. Se aplica como atributo en <html>. */
export function usePaleta(): [Paleta, (p: Paleta) => void] {
  const [paleta, cambiar] = useLocal<Paleta>('paleta', 'bn');
  useEffect(() => {
    document.documentElement.dataset.paleta = paleta;
  }, [paleta]);
  return [paleta, cambiar];
}

export interface PerfilUsuario {
  alturaMin: number;
  alturaMax: number;
}

export const PERFIL_INICIAL: PerfilUsuario = { alturaMin: 0.5, alturaMax: 1.3 };

/** Tu rango de altura preferido (m en rompiente). Viaja en cada petición a la API. */
export function usePerfil(): [PerfilUsuario, (p: PerfilUsuario) => void] {
  return useLocal<PerfilUsuario>('perfil', PERFIL_INICIAL);
}
