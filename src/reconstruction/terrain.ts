/*
 * El terreno: fondo marino, la orilla (plataforma de lava, cala de callaos y acantilado), las terrazas donde se
 * asientan las casas y la ladera árida. Se calcula como una malla de alturas que luego usan las casas, las rocas,
 * la vegetación y el mar (para saber dónde rompe la espuma).
 */
import * as THREE from 'three';
import { clamp, fbm, lerp, smoothstep } from './noise.ts';
import { coastSmooth, coastZ, coastZones, HOUSES, PATHS, PROMENADES, ROAD, toWorld, coastAngle, WORLD } from './layout.ts';
import { PALETTE } from './palette.ts';
import { breakTiling, createGroundTexture } from './textures.ts';

/** Altura de la terraza donde se asientan las casas, según el tramo de costa */
export function terraceHeight(x: number) {
  const { platform, beach, cliff } = coastZones(x);
  return platform * 4.6 + beach * 4.4 + cliff * (6.6 + Math.max(0, x - 40) * 0.018);
}

/** Altura natural del terreno, antes de allanar casas y carretera */
export function baseHeight(x: number, z: number) {
  const d = coastZ(x) - z;
  const { platform, beach, cliff } = coastZones(x);
  const tH = terraceHeight(x);

  if (d < 0) {
    // Fondo marino: cae rápido junto a las rocas y más suave frente a la cala
    const drop = 0.32 + cliff * 0.25 + platform * 0.15;
    const rocky = fbm(x * 0.09, z * 0.09, 3) * 1.4 * (1 - beach * 0.7);
    return Math.max(-26, -0.6 + d * drop + rocky * smoothstep(0, -8, d));
  }

  // Plataforma de lava: baja y casi plana, con su borde irregular; detrás, el paseo y las casas
  const shelf = 1.3 + fbm(x * 0.12, z * 0.12, 3) * 0.35 + d * 0.015;
  const platformP = lerp(-0.5, shelf, smoothstep(0, 1.4, d)) + (tH - shelf) * smoothstep(21, 25.5, d);
  // Cala: callaos en pendiente suave hasta el muro del paseo
  const beachP = lerp(-0.5, 2.2, smoothstep(0, 13, d)) + (tH - 2.2) * smoothstep(12.5, 15.2, d);
  // Acantilado bajo de roca hasta la terraza
  const cliffP = lerp(-0.6, tH, smoothstep(0, 4.5, d)) + fbm(x * 0.2, z * 0.2, 2) * 0.9 * (1 - smoothstep(3, 5, d));

  let h = platform * platformP + beach * beachP + cliff * cliffP;

  // Ladera tierra adentro, cada vez más empinada
  const terraceEnd = platform * 52 + beach * 40 + cliff * 31;
  const s = d - terraceEnd;
  if (s > 0) {
    const rise = ((s * s) / (s + 8)) * 0.4;
    const hills = fbm(x * 0.012, z * 0.012, 4) * 14 + fbm(x * 0.05, z * 0.05, 3) * 2.4;
    const gullies = -Math.abs(fbm(x * 0.03 + 4, z * 0.008, 3)) * 5;
    h += rise + (hills + gullies) * smoothstep(0, 40, s);
  }
  return h;
}

/** Distancia de un punto a una polilínea, en el plano (x, d) */
function polylineDistance(px: number, pd: number, points: readonly [number, number][]) {
  let best = Infinity;
  let along = 0;
  let acc = 0;
  let bestAlong = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, ad] = points[i];
    const [bx, bd] = points[i + 1];
    const vx = bx - ax;
    const vd = bd - ad;
    const len2 = vx * vx + vd * vd;
    const t = clamp(((px - ax) * vx + (pd - ad) * vd) / len2, 0, 1);
    const dx = px - (ax + vx * t);
    const dd = pd - (ad + vd * t);
    const dist = Math.hypot(dx, dd);
    const len = Math.sqrt(len2);
    if (dist < best) {
      best = dist;
      bestAlong = acc + t * len;
    }
    acc += len;
  }
  along = bestAlong;
  return { dist: best, along, length: acc };
}

export class Heightfield {
  readonly cols: number;
  readonly rows: number;
  readonly heights: Float32Array;
  /** Alturas para la espuma del mar: el terreno más las rocas sueltas de la orilla */
  readonly shoreHeights: Float32Array;
  readonly cell: number;

  constructor(cell: number) {
    this.cell = cell;
    this.cols = Math.round((WORLD.maxX - WORLD.minX) / cell) + 1;
    this.rows = Math.round((WORLD.maxZ - WORLD.minZ) / cell) + 1;
    this.heights = new Float32Array(this.cols * this.rows);
    for (let j = 0; j < this.rows; j++)
      for (let i = 0; i < this.cols; i++) this.heights[j * this.cols + i] = baseHeight(this.x(i), this.z(j));
    this.flattenRoad();
    this.flattenHouses();
    this.shoreHeights = this.heights.slice();
  }

  x(i: number) {
    return WORLD.minX + i * this.cell;
  }

  z(j: number) {
    return WORLD.minZ + j * this.cell;
  }

  /** Altura interpolada en cualquier punto */
  sample(x: number, z: number) {
    const fi = clamp((x - WORLD.minX) / this.cell, 0, this.cols - 1.001);
    const fj = clamp((z - WORLD.minZ) / this.cell, 0, this.rows - 1.001);
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const tx = fi - i;
    const tz = fj - j;
    const h = this.heights;
    const a = h[j * this.cols + i];
    const b = h[j * this.cols + i + 1];
    const c = h[(j + 1) * this.cols + i];
    const d = h[(j + 1) * this.cols + i + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  }

  /** Pendiente (0 plano, 1 a 45 grados) */
  slope(x: number, z: number) {
    const e = this.cell;
    const dx = (this.sample(x + e, z) - this.sample(x - e, z)) / (2 * e);
    const dz = (this.sample(x, z + e) - this.sample(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  }

  /** Marca una roca en el mapa de la orilla, para que el mar rompa contra ella */
  splatRock(x: number, z: number, radius: number, top: number) {
    const r = Math.ceil(radius / this.cell);
    const ci = Math.round((x - WORLD.minX) / this.cell);
    const cj = Math.round((z - WORLD.minZ) / this.cell);
    for (let j = cj - r; j <= cj + r; j++)
      for (let i = ci - r; i <= ci + r; i++) {
        if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) continue;
        const dist = Math.hypot(this.x(i) - x, this.z(j) - z) / radius;
        if (dist > 1) continue;
        const k = j * this.cols + i;
        this.shoreHeights[k] = Math.max(this.shoreHeights[k], top * Math.sqrt(1 - dist * dist));
      }
  }

  private flattenRoad() {
    const pts = ROAD.points;
    // Altura de la carretera en cada punto de control, suavizada
    const levels = pts.map(([x, d]) => {
      const w = toWorld(x, d);
      return baseHeight(w.x, w.z);
    });
    const { length } = polylineDistance(pts[0][0], pts[0][1], pts);
    for (let j = 0; j < this.rows; j++)
      for (let i = 0; i < this.cols; i++) {
        const x = this.x(i);
        if (x < pts[0][0] - 20) continue;
        const d = coastSmooth(x) - this.z(j);
        const { dist, along } = polylineDistance(x, d, pts);
        const reach = ROAD.width / 2 + 6;
        if (dist > reach) continue;
        // Interpolar la altura a lo largo de la carretera
        const t = (along / length) * (pts.length - 1);
        const k = Math.min(pts.length - 2, Math.floor(t));
        const level = lerp(levels[k], levels[k + 1], t - k);
        const w = 1 - smoothstep(ROAD.width / 2, reach, dist);
        const idx = j * this.cols + i;
        this.heights[idx] = lerp(this.heights[idx], level, w);
      }
  }

  private flattenHouses() {
    for (const house of HOUSES) {
      const c = toWorld(house.x, house.d);
      const angle = coastAngle(house.x) + ((house.turn ?? 0) * Math.PI) / 180;
      const base = this.sample(c.x, c.z);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const margin = 2.5;
      const halfW = house.width / 2 + margin + 3;
      const halfD = house.depth / 2 + margin + 3;
      const reach = Math.hypot(halfW, halfD);
      const i0 = Math.floor((c.x - reach - WORLD.minX) / this.cell);
      const i1 = Math.ceil((c.x + reach - WORLD.minX) / this.cell);
      const j0 = Math.floor((c.z - reach - WORLD.minZ) / this.cell);
      const j1 = Math.ceil((c.z + reach - WORLD.minZ) / this.cell);
      for (let j = Math.max(0, j0); j <= Math.min(this.rows - 1, j1); j++)
        for (let i = Math.max(0, i0); i <= Math.min(this.cols - 1, i1); i++) {
          const dx = this.x(i) - c.x;
          const dz = this.z(j) - c.z;
          // A coordenadas de la casa (x a lo largo de la fachada, z hacia el mar)
          const lx = dx * cos - dz * sin;
          const lz = dx * sin + dz * cos;
          const ox = Math.max(0, Math.abs(lx) - house.width / 2);
          const oz = Math.max(0, Math.abs(lz) - house.depth / 2);
          const out = Math.hypot(ox, oz);
          const w = 1 - smoothstep(0.6, margin + 3, out);
          if (w <= 0) continue;
          const idx = j * this.cols + i;
          // Solo se rellena o se recorta hacia la base; delante del acantilado no se crea suelo en el aire
          const target = base - 0.05;
          this.heights[idx] = lerp(this.heights[idx], target, w * (this.heights[idx] < 0 ? 0 : 1));
        }
    }
  }
}

/* ---------- La malla ---------- */

const C = (hex: string) => new THREE.Color(hex);

export function buildTerrain(field: Heightfield) {
  const { cols, rows } = field;
  const count = cols * rows;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      positions[k * 3] = field.x(i);
      positions[k * 3 + 1] = field.heights[k];
      positions[k * 3 + 2] = field.z(j);
      uvs[k * 2] = field.x(i) / 9;
      uvs[k * 2 + 1] = field.z(j) / 9;
    }
  const index = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let n = 0;
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      index[n++] = a;
      index[n++] = c;
      index[n++] = b;
      index[n++] = b;
      index[n++] = c;
      index[n++] = d;
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  geometry.setAttribute('color', new THREE.BufferAttribute(paintTerrain(field, geometry), 3));
  geometry.computeBoundingSphere();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: createGroundTexture(256),
    roughness: 0.96,
    metalness: 0,
  });
  breakTiling(material, 0.11, 1.45);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'terreno';
  return mesh;
}

/** Colores del terreno: callaos, lava, hormigón del paseo, caminos, tierra ocre y matorral */
function paintTerrain(field: Heightfield, geometry: THREE.BufferGeometry) {
  const normals = geometry.getAttribute('normal');
  const colors = new Float32Array(field.cols * field.rows * 3);
  const c = {
    seabed: C(PALETTE.seabed),
    basalt: C(PALETTE.basalt),
    wet: C(PALETTE.basaltWet),
    shelf: C(PALETTE.lavaShelf),
    sand: C(PALETTE.blackSand),
    earth: C(PALETTE.earth),
    earthLight: C(PALETTE.earthLight),
    earthDark: C(PALETTE.earthDark),
    scrub: C(PALETTE.scrubGround),
    concrete: C(PALETTE.concrete),
    path: C(PALETTE.path),
    asphalt: C(PALETTE.asphalt),
  };
  const col = new THREE.Color();
  const tmp = new THREE.Color();

  for (let j = 0; j < field.rows; j++)
    for (let i = 0; i < field.cols; i++) {
      const k = j * field.cols + i;
      const x = field.x(i);
      const z = field.z(j);
      const h = field.heights[k];
      const d = coastZ(x) - z;
      const dp = coastSmooth(x) - z; // distancia en el plano, para caminos y paseos
      const steep = 1 - normals.getY(k);
      const { platform, beach } = coastZones(x);
      const n1 = fbm(x * 0.05, z * 0.05, 3);
      const n2 = fbm(x * 0.21, z * 0.21, 2);

      if (h < -0.4) {
        col.copy(c.seabed).lerp(c.wet, smoothstep(-6, -0.4, h) * 0.6);
      } else {
        // Ladera: tierra ocre con manchas más claras y más oscuras
        col.copy(c.earth).lerp(c.earthLight, smoothstep(0.1, 0.6, n1) * 0.7).lerp(c.earthDark, smoothstep(0.1, 0.6, -n1) * 0.6);
        col.lerp(c.scrub, smoothstep(0.15, 0.55, n2) * 0.45);
        // Roca a la vista donde el terreno es empinado
        col.lerp(c.basalt, smoothstep(0.25, 0.6, steep) * 0.75);

        // La orilla: callaos negros en la cala, lava en la plataforma y roca en el acantilado
        // Todo lo que queda por debajo de la terraza de las casas es orilla: lava, callaos o roca
        const tH = terraceHeight(x);
        const below = 1 - smoothstep(tH - 1.4, tH - 0.4, h);
        const shoreNear = 1 - smoothstep(26, 34, d);
        const coastal = Math.max(below * shoreNear, 1 - smoothstep(-0.2, 2.2, h));
        tmp.copy(c.basalt).lerp(c.shelf, platform).lerp(c.sand, beach);
        col.lerp(tmp, clamp(coastal, 0, 1));
        // Roca mojada junto al agua
        col.lerp(c.wet, (1 - smoothstep(-0.3, 0.9, h)) * 0.7);
      }

      // Paseo de hormigón delante de las casas
      for (const [x0, x1, d0, d1] of PROMENADES) {
        const inX = smoothstep(x0 - 4, x0 + 2, x) * (1 - smoothstep(x1 - 2, x1 + 4, x));
        const inD = smoothstep(d0 - 0.5, d0 + 0.5, dp) * (1 - smoothstep(d1 - 3, d1 + 3, dp));
        const flat = 1 - smoothstep(0.15, 0.35, steep);
        const w = inX * inD * flat * (0.75 + n2 * 0.25);
        if (w > 0) col.lerp(tmp.copy(c.concrete).multiplyScalar(0.9 + n1 * 0.15), clamp(w, 0, 1));
      }

      // Caminos y carretera
      for (const path of PATHS) {
        const { dist } = polylineDistance(x, dp, path.points);
        const w = 1 - smoothstep(path.width / 2 - 0.4, path.width / 2 + 0.6, dist);
        if (w > 0) col.lerp(path.surface === 'concrete' ? c.path : c.earthLight, w * 0.9);
      }
      if (x > ROAD.points[0][0] - 10) {
        const { dist } = polylineDistance(x, dp, ROAD.points);
        const w = 1 - smoothstep(ROAD.width / 2 - 0.5, ROAD.width / 2 + 0.5, dist);
        if (w > 0) col.lerp(c.asphalt, w);
        const curb = 1 - smoothstep(0, 0.6, Math.abs(dist - ROAD.width / 2 - 0.4));
        if (curb > 0) col.lerp(c.concrete, curb * 0.8);
      }

      colors[k * 3] = col.r;
      colors[k * 3 + 1] = col.g;
      colors[k * 3 + 2] = col.b;
    }

  // Oclusión ambiental falsa: el suelo se oscurece al pie de las casas
  for (const house of HOUSES) {
    const cw = toWorld(house.x, house.d);
    const angle = coastAngle(house.x) + ((house.turn ?? 0) * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const reach = Math.hypot(house.width, house.depth) / 2 + 3;
    for (let j = 0; j < field.rows; j++) {
      const z = field.z(j);
      if (Math.abs(z - cw.z) > reach) continue;
      for (let i = 0; i < field.cols; i++) {
        const x = field.x(i);
        if (Math.abs(x - cw.x) > reach) continue;
        const dx = x - cw.x;
        const dz = z - cw.z;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        const out = Math.hypot(Math.max(0, Math.abs(lx) - house.width / 2), Math.max(0, Math.abs(lz) - house.depth / 2));
        const ao = 0.55 + 0.45 * smoothstep(0, 2.2, out);
        const k = j * field.cols + i;
        colors[k * 3] *= ao;
        colors[k * 3 + 1] *= ao;
        colors[k * 3 + 2] *= ao;
      }
    }
  }
  return colors;
}

export { polylineDistance };
