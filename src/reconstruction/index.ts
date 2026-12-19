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
import { CameraRig } from './camera.ts';
import { buildHouses } from './houses.ts';
import type { ViewName } from './layout.ts';
import { buildOcean } from './ocean.ts';
import { PALETTE } from './palette.ts';
import { AdaptiveResolution, qualitySettings, type QualityLevel } from './quality.ts';
import { buildRocks } from './rocks.ts';
import { buildTerrain, Heightfield, groundHeight } from './terrain.ts';
import { createUi } from './ui.ts';
import { buildGulls, buildVegetation } from './vegetation.ts';

export { VIEWS, type ViewName } from './layout.ts';
export type { QualityLevel } from './quality.ts';

export interface ChoVitoOptions {
  /** Calidad gráfica; por defecto se estima según el dispositivo */
  quality?: QualityLevel | 'auto';
  /** Vista con la que empieza (por defecto, la aérea de la foto) */
  initialView?: ViewName;
  /** Mostrar los controles propios (vistas, volver, mar, pantalla completa). Por defecto, sí */
  controls?: boolean;
  /** Mar en movimiento al empezar. Por defecto, sí, salvo que el sistema pida reducir el movimiento */
  animateWater?: boolean;
  /** Avance de la carga, de 0 a 1 */
  onProgress?: (progress: number) => void;
}

export interface ChoVitoScene {
  /** Se resuelve con true cuando la escena está lista, o false si el navegador no puede mostrarla */
  readonly ready: Promise<boolean>;
  setView(view: ViewName, options?: { instant?: boolean }): void;
  resetView(): void;
  setWaterAnimation(on: boolean): void;
  toggleFullscreen(): Promise<void>;
  dispose(): void;
}

/** Cede el paso al navegador para que pinte el avance. Con la pestaña oculta no se espera al fotograma */
const nextFrame = () =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, 50);
    requestAnimationFrame(done);
  });

function supportsWebGL2() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

export function mountChoVito(container: HTMLElement, options: ChoVitoOptions = {}): ChoVitoScene {
  const host = document.createElement('div');
  host.className = 'chovito-3d';
  const shadow = host.attachShadow({ mode: 'open' });
  container.append(host);

  const reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(pointer: coarse)').matches;
  const ui = createUi(shadow, { controls: options.controls !== false, touch });
  const initialView = options.initialView ?? 'aerial';

  let disposed = false;
  let rig: CameraRig | null = null;
  let waterOn = options.animateWater ?? !reducedMotionQuery.matches;
  const cleanups: (() => void)[] = [];

  const api: ChoVitoScene = {
    ready: Promise.resolve(false),
    setView: (view, opts) => rig?.setView(view, opts?.instant),
    resetView: () => rig?.setView(initialView),
    setWaterAnimation: (on) => {
      waterOn = on;
      ui.setWater(on);
    },
    toggleFullscreen: async () => {
      const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => Promise<void> };
      const el = host as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
      const native = doc.fullscreenElement ?? doc.webkitFullscreenElement;
      if (native === host) {
        await (doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.());
        return;
      }
      if (host.hasAttribute('data-expanded')) {
        host.removeAttribute('data-expanded');
        ui.setFullscreen(false);
        return;
      }
      try {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
        else throw new Error('sin pantalla completa nativa');
      } catch {
        // iPhone y navegadores sin la API: se expande a toda la ventana
        host.setAttribute('data-expanded', '');
        ui.setFullscreen(true);
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cleanups.reverse().forEach((fn) => fn());
      host.remove();
    },
  };

  if (!supportsWebGL2()) {
    ui.fail('Tu navegador no puede mostrar la reconstrucción en 3D: necesita WebGL 2. Prueba con una versión reciente de Safari, Chrome, Firefox o Edge.');
    return api;
  }

  (api as { ready: Promise<boolean> }).ready = build().catch((error: unknown) => {
    if (disposed) return false;
    console.warn('Cho Vito 3D:', error);
    ui.fail('No se ha podido montar la escena en este dispositivo. Recarga la página para intentarlo de nuevo.');
    return false;
  });
  return api;

  async function build() {
    const q = qualitySettings(options.quality ?? 'auto');
    const steps = 7;
    let done = 0;
    const progress = async (label: string) => {
      done++;
      ui.setProgress(done / steps, label);
      options.onProgress?.(done / steps);
      await nextFrame();
      if (disposed) throw new Error('desmontada');
    };

    ui.setProgress(0.04, 'Preparando el relieve');
    await nextFrame();

    /* Motor */
    const r = new THREE.WebGLRenderer({ canvas: ui.canvas, antialias: q.antialias, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.54;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    // Nada de lo que da sombra se mueve: se calcula una vez
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = true;
    cleanups.push(() => {
      r.setAnimationLoop(null);
      r.dispose();
      r.forceContextLoss();
    });

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(PALETTE.fog, 0.0007);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 9500);
    cleanups.push(() => disposeScene(scene));

    /* Cielo, sol y luz ambiente */
    const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 46), THREE.MathUtils.degToRad(84));
    const sky = new Sky();
    sky.scale.setScalar(9000);
    const su = sky.material.uniforms;
    su.turbidity.value = 3.2;
    su.rayleigh.value = 1.1;
    su.mieCoefficient.value = 0.004;
    su.mieDirectionalG.value = 0.82;
    su.sunPosition.value.copy(sunDir);
    if ('showSunDisc' in su) su.showSunDisc.value = false;
    scene.add(sky);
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
    scene.environmentIntensity = 0.3;
    envSky.geometry.dispose();
    envSky.material.dispose();
    cleanups.push(() => env?.dispose());

    scene.add(new THREE.HemisphereLight(PALETTE.skyLight, PALETTE.groundLight, 0.75));
    const sun = new THREE.DirectionalLight(PALETTE.sun, 3.6);
    sun.position.copy(sunDir).multiplyScalar(420);
    sun.castShadow = true;
    sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
    Object.assign(sun.shadow.camera, { left: -135, right: 135, top: 125, bottom: -125, near: 20, far: 1000 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.12;
    scene.add(sun, sun.target);
    await progress('Dibujando la costa');

    /* Terreno, rocas, casas, vegetación y mar */
    const field = new Heightfield(q.terrainCell);
    scene.add(buildTerrain(field, q.textureSize));
    await progress('Colocando las rocas');
    scene.add(buildRocks(field, q.density));
    await progress('Levantando las casas');
    scene.add(buildHouses(field, q.textureSize));
    await progress('Plantando la ladera');
    scene.add(buildVegetation(field, q.density));
    await progress('Llenando el mar');
    const ocean = buildOcean(field, q.oceanSegments, q.waterDetail);
    ocean.setSun(sunDir);
    scene.add(ocean.mesh);
    cleanups.push(ocean.dispose);
    const gulls = buildGulls(q.gulls);
    scene.add(gulls.mesh);
    await progress('Ajustando la cámara');

    /* Cámara y controles */
    const cameraRig = new CameraRig(camera, ui.canvas, (x, z) => groundHeight(field, x, z), () => reducedMotionQuery.matches);
    rig = cameraRig;
    cleanups.push(() => cameraRig.dispose());
    cameraRig.onViewChange = (view) => ui.setView(view);
    cameraRig.setView(initialView, true);
    let interacted = false;
    const firstInteraction = () => {
      if (interacted) return;
      interacted = true;
      ui.hideHint();
    };
    cameraRig.controls.addEventListener('start', firstInteraction);
    cameraRig.controls.addEventListener('change', () => (needsRender = true));
    const onKey = (event: KeyboardEvent) => {
      if (cameraRig.handleKey(event)) {
        firstInteraction();
        needsRender = true;
      }
    };
    ui.canvas.addEventListener('keydown', onKey);
    cleanups.push(() => ui.canvas.removeEventListener('keydown', onKey));

    /* Interfaz */
    // Si quien mira elige mover el mar, no se para solo aunque vaya lento
    let waterChosen = false;
    ui.setWater(waterOn);
    ui.bind({
      onView: (view) => cameraRig.setView(view),
      onReset: () => cameraRig.setView(initialView),
      onWater: () => {
        waterChosen = true;
        api.setWaterAnimation(!waterOn);
      },
      onFullscreen: () => void api.toggleFullscreen(),
    });
    const onFullscreenChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element };
      ui.setFullscreen((doc.fullscreenElement ?? doc.webkitFullscreenElement) === host || host.hasAttribute('data-expanded'));
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && host.hasAttribute('data-expanded')) void api.toggleFullscreen();
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    document.addEventListener('keydown', onEscape);
    cleanups.push(() => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      document.removeEventListener('keydown', onEscape);
    });

    /* Tamaño, resolución y visibilidad */
    const adaptive = new AdaptiveResolution();
    let needsRender = true;
    // Si el navegador recupera la GPU, las sombras y la luz del cielo vuelven vacías: hay que dibujarlas otra vez
    const onContextRestored = () => {
      lightFromSky();
      r.shadowMap.needsUpdate = true;
      needsRender = true;
    };
    ui.canvas.addEventListener('webglcontextrestored', onContextRestored);
    cleanups.push(() => ui.canvas.removeEventListener('webglcontextrestored', onContextRestored));
    const applySize = () => {
      const { width, height } = host.getBoundingClientRect();
      if (!width || !height) return;
      r.setPixelRatio(Math.min(devicePixelRatio, q.maxPixelRatio) * adaptive.scale);
      r.setSize(width, height, false);
      camera.aspect = width / height;
      // En vertical se abre el campo de visión para que quepa el poblado
      camera.fov = camera.aspect < 0.8 ? 52 : camera.aspect < 1.2 ? 44 : 38;
      camera.updateProjectionMatrix();
      needsRender = true;
    };
    const resizeObserver = new ResizeObserver(applySize);
    resizeObserver.observe(host);
    applySize();
    let onScreen = true;
    const visibility = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting));
    visibility.observe(host);
    cleanups.push(() => {
      resizeObserver.disconnect();
      visibility.disconnect();
    });

    /* Bucle: solo se dibuja si algo cambia (cámara, mar o tamaño) y si la escena está a la vista */
    let waterTime = 0;
    let last = performance.now();
    r.setAnimationLoop((now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      const frameMs = now - last;
      last = now;
      if (!onScreen || document.hidden) return;
      const moved = cameraRig.update(now);
      if (waterOn) {
        waterTime += dt;
        ocean.setTime(waterTime);
        gulls.update(waterTime);
      }
      if (!(moved || waterOn || needsRender)) return;
      needsRender = false;
      r.render(scene, camera);
      const scale = adaptive.sample(frameMs);
      if (scale !== null) applySize();
      if (adaptive.overwhelmed && waterOn && !waterChosen) api.setWaterAnimation(false);
    });

    // Compilar los shaders en paralelo (si el navegador puede) y dibujar el primer fotograma antes de quitar el velo
    await r.compileAsync(scene, camera);
    if (disposed) return false;
    r.render(scene, camera);
    await nextFrame();
    if (disposed) return false;
    ui.setProgress(1, '');
    ui.ready();
    options.onProgress?.(1);
    return true;
  }
}

/** Libera geometrías, materiales y texturas de toda la escena */
function disposeScene(scene: THREE.Scene) {
  const textures = new Set<THREE.Texture>();
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      const uniforms = (material as THREE.ShaderMaterial).uniforms;
      if (uniforms) for (const u of Object.values(uniforms)) if (u.value instanceof THREE.Texture) textures.add(u.value);
      material.dispose();
    }
    if ((object as THREE.InstancedMesh).isInstancedMesh) (object as THREE.InstancedMesh).dispose();
  });
  textures.forEach((t) => t.dispose());
  scene.environment = null;
}
