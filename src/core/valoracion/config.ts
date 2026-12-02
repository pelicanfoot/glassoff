/**
 * Constantes del algoritmo de valoración.
 *
 * TODAS son ajustables y están pensadas para calibrarse comparando con las
 * boyas (ver Fiabilidad y calibración). Cada una indica
 * qué controla y por qué tiene ese valor inicial.
 */
export const CONFIG_VALORACION = {
  direccion: {
    /** Grados fuera de la ventana de swell en los que el factor cae suavemente de 1 a 0 (refracción). */
    caidaFueraDeVentana: 40,
    /**
     * Si el oleaje llega con más de este ángulo respecto a la orientación de la playa,
     * se considera que viene de tierra (o paralelo a la costa): factor 0.
     */
    anguloTierra: 95,
    /**
     * Incidencia oblicua: el flujo de energía que llega a la orilla por metro de playa es
     * proporcional a cos(θ), con θ el ángulo entre el swell y la orientación de la playa
     * (refracción: altura ∝ √cos θ). De frente no cambia; a 45° la altura queda en 0,84;
     * a 60°, en 0,71; a 75°, en 0,51. Se limita a este ángulo para no anular del todo el
     * swell que entra muy de lado (a 80° queda en 0,42).
     */
    anguloMaxIncidencia: 80,
  },

  alturaRompiente: {
    /**
     * Factor aproximado "altura en mar abierto → altura en rompiente" según el periodo.
     * Con periodo largo el asomeramiento hace que la ola rompa más grande.
     * factor = limitar(base + pendiente·(T − tRef), min, max)
     *   T=6 s → 0,70 · T=10 s → 0,90 · T=14 s → 1,10 · T≥18 s → 1,30
     * Es una aproximación gruesa: se calibrará con las boyas.
     */
    base: 0.7,
    pendiente: 0.05,
    tRef: 6,
    min: 0.7,
    max: 1.3,
  },

  tamano: {
    /** Por debajo de esta altura útil (m) se considera plato: factor 0. */
    plato: 0.2,
    /**
     * Por debajo del mínimo del perfil, el factor sube de 0 a 1 entre `fraccionBajoMinimo × mínimo`
     * y el mínimo (nunca por debajo de `plato`). Así una ola pequeña para tu nivel puntúa poco:
     * para Experto (1,8–4 m), 1,2 m → 0,33; para Principiante (0,5–1,3 m), 0,4 m → 0,74.
     */
    fraccionBajoMinimo: 0.5,
    /**
     * Por encima del máximo del perfil, el factor cae de 1 a 0 a lo largo de
     * `margenSobreMaximo × máximo`. Con el perfil por defecto (máx. 1,3 m) llega a 0 en ~2,3 m
     * (1,8 m → 0,53). Para un principiante, el exceso de tamaño es lo que más importa.
     */
    margenSobreMaximo: 0.8,
  },

  periodo: {
    /** Calidad mínima (mar de viento muy corto). */
    minimo: 0.25,
    /** Periodo (s) a partir del cual empieza a mejorar la calidad. */
    desde: 5,
    /** Periodo (s) con el que la calidad es máxima. */
    hasta: 13,
  },

  viento: {
    /** Por debajo de esta velocidad (km/h) se considera calma: sin penalización por dirección. */
    calma: 5,
    /**
     * Penalización por la componente onshore/cruzada del viento:
     *   u = v · (1 − cos(ángulo respecto al offshore)) / 2    (0 si offshore puro, v si onshore puro)
     *   factor = exp(−(u / escala)^exponente)
     * Ejemplos: onshore 10 km/h → 0,58 · onshore 20 → 0,21 · onshore 30 → 0,06 · cruzado 20 → 0,58.
     */
    escalaOnshore: 15,
    exponenteOnshore: 1.5,
    /** Offshore muy fuerte dificulta entrar en la ola: penaliza hasta un 50 % entre estos valores (km/h). */
    offshoreFuerteDesde: 25,
    offshoreFuerteHasta: 50,
    offshoreFuertePenalizacionMax: 0.5,
    /** Rachas: penaliza la diferencia racha − media (km/h) y el valor absoluto de la racha. */
    rachaDiferenciaDesde: 10,
    rachaDiferenciaHasta: 30,
    rachaDiferenciaPenalizacionMax: 0.3,
    rachaAbsolutaDesde: 40,
    rachaAbsolutaHasta: 70,
    rachaAbsolutaPenalizacionMax: 0.3,
  },

  marea: {
    /** Rango ideal de marea relativa (0 = bajamar, 1 = pleamar) para cada preferencia. */
    rangos: {
      baja: [0, 0.35],
      'baja-media': [0, 0.6],
      media: [0.25, 0.75],
      'media-alta': [0.4, 1],
      alta: [0.65, 1],
      todas: [0, 1],
    } as Record<string, [number, number]>,
    /** Distancia (en marea relativa) a la que se alcanza la penalización máxima. */
    distanciaMax: 0.4,
    /** Penalización máxima por marea fuera de rango (la marea rara vez anula del todo un spot). */
    penalizacionMax: 0.5,
  },

  /** Nota máxima de la escala. */
  notaMaxima: 5,
} as const;

export type ConfigValoracion = typeof CONFIG_VALORACION;
