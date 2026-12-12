/*
 * La distribución del poblado, leída de la fotografía aérea.
 *
 * Coordenadas en metros. El eje X corre a lo largo de la costa (de izquierda a derecha según la foto) y el eje Z
 * apunta al mar: la tierra queda en Z negativas. Para colocar cada pieza se usa el «plano» (x, d), donde d es la
 * distancia tierra adentro desde la orilla. Así las casas siguen la línea de costa como en la foto.
 *
 * Lo que se ve en la foto, de izquierda a derecha:
 *  - Una plataforma de lava baja y plana que entra en el mar, con las primeras casas detrás.
 *  - Una cala de callaos negros, con casas de tejado rojo y un camino que sube por la ladera.
 *  - El grupo central, más apretado, con casas de dos y tres alturas escalonadas.
 *  - Una hilera larga de casas sobre un pequeño acantilado, con escollera de piedra al pie y la espuma del mar.
 *  - Arriba, la ladera árida con matorral, un muro blanco largo, la carretera con palmeras y casas modernas.
 */
import { fbm, smoothstep } from './noise.ts';

/** Extensión del terreno */
export const WORLD = { minX: -300, maxX: 300, minZ: -280, maxZ: 170 } as const;
export const SEA_LEVEL = 0;

/* ---------- Costa ---------- */

/** Peso de cada tramo de costa en x: plataforma de lava, cala y acantilado */
export function coastZones(x: number) {
  const platform = smoothstep(-185, -168, x) * (1 - smoothstep(-64, -52, x));
  const beach = smoothstep(-64, -52, x) * (1 - smoothstep(20, 34, x));
  const cliff = Math.max(0, 1 - platform - beach);
  return { platform, beach, cliff };
}

/** Línea de costa suavizada: la que siguen las casas */
export function coastSmooth(x: number) {
  const { platform, beach } = coastZones(x);
  const bend = Math.max(0, x - 30) * 0.13;
  const cove = beach * -9 * Math.sin(Math.PI * smoothstep(-64, 34, x));
  return 6 + platform * 22 + cove + bend;
}

/** Línea de costa real, con sus entrantes y salientes */
export function coastZ(x: number) {
  const { beach, cliff } = coastZones(x);
  const rough = 1 - 0.75 * beach;
  return coastSmooth(x) + fbm(x * 0.045, 3.1, 3) * 5 * rough * (1 - 0.5 * cliff) + fbm(x * 0.3, 7.7, 2) * 1.4 * rough;
}

/** Del plano (x, d) al mundo */
export function toWorld(x: number, d: number) {
  return { x, z: coastSmooth(x) - d };
}

/** Giro que alinea una pieza con la costa */
export function coastAngle(x: number) {
  const slope = (coastSmooth(x + 2) - coastSmooth(x - 2)) / 4;
  return -Math.atan(slope);
}

/* ---------- Casas ---------- */

export type RoofKind = 'red' | 'grey' | 'tile' | 'white';
export type Tint = 'white' | 'cream' | 'grey' | 'pink' | 'ochre';

export interface HouseSpec {
  /** Posición en el plano: x a lo largo de la costa, d tierra adentro (centro de la casa) */
  x: number;
  d: number;
  /** Fachada al mar y fondo, en metros */
  width: number;
  depth: number;
  floors: number;
  roof: RoofKind;
  tint?: Tint;
  /** Giro extra respecto a la costa, en grados */
  turn?: number;
  /** Casa moderna, fuera del poblado (arriba, a la izquierda de la foto) */
  modern?: boolean;
}

/**
 * Las casas, de izquierda a derecha de la foto. Medidas aproximadas: fachadas de 7 a 13 m, alturas de una a tres
 * plantas. Donde la foto no deja ver bien, se completa con casas sencillas del mismo tipo.
 */
export const HOUSES: HouseSpec[] = [
  // Detrás de la plataforma de lava: casas de dos alturas con azoteas rojas
  { x: -158, d: 31, width: 12.6, depth: 9, floors: 2, roof: 'red' },
  { x: -145, d: 28, width: 9.2, depth: 8, floors: 1, roof: 'grey', tint: 'cream' },
  { x: -133, d: 30, width: 13.8, depth: 10, floors: 2, roof: 'white' },
  { x: -119, d: 27, width: 10.3, depth: 8, floors: 1, roof: 'red' },
  { x: -106, d: 29, width: 13.8, depth: 9, floors: 2, roof: 'tile' },
  { x: -92, d: 26, width: 10.3, depth: 7, floors: 1, roof: 'grey' },
  { x: -80, d: 28, width: 11.5, depth: 9, floors: 2, roof: 'red', tint: 'cream' },
  { x: -126, d: 45, width: 16.1, depth: 9, floors: 2, roof: 'white' },
  // Sobre la cala: tejados rojos inclinados
  { x: -60, d: 21, width: 11.5, depth: 8, floors: 1, roof: 'tile' },
  { x: -48, d: 20, width: 10.3, depth: 8, floors: 2, roof: 'red' },
  { x: -37, d: 22, width: 9.2, depth: 9, floors: 1, roof: 'tile', tint: 'cream' },
  { x: -15, d: 20, width: 10.3, depth: 8, floors: 1, roof: 'tile' },
  // Grupo central, escalonado ladera arriba
  { x: -4, d: 19, width: 11.5, depth: 8, floors: 2, roof: 'white' },
  { x: 7, d: 20, width: 9.2, depth: 8, floors: 1, roof: 'red' },
  { x: 17, d: 19, width: 11.5, depth: 9, floors: 2, roof: 'grey' },
  { x: 28, d: 15, width: 10.3, depth: 8, floors: 2, roof: 'red', turn: -6 },
  { x: 39, d: 12, width: 11.5, depth: 8, floors: 2, roof: 'white', turn: -4 },
  { x: 2, d: 32, width: 10.3, depth: 8, floors: 2, roof: 'red' },
  { x: 14, d: 33, width: 13.8, depth: 9, floors: 2, roof: 'tile' },
  { x: 27, d: 28, width: 10.3, depth: 8, floors: 3, roof: 'white' },
  // Hilera sobre el acantilado, con volúmenes escalonados
  { x: 52, d: 12, width: 13.8, depth: 9, floors: 2, roof: 'red' },
  { x: 65, d: 11, width: 11.5, depth: 8, floors: 1, roof: 'red' },
  { x: 78, d: 12, width: 13.8, depth: 9, floors: 2, roof: 'white' },
  { x: 92, d: 11, width: 12.6, depth: 8, floors: 1, roof: 'grey' },
  { x: 105, d: 12, width: 14.9, depth: 9, floors: 2, roof: 'white', tint: 'cream' },
  { x: 119, d: 11, width: 12.6, depth: 8, floors: 1, roof: 'red' },
  { x: 132, d: 12, width: 13.8, depth: 9, floors: 2, roof: 'white' },
  { x: 146, d: 11, width: 12.6, depth: 8, floors: 2, roof: 'grey' },
  { x: 159, d: 12, width: 11.5, depth: 9, floors: 1, roof: 'white' },
  { x: 66, d: 25, width: 11.5, depth: 8, floors: 1, roof: 'white' },
  { x: 92, d: 25, width: 12.6, depth: 8, floors: 2, roof: 'red' },
  { x: 120, d: 25, width: 10.3, depth: 8, floors: 1, roof: 'white' },
  // Casas modernas, ladera arriba a la izquierda (fuera del poblado)
  { x: -176, d: 66, width: 15, depth: 12, floors: 3, roof: 'grey', tint: 'pink', modern: true },
  { x: -150, d: 74, width: 13, depth: 11, floors: 2, roof: 'grey', modern: true },
  { x: -110, d: 82, width: 12, depth: 10, floors: 2, roof: 'grey', tint: 'ochre', modern: true },
];

/* ---------- Muros, caminos y carretera (en el plano) ---------- */

export interface WallSpec {
  points: [number, number][];
  height: number;
  thickness: number;
  /** Muro encalado o de hormigón gris */
  finish: 'white' | 'concrete';
}

export const WALLS: WallSpec[] = [
  // El muro blanco largo que cruza la ladera, arriba a la derecha
  { points: [[44, 46], [80, 44], [120, 46], [160, 44], [205, 40]], height: 1.6, thickness: 0.4, finish: 'white' },
  // Muro de contención detrás de las casas de la plataforma
  { points: [[-170, 55], [-140, 56], [-100, 53], [-72, 50]], height: 1.4, thickness: 0.4, finish: 'white' },
  // Malecón: borde del paseo sobre la cala y la plataforma
  { points: [[-168, 24.5], [-130, 24.2], [-90, 22.5], [-66, 18.5], [-46, 15.6], [-20, 15.2], [6, 15.4], [22, 14.6]], height: 0.9, thickness: 0.35, finish: 'concrete' },
];

/** Caminos de hormigón y tierra: [x, d], ancho */
export interface PathSpec {
  points: [number, number][];
  width: number;
  /** Hormigón claro o tierra pisada */
  surface: 'concrete' | 'dirt';
}

export const PATHS: PathSpec[] = [
  // La rampa que sube desde la cala, por el centro de la foto
  { points: [[-26, 15], [-25, 30], [-22, 48], [-12, 64], [-18, 84], [-10, 108], [-4, 132]], width: 3, surface: 'concrete' },
  // Senderos de tierra por la ladera
  { points: [[-72, 52], [-60, 70], [-46, 92], [-30, 112]], width: 1.6, surface: 'dirt' },
  { points: [[40, 32], [52, 48], [70, 62], [96, 70]], width: 1.6, surface: 'dirt' },
];

/** El paseo de hormigón delante y entre las casas: tramos [desde x, hasta x, d inicial, d final] */
export const PROMENADES: [number, number, number, number][] = [
  [-172, -70, 23, 40],
  [-66, 24, 15, 36],
  [24, 170, 4.5, 30],
];

/** La carretera de arriba a la derecha, con palmeras a un lado */
export const ROAD = {
  points: [[30, 120], [70, 108], [110, 98], [150, 90], [190, 84], [240, 80], [300, 78]] as [number, number][],
  width: 8,
};

/* ---------- Vegetación ---------- */

/** Zonas con árboles: centro [x, d] y radio */
export const TREE_GROVES: { x: number; d: number; radius: number; count: number }[] = [
  { x: 182, d: 34, radius: 26, count: 22 },
  { x: 25, d: 92, radius: 28, count: 16 },
  { x: 70, d: 84, radius: 18, count: 8 },
  { x: -80, d: 72, radius: 16, count: 6 },
];

/* ---------- Cámaras ---------- */

export type ViewName = 'aerial' | 'coast' | 'houses' | 'sea';

export interface ViewSpec {
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

/** Las vistas predefinidas. La aérea reproduce el encuadre de la foto */
export const VIEWS: Record<ViewName, ViewSpec> = {
  aerial: { label: 'Vista aérea', position: [100, 118, 126], target: [-14, 4, -6] },
  coast: { label: 'La costa', position: [-236, 30, 112], target: [40, 6, 6] },
  houses: { label: 'Las casas', position: [58, 24, 52], target: [10, 7, -12] },
  sea: { label: 'Desde el mar', position: [6, 8, 150], target: [0, 11, -16] },
};

/** Límites de la navegación */
export const BOUNDS = {
  target: { minX: -220, maxX: 220, minY: 0, maxY: 50, minZ: -170, maxZ: 120 },
  minDistance: 10,
  maxDistance: 520,
  maxPolarAngle: 1.47,
};
