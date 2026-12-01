import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { destino } from '../src/core/angulos.ts';
import { parsearSpots, revisarCoherencia } from '../src/core/spots.ts';
import { generarMapaRevision } from '../src/cli/mapa-revision.ts';
import { SPOT_PRUEBA } from './ayudas.ts';

describe('esquema de spots', () => {
  it('acepta un spot válido y rechaza campos desconocidos o ids duplicados', () => {
    expect(parsearSpots([SPOT_PRUEBA])).toHaveLength(1);
    expect(() => parsearSpots([{ ...SPOT_PRUEBA, extra: 1 }])).toThrow(/no es válido/);
    expect(() => parsearSpots([SPOT_PRUEBA, SPOT_PRUEBA])).toThrow(/duplicado/);
    expect(() => parsearSpots([{ ...SPOT_PRUEBA, id: 'Con Espacios' }])).toThrow();
  });

  it('data/spots.json es válido y no tiene errores de coherencia', () => {
    const spots = parsearSpots(JSON.parse(readFileSync(new URL('../data/spots.json', import.meta.url), 'utf8')));
    expect(spots.length).toBeGreaterThan(0);
    const errores = spots.flatMap(revisarCoherencia).filter((p) => p.gravedad === 'error');
    expect(errores).toEqual([]);
    // Los spots que no son de confianza alta deben explicar qué es dudoso.
    expect(spots.filter((s) => s.confianza !== 'alta' && !s.notasConfianza.trim()).map((s) => s.id)).toEqual([]);
  });
});

describe('coherencia geométrica', () => {
  it('detecta el punto de consulta hacia tierra', () => {
    const malo = { ...SPOT_PRUEBA, consulta: destino(SPOT_PRUEBA.playa, 180, 3) };
    expect(revisarCoherencia(malo).some((p) => p.gravedad === 'error' && p.mensaje.includes('hacia tierra'))).toBe(true);
  });

  it('detecta offshore incoherente y ventana mirando a tierra', () => {
    const p = revisarCoherencia({ ...SPOT_PRUEBA, vientoOffshore: 10, ventanaSwell: { desde: 150, hasta: 210 } });
    expect(p.some((x) => x.mensaje.includes('offshore'))).toBe(true);
    expect(p.some((x) => x.mensaje.includes('hacia tierra'))).toBe(true);
  });

  it('un spot bien definido no da problemas', () => {
    expect(revisarCoherencia(SPOT_PRUEBA)).toEqual([]);
  });
});

describe('mapa de revisión', () => {
  it('genera HTML con los datos embebidos y escapados', () => {
    const html = generarMapaRevision([{ ...SPOT_PRUEBA, notas: '</script><b>x' }], []);
    expect(html).toContain('maplibregl');
    expect(html).not.toContain('</script><b>x');
    expect(html).toContain('OpenStreetMap');
  });
});
