/*
 * Navegación: OrbitControls (girar 360°, acercar con la rueda o pellizcando, desplazar con el botón derecho o con
 * dos dedos), límites para no perder el poblado ni meterse bajo tierra, teclado y vistas predefinidas con un
 * desplazamiento suave de la cámara.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BOUNDS, VIEWS, type ViewName } from './layout.ts';
import { clamp } from './noise.ts';

const ease = (t: number) => 1 - Math.pow(1 - t, 3.2);

export class CameraRig {
  readonly controls: OrbitControls;
  private flight: { from: THREE.Vector3; fromTarget: THREE.Vector3; to: THREE.Vector3; toTarget: THREE.Vector3; start: number; duration: number } | null = null;
  /** Para avisar del cambio de vista activa (null cuando el visitante se mueve por su cuenta) */
  onViewChange: (view: ViewName | null) => void = () => {};

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    readonly element: HTMLElement,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly reducedMotion: () => boolean,
  ) {
    const c = new OrbitControls(camera, element);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.screenSpacePanning = false; // desplazar a ras del suelo, como sobre un mapa
    c.minDistance = BOUNDS.minDistance;
    c.maxDistance = BOUNDS.maxDistance;
    c.maxPolarAngle = BOUNDS.maxPolarAngle;
    c.rotateSpeed = 0.55;
    c.zoomSpeed = 0.9;
    c.panSpeed = 0.8;
    c.zoomToCursor = true;
    c.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    c.addEventListener('start', () => {
      this.flight = null;
      this.onViewChange(null);
    });
    this.controls = c;
  }

  setView(name: ViewName, instant = false) {
    const view = VIEWS[name];
    const to = new THREE.Vector3(...view.position);
    const toTarget = new THREE.Vector3(...view.target);
    this.onViewChange(name);
    if (instant || this.reducedMotion()) {
      this.flight = null;
      this.camera.position.copy(to);
      this.controls.target.copy(toTarget);
      this.controls.update();
      return;
    }
    const distance = this.camera.position.distanceTo(to);
    this.flight = {
      from: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      to,
      toTarget,
      start: performance.now(),
      duration: clamp(900 + distance * 3, 1100, 2600),
    };
  }

  /** Giro y acercamiento con el teclado */
  handleKey(event: KeyboardEvent) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    const step = event.shiftKey ? 0.2 : 0.08;
    switch (event.key) {
      case 'ArrowLeft': spherical.theta -= step; break;
      case 'ArrowRight': spherical.theta += step; break;
      case 'ArrowUp': spherical.phi = Math.max(0.1, spherical.phi - step); break;
      case 'ArrowDown': spherical.phi = Math.min(BOUNDS.maxPolarAngle, spherical.phi + step); break;
      case '+': case '=': spherical.radius = Math.max(BOUNDS.minDistance, spherical.radius * 0.88); break;
      case '-': case '_': spherical.radius = Math.min(BOUNDS.maxDistance, spherical.radius * 1.14); break;
      default: return false;
    }
    event.preventDefault();
    this.flight = null;
    this.onViewChange(null);
    this.camera.position.copy(this.controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
    return true;
  }

  /** Avanza un fotograma. Devuelve true si la cámara se ha movido */
  update(now: number) {
    const before = this.camera.position.clone();
    const beforeTarget = this.controls.target.clone();
    if (this.flight) {
      const f = this.flight;
      const t = clamp((now - f.start) / f.duration, 0, 1);
      const k = ease(t);
      this.controls.target.lerpVectors(f.fromTarget, f.toTarget, k);
      const p = new THREE.Vector3().lerpVectors(f.from, f.to, k);
      // Un pequeño arco hacia arriba en los vuelos largos, para no atravesar las casas
      p.y += Math.sin(Math.PI * k) * Math.min(60, f.from.distanceTo(f.to) * 0.18);
      this.camera.position.copy(p);
      if (t >= 1) this.flight = null;
    }
    this.controls.update();
    this.applyLimits();
    return before.distanceToSquared(this.camera.position) > 1e-8 || beforeTarget.distanceToSquared(this.controls.target) > 1e-8 || this.flight !== null;
  }

  get flying() {
    return this.flight !== null;
  }

  /** El punto de mira no sale de la zona del poblado y la cámara no baja del suelo ni del agua */
  private applyLimits() {
    const t = this.controls.target;
    const b = BOUNDS.target;
    const clamped = new THREE.Vector3(clamp(t.x, b.minX, b.maxX), clamp(t.y, b.minY, b.maxY), clamp(t.z, b.minZ, b.maxZ));
    if (!clamped.equals(t)) {
      this.camera.position.add(clamped.clone().sub(t));
      t.copy(clamped);
    }
    const p = this.camera.position;
    const floor = Math.max(this.groundAt(p.x, p.z), 0) + 2.5;
    if (p.y < floor) p.y = floor;
  }

  dispose() {
    this.controls.dispose();
  }
}
