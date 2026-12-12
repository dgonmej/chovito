/*
 * Rocas volcánicas: la escollera al pie de las casas del acantilado, el borde roto de la plataforma de lava,
 * piedras sueltas por la orilla y por la ladera. Unas pocas formas distintas, repetidas con instancias (una sola
 * llamada de dibujo por forma), cada una con su tamaño, giro y tono.
 */
import * as THREE from 'three';
import { coastZ, coastZones, WORLD } from './layout.ts';
import { createRandom, fbm, noise2 } from './noise.ts';
import { PALETTE } from './palette.ts';
import type { Heightfield } from './terrain.ts';

/** Una roca: icosaedro deformado con ruido y aplastado, de caras angulosas como la lava */
function rockGeometry(seed: number) {
  const g = new THREE.IcosahedronGeometry(1, 2);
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
}

export function buildRocks(field: Heightfield, density: number) {
  const rnd = createRandom(4242);
  const placed: RockInstance[] = [];

  // Escollera: bloques grandes al pie del acantilado, a lo largo de la línea de agua
  for (let x = 30; x < WORLD.maxX - 40; x += 1.5 / density) {
    const { cliff } = coastZones(x);
    if (cliff < 0.5) continue;
    for (let k = 0; k < 2; k++) {
      const d = rnd.range(-4, 3.5);
      placed.push({ x: x + rnd.range(-1, 1), z: coastZ(x) - d, scale: rnd.range(1.0, 2.6), flat: rnd.range(0.7, 1) });
    }
  }
  // Borde de la plataforma de lava y orilla izquierda: losas más planas
  for (let x = WORLD.minX + 40; x < -50; x += 1.6 / density) {
    const d = rnd.range(-3, 2);
    placed.push({ x, z: coastZ(x) - d, scale: rnd.range(0.7, 2.0), flat: rnd.range(0.45, 0.75) });
  }
  // Callaos grandes sueltos en la cala
  for (let i = 0; i < 70 * density; i++) {
    const x = rnd.range(-60, 30);
    const d = rnd.range(-2, 8);
    placed.push({ x, z: coastZ(x) - d, scale: rnd.range(0.35, 0.8), flat: rnd.range(0.6, 0.9) });
  }
  // Piedras en la ladera, medio enterradas
  for (let i = 0; i < 260 * density; i++) {
    const x = rnd.range(WORLD.minX + 20, WORLD.maxX - 20);
    const d = rnd.range(45, 220);
    if (fbm(x * 0.03, d * 0.03, 2) < -0.05) continue;
    placed.push({ x, z: coastZ(x) - d, scale: rnd.range(0.4, 1.6), flat: rnd.range(0.6, 1) });
  }

  const variants = 5;
  const geometries = Array.from({ length: variants }, (_, i) => rockGeometry(i * 13 + 1));
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true, envMapIntensity: 0.12 });
  const groups: RockInstance[][] = Array.from({ length: variants }, () => []);
  placed.forEach((r, i) => groups[i % variants].push(r));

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
      const y = ground - r.scale * 0.25;
      e.set(rnd.range(-0.25, 0.25), rnd.range(0, Math.PI * 2), rnd.range(-0.25, 0.25));
      q.setFromEuler(e);
      const s = r.scale;
      m.compose(new THREE.Vector3(r.x, y, r.z), q, new THREE.Vector3(s * rnd.range(0.9, 1.3), s * r.flat, s));
      mesh.setMatrixAt(i, m);
      tint.copy(base).multiplyScalar(rnd.range(0.75, 1.35));
      if (ground > 3) tint.lerp(new THREE.Color(PALETTE.earthDark), 0.35);
      mesh.setColorAt(i, tint);
      // El mar tiene que saber que aquí hay piedra para romper en espuma
      if (y + s * r.flat * 0.6 > -1.5) field.splatRock(r.x, r.z, s * 1.15, y + s * r.flat * 0.62);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  return group;
}
