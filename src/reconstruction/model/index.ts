/*
 * La maqueta: un modelo de Cho Vito generado con inteligencia artificial (Tripo), con el mar animado. Es el segundo modo
 * de la página 3D y se carga aparte, solo si se pide.
 *
 *   import { mountChoVitoModel } from './reconstruction/model/index.ts';
 *   const scene = mountChoVitoModel(document.querySelector('#maqueta'));
 *
 * Se maneja igual que la reconstrucción (ver ../index.ts). No sigue el plano real: es una pieza de ambiente.
 * Los archivos salen de scripts/scale-model.mjs.
 */
import * as THREE from 'three';
import type { MarkerSpec, ViewName, ViewSpec } from '../layout.ts';
import { PALETTE } from '../palette.ts';
import { qualitySettings } from '../quality.ts';
import { disposeScene, mountStage, type ChoVitoOptions, type ChoVitoScene, type StageBuild, type StageContext } from '../stage.ts';
import { unpackModel, type ModelPart } from './unpack.ts';
import geometryUrl from './scale-model.bin?url';
import textureUrl from './scale-model.webp?url';

/** Metros aproximados por unidad del modelo (que va de -1 a 1), para que el oleaje y la cámara tengan medidas normales */
const SCALE = 75;

const VIEWS: Record<ViewName, ViewSpec> = {
  aerial: { label: 'Vista aérea', position: [128, 84, 92], target: [0, 2, 0], fit: true },
  coast: { label: 'La costa', position: [64, 36, 88], target: [-4, 2, 2] },
  houses: { label: 'Las casas', position: [42, 24, 22], target: [-14, 8, -8] },
  sea: { label: 'Desde el mar', position: [104, 27, -4], target: [-12, 3, 0] },
};

/** Los mismos lugares que en la reconstrucción, donde los pone el modelo */
const MARKERS: MarkerSpec[] = [
  { label: 'La plaza', at: [-14, 8, 12], go: { position: [16, 19, 24], target: [-15, 6, 10] } },
  { label: 'Las casas del risco', at: [-19, 15.5, -25], go: { position: [14, 18, -6], target: [-18, 9, -21] } },
  { label: 'La cala', at: [-3, 0.5, 2], below: true, go: { position: [24, 16, 22], target: [-9, 3, 1] } },
];

const BOUNDS = {
  target: { minX: -45, maxX: 45, minY: 0, maxY: 25, minZ: -70, maxZ: 70 },
  // Más cerca, las casas del modelo se deshacen
  minDistance: 34,
  maxDistance: 260,
  maxPolarAngle: 1.5,
};

/** La maqueta entera, para encuadrarla */
const FRAME = { min: [-48, -14, -75], max: [48, 28, 75] } as const;

export function mountChoVitoModel(container: HTMLElement, options: ChoVitoOptions = {}): ChoVitoScene {
  return mountStage(container, options, {
    texts: { region: 'Maqueta en 3D de Cho Vito', loading: 'Trayendo la maqueta…' },
    views: VIEWS,
    bounds: BOUNDS,
    frame: FRAME,
    markers: MARKERS,
    paper: true,
    portraitFov: 68,
    build,
  });
}

async function build({ canvas, progress, onDispose }: StageContext, options: ChoVitoOptions): Promise<StageBuild> {
  const q = qualitySettings(options.quality ?? 'auto');
  const abort = new AbortController();
  onDispose(() => abort.abort());
  await progress(0.04, 'Descargando el modelo');

  const texture = new THREE.TextureLoader().loadAsync(textureUrl);
  // Si se desmonta o falla la geometría antes de que llegue, se libera igual
  texture.catch(() => {});
  onDispose(() => void texture.then((t) => t.dispose(), () => {}));
  const response = await fetch(geometryUrl, { signal: abort.signal });
  if (!response.ok) throw new Error(`la maqueta no está (${response.status})`);
  const { land, sea } = await unpackModel(response);
  await progress(0.6, 'Extendiendo el mar');
  const map = await texture;
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false;
  await progress(0.8, 'Colocando las casas');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  onDispose(() => {
    renderer.setAnimationLoop(null);
    renderer.dispose();
    renderer.forceContextLoss();
  });
  map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // Sin cielo ni horizonte: la maqueta descansa sobre el papel de la página
  const scene = new THREE.Scene();
  onDispose(() => disposeScene(scene));
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 1200);
  scene.add(new THREE.HemisphereLight(PALETTE.skyLight, PALETTE.groundLight, 1.6));
  const sunDir = new THREE.Vector3(0.62, 0.72, 0.31).normalize();
  const sun = new THREE.DirectionalLight(PALETTE.sun, 2.6);
  sun.position.copy(sunDir).multiplyScalar(300);
  scene.add(sun);

  // El nivel del mar es la altura más común de su malla: se lleva a cero
  const seaLevel = medianHeight(sea);
  const group = new THREE.Group();
  group.name = 'maqueta';
  group.scale.setScalar(SCALE);
  group.position.y = -seaLevel * SCALE;
  scene.add(group);

  const landGeometry = partGeometry(land);
  landGeometry.setAttribute('normal', new THREE.BufferAttribute(land.normals!, 3, true));
  const landMesh = new THREE.Mesh(landGeometry, landMaterial(map));
  const seaGeometry = partGeometry(sea);
  seaGeometry.setAttribute('aSea', new THREE.BufferAttribute(sea.mask!, 1, true));
  // Las normales del mar las pone el oleaje; estas son las de un mar en calma
  const flat = new Int8Array(sea.mask!.length * 3);
  for (let i = 1; i < flat.length; i += 3) flat[i] = 127;
  seaGeometry.setAttribute('normal', new THREE.BufferAttribute(flat, 3, true));
  const time = { value: 0 };
  const seaMesh = new THREE.Mesh(seaGeometry, seaMaterial(map, time));
  group.add(landMesh, seaMesh);

  return {
    renderer,
    scene,
    camera,
    groundAt: groundLookup(land, seaLevel),
    setTime: (seconds) => (time.value = seconds),
    maxPixelRatio: q.maxPixelRatio,
  };
}

function partGeometry(part: ModelPart) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(part.positions, 3, true));
  geometry.setAttribute('uv', new THREE.BufferAttribute(part.uvs, 2, true));
  geometry.setIndex(new THREE.BufferAttribute(part.indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

function medianHeight({ positions }: ModelPart) {
  const heights = new Int16Array(positions.length / 3);
  for (let i = 0; i < heights.length; i++) heights[i] = positions[i * 3 + 1];
  heights.sort();
  return heights[heights.length >> 1] / 32767;
}

/** Altura máxima del modelo por casillas, para que la cámara no lo atraviese */
function groundLookup({ positions }: ModelPart, seaLevel: number) {
  const cells = 96;
  const top = new Float32Array(cells * cells).fill(-Infinity);
  const cell = (v: number) => Math.floor(((v + 1) / 2) * cells);
  for (let i = 0; i < positions.length; i += 3) {
    const k = Math.min(cells - 1, cell(positions[i + 2] / 32767)) * cells + Math.min(cells - 1, cell(positions[i] / 32767));
    top[k] = Math.max(top[k], (positions[i + 1] / 32767 - seaLevel) * SCALE);
  }
  return (x: number, z: number) => {
    const i = cell(x / SCALE);
    const j = cell(z / SCALE);
    return i < 0 || j < 0 || i >= cells || j >= cells ? -Infinity : top[j * cells + i];
  };
}

/** La tierra va tal cual, salvo el canto del bloque, donde la textura trae restos de espuma pintada */
function landMaterial(map: THREE.Texture) {
  // Por las dos caras: entre las mallas hay rendijas, y por ellas se vería el papel del fondo
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.92, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 vPlace;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz;')}`;
    shader.fragmentShader = `varying vec3 vPlace;\n${shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n${WALL('vPlace')}`)}`;
  };
  return material;
}

/** Apaga lo claro en las paredes verticales por debajo del nivel del mar */
const WALL = (place: string) => /* glsl */ `
  float upright = 1.0 - smoothstep(0.3, 0.7, abs(normalize(cross(dFdx(${place}), dFdy(${place}))).y));
  float wall = upright * (1.0 - smoothstep(-0.9, -0.2, ${place}.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb, vec3(0.012, 0.014, 0.016)), wall);`;

/**
 * El mar conserva su textura y encima se le añaden oleaje, brillo y espuma que respira. Todo se apaga hacia la orilla
 * (aSea), donde la malla se une con la tierra: así no se nota el corte ni se abren huecos.
 */
function seaMaterial(map: THREE.Texture, time: { value: number }) {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.92 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = /* glsl */ `
      attribute float aSea;
      uniform float uTime;
      varying float vSea;
      varying vec3 vSeaPoint;
      ${shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        vSea = smoothstep(0.45, 0.95, aSea);
        vSeaPoint = (modelMatrix * vec4(position, 1.0)).xyz;
        float swell = 0.16 * sin(dot(vSeaPoint.xz, vec2(0.36, 0.12)) + uTime * 1.5)
          + 0.1 * sin(dot(vSeaPoint.xz, vec2(0.28, -0.4)) + uTime * 1.9 + 1.7);
        transformed.y += swell * vSea / ${SCALE.toFixed(1)};`,
      )}`;
    shader.fragmentShader = /* glsl */ `
      uniform float uTime;
      varying float vSea;
      varying vec3 vSeaPoint;

      // Pendiente del agua: suma de ondas cortas en varias direcciones
      vec2 waterSlope(vec2 p) {
        vec2 g = vec2(0.0);
        vec2 dir = vec2(0.95, 0.31);
        float k = 0.38;
        float a = 0.085;
        for (int i = 0; i < 7; i++) {
          // Deforma el punto con lo ya sumado, para que no se vea una rejilla
          g += dir * a * cos(dot(dir, p + g * 2.2) * k + uTime * sqrt(9.8 * k) * 0.75);
          dir = mat2(-0.737, 0.676, -0.676, -0.737) * dir;
          k *= 1.63;
          a *= 0.86;
        }
        return g;
      }
      ${shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          /* glsl */ `#include <map_fragment>
          ${WALL('vSeaPoint')}
          vec2 slope = waterSlope(vSeaPoint.xz);
          // El canto del bloque también es mar en la malla, pero no lleva oleaje
          float top = abs(normalize(cross(dFdx(vSeaPoint), dFdy(vSeaPoint))).y);
          float open = vSea * smoothstep(0.55, 0.85, top);
          // La espuma ya está pintada en la textura: se aclara y se apaga a ritmo de ola
          float painted = smoothstep(0.12, 0.45, dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)));
          float breath = 0.5 + 0.5 * sin(uTime * 1.1 + dot(vSeaPoint.xz, vec2(0.16, 0.09)) + slope.x * 6.0);
          diffuseColor.rgb *= 1.0 + open * (painted * (breath - 0.45) * 0.7 + (slope.x + slope.y) * 0.9);`,
        )
        .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.3, open * (1.0 - painted));`)
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
          vec3 water = normalize((viewMatrix * vec4(normalize(vec3(-slope.x, 1.0, -slope.y)), 0.0)).xyz);
          normal = normalize(mix(normal, water, open));`,
        )}`;
  };
  return material;
}
