/*
 * El Atlántico: una superficie con oleaje (suma de ondas), rizos finos calculados en cada píxel, color que pasa del
 * azul casi negro del fondo al verde azulado junto a la orilla, reflejo del cielo (Fresnel), brillo del sol y espuma
 * blanca donde el agua choca contra las rocas y en las olas que rompen al llegar a la costa.
 * La espuma sabe dónde está la orilla por un mapa de alturas del terreno (y de las rocas sueltas).
 */
import * as THREE from 'three';
import { WORLD } from './layout.ts';
import { PALETTE } from './palette.ts';
import type { Heightfield } from './terrain.ts';

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uShore;
  uniform vec4 uShoreRect;
  varying vec3 vWorld;
  varying vec3 vWaveNormal;
  varying float vGround;
  #include <fog_pars_vertex>

  // Ondas: dirección (xy), longitud de onda (z) y amplitud (w)
  const vec4 W[4] = vec4[4](
    vec4(-0.8, -0.6, 46.0, 0.26),
    vec4(-0.5, -0.9, 23.0, 0.13),
    vec4(-1.0, -0.2, 13.0, 0.07),
    vec4(-0.2, -1.0, 8.0, 0.035)
  );

  float groundAt(vec2 p) {
    vec2 uv = (p - uShoreRect.xy) / uShoreRect.zw;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -30.0;
    return texture2D(uShore, uv).r;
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
    vec4 mvPosition = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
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
  #include <fog_pars_fragment>

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; }
    return s;
  }
  // Rizos: pendiente de dos capas de ruido que se mueven en direcciones distintas
  vec2 ripples(vec2 p) {
    float e = 0.15;
    vec2 a = p * 0.35 + vec2(uTime * 0.06, uTime * 0.1);
    vec2 b = p * 0.9 - vec2(uTime * 0.12, -uTime * 0.05);
    float n0 = fbm(a) + 0.5 * fbm(b);
    float nx = fbm(a + vec2(e, 0.0)) + 0.5 * fbm(b + vec2(e, 0.0));
    float nz = fbm(a + vec2(0.0, e)) + 0.5 * fbm(b + vec2(0.0, e));
    return vec2(nx - n0, nz - n0) / e;
  }

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorld);
    float dist = length(cameraPosition - vWorld);
    // Los rizos se apagan con la distancia, para no centellear
    float detail = uDetail * (1.0 - smoothstep(60.0, 600.0, dist));
    vec2 r = ripples(vWorld.xz) * 0.22 * detail;
    vec3 n = normalize(vWaveNormal + vec3(-r.x, 0.0, -r.y));

    float depth = vWorld.y - vGround;
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, viewDir), 0.0), 5.0);
    vec3 refl = reflect(-viewDir, n);
    vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(clamp(refl.y, 0.0, 1.0), 0.45));

    // Color del agua: más claro y verdoso donde hay poco fondo
    float swell = fbm(vWorld.xz * 0.012 + uTime * 0.01);
    vec3 body = mix(uMid, uDeep, smoothstep(0.35, 0.75, swell));
    body = mix(uShallow, body, smoothstep(0.5, 11.0, depth));
    // Luz que entra por la cara de la ola
    float sss = pow(max(dot(viewDir, -uSunDir), 0.0), 3.0) * max(vWorld.y + 0.2, 0.0) * 0.25;
    body += uShallow * sss;
    float diffuse = max(dot(n, uSunDir), 0.0) * 0.18 + 0.82;
    vec3 color = mix(body * diffuse, sky, fresnel * 0.7);

    // Brillo del sol sobre el agua
    float spec = pow(max(dot(refl, uSunDir), 0.0), 900.0) * 6.0 + pow(max(dot(refl, uSunDir), 0.0), 80.0) * 0.22;
    color += uSunColor * spec;

    // Espuma: borde pegado a la roca y olas que rompen al llegar
    float fn = fbm(vWorld.xz * 0.45 + vec2(uTime * 0.15, -uTime * 0.08));
    float fn2 = noise(vWorld.xz * 2.2 - uTime * 0.3);
    float edge = 1.0 - smoothstep(0.0, 0.5 + 1.1 * fn, depth);
    float band = sin(depth * 1.25 + uTime * 1.6 + fn * 3.0);
    float breaking = smoothstep(0.55, 0.95, band) * (1.0 - smoothstep(0.6, 5.0, depth)) * smoothstep(0.0, 0.3, depth);
    float trail = (1.0 - smoothstep(0.0, 3.2, depth)) * smoothstep(0.45, 0.8, fn) * 0.6;
    float foam = clamp(max(edge, max(breaking, trail)) * smoothstep(0.25, 0.6, fn2 * 0.6 + fn * 0.7), 0.0, 1.0);
    color = mix(color, uFoam * (0.85 + 0.15 * diffuse), foam * 0.92);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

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

export function buildOcean(field: Heightfield, segments: number, detail: number) {
  const shore = buildShoreTexture(field);
  // Hasta el horizonte, con los vértices más juntos en el centro, donde rompen las olas
  const reach = 4600;
  const geometry = new THREE.PlaneGeometry(2, 2, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const spread = (v: number) => Math.sign(v) * (Math.abs(v) * 260 + Math.pow(Math.abs(v), 5) * (reach - 260));
  for (let i = 0; i < position.count; i++) position.setXYZ(i, 40 + spread(position.getX(i)), 0, 40 + spread(position.getZ(i)));

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uShore: { value: shore },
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
  // La textura no se clona al fusionar uniformes
  uniforms.uShore.value = shore;

  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, fog: true });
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
      geometry.dispose();
      material.dispose();
    },
  };
}
