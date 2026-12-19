/*
 * Las casas: cada una se levanta sobre su contorno del calco (layout.ts), con la cota de suelo y azotea que le toca.
 * Muros encalados, azoteas pintadas con pretil, tejados de teja y chapa, puertas y ventanas verdes donde la pared queda
 * a la vista, porches, balcones y celosías. También los muros, las escaleras, las barcas y demás detalles, y los
 * edificios del entorno en volumen. Todo se fusiona en pocas mallas (una por material) para dibujarlo deprisa.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BOATS, BUTTRESSES, CLOTHESLINES, CONTEXT, GARLANDS, HOUSES, insidePolygon, POLES, SEAWARD, STAIRS, TANKS, toWorld, WALLS,
  type HouseSpec, type RoofKind, type Tint, type Vec2,
} from './layout.ts';
import { createRandom, smoothstep, type Random } from './noise.ts';
import { PALETTE } from './palette.ts';
import type { Heightfield } from './terrain.ts';
import { applyWorldUVs, breakTiling, createConcreteTexture, createTileTexture, createWhitewashTexture } from './textures.ts';

type Bucket = 'wall' | 'concrete' | 'roofFlat' | 'tile' | 'glass' | 'trim' | 'metal' | 'cloth';

const FLOOR = 2.8;
const UP = new THREE.Vector3(0, 1, 0);
const color = (hex: string) => new THREE.Color(hex);

class Builder {
  readonly parts: Record<Bucket, THREE.BufferGeometry[]> = { wall: [], concrete: [], roofFlat: [], tile: [], glass: [], trim: [], metal: [], cloth: [] };

  /** Caja apoyada en y, centrada en x y z. footY oscurece el pie de los muros (oclusión ambiental) */
  box(bucket: Bucket, frame: THREE.Matrix4, size: [number, number, number], at: [number, number, number], tint: THREE.Color, footY?: number) {
    const g = new THREE.BoxGeometry(...size).toNonIndexed();
    g.translate(at[0], at[1] + size[1] / 2, at[2]);
    g.applyMatrix4(frame);
    this.add(bucket, g, tint, footY);
  }

  cylinder(bucket: Bucket, frame: THREE.Matrix4, radius: number, height: number, at: [number, number, number], tint: THREE.Color, sides = 10) {
    const g = new THREE.CylinderGeometry(radius, radius, height, sides).toNonIndexed();
    g.translate(at[0], at[1] + height / 2, at[2]);
    g.applyMatrix4(frame);
    this.add(bucket, g, tint);
  }

  /** Triángulos sueltos en coordenadas del mundo */
  triangles(bucket: Bucket, positions: number[], tint: THREE.Color, footY?: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    this.add(bucket, g, tint, footY);
  }

  add(bucket: Bucket, g: THREE.BufferGeometry, tint: THREE.Color, footY?: number) {
    const pos = g.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const ao = footY === undefined ? 1 : 0.66 + 0.34 * smoothstep(0, 1.6, pos.getY(i) - footY);
      colors.set([tint.r * ao, tint.g * ao, tint.b * ao], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts[bucket].push(g);
  }
}

/* ---------- Contornos ---------- */

interface Edge {
  a: Vec2;
  b: Vec2;
  length: number;
  /** Hacia fuera */
  nx: number;
  nz: number;
  /** Ejes de la fachada: x a lo largo, z hacia fuera, y desde el nivel del mar */
  frame: THREE.Matrix4;
}

/** Contorno en metros, siempre en el mismo sentido para que las normales miren hacia fuera */
function outline(plan: HouseSpec['plan']) {
  const poly = plan.map(toWorld);
  const signed = poly.reduce((sum, p, i) => {
    const q = poly[(i + 1) % poly.length];
    return sum + p.x * q.z - q.x * p.z;
  }, 0);
  return signed > 0 ? poly.reverse() : poly;
}

function segmentFrame(a: Vec2, b: Vec2, y = 0) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3((a.x + b.x) / 2, y, (a.z + b.z) / 2),
    new THREE.Quaternion().setFromAxisAngle(UP, -Math.atan2(b.z - a.z, b.x - a.x)),
    new THREE.Vector3(1, 1, 1),
  );
}

function edges(poly: Vec2[]): Edge[] {
  return poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return { a, b, length, nx: -(b.z - a.z) / length, nz: (b.x - a.x) / length, frame: segmentFrame(a, b) };
  });
}

const seawardness = (e: Edge) => e.nx * SEAWARD.x + e.nz * SEAWARD.z;

/** Altura del tejado en un punto: plana, o en caída hacia el mar */
function roofPlane(poly: Vec2[], top: number, fall: number) {
  const along = poly.map((p) => p.x * SEAWARD.x + p.z * SEAWARD.z);
  const min = Math.min(...along);
  const span = Math.max(...along) - min || 1;
  return (p: Vec2) => top - fall * ((p.x * SEAWARD.x + p.z * SEAWARD.z - min) / span);
}

function roofCap(poly: Vec2[], y: (p: Vec2) => number, lift = 0) {
  const faces = THREE.ShapeUtils.triangulateShape(poly.map((p) => new THREE.Vector2(p.x, p.z)), []);
  const out: number[] = [];
  for (const face of faces) {
    const [p, q, r] = face.map((i) => poly[i]);
    const upward = (q.z - p.z) * (r.x - p.x) - (q.x - p.x) * (r.z - p.z) > 0;
    for (const v of upward ? [p, q, r] : [p, r, q]) out.push(v.x, y(v) + lift, v.z);
  }
  return out;
}

function wallBand(poly: Vec2[], from: number | ((p: Vec2) => number), y: (p: Vec2) => number) {
  const bottom = typeof from === 'number' ? () => from : from;
  const out: number[] = [];
  for (const { a, b } of edges(poly)) {
    const ya = y(a);
    const yb = y(b);
    out.push(a.x, bottom(a), a.z, b.x, bottom(b), b.z, b.x, yb, b.z, a.x, bottom(a), a.z, b.x, yb, b.z, a.x, ya, a.z);
  }
  return out;
}

/** Agranda un contorno (para aleros y zócalos) */
function grow(poly: Vec2[], by: number): Vec2[] {
  const es = edges(poly);
  return poly.map((p, i) => {
    const e = es[i];
    const f = es[(i + es.length - 1) % es.length];
    const k = by / Math.max(0.35, 1 + e.nx * f.nx + e.nz * f.nz);
    return { x: p.x + (e.nx + f.nx) * k, z: p.z + (e.nz + f.nz) * k };
  });
}

/* ---------- Una casa ---------- */

const ROOF: Record<RoofKind, string> = {
  red: PALETTE.roofRed, green: PALETTE.roofGreen, grey: PALETTE.roofGrey, white: PALETTE.roofWhite, tile: PALETTE.roofTile, tin: PALETTE.roofTin,
};

const OUTLINES = HOUSES.map((h) => outline(h.plan));

/** Hasta qué altura tapan la pared las casas vecinas y el terreno, en un punto junto a ella */
function coveredUpTo(field: Heightfield, x: number, z: number, self: number) {
  let top = field.sample(x, z);
  HOUSES.forEach((h, i) => {
    if (i !== self && h.top > top && insidePolygon(x, z, OUTLINES[i])) top = h.top;
  });
  return top;
}

function opening(b: Builder, e: Edge, x: number, y: number, w: number, h: number, kind: 'door' | 'window' | 'shutter', trim: THREE.Color) {
  b.box('trim', e.frame, [w + 0.16, h + 0.14, 0.07], [x, y - 0.06, 0.02], trim);
  if (kind === 'window') {
    b.box('glass', e.frame, [w, h, 0.06], [x, y, 0.05], color(PALETTE.glass));
    b.box('trim', e.frame, [0.06, h, 0.04], [x, y, 0.08], trim);
    b.box('trim', e.frame, [w, 0.05, 0.04], [x, y + h * 0.5, 0.08], trim);
  } else {
    // Puerta o contraventana de madera, con sus tablas
    const boards = Math.max(2, Math.round(w / 0.3));
    for (let i = 0; i < boards; i++)
      b.box('trim', e.frame, [w / boards - 0.03, h, 0.06], [x - w / 2 + (w * (i + 0.5)) / boards, y, 0.06], trim.clone().multiplyScalar(i % 2 ? 0.78 : 0.88));
  }
}

/** Celosía de bloque: pilarcillos y cruces, el antepecho típico de las terrazas */
function lattice(b: Builder, frame: THREE.Matrix4, length: number, y: number, z: number, tint: THREE.Color) {
  const h = 0.75;
  b.box('wall', frame, [length, 0.12, 0.16], [0, y, z], tint);
  b.box('wall', frame, [length, 0.1, 0.18], [0, y + h, z], tint);
  const n = Math.max(2, Math.round(length / 0.42));
  for (let i = 0; i <= n; i++) b.box('wall', frame, [0.07, h - 0.1, 0.1], [-length / 2 + (length * i) / n, y + 0.12, z], tint);
  b.box('wall', frame, [length, 0.07, 0.08], [0, y + h / 2, z], tint);
}

function buildHouse(b: Builder, house: HouseSpec, index: number, field: Heightfield) {
  const rnd = createRandom(1000 + index * 97);
  const poly = OUTLINES[index];
  const sides = edges(poly);
  const wall = color(PALETTE.wall[house.tint ?? 'white']).multiplyScalar(rnd.range(0.95, 1.01));
  const trim = color(rnd.chance(0.82) ? rnd.pick(PALETTE.door) : PALETTE.wood);
  const y = roofPlane(poly, house.top, house.fall ?? 0);
  const front = sides.reduce((best, e) => (seawardness(e) * Math.sqrt(e.length) > seawardness(best) * Math.sqrt(best.length) ? e : best));
  // El muro baja hasta encontrar el terreno, aunque la casa asome sobre el risco
  const foot = Math.min(house.base, ...sides.flatMap((e) => [0.1, 0.5, 0.9].map((t) => field.sample(e.a.x + (e.b.x - e.a.x) * t + e.nx * 0.3, e.a.z + (e.b.z - e.a.z) * t + e.nz * 0.3)))) - 0.6;

  // Con porche, la fachada se retranquea y el tejado se apoya en pilares
  const inset = house.porch ? 1.5 : 0;
  const body = inset
    ? poly.map((p) => (p === front.a || p === front.b ? { x: p.x - front.nx * inset, z: p.z - front.nz * inset } : p))
    : poly;
  b.triangles('wall', wallBand(body, foot, y), wall, house.base);
  if (inset) {
    b.triangles('concrete', roofCap(poly, () => house.base + 0.06), color(PALETTE.concrete));
    b.triangles('concrete', wallBand(poly, foot, () => house.base + 0.06), wall);
    const posts = Math.max(2, Math.round(front.length / 2.6));
    for (let i = 0; i <= posts; i++) {
      const x = -front.length / 2 + 0.12 + ((front.length - 0.24) * i) / posts;
      b.box('wall', front.frame, [0.2, house.top - (house.fall ?? 0) - house.base - 0.1, 0.2], [x, house.base, -0.14], wall);
    }
    b.box('wall', front.frame, [front.length, 0.3, 0.2], [0, house.top - (house.fall ?? 0) - 0.34, -0.12], wall);
    for (const s of [-1, 1]) lattice(b, front.frame.clone().multiply(new THREE.Matrix4().makeTranslation(s * front.length * 0.29, 0, 0)), front.length * 0.36, house.base + 0.05, -0.14, wall);
  }
  if (house.plinth) {
    const tint = color(house.plinth === 'green' ? PALETTE.plinthGreen : house.plinth === 'ochre' ? PALETTE.plinthOchre : PALETTE.concrete);
    b.triangles('trim', wallBand(grow(poly, 0.04), foot, () => house.base + (house.plinth === 'ochre' ? 0.95 : 0.4)), tint);
  }

  /* Cubierta */
  const roofTint = color(ROOF[house.roof]).multiplyScalar(rnd.range(0.92, 1.06));
  const pitched = house.roof === 'tile' || house.roof === 'tin';
  if (pitched) {
    const eaves = grow(poly, 0.28);
    const plane = roofPlane(eaves, house.top + 0.12, (house.fall ?? 0) + 0.1);
    b.triangles('tile', roofCap(eaves, plane, 0.1), roofTint);
    b.triangles('trim', wallBand(eaves, (p) => plane(p) - 0.04, (p) => plane(p) + 0.1), roofTint);
  } else {
    b.triangles('roofFlat', roofCap(poly, y, -0.02), roofTint);
    // Pretil; el remate va pintado del color de la azotea en las rojas, como en las fotos
    const ph = rnd.range(0.22, 0.45);
    const cap = house.roof === 'red' ? roofTint : wall;
    for (const e of sides) {
      b.box('wall', e.frame, [e.length, ph + 0.1, 0.16], [0, house.top - 0.1, -0.08], wall);
      b.box(house.roof === 'red' ? 'trim' : 'wall', e.frame, [e.length + 0.04, 0.07, 0.24], [0, house.top + ph, -0.08], cap);
    }
  }

  /* Puertas y ventanas, solo donde la pared queda a la vista */
  const floors = Math.max(1, Math.round((house.top - house.base) / 3));
  const storey = Math.min(FLOOR, (house.top - (house.fall ?? 0) - house.base) / floors);
  let hasDoor = false;
  for (const e of [...sides].sort((p, q) => seawardness(q) - seawardness(p))) {
    const toSea = seawardness(e);
    if (e.length < 1.6) continue;
    const setback = inset && e === front ? -inset : 0;
    const face: Edge = setback ? { ...e, frame: e.frame.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, setback)) } : e;
    const slots = Math.max(1, Math.floor(e.length / 2.3));
    const doorSlot = Math.floor(rnd.next() * slots);
    for (let f = 0; f < floors; f++)
      for (let s = 0; s < slots; s++) {
        const x = ((s + 0.5) / slots - 0.5) * e.length;
        const t = x / e.length + 0.5;
        const px = e.a.x + (e.b.x - e.a.x) * t + e.nx * 0.7;
        const pz = e.a.z + (e.b.z - e.a.z) * t + e.nz * 0.7;
        // En el tramo abierto del porche no hay pared donde poner nada
        if (inset && e !== front && !insidePolygon(px - e.nx * 0.9 + front.nx * 0.7, pz - e.nz * 0.9 + front.nz * 0.7, body)) continue;
        const covered = coveredUpTo(field, px, pz, index);
        const floorY = house.base + f * storey;
        const ground = field.sample(px, pz);
        const reachable = Math.abs(covered - floorY) < 0.7 && (f === 0 || covered > ground + 1);
        const onBalcony = f === 1 && e === front && house.balcony !== undefined && Math.abs(x) < e.length * 0.3;
        if ((reachable && !hasDoor && s === doorSlot && toSea > -0.5) || onBalcony || (inset && e === front && s % 2 === 0)) {
          opening(b, face, x, floorY + 0.03, 0.95, Math.min(2.05, storey - 0.4), 'door', trim);
          hasDoor = true;
          continue;
        }
        if (covered > floorY + 0.8 || !rnd.chance(toSea > 0.3 ? 0.82 : toSea > -0.3 ? 0.5 : 0.25)) continue;
        opening(b, face, x, floorY + 0.95, rnd.range(0.75, 1.35), Math.min(rnd.range(0.8, 1.15), storey - 1.35), rnd.chance(0.35) ? 'shutter' : 'window', trim);
      }
  }

  if (house.balcony !== undefined) {
    const by = house.base + house.balcony;
    const w = Math.min(front.length * 0.8, 4.4);
    b.box('wall', front.frame, [w, 0.2, 1.3], [0, by - 0.2, 0.62], wall);
    lattice(b, front.frame, w, by, 1.2, wall);
    for (const s of [-1, 1]) b.box('wall', front.frame, [0.12, 0.85, 1.2], [(s * (w - 0.12)) / 2, by, 0.6], wall);
    if (house.canopy) {
      // Tejadillo de teja sobre el balcón, con sus pies de madera
      const roof = new THREE.BoxGeometry(w + 0.3, 0.1, 1.7).toNonIndexed();
      roof.rotateX(0.24);
      roof.translate(0, by + 2.4, 0.7);
      roof.applyMatrix4(front.frame);
      b.add('tile', roof, color(PALETTE.roofTile));
      for (const s of [-1, 1]) b.box('trim', front.frame, [0.1, 2.3, 0.1], [(s * (w - 0.2)) / 2, by, 1.3], color(PALETTE.wood));
    }
  }

  // Piedras de lava salpicadas en la cal
  if (house.stones)
    for (const e of sides)
      for (let i = 0; i < e.length * (house.top - house.base) * 0.75; i++) {
        const x = rnd.range(-0.47, 0.47) * e.length;
        const sy = rnd.range(house.base + 0.4, house.top - (house.fall ?? 0) - 0.3);
        const g = new THREE.CylinderGeometry(rnd.range(0.07, 0.19), rnd.range(0.07, 0.19), 0.07, 7).toNonIndexed();
        g.rotateX(Math.PI / 2);
        g.scale(rnd.range(0.8, 1.5), 1, 1);
        g.rotateZ(rnd.range(0, 3));
        g.translate(x, sy, 0.02);
        g.applyMatrix4(e.frame);
        b.add('concrete', g, color(PALETTE.lavaStone));
      }

  if (!pitched) rooftop(b, rnd, poly, house.top, wall);
}

/** Cosas de azotea: depósito, antena, chimenea */
function rooftop(b: Builder, rnd: Random, poly: Vec2[], top: number, wall: THREE.Color) {
  const c = poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, z: s.z + p.z / poly.length }), { x: 0, z: 0 });
  const spot = () => {
    const p = rnd.pick(poly);
    const t = rnd.range(0.35, 0.7);
    return new THREE.Matrix4().makeTranslation(c.x + (p.x - c.x) * t, top, c.z + (p.z - c.z) * t);
  };
  if (rnd.chance(0.3)) b.cylinder('metal', spot(), 0.45, 0.95, [0, 0, 0], color(rnd.chance(0.5) ? '#5d6f7c' : PALETTE.metal), 14);
  if (rnd.chance(0.5)) {
    const at = spot();
    b.box('metal', at, [0.05, 2.2, 0.05], [0, 0, 0], color(PALETTE.metal));
    for (let i = 0; i < 4; i++) b.box('metal', at, [0.8 - i * 0.12, 0.03, 0.03], [0, 1.6 + i * 0.16, 0], color(PALETTE.metal));
  }
  if (rnd.chance(0.25)) {
    const at = spot();
    b.box('wall', at, [0.45, 1, 0.45], [0, 0, 0], wall);
    b.box('tile', at, [0.6, 0.08, 0.6], [0, 1, 0], color(PALETTE.roofTile));
  }
}

/* ---------- Muros, escaleras y detalles ---------- */

function buildWalls(b: Builder, field: Heightfield) {
  const finish = { white: PALETTE.wall.white, concrete: PALETTE.concrete, lava: PALETTE.basalt };
  for (const wall of WALLS) {
    const tint = color(finish[wall.finish]);
    for (let i = 0; i < wall.points.length - 1; i++) {
      const a = toWorld(wall.points[i]);
      const z = toWorld(wall.points[i + 1]);
      const pieces = Math.ceil(Math.hypot(z.x - a.x, z.z - a.z) / 1.6);
      const at = (t: number) => ({ x: a.x + (z.x - a.x) * t, z: a.z + (z.z - a.z) * t });
      for (let p = 0; p < pieces; p++) {
        const p0 = at(p / pieces);
        const p1 = at((p + 1) / pieces);
        const h0 = field.sample(p0.x, p0.z);
        const h1 = field.sample(p1.x, p1.z);
        const bottom = wall.finish === 'lava' ? -2 : Math.min(h0, h1) - 1;
        const top = wall.level ?? (h0 + h1) / 2 + wall.height;
        const frame = segmentFrame(p0, p1);
        const length = Math.hypot(p1.x - p0.x, p1.z - p0.z) + wall.thickness * 0.5;
        b.box(wall.finish === 'white' ? 'wall' : 'concrete', frame, [length, top - bottom, wall.thickness], [0, bottom, 0], tint, Math.max(h0, h1) - 0.4);
        if (wall.cap) b.box('trim', frame, [length, 0.09, wall.thickness + 0.1], [0, top, 0], color(PALETTE.roofRed));
      }
    }
  }
  for (const [from, to] of BUTTRESSES) {
    const a = toWorld(from);
    const z = toWorld(to);
    const low = field.sample(z.x, z.z);
    const top = Math.min(field.sample(a.x, a.z) + 2.2, low + 2.2);
    const g = new THREE.BoxGeometry(0.3, 0.35, Math.hypot(z.x - a.x, z.z - a.z, top - low)).toNonIndexed();
    g.lookAt(new THREE.Vector3(z.x - a.x, low - top, z.z - a.z));
    g.translate((a.x + z.x) / 2, (top + low) / 2, (a.z + z.z) / 2);
    b.add('wall', g, color(PALETTE.wall.white));
  }
  for (const stair of STAIRS) {
    const a = toWorld(stair.from);
    const z = toWorld(stair.to);
    for (let s = 0; s < stair.steps; s++) {
      const p0 = { x: a.x + ((z.x - a.x) * s) / stair.steps, z: a.z + ((z.z - a.z) * s) / stair.steps };
      const p1 = { x: a.x + ((z.x - a.x) * (s + 1)) / stair.steps, z: a.z + ((z.z - a.z) * (s + 1)) / stair.steps };
      const top = stair.y0 + ((stair.y1 - stair.y0) * (s + 1)) / stair.steps;
      // Cada peldaño baja hasta el terreno, también por los costados
      const frame = segmentFrame(p0, p1);
      const ground = [-0.5, 0, 0.5].map((side) => {
        const p = new THREE.Vector3(0, 0, side * stair.width).applyMatrix4(frame);
        return field.sample(p.x, p.z);
      });
      const rise = Math.max(1.8, top - Math.min(...ground) + 0.3);
      b.box('concrete', frame, [Math.hypot(p1.x - p0.x, p1.z - p0.z) + 0.04, rise, stair.width], [0, top - rise, 0], color(PALETTE.concrete).multiplyScalar(s % 2 ? 0.96 : 1.03));
    }
  }
}

function line(b: Builder, from: THREE.Vector3, to: THREE.Vector3, sag: number, width: number, tint: THREE.Color) {
  const steps = 10;
  let prev = from;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const next = from.clone().lerp(to, t);
    next.y -= Math.sin(Math.PI * t) * sag;
    const g = new THREE.BoxGeometry(width, width, prev.distanceTo(next)).toNonIndexed();
    g.lookAt(next.clone().sub(prev));
    const mid = prev.clone().add(next).multiplyScalar(0.5);
    g.translate(mid.x, mid.y, mid.z);
    b.add('metal', g, tint);
    prev = next;
  }
}

function buildDetails(b: Builder, field: Heightfield) {
  const rnd = createRandom(555);
  const point = (p: Parameters<typeof toWorld>[0], y: number) => {
    const w = toWorld(p);
    return new THREE.Vector3(w.x, y, w.z);
  };
  const tops = POLES.map((pole) => {
    const w = toWorld(pole.at);
    const y = field.sample(w.x, w.z);
    b.cylinder('trim', new THREE.Matrix4().makeTranslation(w.x, y - 0.3, w.z), 0.09, pole.height + 0.3, [0, 0, 0], color(PALETTE.wood), 7);
    return new THREE.Vector3(w.x, y + pole.height - 0.2, w.z);
  });
  for (let i = 1; i < tops.length; i++) for (const dy of [0, -0.25]) line(b, tops[i - 1].clone().setY(tops[i - 1].y + dy), tops[i].clone().setY(tops[i].y + dy), 0.6, 0.035, color('#1c1c1c'));

  for (const boat of BOATS) {
    const w = toWorld(boat.at);
    const frame = new THREE.Matrix4().compose(
      new THREE.Vector3(w.x, field.sample(w.x, w.z) + 0.08, w.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -THREE.MathUtils.degToRad(boat.angle), 0.02)),
      new THREE.Vector3(1, 1, 1),
    );
    const hull = boatGeometry(boat.length);
    hull.outer.applyMatrix4(frame);
    hull.inner.applyMatrix4(frame);
    b.add('trim', hull.outer, color(boat.color));
    b.add('trim', hull.inner, color(boat.inside));
    for (const t of [-0.18, 0.15]) b.box('trim', frame, [0.25, 0.05, boat.length * 0.26], [t * boat.length, 0.42, 0], color(PALETTE.wood));
  }

  const clothes = ['#c8443b', '#e9e6de', '#3f7fb0', '#e0a33b', '#2c2f38', '#7fb3a0', '#d77a94'];
  for (const c of CLOTHESLINES) {
    const a = point(c.from, c.y);
    const z = point(c.to, c.y);
    line(b, a, z, 0.12, 0.02, color('#d8d8d0'));
    const frame = segmentFrame(a, z);
    const length = Math.hypot(z.x - a.x, z.z - a.z);
    for (let x = -length / 2 + 0.4; x < length / 2 - 0.4; x += rnd.range(0.6, 1)) b.box('cloth', frame, [rnd.range(0.4, 0.65), rnd.range(0.5, 0.9), 0.02], [x, c.y - 0.95, 0], color(rnd.pick(clothes)));
  }
  const flags = ['#e8c52f', '#5aa9c9', '#7dbb5d', '#e27a3f', '#e9e6de'];
  for (const g of GARLANDS) {
    const a = point(g.from, g.y0);
    const z = point(g.to, g.y1);
    line(b, a, z, 0.7, 0.02, color('#d8d8d0'));
    const n = Math.round(a.distanceTo(z) / 0.45);
    const frame = segmentFrame(a, z);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      b.box('cloth', frame, [0.24, 0.24, 0.015], [(t - 0.5) * Math.hypot(z.x - a.x, z.z - a.z), a.y + (z.y - a.y) * t - Math.sin(Math.PI * t) * 0.7 - 0.26, 0], color(g.color === 'yellow' ? flags[0] : flags[i % flags.length]));
    }
  }
}

/** Casco de barca: proa y popa afiladas, bordas y fondo interior */
function boatGeometry(length: number) {
  const n = 10;
  const half = length * 0.17;
  const rim: THREE.Vector3[][] = [[], []];
  const keel: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 2 - 1;
    const w = half * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t), 2.6)));
    const lift = 0.62 + t * t * 0.22;
    rim[0].push(new THREE.Vector3((t * length) / 2, lift, -w));
    rim[1].push(new THREE.Vector3((t * length) / 2, lift, w));
    keel.push(new THREE.Vector3(t * length * 0.44, t * t * 0.12, 0));
  }
  const build = (low: THREE.Vector3[], flip: boolean) => {
    const out: number[] = [];
    const tri = (...v: THREE.Vector3[]) => (flip ? [v[0], v[2], v[1]] : v).forEach((p) => out.push(p.x, p.y, p.z));
    for (let i = 0; i < n; i++) {
      tri(low[i], low[i + 1], rim[1][i + 1]);
      tri(low[i], rim[1][i + 1], rim[1][i]);
      tri(low[i + 1], low[i], rim[0][i]);
      tri(low[i + 1], rim[0][i], rim[0][i + 1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    g.computeVertexNormals();
    return g;
  };
  return { outer: build(keel, false), inner: build(keel.map((p) => p.clone().setY(p.y + 0.14)), true) };
}

/* ---------- Entorno ---------- */

function buildContext(b: Builder, field: Heightfield) {
  CONTEXT.forEach((spec, index) => {
    const rnd = createRandom(7000 + index);
    const poly = outline(spec.plan);
    const ground = poly.map((p) => field.sample(p.x, p.z));
    const base = Math.min(...ground) - 1;
    const top = Math.max(...ground) + spec.height;
    const wall = color(PALETTE.wall[spec.tint as Tint]).multiplyScalar(0.93);
    b.triangles('wall', wallBand(poly, base, () => top), wall, Math.min(...ground));
    b.triangles(spec.roof === 'tile' ? 'tile' : 'roofFlat', roofCap(poly, () => top, 0.05), color(ROOF[spec.roof]));
    if (spec.blind) return;
    for (const e of edges(poly))
      for (let y = Math.max(...ground) + 0.9; y < top - 1.6; y += 3)
        for (let x = -e.length / 2 + 2; x < e.length / 2 - 1; x += 3.4) {
          if (rnd.chance(0.12)) continue;
          b.box('glass', e.frame, [rnd.range(1, 1.8), 1.3, 0.06], [x, y, 0.02], color('#39424a'));
          // Balcón corrido a tramos en la fachada al mar
          if (seawardness(e) > 0.5 && rnd.chance(0.45)) b.box('wall', e.frame, [3, 0.95, 1], [x, y - 0.9, 0.5], wall);
        }
  });
  const tints = { blue: '#4f7fa8', green: '#7fb5ab', stack: '#c3b8a3' };
  for (const tank of TANKS) {
    const w = toWorld(tank.at);
    b.cylinder('concrete', new THREE.Matrix4().makeTranslation(w.x, field.sample(w.x, w.z) - 1, w.z), tank.radius, tank.height + 1, [0, 0, 0], color(tints[tank.color]), 28);
  }
}

export function buildHouses(field: Heightfield, textureSize: number) {
  const b = new Builder();
  HOUSES.forEach((house, i) => buildHouse(b, house, i, field));
  buildWalls(b, field);
  buildDetails(b, field);
  buildContext(b, field);

  const whitewash = createWhitewashTexture(textureSize);
  const concrete = createConcreteTexture(textureSize);
  const tile = createTileTexture(textureSize / 2);
  const materials: Record<Bucket, THREE.MeshStandardMaterial> = {
    wall: new THREE.MeshStandardMaterial({ vertexColors: true, map: whitewash, roughness: 0.9 }),
    concrete: new THREE.MeshStandardMaterial({ vertexColors: true, map: concrete, roughness: 0.95 }),
    roofFlat: new THREE.MeshStandardMaterial({ vertexColors: true, map: concrete, roughness: 0.9 }),
    tile: new THREE.MeshStandardMaterial({ vertexColors: true, map: tile, roughness: 0.8, side: THREE.DoubleSide }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1 }),
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, map: whitewash, roughness: 0.7 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }),
    cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
  };
  breakTiling(materials.wall, 0.173, 1.18);
  breakTiling(materials.concrete, 0.173, 1.35);

  const group = new THREE.Group();
  group.name = 'casas';
  for (const key of Object.keys(b.parts) as Bucket[]) {
    const parts = b.parts[key];
    if (!parts.length) continue;
    for (const g of parts) g.deleteAttribute('uv');
    const merged = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    if (!merged) continue;
    if (key === 'tile') roofUVs(merged);
    else applyWorldUVs(merged, key === 'wall' || key === 'trim' ? 6 : 4);
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, materials[key]);
    mesh.castShadow = key !== 'glass';
    mesh.receiveShadow = true;
    mesh.name = `casas-${key}`;
    group.add(mesh);
  }
  return group;
}

/** Las hileras de teja corren hacia el mar */
function roofUVs(geometry: THREE.BufferGeometry) {
  const pos = geometry.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uv[i * 2] = (x * SEAWARD.z - z * SEAWARD.x) / 2;
    uv[i * 2 + 1] = (x * SEAWARD.x + z * SEAWARD.z) / 2.6;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
