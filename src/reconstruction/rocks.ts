/*
 * Volcanic rocks: lava blocks on the rocky stretches of the shore, loose boulders on the beaches, the stacks off the
 * point and stones along the slope. A few different shapes, repeated with instances (a single draw call per
 * shape), each with its own size, rotation and tone.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { COAST, COAST_KIND, LAND_ROCKS, SEA_ROCKS, toWorld, WORLD } from './layout.ts';
import { createRandom, fbm, noise2 } from './noise.ts';
import { PALETTE } from './palette.ts';
import { lavaMaterial } from './surface.ts';
import { createOccupancy, type Heightfield } from './terrain.ts';
import { createLavaTexture } from './textures.ts';

/** A rock: an icosahedron deformed and cut by several planes, so it has faces and edges; the fine detail comes from the texture */
function rockGeometry(seed: number, detail = 2) {
  const rnd = createRandom(seed * 977);
  const raw = new THREE.IcosahedronGeometry(1, detail);
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  const g = mergeVertices(raw);
  raw.dispose();
  const cuts = Array.from({ length: 7 }, () => ({
    n: new THREE.Vector3(rnd.range(-1, 1), rnd.range(-0.5, 1), rnd.range(-1, 1)).normalize(),
    d: rnd.range(0.6, 0.85),
  }));
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(1 + (noise2(v.x * 1.7 + seed * 3.1, v.y * 1.7 + v.z * 1.3) - 0.5) * 0.6);
    for (const { n, d } of cuts) {
      const over = v.dot(n) - d;
      if (over > 0) v.addScaledVector(n, -over * 0.85);
    }
    v.multiplyScalar(1 + (noise2(v.x * 5 + seed, v.z * 5 + v.y * 4) - 0.5) * 0.16);
    v.y *= 0.72;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

interface RockInstance {
  x: number;
  z: number;
  scale: number;
  flat: number;
  /** Height of the top, for the rocks sticking out of the water */
  top?: number;
}

export function buildRocks(field: Heightfield, density: number, textureSize: number) {
  const rnd = createRandom(4242);
  const placed: RockInstance[] = [];
  const pebbles: RockInstance[] = [];
  const occupied = createOccupancy(field, 0.5);
  const inBlock = (x: number, z: number, margin: number) => x > WORLD.minX + margin && x < WORLD.maxX - margin && z > WORLD.minZ + margin && z < WORLD.maxZ - margin;

  // Shore: lava blocks on the rocky stretches, large boulders on the beaches
  for (let i = 0; i < COAST.length - 1; i++) {
    const a = COAST[i];
    const b = COAST[i + 1];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const inland = { x: (b.z - a.z) / length, z: -(b.x - a.x) / length };
    const rocky = COAST_KIND[i] === 'rock';
    const beach = COAST_KIND[i] === 'beach';
    // In the cove, below the houses, the boulders are seen up close: there are many more
    const count = length * density * (rocky ? 5 : beach ? 85 : 0.35);
    for (let k = 0; k < count; k++) {
      const t = rnd.next();
      const d = rocky ? rnd.range(-3.5, 5) : beach ? rnd.range(1.5, 14) : rnd.range(-2, 0);
      const x = a.x + (b.x - a.x) * t + inland.x * d;
      const z = a.z + (b.z - a.z) * t + inland.z * d;
      if (!inBlock(x, z, 1.8) || occupied(x, z)) continue;
      // Thicker higher up than next to the water
      if (beach) pebbles.push({ x, z, scale: rnd.range(0.07, 0.13) + Math.pow(rnd.next(), 3) * 0.16 * (d / 14), flat: rnd.range(0.6, 1) });
      else placed.push({ x, z, scale: 0.35 + Math.pow(rnd.next(), 2) * 1.5, flat: rnd.range(0.6, 1) });
    }
  }
  // The stacks off the point and the crag on the promenade: each one, a cluster
  for (const [px, py, radius, top] of [...SEA_ROCKS, ...LAND_ROCKS]) {
    const c = toWorld([px, py]);
    if (!inBlock(c.x, c.z, radius)) continue;
    placed.push({ ...c, scale: radius * 0.72, flat: 0.8, top });
    for (let k = 0; k < 6; k++) {
      const a = rnd.range(0, Math.PI * 2);
      placed.push({ x: c.x + Math.cos(a) * radius, z: c.z + Math.sin(a) * radius, scale: radius * rnd.range(0.2, 0.42), flat: 0.8, top: top * rnd.range(0.3, 0.7) });
    }
  }
  // Stones on the slope, half buried
  for (let i = 0; i < 420 * density; i++) {
    const x = rnd.range(WORLD.minX + 5, WORLD.maxX - 5);
    const z = rnd.range(WORLD.minZ + 5, WORLD.maxZ - 5);
    if (field.sample(x, z) < 5 || fbm(x * 0.05, z * 0.05, 2) < -0.05 || occupied(x, z)) continue;
    placed.push({ x, z, scale: rnd.range(0.2, 0.75), flat: rnd.range(0.6, 1) });
  }

  const variants = 5;
  const geometries = Array.from({ length: variants }, (_, i) => rockGeometry(i * 13 + 1));
  const lava = createLavaTexture(textureSize / 2);
  const material = lavaMaterial(lava, 2.6, 0.22);
  // The boulders are rounded: almost no relief
  const smooth = lavaMaterial(lava, 1.1, 0.02);
  const groups: RockInstance[][] = Array.from({ length: variants }, () => []);
  placed.forEach((r, i) => groups[i % variants].push(r));
  geometries.push(rockGeometry(90, 1));
  groups.push(pebbles);

  const group = new THREE.Group();
  group.name = 'rocas';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const base = new THREE.Color(PALETTE.basalt);
  const tint = new THREE.Color();
  groups.forEach((rocks, gi) => {
    const mesh = new THREE.InstancedMesh(geometries[gi], rocks === pebbles ? smooth : material, rocks.length);
    rocks.forEach((r, i) => {
      const ground = field.sample(r.x, r.z);
      // They are sunk a little so they settle
      const y = r.top === undefined ? ground - r.scale * 0.2 : r.top - r.scale * r.flat * 0.62;
      e.set(rnd.range(-0.25, 0.25), rnd.range(0, Math.PI * 2), rnd.range(-0.25, 0.25));
      q.setFromEuler(e);
      const s = r.scale;
      m.compose(new THREE.Vector3(r.x, y, r.z), q, new THREE.Vector3(s * rnd.range(0.9, 1.3), s * r.flat, s));
      mesh.setMatrixAt(i, m);
      tint.copy(base).multiplyScalar(rnd.range(0.65, 1.2));
      if (ground > 3) tint.lerp(new THREE.Color(PALETTE.earthDark), 0.35);
      mesh.setColorAt(i, tint);
      // The sea has to know there is stone here to break into foam
      if (s > 0.3 && y + s * r.flat * 0.6 > -1.5) field.splatRock(r.x, r.z, s * 1.15, y + s * r.flat * 0.62);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  return group;
}
