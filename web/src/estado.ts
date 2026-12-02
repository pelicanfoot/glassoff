import { flushSync } from 'react-dom';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { NIVEL_POR_DEFECTO, nivelMasCercano, type IdNivel } from '@core/niveles.ts';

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

function oscuroDelSistema(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Tema siempre automático: sigue al sistema (claro u oscuro del iPhone). */
export function useTema(): 'claro' | 'oscuro' {
  const oscuro = useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia('(prefers-color-scheme: dark)');
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    oscuroDelSistema,
  );
  const efectivo = oscuro ? 'oscuro' : 'claro';
  useEffect(() => {
    document.documentElement.dataset.tema = efectivo;
    // Restos de versiones anteriores (tema y paleta elegibles).
    localStorage.removeItem('glassoff:tema');
    localStorage.removeItem('glassoff:paleta');
  }, [efectivo]);
  return efectivo;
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
  | { pagina: 'ajustes' }
  | { pagina: 'revisar' };

function leerRuta(): Ruta {
  const h = window.location.hash.replace(/^#\/?/, '');
  const [a, b] = h.split('/');
  if (a === 'spot' && b) return { pagina: 'spot', id: decodeURIComponent(b) };
  if (a === 'mapa' || a === 'favoritos' || a === 'ajustes' || a === 'fiabilidad' || a === 'revisar') return { pagina: a };
  return { pagina: 'spots' };
}

/** Clave de una pantalla (cada spot es una pantalla distinta). */
export const claveRuta = (r: Ruta) => (r.pagina === 'spot' ? `spot:${r.id}` : r.pagina);

/** Dónde se quedó cada pantalla al salir de ella (solo durante la sesión). */
const posiciones = new Map<string, number>();

/**
 * Ruta actual. Al cambiar de pantalla, cada sección vuelve a donde la dejaste (al volver de un
 * spot a la lista, o al cambiar de pestaña); una pantalla que no habías visitado empieza arriba.
 */
export function useRuta(): Ruta {
  const [ruta, setRuta] = useState(leerRuta);
  const actual = useRef(ruta);
  useEffect(() => {
    const f = () => {
      posiciones.set(claveRuta(actual.current), window.scrollY);
      const nueva = leerRuta();
      actual.current = nueva;
      // Se pinta la pantalla nueva y después se coloca: sin ver la anterior dar un salto.
      flushSync(() => setRuta(nueva));
      window.scrollTo(0, posiciones.get(claveRuta(nueva)) ?? 0);
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return ruta;
}

/** Estado que dura lo que la sesión (p. ej. la región elegida en la lista al volver de un spot). */
export function useSesion<T>(clave: string, inicial: T): [T, (v: T) => void] {
  const [valor, setValor] = useState<T>(() => {
    try {
      const v = sessionStorage.getItem(`glassoff:${clave}`);
      return v === null ? inicial : (JSON.parse(v) as T);
    } catch {
      return inicial;
    }
  });
  const guardar = useCallback(
    (v: T) => {
      setValor(v);
      try {
        sessionStorage.setItem(`glassoff:${clave}`, JSON.stringify(v));
      } catch {
        /* sin almacenamiento: solo en memoria */
      }
    },
    [clave],
  );
  return [valor, guardar];
}



/** Nivel de "Tus olas" (rango fijo de altura). Migra el rango libre guardado por versiones anteriores. */
export function useNivel(): [IdNivel, (n: IdNivel) => void] {
  const inicial = (): IdNivel => {
    try {
      const n = localStorage.getItem('glassoff:nivel');
      if (n) return JSON.parse(n) as IdNivel;
      const p = localStorage.getItem('glassoff:perfil');
      if (p) return nivelMasCercano(JSON.parse(p));
    } catch {
      /* valores corruptos: nivel por defecto */
    }
    return NIVEL_POR_DEFECTO;
  };
  const [n, setN] = useState<IdNivel>(inicial);
  const cambiar = useCallback((x: IdNivel) => {
    setN(x);
    localStorage.setItem('glassoff:nivel', JSON.stringify(x));
    localStorage.removeItem('glassoff:perfil');
  }, []);
  return [n, cambiar];
}
