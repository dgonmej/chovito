/*
 * El plano del poblado, calcado de la ortofoto urbana de 2007-2008 (GRAFCAN) con las casas todavía en pie.
 *
 * Todo lo dibujado va en píxeles de ese calco ([px, py], con el norte arriba), para poder volver a ponerlo encima de
 * la ortofoto y corregirlo. `toWorld` lo pasa a metros: x al este y z al sur, con el origen en la cala. El mar queda al
 * sureste. El calco es la ventana (-16.36010, 28.37975, -16.35890, 28.38055) a 1500 × 1133 px.
 *
 * Las alturas son metros sobre el mar: las del terreno salen del modelo del IGN (relief.ts) y las de las casas se han
 * estimado con las fotos del Ministerio anteriores al derribo.
 */
export type Pt = readonly [number, number];
export interface Vec2 {
  x: number;
  z: number;
}

/** Metros por píxel del calco y píxel que cae en el origen */
export const SCALE = 0.07835;
const ORIGIN: Pt = [750, 566];

export const toWorld = ([px, py]: Pt): Vec2 => ({ x: (px - ORIGIN[0]) * SCALE, z: (py - ORIGIN[1]) * SCALE });

/** Extensión del terreno de detalle. Más allá siguen las laderas del fondo y el mar */
export const WORLD = { minX: -176, maxX: 176, minZ: -134, maxZ: 138 } as const;

/** Hacia dónde mira el poblado: la dirección del mar */
export const SEAWARD: Vec2 = { x: 0.64, z: 0.77 };

/* ---------- Geometría en planta ---------- */

export function insidePolygon(x: number, z: number, poly: readonly Vec2[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

export interface LineHit {
  dist: number;
  /** Metros recorridos por la línea hasta el punto más cercano */
  along: number;
  segment: number;
}

export function lineDistance(x: number, z: number, line: readonly Vec2[], closed = false): LineHit {
  const hit: LineHit = { dist: Infinity, along: 0, segment: 0 };
  let acc = 0;
  const n = closed ? line.length : line.length - 1;
  for (let i = 0; i < n; i++) {
    const a = line[i];
    const b = line[(i + 1) % line.length];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const len2 = vx * vx + vz * vz;
    const t = Math.min(1, Math.max(0, ((x - a.x) * vx + (z - a.z) * vz) / len2));
    const dist = Math.hypot(x - a.x - vx * t, z - a.z - vz * t);
    const len = Math.sqrt(len2);
    if (dist < hit.dist) Object.assign(hit, { dist, along: acc + t * len, segment: i });
    acc += len;
  }
  return hit;
}

/** Distancia a un polígono: 0 dentro */
export const polygonDistance = (x: number, z: number, poly: readonly Vec2[]) =>
  insidePolygon(x, z, poly) ? 0 : lineDistance(x, z, poly, true).dist;

/* ---------- Costa ---------- */

/** Playa de callaos, roca o borde de obra */
export type ShoreKind = 'beach' | 'rock' | 'wall';

/** La orilla, de oeste a este. El tipo vale para el tramo que empieza en cada punto */
const SHORE: [number, number, ShoreKind][] = [
  [-400, 2500, 'rock'], [-370, 2100, 'rock'], [-400, 1900, 'rock'], [-450, 1800, 'rock'], [-580, 1690, 'beach'],
  // Playa de la izquierda
  [-540, 1560, 'beach'], [-430, 1380, 'beach'], [-350, 1280, 'beach'], [-280, 1170, 'beach'], [-200, 1090, 'beach'], [-100, 1030, 'rock'],
  // La punta
  [0, 1062, 'rock'], [100, 1102, 'rock'], [200, 1135, 'rock'], [300, 1155, 'rock'], [385, 1168, 'rock'], [425, 1150, 'rock'],
  [450, 1112, 'rock'], [520, 1065, 'rock'], [566, 1008, 'wall'],
  // La plataforma cerrada por el espigón
  [628, 955, 'wall'], [642, 900, 'wall'], [640, 850, 'wall'], [620, 800, 'wall'], [606, 765, 'beach'],
  // La cala de Cho Vito
  [690, 700, 'beach'], [760, 640, 'beach'], [850, 580, 'beach'], [910, 515, 'beach'], [965, 455, 'beach'], [1005, 425, 'rock'],
  // El risco bajo las casas y la caleta de al lado
  [1060, 425, 'rock'], [1110, 415, 'rock'], [1122, 375, 'rock'], [1180, 350, 'rock'], [1205, 395, 'rock'], [1245, 440, 'rock'],
  [1255, 390, 'rock'], [1235, 330, 'beach'], [1290, 305, 'beach'], [1350, 300, 'rock'], [1450, 310, 'rock'],
  // Hacia la central térmica
  [1520, 345, 'rock'], [1600, 395, 'rock'], [1700, 420, 'rock'], [1800, 405, 'rock'], [1900, 375, 'rock'], [2000, 330, 'rock'],
  [2100, 285, 'rock'], [2200, 255, 'rock'], [2300, 232, 'rock'], [2400, 225, 'rock'], [2480, 330, 'rock'], [2600, 430, 'rock'],
  [2800, 550, 'rock'], [3100, 720, 'rock'],
];

export const COAST: Vec2[] = SHORE.map(([x, y]) => toWorld([x, y]));
export const COAST_KIND: ShoreKind[] = SHORE.map(([, , kind]) => kind);
/** La tierra firme: la orilla cerrada por detrás */
export const LAND: Vec2[] = [...COAST, toWorld([3100, -1400]), toWorld([-1700, -1400]), toWorld([-1700, 2500])];

/** Roques frente a la punta: [px, py, radio en metros, altura sobre el mar] */
export const SEA_ROCKS: [number, number, number, number][] = [
  [330, 1190, 2.6, 1.3], [392, 1215, 3.4, 2.1], [425, 1262, 2.6, 1.5], [486, 1268, 3, 2.3], [512, 1318, 2.8, 1.7], [560, 1300, 1.8, 1],
  [568, 1360, 3, 1.9], [622, 1382, 2.4, 1.5], [664, 1342, 1.8, 0.9], [702, 1248, 2.5, 1.6], [738, 1276, 2, 1.2], [776, 1384, 2.6, 1.4],
  [812, 1402, 1.8, 0.9], [450, 1196, 1.8, 1],
];

/* ---------- Suelos ---------- */

export interface PadSpec {
  poly: Pt[];
  level: number;
  /** Metros que tarda en volver al terreno natural */
  soft: number;
  surface: 'concrete' | 'pebbles' | 'rock' | 'earth';
}

/** Explanadas y terrazas. Las de hormigón llevan su losa, con el canto a la vista */
export const PADS: PadSpec[] = [
  // Explanada de la punta
  { poly: [[-100, 965], [100, 985], [270, 985], [325, 965], [392, 1060], [400, 1125], [375, 1145], [200, 1112], [100, 1080], [0, 1042], [-100, 1008]], level: 2.6, soft: 2.5, surface: 'concrete' },
  // Plataforma de callaos cerrada por el espigón
  { poly: [[335, 965], [440, 900], [520, 800], [545, 752], [594, 757], [610, 800], [630, 850], [632, 900], [618, 950], [560, 1000], [515, 1055], [440, 1105], [400, 1060]], level: 1.7, soft: 1, surface: 'pebbles' },
  // Paseo bajo, delante de las casas
  { poly: [[308, 985], [318, 940], [358, 897], [400, 850], [472, 790], [470, 700], [480, 620], [505, 560], [515, 550], [548, 506], [612, 463], [640, 436], [697, 406], [706, 418], [642, 455], [612, 500], [590, 555], [560, 610], [540, 650], [530, 690], [545, 720], [545, 750], [520, 800], [480, 860], [440, 900], [400, 935], [340, 965]], level: 2.8, soft: 0.8, surface: 'concrete' },
  // Plaza alta, con las palmeras y la barca, y el callejón hacia el oeste
  { poly: [[378, 635], [400, 615], [470, 540], [515, 550], [505, 560], [480, 620], [470, 700], [462, 752], [440, 757], [385, 700], [283, 832], [250, 835], [216, 893], [178, 862], [215, 803]], level: 3.9, soft: 0.8, surface: 'concrete' },
  // Risco donde se asientan las casas de la derecha
  { poly: [[795, 368], [868, 388], [905, 388], [1000, 398], [1085, 392], [1112, 372], [1090, 335], [1190, 318], [1200, 252], [1090, 250], [880, 330]], level: 3.5, soft: 2.6, surface: 'rock' },
  // Terrazas de las últimas casas
  { poly: [[1200, 250], [1275, 207], [1265, 165], [1200, 195]], level: 5.2, soft: 0.8, surface: 'concrete' },
  { poly: [[1276, 209], [1440, 146], [1442, 200], [1385, 242], [1302, 222]], level: 3.9, soft: 1.2, surface: 'earth' },
];

export interface PathSpec {
  points: Pt[];
  width: number;
  surface: 'concrete' | 'dirt' | 'asphalt';
}

export const PATHS: PathSpec[] = [
  // La rampa que baja del pueblo hasta el poblado y sigue hasta el callejón
  { points: [[-110, -10], [50, 85], [200, 195], [350, 308], [430, 358], [482, 415], [440, 466], [396, 515], [358, 585], [330, 605]], width: 3.4, surface: 'concrete' },
  // Calle baja hacia la playa de la izquierda
  { points: [[200, 850], [140, 892], [50, 932], [-60, 930], [-190, 900], [-350, 930], [-500, 900], [-700, 740]], width: 3.6, surface: 'concrete' },
  // Paseo de la playa
  { points: [[-420, 985], [-600, 1080], [-800, 1230], [-1000, 1400], [-760, 1560], [-560, 1740], [-470, 1850], [-440, 2000], [-420, 2330]], width: 5.5, surface: 'concrete' },
  // Sendero por encima de las casas
  { points: [[500, 345], [600, 318], [655, 290], [715, 245], [770, 212], [850, 190], [930, 165]], width: 1.5, surface: 'dirt' },
  // Pista de tierra bajo las palmeras
  { points: [[640, 170], [800, 120], [980, 85], [1180, 25], [1420, -60]], width: 2.4, surface: 'dirt' },
  // Carretera de las palmeras
  { points: [[560, -120], [780, -88], [1000, -118], [1200, -165], [1400, -232], [1600, -300], [1800, -372], [2000, -465], [2180, -620], [2300, -800], [2420, -1050]], width: 7, surface: 'asphalt' },
  // Calle principal, paralela a la costa
  { points: [[440, -540], [210, -385], [0, -235], [-200, -95], [-400, 45], [-600, 205], [-740, 400], [-960, 660], [-1200, 830], [-1480, 960]], width: 8, surface: 'asphalt' },
  { points: [[440, -560], [300, -720], [0, -850], [-300, -950], [-600, -1030]], width: 8, surface: 'asphalt' },
  { points: [[-600, -1030], [-760, -760], [-960, -480], [-1180, -160], [-1400, 130]], width: 7, surface: 'asphalt' },
];

/** El aparcamiento redondo de la entrada de la central */
export const PARKING = { center: [400, -230] as Pt, radius: 15 };

/* ---------- Casas ---------- */

export type RoofKind = 'red' | 'green' | 'grey' | 'white' | 'tile' | 'tin';
export type Tint = 'white' | 'cream' | 'grey' | 'pink' | 'ochre' | 'blue';

export interface HouseSpec {
  /** Contorno en el calco */
  plan: Pt[];
  /** Cota del suelo y de la azotea, en metros sobre el mar */
  base: number;
  top: number;
  /** Azotea pintada (red, green, grey, white), teja o chapa roja ondulada */
  roof: RoofKind;
  tint?: Tint;
  /** Color del zócalo; sin él, la pared baja encalada */
  plinth?: 'green' | 'ochre' | 'grey';
  /** Metros que cae el tejado hacia el mar (teja y chapa) */
  fall?: number;
  /** Altura, sobre la base, de un balcón en la fachada al mar */
  balcony?: number;
  /** Tejadillo de teja sobre el balcón */
  canopy?: boolean;
  /** Porche abierto con pilares en la fachada al mar */
  porch?: boolean;
  /** Piedras volcánicas salpicadas en la cal, como se ve en dos casas */
  stones?: boolean;
}

export const HOUSES: HouseSpec[] = [
  /* Junto a la plaza, de oeste a este */
  { plan: [[250, 835], [318, 872], [280, 935], [216, 893]], base: 3.2, top: 6.1, roof: 'red', plinth: 'grey' },
  { plan: [[322, 778], [395, 842], [355, 893], [283, 832]], base: 3.1, top: 6.4, roof: 'grey' },
  { plan: [[350, 742], [420, 820], [397, 842], [322, 778]], base: 3.1, top: 5.8, roof: 'green' },
  { plan: [[385, 700], [440, 757], [407, 800], [352, 740]], base: 3.5, top: 6.5, roof: 'white' },
  // La hilera larga de atrás
  { plan: [[345, 607], [378, 634], [322, 692], [287, 650]], base: 4.2, top: 7.2, roof: 'white' },
  { plan: [[287, 650], [322, 692], [271, 756], [238, 716]], base: 4.2, top: 7, roof: 'grey' },
  { plan: [[238, 716], [271, 756], [224, 805], [192, 776]], base: 4.2, top: 7.2, roof: 'white' },
  // Casa larga de azotea roja y zócalo ocre
  { plan: [[378, 592], [400, 616], [470, 540], [446, 506], [410, 533]], base: 4, top: 6.7, roof: 'red', plinth: 'ochre' },
  { plan: [[446, 506], [470, 540], [512, 506], [496, 483]], base: 4, top: 6.9, roof: 'red', plinth: 'ochre' },
  { plan: [[496, 483], [512, 506], [510, 513], [545, 505], [529, 479], [505, 467]], base: 4, top: 7.1, roof: 'grey' },
  { plan: [[502, 422], [528, 452], [508, 462], [468, 470], [465, 454]], base: 6, top: 8.2, roof: 'white' },

  /* Frente a la cala */
  { plan: [[510, 513], [545, 505], [548, 514], [512, 549], [478, 541]], base: 2.9, top: 5.6, roof: 'white', plinth: 'green' },
  { plan: [[529, 479], [590, 435], [611, 463], [545, 505]], base: 2.9, top: 8, roof: 'tin', fall: 0.5, plinth: 'green' },
  { plan: [[592, 434], [645, 396], [670, 413], [696, 404], [694, 408], [640, 435], [609, 460]], base: 2.9, top: 5.6, roof: 'white', plinth: 'green' },
  { plan: [[643, 393], [708, 362], [721, 386], [672, 413]], base: 3, top: 8.2, roof: 'red' },
  { plan: [[648, 374], [700, 346], [712, 360], [643, 393]], base: 5.6, top: 8.5, roof: 'grey' },
  { plan: [[725, 336], [770, 320], [780, 362], [722, 383], [708, 362]], base: 3, top: 8.6, roof: 'red', balcony: 2.8, plinth: 'green' },
  // El bloque escalonado a la izquierda de las escaleras
  { plan: [[770, 320], [865, 301], [867, 330], [790, 345], [780, 362]], base: 5, top: 8.4, roof: 'white' },
  { plan: [[790, 345], [867, 330], [868, 354], [800, 368]], base: 4.6, top: 7.4, roof: 'tile', fall: 0.7, porch: true },
  { plan: [[778, 264], [840, 254], [848, 296], [780, 304]], base: 6, top: 11, roof: 'grey', stones: true },
  { plan: [[770, 229], [832, 208], [840, 254], [778, 264]], base: 8.4, top: 12.6, roof: 'grey' },
  { plan: [[728, 247], [770, 229], [778, 264], [737, 266]], base: 8.4, top: 11.7, roof: 'tile', fall: 0.5 },
  { plan: [[737, 266], [778, 264], [780, 304], [733, 302]], base: 7, top: 10.4, roof: 'grey' },
  { plan: [[658, 287], [718, 265], [733, 314], [680, 341]], base: 7.4, top: 12.8, roof: 'red', plinth: 'grey' },

  /* A la derecha de las escaleras, sobre el risco */
  { plan: [[888, 223], [965, 212], [960, 281], [884, 283]], base: 6.6, top: 12, roof: 'green' },
  { plan: [[960, 281], [960, 324], [920, 326], [920, 282]], base: 5, top: 10.8, roof: 'red', balcony: 2.9, canopy: true },
  { plan: [[884, 283], [920, 282], [920, 330], [882, 331]], base: 5, top: 8.6, roof: 'green' },
  { plan: [[882, 331], [950, 328], [950, 357], [888, 350]], base: 4.3, top: 7.2, roof: 'tile', fall: 0.7, porch: true },
  { plan: [[960, 290], [1018, 300], [1032, 318], [1031, 362], [950, 360], [950, 326], [960, 324]], base: 3.8, top: 6.8, roof: 'red' },
  { plan: [[1010, 272], [1075, 268], [1076, 300], [1020, 300]], base: 5, top: 7.3, roof: 'green' },
  { plan: [[1092, 290], [1135, 296], [1130, 323], [1092, 334], [1078, 310]], base: 4, top: 6.9, roof: 'tin', fall: 0.3 },
  { plan: [[1092, 254], [1182, 238], [1182, 298], [1135, 296], [1092, 290]], base: 4.4, top: 7.7, roof: 'green' },
  // La casa de arriba, de chapa roja y frente curvo
  { plan: [[975, 137], [1088, 128], [1096, 198], [1050, 211], [1010, 215], [985, 208]], base: 9.4, top: 14.6, roof: 'tin', fall: 0.6, stones: true },
  { plan: [[938, 168], [968, 162], [974, 197], [940, 200]], base: 10.2, top: 13, roof: 'grey' },
  // Las últimas, con porches al mar
  { plan: [[1267, 165], [1330, 133], [1372, 170], [1277, 206]], base: 4.8, top: 7.8, roof: 'grey', porch: true },
  { plan: [[1330, 133], [1395, 100], [1440, 145], [1372, 170]], base: 4.8, top: 7.7, roof: 'white', porch: true },
  { plan: [[1352, 206], [1390, 232], [1376, 246], [1338, 222]], base: 3.9, top: 6.3, roof: 'tile', fall: 0.4 },

  /* Las dos casas de la calle de arriba, que cierran la foto por la izquierda */
  { plan: [[130, 640], [195, 702], [112, 812], [45, 722]], base: 8.6, top: 12.4, roof: 'green', tint: 'blue' },
  { plan: [[-38, 735], [40, 717], [66, 757], [103, 882], [25, 915], [-8, 812]], base: 7.2, top: 16.4, roof: 'grey', tint: 'pink' },
];

/** Construcciones del entorno, solo en volumen: sitúan el poblado entre el pueblo y la central térmica */
export interface ContextSpec {
  plan: Pt[];
  height: number;
  roof: RoofKind;
  tint: Tint;
  /** Sin ventanas: naves y casetas */
  blind?: boolean;
}

export const CONTEXT: ContextSpec[] = [
  // Los bloques de la calle principal
  { plan: [[-400, -870], [-230, -760], [-1000, 242], [-1187, 155]], height: 13, roof: 'tile', tint: 'ochre' },
  { plan: [[-400, -870], [250, -633], [180, -540], [-230, -700], [-310, -812]], height: 13, roof: 'tile', tint: 'ochre' },
  { plan: [[250, -633], [-100, -310], [-190, -400], [150, -650]], height: 10, roof: 'tile', tint: 'ochre' },
  { plan: [[-300, -308], [-150, -230], [-700, 290], [-850, 170]], height: 9, roof: 'tile', tint: 'pink' },
  // El pueblo, sobre la playa de la izquierda
  { plan: [[-1010, 342], [-700, 470], [-790, 610], [-1030, 480]], height: 14, roof: 'grey', tint: 'white' },
  { plan: [[-700, 517], [-587, 467], [-525, 567], [-637, 642]], height: 7, roof: 'tile', tint: 'ochre' },
  { plan: [[-787, 705], [-700, 640], [-625, 705], [-712, 780]], height: 7, roof: 'tile', tint: 'white' },
  { plan: [[-610, 690], [-520, 630], [-462, 742], [-550, 792]], height: 7, roof: 'tile', tint: 'cream' },
  { plan: [[-475, 467], [-375, 467], [-387, 585], [-475, 585]], height: 9, roof: 'grey', tint: 'ochre' },
  { plan: [[-400, 667], [-300, 592], [-137, 692], [-175, 800]], height: 9, roof: 'white', tint: 'white' },
  { plan: [[-410, 800], [-250, 800], [-200, 880], [-375, 900]], height: 6, roof: 'tile', tint: 'white' },
  { plan: [[-1400, 1100], [-830, 900], [-680, 990], [-1180, 1240]], height: 7, roof: 'tile', tint: 'cream' },
  { plan: [[-1187, 1330], [-900, 1130], [-850, 1230], [-1060, 1400]], height: 7, roof: 'tile', tint: 'white' },
  { plan: [[-1490, 620], [-1180, 500], [-1010, 620], [-1400, 870]], height: 10, roof: 'tile', tint: 'white' },
  { plan: [[-1000, 1610], [-850, 1610], [-800, 1692], [-900, 1755], [-1025, 1717]], height: 9, roof: 'tile', tint: 'cream' },
  { plan: [[-775, 1690], [-687, 1792], [-650, 2142], [-775, 2192], [-837, 1867]], height: 10, roof: 'red', tint: 'white' },
  { plan: [[-1380, 1650], [-1080, 1620], [-1100, 1840], [-1400, 1800]], height: 9, roof: 'tile', tint: 'white' },
  { plan: [[-1380, 1940], [-900, 2000], [-900, 2180], [-1390, 2120]], height: 9, roof: 'red', tint: 'white' },
  { plan: [[-160, 170], [-40, 80], [0, 125], [-120, 220]], height: 3.4, roof: 'tile', tint: 'white' },
  // La central térmica
  { plan: [[2300, -445], [2600, -895], [2812, -770], [2525, -308]], height: 17, roof: 'grey', tint: 'grey', blind: true },
  { plan: [[1615, -5], [1890, 150], [1860, 185], [1605, 30]], height: 4.5, roof: 'white', tint: 'grey', blind: true },
  { plan: [[1120, -900], [1380, -860], [1350, -700], [1110, -760]], height: 7, roof: 'white', tint: 'grey', blind: true },
  { plan: [[2650, -400], [2780, -560], [2830, -520], [2700, -340]], height: 6, roof: 'tile', tint: 'cream', blind: true },
];

/** Depósitos y chimeneas de la central: [px, py, radio, altura] */
export const TANKS: { at: Pt; radius: number; height: number; color: 'blue' | 'green' | 'stack' }[] = [
  { at: [800, -1058], radius: 6, height: 8, color: 'blue' },
  { at: [950, -820], radius: 6, height: 8, color: 'blue' },
  { at: [1225, -1090], radius: 10, height: 10, color: 'green' },
  { at: [1750, -1060], radius: 12.5, height: 11, color: 'green' },
  { at: [2180, -1080], radius: 2.4, height: 52, color: 'stack' },
  { at: [2260, -1010], radius: 2.2, height: 46, color: 'stack' },
];

/* ---------- Muros, escaleras y detalles ---------- */

export interface WallSpec {
  points: Pt[];
  /** Altura sobre el terreno, o cota de la coronación si se indica `level` */
  height: number;
  level?: number;
  thickness: number;
  finish: 'white' | 'concrete' | 'lava';
  cap?: 'red';
}

export const WALLS: WallSpec[] = [
  // Muro blanco de remate rojo, entre las escaleras y los tejados
  { points: [[530, 455], [590, 418], [646, 372]], height: 0.9, thickness: 0.25, finish: 'white', cap: 'red' },
  { points: [[646, 372], [698, 342], [724, 330], [768, 317]], height: 0.8, thickness: 0.25, finish: 'white' },
  // Muro de contención de arriba, hasta el final del poblado
  { points: [[1098, 142], [1200, 134], [1250, 122], [1300, 106], [1398, 68]], height: 2.6, thickness: 0.4, finish: 'concrete' },
  { points: [[656, 284], [716, 242], [768, 214], [846, 198]], height: 1.1, thickness: 0.3, finish: 'white' },
  { points: [[884, 214], [935, 203], [980, 206]], height: 1, thickness: 0.3, finish: 'white' },
  // Solares y bancales encima del poblado
  { points: [[345, 605], [300, 648], [190, 772], [112, 838], [100, 850]], height: 1, thickness: 0.3, finish: 'concrete' },
  { points: [[178, 862], [216, 893], [300, 948], [280, 978]], height: 0.5, thickness: 0.25, finish: 'white' },
  { points: [[180, 866], [120, 910], [50, 945], [0, 948]], height: 0.7, thickness: 0.25, finish: 'white' },
  // Patios al mar
  { points: [[318, 872], [340, 898], [308, 948], [282, 936]], height: 0.95, thickness: 0.15, finish: 'white' },
  { points: [[440, 757], [466, 790], [400, 850]], height: 0.9, thickness: 0.15, finish: 'white' },
  { points: [[800, 369], [868, 386], [868, 354]], height: 0.9, level: 5.5, thickness: 0.2, finish: 'white' },
  { points: [[888, 350], [912, 358], [1031, 364]], height: 0.9, level: 5, thickness: 0.2, finish: 'white' },
  { points: [[1034, 330], [1084, 334], [1083, 372], [1034, 370]], height: 1, level: 4.7, thickness: 0.18, finish: 'white' },
  { points: [[1200, 250], [1274, 207], [1302, 222], [1346, 202]], height: 0.9, thickness: 0.2, finish: 'white' },
  { points: [[1372, 172], [1438, 148], [1442, 190], [1420, 202]], height: 0.8, thickness: 0.2, finish: 'white' },
  // El espigón curvo y el borde de la plataforma
  { points: [[545, 753], [596, 760], [612, 800], [633, 850], [635, 900], [621, 952], [562, 1004]], height: 0.45, level: 2.2, thickness: 1.7, finish: 'lava' },
  { points: [[606, 830], [592, 900], [566, 950], [548, 1000]], height: 0.25, level: 1.95, thickness: 0.5, finish: 'lava' },
];

export interface StairSpec {
  from: Pt;
  to: Pt;
  width: number;
  y0: number;
  y1: number;
  steps: number;
}

export const STAIRS: StairSpec[] = [
  // La escalera ancha que sube por detrás de los tejados rojos
  { from: [522, 432], to: [648, 352], width: 3.4, y0: 6.2, y1: 9.2, steps: 17 },
  // El pasaje entre los dos bloques
  { from: [876, 368], to: [872, 208], width: 1.5, y0: 4, y1: 11.4, steps: 30 },
  // Del paseo bajo a la plaza alta
  { from: [500, 640], to: [476, 634], width: 9, y0: 2.8, y1: 3.95, steps: 5 },
  // Bajadas al agua
  { from: [1096, 372], to: [1088, 340], width: 1.1, y0: 2, y1: 3.8, steps: 8 },
];

/** Contrafuertes blancos del muro de contención */
export const BUTTRESSES: [Pt, Pt][] = [
  [[1240, 126], [1243, 141]],
  [[1284, 112], [1287, 127]],
  [[1308, 106], [1311, 121]],
];

export const BOATS: { at: Pt; angle: number; length: number; color: string; inside: string }[] = [
  { at: [692, 478], angle: 48, length: 4.4, color: '#4f7f9c', inside: '#87a5b4' },
  { at: [712, 466], angle: 48, length: 4.4, color: '#ece7dc', inside: '#b9a58d' },
  { at: [725, 450], angle: 48, length: 3.4, color: '#d9b08c', inside: '#b98663' },
  // La barca varada en la plaza
  { at: [437, 655], angle: -42, length: 5, color: '#3a3f63', inside: '#a3392f' },
];

export const POLES: { at: Pt; height: number }[] = [
  { at: [262, 826], height: 6.5 },
  { at: [388, 640], height: 7 },
  { at: [536, 448], height: 7 },
  { at: [655, 356], height: 7 },
  { at: [868, 300], height: 7 },
  { at: [1090, 262], height: 6.5 },
  { at: [1262, 212], height: 6 },
];

/** Cuerdas de tender: de un punto a otro, a una cota */
export const CLOTHESLINES: { from: Pt; to: Pt; y: number }[] = [
  { from: [556, 503], to: [598, 476], y: 4.9 },
  { from: [890, 362], to: [940, 366], y: 5.6 },
  { from: [1300, 214], to: [1340, 206], y: 5.6 },
];

/** Guirnaldas de fiesta sobre las azoteas, como en las fotos */
export const GARLANDS: { from: Pt; to: Pt; y0: number; y1: number; color: 'yellow' | 'mixed' }[] = [
  { from: [750, 374], to: [885, 350], y0: 8.4, y1: 7.6, color: 'yellow' },
  { from: [780, 262], to: [960, 286], y0: 12.4, y1: 11.4, color: 'mixed' },
];

/* ---------- Vegetación ---------- */

/** Arboledas: centro, radios en metros (este-oeste y norte-sur) y número de árboles */
export const TREE_GROVES: { at: Pt; rx: number; rz: number; count: number }[] = [
  // La masa verde de la derecha, pegada a la última casa
  { at: [1570, 170], rx: 9, rz: 12, count: 22 },
  { at: [1780, 280], rx: 15, rz: 9, count: 26 },
  { at: [2030, 190], rx: 11, rz: 7, count: 12 },
  // Detrás de las casas
  { at: [520, 250], rx: 7, rz: 7, count: 9 },
  { at: [620, 200], rx: 8, rz: 8, count: 9 },
  { at: [380, 265], rx: 5, rz: 4, count: 5 },
  { at: [560, 50], rx: 18, rz: 6, count: 16 },
  { at: [840, 70], rx: 13, rz: 6, count: 11 },
  { at: [1180, 60], rx: 18, rz: 4, count: 7 },
  // Alrededor del aparcamiento y de la central
  { at: [250, -60], rx: 7, rz: 7, count: 7 },
  { at: [820, -440], rx: 17, rz: 9, count: 24 },
  { at: [560, -620], rx: 8, rz: 13, count: 12 },
  { at: [1250, -270], rx: 24, rz: 4, count: 18 },
  { at: [2000, -600], rx: 8, rz: 16, count: 10 },
  { at: [470, 380], rx: 3, rz: 2, count: 2 },
  { at: [220, 690], rx: 2, rz: 2, count: 2 },
  { at: [-210, 560], rx: 8, rz: 7, count: 6 },
];

export interface PalmSpec {
  at: Pt;
  height: number;
}

/** Palmeras: la fila de la carretera y las que había entre las casas */
export const PALMS: PalmSpec[] = [
  ...[
    [660, -52], [740, -38], [820, -36], [890, -44], [960, -56], [1030, -70], [1100, -86], [1170, -102], [1240, -122], [1310, -146],
    [1380, -168], [1450, -194], [1520, -220], [1600, -246], [1680, -276], [1760, -304],
  ].map(([x, y], i): PalmSpec => ({ at: [x, y], height: 10.5 + ((i * 37) % 5) * 0.7 })),
  { at: [493, 608], height: 3.6 },
  { at: [470, 656], height: 3.4 },
  { at: [446, 697], height: 1.6 },
  { at: [880, 366], height: 3 },
  { at: [-250, 985], height: 5 },
];

/* ---------- Cámaras ---------- */

export type ViewName = 'aerial' | 'coast' | 'houses' | 'sea';

export interface ViewSpec {
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

/** Las vistas predefinidas. La aérea mira desde el mismo lado que la foto original */
export const VIEWS: Record<ViewName, ViewSpec> = {
  aerial: { label: 'Vista aérea', position: [98, 62, 84], target: [4, 5, -13] },
  coast: { label: 'La costa', position: [-46, 22, 74], target: [14, 4, -14] },
  houses: { label: 'Las casas', position: [-16, 9.5, 27], target: [10, 6, -17] },
  sea: { label: 'Desde el mar', position: [74, 7, 48], target: [4, 7, -16] },
};

/** Límites de la navegación */
export const BOUNDS = {
  target: { minX: -110, maxX: 120, minY: 0, maxY: 40, minZ: -90, maxZ: 80 },
  minDistance: 6,
  maxDistance: 330,
  maxPolarAngle: 1.5,
};
