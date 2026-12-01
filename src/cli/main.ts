#!/usr/bin/env node
/**
 * CLI de Glassoff.
 *
 *   glassoff actualizar [--region R] [--forzar]
 *   glassoff prevision <spot> [--dias N] [--cada H] [--noche] [--modelos] [--altura-min X --altura-max Y] [--json]
 *   glassoff spots [--region R]
 *   glassoff validar-spots [--red]
 *   glassoff estado
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { MODELOS_OLEAJE, MODELOS_VIENTO, creditos } from '../core/openmeteo/modelos.ts';
import { validarPerfil, type Perfil } from '../core/perfil.ts';
import { construirPrevision, type HoraPrevision, type Prevision } from '../core/prevision.ts';
import { NOMBRE_REGION, REGIONES, revisarCoherencia, type Region, type Spot } from '../core/spots.ts';
import { aLocal, etiquetaDia, horaMinuto } from '../core/tiempo.ts';
import { actualizar } from '../server/actualizar.ts';
import { BaseDeDatos } from '../server/db.ts';
import { ClienteOpenMeteo } from '../server/openmeteo-cliente.ts';
import { actualizarBoyas } from '../server/boyas.ts';
import { actualizarVerificacion } from '../server/verificacion.ts';
import { proponerPesos } from '../core/calibracion.ts';
import { RUTA_DB, RUTA_SALIDA, cargarBoyas, cargarPerfil, cargarSpots } from '../server/rutas.ts';
import {
  amarillo, direccion, leyenda, negrita, notaColor, num, nudos, pad, rojo, tabla, tenue, verde,
} from './formato.ts';
import { generarMapaRevision } from './mapa-revision.ts';
import { comprobarPuntosEnMar } from './validar-red.ts';

/** Antigüedad máxima de los datos antes de volver a descargar (h). */
const CADUCIDAD_HORAS = 3;

const AYUDA = `Glassoff — previsión de surf personal

Uso:
  glassoff actualizar [--region R] [--forzar] [--sin-boyas]
                                                Descarga la previsión y las boyas (si los datos tienen menos de ${CADUCIDAD_HORAS} h, no hace nada salvo --forzar)
  glassoff prevision <spot> [opciones]          Previsión y nota de un spot
      --dias N         días de detalle horario (por defecto 2; el resumen siempre es de 7)
      --cada H         mostrar una hora de cada H (por defecto 1)
      --noche          incluir horas sin luz
      --modelos        comparar modelos hora a hora
      --altura-min X --altura-max Y   perfil de altura (m) solo para esta consulta
      --json           salida en JSON
  glassoff spots [--region R]                   Lista de spots
  glassoff validar-spots [--red]                Revisa coherencia de spots.json y genera el mapa de revisión
                                                (--red: comprueba además que cada punto de consulta está en el mar)
  glassoff estado                               Últimas ejecuciones del job
  glassoff verificacion [--dias N]              Descarga boyas y previsiones pasadas en sus puntos (por defecto 60 días)
                                                para medir el acierto de cada modelo (página Fiabilidad)
  glassoff calibracion                          Propuestas de ajuste (pesos de modelos, altura en rompiente). No aplica nada.

Regiones: ${REGIONES.join(', ')}
`;

async function main(argv: string[]): Promise<number> {
  const [comando, ...resto] = argv;
  switch (comando) {
    case 'actualizar':
      return cmdActualizar(resto);
    case 'prevision':
    case 'previsión':
      return cmdPrevision(resto);
    case 'spots':
      return cmdSpots(resto);
    case 'validar-spots':
      return cmdValidar(resto);
    case 'estado':
      return cmdEstado();
    case 'verificacion':
    case 'verificación':
      return cmdVerificacion(resto);
    case 'calibracion':
    case 'calibración':
      return cmdCalibracion();
    case undefined:
    case 'ayuda':
    case '--help':
    case '-h':
      console.log(AYUDA);
      return 0;
    default:
      console.error(`Comando desconocido: ${comando}\n\n${AYUDA}`);
      return 1;
  }
}

function filtrarRegion(spots: Spot[], region: string | undefined): Spot[] {
  if (!region) return spots;
  if (!REGIONES.includes(region as Region)) throw new Error(`Región desconocida "${region}". Opciones: ${REGIONES.join(', ')}`);
  return spots.filter((s) => s.region === region);
}

function edadHoras(iso: string | null): number {
  return iso ? (Date.now() - Date.parse(iso)) / 3600_000 : Infinity;
}

async function cmdActualizar(args: string[]): Promise<number> {
  const { values } = parseArgs({ args, options: { region: { type: 'string' }, forzar: { type: 'boolean' }, 'sin-boyas': { type: 'boolean' } } });
  const spots = filtrarRegion(cargarSpots(), values.region);
  const db = new BaseDeDatos(RUTA_DB);
  try {
    const ultima = db.ultimaEjecucion(['ok']);
    if (!values.forzar && !values.region && ultima && edadHoras(ultima.fin) < CADUCIDAD_HORAS) {
      console.log(`Datos de hace ${num(edadHoras(ultima.fin))} h: no hace falta actualizar (usa --forzar).`);
      return 0;
    }
    return await ejecutarActualizacion(db, spots, !values['sin-boyas'] && !values.region);
  } finally {
    db.cerrar();
  }
}

async function ejecutarActualizacion(db: BaseDeDatos, spots: Spot[], conBoyas = true): Promise<number> {
  const cliente = new ClienteOpenMeteo({ registro: (m) => console.log(tenue(m)) });
  const r = await actualizar({ spots, db, cliente, registro: (m) => console.log(m) });
  if (conBoyas) {
    const b = await actualizarBoyas(db, cargarBoyas(), { registro: (m) => console.log(tenue(m)) });
    console.log(`Boyas: ${b.guardadas} observaciones guardadas${b.sinDatos.length ? ` · sin datos: ${b.sinDatos.join(', ')}` : ''}`);
    for (const e of b.errores) console.log(amarillo(`  ⚠ ${e}`));
  }
  const estado = r.estado === 'ok' ? verde('ok') : r.estado === 'parcial' ? amarillo('parcial') : rojo('error');
  console.log(
    `\nEjecución #${r.ejecucionId}: ${estado} · ${r.spots} spots · ${r.peticiones} peticiones · ` +
      `~${r.llamadasEstimadas} llamadas estimadas (límite gratuito 10.000/día) · ${num(r.duracionMs / 1000)} s`,
  );
  if (r.desplazados.length) console.log(amarillo(`Punto de consulta desplazado mar adentro en: ${r.desplazados.join(', ')}`));
  if (r.sinOleaje.length) console.log(rojo(`Sin datos de oleaje: ${r.sinOleaje.join(', ')}`));
  if (r.incidencias) console.log(tenue(`${r.incidencias} incidencias registradas en la base de datos.`));
  return r.estado === 'error' ? 1 : 0;
}

function buscarSpot(spots: Spot[], q: string): Spot {
  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const exacto = spots.find((s) => s.id === q);
  if (exacto) return exacto;
  const coincidencias = spots.filter((s) => norm(s.id).includes(norm(q)) || norm(s.nombre).includes(norm(q)));
  if (coincidencias.length === 1) return coincidencias[0]!;
  if (coincidencias.length > 1) throw new Error(`"${q}" es ambiguo: ${coincidencias.map((s) => s.id).join(', ')}`);
  throw new Error(`No encuentro el spot "${q}". Usa "glassoff spots" para ver la lista.`);
}

async function cmdPrevision(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      dias: { type: 'string', default: '2' },
      cada: { type: 'string', default: '1' },
      noche: { type: 'boolean' },
      modelos: { type: 'boolean' },
      json: { type: 'boolean' },
      'altura-min': { type: 'string' },
      'altura-max': { type: 'string' },
    },
  });
  if (!positionals[0]) throw new Error('Indica un spot, por ejemplo: glassoff prevision zurriola');
  const spots = cargarSpots();
  const spot = buscarSpot(spots, positionals[0]);
  let perfil: Perfil = cargarPerfil();
  if (values['altura-min'] || values['altura-max']) {
    perfil = validarPerfil({
      alturaMin: values['altura-min'] ? Number(values['altura-min'].replace(',', '.')) : perfil.alturaMin,
      alturaMax: values['altura-max'] ? Number(values['altura-max'].replace(',', '.')) : perfil.alturaMax,
    });
  }

  const db = new BaseDeDatos(RUTA_DB);
  try {
    let guardado = db.datosSpot(spot.id);
    if (!guardado || edadHoras(guardado.ejecucion.fin) > CADUCIDAD_HORAS) {
      if (!values.json) console.log(tenue(`Descargando previsión de ${spot.nombre}…`));
      const cliente = new ClienteOpenMeteo({ registro: values.json ? undefined : (m) => console.log(tenue(m)) });
      await actualizar({ spots: [spot], db, cliente });
      guardado = db.datosSpot(spot.id);
    }
    if (!guardado) throw new Error('No hay datos para este spot.');
    const ahora = new Date();
    const prev = construirPrevision(spot, guardado.datos, perfil, ahora);
    if (values.json) {
      console.log(JSON.stringify({ spot, perfil, emitida: guardado.ejecucion.fin, ...prev }, null, 2));
      return 0;
    }
    imprimirPrevision(spot, prev, perfil, guardado.ejecucion.fin!, ahora, {
      dias: Number(values.dias),
      cada: Math.max(1, Number(values.cada)),
      noche: !!values.noche,
      modelos: !!values.modelos,
    });
    return 0;
  } finally {
    db.cerrar();
  }
}

function lineaComponente(h: HoraPrevision, tipo: string): string {
  const c = h.valoracion.componentes.find((x) => x.tipo === tipo);
  if (!c) return tenue('–');
  const txt = `${num(c.altura)}m ${num(c.periodo, 0)}s ${direccion(c.direccion)}`;
  return c.deTierra || c.factorDireccion < 0.2 ? tenue(txt) : txt;
}

function lineaViento(h: HoraPrevision): string {
  if (!h.viento) return '–';
  const tipo = h.valoracion.viento?.tipo ?? '';
  const color = tipo === 'offshore' || tipo === 'calma' ? verde : tipo === 'onshore' ? rojo : amarillo;
  return `${Math.round(h.viento.velocidad)} km/h ${num(nudos(h.viento.velocidad), 0)}kn ${direccion(h.viento.direccion)} ${color(tipo)}`;
}

function imprimirPrevision(
  spot: Spot,
  prev: Prevision,
  perfil: Perfil,
  emitida: string,
  ahora: Date,
  o: { dias: number; cada: number; noche: boolean; modelos: boolean },
): void {
  const z = spot.zonaHoraria;
  console.log(`\n${negrita(spot.nombre)} · ${spot.localidad} (${spot.provincia}) · ${NOMBRE_REGION[spot.region]}`);
  console.log(
    tenue(
      `Mira al ${direccion(spot.orientacion).slice(1)} (${spot.orientacion}°) · ventana ${spot.ventanaSwell.desde}°–${spot.ventanaSwell.hasta}° · ` +
        `offshore del ${direccion(spot.vientoOffshore).slice(1)} · fondo de ${spot.fondo} · marea: ${spot.marea?.preferencia ?? 'no aplica'} · ` +
        `nivel: ${spot.nivel.join('/')}`,
    ),
  );
  if (!spot.verificado || spot.confianza !== 'alta') {
    console.log(amarillo(`Datos del spot sin verificar (confianza ${spot.confianza})${spot.notasConfianza ? `: ${spot.notasConfianza}` : ''}`));
  }
  const em = aLocal(emitida, z);
  console.log(tenue(`Previsión emitida ${em.fecha} ${horaMinuto(em)} (${z}) · perfil ${num(perfil.alturaMin)}–${num(perfil.alturaMax)} m`));
  for (const a of prev.avisos) console.log(amarillo(`⚠ ${a}`));

  // Resumen de 7 días
  const hoy = aLocal(ahora, z).fecha;
  const dias = prev.dias.filter((d) => d.fecha >= hoy).slice(0, 7);
  console.log(`\n${negrita('Próximos días')} ${tenue('(mejor hora con luz)')}`);
  console.log(
    tabla(
      ['Día', 'Nota', 'Etiqueta', 'Mejor', 'Rompiente', 'Viento a esa hora', 'Confianza', 'Mareas (pleamar ▲ / bajamar ▼)'],
      dias.map((d) => {
        const m = d.mejor;
        const mareas = prev.mareas
          .filter((x) => aLocal(x.tiempo, z).fecha === d.fecha)
          .map((x) => `${x.tipo === 'pleamar' ? '▲' : '▼'}${horaMinuto(aLocal(x.tiempo, z))}`)
          .join(' ');
        return [
          etiquetaDia(d.fecha),
          m ? notaColor(m.valoracion.nota) : '–',
          m ? m.valoracion.nivel.etiqueta : '–',
          m ? `${String(m.local.hora).padStart(2, '0')}h` : '–',
          d.alturaMin !== null ? `${num(d.alturaMin)}–${num(d.alturaMax)} m` : '–',
          m ? lineaViento(m) : '–',
          m ? m.confianza.nivel : '–',
          mareas || tenue('–'),
        ];
      }),
    ),
  );

  // Detalle horario
  const limite = new Date(ahora.getTime() + o.dias * 24 * 3600_000).getTime();
  const horas = prev.horas.filter(
    (h, i) => Date.parse(h.tiempo) >= ahora.getTime() - 3600_000 && Date.parse(h.tiempo) <= limite && (o.noche || h.esDeDia) && i % o.cada === 0,
  );
  console.log(`\n${negrita('Hora a hora')} ${tenue(`(${o.dias} días${o.noche ? '' : ', solo horas de luz'})`)}`);
  let fechaPrevia = '';
  const filas = horas.map((h) => {
    const dia = h.local.fecha !== fechaPrevia ? etiquetaDia(h.local.fecha) : '';
    fechaPrevia = h.local.fecha;
    const conf = h.confianza.nivel === 'alta' ? 'alta' : h.confianza.nivel === 'media' ? amarillo('media') : rojo('baja');
    return [
      dia,
      `${String(h.local.hora).padStart(2, '0')}h`,
      notaColor(h.valoracion.nota),
      h.valoracion.nivel.etiqueta,
      `${num(h.valoracion.alturaRompiente)} m`,
      lineaComponente(h, 'swell-1'),
      lineaComponente(h, 'swell-2'),
      lineaComponente(h, 'mar-de-viento'),
      lineaViento(h),
      h.viento?.rachas != null ? `${Math.round(h.viento.rachas)}` : '–',
      h.marea ? `${Math.round(h.marea.relativa * 100)}% ${h.marea.tendencia === 'subiendo' ? '↑' : h.marea.tendencia === 'bajando' ? '↓' : '='}` : '–',
      conf,
      tenue(h.valoracion.limitante ? `limita: ${h.valoracion.motivo.split('factor limitante: ')[1]}` : ''),
    ];
  });
  console.log(
    tabla(
      ['Día', 'Hora', 'Nota', 'Etiqueta', 'Rompiente', 'Swell 1', 'Swell 2', 'Mar de viento', 'Viento', 'Racha', 'Marea', 'Conf.', ''],
      filas,
      [false, false, false, false, true],
    ),
  );

  if (o.modelos) imprimirModelos(horas);

  const agua = prev.horas.find((h) => h.temperaturaAgua !== null)?.temperaturaAgua;
  console.log(`\n${leyenda()}`);
  console.log(
    tenue(
      `Rompiente: altura útil estimada en la orilla (solo el oleaje que entra por la ventana del spot). ` +
        `Marea: % entre bajamar (0) y pleamar (100), aproximada.${agua != null ? ` Agua: ${num(agua)} °C.` : ''}`,
    ),
  );
  console.log(tenue(`Fuentes: ${creditos().join(' · ')}`));
}

function imprimirModelos(horas: HoraPrevision[]): void {
  const nombreO = (id: string) => MODELOS_OLEAJE.find((m) => m.id === id)?.nombre ?? id;
  const nombreV = (id: string) => MODELOS_VIENTO.find((m) => m.id === id)?.nombre ?? id;
  const idsO = [...new Set(horas.flatMap((h) => h.porModeloOleaje.map((p) => p.modelo)))];
  const idsV = [...new Set(horas.flatMap((h) => h.porModeloViento.map((p) => p.modelo)))];
  console.log(`\n${negrita('Comparación de modelos de oleaje')} ${tenue('(altura total en mar abierto · nota con viento de consenso; ECMWF no separa el swell)')}`);
  console.log(
    tabla(
      ['Hora', ...idsO.map(nombreO), 'Confianza'],
      horas.map((h) => [
        `${etiquetaDia(h.local.fecha)} ${String(h.local.hora).padStart(2, '0')}h`,
        ...idsO.map((id) => {
          const p = h.porModeloOleaje.find((x) => x.modelo === id);
          if (!p || !p.oleajeTotal) return tenue('–');
          return `${num(p.oleajeTotal.altura)}m ${num(p.oleajeTotal.periodo, 0)}s ${p.nota !== null && p.separaSwell ? `→ ${num(p.nota)}` : ''}`;
        }),
        `${h.confianza.nivel} ${tenue(h.confianza.motivo)}`,
      ]),
    ),
  );
  console.log(`\n${negrita('Comparación de modelos de viento')} ${tenue('(km/h y dirección · nota con oleaje de consenso)')}`);
  console.log(
    tabla(
      ['Hora', ...idsV.map(nombreV)],
      horas.map((h) => [
        `${etiquetaDia(h.local.fecha)} ${String(h.local.hora).padStart(2, '0')}h`,
        ...idsV.map((id) => {
          const p = h.porModeloViento.find((x) => x.modelo === id);
          return p ? `${Math.round(p.viento.velocidad)} ${direccion(p.viento.direccion)} → ${num(p.nota)}` : tenue('–');
        }),
      ]),
    ),
  );
}

function cmdSpots(args: string[]): number {
  const { values } = parseArgs({ args, options: { region: { type: 'string' } } });
  const spots = filtrarRegion(cargarSpots(), values.region);
  for (const region of REGIONES) {
    const rs = spots.filter((s) => s.region === region);
    if (!rs.length) continue;
    console.log(`\n${negrita(NOMBRE_REGION[region])} (${rs.length})`);
    console.log(
      tabla(
        ['id', 'Nombre', 'Localidad', 'Mira al', 'Fondo', 'Nivel', 'Confianza', 'Verificado'],
        rs.map((s) => [
          s.id,
          s.nombre,
          s.localidad,
          `${direccion(s.orientacion).slice(1)} ${s.orientacion}°`,
          s.fondo,
          s.nivel.join('/'),
          s.confianza === 'baja' ? amarillo(s.confianza) : s.confianza,
          s.verificado ? verde('sí') : tenue('no'),
        ]),
      ),
    );
  }
  console.log(tenue(`\n${spots.length} spots`));
  return 0;
}

async function cmdValidar(args: string[]): Promise<number> {
  const { values } = parseArgs({ args, options: { red: { type: 'boolean' } } });
  const spots = cargarSpots(); // ya valida el esquema
  console.log(verde(`✓ Esquema correcto: ${spots.length} spots`));
  const problemas = spots.flatMap(revisarCoherencia);
  if (values.red) {
    console.log(tenue('Comprobando con Open-Meteo que los puntos de consulta están en el mar y la celda del modelo…'));
    problemas.push(...(await comprobarPuntosEnMar(spots)));
  }
  const errores = problemas.filter((p) => p.gravedad === 'error');
  const avisos = problemas.filter((p) => p.gravedad === 'aviso');
  for (const p of errores) console.log(rojo(`✗ ${pad(p.spotId, 22)} ${p.mensaje}`));
  for (const p of avisos) console.log(amarillo(`! ${pad(p.spotId, 22)} ${p.mensaje}`));
  const porConfianza = { alta: 0, media: 0, baja: 0 };
  for (const s of spots) porConfianza[s.confianza]++;
  console.log(
    `\n${errores.length} errores, ${avisos.length} avisos · confianza: ${porConfianza.alta} alta, ${porConfianza.media} media, ${porConfianza.baja} baja · ` +
      `${spots.filter((s) => s.verificado).length}/${spots.length} verificados`,
  );
  mkdirSync(RUTA_SALIDA, { recursive: true });
  const ruta = join(RUTA_SALIDA, 'revision-spots.html');
  writeFileSync(ruta, generarMapaRevision(spots, problemas));
  console.log(`Mapa de revisión: ${ruta}`);
  return errores.length ? 1 : 0;
}

async function cmdVerificacion(args: string[]): Promise<number> {
  const { values } = parseArgs({ args, options: { dias: { type: 'string', default: '60' } } });
  const dias = Math.min(60, Math.max(1, Number(values.dias)));
  const boyas = cargarBoyas();
  const db = new BaseDeDatos(RUTA_DB);
  try {
    console.log(`Observaciones de ${boyas.length} boyas (${dias} días)…`);
    const b = await actualizarBoyas(db, boyas, { dias, registro: (m) => console.log(tenue(m)) });
    console.log(`  ${b.guardadas} observaciones${b.sinDatos.length ? ` · sin datos: ${b.sinDatos.join(', ')}` : ''}`);
    for (const e of b.errores.slice(0, 10)) console.log(amarillo(`  ⚠ ${e}`));
    console.log(`Previsiones pasadas en los puntos de las boyas (${dias} días, horizontes 0–7)…`);
    const cliente = new ClienteOpenMeteo({ registro: (m) => console.log(tenue(m)) });
    const v = await actualizarVerificacion(db, cliente, boyas, { diasPasados: dias, registro: (m) => console.log(tenue(m)) });
    console.log(`  ${v.guardadas} filas · ${cliente.peticiones} peticiones · ~${Math.round(cliente.llamadasEstimadas)} llamadas estimadas`);
    for (const e of v.errores) console.log(amarillo(`  ⚠ ${e}`));
    return v.errores.length && !v.guardadas ? 1 : 0;
  } finally {
    db.cerrar();
  }
}

function cmdCalibracion(): number {
  const db = new BaseDeDatos(RUTA_DB);
  try {
    const boyas = cargarBoyas();
    const regionDe = new Map(boyas.map((b) => [b.id, b.region]));
    const desde = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 16) + 'Z';
    const props = proponerPesos(db.paresVerificacion(desde), (id) => regionDe.get(id));
    if (!props.length) {
      console.log('Sin datos de verificación suficientes. Ejecuta antes: glassoff verificacion');
      return 0;
    }
    const corto: Record<string, string> = { meteofrance_wave: 'MFWAM', ncep_gfswave016: 'GFS-Wave', dwd_gwam: 'GWAM', ecmwf_wam: 'ECMWF' };
    const pesos = (p: Record<string, number>) => Object.entries(p).map(([k, v]) => `${corto[k] ?? k} ${num(v * 100, 0)}%`).join(' · ');
    console.log(negrita('\nPesos de los modelos de oleaje (altura, horizontes 1–3 días)'));
    console.log(tenue('Ajustados con los 40 primeros días y evaluados con los 20 últimos, que el ajuste no ha visto.\n'));
    console.log(
      tabla(
        ['Región', 'Error actual', 'Ponderado', 'Mejora', 'Con ECMWF', 'Mejora', 'Pesos propuestos (sin ECMWF)'],
        props.map((p) => [
          p.region === 'todas' ? 'Toda España' : NOMBRE_REGION[p.region],
          `${num(p.actual.mae, 3)} m`,
          `${num(p.ponderado.mae, 3)} m`,
          `${num(p.mejora * 100, 0)} %`,
          `${num(p.conEcmwf.mae, 3)} m`,
          `${num(p.mejoraConEcmwf * 100, 0)} %`,
          pesos(p.ponderado.pesos),
        ]),
        [false, true, true, true, true, true],
      ),
    );
    console.log(tenue('\n"Con ECMWF" requiere un cambio de diseño (ECMWF WAM no separa el swell): solo se aplicaría con tu OK.'));
    console.log(tenue('Nada de esto se ha aplicado. Las constantes están en src/core/valoracion/config.ts y los pesos en src/core/openmeteo/modelos.ts.'));
    return 0;
  } finally {
    db.cerrar();
  }
}

function cmdEstado(): number {
  const db = new BaseDeDatos(RUTA_DB);
  try {
    const es = db.ejecuciones(10);
    if (!es.length) {
      console.log('Aún no hay ejecuciones. Prueba: glassoff actualizar');
      return 0;
    }
    console.log(
      tabla(
        ['#', 'Inicio', 'Estado', 'Spots', 'Peticiones', 'Llamadas est.', 'Edad'],
        es.map((e) => [
          String(e.id),
          e.inicio.slice(0, 16).replace('T', ' ') + 'Z',
          e.estado,
          String(e.spots),
          String(e.peticiones),
          num(e.llamadas_estimadas, 0),
          `${num(edadHoras(e.fin ?? e.inicio))} h`,
        ]),
      ),
    );
    return 0;
  } finally {
    db.cerrar();
  }
}

main(process.argv.slice(2)).then(
  (codigo) => process.exit(codigo),
  (e: Error) => {
    console.error(rojo(`Error: ${e.message}`));
    process.exit(1);
  },
);
