import { useAncho } from './GraficoDia.tsx';

/**
 * Foto aérea del spot con las ortofotos PNOA del Instituto Geográfico Nacional
 * (servicio WMTS público, licencia CC BY 4.0: "PNOA cedido por © Instituto Geográfico Nacional").
 *
 * Monta las teselas a mano (sin mapa interactivo): ligero y sin límite de contextos WebGL
 * aunque haya muchas tarjetas. Se piden teselas de un nivel más de zoom y se muestran a la
 * mitad de tamaño para que se vean nítidas en pantallas retina.
 */
const URL_PNOA = (z: number, x: number, y: number) =>
  `https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&VERSION=1.0.0&Layer=OI.OrthoimageCoverage&Style=default&Format=image/jpeg&TileMatrixSet=GoogleMapsCompatible&TileMatrix=${z}&TileRow=${y}&TileCol=${x}`;

/** Coordenadas de píxel "mundo" (Web Mercator) en el zoom z. */
function pixel(lat: number, lon: number, z: number): { x: number; y: number } {
  const n = 256 * 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lon + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
}

export function FotoAerea({
  lat,
  lon,
  alto,
  zoom = 16,
  className = '',
  children,
  centroY,
  atribucion = 'abajo',
}: {
  lat: number;
  lon: number;
  alto: number;
  /** Altura (px) a la que se coloca el spot; por defecto, el centro. */
  centroY?: number;
  atribucion?: 'abajo' | 'arriba';
  /** Zoom "visual" (equivalente a teselas de 256 px). */
  zoom?: number;
  className?: string;
  children?: React.ReactNode;
}) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const z = zoom + 1; // teselas del siguiente nivel…
  const T = 128; // …mostradas a 128 px CSS
  const c = pixel(lat, lon, z);
  const cx = c.x / 2; // en píxeles CSS (escala ½)
  const cy = c.y / 2;
  const x0 = cx - ancho / 2;
  const cY = centroY ?? alto / 2;
  const y0 = cy - cY;
  const tiles: Array<{ x: number; y: number; left: number; top: number }> = [];
  if (ancho > 0) {
    for (let tx = Math.floor(x0 / T); tx <= Math.floor((x0 + ancho) / T); tx++) {
      for (let ty = Math.floor(y0 / T); ty <= Math.floor((y0 + alto) / T); ty++) {
        // Posiciones enteras y 1 px de solape: evita las rayas finas entre teselas.
        tiles.push({ x: tx, y: ty, left: Math.floor(tx * T - x0), top: Math.floor(ty * T - y0) });
      }
    }
  }
  return (
    <div ref={ref} className={`relative overflow-hidden bg-[#1d2a2e] ${className}`} style={{ height: alto }}>
      {tiles.map((t) => (
        <img
          key={`${t.x}-${t.y}`}
          src={URL_PNOA(z, t.x, t.y)}
          alt=""
          // En carruseles se cargan ya (no al llegar la tarjeta) y aparecen con un fundido suave.
          loading="eager"
          decoding="async"
          onLoad={(e) => e.currentTarget.classList.add('cargada')}
          draggable={false}
          className="tesela absolute max-w-none select-none"
          style={{ left: t.left, top: t.top, width: T + 1, height: T + 1 }}
        />
      ))}
      {/* Marcador del spot */}
      <svg viewBox="0 0 32 42" className="absolute h-[42px] w-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)]" style={{ left: ancho / 2 - 16, top: cY - 40 }} aria-hidden="true">
        <path d="M16 41C16 41 3 25.5 3 15.5a13 13 0 0 1 26 0C29 25.5 16 41 16 41z" fill="#fff" />
        <circle cx="16" cy="15.5" r="5" fill="#111" />
      </svg>
      <span className={`absolute left-3 text-[9px] text-white/80 [text-shadow:0_1px_2px_rgba(0,0,0,0.8)] ${atribucion === 'arriba' ? 'top-2' : 'bottom-1'}`}>PNOA © IGN</span>
      {children}
    </div>
  );
}
