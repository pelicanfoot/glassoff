/** Perfil de usuario: ajusta la nota a lo que tú quieres surfear. */
export interface Perfil {
  /** Altura útil en rompiente preferida (m). */
  alturaMin: number;
  alturaMax: number;
}

/** Por defecto: principiante-intermedio. */
export const PERFIL_POR_DEFECTO: Perfil = { alturaMin: 0.5, alturaMax: 1.3 };
