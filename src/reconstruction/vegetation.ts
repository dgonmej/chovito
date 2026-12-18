/*
 * Vegetación de costa seca: matas bajas de tabaiba y balo por la ladera, grupos de árboles donde los hay en la foto,
 * palmeras a lo largo de la carretera y unas gaviotas sobre el agua. Todo con instancias.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALMS, toWorld, TREE_GROVES, WORLD } from './layout.ts';
import { createRandom, fbm, noise2 } from './noise.ts';
import { PALETTE } from './palette.ts';
import { createOccupancy, shoreAt, type Heightfield } from './terrain.ts';

/** Bola irregular para matas y copas */
function blob(seed: number, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(0.72 + noise2(v.x * 2 + seed, v.z * 2 + v.y) * 0.4 + noise2(v.x * 5 + seed, v.z * 5 - v.y * 4) * 0.22);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Follaje más oscuro por abajo y con motas de luz, para que la copa no parezca de plástico */
function shadeFoliage(g: THREE.BufferGeometry, low: number, high: number) {
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 3) {
    // Un tono por cara
    const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const fleck = noise2(pos.getX(i) * 9 + 3, pos.getZ(i) * 9 + y * 7);
    colors.fill((0.5 + 0.55 * Math.min(1, Math.max(0, (y - low) / (high - low)))) * (0.7 + fleck * 0.55), i * 3, i * 3 + 9);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** ¿Hay sitio para una planta aquí? Lejos de casas, caminos y de la orilla */
function createFreeTest(field: Heightfield) {
  const occupied = createOccupancy(field, 0.9);
  return (x: number, z: number) => field.sample(x, z) > 3.4 && field.slope(x, z) < 1.1 && shoreAt(x, z).d > 6 && !occupied(x, z);
}

function palmGeometry() {
  // Tronco ligeramente curvado y una corona de hojas arqueadas
  const trunk = new THREE.CylinderGeometry(0.22, 0.32, 9, 7, 6).toNonIndexed();
  trunk.translate(0, 4.5, 0);
  const tp = trunk.getAttribute('position');
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + Math.pow(tp.getY(i) / 9, 2) * 0.8);
  trunk.computeVertexNormals();

  const leaves: THREE.BufferGeometry[] = [];
  const count = 11;
  for (let i = 0; i < count; i++) {
    const leaf = new THREE.PlaneGeometry(0.9, 4.2, 1, 6);
    const p = leaf.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k) + 2.1; // 0 en la base
      const t = y / 4.2;
      p.setX(k, p.getX(k) * (1 - t * 0.85));
      p.setZ(k, -t * t * 2.2); // se arquea hacia abajo
      p.setY(k, y);
    }
    leaf.rotateX(-Math.PI / 2 + 0.55);
    leaf.rotateY((i / count) * Math.PI * 2 + (i % 2) * 0.2);
    leaf.translate(0.8, 9, 0);
    leaves.push(leaf.toNonIndexed());
  }
  const crown = mergeGeometries(leaves)!;
  crown.computeVertexNormals();
  leaves.forEach((l) => l.dispose());
  return { trunk, crown };
}

export function buildVegetation(field: Heightfield, density: number) {
  const rnd = createRandom(9001);
  const isFree = createFreeTest(field);
  const group = new THREE.Group();
  group.name = 'vegetacion';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();

  // Matas: más densas donde el ruido lo dice, como las manchas verdes de la foto
  const shrubs: { x: number; z: number; s: number }[] = [];
  const attempts = 7200 * density;
  for (let i = 0; i < attempts; i++) {
    // La mitad, cerca de las casas: es donde se miran
    const near = i % 2 === 0;
    const x = near ? rnd.range(-70, 80) : rnd.range(WORLD.minX + 3, WORLD.maxX - 3);
    const z = near ? rnd.range(-55, 30) : rnd.range(WORLD.minZ + 3, WORLD.maxZ - 3);
    const patch = fbm(x * 0.05, z * 0.05, 3) + fbm(x * 0.2, z * 0.2, 2) * 0.4;
    if (patch < -0.05 + rnd.next() * 0.25) continue;
    if (!isFree(x, z)) continue;
    shrubs.push({ x, z, s: rnd.range(0.3, 0.95) * (0.8 + patch) });
  }
  const shrubMat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.95, flatShading: true });
  const shrubMesh = new THREE.InstancedMesh(shadeFoliage(blob(3), -0.9, 0.9), shrubMat, shrubs.length);
  shrubs.forEach((s, i) => {
    const y = field.sample(s.x, s.z);
    q.setFromAxisAngle(up, rnd.range(0, 6.28));
    m.compose(new THREE.Vector3(s.x, y + s.s * 0.25, s.z), q, new THREE.Vector3(s.s * rnd.range(1, 1.5), s.s * rnd.range(0.55, 0.85), s.s * rnd.range(1, 1.4)));
    shrubMesh.setMatrixAt(i, m);
    shrubMesh.setColorAt(i, tint.set(rnd.pick(PALETTE.shrubs)).multiplyScalar(rnd.range(0.85, 1.1)));
  });
  shrubMesh.castShadow = true;
  shrubMesh.receiveShadow = true;
  group.add(shrubMesh);

  // Árboles: copa de tres bolas sobre un tronco corto
  const trees: { x: number; z: number; s: number }[] = [];
  for (const grove of TREE_GROVES) {
    const c = toWorld(grove.at);
    for (let i = 0; i < grove.count * Math.max(0.6, density); i++) {
      const a = rnd.range(0, Math.PI * 2);
      const r = Math.sqrt(rnd.next());
      const x = c.x + Math.cos(a) * r * grove.rx;
      const z = c.z + Math.sin(a) * r * grove.rz;
      if (isFree(x, z)) trees.push({ x, z, s: rnd.range(0.65, 1.15) });
    }
  }
  const canopyParts = [blob(11, 2), blob(12, 2), blob(13, 2)];
  canopyParts[0].scale(2.2, 1.7, 2.2).translate(0, 2.7, 0);
  canopyParts[1].scale(1.7, 1.4, 1.7).translate(1.5, 2, 0.7);
  canopyParts[2].scale(1.6, 1.3, 1.6).translate(-1.3, 2.1, -0.9);
  const canopy = mergeGeometries(canopyParts)!;
  canopy.computeVertexNormals();
  canopyParts.forEach((g) => g.dispose());
  shadeFoliage(canopy, 0.6, 4.4);
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 2.2, 6).translate(0, 1.1, 0);
  const canopyMesh = new THREE.InstancedMesh(canopy, new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.9, flatShading: true }), trees.length);
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: PALETTE.trunk, roughness: 0.95 }), trees.length);
  trees.forEach((t, i) => {
    const y = field.sample(t.x, t.z) - 0.2;
    q.setFromAxisAngle(up, rnd.range(0, 6.28));
    m.compose(new THREE.Vector3(t.x, y, t.z), q, new THREE.Vector3(t.s, t.s * rnd.range(0.85, 1.15), t.s));
    canopyMesh.setMatrixAt(i, m);
    trunkMesh.setMatrixAt(i, m);
    canopyMesh.setColorAt(i, tint.set(rnd.pick(PALETTE.trees)).multiplyScalar(rnd.range(0.85, 1.1)));
  });
  for (const mesh of [canopyMesh, trunkMesh]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Palmeras: la fila de la carretera y las de la plaza
  const { trunk, crown } = palmGeometry();
  const palms = PALMS.map((palm) => {
    const c = toWorld(palm.at);
    return { at: new THREE.Vector3(c.x, field.sample(c.x, c.z) - 0.1, c.z), height: palm.height };
  });
  const palmTrunk = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: PALETTE.trunk, roughness: 0.9 }), palms.length);
  const palmCrown = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ color: PALETTE.palm, roughness: 0.8, side: THREE.DoubleSide }), palms.length);
  palms.forEach((p, i) => {
    q.setFromAxisAngle(up, rnd.range(0, 6.28));
    // El tronco crece; la copa, menos
    const tall = p.height / 9;
    const wide = 0.45 + 0.4 * Math.min(1, tall);
    m.compose(p.at, q, new THREE.Vector3(wide, tall, wide));
    palmTrunk.setMatrixAt(i, m);
    m.compose(p.at.clone().setY(p.at.y + p.height - 9 * wide), q, new THREE.Vector3(wide, wide, wide));
    palmCrown.setMatrixAt(i, m);
  });
  for (const mesh of [palmTrunk, palmCrown]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  for (const child of group.children) (child as THREE.InstancedMesh).computeBoundingSphere();
  return group;
}

/** Gaviotas planeando en círculos sobre el agua */
export function buildGulls(count: number) {
  const wing = new THREE.BufferGeometry();
  // Una «uve» abierta: dos alas
  wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.25, -0.9, 0.18, -0.15, 0, 0, -0.25, 0, 0, 0.25, 0, 0, -0.25, 0.9, 0.18, -0.15], 3));
  wing.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(wing, new THREE.MeshStandardMaterial({ color: '#f3f1ec', side: THREE.DoubleSide, roughness: 0.8 }), count);
  const rnd = createRandom(31);
  const birds = Array.from({ length: count }, () => ({
    cx: rnd.range(0, 130),
    cz: rnd.range(20, 110),
    r: rnd.range(12, 30),
    y: rnd.range(14, 30),
    speed: rnd.range(0.12, 0.22) * (rnd.chance(0.5) ? 1 : -1),
    phase: rnd.range(0, Math.PI * 2),
  }));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const scale = new THREE.Vector3(0.8, 0.8, 0.8);
  const update = (time: number) => {
    birds.forEach((b, i) => {
      const a = b.phase + time * b.speed;
      const flap = Math.sin(time * 5 + b.phase) * 0.35;
      e.set(0, -a + (b.speed > 0 ? 0 : Math.PI), (b.speed > 0 ? -1 : 1) * 0.25 + flap * 0.1);
      q.setFromEuler(e);
      scale.set(0.8, 0.8 * (1 + flap), 0.8);
      m.compose(new THREE.Vector3(b.cx + Math.cos(a) * b.r, b.y + Math.sin(a * 2) * 1.5, b.cz + Math.sin(a) * b.r), q, scale);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  mesh.frustumCulled = false;
  mesh.name = 'gaviotas';
  return { mesh, update };
}
