/*
 * Vegetación de costa seca: matas bajas de tabaiba y balo por la ladera, grupos de árboles donde los hay en la foto,
 * palmeras a lo largo de la carretera y unas gaviotas sobre el agua. Todo con instancias.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALMS, toWorld, TREE_GROVES, WORLD } from './layout.ts';
import { createRandom, fbm } from './noise.ts';
import { PALETTE } from './palette.ts';
import { createOccupancy, shoreAt, type Heightfield } from './terrain.ts';
import { createFoliageTexture, createFrondTexture, createGrassTexture } from './textures.ts';

interface Clump {
  at: [number, number, number];
  size: [number, number, number];
}

/**
 * Follaje: ramilletes de hojas (planos con transparencia) repartidos por la superficie de unas bolas. Las normales salen
 * del centro de cada bola, para que la copa reciba la luz como un volumen y no como papeles sueltos.
 */
function foliage(clumps: Clump[], cards: number, cardSize: number, seed: number) {
  const rnd = createRandom(seed);
  const parts: THREE.BufferGeometry[] = [];
  const low = Math.min(...clumps.map((c) => c.at[1] - c.size[1]));
  const high = Math.max(...clumps.map((c) => c.at[1] + c.size[1]));
  const n = new THREE.Vector3();
  const look = new THREE.Vector3();
  for (const { at, size } of clumps)
    for (let i = 0; i < cards; i++) {
      n.set(rnd.range(-1, 1), rnd.range(-0.7, 1), rnd.range(-1, 1)).normalize();
      const depth = rnd.range(0.55, 1);
      const g = new THREE.PlaneGeometry(cardSize * rnd.range(0.75, 1.25), cardSize * rnd.range(0.75, 1.25));
      g.rotateZ(rnd.range(0, 6.28));
      look.copy(n).add(new THREE.Vector3(rnd.range(-0.8, 0.8), rnd.range(-0.2, 0.9), rnd.range(-0.8, 0.8)));
      g.lookAt(look);
      const y = at[1] + n.y * size[1] * depth;
      g.translate(at[0] + n.x * size[0] * depth, y, at[2] + n.z * size[2] * depth);
      const normals = g.getAttribute('normal');
      const colors = new Float32Array(12);
      // Más oscuro por dentro y por abajo
      const shade = (0.45 + 0.6 * ((y - low) / (high - low))) * (0.45 + 0.55 * depth) * rnd.range(0.85, 1.15);
      for (let k = 0; k < 4; k++) {
        normals.setXYZ(k, n.x, n.y * 0.8 + 0.35, n.z);
        colors.set([shade, shade, shade * 0.94], k * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      parts.push(g);
    }
  const merged = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return merged;
}

/** Hojas recortadas por la transparencia, con la misma luz por las dos caras */
function leafMaterial(map: THREE.Texture, vertexColors = true, alphaTest = 0.42) {
  const material = new THREE.MeshStandardMaterial({ map, vertexColors, alphaTest, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.8 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  material.customProgramCacheKey = () => 'hojas';
  return material;
}

/** ¿Hay sitio para una planta aquí? Lejos de casas, caminos y de la orilla */
function createFreeTest(field: Heightfield) {
  const occupied = createOccupancy(field, 0.9);
  return (x: number, z: number) =>
    x > WORLD.minX + 1.5 && x < WORLD.maxX - 1.5 && z > WORLD.minZ + 1.5 && z < WORLD.maxZ - 1.5 && field.sample(x, z) > 3.4 && field.slope(x, z) < 1.1 && shoreAt(x, z).d > 6 && !occupied(x, z);
}

function palmGeometry() {
  // Tronco ligeramente curvado y una corona de hojas arqueadas
  const trunk = new THREE.CylinderGeometry(0.22, 0.32, 9, 7, 6).toNonIndexed();
  trunk.translate(0, 4.5, 0);
  const tp = trunk.getAttribute('position');
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + Math.pow(tp.getY(i) / 9, 2) * 0.8);
  trunk.computeVertexNormals();

  // Corona en tres pisos: hojas nuevas tiesas, las de en medio arqueadas y la falda seca colgando
  const leaves: THREE.BufferGeometry[] = [];
  const green = new THREE.Color(PALETTE.palm);
  const dry = new THREE.Color(PALETTE.palmDry);
  const rnd = createRandom(77);
  const tiers = [
    { count: 9, lift: 1.05, arch: 1.3, length: 3, tint: green },
    { count: 15, lift: 0.5, arch: 2.3, length: 3.7, tint: green },
    { count: 13, lift: -0.15, arch: 2.6, length: 3.3, tint: green.clone().lerp(dry, 0.3) },
    { count: 12, lift: -0.95, arch: 1.2, length: 2.6, tint: dry },
  ];
  for (const tier of tiers)
    for (let i = 0; i < tier.count; i++) {
      const leaf = new THREE.PlaneGeometry(1.5, tier.length, 2, 6);
      const p = leaf.getAttribute('position');
      for (let k = 0; k < p.count; k++) {
        const y = p.getY(k) + tier.length / 2; // 0 en la base
        const t = y / tier.length;
        // Las pinnas caen a los lados del nervio
        p.setZ(k, -t * t * tier.arch - Math.abs(p.getX(k)) * 0.45);
        p.setY(k, y);
      }
      leaf.computeVertexNormals();
      leaf.rotateX(-Math.PI / 2 + Math.max(-1.1, tier.lift));
      // rotateX deja la hoja hacia -z; se tumba y se reparte en círculo
      leaf.rotateY(((i + rnd.range(-0.3, 0.3)) / tier.count) * Math.PI * 2);
      leaf.translate(0.8, 9, 0);
      const shade = tier.tint.clone().multiplyScalar(rnd.range(0.8, 1.2));
      leaf.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3).map((_, c) => [shade.r, shade.g, shade.b][c % 3]), 3));
      leaves.push(leaf);
    }
  const crown = mergeGeometries(leaves)!;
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
  const attempts = 8000 * density;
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
  const leaves = leafMaterial(createFoliageTexture());
  const shrubShape = foliage([{ at: [0, 0.1, 0], size: [0.8, 0.8, 0.8] }], 30, 0.85, 3);
  const shrubMesh = new THREE.InstancedMesh(shrubShape, leaves, shrubs.length);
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

  // Hierba seca, que da el color pajizo de la ladera
  const tufts: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < 15000 * density; i++) {
    const x = rnd.range(WORLD.minX + 2, WORLD.maxX - 2);
    const z = rnd.range(WORLD.minZ + 2, 30);
    if (fbm(x * 0.09 + 40, z * 0.09, 3) < rnd.range(-0.35, 0.3) || !isFree(x, z)) continue;
    tufts.push({ x, z, s: rnd.range(0.35, 0.85) });
  }
  const blades = [0, 1, 2].map((i) => {
    const g = new THREE.PlaneGeometry(1.1, 0.8).translate(0, 0.36, 0).rotateY((i * Math.PI) / 3);
    const normals = g.getAttribute('normal');
    for (let k = 0; k < normals.count; k++) normals.setXYZ(k, 0, 1, 0);
    return g;
  });
  const grass = new THREE.InstancedMesh(mergeGeometries(blades)!, leafMaterial(createGrassTexture(), false, 0.5), tufts.length);
  blades.forEach((g) => g.dispose());
  tufts.forEach((s, i) => {
    q.setFromAxisAngle(up, rnd.range(0, 6.28));
    m.compose(new THREE.Vector3(s.x, field.sample(s.x, s.z) - 0.04, s.z), q, new THREE.Vector3(s.s, s.s * rnd.range(0.7, 1.2), s.s));
    grass.setMatrixAt(i, m);
    grass.setColorAt(i, tint.set(rnd.pick(PALETTE.grass)).multiplyScalar(rnd.range(1.1, 1.6)));
  });
  grass.receiveShadow = true;
  group.add(grass);

  // Árboles: copa de cuatro bolas sobre un tronco corto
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
  const canopy = foliage(
    [
      { at: [0, 2.9, 0], size: [2, 1.5, 2] },
      { at: [1.5, 2.2, 0.7], size: [1.5, 1.2, 1.5] },
      { at: [-1.3, 2.3, -0.9], size: [1.5, 1.2, 1.4] },
      { at: [-0.3, 2, 1.5], size: [1.3, 1, 1.2] },
    ],
    64, 1.25, 11,
  );
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 2.2, 6).translate(0, 1.1, 0);
  const canopyMesh = new THREE.InstancedMesh(canopy, leaves, trees.length);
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
  const inBlock = (palm: (typeof PALMS)[number]) => {
    const { x, z } = toWorld(palm.at);
    return x > WORLD.minX + 3 && x < WORLD.maxX - 3 && z > WORLD.minZ + 3;
  };
  const palms = PALMS.filter(inBlock).map((palm) => {
    const c = toWorld(palm.at);
    return { at: new THREE.Vector3(c.x, field.sample(c.x, c.z) - 0.1, c.z), height: palm.height, crown: palm.crown };
  });
  const palmTrunk = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: PALETTE.trunk, roughness: 0.9 }), palms.length);
  const palmCrown = new THREE.InstancedMesh(crown, leafMaterial(createFrondTexture()), palms.length);
  palms.forEach((p, i) => {
    q.setFromAxisAngle(up, rnd.range(0, 6.28));
    // El tronco crece; la copa, menos
    const tall = p.height / 9;
    const wide = p.crown ?? 0.45 + 0.4 * Math.min(1, tall);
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
  const mesh = new THREE.InstancedMesh(wing, new THREE.MeshStandardMaterial({ color: '#cfccc2', side: THREE.DoubleSide, roughness: 0.8 }), count);
  const rnd = createRandom(31);
  const birds = Array.from({ length: count }, () => ({
    cx: rnd.range(20, 55),
    cz: rnd.range(15, 40),
    r: rnd.range(8, 20),
    y: rnd.range(14, 30),
    speed: rnd.range(0.12, 0.22) * (rnd.chance(0.5) ? 1 : -1),
    phase: rnd.range(0, Math.PI * 2),
  }));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const scale = new THREE.Vector3(0.6, 0.6, 0.6);
  const update = (time: number) => {
    birds.forEach((b, i) => {
      const a = b.phase + time * b.speed;
      const flap = Math.sin(time * 5 + b.phase) * 0.35;
      e.set(0, -a + (b.speed > 0 ? 0 : Math.PI), (b.speed > 0 ? -1 : 1) * 0.25 + flap * 0.1);
      q.setFromEuler(e);
      scale.set(0.6, 0.6 * (1 + flap), 0.6);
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
