import { describe, expect, it } from 'vitest';
import { PERFIL_POR_DEFECTO } from '../src/core/perfil.ts';
import {
  factorDireccion, factorIncidencia, factorMarea, factorPeriodo, factorTamano, factorViento, valorarHora,
  type EntradaValoracion, type ParametrosSpot,
} from '../src/core/valoracion/valoracion.ts';
import { ESCALA, etiquetaNota, nivelDeNota } from '../src/core/valoracion/escala.ts';

/** Playa ficticia orientada al norte (tipo Cantábrico). */
const SPOT: ParametrosSpot = {
  orientacion: 0,
  ventanaSwell: { desde: 290, hasta: 20 },
  vientoOffshore: 180,
  marea: { preferencia: 'media', nota: '' },
};

const swell = (altura: number, periodo: number, direccion: number): EntradaValoracion['componentes'][number] => ({
  tipo: 'swell-1', altura, periodo, direccion,
});

const base = (o: Partial<EntradaValoracion> = {}): EntradaValoracion => ({
  componentes: [swell(1.1, 12, 330)],
  viento: { velocidad: 8, direccion: 180, rachas: 14 },
  mareaRelativa: 0.5,
  ...o,
});

const nota = (e: EntradaValoracion, spot = SPOT, perfil = PERFIL_POR_DEFECTO) => valorarHora(e, spot, perfil);

describe('casos claros', () => {
  it('swell limpio en ventana con offshore suave → nota alta', () => {
    const v = nota(base());
    expect(v.nota).toBeGreaterThanOrEqual(4);
    expect(v.viento?.tipo).toBe('offshore');
    expect(v.limitante).toBeNull();
  });

  it('el mismo swell con onshore fuerte → nota muy baja y limita el viento', () => {
    const v = nota(base({ viento: { velocidad: 32, direccion: 0, rachas: 45 } }));
    expect(v.nota).toBeLessThanOrEqual(0.5);
    expect(v.viento?.tipo).toBe('onshore');
    expect(v.limitante).toBe('viento');
  });

  it('offshore limpio puntúa mucho más que onshore fuerte', () => {
    const off = nota(base()).nota;
    const on = nota(base({ viento: { velocidad: 32, direccion: 0, rachas: 45 } })).nota;
    expect(off - on).toBeGreaterThan(3);
  });

  it('swell fuera de ventana pierde casi toda la nota', () => {
    const dentro = nota(base());
    const fuera = nota(base({ componentes: [swell(1.1, 12, 50)] })); // 30° fuera de la ventana
    expect(fuera.componentes[0]!.factorDireccion).toBeLessThan(0.2);
    expect(fuera.nota).toBeLessThan(dentro.nota / 2);
  });

  it('swell desde tierra → 0 y se explica', () => {
    const v = nota(base({ componentes: [swell(2, 14, 180)] }));
    expect(v.componentes[0]!.deTierra).toBe(true);
    expect(v.nota).toBe(0);
    expect(v.nivel.etiqueta).toBe('Plato');
    expect(v.motivo).toContain('no entra');
  });

  it('sin oleaje → Plato', () => {
    const v = nota(base({ componentes: [] }));
    expect(v.nota).toBe(0);
    expect(v.motivo).toContain('sin oleaje');
  });

  it('a igual altura, más periodo puntúa más', () => {
    const corto = nota(base({ componentes: [swell(1, 6, 330)] }));
    const largo = nota(base({ componentes: [swell(1, 13, 330)] }));
    expect(largo.nota).toBeGreaterThan(corto.nota + 1.5);
    expect(corto.limitante).toBe('periodo');
  });

  it('demasiado grande para el perfil por defecto → nota baja; con perfil avanzado mejora', () => {
    const grande = base({ componentes: [swell(2.6, 14, 320)] });
    const principiante = nota(grande);
    const avanzado = nota(grande, SPOT, { alturaMin: 1.5, alturaMax: 3.5 });
    expect(principiante.nota).toBeLessThan(1.5);
    expect(principiante.limitante).toBe('tamano');
    expect(avanzado.nota).toBeGreaterThan(4);
  });

  it('las rachas fuertes penalizan', () => {
    const suave = nota(base({ viento: { velocidad: 15, direccion: 180, rachas: 18 } }));
    const racheado = nota(base({ viento: { velocidad: 15, direccion: 180, rachas: 55 } }));
    expect(racheado.nota).toBeLessThan(suave.nota);
  });

  it('la marea fuera de la preferencia penaliza, pero no anula', () => {
    const media = nota(base({ mareaRelativa: 0.5 }));
    const bajamar = nota(base({ mareaRelativa: 0 }));
    expect(bajamar.nota).toBeLessThan(media.nota);
    expect(bajamar.nota).toBeGreaterThan(media.nota * 0.35);
    expect(nota(base({ mareaRelativa: null })).factores.marea).toBe(1);
  });

  it('el mar de viento cruzado suma altura pero baja el periodo dominante', () => {
    const solo = nota(base());
    const mezcla = nota(base({ componentes: [swell(1.1, 12, 330), { tipo: 'mar-de-viento', altura: 0.8, periodo: 5, direccion: 10 }] }));
    expect(mezcla.alturaUtil).toBeGreaterThan(solo.alturaUtil);
    expect(mezcla.periodoDominante!).toBeLessThan(solo.periodoDominante!);
  });

  it('sin dato de viento no penaliza, pero lo dice', () => {
    const v = nota(base({ viento: null }));
    expect(v.factores.viento).toBe(1);
    expect(v.motivo).toContain('sin dato de viento');
  });
});

describe('propiedades', () => {
  it('es pura: no muta la entrada y es determinista', () => {
    const e = base();
    const copia = structuredClone(e);
    const a = nota(e);
    const b = nota(e);
    expect(e).toEqual(copia);
    expect(a).toEqual(b);
  });

  it('la nota baja de forma monótona al aumentar el onshore', () => {
    let previa = Infinity;
    for (let v = 0; v <= 50; v += 5) {
      const n = nota(base({ viento: { velocidad: v, direccion: 0, rachas: null } })).nota;
      expect(n).toBeLessThanOrEqual(previa);
      previa = n;
    }
  });

  it('la nota siempre está en [0, 5]', () => {
    for (const h of [0, 0.3, 0.8, 1.5, 3, 6])
      for (const t of [3, 8, 12, 20])
        for (const d of [0, 90, 180, 270, 330])
          for (const w of [0, 15, 40]) {
            const n = nota(base({ componentes: [swell(h, t, d)], viento: { velocidad: w, direccion: d, rachas: w * 1.5 } })).nota;
            expect(n).toBeGreaterThanOrEqual(0);
            expect(n).toBeLessThanOrEqual(5);
          }
  });
});

describe('factores individuales', () => {
  it('incidencia: el swell que entra de lado llega más pequeño (cos θ), con un límite', () => {
    expect(factorIncidencia(30, 30)).toBeCloseTo(1, 9);
    expect(factorIncidencia(315, 30)).toBeCloseTo(Math.cos((75 * Math.PI) / 180), 9);
    expect(factorIncidencia(120, 30)).toBeCloseTo(Math.cos((80 * Math.PI) / 180), 9);
  });

  it('a igual swell, una playa que lo recibe de lado da menos altura que una de frente', () => {
    const entrada: EntradaValoracion = { componentes: [{ tipo: 'swell-1', altura: 1.3, periodo: 11, direccion: 315 }], viento: null, mareaRelativa: null };
    const deFrente = valorarHora(entrada, { ...SPOT, orientacion: 315, ventanaSwell: { desde: 280, hasta: 30 } }, PERFIL_POR_DEFECTO);
    const deLado = valorarHora(entrada, { ...SPOT, orientacion: 30, ventanaSwell: { desde: 300, hasta: 20 } }, PERFIL_POR_DEFECTO);
    expect(deLado.alturaRompiente).toBeCloseTo(deFrente.alturaRompiente * Math.sqrt(Math.cos((75 * Math.PI) / 180)), 2);
  });

  it('dirección: 1 en la ventana, caída suave fuera, 0 desde tierra', () => {
    expect(factorDireccion(330, SPOT).factor).toBe(1);
    expect(factorDireccion(40, SPOT).factor).toBeCloseTo(0.5, 5); // 20° fuera de 40° de caída
    expect(factorDireccion(60, SPOT).factor).toBeCloseTo(0, 9);
    expect(factorDireccion(120, SPOT).deTierra).toBe(true);
  });

  it('tamaño: 0 en plato, 1 en el rango del perfil, cae por encima', () => {
    expect(factorTamano(0.1, PERFIL_POR_DEFECTO)).toBe(0);
    expect(factorTamano(0.9, PERFIL_POR_DEFECTO)).toBe(1);
    expect(factorTamano(2, PERFIL_POR_DEFECTO)).toBeLessThan(0.6);
    expect(factorTamano(3, PERFIL_POR_DEFECTO)).toBe(0);
    // Pequeña para tu nivel: para un experto, 1,2 m apenas cuenta y 0,8 m es plato.
    const experto = { alturaMin: 1.8, alturaMax: 4 };
    expect(factorTamano(1.2, experto)).toBeLessThan(0.4);
    expect(factorTamano(0.8, experto)).toBe(0);
  });

  it('periodo: crece entre 5 y 13 s', () => {
    expect(factorPeriodo(4)).toBeCloseTo(0.25);
    expect(factorPeriodo(9)).toBeGreaterThan(0.5);
    expect(factorPeriodo(15)).toBe(1);
  });

  it('viento: clasificación y penalizaciones', () => {
    expect(factorViento({ velocidad: 3, direccion: 0, rachas: null }, 180).tipo).toBe('calma');
    expect(factorViento({ velocidad: 3, direccion: 0, rachas: null }, 180).factor).toBe(1);
    expect(factorViento({ velocidad: 15, direccion: 200, rachas: null }, 180).tipo).toBe('offshore');
    expect(factorViento({ velocidad: 15, direccion: 270, rachas: null }, 180).tipo).toBe('cruzado');
    expect(factorViento({ velocidad: 15, direccion: 10, rachas: null }, 180).tipo).toBe('onshore');
    const offSuave = factorViento({ velocidad: 15, direccion: 180, rachas: null }, 180).factor;
    const offFuerte = factorViento({ velocidad: 45, direccion: 180, rachas: null }, 180).factor;
    expect(offSuave).toBe(1);
    expect(offFuerte).toBeLessThan(0.7);
    const cruzado = factorViento({ velocidad: 20, direccion: 270, rachas: null }, 180).factor;
    const onshore = factorViento({ velocidad: 20, direccion: 0, rachas: null }, 180).factor;
    expect(onshore).toBeLessThan(cruzado);
    expect(cruzado).toBeLessThan(offSuave);
  });

  it('marea: 1 dentro del rango o sin preferencia', () => {
    expect(factorMarea(0.5, { preferencia: 'media', nota: '' })).toBe(1);
    expect(factorMarea(0, { preferencia: 'todas', nota: '' })).toBe(1);
    expect(factorMarea(0, null)).toBe(1);
    expect(factorMarea(1, { preferencia: 'baja', nota: '' })).toBeCloseTo(0.5, 5);
  });
});

describe('escala', () => {
  it('6 niveles con nombre y color propios', () => {
    expect(ESCALA.map((n) => n.etiqueta)).toEqual(['Plato', 'Chapuzón', 'Surfeable', 'Merece la pena', 'Top', 'De recuerdo']);
    expect(nivelDeNota(2.4).valor).toBe(2);
    expect(nivelDeNota(2.5).valor).toBe(3);
    expect(nivelDeNota(7).valor).toBe(5);
  });
});

describe('etiqueta con motivo', () => {
  it('no dice "Plato" si hay olas pero la nota es ~0', () => {
    expect(etiquetaNota(0, 'tamano', 1.9)).toBe('Grande para tu nivel');
    expect(etiquetaNota(0.2, 'viento', 0.8)).toBe('Revuelto');
    expect(etiquetaNota(0, 'direccion', 0.6)).toBe('Dirección desfavorable');
    expect(etiquetaNota(0, 'tamano', 0.1)).toBe('Plato');
    expect(etiquetaNota(0, 'tamano', 1.2, false)).toBe('Pequeño para tu nivel');
    expect(etiquetaNota(0, 'tamano', 0.6, true)).toBe('Grande para tu nivel');
    expect(etiquetaNota(3.2, 'viento', 1)).toBe('Merece la pena');
  });
});
