/*
 * Reconstrucción 3D de Cho Vito: módulo independiente.
 *
 *   import { mountChoVito } from './reconstruction/index.ts';
 *   const scene = mountChoVito(document.querySelector('#chovito-3d'));
 *   await scene.ready;      // true si se ha podido dibujar
 *   scene.setView('sea');   // 'aerial' | 'coast' | 'houses' | 'sea'
 *   scene.dispose();        // al desmontar: libera la GPU y quita todo del DOM
 *
 * Se dibuja dentro de un Shadow DOM, ocupa el tamaño de su contenedor y no toca los estilos de la página.
 */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { buildHouses } from './houses.ts';
import { BOUNDS, FRAME, MARKERS, VIEWS } from './layout.ts';
import { buildBuoy, buildOcean } from './ocean.ts';
import { PALETTE } from './palette.ts';
import { qualitySettings } from './quality.ts';
import { buildRocks } from './rocks.ts';
import { disposeScene, mountStage, type ChoVitoOptions, type ChoVitoScene, type StageBuild, type StageContext } from './stage.ts';
import { buildTerrain, Heightfield, groundHeight } from './terrain.ts';
import { buildGulls, buildVegetation } from './vegetation.ts';

export { VIEWS, type ViewName } from './layout.ts';
export type { QualityLevel } from './quality.ts';
export type { ChoVitoOptions, ChoVitoScene } from './stage.ts';

export function mountChoVito(container: HTMLElement, options: ChoVitoOptions = {}): ChoVitoScene {
  return mountStage(container, options, {
    texts: { region: 'Reconstrucción en 3D de Cho Vito', loading: 'Levantando el poblado…' },
    views: VIEWS,
    bounds: BOUNDS,
    frame: FRAME,
    markers: MARKERS,
    paper: true,
    portraitFov: 72,
    build,
  });
}

async function build({ canvas, progress, onDispose }: StageContext, options: ChoVitoOptions): Promise<StageBuild> {
  const q = qualitySettings(options.quality ?? 'auto');
  const steps = 7;
  let done = 0;
  const step = (label: string) => progress(++done / steps, label);
  await progress(0.04, 'Preparando el relieve');

  /* Motor */
  const r = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, alpha: true, powerPreference: 'high-performance' });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 0.6;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  // Nada de lo que da sombra se mueve: se calcula una vez
  r.shadowMap.autoUpdate = false;
  r.shadowMap.needsUpdate = true;
  onDispose(() => {
    r.setAnimationLoop(null);
    r.dispose();
    r.forceContextLoss();
  });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 900);
  onDispose(() => disposeScene(scene));

  /* Sol y luz del cielo. El cielo no se ve: la escena es un bloque sobre el papel de la página */
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 43), THREE.MathUtils.degToRad(70));
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(9000);
  envSky.material.uniforms.sunPosition.value.copy(sunDir);
  envScene.add(envSky);
  let env: THREE.WebGLRenderTarget | null = null;
  const lightFromSky = () => {
    env?.dispose();
    const pmrem = new THREE.PMREMGenerator(r);
    env = pmrem.fromScene(envScene, 0, 1, 10000);
    scene.environment = env.texture;
    pmrem.dispose();
  };
  lightFromSky();
  scene.environmentIntensity = 0.16;
  envSky.geometry.dispose();
  envSky.material.dispose();
  onDispose(() => env?.dispose());

  scene.add(new THREE.HemisphereLight(PALETTE.skyLight, PALETTE.groundLight, 1.15));
  const sun = new THREE.DirectionalLight(PALETTE.sun, 3.6);
  sun.position.copy(sunDir).multiplyScalar(220);
  sun.castShadow = true;
  sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
  Object.assign(sun.shadow.camera, { left: -108, right: 108, top: 92, bottom: -92, near: 60, far: 380 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);
  await step('Dibujando la costa');

  /* Terreno, rocas, casas, vegetación y mar */
  const field = new Heightfield(q.terrainCell);
  scene.add(buildTerrain(field, q.textureSize));
  await step('Colocando las rocas');
  scene.add(buildRocks(field, q.density, q.textureSize));
  await step('Levantando las casas');
  scene.add(buildHouses(field, q.textureSize));
  await step('Plantando la ladera');
  scene.add(buildVegetation(field, q.density));
  await step('Llenando el mar');
  const ocean = buildOcean(field, q.oceanSegments, q.waterDetail);
  ocean.setSun(sunDir);
  scene.add(ocean.mesh);
  onDispose(ocean.dispose);
  const gulls = buildGulls(q.gulls);
  const buoy = buildBuoy();
  scene.add(gulls.mesh, buoy.group);
  await step('Ajustando la cámara');

  return {
    renderer: r,
    scene,
    camera,
    groundAt: (x, z) => groundHeight(field, x, z),
    setTime: (seconds) => {
      ocean.setTime(seconds);
      gulls.update(seconds);
      buoy.update(seconds);
    },
    maxPixelRatio: q.maxPixelRatio,
    // Las sombras y la luz del cielo se dibujan una sola vez
    onContextRestored: () => {
      lightFromSky();
      r.shadowMap.needsUpdate = true;
    },
  };
}
