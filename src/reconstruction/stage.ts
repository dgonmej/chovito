/*
 * What the 3D scenes have in common (the reconstruction and the model): mounting and unmounting, the interface, the camera, full
 * screen, the size and the render loop. Each scene only builds its own part with `build`.
 */
import * as THREE from 'three';
import { CameraRig, type CameraSetup } from './camera.ts';
import type { MarkerSpec, ViewName } from './layout.ts';
import { AdaptiveResolution, type QualityLevel } from './quality.ts';
import { createUi, type Poster, type UiTexts } from './ui.ts';

export interface ChoVitoOptions {
  /** Graphics quality; by default it is estimated from the device */
  quality?: QualityLevel | 'auto';
  /** View it starts with (by default, the aerial one from the photo) */
  initialView?: ViewName;
  /** Show the built-in controls (views, reset, sea, full screen). Yes by default */
  controls?: boolean;
  /** Sea moving at the start. Yes by default, unless the system asks for reduced motion */
  animateWater?: boolean;
  /** Image shown if the browser cannot draw the scene */
  poster?: Poster;
  /** Loading progress, from 0 to 1 */
  onProgress?: (progress: number) => void;
}

export interface ChoVitoScene {
  /** Resolves to true when the scene is ready, or false if the browser cannot show it */
  readonly ready: Promise<boolean>;
  setView(view: ViewName, options?: { instant?: boolean }): void;
  resetView(): void;
  setWaterAnimation(on: boolean): void;
  toggleFullscreen(): Promise<void>;
  dispose(): void;
}

/** What a scene needs while it is being built */
export interface StageContext {
  canvas: HTMLCanvasElement;
  /** Reports progress (from 0 to 1) and lets the browser paint. Stops the build if the scene has already been unmounted */
  progress(fraction: number, label: string): Promise<void>;
  /** What must be freed on unmount; called in reverse order */
  onDispose(fn: () => void): void;
}

export interface StageBuild {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Ground height, so the camera does not pass through it */
  groundAt(x: number, z: number): number;
  /** Moves what is animated (the sea) to that second */
  setTime(seconds: number): void;
  maxPixelRatio: number;
  onContextRestored?(): void;
}

export interface StageSetup extends CameraSetup {
  texts: UiTexts;
  /** Places marked on the scene */
  markers?: MarkerSpec[];
  /** Paper background instead of sky, for transparent scenes */
  paper?: boolean;
  /** Vertical field of view, so the scene fits (52 by default) */
  portraitFov?: number;
  build(context: StageContext, options: ChoVitoOptions): Promise<StageBuild>;
}

/** Yields to the browser so it paints the progress. With the tab hidden it does not wait for the frame */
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

export function mountStage(container: HTMLElement, options: ChoVitoOptions, setup: StageSetup): ChoVitoScene {
  const host = document.createElement('div');
  host.className = 'chovito-3d';
  host.toggleAttribute('data-paper', !!setup.paper);
  const shadow = host.attachShadow({ mode: 'open' });
  container.append(host);

  const reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(pointer: coarse)').matches;
  const ui = createUi(shadow, { controls: options.controls !== false, touch, texts: setup.texts, views: setup.views, markers: setup.markers ?? [], poster: options.poster });
  const initialView = options.initialView ?? 'aerial';

  let disposed = false;
  let rig: CameraRig | null = null;
  let waterOn = options.animateWater ?? !reducedMotionQuery.matches;
  const cleanups: (() => void)[] = [];
  const release = () => {
    rig = null;
    cleanups.splice(0).reverse().forEach((fn) => fn());
  };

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
        // iPhone and browsers without the API: it expands to the whole window
        host.setAttribute('data-expanded', '');
        ui.setFullscreen(true);
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      release();
      host.remove();
    },
  };

  if (!supportsWebGL2()) {
    ui.fail('Tu navegador no puede mostrar la reconstrucción en 3D: necesita WebGL 2. Prueba con una versión reciente de Safari, Chrome, Firefox o Edge.');
    return api;
  }

  (api as { ready: Promise<boolean> }).ready = start().catch((error: unknown) => {
    if (disposed) return false;
    console.warn('Cho Vito 3D:', error);
    // Whatever was already mounted does not keep drawing behind the notice
    release();
    ui.fail('No se ha podido montar la escena en este dispositivo. Recarga la página para intentarlo de nuevo.');
    return false;
  });
  return api;

  async function start() {
    const progress = async (fraction: number, label: string) => {
      ui.setProgress(fraction, label);
      options.onProgress?.(fraction);
      await nextFrame();
      if (disposed) throw new Error('desmontada');
    };
    const build = await setup.build({ canvas: ui.canvas, progress, onDispose: (fn) => cleanups.push(fn) }, options);
    const { renderer: r, scene, camera } = build;

    /* Camera and controls */
    const cameraRig = new CameraRig(camera, ui.canvas, build.groundAt, () => reducedMotionQuery.matches, setup);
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

    /* Interface */
    // If the viewer chooses to move the sea, it does not stop on its own even if it is slow
    let waterChosen = false;
    ui.setWater(waterOn);
    ui.bind({
      onView: (view) => cameraRig.setView(view),
      onReset: () => cameraRig.setView(initialView),
      onZoom: (factor) => {
        firstInteraction();
        cameraRig.zoom(factor);
      },
      onMarker: (marker) => {
        firstInteraction();
        cameraRig.visit(marker);
      },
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

    /* Size, resolution and visibility */
    const adaptive = new AdaptiveResolution();
    let needsRender = true;
    // If the browser gets the GPU back, what was drawn only once comes back empty: it must be redone
    const onContextRestored = () => {
      build.onContextRestored?.();
      needsRender = true;
    };
    ui.canvas.addEventListener('webglcontextrestored', onContextRestored);
    cleanups.push(() => ui.canvas.removeEventListener('webglcontextrestored', onContextRestored));
    const applySize = () => {
      const { width, height } = host.getBoundingClientRect();
      if (!width || !height) return;
      r.setPixelRatio(Math.min(devicePixelRatio, build.maxPixelRatio) * adaptive.scale);
      r.setSize(width, height, false);
      camera.aspect = width / height;
      // In portrait the field of view widens so the village fits
      camera.fov = camera.aspect < 0.8 ? (setup.portraitFov ?? 52) : camera.aspect < 1.2 ? 44 : 38;
      camera.updateProjectionMatrix();
      cameraRig.resize();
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

    /* Markers: only from afar, when they help to get one's bearings */
    const spot = new THREE.Vector3();
    const projectMarker = ({ at }: MarkerSpec) => {
      spot.set(...at);
      if (cameraRig.flying || camera.position.distanceTo(spot) < 95 || !cameraRig.sees(spot)) return null;
      spot.project(camera);
      if (spot.z > 1) return null;
      return { x: ((spot.x + 1) / 2) * ui.canvas.clientWidth, y: ((1 - spot.y) / 2) * ui.canvas.clientHeight };
    };
    let markersAt = '';

    /* Loop: it only draws if something changes (camera, sea or size) and if the scene is in view */
    let waterTime = 0;
    let last = performance.now();
    // How long a frame takes is known in the next one. If several are very slow, it rests as long again between one and
    // the next: that way the page stays responsive on machines without a graphics card
    let drawn = false;
    let slowInRow = 0;
    let restUntil = 0;
    r.setAnimationLoop((now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      const frameMs = now - last;
      last = now;
      if (!onScreen || document.hidden) {
        drawn = false;
        return;
      }
      if (drawn) {
        drawn = false;
        slowInRow = frameMs > 250 ? slowInRow + 1 : 0;
        if (slowInRow > 1) restUntil = now + Math.min(frameMs, 1500);
        if (adaptive.sample(frameMs) !== null) applySize();
        if (adaptive.overwhelmed && waterOn && !waterChosen) api.setWaterAnimation(false);
      }
      const moved = cameraRig.update(now);
      if (waterOn) {
        waterTime += dt;
        build.setTime(waterTime);
      }
      if (!(moved || waterOn || needsRender)) return;
      if (now < restUntil) {
        needsRender = true;
        return;
      }
      needsRender = false;
      drawn = true;
      r.render(scene, camera);
      // They are only repositioned if the camera or the size have changed
      const at = `${camera.matrixWorld.elements.map((v) => v.toFixed(3))} ${ui.canvas.clientWidth} ${ui.canvas.clientHeight} ${cameraRig.flying}`;
      if (at !== markersAt) {
        markersAt = at;
        ui.placeMarkers(projectMarker);
      }
    });

    // Compile the shaders in parallel (if the browser can) and draw the first frame before removing the veil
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

/** Frees geometries, materials and textures from the whole scene */
export function disposeScene(scene: THREE.Scene) {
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
