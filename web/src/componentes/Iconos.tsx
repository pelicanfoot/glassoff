/**
 * Juego de iconos de Glassoff: Lucide (licencia ISC), un solo estilo para toda la app.
 * · Trazo de 1,75 y puntas redondeadas en todos (el de Lucide por defecto es 2; 1,75 casa
 *   mejor con la fuente del sistema a estos tamaños).
 * · Tres tamaños: 16 px en línea con texto, 20 px en botones redondos, 22 px en la barra inferior.
 * Los gráficos y las flechas de viento y swell no son iconos de interfaz: se dibujan aparte.
 */
import {
  ChartColumn,
  Check,
  ClipboardCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerUpRight,
  Droplet,
  Layers,
  Map,
  Maximize2,
  Navigation,
  Pause,
  Play,
  Search,
  Settings,
  Shirt,
  Star,
  Sun,
  Video,
  Waves,
  X,
  type LucideIcon,
} from 'lucide-react';

const ICONOS = {
  spots: Waves,
  mapa: Map,
  favoritos: Star,
  buscar: Search,
  ajustes: Settings,
  capas: Layers,
  ubicacion: Navigation,
  volver: ChevronLeft,
  cerrar: X,
  abajo: ChevronDown,
  derecha: ChevronRight,
  camara: Video,
  ampliar: Maximize2,
  ruta: CornerUpRight,
  gota: Droplet,
  sol: Sun,
  traje: Shirt,
  grafica: ChartColumn,
  reproducir: Play,
  pausa: Pause,
  revisar: ClipboardCheck,
  hecho: Check,
} satisfies Record<string, LucideIcon>;

export type NombreIcono = keyof typeof ICONOS;

export const TRAZO_ICONO = 1.75;

export function Icono({
  nombre,
  className = 'h-5 w-5',
  relleno = false,
  titulo,
}: {
  nombre: NombreIcono;
  className?: string;
  /** Relleno (estado activo: ubicación encontrada, favorito marcado). */
  relleno?: boolean;
  titulo?: string;
}) {
  const Componente = ICONOS[nombre];
  return (
    <Componente
      className={className}
      strokeWidth={TRAZO_ICONO}
      fill={relleno ? 'currentColor' : 'none'}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
      role={titulo ? 'img' : undefined}
    />
  );
}
