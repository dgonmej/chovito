/*
 * El Atlántico: una superficie con oleaje (suma de ondas), rizos finos calculados en cada píxel, color que pasa del
 * azul del fondo al turquesa junto a la orilla, agua transparente donde cubre poco, reflejo del cielo (Fresnel), brillo del
 * sol y espuma blanca donde el agua choca contra las rocas y en las olas que rompen al llegar a la costa.
 * El mar se corta con el bloque: en los cantos se ve el agua en sección, del oleaje al fondo.
 * La espuma sabe dónde está la orilla por un mapa de alturas del terreno (y de las rocas sueltas).
 */
import * as THREE from 'three';
import { BUOY, WORLD } from './layout.ts';
import { noise2 } from './noise.ts';
import { blockEdge, type Heightfield } from './terrain.ts';
import { PALETTE } from './palette.ts';

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uShore;
  uniform vec4 uShoreRect;
  varying vec3 vWorld;
  varying vec3 vWaveNormal;
  varying float vGround;
  // 0 en la superficie; en los cantos, 1 arriba y 2 en el fondo
  attribute float aSide;
  varying float vSide;

  // Ondas: dirección (xy), longitud de onda (z) y amplitud (w)
  const vec4 W[4] = vec4[4](
    vec4(-0.8, -0.6, 46.0, 0.26),
    vec4(-0.5, -0.9, 23.0, 0.13),
    vec4(-1.0, -0.2, 13.0, 0.07),
    vec4(-0.2, -1.0, 8.0, 0.035)
  );

  float groundAt(vec2 p) {
    vec2 uv = (p - uShoreRect.xy) / uShoreRect.zw;
    return texture2D(uShore, clamp(uv, 0.0, 1.0)).r;
  }

  void main() {
    vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
    float ground = groundAt(p.xz);
    // Junto a la orilla las olas se acortan, para no atravesar las rocas
    float damp = smoothstep(0.0, 7.0, -ground);
    float h = 0.0;
    vec2 grad = vec2(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 dir = normalize(W[i].xy);
      float k = 6.28318 / W[i].z;
      float c = sqrt(9.8 / k);
      float f = k * (dot(dir, p.xz) - c * uTime);
      h += W[i].w * sin(f);
      grad += W[i].w * k * dir * cos(f);
    }
    h *= mix(0.06, 1.0, damp);
    grad *= mix(0.2, 1.0, damp);
    p.y += h;
    vWorld = p;
    vGround = ground;
    vWaveNormal = normalize(vec3(-grad.x, 1.0, -grad.y));
    // El corte llega hasta el fondo, no hasta las rocas sueltas: dejarían una rendija
    if (aSide > 1.5) p.y = min(position.y, h);
    vWorld.y = p.y;
    vSide = aSide;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uShore;
  uniform vec4 uShoreRect;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform float uDetail;
  varying vec3 vWorld;
  varying vec3 vWaveNormal;
  varying float vGround;
  varying float vSide;

  // El ruido va calculado en una textura: cuatro octavas (r), su pendiente (gb) y una octava suelta (a)
  uniform sampler2D uNoise;
  vec4 grainAt(vec2 p) { return texture2D(uNoise, p / NOISE_CELLS); }
  float noise(vec2 p) { return grainAt(p).a; }
  float fbm(vec2 p) { return grainAt(p).r; }
  // Rizos: pendiente de dos capas de ruido que se mueven en direcciones distintas
  vec2 ripples(vec2 p) {
    vec2 a = p * 0.35 + vec2(uTime * 0.06, uTime * 0.1);
    vec2 b = p * 0.9 - vec2(uTime * 0.12, -uTime * 0.05);
    return grainAt(a).gb + 0.5 * grainAt(b).gb;
  }

  // Encaje de espuma: hilos que se abren y se cierran
  float lace(vec2 p) {
    vec2 warp = vec2(fbm(p * 0.8 + uTime * 0.05), fbm(p * 0.8 + 4.3 - uTime * 0.04)) * 1.6;
    float a = 1.0 - abs(noise(p * 1.3 + warp) * 2.0 - 1.0);
    float b = 1.0 - abs(noise(p * 3.1 - warp + 9.0) * 2.0 - 1.0);
    return a * 0.62 + b * 0.38;
  }

  void main() {
    // El agua en sección, en los cantos del bloque
    if (vSide > 0.5) {
      float down = smoothstep(0.4, -7.0, vWorld.y);
      vec3 cut = mix(mix(uShallow, uMid, 0.8), uDeep * 0.8, down);
      gl_FragColor = vec4(cut, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }
    vec3 viewDir = normalize(cameraPosition - vWorld);
    float dist = length(cameraPosition - vWorld);
    // Los rizos se suavizan con la distancia, para no centellear
    float detail = uDetail * (1.0 - 0.45 * smoothstep(60.0, 300.0, dist));
    vec2 r = ripples(vWorld.xz) * 0.24 * detail;
    vec3 n = normalize(vWaveNormal + vec3(-r.x, 0.0, -r.y));

    float depth = vWorld.y - vGround;
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, viewDir), 0.0), 5.0);
    vec3 refl = reflect(-viewDir, n);
    vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(clamp(refl.y, 0.0, 1.0), 0.45));

    // Color del agua: turquesa donde cubre poco, con manchas más claras y más oscuras mar adentro
    float patches = fbm(vWorld.xz * 0.035 + uTime * 0.01);
    vec3 body = mix(uMid, uDeep, smoothstep(0.35, 0.62, patches));
    float shelf = depth + (patches - 0.5) * 3.5;
    body = mix(uShallow, body, smoothstep(0.6, 6.5, shelf));
    // Las caras de las olas: claras las que miran al sol, oscuras las otras
    float face = dot(n.xz, uSunDir.xz);
    vec3 color = body * (1.0 + clamp(face * 2.6, -0.5, 0.9));
    color = mix(color, sky, fresnel * 0.6);

    // Brillo del sol, en chispas
    float glint = max(dot(refl, uSunDir), 0.0);
    color += uSunColor * (pow(glint, 600.0) * 4.0 + pow(glint, 60.0) * 0.14);

    // Espuma: pegada a la roca, en las olas que rompen y en el encaje que dejan al retirarse
    float wide = fbm(vWorld.xz * 0.16 + vec2(uTime * 0.05, 0.0));
    float threads = lace(vWorld.xz * 0.75);
    float reach = 0.1 + 1.3 * wide;
    float edge = 1.0 - smoothstep(reach * 0.25, reach, depth);
    float phase = sin(depth * 2.1 + uTime * 1.1 + wide * 7.0);
    float breaker = smoothstep(0.5, 1.0, phase) * (1.0 - smoothstep(0.8, 2.6, depth)) * smoothstep(0.1, 0.5, depth);
    float wash = (1.0 - smoothstep(0.4, 3.4 * wide + 0.6, depth)) * 0.75;
    float foam = max(edge * smoothstep(0.5, 0.74, threads + edge * 0.14), max(breaker * smoothstep(0.5, 0.72, threads + breaker * 0.2), wash * smoothstep(0.7, 0.86, threads)));
    // Algún borreguillo suelto mar adentro
    foam = max(foam, smoothstep(0.83, 0.9, threads) * smoothstep(0.6, 0.72, fbm(vWorld.xz * 0.11 - uTime * 0.04)) * 0.45);
    float lit = 0.8 + 0.25 * max(dot(n, uSunDir), 0.0);
    color = mix(color, uFoam * lit, foam * 0.94);

    // Donde cubre poco se ve el fondo
    float alpha = max(mix(0.25, 1.0, smoothstep(0.0, 2.4, depth)), max(foam, fresnel));
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Lado de la textura de ruido, en celdas (se repite sin junta) y en píxeles */
const NOISE_CELLS = 24;
const NOISE_SIZE = 512;

/** Cuatro octavas de ruido, su pendiente y una octava suelta, para no calcularlas en cada píxel y fotograma */
function buildNoiseTexture() {
  const n = NOISE_SIZE;
  const wrap = (v: number, period: number) => ((v % period) + period) % period;
  // Ruido que se repite cada `period` celdas: se funden los bordes con los del otro lado
  const tiled = (x: number, y: number, period: number, seed: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = x - xi;
    const v = y - yi;
    const fx = u * u * (3 - 2 * u);
    const fy = v * v * (3 - 2 * v);
    const at = (i: number, j: number) => noise2(wrap(i, period) + seed, wrap(j, period) + seed);
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * fx;
    const bottom = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * fx;
    return top + (bottom - top) * fy;
  };
  const sum = new Float32Array(n * n);
  const data = new Uint16Array(n * n * 4);
  const half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * NOISE_CELLS;
      const y = ((j + 0.5) / n) * NOISE_CELLS;
      const first = tiled(x, y, NOISE_CELLS, 0);
      let total = 0.5 * first;
      for (let o = 1; o < 4; o++) total += 0.5 ** (o + 1) * tiled(x * 2 ** o, y * 2 ** o, NOISE_CELLS * 2 ** o, o * 1000);
      sum[j * n + i] = total;
      data[(j * n + i) * 4 + 3] = half(first);
    }
  // La pendiente, a tres píxeles: más fina centellearía
  const reach = 3;
  const run = (reach / n) * NOISE_CELLS;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      data[k * 4] = half(sum[k]);
      data[k * 4 + 1] = half((sum[j * n + ((i + reach) % n)] - sum[k]) / run);
      data[k * 4 + 2] = half((sum[((j + reach) % n) * n + i] - sum[k]) / run);
    }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** Las mismas ondas que en el sombreador, para lo que flota */
const WAVES = [[-0.8, -0.6, 46, 0.26], [-0.5, -0.9, 23, 0.13], [-1, -0.2, 13, 0.07], [-0.2, -1, 8, 0.035]];
function swell(x: number, z: number, time: number) {
  let height = 0;
  let slopeX = 0;
  let slopeZ = 0;
  for (const [dx, dz, length, amplitude] of WAVES) {
    const size = Math.hypot(dx, dz);
    const k = (2 * Math.PI) / length;
    const f = k * ((dx * x + dz * z) / size - Math.sqrt(9.8 / k) * time);
    height += amplitude * Math.sin(f);
    slopeX += (amplitude * k * dx * Math.cos(f)) / size;
    slopeZ += (amplitude * k * dz * Math.cos(f)) / size;
  }
  return { height, slopeX, slopeZ };
}

/** La boya blanca, que cabecea con el oleaje */
export function buildBuoy() {
  const group = new THREE.Group();
  group.name = 'boya';
  const white = new THREE.MeshStandardMaterial({ color: PALETTE.wall.white, roughness: 0.5 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.8, 24, 16), white);
  body.scale.y = 0.85;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.3, 14), white);
  neck.position.y = 0.76;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.04, 8, 18), new THREE.MeshStandardMaterial({ color: PALETTE.metal, roughness: 0.6 }));
  ring.position.y = 1.04;
  group.add(body, neck, ring);
  const update = (time: number) => {
    const { height, slopeX, slopeZ } = swell(BUOY.x, BUOY.z, time);
    group.position.set(BUOY.x, height + 0.22, BUOY.z);
    group.rotation.set(slopeZ * 1.6, 0, -slopeX * 1.6);
  };
  update(0);
  return { group, update };
}

export function buildShoreTexture(field: Heightfield) {
  const data = new Uint16Array(field.cols * field.rows);
  for (let i = 0; i < data.length; i++) data[i] = THREE.DataUtils.toHalfFloat(field.shoreHeights[i]);
  const texture = new THREE.DataTexture(data, field.cols, field.rows, THREE.RedFormat, THREE.HalfFloatType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** La superficie del bloque, sin los trozos que quedan bajo tierra, y los cantos con el agua en sección */
function seaGeometry(field: Heightfield, segments: number) {
  const width = WORLD.maxX - WORLD.minX;
  const depth = WORLD.maxZ - WORLD.minZ;
  const cols = segments + 1;
  const rows = Math.round((segments * depth) / width) + 1;
  const positions: number[] = [];
  const sides: number[] = [];
  const index: number[] = [];
  const dry: boolean[] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = WORLD.minX + (width * i) / (cols - 1);
      const z = WORLD.minZ + (depth * j) / (rows - 1);
      // El borde vuela un poco sobre el corte, para que no quede una junta por la que se vea el fondo de la página
      const lip = (k: number, last: number) => (k === 0 ? -0.05 : k === last ? 0.05 : 0);
      positions.push(x + lip(i, cols - 1), 0, z + lip(j, rows - 1));
      sides.push(0);
      dry.push(field.sample(x, z) > 1.2);
    }
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      const c = a + cols;
      if (dry[a] && dry[a + 1] && dry[c] && dry[c + 1]) continue;
      index.push(a, c, a + 1, a + 1, c, c + 1);
    }
  for (const side of blockEdge(field)) {
    const first = positions.length / 3;
    // Un pelo por fuera de la roca cortada, también en las esquinas, para que las dos caras se toquen
    const out = (v: number, min: number, max: number) => (v <= min + 0.001 ? min - 0.02 : v >= max - 0.001 ? max + 0.02 : v);
    for (const p of side)
      for (const level of [1, 2]) {
        positions.push(out(p.x, WORLD.minX, WORLD.maxX), level === 2 ? p.ground : 0, out(p.z, WORLD.minZ, WORLD.maxZ));
        sides.push(level);
      }
    for (let i = 0; i < side.length - 1; i++) {
      if (side[i].ground > 0.8 && side[i + 1].ground > 0.8) continue;
      const a = first + i * 2;
      index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1));
  geometry.setIndex(index);
  return geometry;
}

export function buildOcean(field: Heightfield, segments: number, detail: number) {
  const shore = buildShoreTexture(field);
  const noise = buildNoiseTexture();
  const geometry = seaGeometry(field, segments);

  const uniforms = THREE.UniformsUtils.merge([
    {
      uTime: { value: 0 },
      uShore: { value: shore },
      uNoise: { value: noise },
      uShoreRect: { value: new THREE.Vector4(WORLD.minX, WORLD.minZ, WORLD.maxX - WORLD.minX, WORLD.maxZ - WORLD.minZ) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(PALETTE.sun) },
      uDeep: { value: new THREE.Color(PALETTE.waterDeep) },
      uMid: { value: new THREE.Color(PALETTE.waterMid) },
      uShallow: { value: new THREE.Color(PALETTE.waterShallow) },
      uFoam: { value: new THREE.Color(PALETTE.foam) },
      uSkyZenith: { value: new THREE.Color('#5d86ad') },
      uSkyHorizon: { value: new THREE.Color('#c9d6df') },
      uDetail: { value: detail },
    },
  ]);
  // Las texturas no se clonan al fusionar uniformes
  uniforms.uShore.value = shore;
  uniforms.uNoise.value = noise;

  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, defines: { NOISE_CELLS: NOISE_CELLS.toFixed(1) } });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'mar';
  mesh.frustumCulled = false;
  return {
    mesh,
    material,
    setTime: (t: number) => {
      material.uniforms.uTime.value = t;
    },
    setSun: (dir: THREE.Vector3) => material.uniforms.uSunDir.value.copy(dir).normalize(),
    dispose: () => {
      shore.dispose();
      noise.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
