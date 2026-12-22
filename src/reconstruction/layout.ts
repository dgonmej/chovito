/*
 * The map of the village, traced from the 2007-2008 urban orthophoto (GRAFCAN) with the houses still standing.
 *
 * Everything drawn is in pixels of that tracing ([px, py], with north up), so it can be laid back over
 * the orthophoto and corrected. `toWorld` turns it into metres: x east and z south, with the origin at the cove. The sea lies to the
 * southeast. The tracing is the window (-16.36010, 28.37975, -16.35890, 28.38055) at 1500 × 1133 px.
 *
 * Heights are metres above the sea: the terrain ones come from the IGN model (relief.ts) and the house ones have been
 * estimated from the Ministry photos taken before the demolition.
 */
export type Pt = readonly [number, number];
export interface Vec2 {
  x: number;
  z: number;
}

/** Metres per pixel of the tracing and the pixel that falls on the origin */
export const SCALE = 0.07835;
const ORIGIN: Pt = [750, 566];

export const toWorld = ([px, py]: Pt): Vec2 => ({ x: (px - ORIGIN[0]) * SCALE, z: (py - ORIGIN[1]) * SCALE });

/** The block that is cut out: the village, the slope and the sea in front. `bottom` is the height of the base */
export const WORLD = { minX: -72, maxX: 88, minZ: -66, maxZ: 66, bottom: -9 } as const;

/** Which way the village faces: the direction of the sea */
export const SEAWARD: Vec2 = { x: 0.64, z: 0.77 };

/* ---------- Plan geometry ---------- */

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
  /** Metres travelled along the line up to the nearest point */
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

/** Distance to a polygon: 0 inside */
export const polygonDistance = (x: number, z: number, poly: readonly Vec2[]) =>
  insidePolygon(x, z, poly) ? 0 : lineDistance(x, z, poly, true).dist;

/* ---------- Coast ---------- */

/** Boulder beach, rock or built edge */
export type ShoreKind = 'beach' | 'rock' | 'wall';

/** The shoreline, from west to east. The type applies to the stretch starting at each point */
const SHORE: [number, number, ShoreKind][] = [
  [-400, 2500, 'rock'], [-370, 2100, 'rock'], [-400, 1900, 'rock'], [-450, 1800, 'rock'], [-580, 1690, 'beach'],
  // Beach on the left
  [-540, 1560, 'beach'], [-430, 1380, 'beach'], [-350, 1280, 'beach'], [-280, 1170, 'beach'], [-200, 1090, 'beach'], [-100, 1030, 'rock'],
  // The point
  [0, 1062, 'rock'], [100, 1102, 'rock'], [200, 1135, 'rock'], [300, 1155, 'rock'], [385, 1168, 'rock'], [425, 1150, 'rock'],
  [450, 1112, 'rock'], [520, 1065, 'rock'], [566, 1008, 'wall'],
  // The platform enclosed by the breakwater
  [628, 955, 'wall'], [642, 900, 'wall'], [640, 850, 'wall'], [620, 800, 'wall'], [606, 765, 'beach'],
  // The Cho Vito cove
  [690, 700, 'beach'], [760, 640, 'beach'], [850, 580, 'beach'], [910, 515, 'beach'], [965, 455, 'beach'], [1005, 425, 'rock'],
  // The cliff below the houses and the inlet next to it
  [1060, 425, 'rock'], [1110, 415, 'rock'], [1122, 375, 'rock'], [1180, 350, 'rock'], [1205, 395, 'rock'], [1245, 440, 'rock'],
  [1255, 390, 'rock'], [1235, 330, 'beach'], [1290, 305, 'beach'], [1350, 300, 'rock'], [1450, 310, 'rock'],
  // Towards the power station
  [1520, 345, 'rock'], [1600, 395, 'rock'], [1700, 420, 'rock'], [1800, 405, 'rock'], [1900, 375, 'rock'], [2000, 330, 'rock'],
  [2100, 285, 'rock'], [2200, 255, 'rock'], [2300, 232, 'rock'], [2400, 225, 'rock'], [2480, 330, 'rock'], [2600, 430, 'rock'],
  [2800, 550, 'rock'], [3100, 720, 'rock'],
];

export const COAST: Vec2[] = SHORE.map(([x, y]) => toWorld([x, y]));
export const COAST_KIND: ShoreKind[] = SHORE.map(([, , kind]) => kind);
/** Dry land: the shoreline closed off behind */
export const LAND: Vec2[] = [...COAST, toWorld([3100, -1400]), toWorld([-1700, -1400]), toWorld([-1700, 2500])];

/** Stacks off the point: [px, py, radius in metres, height above the sea] */
export const SEA_ROCKS: [number, number, number, number][] = [
  [330, 1190, 2.6, 1.3], [392, 1215, 3.4, 2.1], [425, 1262, 2.6, 1.5], [486, 1268, 3, 2.3], [512, 1318, 2.8, 1.7], [560, 1300, 1.8, 1],
  [568, 1360, 3, 1.9], [622, 1382, 2.4, 1.5], [664, 1342, 1.8, 0.9], [702, 1248, 2.5, 1.6], [738, 1276, 2, 1.2], [776, 1384, 2.6, 1.4],
  [812, 1402, 1.8, 0.9], [450, 1196, 1.8, 1],
];

/** The crag at the end of the promenade, with its cluster of stones: like SEA_ROCKS, but on land */
export const LAND_ROCKS: [number, number, number, number][] = [
  [301, 974, 1.9, 4.7], [293, 988, 1.5, 3.9], [282, 999, 1.4, 3.4],
];

/* ---------- Grounds ---------- */

export interface PadSpec {
  poly: Pt[];
  level: number;
  /** Metres it takes to return to the natural terrain */
  soft: number;
  surface: 'concrete' | 'pebbles' | 'rock' | 'earth';
  /** A mound: it only fills, and ramps up from `level` at `from` to `level` at `to` */
  rise?: { from: Pt; to: Pt; level: number };
}

/** Esplanades and terraces. The concrete ones have their slab, with the edge exposed */
export const PADS: PadSpec[] = [
  // Esplanade on the point
  { poly: [[-100, 978], [0, 985], [100, 1002], [200, 1004], [255, 1014], [290, 1000], [318, 962], [354, 954], [398, 1052], [400, 1125], [375, 1145], [200, 1112], [100, 1080], [0, 1042], [-100, 1008]], level: 2.75, soft: 1.9, surface: 'concrete' },
  // Boulder platform enclosed by the breakwater
  { poly: [[354, 968], [440, 900], [520, 800], [545, 752], [594, 757], [610, 800], [630, 850], [632, 900], [618, 950], [560, 1000], [515, 1055], [440, 1105], [400, 1060]], level: 1.1, soft: 1, surface: 'pebbles' },
  // Lower promenade, in front of the houses
  { poly: [[300, 985], [308, 950], [341, 898], [350, 890], [392, 840], [418, 814], [462, 784], [466, 752], [470, 700], [480, 620], [505, 560], [515, 550], [548, 506], [612, 463], [640, 436], [697, 406], [706, 418], [642, 455], [612, 500], [590, 555], [560, 610], [540, 650], [530, 690], [545, 720], [545, 750], [520, 800], [480, 860], [440, 900], [404, 938], [356, 968], [322, 984]], level: 2.8, soft: 0.8, surface: 'concrete' },
  // Upper square, with the palm trees and the boat, and the alley towards the west
  { poly: [[378, 635], [346, 606], [358, 584], [380, 592], [400, 615], [470, 540], [515, 550], [505, 560], [480, 620], [470, 700], [462, 752], [440, 757], [385, 700], [283, 832], [250, 835], [216, 893], [211, 896], [200, 884], [222, 880], [218, 806]], level: 3.9, soft: 0.8, surface: 'concrete' },
  // Landing where the lower street, the upper path and the wide stairs of the alley meet
  { poly: [[174, 812], [181, 885], [166, 889], [146, 899], [128, 893], [134, 864], [139, 838], [152, 820]], level: 6.9, soft: 0.4, surface: 'concrete' },
  // Landing at the foot of the way down, where the alley stairs and the two paths start
  { poly: [[392, 502], [416, 514], [438, 494], [426, 470], [404, 484], [388, 494]], level: 7.62, soft: 0.3, surface: 'concrete' },
  // The top of the passage stairs
  { poly: [[862, 210], [884, 212], [886, 200], [882, 184], [856, 182], [857, 198]], level: 11.5, soft: 0.5, surface: 'concrete' },
  // Courtyard of the first house
  { poly: [[318, 872], [340, 898], [308, 948], [280, 935]], level: 3.1, soft: 0.3, surface: 'concrete' },
  // Mound of earth between the low wall of the path between the two rows and the upper trail
  {
    poly: [[535, 447], [588, 411], [640, 372], [674, 338], [656, 304], [600, 330], [500, 357], [496, 376], [512, 408]],
    level: 8.1, soft: 0.5, surface: 'earth', rise: { from: [585, 418], to: [531, 341], level: 10.5 },
  },
  // Cliff on which the houses on the right stand
  { poly: [[795, 368], [868, 388], [905, 388], [1000, 398], [1085, 392], [1112, 372], [1090, 335], [1190, 318], [1200, 252], [1090, 250], [880, 330]], level: 3.5, soft: 2.6, surface: 'rock' },
  // Terraces of the last houses
  { poly: [[1200, 250], [1275, 207], [1265, 165], [1200, 195]], level: 5.2, soft: 0.8, surface: 'concrete' },
  { poly: [[1276, 209], [1440, 146], [1442, 200], [1385, 242], [1302, 222]], level: 3.9, soft: 1.2, surface: 'earth' },
];

export interface PathSpec {
  points: Pt[];
  width: number;
  surface: 'concrete' | 'dirt' | 'asphalt';
  /** Height of each point. Without it, the path follows the slope */
  grade?: number[];
  /** Height of the ends, so they join a staircase or another path */
  ends?: [number | null, number | null];
  /** Stepped stretches: the index of the point, always the upper one, where each one starts. They need `grade` */
  flights?: number[];
}

/** How far the surface of a path stands above its grade */
export const PAVING = 0.07;

export const PATHS: PathSpec[] = [
  // The street coming down from the town, as far as cars could go
  { points: [[-110, -10], [50, 85], [200, 195], [322, 288]], width: 3.4, surface: 'concrete', ends: [null, 15.8] },
  // From there you go down on foot, with flights of stairs and landings, to the alley stairs (photos antes8 and antes9)
  {
    points: [[322, 288], [329, 293], [362, 315], [378, 326], [411, 348], [432, 362], [436, 367], [464, 402], [470, 410], [465, 418], [445, 451], [425, 482], [404, 508]],
    grade: [15.8, 15.72, 13.87, 13.72, 11.87, 11.75, 11.7, 9.65, 9.6, 9.55, 7.8, 7.7, 7.63],
    flights: [1, 3, 6, 9], width: 3.4, surface: 'concrete',
  },
  // From the last landing, between the first and second rows of houses, to the passage stairs
  {
    points: [[438, 474], [470, 467], [500, 459], [530, 466], [590, 427], [640, 387], [662, 364], [690, 344], [728, 326], [772, 312], [848, 303], [868, 301]],
    grade: [7.72, 7.6, 7.4, 7.3, 7.3, 7.3, 7.3, 7.25, 7.2, 7.15, 7.1, 7.1], width: 1.2, surface: 'concrete',
  },
  // From the foot of those stairs, in front of the last house with a red roof
  {
    points: [[876, 372], [905, 373], [960, 377], [1030, 381], [1098, 385], [1099, 348]],
    grade: [3.93, 3.8, 3.65, 3.6, 3.6, 3.6], width: 1.6, surface: 'concrete',
  },
  // In front of the big house with a red tiled roof, and from there, now dirt and with a few steps, to the last houses
  {
    points: [[878, 204], [905, 213], [950, 210], [970, 212], [984, 220], [1008, 226], [1052, 222], [1100, 208]],
    grade: [11.5, 10.8, 10.05, 9.75, 9.5, 9.4, 9.4, 9.3], width: 1.1, surface: 'concrete',
  },
  { points: [[1098, 209], [1140, 199], [1186, 188]], grade: [9.3, 8.6, 7.4], width: 1.3, surface: 'dirt' },
  {
    points: [[1185, 188], [1189, 189], [1222, 197], [1234, 200]], grade: [7.42, 7.38, 5.2, 5.2],
    flights: [1], width: 1.3, surface: 'concrete',
  },
  // The path leaving the lower street, going round the outside of the wall of the house with the green roof and continuing above the row
  // behind up to the ramp
  { points: [[148, 868], [141, 842], [158, 812], [206, 752], [256, 692], [295, 648], [322, 608], [342, 570], [362, 530], [390, 494], [412, 492]], width: 1.4, surface: 'concrete', ends: [6.9, 7.66] },
  // Lower street towards the beach on the left. At the other end it ends at the stairs going down to the alley
  { points: [[176, 852], [166, 858], [142, 880], [110, 903], [50, 927], [-60, 930], [-190, 900], [-350, 930], [-500, 900], [-700, 740]], width: 3.2, surface: 'concrete', ends: [6.93, null] },
  // Beach promenade
  { points: [[-420, 985], [-600, 1080], [-800, 1230], [-1000, 1400], [-760, 1560], [-560, 1740], [-470, 1850], [-440, 2000], [-420, 2330]], width: 5.5, surface: 'concrete' },
  // Trail above the houses
  { points: [[455, 356], [475, 350], [500, 345], [600, 318], [655, 290], [715, 245], [770, 212], [850, 190], [930, 165]], width: 1.5, surface: 'dirt', ends: [11.75, null] },
  // Dirt track under the palm trees
  { points: [[640, 170], [800, 120], [980, 85], [1180, 25], [1420, -60]], width: 2.4, surface: 'dirt' },
  // Palm tree road
  { points: [[560, -120], [780, -88], [1000, -118], [1200, -165], [1400, -232], [1600, -300], [1800, -372], [2000, -465], [2180, -620], [2300, -800], [2420, -1050]], width: 7, surface: 'asphalt' },
  // Main street, parallel to the coast
  { points: [[440, -540], [210, -385], [0, -235], [-200, -95], [-400, 45], [-600, 205], [-740, 400], [-960, 660], [-1200, 830], [-1480, 960]], width: 8, surface: 'asphalt' },
  { points: [[440, -560], [300, -720], [0, -850], [-300, -950], [-600, -1030]], width: 8, surface: 'asphalt' },
  { points: [[-600, -1030], [-760, -760], [-960, -480], [-1180, -160], [-1400, 130]], width: 7, surface: 'asphalt' },
];

/** The round car park at the power station entrance */
export const PARKING = { center: [400, -230] as Pt, radius: 15 };

/* ---------- Houses ---------- */

export type RoofKind = 'red' | 'green' | 'grey' | 'white' | 'tile' | 'tin';
export type Tint = 'white' | 'cream' | 'grey' | 'pink' | 'ochre' | 'blue';

/** A door or window placed by hand */
export interface OpeningSpec {
  kind: 'door' | 'window' | 'shutter';
  /** Centre, from 0 to 1, from left to right facing the facade */
  at: number;
  /** Height above the base of the house */
  y: number;
  w: number;
  h: number;
  /** White joinery; otherwise, green */
  paint?: 'white';
  /** Small tiled roof on top */
  hood?: boolean;
}

export interface HouseSpec {
  /** Outline in the tracing */
  plan: Pt[];
  /** Height of the floor and of the flat roof, in metres above the sea */
  base: number;
  top: number;
  /** Painted flat roof (red, green, grey, white), tile or red corrugated sheet */
  roof: RoofKind;
  tint?: Tint;
  /** Plinth colour; without it, the lower wall is whitewashed */
  plinth?: 'green' | 'ochre' | 'grey';
  /** Metres the roof drops towards the sea (tile and sheet) */
  fall?: number;
  /** Height, above the base, of a balcony on the sea facade */
  balcony?: number;
  /** Small tiled roof over the balcony */
  canopy?: boolean;
  /** Open porch with pillars on the sea facade */
  porch?: boolean;
  /** The flat roof is a terrace: lattice parapet on the open sides */
  terrace?: boolean;
  /** Doors and windows on the sea facade, when known from photos. The other houses get them at random */
  facade?: OpeningSpec[];
  /** Blank walls, with no openings: each number is the outline point where the wall starts */
  blank?: number[];
  /** What hangs from the sea facade, placed like the doors and windows */
  fittings?: { kind: 'mailbox' | 'meter' | 'dish' | 'grille' | 'clayGrille'; at: number; y: number }[];
  /** Volcanic stones dotted in the whitewash, as seen on two houses */
  stones?: boolean;
}

export const HOUSES: HouseSpec[] = [
  /* Next to the square, from west to east */
  { plan: [[250, 835], [318, 872], [280, 935], [216, 893]], base: 3.2, top: 6.1, roof: 'red', plinth: 'grey' },
  { plan: [[322, 778], [395, 842], [355, 893], [283, 832]], base: 3.1, top: 8.3, roof: 'grey' },
  {
    plan: [[350, 742], [420, 820], [397, 842], [322, 778]], base: 2.9, top: 5.7, roof: 'green', terrace: true,
    facade: [
      { kind: 'shutter', at: 0.34, y: 0.95, w: 0.8, h: 1.15 },
      { kind: 'door', at: 0.78, y: 0.05, w: 0.7, h: 2.05 },
    ],
    fittings: [
      { kind: 'clayGrille', at: 0.36, y: 2.2 },
      { kind: 'meter', at: 0.57, y: 1.15 },
      { kind: 'dish', at: 0.82, y: 3.15 },
    ],
  },
  {
    plan: [[385, 700], [440, 757], [407, 800], [352, 740]], base: 3.5, top: 8.2, roof: 'white',
    // The upper floor, set back: it opens onto the terrace of the house in front, which is the same one
    facade: [
      { kind: 'door', at: 0.28, y: 2.35, w: 0.85, h: 2 },
      { kind: 'window', at: 0.7, y: 3.1, w: 1.1, h: 1.05 },
    ],
    // Blank: the wall on the square, where the boat was, and the one facing the neighbouring roof
    blank: [0, 2],
  },
  // The long row behind
  { plan: [[351, 609], [378, 634], [322, 692], [293, 661]], base: 4.2, top: 7.2, roof: 'white' },
  { plan: [[293, 661], [322, 692], [271, 756], [236, 733]], base: 4.2, top: 7, roof: 'grey' },
  { plan: [[236, 733], [271, 756], [224, 805], [199, 784]], base: 4.2, top: 7.2, roof: 'white' },
  // Long house with a red roof and an ochre plinth
  { plan: [[378, 592], [400, 616], [470, 540], [446, 506], [410, 533]], base: 4, top: 6.7, roof: 'red', plinth: 'ochre' },
  { plan: [[446, 506], [470, 540], [512, 506], [496, 483]], base: 4, top: 6.9, roof: 'red', plinth: 'ochre' },
  { plan: [[496, 483], [512, 506], [510, 513], [545, 505], [529, 479], [505, 467]], base: 4, top: 7.1, roof: 'grey' },
  { plan: [[502, 422], [526, 448], [508, 450], [470, 458], [468, 452]], base: 7.2, top: 9.5, roof: 'white' },

  /* Facing the cove */
  { plan: [[510, 513], [545, 505], [548, 514], [512, 549], [478, 541]], base: 2.9, top: 5.6, roof: 'white', plinth: 'green' },
  { plan: [[529, 479], [590, 435], [611, 463], [545, 505]], base: 2.9, top: 8, roof: 'tin', fall: 0.5, plinth: 'green' },
  { plan: [[592, 434], [645, 396], [670, 413], [696, 404], [694, 408], [640, 435], [609, 460]], base: 2.9, top: 5.6, roof: 'white', plinth: 'green' },
  { plan: [[643, 393], [708, 362], [721, 386], [672, 413]], base: 3, top: 8.2, roof: 'red' },
  { plan: [[648, 374], [700, 346], [712, 360], [643, 393]], base: 5.6, top: 8.5, roof: 'grey' },
  { plan: [[725, 336], [770, 320], [780, 362], [722, 383], [708, 362]], base: 3, top: 8.6, roof: 'red', balcony: 2.8, plinth: 'green' },
  // The stepped block to the left of the stairs
  { plan: [[770, 322], [865, 311], [867, 330], [790, 345], [780, 362]], base: 5, top: 8.4, roof: 'white' },
  { plan: [[790, 345], [867, 330], [868, 354], [800, 368]], base: 4.6, top: 7.4, roof: 'tile', fall: 0.7, porch: true },
  { plan: [[778, 264], [840, 254], [848, 296], [780, 304]], base: 6, top: 11, roof: 'grey', stones: true },
  { plan: [[770, 229], [832, 208], [840, 254], [778, 264]], base: 8.4, top: 12.6, roof: 'grey' },
  { plan: [[728, 247], [770, 229], [778, 264], [737, 266]], base: 8.4, top: 11.7, roof: 'tile', fall: 0.5 },
  { plan: [[737, 266], [778, 264], [780, 304], [733, 302]], base: 7, top: 10.4, roof: 'grey' },
  { plan: [[658, 287], [718, 265], [733, 314], [680, 341]], base: 7.4, top: 12.8, roof: 'red', plinth: 'grey' },

  /* To the right of the stairs, on the cliff */
  { plan: [[888, 223], [965, 212], [960, 281], [884, 283]], base: 6.6, top: 12, roof: 'green' },
  { plan: [[960, 281], [960, 324], [920, 326], [920, 282]], base: 5, top: 10.8, roof: 'red', balcony: 2.9, canopy: true },
  { plan: [[884, 283], [920, 282], [920, 330], [882, 331]], base: 5, top: 8.6, roof: 'green' },
  { plan: [[882, 331], [950, 328], [950, 357], [888, 350]], base: 4.3, top: 7.2, roof: 'tile', fall: 0.7, porch: true },
  { plan: [[960, 290], [1018, 300], [1032, 318], [1031, 362], [950, 360], [950, 326], [960, 324]], base: 3.8, top: 6.8, roof: 'red' },
  { plan: [[1010, 272], [1075, 268], [1076, 300], [1020, 300]], base: 5, top: 7.3, roof: 'green' },
  { plan: [[1092, 290], [1135, 296], [1130, 323], [1092, 334], [1078, 310]], base: 4, top: 6.9, roof: 'tin', fall: 0.3 },
  { plan: [[1092, 254], [1182, 238], [1182, 298], [1135, 296], [1092, 290]], base: 4.4, top: 7.7, roof: 'green' },
  // The house at the top, with red sheet and a curved front
  { plan: [[975, 137], [1088, 128], [1096, 198], [1050, 211], [1010, 215], [985, 208]], base: 9.4, top: 14.6, roof: 'tin', fall: 0.6, stones: true },
  { plan: [[938, 168], [968, 162], [974, 197], [940, 200]], base: 10.2, top: 13, roof: 'grey' },
  // The last ones, with porches to the sea
  { plan: [[1267, 165], [1330, 133], [1372, 170], [1277, 206]], base: 4.8, top: 7.8, roof: 'grey', porch: true },
  { plan: [[1330, 133], [1395, 100], [1440, 145], [1372, 170]], base: 4.8, top: 7.7, roof: 'white', porch: true },
  { plan: [[1352, 206], [1390, 232], [1376, 246], [1338, 222]], base: 3.9, top: 6.3, roof: 'tile', fall: 0.4 },

  /* The two houses on the upper street, which close the photo on the left */
  { plan: [[130, 640], [195, 702], [112, 812], [45, 722]], base: 8.6, top: 12.4, roof: 'green', tint: 'blue' },
  { plan: [[-38, 735], [40, 717], [66, 757], [103, 882], [25, 915], [-8, 812]], base: 7.2, top: 16.4, roof: 'grey', tint: 'pink' },

  /* The ground floor of the house next to the square: it reaches the promenade and its flat roof is the upper floor's terrace */
  {
    plan: [[440, 757], [466, 790], [420, 820], [407, 800]], base: 2.9, top: 5.7, roof: 'grey', terrace: true,
    facade: [
      { kind: 'window', at: 0.1, y: 1.45, w: 0.45, h: 0.6 },
      { kind: 'door', at: 0.38, y: 0.05, w: 0.8, h: 2.05, paint: 'white', hood: true },
      { kind: 'window', at: 0.63, y: 0.95, w: 0.6, h: 1.15 },
      { kind: 'door', at: 0.87, y: 0.05, w: 0.8, h: 2 },
    ],
    fittings: [
      { kind: 'mailbox', at: 0.22, y: 1.15 },
      { kind: 'meter', at: 0.5, y: 1.2 },
      { kind: 'grille', at: 0.87, y: 2.2 },
    ],
  },
];

/** Surrounding buildings that fall inside the block, as volumes only */
export interface ContextSpec {
  plan: Pt[];
  height: number;
  roof: RoofKind;
  tint: Tint;
  /** No windows: sheds and huts */
  blind?: boolean;
}

export const CONTEXT: ContextSpec[] = [
  // The hut on the slope
  { plan: [[-160, 170], [-40, 80], [0, 125], [-120, 220]], height: 3.4, roof: 'tile', tint: 'white' },
];

/* ---------- Walls, stairs and details ---------- */

export interface WallSpec {
  points: Pt[];
  /** Height above the terrain, or height of the top if `level` is given */
  height: number;
  level?: number;
  thickness: number;
  finish: 'white' | 'concrete' | 'lava' | 'cream';
  cap?: 'red';
  /** White lattice on top; with `posts`, between pillars and under a coping in the wall colour */
  lattice?: boolean;
  posts?: boolean;
}

export const WALLS: WallSpec[] = [
  // White wall with a red coping, between the path and the roofs
  { points: [[412, 528], [446, 503], [496, 481]], height: 0.9, level: 8.5, thickness: 0.25, finish: 'white', cap: 'red' },
  { points: [[496, 481], [505, 469], [530, 479], [590, 437]], height: 0.9, level: 8.15, thickness: 0.25, finish: 'white', cap: 'red' },
  // The path between the two rows: along the top, up to the house with the red roof, and along the roofs side
  { points: [[531, 452], [590, 415], [638, 376]], height: 0.9, level: 8.75, thickness: 0.25, finish: 'white' },
  { points: [[650, 377], [701, 348], [726, 337], [768, 322]], height: 0.8, level: 8, thickness: 0.2, finish: 'white' },
  // Upper retaining wall, to the end of the village
  { points: [[1098, 142], [1200, 134], [1250, 122], [1300, 106], [1398, 68]], height: 2.6, thickness: 0.4, finish: 'concrete' },
  { points: [[656, 284], [716, 242], [768, 214], [846, 198]], height: 1.1, thickness: 0.3, finish: 'white' },
  // The parapet of the path of the big house with the red tiled roof
  { points: [[982, 230], [1008, 236], [1053, 232], [1099, 218]], height: 0.6, level: 10, thickness: 0.2, finish: 'white' },
  // The low wall of the stairs going down to the alley
  { points: [[388, 506], [370, 540], [348, 590]], height: 0.75, thickness: 0.2, finish: 'white' },
  // Stepped stone slabs, between the promenade and the beach
  { points: [[338, 1052], [374, 1030]], height: 0.4, level: 2.95, thickness: 1.5, finish: 'concrete' },
  { points: [[348, 1066], [380, 1046]], height: 0.6, level: 3.15, thickness: 1.4, finish: 'concrete' },
  { points: [[360, 1080], [386, 1064]], height: 0.8, level: 3.35, thickness: 1.2, finish: 'concrete' },
  // The road wall, in front of the palm trees
  {
    points: [[735, 14], [853, 7], [992, -8], [1131, -42], [1270, -76], [1408, -139], [1513, -177], [1652, -233], [1749, -267]],
    height: 0.7, thickness: 0.22, finish: 'cream', lattice: true, posts: true,
  },
  // Plots and terraced fields above the village
  // The wall of the house with the green roof: the path goes round the outside
  { points: [[366, 506], [352, 524], [331, 564], [312, 601], [286, 640], [247, 684], [219, 719], [118, 838], [106, 843]], height: 1, thickness: 0.25, finish: 'white' },
  // Parapet of the path above the alley
  { points: [[194, 790], [177, 810]], height: 0.7, thickness: 0.2, finish: 'white' },
  // The low wall bordering the whole mound, and the street one, which continues to the west
  {
    points: [[299, 951], [281, 976], [242, 968], [201, 969], [158, 978], [111, 976], [70, 966], [22, 952], [58, 950], [128, 920], [164, 890], [182, 887], [196, 890], [211, 898]],
    height: 0.45, thickness: 0.25, finish: 'white',
  },
  // Against the house with the red roof, with the height set by hand: the house floor is lower
  { points: [[211, 898], [232, 913]], height: 0.45, level: 6.05, thickness: 0.3, finish: 'white' },
  { points: [[232, 913], [254, 928]], height: 0.45, level: 5.95, thickness: 0.3, finish: 'white' },
  { points: [[254, 928], [276, 942]], height: 0.45, level: 5.5, thickness: 0.3, finish: 'white' },
  { points: [[276, 942], [299, 951]], height: 0.45, level: 4.9, thickness: 0.3, finish: 'white' },
  { points: [[22, 952], [-60, 955]], height: 0.45, thickness: 0.25, finish: 'white' },
  // Courtyards facing the sea
  { points: [[318, 872], [340, 898], [308, 948], [282, 936]], height: 0.6, level: 3.6, thickness: 0.25, finish: 'lava', lattice: true },
  { points: [[800, 369], [868, 386], [868, 354]], height: 0.9, level: 5.5, thickness: 0.2, finish: 'white' },
  { points: [[888, 350], [912, 358], [1031, 364]], height: 0.9, level: 5, thickness: 0.2, finish: 'white' },
  { points: [[1034, 330], [1084, 334], [1083, 372], [1034, 370]], height: 1, level: 4.7, thickness: 0.18, finish: 'white' },
  { points: [[1200, 250], [1274, 207], [1302, 222], [1346, 202]], height: 0.9, thickness: 0.2, finish: 'white' },
  { points: [[1372, 172], [1438, 148], [1442, 190], [1420, 202]], height: 0.8, thickness: 0.2, finish: 'white' },
  // The curved breakwater and the edge of the platform
  { points: [[545, 753], [596, 760], [612, 800], [633, 850], [635, 900], [621, 952], [562, 1004]], height: 0.45, level: 1.45, thickness: 1.7, finish: 'lava' },
  { points: [[606, 830], [592, 900], [566, 950], [548, 1000]], height: 0.25, level: 1.3, thickness: 0.5, finish: 'lava' },
];

export interface StairSpec {
  from: Pt;
  to: Pt;
  width: number;
  y0: number;
  y1: number;
  steps: number;
  /** Set into the slope: the terrain is dug out so it does not cover it */
  carve?: boolean;
}

/** The stepped stretches of the paths, with the steps flush with each landing */
const FLIGHTS = PATHS.flatMap(({ points, grade, flights, width }) =>
  (flights ?? []).map((i): StairSpec => {
    const [y1, y0] = [grade![i] + PAVING, grade![i + 1] + PAVING];
    return { from: points[i + 1], to: points[i], width, y0, y1, steps: Math.round((y1 - y0) / 0.18), carve: true };
  }),
);

export const STAIRS: StairSpec[] = [
  ...FLIGHTS,
  // From the end of the ramp to the alley, behind the house with the red roof
  { from: [364, 590], to: [404, 508], width: 2, y0: 3.9, y1: 7.7, steps: 20, carve: true },
  { from: [496, 722], to: [460, 711], width: 4.9, y0: 2.8, y1: 3.95, steps: 5, carve: true },
  // From the end of the lower street to the alley, behind the first house with a red roof
  { from: [228, 842], to: [176, 848], width: 5.6, y0: 3.97, y1: 7, steps: 17, carve: true },
  // Next to the terrace house, from the promenade to the square
  { from: [481, 778], to: [456, 746], width: 3.2, y0: 2.8, y1: 3.95, steps: 5, carve: true },
  // The passage between the two blocks
  { from: [876, 368], to: [872, 208], width: 1.5, y0: 4, y1: 11.57, steps: 31, carve: true },
  // From the lower promenade to the upper square
  { from: [500, 640], to: [468, 632], width: 9.4, y0: 2.8, y1: 3.95, steps: 5, carve: true },
];

/** White buttresses of the retaining wall */
export const BUTTRESSES: [Pt, Pt][] = [
  [[1240, 126], [1243, 141]],
  [[1284, 112], [1287, 127]],
  [[1308, 106], [1311, 121]],
];

export const BOATS: { at: Pt; angle: number; length: number; color: string; inside: string }[] = [
  { at: [692, 478], angle: 48, length: 4.4, color: '#4f7f9c', inside: '#87a5b4' },
  { at: [712, 466], angle: 48, length: 4.4, color: '#ece7dc', inside: '#b9a58d' },
  { at: [725, 450], angle: 48, length: 3.4, color: '#d9b08c', inside: '#b98663' },
  // The boat beached in the square, against the terrace house (photo antes7)
  { at: [422, 711], angle: 46, length: 5, color: '#3a3f63', inside: '#a3392f' },
];

/** White benches against the facade. `angle`, in degrees, like the boats */
export const BENCHES: { at: Pt; angle: number }[] = [{ at: [393, 857], angle: -38 }];

/** Promenade street lamps */
export const LAMPS: Pt[] = [[351, 964]];

/** The yellow flag pole, on the stepped slabs */
export const FLAGPOLE: Pt = [373, 1072];

/** White buoy moored off the cove */
export const BUOY: Vec2 = { x: 70.5, z: 55.5 };

/** Loose flower pots: in the courtyard and on the edge of the promenade facing the cove */
export const POTS: Pt[] = [
  [312, 930], [322, 914], [331, 900], [306, 942], [322, 948], [331, 934],
  [534, 688], [540, 706], [541, 724], [541, 741],
];

export const POLES: { at: Pt; height: number }[] = [
  { at: [262, 826], height: 6.5 },
  { at: [388, 640], height: 7 },
  { at: [536, 448], height: 7 },
  { at: [648, 350], height: 7 },
  { at: [868, 300], height: 7 },
  { at: [1090, 262], height: 6.5 },
  { at: [1262, 212], height: 6 },
];

/** Washing lines: from one point to another, at a height */
export const CLOTHESLINES: { from: Pt; to: Pt; y: number }[] = [
  { from: [556, 503], to: [598, 476], y: 4.9 },
  { from: [890, 362], to: [940, 366], y: 5.6 },
  // On the terrace of the house next to the square
  { from: [412, 806], to: [444, 766], y: 7.5 },
  { from: [1300, 214], to: [1340, 206], y: 5.6 },
];

/** Festive bunting over the roofs, as in the photos */
export const GARLANDS: { from: Pt; to: Pt; y0: number; y1: number; color: 'yellow' | 'mixed' }[] = [
  { from: [750, 374], to: [885, 350], y0: 8.4, y1: 7.6, color: 'yellow' },
  { from: [780, 262], to: [960, 286], y0: 12.4, y1: 11.4, color: 'mixed' },
];

/* ---------- Vegetation ---------- */

/** Groves: centre, radii in metres (east-west and north-south) and number of trees */
export const TREE_GROVES: { at: Pt; rx: number; rz: number; count: number }[] = [
  // The green mass on the right, next to the last house
  { at: [1570, 170], rx: 9, rz: 12, count: 22 },
  { at: [1780, 280], rx: 15, rz: 9, count: 26 },
  { at: [2030, 190], rx: 11, rz: 7, count: 12 },
  // Behind the houses
  { at: [520, 250], rx: 7, rz: 7, count: 9 },
  { at: [620, 200], rx: 8, rz: 8, count: 9 },
  { at: [380, 265], rx: 5, rz: 4, count: 5 },
  { at: [560, 50], rx: 18, rz: 6, count: 16 },
  { at: [840, 70], rx: 13, rz: 6, count: 11 },
  { at: [1180, 60], rx: 18, rz: 4, count: 7 },
  // Around the car park and the power station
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
  /** Crown size, if it does not follow from the height */
  crown?: number;
  /** In a cement tree pit */
  planter?: boolean;
}

/** Palm trees: the row along the road and the ones that stood between the houses */
export const PALMS: PalmSpec[] = [
  ...[
    [660, -52], [740, -38], [820, -36], [890, -44], [960, -56], [1030, -70], [1100, -86], [1170, -102], [1240, -122], [1310, -146],
    [1380, -168], [1450, -194], [1520, -220], [1600, -246], [1680, -276], [1760, -304],
  ].map(([x, y], i): PalmSpec => ({ at: [x, y], height: 10.5 + ((i * 37) % 5) * 0.7 })),
  // The ones in the square, small and in their tree pit (photo antes7)
  { at: [468, 624], height: 2.5, crown: 0.34, planter: true },
  { at: [459, 664], height: 2.3, crown: 0.32, planter: true },
  { at: [448, 700], height: 1.2, crown: 0.2, planter: true },
  { at: [858, 376], height: 3 },
  { at: [-250, 985], height: 5 },
];

/* ---------- Cameras ---------- */

export type ViewName = 'aerial' | 'coast' | 'houses' | 'sea';

export interface ViewSpec {
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  /** Moves away or closer just enough for the whole scene to fit, whatever the size */
  fit?: boolean;
  /** Where it is seen from with the screen in portrait, if not from the same spot */
  portrait?: { position: [number, number, number]; target: [number, number, number] };
}

/** A spot marked on the scene: when pressed, the camera moves closer */
export interface MarkerSpec {
  label: string;
  at: [number, number, number];
  /** The label goes below the point, instead of above */
  below?: boolean;
  go: { position: [number, number, number]; target: [number, number, number] };
}

/** The preset views. The aerial one looks from the same side as the original photo */
export const VIEWS: Record<ViewName, ViewSpec> = {
  aerial: { label: 'Vista aérea', position: [132, 90, 168], target: [8, -8, 2], fit: true, portrait: { position: [52, 130, 190], target: [8, 0, 0] } },
  coast: { label: 'La costa', position: [-40, 21, 66], target: [12, 2, -10] },
  houses: { label: 'Las casas', position: [-14, 9, 25], target: [10, 5.5, -17] },
  sea: { label: 'Desde el mar', position: [64, 15, 50], target: [2, 4, -15] },
};

/** Marked places, in order of importance: if two overlap on small screens, the first one stays */
export const MARKERS: MarkerSpec[] = [
  { label: 'La plaza', at: [-22, 9, 5], go: { position: [-4, 11, 25], target: [-23, 4.5, 4] } },
  { label: 'Las casas del risco', at: [21, 14, -19], go: { position: [38, 12, 8], target: [19, 6, -18] } },
  { label: 'La cala', at: [8, 0.5, 8], below: true, go: { position: [26, 9, 19], target: [-2, 3, -4] } },
];

/** The whole block, to frame it */
export const FRAME = { min: [WORLD.minX, WORLD.bottom, WORLD.minZ], max: [WORLD.maxX, 24, WORLD.maxZ] } as const;

/** Navigation limits */
export const BOUNDS = {
  target: { minX: -62, maxX: 78, minY: -12, maxY: 25, minZ: -56, maxZ: 58 },
  minDistance: 6,
  maxDistance: 320,
  maxPolarAngle: 1.5,
};
