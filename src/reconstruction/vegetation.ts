/*
 * Vegetación de costa seca: matas bajas de tabaiba y balo por la ladera, grupos de árboles donde los hay en la foto,
 * palmeras a lo largo de la carretera y unas gaviotas sobre el agua. Todo con instancias.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { coastSmooth, HOUSES, PATHS, ROAD, toWorld, TREE_GROVES, WORLD } from './layout.ts';
import { createRandom, fbm, noise2 } from './noise.ts';
import { PALETTE } from './palette.ts';
import { polylineDistance, type Heightfield } from './terrain.ts';

/** Bola irregular para matas y copas */
function blob(seed: number, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(0.8 + noise2(v.x * 2 + seed, v.z * 2 + v.y) * 0.45);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** ¿Hay sitio para una planta aquí? Lejos de casas, caminos, carretera y de la orilla */
function isFree(field: Heightfield, x: number, z: number) {
  const h = field.sample(x, z);
  if (h < 3.5 || field.slope(x, z) > 0.85) return false;
  const d = coastSmooth(x) - z;
  for (const house of HOUSES) {
    const c = toWorld(house.x, house.d);
    if (Math.hypot(c.x - x, c.z - z) < Math.max(house.width, house.depth) * 0.62 + 1.5) return false;
  }
  for (const path of PATHS) if (polylineDistance(x, d, path.points).dist < path.width) return false;
  if (x > ROAD.points[0][0] - 10 && polylineDistance(x, d, ROAD.points).dist < ROAD.width / 2 + 1.5) return false;
  return true;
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
  const group = new THREE.Group();
  group.name = 'vegetacion';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();

  // Matas: más densas donde el ruido lo dice, como las manchas verdes de la foto
  const shrubs: { x: number; z: number; s: number }[] = [];
  const attempts = 5200 * density;
  for (let i = 0; i < attempts; i++) {
    const x = rnd.range(WORLD.minX + 10, WORLD.maxX - 10);
    const d = rnd.range(14, 240);
    const z = coastSmooth(x) - d;
    const patch = fbm(x * 0.025, z * 0.025, 3) + fbm(x * 0.1, z * 0.1, 2) * 0.4;
    if (patch < -0.02 + rnd.next() * 0.25) continue;
    if (!isFree(field, x, z)) continue;
    shrubs.push({ x, z, s: rnd.range(0.5, 1.5) * (0.8 + patch) });
  }
  const shrubMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true });
  const shrubMesh = new THREE.InstancedMesh(blob(3), shrubMat, shrubs.length);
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
  for (const grove of TREE_GROVES)
    for (let i = 0; i < grove.count * Math.max(0.6, density); i++) {
      const a = rnd.range(0, Math.PI * 2);
      const r = Math.sqrt(rnd.next()) * grove.radius;
      const c = toWorld(grove.x + Math.cos(a) * r, grove.d + Math.sin(a) * r);
      if (!isFree(field, c.x, c.z)) continue;
      trees.push({ x: c.x, z: c.z, s: rnd.range(0.8, 1.35) });
    }
  const canopyParts = [blob(11), blob(12), blob(13)];
  canopyParts[0].scale(2.2, 1.7, 2.2).translate(0, 4.2, 0);
  canopyParts[1].scale(1.7, 1.4, 1.7).translate(1.3, 3.6, 0.6);
  canopyParts[2].scale(1.6, 1.3, 1.6).translate(-1.1, 3.8, -0.8);
  const canopy = mergeGeometries(canopyParts)!;
  canopy.computeVertexNormals();
  canopyParts.forEach((g) => g.dispose());
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 3.4, 6).translate(0, 1.7, 0);
  const canopyMesh = new THREE.InstancedMesh(canopy, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), trees.length);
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

  // Palmeras a lo largo de la carretera, en el lado del mar
  const { trunk, crown } = palmGeometry();
  const palms: THREE.Vector3[] = [];
  const pts = ROAD.points;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ad] = pts[i];
    const [bx, bd] = pts[i + 1];
    const steps = Math.max(1, Math.round(Math.hypot(bx - ax, bd - ad) / 13));
    for (let s = 0; s < steps; s++) {
      const t = (s + rnd.range(0.2, 0.8)) / steps;
      const c = toWorld(ax + (bx - ax) * t, ad + (bd - ad) * t - ROAD.width / 2 - 2.2);
      palms.push(new THREE.Vector3(c.x, field.sample(c.x, c.z) - 0.2, c.z));
    }
  }
  const palmTrunk = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: PALETTE.trunk, roughness: 0.9 }), palms.length);
  const palmCrown = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ color: PALETTE.palm, roughness: 0.8, side: THREE.DoubleSide }), palms.length);
  palms.forEach((p, i) => {
    q.setFromAxisAngle(up, rnd.range(0, 6.28));
    const s = rnd.range(0.85, 1.2);
    m.compose(p, q, new THREE.Vector3(s, s, s));
    palmTrunk.setMatrixAt(i, m);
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
    cx: rnd.range(-120, 120),
    cz: rnd.range(30, 110),
    r: rnd.range(12, 30),
    y: rnd.range(14, 30),
    speed: rnd.range(0.12, 0.22) * (rnd.chance(0.5) ? 1 : -1),
    phase: rnd.range(0, Math.PI * 2),
  }));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const scale = new THREE.Vector3(1.4, 1.4, 1.4);
  const update = (time: number) => {
    birds.forEach((b, i) => {
      const a = b.phase + time * b.speed;
      const flap = Math.sin(time * 5 + b.phase) * 0.35;
      e.set(0, -a + (b.speed > 0 ? 0 : Math.PI), (b.speed > 0 ? -1 : 1) * 0.25 + flap * 0.1);
      q.setFromEuler(e);
      scale.set(1.4, 1.4 * (1 + flap), 1.4);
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
