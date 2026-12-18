/*
 * Rocas volcánicas: bloques de lava en los tramos de roca de la orilla, callaos sueltos en las playas, los roques de la
 * punta y piedras por la ladera. Unas pocas formas distintas, repetidas con instancias (una sola llamada de dibujo por
 * forma), cada una con su tamaño, giro y tono.
 */
import * as THREE from 'three';
import { COAST, COAST_KIND, SEA_ROCKS, toWorld, WORLD } from './layout.ts';
import { createRandom, fbm, noise2 } from './noise.ts';
import { PALETTE } from './palette.ts';
import { createOccupancy, type Heightfield } from './terrain.ts';

/** Una roca: icosaedro deformado con ruido y aplastado, de caras angulosas como la lava */
function rockGeometry(seed: number, detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = 1 + (noise2(v.x * 1.7 + seed * 3.1, v.y * 1.7 + v.z * 1.3) - 0.5) * 0.7 + (noise2(v.x * 4 + seed, v.z * 4) - 0.5) * 0.2;
    v.multiplyScalar(n);
    v.y *= 0.62;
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
  /** Cota de la cima, en las rocas que salen del agua */
  top?: number;
}

export function buildRocks(field: Heightfield, density: number) {
  const rnd = createRandom(4242);
  const placed: RockInstance[] = [];
  const pebbles: RockInstance[] = [];
  const occupied = createOccupancy(field, 0.5);

  // Orilla: bloques de lava en los tramos de roca, callaos grandes en las playas
  for (let i = 0; i < COAST.length - 1; i++) {
    const a = COAST[i];
    const b = COAST[i + 1];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const inland = { x: (b.z - a.z) / length, z: -(b.x - a.x) / length };
    const rocky = COAST_KIND[i] === 'rock';
    const beach = COAST_KIND[i] === 'beach';
    // En la cala, bajo las casas, los callaos se ven de cerca: van muchos más
    const count = length * density * (rocky ? 2.6 : beach ? (a.x > -20 ? 34 : 8) : 0.35);
    for (let k = 0; k < count; k++) {
      const t = rnd.next();
      const d = rocky ? rnd.range(-3.5, 5) : beach ? rnd.range(1.5, 14) : rnd.range(-2, 0);
      const x = a.x + (b.x - a.x) * t + inland.x * d;
      const z = a.z + (b.z - a.z) * t + inland.z * d;
      if (Math.abs(x) > WORLD.maxX - 3 || z > WORLD.maxZ - 3 || occupied(x, z)) continue;
      // Más gruesos arriba que junto al agua
      if (beach) pebbles.push({ x, z, scale: rnd.range(0.07, 0.13) + Math.pow(rnd.next(), 3) * 0.16 * (d / 14), flat: rnd.range(0.6, 1) });
      else placed.push({ x, z, scale: 0.35 + Math.pow(rnd.next(), 2) * 1.5, flat: rnd.range(0.6, 1) });
    }
  }
  // Los roques de la punta: cada uno, un racimo
  for (const [px, py, radius, top] of SEA_ROCKS) {
    const c = toWorld([px, py]);
    placed.push({ ...c, scale: radius * 0.72, flat: 0.8, top });
    for (let k = 0; k < 6; k++) {
      const a = rnd.range(0, Math.PI * 2);
      placed.push({ x: c.x + Math.cos(a) * radius, z: c.z + Math.sin(a) * radius, scale: radius * rnd.range(0.2, 0.42), flat: 0.8, top: top * rnd.range(0.3, 0.7) });
    }
  }
  // Piedras en la ladera, medio enterradas
  for (let i = 0; i < 420 * density; i++) {
    const x = rnd.range(WORLD.minX + 5, WORLD.maxX - 5);
    const z = rnd.range(WORLD.minZ + 5, WORLD.maxZ - 5);
    if (field.sample(x, z) < 5 || fbm(x * 0.05, z * 0.05, 2) < -0.05 || occupied(x, z)) continue;
    placed.push({ x, z, scale: rnd.range(0.2, 0.75), flat: rnd.range(0.6, 1) });
  }

  const variants = 5;
  const geometries = Array.from({ length: variants }, (_, i) => rockGeometry(i * 13 + 1));
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true, envMapIntensity: 0.12 });
  const groups: RockInstance[][] = Array.from({ length: variants }, () => []);
  placed.forEach((r, i) => groups[i % variants].push(r));
  geometries.push(rockGeometry(90, 0));
  groups.push(pebbles);

  const group = new THREE.Group();
  group.name = 'rocas';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const base = new THREE.Color(PALETTE.basalt);
  const tint = new THREE.Color();
  groups.forEach((rocks, gi) => {
    const mesh = new THREE.InstancedMesh(geometries[gi], material, rocks.length);
    rocks.forEach((r, i) => {
      const ground = field.sample(r.x, r.z);
      // Se entierran un poco para que asienten
      const y = r.top === undefined ? ground - r.scale * 0.2 : r.top - r.scale * r.flat * 0.62;
      e.set(rnd.range(-0.25, 0.25), rnd.range(0, Math.PI * 2), rnd.range(-0.25, 0.25));
      q.setFromEuler(e);
      const s = r.scale;
      m.compose(new THREE.Vector3(r.x, y, r.z), q, new THREE.Vector3(s * rnd.range(0.9, 1.3), s * r.flat, s));
      mesh.setMatrixAt(i, m);
      tint.copy(base).multiplyScalar(rnd.range(0.75, 1.45));
      if (ground > 3) tint.lerp(new THREE.Color(PALETTE.earthDark), 0.35);
      mesh.setColorAt(i, tint);
      // El mar tiene que saber que aquí hay piedra para romper en espuma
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
