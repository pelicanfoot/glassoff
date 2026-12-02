# Glassoff

Previsión de surf **personal** (no comercial) para la costa española: Galicia, Cantábrico, Atlántico sur, Mediterráneo, Baleares y Canarias.

La prioridad es la **fiabilidad**: datos de varios modelos, una lógica de valoración transparente y testeada, y medir cuánto acierta contra boyas reales.

> Estado: **fase 4** (publicación). Glassoff se publica como web estática en GitHub Pages y se actualiza sola cada 6 h con GitHub Actions: no hace falta tener el Mac encendido.

## Requisitos

- Node.js ≥ 22.13 (probado con 24). Usa el módulo integrado `node:sqlite`, así que no hay dependencias nativas.

## Instalación

```bash
npm install
```

## Publicación (fase 4): abrirla desde cualquier sitio

```
GitHub Actions (cada 6 h)                        GitHub Pages                      iPhone
  descarga previsión, boyas, verificación  ──▶   web + datos/*.json     ──▶   app instalada
  calcula y genera los datos estáticos           (estático, sin servidor)      (funciona sin cobertura)
```

- **Todo en GitHub, sin servidor ni secretos.** Cada 6 h, el workflow `.github/workflows/publicar.yml`:
  1. compila la web;
  2. ejecuta `scripts/publicar.ts` (descarga y genera `datos/`);
  3. publica `dist/web` en GitHub Pages: `https://TU_USUARIO.github.io/glassoff/`.
- **La base de datos** (histórico de boyas y verificación) se conserva entre ejecuciones en la caché de Actions. Si se pierde, la verificación vuelve a rellenar 60 días sola.
- **Qué se publica en `datos/`:**
  - el resumen de los 228 spots para cada nivel de "Tus olas" y sus fichas completas (spots.json);
  - las series de los modelos de cada spot: la previsión del spot **se calcula en el móvil** con la hora real;
  - las boyas, la fiabilidad y la calibración.
- **App instalable (PWA).** En Safari: Compartir → Añadir a pantalla de inicio. Abre a pantalla completa, con el icono "glassoff". Un *service worker* guarda la última previsión para verla sin cobertura.
- **"Tus olas"** usa 5 niveles fijos (Iniciación… Experto), porque el resumen se precalcula para cada uno.
- **Visibilidad**: el repositorio y la web son públicos (GitHub Pages gratuito lo exige). No contienen nada sensible: solo código y datos abiertos. La web lleva `noindex` para no salir en buscadores.

### Puesta en marcha (una vez)

1. En GitHub, crea un repositorio **público** vacío llamado `glassoff`.
2. Súbelo desde la carpeta del proyecto:

   ```bash
   git remote add origin https://github.com/TU_USUARIO/glassoff.git
   ```

   ```bash
   git push -u origin main
   ```

3. En el repositorio: **Settings → Pages → Build and deployment → Source: "GitHub Actions"**.
4. Pestaña **Actions** → *Publicar* → *Run workflow*. La primera vez tarda unos 5 minutos porque rellena 60 días de verificación.
5. En el iPhone, abre `https://TU_USUARIO.github.io/glassoff/` en Safari → Compartir → **Añadir a pantalla de inicio**.

### Límites

- **GitHub Actions**: gratis e ilimitado en repositorios públicos (unos 2–4 min por ejecución).
- **Tareas programadas**: en repositorios públicos, GitHub las pausa tras 60 días sin actividad. El workflow se reactiva solo en cada ejecución. Si aun así se pausara, GitHub avisa por correo y basta con pulsar *Enable workflow* en Actions.
- **Open-Meteo**: ~750 llamadas por publicación, más ~1.400 una vez al día para la verificación. Está muy por debajo de 10.000/día, pero las máquinas de GitHub comparten IP: si algún día Open-Meteo responde 429, esa publicación sale "parcial" y la siguiente lo recupera.
- **GitHub Pages**: cada publicación ocupa unos 15 MB, muy por debajo del límite de 1 GB del sitio.

### Desarrollo local

```bash
npm run dev        # genera datos/ desde la base de datos local (descarga si tiene > 3 h) y abre Vite
```

```bash
npm run build && npx tsx scripts/publicar.ts --salida dist/web/datos && npx vite preview   # igual que en producción
```

## Web

- Pensada para el móvil, en blanco y negro con un toque de cristal (*liquid glass*); la apariencia clara u oscura sigue al sistema.
  - **Spots**: lista por región, "lo mejor ahora" y parte escrito del día.
  - **Mapa**: a pantalla completa, con ficha al tocar un spot.
  - **Favoritos**.
  - **Ajustes** (rueda arriba a la derecha): "Tus olas", Fiabilidad y Fuentes de datos.
- Página de spot: el "ahora", pestañas de 7 días, gráfico del día, marea, modelos, boya más cercana y ficha.
- El nivel y los favoritos se guardan en el navegador.

### Boyas

- Las 15 boyas de aguas profundas de Puertos del Estado se leen de **Copernicus Marine In Situ**: ficheros NetCDF-4 públicos, sin cuenta, con ~2 h de retraso, leídos con `h5wasm`.
- Se guardan en SQLite (`observaciones_boya`) y sirven para medir el acierto (Fiabilidad).
- Solo se aceptan datos con control de calidad bueno.

## Fiabilidad (fase 3)

La página **Fiabilidad** (en Ajustes) mide cuánto acierta Glassoff comparando los modelos con las boyas.

- Se compara cada modelo en la **posición exacta de las 15 boyas** de Puertos del Estado, en mar abierto. Es lo mismo frente a lo mismo, no un spot frente a una boya a 60 km.
- Variables comparadas:
  - altura (Hm0);
  - periodo medio (Tm02);
  - dirección (error circular);
  - viento (la boya mide a ~3 m; se corrige a 10 m con el perfil logarítmico, ×1,12).
- **Horizontes**: Open-Meteo guarda las ejecuciones anteriores de cada modelo (`_previous_dayN`), así que se mide el error con 0 a 7 días de antelación.
- **Métricas**: sesgo, error medio absoluto, RMSE y correlación, por modelo, región y horizonte, más el consenso de Glassoff. Con menos de 30 comparaciones, la cifra aparece atenuada.
- Se puede rellenar hasta 60 días hacia atrás:

```bash
npm run glassoff -- verificacion            # 60 días (~3 min por el límite por minuto de Open-Meteo)
```

La publicación la mantiene al día sola: los últimos 3 días, una vez al día (60 días la primera vez).

### Calibración: aplicada como foto fija

```bash
npm run glassoff -- calibracion
```

- Propone pesos de los modelos de oleaje por región, que dan más peso a los que más aciertan.
- Los pesos se ajustan con los 40 primeros días y se **evalúan con los 20 últimos**, que el ajuste no ha visto.
- Compara también una variante que añade ECMWF WAM a la altura.
- **Nada se aplica solo.** También se ve en la página Fiabilidad.
- La calibración aprobada el 2 de diciembre de 2026 (variante "+ ECMWF") está en `src/core/calibracion-aplicada.ts`. Son valores fijos: para cambiarlos hay que editarlos a mano tras aprobarlos.

## Uso de la CLI

```bash
# Descarga la previsión y las boyas (no hace nada si los datos tienen < 3 h; --forzar para obligar)
npm run glassoff -- actualizar

# Previsión de un spot (por id o parte del nombre). Si no hay datos recientes, los descarga.
npm run glassoff -- prevision zurriola
npm run glassoff -- prevision famara --dias 3 --cada 2 --modelos
npm run glassoff -- prevision somo --nivel intermedio   # otro nivel de "Tus olas" (por defecto principiante)
npm run glassoff -- prevision somo --json               # todo el detalle en JSON

# Lista de spots y revisión
npm run glassoff -- spots --region galicia
npm run glassoff -- validar-spots          # coherencia + mapa en salida/revision-spots.html
npm run glassoff -- validar-spots --red    # además comprueba con Open-Meteo que los puntos están en el mar
npm run glassoff -- estado                 # últimas descargas
```

Con `npm link` puedes usar directamente `glassoff prevision zurriola`.

### Niveles ("Tus olas")

| Nivel | Altura en rompiente |
|---|---|
| Iniciación | 0,3–0,9 m |
| Principiante-intermedio (por defecto) | 0,5–1,3 m |
| Intermedio | 0,8–1,8 m |
| Avanzado | 1,2–2,5 m |
| Experto | 1,8–4 m |

Definidos en [`src/core/niveles.ts`](src/core/niveles.ts).

## Cómo se calcula la nota (0–5)

Código: [`src/core/valoracion/valoracion.ts`](src/core/valoracion/valoracion.ts). Constantes comentadas: [`config.ts`](src/core/valoracion/config.ts).

1. **Dirección.** Cada componente (swell 1, swell 2, mar de viento) tiene un factor de dirección: 1 dentro de la ventana del spot, caída suave hasta 0 a 40° fuera de ella, y 0 si viene de tierra.
2. **Altura útil** = √(Σ H²·fDir·cos θ). Solo cuenta lo que entra, y el swell que llega de lado a la playa (θ, ángulo con su orientación) llega más pequeño. Se corrige por el periodo para estimar la altura en rompiente (asomeramiento aproximado).
3. **Factores (0–1):**

   | Factor | Qué mide |
   |---|---|
   | dirección | lo limpio que entra el swell; uno refractado es más pequeño y además menos ordenado |
   | tamaño | encaje de la altura en rompiente con tu perfil |
   | periodo | 5 s → 0,25; 13 s → 1 |
   | viento | offshore suave = 1; la componente onshore o cruzada penaliza con la velocidad; el offshore muy fuerte y las rachas también penalizan |
   | marea | solo si hay dato y el spot tiene preferencia |

4. **Nota** = 5 × dirección × tamaño × periodo × viento × marea. Cada hora indica el factor que más limita.

| Nota | Etiqueta | |
|---|---|---|
| 0 | Plato | no hay nada que surfear |
| 1 | Chapuzón | más baño que surf |
| 2 | Surfeable | se puede coger alguna |
| 3 | Merece la pena | buena sesión |
| 4 | Top | condiciones muy buenas |
| 5 | De recuerdo | de las que se cuentan |

### Consenso de modelos y confianza

- **Oleaje.** La nota usa el consenso de los modelos que separan el swell: Météo-France MFWAM, NOAA GFS-Wave 0,16° y DWD GWAM. ECMWF WAM solo da el oleaje total, así que entra en la comparación y en la confianza, pero no en la nota.
- **Viento.** Media ponderada de AROME HD/AROME, HARMONIE (KNMI/DMI), ICON-EU, ECMWF IFS y GFS, con los que cubran el punto. Los de alta resolución solo llegan a 2–3 días, y en Cádiz, Málaga y Canarias no hay ninguno.
- **Confianza** (alta, media o baja). Combina:
  - la dispersión de la altura entre modelos;
  - la dispersión de la nota según cada modelo de oleaje y de viento;
  - el horizonte de la previsión.

  Siempre dice qué es lo que más le resta. Código: [`src/core/confianza.ts`](src/core/confianza.ts).

### Marea

Se usa `sea_level_height_msl` de Météo-France SMOC (~8 km), que incluye marea astronómica y efecto de la presión. La referencia es el nivel medio del mar, por eso se usa la marea **relativa** (0 = bajamar, 1 = pleamar de las ±12 h) y no la altura absoluta. Es aproximada en rías y bahías. En el Mediterráneo apenas hay marea y se ignora.

## Datos y límites

- El job pide cada modelo de oleaje por separado y todos los de viento juntos, en lotes de hasta 50 puntos, con pausa entre peticiones y reintentos.
- Una descarga completa de 228 spots son 30 peticiones y ~1.700 "llamadas" estimadas según las reglas del plan gratuito de Open-Meteo (10.000 al día). Por eso se actualiza cada 6 h: ~6.800 al día más la verificación.
- Si un modelo no tiene datos en el punto de consulta (celda costera), el job reintenta desplazándolo +3 km y luego +6 km mar adentro, y lo registra como incidencia.
- SQLite en `data/glassoff.sqlite`:
  - cada serie se guarda con su fecha de emisión, que hace falta para la verificación de la fase 3;
  - se conservan las ejecuciones de las últimas 48 h (y siempre la última buena); la verificación y las boyas, 90 días.
- Las horas se guardan en UTC y se muestran en hora local: Europe/Madrid, o Atlantic/Canary en Canarias.

## Añadir o corregir spots

Los spots están en `data/spots.json`. El esquema está definido y comentado en [`src/core/spots.ts`](src/core/spots.ts).

Convenciones:
- `orientacion`: hacia dónde **mira** la playa (grados, 0 = N).
- `ventanaSwell.desde → hasta`: direcciones **de donde viene** el swell, en sentido horario.
- `vientoOffshore`: dirección **de donde viene** el viento offshore.
- `consulta`: punto 1–5 km mar adentro, en aguas abiertas, en la dirección a la que mira la playa.
- Si no estás seguro de algo, pon `confianza: "baja"` y explícalo en `notasConfianza`. Cuando lo hayas comprobado en persona, pon `verificado: true`.

Después de editar:

```bash
npm run glassoff -- validar-spots --red
```

Abre `salida/revision-spots.html` para revisarlos en el mapa: ventana de swell, orientación, viento offshore y punto de consulta.

## Tests

```bash
npm test           # Vitest
npm run check      # tipos + tests
```

## Estructura

```
src/core/     lógica pura y portable (valoración, consenso, confianza, marea, niveles…); la usan la CLI y la web
src/server/   Node: cliente de Open-Meteo, SQLite, descarga, boyas, verificación y datos estáticos
src/cli/      línea de comandos y mapa de revisión
scripts/      publicar.ts (lo que ejecuta GitHub Actions) y dev.ts
web/          interfaz (Vite + React + Tailwind + MapLibre), PWA
data/         spots.json y boyas.json
test/         tests y respuestas reales de Open-Meteo como fixtures
```

## Fuentes y atribución

Uso exclusivamente personal y no comercial.

- Datos meteorológicos: [Open-Meteo](https://open-meteo.com) (CC BY 4.0).
- Oleaje:
  - Météo-France MFWAM y SMOC (generado con información del Servicio Marino Copernicus de la UE);
  - NOAA NCEP GFS-Wave;
  - DWD GWAM;
  - ECMWF WAM.
- Viento: Météo-France AROME, KNMI y DMI HARMONIE-AROME, DWD ICON-EU, ECMWF IFS, NOAA GFS.
- Boyas (fases 2 y 3): Puertos del Estado, vía Copernicus Marine In Situ TAC (DOI 10.48670/moi-00043).
- Mapa de revisión: © colaboradores de OpenStreetMap.
