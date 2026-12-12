/*
 * Las casas: volúmenes encalados de una a tres alturas, con anexos escalonados, azoteas con pretil (rojas, grises
 * o blancas) o tejado de teja, puertas y ventanas con carpintería de color, zócalos pintados, depósitos de agua y
 * casetas en la azotea, y los muros del paseo. Cada casa sale de su ficha en layout.ts y de una semilla propia, así
 * que no hay dos iguales. Todo se fusiona en pocas mallas (una por material) para dibujarlo deprisa.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { coastAngle, HOUSES, toWorld, WALLS, type HouseSpec } from './layout.ts';
import { createRandom, smoothstep, type Random } from './noise.ts';
import { PALETTE } from './palette.ts';
import type { Heightfield } from './terrain.ts';
import { applyWorldUVs, breakTiling, createConcreteTexture, createTileTexture, createWhitewashTexture } from './textures.ts';

type Bucket = 'wall' | 'concrete' | 'roofFlat' | 'tile' | 'glass' | 'trim' | 'metal';

const FLOOR = 2.9;

class Builder {
  readonly parts: Record<Bucket, THREE.BufferGeometry[]> = {
    wall: [], concrete: [], roofFlat: [], tile: [], glass: [], trim: [], metal: [],
  };

  /**
   * Añade una caja en coordenadas locales de la casa (x a lo largo de la fachada, z hacia el mar, y desde el suelo).
   * groundY sirve para oscurecer el pie de los muros (oclusión ambiental).
   */
  box(bucket: Bucket, frame: THREE.Matrix4, size: [number, number, number], at: [number, number, number], color: THREE.Color, groundY = -Infinity) {
    const g = new THREE.BoxGeometry(size[0], size[1], size[2]).toNonIndexed();
    g.translate(at[0], at[1] + size[1] / 2, at[2]);
    g.applyMatrix4(frame);
    this.paint(g, color, groundY);
    this.parts[bucket].push(g);
  }

  cylinder(bucket: Bucket, frame: THREE.Matrix4, radius: number, height: number, at: [number, number, number], color: THREE.Color) {
    const g = new THREE.CylinderGeometry(radius, radius, height, 10).toNonIndexed();
    g.translate(at[0], at[1] + height / 2, at[2]);
    g.applyMatrix4(frame);
    this.paint(g, color);
    this.parts[bucket].push(g);
  }

  add(bucket: Bucket, geometry: THREE.BufferGeometry, color: THREE.Color) {
    this.paint(geometry, color);
    this.parts[bucket].push(geometry);
  }

  private paint(g: THREE.BufferGeometry, color: THREE.Color, groundY = -Infinity) {
    const pos = g.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const ao = groundY === -Infinity ? 1 : 0.6 + 0.4 * smoothstep(0, 1.8, pos.getY(i) - groundY);
      colors[i * 3] = color.r * ao;
      colors[i * 3 + 1] = color.g * ao;
      colors[i * 3 + 2] = color.b * ao;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
}

/** Tejado a dos aguas con alero, UV en metros (hileras de teja paralelas al alero) */
function gableRoof(width: number, depth: number, rise: number, overhang: number) {
  const w = width / 2 + overhang;
  const d = depth / 2 + overhang;
  const y0 = -overhang * (rise / (depth / 2));
  const slopeLen = Math.hypot(d, rise - y0);
  // Dos faldones (hacia +z y hacia -z) y los dos piñones
  const quads: number[][] = [
    [-w, y0, d, w, y0, d, w, rise, 0, -w, rise, 0],
    [w, y0, -d, -w, y0, -d, -w, rise, 0, w, rise, 0],
  ];
  const pos: number[] = [];
  const uv: number[] = [];
  for (const q of quads) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz] = q;
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
    uv.push(0, 0, (2 * w) / 2.2, 0, (2 * w) / 2.2, slopeLen / 2.2, 0, 0, (2 * w) / 2.2, slopeLen / 2.2, 0, slopeLen / 2.2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  // Piñones (los triángulos de pared, encalados)
  const gable = new THREE.BufferGeometry();
  const hw = width / 2;
  const hd = depth / 2;
  gable.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([hw, 0, hd, hw, 0, -hd, hw, rise - 0.05, 0, -hw, 0, -hd, -hw, 0, hd, -hw, rise - 0.05, 0], 3),
  );
  gable.computeVertexNormals();
  return { roof: g, gable };
}

const color = (hex: string) => new THREE.Color(hex);

/** Puertas y ventanas en una fachada. side: 1 delante (al mar), -1 detrás, 0 en los costados */
function openings(b: Builder, frame: THREE.Matrix4, rnd: Random, w: number, d: number, floors: number, face: 'front' | 'back' | 'left' | 'right', trimColor: THREE.Color, doorColor: THREE.Color) {
  const along = face === 'front' || face === 'back' ? w : d;
  const slots = Math.max(1, Math.floor(along / 3.1));
  const density = face === 'front' ? 1 : face === 'back' ? 0.5 : 0.35;
  const doorSlot = face === 'front' ? Math.floor(rnd.next() * slots) : -1;
  for (let f = 0; f < floors; f++)
    for (let s = 0; s < slots; s++) {
      if (!(f === 0 && s === doorSlot) && !rnd.chance(density)) continue;
      const t = (s + 0.5) / slots - 0.5;
      const isDoor = f === 0 && s === doorSlot;
      const ow = isDoor ? 1.05 : rnd.range(0.9, 1.4);
      const oh = isDoor ? 2.15 : rnd.range(1.0, 1.35);
      const y = f * FLOOR + (isDoor ? 0.02 : 1.0);
      const depth = 0.08;
      // Posición sobre la cara correspondiente
      let at: [number, number, number];
      let size: [number, number, number];
      let frameSize: [number, number, number];
      if (face === 'front' || face === 'back') {
        const z = (face === 'front' ? 1 : -1) * (d / 2 + depth / 2 - 0.02);
        at = [t * along, y, z];
        size = [ow, oh, depth];
        frameSize = [ow + 0.24, oh + 0.2, depth * 0.6];
      } else {
        const x = (face === 'right' ? 1 : -1) * (w / 2 + depth / 2 - 0.02);
        at = [x, y, t * along];
        size = [depth, oh, ow];
        frameSize = [depth * 0.6, oh + 0.2, ow + 0.24];
      }
      // Marco de color y el hueco (puerta de madera pintada o cristal oscuro)
      b.box('trim', frame, frameSize, [at[0], at[1] - 0.1, at[2]], trimColor);
      b.box(isDoor ? 'trim' : 'glass', frame, size, at, isDoor ? doorColor : color(PALETTE.glass));
    }
}

function buildHouse(b: Builder, house: HouseSpec, index: number, field: Heightfield) {
  const rnd = createRandom(1000 + index * 97);
  const c = toWorld(house.x, house.d);
  const angle = coastAngle(house.x) + ((house.turn ?? 0) * Math.PI) / 180;
  const ground = field.sample(c.x, c.z) - 0.05;
  const frame = new THREE.Matrix4().compose(
    new THREE.Vector3(c.x, ground, c.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle),
    new THREE.Vector3(1, 1, 1),
  );

  const wallColor = color(PALETTE.wall[house.tint ?? 'white']).multiplyScalar(rnd.range(0.96, 1.02));
  const trimColor = color(rnd.pick(PALETTE.door));
  const doorColor = rnd.chance(0.6) ? trimColor : color(rnd.pick(PALETTE.door));
  const plinthColor = color(rnd.pick(PALETTE.plinth));
  const { width: w, depth: d, floors } = house;
  const h = floors * FLOOR + 0.2;

  // Cuerpo principal y zócalo pintado (sube un poco más en las casas viejas)
  b.box('wall', frame, [w, h, d], [0, -0.4, 0], wallColor, -0.4);
  const plinthH = rnd.range(0.5, 0.9);
  b.box('trim', frame, [w + 0.08, plinthH + 0.4, d + 0.08], [0, -0.4, 0], plinthColor);

  for (const face of ['front', 'back', 'left', 'right'] as const) openings(b, frame, rnd, w, d, floors, face, trimColor, doorColor);

  // Cubierta
  if (house.roof === 'tile') {
    const { roof, gable } = gableRoof(w, d, Math.min(2.2, d * 0.22), 0.35);
    roof.translate(0, h - 0.4, 0);
    roof.applyMatrix4(frame);
    b.add('tile', roof, color(PALETTE.roofTile).multiplyScalar(rnd.range(0.9, 1.05)));
    gable.translate(0, h - 0.4, 0);
    gable.applyMatrix4(frame);
    b.add('wall', gable, wallColor);
  } else {
    flatRoof(b, frame, rnd, w, d, h - 0.4, house.roof, wallColor);
  }

  // Anexo escalonado a un lado o detrás, para que la silueta no sea un cubo
  if (!house.modern && rnd.chance(0.7)) {
    const side = rnd.chance(0.5) ? 1 : -1;
    const behind = rnd.chance(0.45);
    const af = Math.max(1, floors + (rnd.chance(0.5) ? -1 : 1) * (floors > 1 ? 1 : rnd.chance(0.5) ? 1 : 0));
    const aw = behind ? w * rnd.range(0.45, 0.7) : rnd.range(3.5, 5.5);
    const ad = behind ? rnd.range(3.5, 5) : d * rnd.range(0.6, 0.9);
    const ax = behind ? side * (w - aw) * 0.3 : side * (w / 2 + aw / 2 - 0.05);
    const az = behind ? -(d / 2 + ad / 2 - 0.05) : -(d - ad) / 2 + (rnd.chance(0.5) ? 0 : -0.4);
    const ah = af * FLOOR + 0.2;
    const annexFrame = frame.clone().multiply(new THREE.Matrix4().makeTranslation(ax, 0, az));
    b.box('wall', annexFrame, [aw, ah, ad], [0, -0.4, 0], wallColor.clone().multiplyScalar(0.985), -0.4);
    b.box('trim', annexFrame, [aw + 0.08, plinthH + 0.4, ad + 0.08], [0, -0.4, 0], plinthColor);
    openings(b, annexFrame, rnd, aw, ad, af, behind ? 'back' : side > 0 ? 'right' : 'left', trimColor, doorColor);
    if (!behind) openings(b, annexFrame, rnd, aw, ad, af, 'front', trimColor, doorColor);
    flatRoof(b, annexFrame, rnd, aw, ad, ah - 0.4, rnd.chance(0.6) ? 'red' : 'grey', wallColor);
  }

  // Balcón o terraza volada en la planta alta, con antepecho de obra
  if (floors > 1 && rnd.chance(0.55)) {
    const bw = Math.min(w - 1, rnd.range(3, 6));
    const bx = rnd.range(-(w - bw) / 2, (w - bw) / 2);
    const by = FLOOR - 0.25;
    b.box('concrete', frame, [bw, 0.18, 1.3], [bx, by, d / 2 + 0.65], color(PALETTE.concrete));
    b.box('wall', frame, [bw, 1.0, 0.14], [bx, by + 0.18, d / 2 + 1.23], wallColor, -Infinity);
    b.box('wall', frame, [0.14, 1.0, 1.3], [bx - bw / 2 + 0.07, by + 0.18, d / 2 + 0.65], wallColor);
    b.box('wall', frame, [0.14, 1.0, 1.3], [bx + bw / 2 - 0.07, by + 0.18, d / 2 + 0.65], wallColor);
  }

  // Escalera exterior de obra en algunas casas de dos alturas
  if (floors > 1 && rnd.chance(0.35)) {
    const side = rnd.chance(0.5) ? 1 : -1;
    const steps = 9;
    for (let s = 0; s < steps; s++)
      b.box('wall', frame, [0.95, (s + 1) * (FLOOR / steps), 0.32], [side * (w / 2 + 0.5), -0.4, d / 2 - 0.4 - s * 0.32], wallColor, -0.4);
  }
}

function flatRoof(b: Builder, frame: THREE.Matrix4, rnd: Random, w: number, d: number, top: number, kind: HouseSpec['roof'], wallColor: THREE.Color) {
  const surface = kind === 'red' ? PALETTE.roofRed : kind === 'white' ? PALETTE.roofWhite : PALETTE.roofGrey;
  b.box('roofFlat', frame, [w - 0.2, 0.22, d - 0.2], [0, top, 0], color(surface).multiplyScalar(rnd.range(0.88, 1.05)));
  // Pretil encalado alrededor de la azotea
  const ph = rnd.range(0.35, 0.65);
  const t = 0.16;
  b.box('wall', frame, [w, ph + 0.2, t], [0, top, d / 2 - t / 2], wallColor);
  b.box('wall', frame, [w, ph + 0.2, t], [0, top, -d / 2 + t / 2], wallColor);
  b.box('wall', frame, [t, ph + 0.2, d], [w / 2 - t / 2, top, 0], wallColor);
  b.box('wall', frame, [t, ph + 0.2, d], [-w / 2 + t / 2, top, 0], wallColor);
  // Depósito de agua negro y, a veces, la caseta de la escalera
  if (rnd.chance(0.55)) b.cylinder('metal', frame, rnd.range(0.45, 0.65), rnd.range(0.9, 1.3), [rnd.range(-w / 3, w / 3), top + 0.2, rnd.range(-d / 3, 0)], color(PALETTE.metal));
  if (rnd.chance(0.3) && w > 7) {
    const cx = rnd.range(-w / 4, w / 4);
    b.box('wall', frame, [2.2, 2.3, 2.4], [cx, top + 0.1, -d / 2 + 1.5], wallColor, top + 0.1);
    b.box('roofFlat', frame, [2.4, 0.15, 2.6], [cx, top + 2.4, -d / 2 + 1.5], color(PALETTE.roofGrey));
  }
}

/** Muros del paseo y de contención, siguiendo una polilínea del plano */
function buildWalls(b: Builder, field: Heightfield) {
  for (const wall of WALLS) {
    const c = color(wall.finish === 'white' ? PALETTE.wall.white : PALETTE.concrete);
    for (let i = 0; i < wall.points.length - 1; i++) {
      const a = toWorld(...wall.points[i]);
      const z = toWorld(...wall.points[i + 1]);
      const len = Math.hypot(z.x - a.x, z.z - a.z);
      const pieces = Math.ceil(len / 2.5);
      for (let p = 0; p < pieces; p++) {
        const t0 = p / pieces;
        const t1 = (p + 1) / pieces;
        const x0 = a.x + (z.x - a.x) * t0;
        const z0 = a.z + (z.z - a.z) * t0;
        const x1 = a.x + (z.x - a.x) * t1;
        const z1 = a.z + (z.z - a.z) * t1;
        const mx = (x0 + x1) / 2;
        const mz = (z0 + z1) / 2;
        const ground = Math.min(field.sample(x0, z0), field.sample(x1, z1), field.sample(mx, mz));
        const top = Math.max(field.sample(x0, z0), field.sample(x1, z1), field.sample(mx, mz)) + wall.height;
        const frame = new THREE.Matrix4().compose(
          new THREE.Vector3(mx, ground - 0.3, mz),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(z1 - z0, x1 - x0)),
          new THREE.Vector3(1, 1, 1),
        );
        b.box(wall.finish === 'white' ? 'wall' : 'concrete', frame, [len / pieces + 0.05, top - ground + 0.3, wall.thickness], [0, 0, 0], c, 0.3);
      }
    }
  }
}

export function buildHouses(field: Heightfield, textureSize: number) {
  const b = new Builder();
  HOUSES.forEach((house, i) => buildHouse(b, house, i, field));
  buildWalls(b, field);

  const whitewash = createWhitewashTexture(textureSize);
  const concrete = createConcreteTexture(textureSize);
  const tile = createTileTexture(textureSize / 2);

  const materials: Record<Bucket, THREE.MeshStandardMaterial> = {
    wall: new THREE.MeshStandardMaterial({ vertexColors: true, map: whitewash, roughness: 0.9 }),
    concrete: new THREE.MeshStandardMaterial({ vertexColors: true, map: concrete, roughness: 0.95 }),
    roofFlat: new THREE.MeshStandardMaterial({ vertexColors: true, map: concrete, roughness: 0.9 }),
    tile: new THREE.MeshStandardMaterial({ vertexColors: true, map: tile, roughness: 0.8 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1 }),
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, map: whitewash, roughness: 0.7 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }),
  };
  breakTiling(materials.wall, 0.173, 1.18);
  breakTiling(materials.concrete, 0.173, 1.35);
  materials.tile.side = THREE.DoubleSide;

  const group = new THREE.Group();
  group.name = 'casas';
  for (const key of Object.keys(b.parts) as Bucket[]) {
    const parts = b.parts[key];
    if (!parts.length) continue;
    // Todas las piezas con los mismos atributos antes de fusionar
    for (const g of parts) {
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      if (key !== 'tile') g.deleteAttribute('uv');
    }
    const merged = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    if (!merged) continue;
    if (key !== 'tile') applyWorldUVs(merged, key === 'wall' || key === 'trim' ? 6 : 4);
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, materials[key]);
    mesh.castShadow = key !== 'glass';
    mesh.receiveShadow = true;
    mesh.name = `casas-${key}`;
    group.add(mesh);
  }
  return group;
}
