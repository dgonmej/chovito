/*
 * El terreno. La base es el relieve real del IGN (relief.ts); encima se tallan la orilla (callaos, roca o muro), las
 * explanadas, los caminos y el suelo de cada casa. Sale una malla de alturas que usan las casas, las rocas, la
 * vegetación y el mar (para saber dónde rompe la espuma). Alrededor, otra malla más gruesa con las laderas del fondo.
 */
import * as THREE from 'three';
import { clamp, fbm, lerp, smoothstep } from './noise.ts';
import {
  COAST, COAST_KIND, CONTEXT, HOUSES, insidePolygon, LAND, lineDistance, PADS, PARKING, PATHS, polygonDistance, toWorld, WORLD,
  type PadSpec, type PathSpec, type Vec2,
} from './layout.ts';
import { PALETTE } from './palette.ts';
import { FAR_RELIEF, NEAR_RELIEF, type Relief } from './relief.ts';
import { breakTiling, createConcreteTexture, createGroundTexture } from './textures.ts';

/** Lectura suavizada de un relieve guardado */
function reliefSampler(relief: Relief) {
  const bytes = Uint8Array.from(atob(relief.data), (c) => c.charCodeAt(0));
  const at = (i: number, j: number) => bytes[clamp(j, 0, relief.rows - 1) * relief.cols + clamp(i, 0, relief.cols - 1)] * relief.unit;
  return (x: number, z: number) => {
    const fi = clamp((x - relief.x0) / relief.cell, 0, relief.cols - 1);
    const fj = clamp((z - relief.z0) / relief.cell, 0, relief.rows - 1);
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const u = fi - i;
    const v = fj - j;
    return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v);
  };
}

const nearRelief = reliefSampler(NEAR_RELIEF);
const farRelief = reliefSampler(FAR_RELIEF);

interface Area {
  poly: Vec2[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function area(points: PadSpec['poly'], margin: number): Area {
  const poly = points.map(toWorld);
  const xs = poly.map((p) => p.x);
  const zs = poly.map((p) => p.z);
  return { poly, minX: Math.min(...xs) - margin, maxX: Math.max(...xs) + margin, minZ: Math.min(...zs) - margin, maxZ: Math.max(...zs) + margin };
}

const inArea = (a: Area, x: number, z: number) => x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ;

/** Distancia a la orilla (positiva en tierra) y su tipo en el punto más cercano */
export function shoreAt(x: number, z: number) {
  const hit = lineDistance(x, z, COAST);
  return { d: insidePolygon(x, z, LAND) ? hit.dist : -hit.dist, kind: COAST_KIND[hit.segment] };
}

/** Altura natural, antes de explanadas, caminos y casas */
function baseHeight(x: number, z: number) {
  const { d, kind } = shoreAt(x, z);
  if (d < 0) {
    // Fondo marino: cae rápido junto a la roca y más suave frente a las playas
    const rocky = kind === 'beach' ? 0.25 : 1;
    const slope = kind === 'beach' ? 0.16 : kind === 'wall' ? 0.45 : 0.32;
    return Math.max(-26, -0.35 + d * slope - Math.max(0, -d - 20) * 0.12 + fbm(x * 0.12, z * 0.12, 3) * 1.5 * rocky * smoothstep(0, -6, d));
  }
  // El relieve entra poco a poco: en la misma orilla manda la forma de la costa
  const inland = smoothstep(0, 9, d);
  const relief = nearRelief(x, z) * inland - 0.6 * (1 - inland);
  if (kind === 'beach') return Math.max(lerp(-0.35, 2.5, smoothstep(-1, 13, d)) + fbm(x * 0.3, z * 0.3, 2) * 0.12, relief);
  if (kind === 'wall') return Math.max(lerp(-0.4, 1.7, smoothstep(0, 1.2, d)), relief);
  const rock = lerp(-0.5, 2.3, smoothstep(0, 5, d)) + fbm(x * 0.28, z * 0.28, 3) * 1.1 * (1 - smoothstep(6, 12, d));
  return Math.max(rock, relief);
}

export interface PathLine {
  spec: PathSpec;
  line: Vec2[];
  /** Cotas a intervalos regulares */
  levels: number[];
  length: number;
}

export class Heightfield {
  readonly cols: number;
  readonly rows: number;
  readonly heights: Float32Array;
  /** Alturas para la espuma del mar: el terreno más las rocas sueltas de la orilla */
  readonly shoreHeights: Float32Array;
  readonly cell: number;
  readonly paths: PathLine[];

  constructor(cell: number) {
    this.cell = cell;
    this.cols = Math.round((WORLD.maxX - WORLD.minX) / cell) + 1;
    this.rows = Math.round((WORLD.maxZ - WORLD.minZ) / cell) + 1;
    this.heights = new Float32Array(this.cols * this.rows);
    for (let j = 0; j < this.rows; j++)
      for (let i = 0; i < this.cols; i++) this.heights[j * this.cols + i] = baseHeight(this.x(i), this.z(j));
    this.paths = PATHS.map((spec) => this.pathLine(spec));
    for (const path of this.paths) this.flattenPath(path);
    for (const pad of PADS) this.level(area(pad.poly, pad.soft), pad.level, pad.soft);
    // El suelo de las casas, de la más baja a la más alta para que mande la de arriba en las medianeras
    for (const house of [...HOUSES].sort((a, b) => a.base - b.base)) this.level(area(house.plan, 0.9), house.base, 0.9);
    this.shoreHeights = this.heights.slice();
  }

  x(i: number) {
    return WORLD.minX + ((WORLD.maxX - WORLD.minX) * i) / (this.cols - 1);
  }

  z(j: number) {
    return WORLD.minZ + ((WORLD.maxZ - WORLD.minZ) * j) / (this.rows - 1);
  }

  private col(x: number) {
    return ((x - WORLD.minX) / (WORLD.maxX - WORLD.minX)) * (this.cols - 1);
  }

  private row(z: number) {
    return ((z - WORLD.minZ) / (WORLD.maxZ - WORLD.minZ)) * (this.rows - 1);
  }

  /** Recorre los vértices de un rectángulo */
  private each(a: Pick<Area, 'minX' | 'maxX' | 'minZ' | 'maxZ'>, visit: (k: number, x: number, z: number) => void) {
    const i0 = Math.max(0, Math.floor(this.col(a.minX)));
    const i1 = Math.min(this.cols - 1, Math.ceil(this.col(a.maxX)));
    const j0 = Math.max(0, Math.floor(this.row(a.minZ)));
    const j1 = Math.min(this.rows - 1, Math.ceil(this.row(a.maxZ)));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) visit(j * this.cols + i, this.x(i), this.z(j));
  }

  /** Altura interpolada en cualquier punto */
  sample(x: number, z: number) {
    const fi = clamp(this.col(x), 0, this.cols - 1.001);
    const fj = clamp(this.row(z), 0, this.rows - 1.001);
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const h = this.heights;
    const k = j * this.cols + i;
    return lerp(lerp(h[k], h[k + 1], fi - i), lerp(h[k + this.cols], h[k + this.cols + 1], fi - i), fj - j);
  }

  /** Pendiente (0 plano, 1 a 45 grados) */
  slope(x: number, z: number) {
    const e = this.cell;
    return Math.hypot(this.sample(x + e, z) - this.sample(x - e, z), this.sample(x, z + e) - this.sample(x, z - e)) / (2 * e);
  }

  /** Marca una roca en el mapa de la orilla, para que el mar rompa contra ella */
  splatRock(x: number, z: number, radius: number, top: number) {
    this.each({ minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius }, (k, vx, vz) => {
      const dist = Math.hypot(vx - x, vz - z) / radius;
      if (dist <= 1) this.shoreHeights[k] = Math.max(this.shoreHeights[k], top * Math.sqrt(1 - dist * dist));
    });
  }

  private level(a: Area, level: number, soft: number) {
    this.each(a, (k, x, z) => {
      const w = 1 - smoothstep(0, soft, polygonDistance(x, z, a.poly));
      if (w > 0) this.heights[k] = lerp(this.heights[k], level, w);
    });
  }

  private pathLine(spec: PathSpec): PathLine {
    const line = spec.points.map(toWorld);
    const length = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - line[i].x, p.z - line[i].z), 0);
    const steps = Math.max(2, Math.round(length / 2));
    const raw = Array.from({ length: steps + 1 }, (_, i) => {
      const p = pointAlong(line, (i / steps) * length);
      return Math.max(1.2, this.sample(p.x, p.z));
    });
    // Rasante suavizada: media de los vecinos
    const levels = raw.map((_, i) => {
      const near = raw.slice(Math.max(0, i - 3), i + 4);
      return near.reduce((a, b) => a + b, 0) / near.length;
    });
    return { spec, line, levels, length };
  }

  private flattenPath(path: PathLine) {
    const half = path.spec.width / 2;
    const reach = half + (path.spec.surface === 'asphalt' ? 4 : 1.6);
    const xs = path.line.map((p) => p.x);
    const zs = path.line.map((p) => p.z);
    this.each({ minX: Math.min(...xs) - reach, maxX: Math.max(...xs) + reach, minZ: Math.min(...zs) - reach, maxZ: Math.max(...zs) + reach }, (k, x, z) => {
      const hit = lineDistance(x, z, path.line);
      if (hit.dist < reach) this.heights[k] = lerp(this.heights[k], pathLevel(path, hit.along), 1 - smoothstep(half + 0.2, reach, hit.dist));
    });
  }
}

function pointAlong(line: Vec2[], along: number) {
  let rest = along;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (rest <= len || i === line.length - 2) {
      const t = clamp(rest / len, 0, 1);
      return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), dx: (b.x - a.x) / len, dz: (b.z - a.z) / len };
    }
    rest -= len;
  }
  return { ...line[0], dx: 1, dz: 0 };
}

function pathLevel(path: PathLine, along: number) {
  const t = clamp(along / path.length, 0, 1) * (path.levels.length - 1);
  const i = Math.min(path.levels.length - 2, Math.floor(t));
  return lerp(path.levels[i], path.levels[i + 1], t - i);
}

/* ---------- Mallas ---------- */

const C = (hex: string) => new THREE.Color(hex);

function gridIndex(cols: number, rows: number, skip: (i: number, j: number) => boolean = () => false) {
  const index: number[] = [];
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      if (skip(i, j)) continue;
      const a = j * cols + i;
      const c = a + cols;
      index.push(a, c, a + 1, a + 1, c, c + 1);
    }
  return new THREE.BufferAttribute(new Uint32Array(index), 1);
}

export function buildTerrain(field: Heightfield, textureSize: number) {
  const group = new THREE.Group();
  group.name = 'terreno';
  group.add(buildGround(field), buildSlabs(textureSize), buildPaths(field), buildBackdrop());
  return group;
}

function buildGround(field: Heightfield) {
  const { cols, rows } = field;
  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      positions.set([field.x(i), field.heights[k], field.z(j)], k * 3);
      uvs.set([field.x(i) / 5, field.z(j) / 5], k * 2);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(gridIndex(cols, rows));
  geometry.computeVertexNormals();
  geometry.setAttribute('color', new THREE.BufferAttribute(paintGround(field, geometry), 3));
  geometry.computeBoundingSphere();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, map: createGroundTexture(256), roughness: 0.96, metalness: 0 });
  breakTiling(material, 0.11, 1.45);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'suelo';
  return mesh;
}

/** Colores del suelo: callaos, lava, tierra ocre y matorral */
function paintGround(field: Heightfield, geometry: THREE.BufferGeometry) {
  const normals = geometry.getAttribute('normal');
  const colors = new Float32Array(field.cols * field.rows * 3);
  const c = {
    seabed: C(PALETTE.seabed), basalt: C(PALETTE.basalt), wet: C(PALETTE.basaltWet), sand: C(PALETTE.blackSand), pebble: C(PALETTE.pebble),
    earth: C(PALETTE.earth), light: C(PALETTE.earthLight), dark: C(PALETTE.earthDark), scrub: C(PALETTE.scrubGround), asphalt: C(PALETTE.asphalt), concrete: C(PALETTE.concrete),
  };
  const pads = PADS.map((pad) => ({ pad, a: area(pad.poly, pad.soft) }));
  const houses = HOUSES.map((h) => area(h.plan, 1.4));
  const parking = toWorld(PARKING.center);
  const col = new THREE.Color();
  for (let j = 0; j < field.rows; j++)
    for (let i = 0; i < field.cols; i++) {
      const k = j * field.cols + i;
      const x = field.x(i);
      const z = field.z(j);
      const h = field.heights[k];
      const steep = 1 - normals.getY(k);
      const n1 = fbm(x * 0.06, z * 0.06, 3);
      const n2 = fbm(x * 0.25, z * 0.25, 2);
      if (h < -0.4) {
        col.copy(c.seabed).lerp(c.wet, smoothstep(-6, -0.4, h) * 0.6);
      } else {
        const { d, kind } = shoreAt(x, z);
        col.copy(c.earth).lerp(c.light, smoothstep(0.1, 0.6, n1) * 0.7).lerp(c.dark, smoothstep(0.1, 0.6, -n1) * 0.6);
        col.lerp(c.scrub, smoothstep(0.05, 0.5, n2) * 0.5);
        col.lerp(c.basalt, smoothstep(0.22, 0.5, steep) * 0.6);
        // La orilla: arena negra abajo y callaos más claros arriba en las playas; lava en lo demás
        if (kind === 'beach') {
          const w = (1 - smoothstep(13, 17, d)) * (1 - smoothstep(3.6, 4.6, h));
          col.lerp(C(PALETTE.blackSand).lerp(c.pebble, smoothstep(0.7, 2, h + n2 * 0.5)), w);
        } else col.lerp(c.basalt, (1 - smoothstep(7, 12, d + n2 * 3)) * (1 - smoothstep(4, 6, h)));
        for (const { pad, a } of pads) {
          if (!inArea(a, x, z)) continue;
          const w = 1 - smoothstep(0, pad.soft, polygonDistance(x, z, a.poly));
          if (w > 0 && pad.surface !== 'earth') col.lerp(pad.surface === 'pebbles' ? c.sand : pad.surface === 'rock' ? c.basalt : c.concrete, w);
        }
        col.lerp(c.wet, (1 - smoothstep(-0.3, 0.8, h)) * 0.7);
        const r = Math.hypot(x - parking.x, z - parking.z);
        col.lerp(c.asphalt, 1 - smoothstep(PARKING.radius - 0.6, PARKING.radius + 0.6, r));
        // Oclusión falsa: el suelo se oscurece al pie de las casas
        let ao = 1;
        for (const a of houses) if (inArea(a, x, z)) ao = Math.min(ao, 0.6 + 0.4 * smoothstep(0, 1.4, polygonDistance(x, z, a.poly)));
        col.multiplyScalar(ao);
      }
      colors.set([col.r, col.g, col.b], k * 3);
    }
  return colors;
}

/** Las losas de hormigón de paseos y plazas, con su canto */
function buildSlabs(textureSize: number) {
  const group = new THREE.Group();
  const map = createConcreteTexture(textureSize);
  map.repeat.set(1 / 5, 1 / 5);
  const material = new THREE.MeshStandardMaterial({ color: PALETTE.concrete, map, roughness: 0.95 });
  for (const pad of PADS) {
    if (pad.surface !== 'concrete') continue;
    // Shape trabaja en XY: se dibuja con y = -z y se tumba
    const shape = new THREE.Shape(pad.poly.map(toWorld).map((p) => new THREE.Vector2(p.x, -p.z)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, pad.level - 1.53, 0);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Cintas de camino y carretera, apoyadas en la rasante */
function buildPaths(field: Heightfield) {
  const group = new THREE.Group();
  const colors = { concrete: PALETTE.path, dirt: PALETTE.earthLight, asphalt: PALETTE.asphalt };
  for (const path of field.paths) {
    const steps = Math.ceil(path.length / 1.2);
    const positions: number[] = [];
    for (let s = 0; s <= steps; s++) {
      const along = (s / steps) * path.length;
      const p = pointAlong(path.line, along);
      const half = path.spec.width / 2;
      for (const side of [-1, 1]) {
        const x = p.x - p.dz * half * side;
        const z = p.z + p.dx * half * side;
        // Nunca por debajo del suelo ya tallado
        positions.push(x, Math.max(pathLevel(path, along), field.sample(x, z)) + 0.07, z);
      }
    }
    const index: number[] = [];
    for (let s = 0; s < steps; s++) index.push(s * 2, s * 2 + 1, s * 2 + 2, s * 2 + 2, s * 2 + 1, s * 2 + 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: colors[path.spec.surface], roughness: 0.96, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    );
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Altura de las laderas del fondo, fuera del terreno de detalle */
function backdropHeight(x: number, z: number) {
  const out = Math.hypot(Math.max(WORLD.minX - x, x - WORLD.maxX, 0), Math.max(WORLD.minZ - z, z - WORLD.maxZ, 0));
  const h = lerp(nearRelief(x, z), farRelief(x, z), smoothstep(0, 220, out));
  // El mar queda por debajo del agua, sin asomar
  return h < 1.5 ? -14 : h + fbm(x * 0.012, z * 0.012, 4) * 9 * smoothstep(60, 500, out);
}

/** Altura del suelo en cualquier punto, dentro o fuera del terreno de detalle */
export function groundHeight(field: Heightfield, x: number, z: number) {
  const inside = x >= WORLD.minX && x <= WORLD.maxX && z >= WORLD.minZ && z <= WORLD.maxZ;
  return inside ? field.sample(x, z) : backdropHeight(x, z);
}

/** Las laderas del fondo, con un hueco donde va el terreno de detalle */
function buildBackdrop() {
  const axis = (min: number, max: number, from: number, to: number) => {
    const lines: number[] = [];
    for (let v = min, step = 18; v > from; v -= step, step *= 1.22) lines.unshift(v);
    for (let i = 1; i < 16; i++) lines.push(lerp(min, max, i / 16));
    for (let v = max, step = 18; v < to; v += step, step *= 1.22) lines.push(v);
    return lines;
  };
  const xs = axis(WORLD.minX, WORLD.maxX, -3100, 2900);
  const zs = axis(WORLD.minZ, WORLD.maxZ, -2900, 2900);
  const positions: number[] = [];
  const colors: number[] = [];
  const low = C(PALETTE.earth).lerp(C(PALETTE.scrubGround), 0.5);
  const high = C(PALETTE.ridge);
  const tmp = new THREE.Color();
  for (const z of zs)
    for (const x of xs) {
      const h = backdropHeight(x, z);
      positions.push(x, h, z);
      tmp.copy(low).lerp(high, smoothstep(0, 110, h + fbm(x * 0.006, z * 0.006, 3) * 90));
      // El suelo de cerca lleva una textura que lo oscurece: aquí se iguala a mano
      tmp.multiplyScalar(0.66);
      colors.push(tmp.r, tmp.g, tmp.b);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const inside = (v: number[], i: number, min: number, max: number) => v[i] >= min - 0.01 && v[i + 1] <= max + 0.01;
  geometry.setIndex(gridIndex(xs.length, zs.length, (i, j) => inside(xs, i, WORLD.minX, WORLD.maxX) && inside(zs, j, WORLD.minZ, WORLD.maxZ)));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mesh.name = 'laderas';
  return mesh;
}

/** ¿Hay algo construido a menos de `margin` metros? Para no plantar ni dejar rocas encima */
export function createOccupancy(field: Heightfield, margin: number) {
  const polys = [...HOUSES.map((h) => h.plan), ...CONTEXT.map((c) => c.plan), ...PADS.filter((p) => p.surface === 'concrete').map((p) => p.poly)].map((p) => area(p, margin));
  const parking = toWorld(PARKING.center);
  return (x: number, z: number) =>
    polys.some((a) => inArea(a, x, z) && polygonDistance(x, z, a.poly) < margin) ||
    field.paths.some((p) => lineDistance(x, z, p.line).dist < p.spec.width / 2 + margin) ||
    Math.hypot(x - parking.x, z - parking.z) < PARKING.radius + margin;
}
