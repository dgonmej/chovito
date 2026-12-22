/*
 * The terrain. The base is the real IGN relief (relief.ts); on top of it the shore (boulders, rock or wall), the
 * esplanades, the paths and the ground of each house are carved. The result is a height mesh used by the houses, the rocks, the
 * vegetation and the sea (to know where the foam breaks). It is cut into a block, with its edges exposed.
 */
import * as THREE from 'three';
import { clamp, fbm, lerp, smoothstep } from './noise.ts';
import {
  COAST, COAST_KIND, CONTEXT, HOUSES, insidePolygon, LAND, lineDistance, PADS, PARKING, PATHS, PAVING, polygonDistance, STAIRS, toWorld, WORLD,
  type PadSpec, type PathSpec, type StairSpec, type Vec2,
} from './layout.ts';
import { PALETTE } from './palette.ts';
import { NEAR_RELIEF, type Relief } from './relief.ts';
import { groundMaterial, lavaMaterial, wornMaterial } from './surface.ts';
import { createEarthTexture, createLavaTexture, createPebbleTexture, createWearTexture } from './textures.ts';

/** Smoothed reading of a stored relief */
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

/** Distance to the shore (positive on land) and its type at the nearest point */
export function shoreAt(x: number, z: number) {
  const hit = lineDistance(x, z, COAST);
  return { d: insidePolygon(x, z, LAND) ? hit.dist : -hit.dist, kind: COAST_KIND[hit.segment] };
}

/** Lava ridges: noise crests at two scales, centred on 0 */
const crags = (x: number, z: number) => 0.5 - Math.abs(fbm(x * 0.42 + 5, z * 0.42, 2)) * 1.8 + (0.35 - Math.abs(fbm(x * 1.1, z * 1.1 + 9, 2))) * 0.6;

/** Natural height, before esplanades, paths and houses */
function baseHeight(x: number, z: number) {
  const { d, kind } = shoreAt(x, z);
  if (d < 0) {
    // Seabed: drops fast next to the rock and more gently off the beaches
    const rocky = kind === 'beach' ? 0.25 : 1;
    const slope = kind === 'beach' ? 0.16 : kind === 'wall' ? 0.45 : 0.32;
    return Math.max(WORLD.bottom + 1.5, -0.35 + d * slope - Math.max(0, -d - 20) * 0.12 + fbm(x * 0.12, z * 0.12, 3) * 1.5 * rocky * smoothstep(0, -6, d));
  }
  // The relief comes in gradually: right at the shore the shape of the coast rules
  const inland = smoothstep(0, 9, d);
  const relief = nearRelief(x, z) * inland - 0.6 * (1 - inland);
  if (kind === 'beach') return Math.max(lerp(-0.35, 2.5, smoothstep(-1, 13, d)) + fbm(x * 0.3, z * 0.3, 2) * 0.12, relief);
  if (kind === 'wall') return Math.max(lerp(-0.4, 1.1, smoothstep(0, 1.2, d)), relief);
  const rock = lerp(-0.5, 2.3, smoothstep(0, 5, d)) + fbm(x * 0.28, z * 0.28, 3) * 1.1 * (1 - smoothstep(6, 12, d)) + crags(x, z) * 0.9 * smoothstep(0.4, 3, d) * (1 - smoothstep(6, 12, d));
  return Math.max(rock, relief);
}

export interface PathLine {
  spec: PathSpec;
  line: Vec2[];
  /** Heights at regular intervals */
  levels: number[];
  length: number;
}

export class Heightfield {
  readonly cols: number;
  readonly rows: number;
  readonly heights: Float32Array;
  /** Heights for the sea foam: the terrain plus the loose rocks on the shore */
  readonly shoreHeights: Float32Array;
  readonly cell: number;
  readonly paths: PathLine[];
  /** How much the built ground rules at each point (1 = hand-made ground, left untouched) */
  private readonly built: Float32Array;

  constructor(cell: number) {
    this.cell = cell;
    this.cols = Math.round((WORLD.maxX - WORLD.minX) / cell) + 1;
    this.rows = Math.round((WORLD.maxZ - WORLD.minZ) / cell) + 1;
    this.heights = new Float32Array(this.cols * this.rows);
    this.built = new Float32Array(this.heights.length);
    for (let j = 0; j < this.rows; j++)
      for (let i = 0; i < this.cols; i++) this.heights[j * this.cols + i] = baseHeight(this.x(i), this.z(j));
    this.paths = PATHS.map((spec) => this.pathLine(spec));
    for (const path of this.paths) this.flattenPath(path);
    for (const pad of PADS) {
      if (pad.rise) this.mound(pad, pad.rise);
      else this.level(area(pad.poly, pad.soft), pad.level, pad.soft);
    }
    // The ground of the houses, from lowest to highest so the upper one wins at the party walls
    for (const house of [...HOUSES].sort((a, b) => a.base - b.base)) this.level(area(house.plan, 0.45), house.base, 0.45);
    // The paths with their own grade run close to the houses: they are gone over again so the ground does not cover them
    for (const path of this.paths) if (path.spec.grade) this.flattenPath(path, 0.5);
    for (const stair of STAIRS) if (stair.carve) this.carve(stair);
    this.smoothSeabed();
    this.roughen();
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

  /** Walks the vertices of a rectangle */
  private each(a: Pick<Area, 'minX' | 'maxX' | 'minZ' | 'maxZ'>, visit: (k: number, x: number, z: number) => void) {
    const i0 = Math.max(0, Math.floor(this.col(a.minX)));
    const i1 = Math.min(this.cols - 1, Math.ceil(this.col(a.maxX)));
    const j0 = Math.max(0, Math.floor(this.row(a.minZ)));
    const j1 = Math.min(this.rows - 1, Math.ceil(this.row(a.maxZ)));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) visit(j * this.cols + i, this.x(i), this.z(j));
  }

  /** Interpolated height at any point */
  sample(x: number, z: number) {
    const fi = clamp(this.col(x), 0, this.cols - 1.001);
    const fj = clamp(this.row(z), 0, this.rows - 1.001);
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const h = this.heights;
    const k = j * this.cols + i;
    return lerp(lerp(h[k], h[k + 1], fi - i), lerp(h[k + this.cols], h[k + this.cols + 1], fi - i), fj - j);
  }

  /** Slope (0 flat, 1 at 45 degrees) */
  slope(x: number, z: number) {
    const e = this.cell;
    return Math.hypot(this.sample(x + e, z) - this.sample(x - e, z), this.sample(x, z + e) - this.sample(x, z - e)) / (2 * e);
  }

  /** Marks a rock in the shore map, so the sea breaks against it */
  splatRock(x: number, z: number, radius: number, top: number) {
    this.each({ minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius }, (k, vx, vz) => {
      const dist = Math.hypot(vx - x, vz - z) / radius;
      if (dist <= 1) this.shoreHeights[k] = Math.max(this.shoreHeights[k], top * Math.sqrt(1 - dist * dist));
    });
  }

  /** Smooths the seabed: the beach and rock stretches drop differently and would leave a straight step in the water */
  private smoothSeabed() {
    const h = this.heights;
    const reach = Math.round(2.2 / this.cell);
    const line = new Float32Array(Math.max(this.cols, this.rows));
    const blur = (start: number, step: number, count: number) => {
      for (let i = 0; i < count; i++) line[i] = h[start + i * step];
      let sum = 0;
      for (let i = -reach; i <= reach; i++) sum += line[clamp(i, 0, count - 1)];
      for (let i = 0; i < count; i++) {
        const k = start + i * step;
        h[k] = lerp(h[k], sum / (2 * reach + 1), smoothstep(-0.7, -1.6, h[k]));
        sum += line[Math.min(count - 1, i + reach + 1)] - line[Math.max(0, i - reach)];
      }
    };
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 0; j < this.rows; j++) blur(j * this.cols, 1, this.cols);
      for (let i = 0; i < this.cols; i++) blur(i, this.cols, this.rows);
    }
  }

  /** Breaks the smooth slopes into crags, without touching the shore or what is built */
  private roughen() {
    const smooth = this.heights.slice();
    for (let j = 1; j < this.rows - 1; j++)
      for (let i = 1; i < this.cols - 1; i++) {
        const k = j * this.cols + i;
        if (smooth[k] < 0.5) continue;
        const slope = Math.hypot(smooth[k + 1] - smooth[k - 1], smooth[k + this.cols] - smooth[k - this.cols]) / (2 * this.cell);
        const w = smoothstep(0.45, 1.1, slope) * (1 - smoothstep(0.25, 0.75, this.built[k])) * smoothstep(0.5, 1.6, smooth[k]);
        if (w > 0) this.heights[k] += crags(this.x(i) * 1.3, this.z(j) * 1.3) * 0.75 * w;
      }
  }

  /** Fills with earth in a ramp, never lowering what is already there */
  private mound(pad: PadSpec, rise: NonNullable<PadSpec['rise']>) {
    const a = area(pad.poly, pad.soft);
    const from = toWorld(rise.from);
    const to = toWorld(rise.to);
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    this.each(a, (k, x, z) => {
      const w = 1 - smoothstep(0, pad.soft, polygonDistance(x, z, a.poly));
      if (w <= 0) return;
      const t = clamp(((x - from.x) * dx + (z - from.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const level = lerp(pad.level, rise.level, t) + fbm(x * 0.5, z * 0.5, 2) * 0.15;
      this.heights[k] = lerp(this.heights[k], Math.max(this.heights[k], level), w);
      this.built[k] = Math.max(this.built[k], w);
    });
  }

  private level(a: Area, level: number, soft: number) {
    this.each(a, (k, x, z) => {
      const w = 1 - smoothstep(0, soft, polygonDistance(x, z, a.poly));
      if (w <= 0) return;
      this.heights[k] = lerp(this.heights[k], level, w);
      this.built[k] = Math.max(this.built[k], w);
    });
  }

  /** Digs the slope under a staircase, a little below the steps */
  private carve({ from, to, width, y0, y1 }: StairSpec) {
    const line = [toWorld(from), toWorld(to)];
    const length = Math.hypot(line[1].x - line[0].x, line[1].z - line[0].z);
    const reach = width / 2 + 0.6;
    const xs = line.map((p) => p.x);
    const zs = line.map((p) => p.z);
    this.each({ minX: Math.min(...xs) - reach, maxX: Math.max(...xs) + reach, minZ: Math.min(...zs) - reach, maxZ: Math.max(...zs) + reach }, (k, x, z) => {
      const hit = lineDistance(x, z, line);
      const w = 1 - smoothstep(width / 2 + 0.1, reach, hit.dist);
      const level = lerp(y0, y1, hit.along / length) - 0.3;
      if (w <= 0 || hit.along <= 0 || hit.along >= length) return;
      this.heights[k] = lerp(this.heights[k], Math.min(this.heights[k], level), w);
      this.built[k] = Math.max(this.built[k], w);
    });
  }

  private pathLine(spec: PathSpec): PathLine {
    const line = spec.points.map(toWorld);
    const length = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - line[i].x, p.z - line[i].z), 0);
    if (spec.grade) {
      // With the height of each point it is enough to spread it at short intervals
      const knots = line.slice(1).reduce((acc, p, i) => [...acc, acc[i] + Math.hypot(p.x - line[i].x, p.z - line[i].z)], [0]);
      const count = Math.max(2, Math.round(length / 0.25));
      const levels = Array.from({ length: count + 1 }, (_, n) => {
        const along = (n / count) * length;
        const i = Math.min(knots.length - 2, Math.max(0, knots.findIndex((k) => k > along) - 1 + (along >= length ? knots.length : 0)));
        return lerp(spec.grade![i], spec.grade![i + 1], clamp((along - knots[i]) / (knots[i + 1] - knots[i]), 0, 1));
      });
      return { spec, line, levels, length };
    }
    const steps = Math.max(2, Math.round(length / 2));
    const raw = Array.from({ length: steps + 1 }, (_, i) => {
      const p = pointAlong(line, (i / steps) * length);
      return Math.max(1.2, this.sample(p.x, p.z));
    });
    // Smoothed grade: average of the neighbours
    const levels = raw.map((_, i) => {
      const near = raw.slice(Math.max(0, i - 3), i + 4);
      return near.reduce((a, b) => a + b, 0) / near.length;
    });
    // The ends with a fixed height pull on the last few metres, so they do not end in a jump
    const [start, end] = spec.ends ?? [null, null];
    const pulls = [start === null ? 0 : start - levels[0], end === null ? 0 : end - levels[steps]];
    for (let i = 0; i <= steps; i++) {
      const along = (i / steps) * length;
      levels[i] += pulls[0] * (1 - smoothstep(0, 8, along)) + pulls[1] * (1 - smoothstep(0, 8, length - along));
    }
    return { spec, line, levels, length };
  }

  private flattenPath(path: PathLine, margin = path.spec.surface === 'asphalt' ? 4 : 1.6) {
    const half = path.spec.width / 2;
    const reach = half + margin;
    const xs = path.line.map((p) => p.x);
    const zs = path.line.map((p) => p.z);
    this.each({ minX: Math.min(...xs) - reach, maxX: Math.max(...xs) + reach, minZ: Math.min(...zs) - reach, maxZ: Math.max(...zs) + reach }, (k, x, z) => {
      const hit = lineDistance(x, z, path.line);
      if (hit.dist >= reach) return;
      const w = 1 - smoothstep(half + Math.min(0.2, margin / 3), reach, hit.dist);
      this.heights[k] = lerp(this.heights[k], pathLevel(path, hit.along), w);
      this.built[k] = Math.max(this.built[k], w);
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

/* ---------- Meshes ---------- */

const C = (hex: string) => new THREE.Color(hex);

function gridIndex(cols: number, rows: number) {
  const index: number[] = [];
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      const c = a + cols;
      index.push(a, c, a + 1, a + 1, c, c + 1);
    }
  return new THREE.BufferAttribute(new Uint32Array(index), 1);
}

export function buildTerrain(field: Heightfield, textureSize: number) {
  const group = new THREE.Group();
  group.name = 'terreno';
  const lava = createLavaTexture(textureSize);
  group.add(buildGround(field, lava, textureSize), buildSlabs(textureSize), buildPaths(field), buildSides(field, lava));
  return group;
}

/** Below this height the sea is opaque, also in the trough of the waves */
const HIDDEN_DEPTH = -3.4;

function buildGround(field: Heightfield, lava: THREE.Texture, textureSize: number) {
  const { cols, rows } = field;
  const positions = new Float32Array(cols * rows * 3);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      positions.set([field.x(i), field.heights[k], field.z(j)], k * 3);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(gridIndex(cols, rows));
  geometry.computeVertexNormals();
  // The bottom the water covers completely is not drawn: it is almost half the mesh and it is shaded like the rest
  const shown = geometry.index!.array;
  const visible: number[] = [];
  for (let i = 0; i < shown.length; i += 3)
    if (Math.max(positions[shown[i] * 3 + 1], positions[shown[i + 1] * 3 + 1], positions[shown[i + 2] * 3 + 1]) > HIDDEN_DEPTH) visible.push(shown[i], shown[i + 1], shown[i + 2]);
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(visible), 1));
  const { colors, mix } = paintGround(field, geometry);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aMix', new THREE.BufferAttribute(mix, 4, true));
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, groundMaterial(lava, createPebbleTexture(textureSize), createEarthTexture(textureSize)));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'suelo';
  return mesh;
}

/** Ground colours (boulders, lava, ochre earth and scrub) and which texture each point uses: lava, boulders, smooth and wet */
function paintGround(field: Heightfield, geometry: THREE.BufferGeometry) {
  const normals = geometry.getAttribute('normal');
  const colors = new Float32Array(field.cols * field.rows * 3);
  const c = {
    seabed: C(PALETTE.seabed), basalt: C(PALETTE.basalt), wet: C(PALETTE.basaltWet), sand: C(PALETTE.blackSand), pebble: C(PALETTE.pebble),
    earth: C(PALETTE.earth), light: C(PALETTE.earthLight), dark: C(PALETTE.earthDark), scrub: C(PALETTE.scrubGround), asphalt: C(PALETTE.asphalt), concrete: C(PALETTE.concrete),
  };
  const mix = new Uint8Array(field.cols * field.rows * 4);
  const pads = PADS.map((pad) => ({ pad, a: area(pad.poly, pad.soft) }));
  const houses = HOUSES.map((h) => area(h.plan, 1.4));
  const parking = toWorld(PARKING.center);
  const col = new THREE.Color();
  const tmp = new THREE.Color();
  for (let j = 0; j < field.rows; j++)
    for (let i = 0; i < field.cols; i++) {
      const k = j * field.cols + i;
      const x = field.x(i);
      const z = field.z(j);
      const h = field.heights[k];
      const steep = 1 - normals.getY(k);
      const n1 = fbm(x * 0.06, z * 0.06, 3);
      const n2 = fbm(x * 0.25, z * 0.25, 2);
      let rock = 0;
      let stones = 0;
      let hard = 0;
      const wet = 1 - smoothstep(-0.1, 0.7, h + n2 * 0.3);
      if (h < -0.4) {
        const { kind } = shoreAt(x, z);
        rock = kind === 'beach' ? 0 : 1;
        stones = 1 - rock;
        col.copy(c.seabed).lerp(c.wet, smoothstep(-6, -0.4, h) * 0.6);
      } else {
        const { d, kind } = shoreAt(x, z);
        col.copy(c.earth).lerp(c.light, smoothstep(0.1, 0.6, n1) * 0.55).lerp(c.dark, smoothstep(0, 0.45, -n1) * 0.8);
        col.lerp(c.scrub, smoothstep(0, 0.4, n2) * 0.6);
        const cliff = smoothstep(0.16, 0.36, steep + n2 * 0.05);
        rock = cliff;
        // Higher up, the stone on the slope is browner than that on the shore
        col.lerp(tmp.copy(c.basalt).lerp(c.dark, 0.5 * smoothstep(5, 12, h)), cliff * 0.85);
        // The shore: black sand at the bottom and lighter boulders higher up on the beaches; lava elsewhere
        if (kind === 'beach') {
          const w = (1 - smoothstep(13, 17, d)) * (1 - smoothstep(3.6, 4.6, h));
          stones = w;
          rock *= 1 - w;
          col.lerp(tmp.copy(c.sand).lerp(c.pebble, smoothstep(0.7, 2, h + n2 * 0.5)), w);
        } else {
          const w = (1 - smoothstep(7, 12, d + n2 * 3)) * (1 - smoothstep(4, 6, h));
          rock = Math.max(rock, w);
          col.lerp(c.basalt, w);
        }
        for (const { pad, a } of pads) {
          if (!inArea(a, x, z)) continue;
          const w = 1 - smoothstep(0, pad.soft, polygonDistance(x, z, a.poly));
          if (w <= 0 || pad.surface === 'earth') continue;
          if (pad.surface === 'concrete') {
            // The slab already provides the concrete: the ground is only tinted on flat parts, to fill up to the facades without leaving teeth where it drops
            const fill = smoothstep(0.4, 0.8, w) * (1 - smoothstep(0.06, 0.2, steep));
            hard = Math.max(hard, fill);
            rock *= 1 - fill;
            stones *= 1 - fill;
            col.lerp(c.concrete, fill);
            continue;
          }
          rock = lerp(rock, pad.surface === 'rock' ? 1 : 0, w);
          stones = lerp(stones, pad.surface === 'pebbles' ? 1 : 0, w);
          col.lerp(pad.surface === 'pebbles' ? c.sand : c.basalt, w);
        }
        col.lerp(c.wet, wet * 0.7);
        const r = Math.hypot(x - parking.x, z - parking.z);
        col.lerp(c.asphalt, 1 - smoothstep(PARKING.radius - 0.6, PARKING.radius + 0.6, r));
        // Fake occlusion: the ground darkens at the foot of the houses
        let ao = 1;
        for (const a of houses) if (inArea(a, x, z)) ao = Math.min(ao, 0.6 + 0.4 * smoothstep(0, 1.4, polygonDistance(x, z, a.poly)));
        col.multiplyScalar(ao);
      }
      colors.set([col.r, col.g, col.b], k * 3);
      mix.set([rock * 255, stones * 255, hard * 255, wet * 255], k * 4);
    }
  return { colors, mix };
}

/** What sticks out of the block is flattened against its edge */
function clampToBlock(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, clamp(p.getX(i), WORLD.minX, WORLD.maxX), p.getY(i), clamp(p.getZ(i), WORLD.minZ, WORLD.maxZ));
}

/** The concrete slabs of promenades and squares, with their edge */
function buildSlabs(textureSize: number) {
  const group = new THREE.Group();
  const material = wornMaterial(createWearTexture(textureSize), 'plain');
  material.vertexColors = false;
  material.color.set(PALETTE.concrete);
  for (const pad of PADS) {
    if (pad.surface !== 'concrete') continue;
    // Shape works in XY: it is drawn with y = -z and laid down
    const shape = new THREE.Shape(pad.poly.map(toWorld).map((p) => new THREE.Vector2(p.x, -p.z)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, pad.level - 1.53, 0);
    clampToBlock(geometry);
    geometry.setAttribute('aFoot', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count).fill(9), 1));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}

/** How far the edge of a path drops */
const SKIRT = 0.6;

/** Sections of a path, without its stepped stretches: one per long metre and a mitred one at each corner */
function ribbonRuns({ spec, line, length }: PathLine) {
  type Section = { x: number; z: number; nx: number; nz: number; along: number };
  const runs: Section[][] = [[]];
  const half = spec.width / 2;
  const legs = line.slice(1).map((b, i) => {
    const a = line[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    return { a, b, len, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len, stepped: !!spec.flights?.includes(i) };
  });
  // At each corner, the section goes on the bisector; `trim` is what the curve eats from the stretch
  const corners = line.map((p, i) => {
    const before = legs[i - 1];
    const after = legs[i];
    const single = !before || before.stepped ? after : !after || after.stepped ? before : null;
    if (single) return { ...p, nx: -single.dz, nz: single.dx, trim: 0 };
    const mx = before.dx + after.dx;
    const mz = before.dz + after.dz;
    const size = Math.hypot(mx, mz);
    const scale = Math.min(1.6, 2 / size);
    return { ...p, nx: (-mz / size) * scale, nz: (mx / size) * scale, trim: half * Math.sqrt(Math.max(0, 4 / (size * size) - 1)) };
  });
  let along = 0;
  legs.forEach((leg, i) => {
    if (leg.stepped) {
      runs.push([]);
      along += leg.len;
      return;
    }
    const run = runs[runs.length - 1];
    const from = corners[i];
    const to = corners[i + 1];
    if (!run.length) run.push({ ...from, along });
    const count = Math.ceil(leg.len / 1.2);
    for (let s = 1; s < count; s++) {
      const d = (s / count) * leg.len;
      if (d <= from.trim || d >= leg.len - to.trim) continue;
      run.push({ x: leg.a.x + leg.dx * d, z: leg.a.z + leg.dz * d, nx: -leg.dz, nz: leg.dx, along: along + d });
    }
    along += leg.len;
    run.push({ ...to, along: Math.min(along, length) });
  });
  return runs.filter((run) => run.length > 1);
}

/** Ribbons of path and road, resting on the grade */
function buildPaths(field: Heightfield) {
  const group = new THREE.Group();
  const colors = { concrete: PALETTE.concrete, dirt: PALETTE.earthLight, asphalt: PALETTE.asphalt };
  const wear = createWearTexture(256);
  const surface = (hex: string) => {
    const material = wornMaterial(wear, 'plain');
    Object.assign(material, { vertexColors: false, color: new THREE.Color(hex), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    return material;
  };
  const materials = { concrete: surface(colors.concrete), dirt: surface(colors.dirt), asphalt: surface(colors.asphalt) };
  for (const path of field.paths) {
    // Only what passes through the block
    if (!path.line.some((p) => p.x > WORLD.minX - 20 && p.x < WORLD.maxX + 20 && p.z > WORLD.minZ - 20 && p.z < WORLD.maxZ + 20)) continue;
    const positions: number[] = [];
    const index: number[] = [];
    for (const run of ribbonRuns(path)) {
      const first = positions.length / 3;
      // What falls entirely outside the block is not drawn: flattened against the edge, it would look like a line
      const reach = path.spec.width * 0.8;
      const outside = run.map(({ x, z }) => x < WORLD.minX - reach || x > WORLD.maxX + reach || z < WORLD.minZ - reach || z > WORLD.maxZ + reach);
      run.forEach(({ x: cx, z: cz, nx, nz, along }) => {
        const half = path.spec.width / 2;
        const edge = [-1, 1].map((side) => {
          const x = clamp(cx + nx * half * side, WORLD.minX, WORLD.maxX);
          const z = clamp(cz + nz * half * side, WORLD.minZ, WORLD.maxZ);
          // Never below the already carved ground, unless the path has its own grade
          const level = pathLevel(path, along);
          return { x, z, y: (path.spec.grade ? level : Math.max(level, field.sample(x, z))) + PAVING };
        });
        // The edge drops on both sides, so it does not float where the slope falls away
        const [a, b] = edge;
        positions.push(a.x, a.y - SKIRT, a.z, a.x, a.y, a.z, a.x, a.y, a.z, b.x, b.y, b.z, b.x, b.y, b.z, b.x, b.y - SKIRT, b.z);
      });
      for (let s = 0; s < run.length - 1; s++) {
        if (outside[s] || outside[s + 1]) continue;
        for (const strip of [0, 2, 4]) {
          const i = first + s * 6 + strip;
          index.push(i, i + 1, i + 6, i + 6, i + 1, i + 7);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aFoot', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3).fill(9), 1));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geometry,
      materials[path.spec.surface],
    );
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Ground height at any point; outside the block there is nothing */
export function groundHeight(field: Heightfield, x: number, z: number) {
  const inside = x >= WORLD.minX && x <= WORLD.maxX && z >= WORLD.minZ && z <= WORLD.maxZ;
  return inside ? field.sample(x, z) : -Infinity;
}

/** The edge of the block, in the direction in which the faces point outwards */
export function blockEdge(field: Heightfield) {
  const { cols, rows } = field;
  const out: { x: number; z: number; ground: number; nx: number; nz: number }[][] = [[], [], [], []];
  const at = (i: number, j: number, nx: number, nz: number) => ({ x: field.x(i), z: field.z(j), ground: field.heights[j * cols + i], nx, nz });
  for (let i = 0; i < cols; i++) {
    out[0].push(at(i, rows - 1, 0, 1));
    out[1].push(at(cols - 1 - i, 0, 0, -1));
  }
  for (let j = 0; j < rows; j++) {
    out[2].push(at(cols - 1, rows - 1 - j, 1, 0));
    out[3].push(at(0, j, -1, 0));
  }
  return out;
}

/** The edges of the block: the cut rock, from the ground to the base */
function buildSides(field: Heightfield, lava: THREE.Texture) {
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  for (const side of blockEdge(field)) {
    const first = positions.length / 3;
    for (const p of side) {
      positions.push(p.x, p.ground, p.z, p.x, WORLD.bottom, p.z);
      normals.push(p.nx, 0, p.nz, p.nx, 0, p.nz);
    }
    for (let i = 0; i < side.length - 1; i++) {
      const a = first + i * 2;
      index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  const material = lavaMaterial(lava, 9, 0.25);
  material.color.set(PALETTE.cut);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'cantos';
  return mesh;
}

/** Is there anything built less than `margin` metres away? So as not to plant or leave rocks on top */
export function createOccupancy(field: Heightfield, margin: number) {
  const polys = [...HOUSES.map((h) => h.plan), ...CONTEXT.map((c) => c.plan), ...PADS.filter((p) => p.surface === 'concrete').map((p) => p.poly)].map((p) => area(p, margin));
  const stairs = STAIRS.map((s) => ({ line: [toWorld(s.from), toWorld(s.to)], half: s.width / 2 }));
  const parking = toWorld(PARKING.center);
  return (x: number, z: number) =>
    polys.some((a) => inArea(a, x, z) && polygonDistance(x, z, a.poly) < margin) ||
    field.paths.some((p) => lineDistance(x, z, p.line).dist < p.spec.width / 2 + margin) ||
    stairs.some((s) => lineDistance(x, z, s.line).dist < s.half + margin) ||
    Math.hypot(x - parking.x, z - parking.z) < PARKING.radius + margin;
}
