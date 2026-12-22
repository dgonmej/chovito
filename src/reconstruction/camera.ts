/*
 * Navigation: OrbitControls (rotate 360°, zoom with the wheel or by pinching, pan with the right button or with
 * two fingers), limits so as not to lose the village or go underground, keyboard and preset views with a
 * smooth camera move.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { MarkerSpec, ViewName, ViewSpec } from './layout.ts';
import { clamp } from './noise.ts';

const ease = (t: number) => 1 - Math.pow(1 - t, 3.2);

/** The views and limits of each scene */
export interface CameraSetup {
  views: Record<ViewName, ViewSpec>;
  /** What has to fit in the views with `fit` */
  frame: { min: readonly [number, number, number]; max: readonly [number, number, number] };
  bounds: {
    target: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
    minDistance: number;
    maxDistance: number;
    maxPolarAngle: number;
  };
}

export class CameraRig {
  readonly controls: OrbitControls;
  private flight: { from: THREE.Vector3; fromTarget: THREE.Vector3; to: THREE.Vector3; toTarget: THREE.Vector3; start: number; duration: number; arc: number } | null = null;
  /** The chosen view, until the visitor moves */
  private current: ViewName | null = null;
  private aspect = 0;
  /** To report the change of active view (null when the visitor moves on their own) */
  onViewChange: (view: ViewName | null) => void = () => {};

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    readonly element: HTMLElement,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly reducedMotion: () => boolean,
    private readonly setup: CameraSetup,
  ) {
    const { bounds } = setup;
    const c = new OrbitControls(camera, element);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.screenSpacePanning = false; // pan along the ground, as over a map
    c.minDistance = bounds.minDistance;
    c.maxDistance = bounds.maxDistance;
    c.maxPolarAngle = bounds.maxPolarAngle;
    c.rotateSpeed = 0.55;
    c.zoomSpeed = 0.9;
    c.panSpeed = 0.8;
    c.zoomToCursor = true;
    c.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    c.addEventListener('start', () => {
      this.flight = null;
      this.leaveView();
    });
    this.controls = c;
  }

  setView(name: ViewName, instant = false) {
    const view = this.setup.views[name];
    const { position, target } = (this.camera.aspect < 0.8 && view.portrait) || view;
    const to = new THREE.Vector3(...position);
    const toTarget = new THREE.Vector3(...target);
    if (view.fit) this.fit(to, toTarget);
    this.current = name;
    this.onViewChange(name);
    const distance = this.camera.position.distanceTo(to);
    this.travel(to, toTarget, clamp(900 + distance * 3, 1100, 2600), 0.18, instant);
  }

  /** Flies to a marked place */
  visit({ go }: MarkerSpec) {
    this.leaveView();
    this.travel(new THREE.Vector3(...go.position), new THREE.Vector3(...go.target), 1400, 0.05);
  }

  /** Moves the camera closer (less than 1) or further (more than 1) */
  zoom(factor: number) {
    this.leaveView();
    // If it was already moving, it adds to where it was going: that way it can be pressed several times in a row
    const target = (this.flight?.toTarget ?? this.controls.target).clone();
    const offset = (this.flight?.to ?? this.camera.position).clone().sub(target);
    offset.setLength(clamp(offset.length() * factor, this.setup.bounds.minDistance, this.setup.bounds.maxDistance));
    this.travel(offset.add(target), target, 320, 0);
  }

  /** When the screen shape changes, the chosen view is framed again */
  resize() {
    if (Math.abs(this.camera.aspect - this.aspect) < 0.001) return;
    this.aspect = this.camera.aspect;
    if (this.current) this.setView(this.current, true);
  }

  private leaveView() {
    this.current = null;
    this.onViewChange(null);
  }

  /** Finds the shortest distance from which everything fits, leaving room for the buttons */
  private fit(position: THREE.Vector3, target: THREE.Vector3) {
    const { min, max } = this.setup.frame;
    const direction = position.clone().sub(target).normalize();
    const probe = this.camera.clone();
    const corner = new THREE.Vector3();
    // The view buttons are at the bottom, and they measure the same on any screen
    const floor = -1 + (2 * 76) / Math.max(this.controls.domElement!.clientHeight, 300);
    const fits = (distance: number) => {
      probe.position.copy(target).addScaledVector(direction, distance);
      probe.lookAt(target);
      probe.updateMatrixWorld();
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]);
        const depth = corner.clone().applyMatrix4(probe.matrixWorldInverse).z;
        corner.project(probe);
        if (depth > -1 || Math.abs(corner.x) > 0.95 || corner.y > 0.95 || corner.y < floor) return false;
      }
      return true;
    };
    let near = this.setup.bounds.minDistance;
    let far = this.setup.bounds.maxDistance;
    for (let i = 0; i < 14; i++) {
      const middle = (near + far) / 2;
      if (fits(middle)) far = middle;
      else near = middle;
    }
    position.copy(target).addScaledVector(direction, far);
  }

  /** Takes the camera to a spot; `arc` is how much it rises on the way */
  private travel(to: THREE.Vector3, toTarget: THREE.Vector3, duration: number, arc: number, instant = false) {
    if (instant || this.reducedMotion()) {
      this.flight = null;
      this.camera.position.copy(to);
      this.controls.target.copy(toTarget);
      this.controls.update();
      return;
    }
    this.flight = {
      from: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      to,
      toTarget,
      start: performance.now(),
      duration,
      arc,
    };
  }

  /** Rotation and zoom with the keyboard */
  handleKey(event: KeyboardEvent) {
    // With these keys they are browser shortcuts: zoom the page, go back…
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    const step = event.shiftKey ? 0.2 : 0.08;
    switch (event.key) {
      case 'ArrowLeft': spherical.theta -= step; break;
      case 'ArrowRight': spherical.theta += step; break;
      case 'ArrowUp': spherical.phi = Math.max(0.1, spherical.phi - step); break;
      case 'ArrowDown': spherical.phi = Math.min(this.setup.bounds.maxPolarAngle, spherical.phi + step); break;
      case '+': case '=': spherical.radius = Math.max(this.setup.bounds.minDistance, spherical.radius * 0.88); break;
      case '-': case '_': spherical.radius = Math.min(this.setup.bounds.maxDistance, spherical.radius * 1.14); break;
      default: return false;
    }
    event.preventDefault();
    this.flight = null;
    this.leaveView();
    this.camera.position.copy(this.controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
    return true;
  }

  /** Advances one frame. Returns true if the camera has moved */
  update(now: number) {
    const before = this.camera.position.clone();
    const beforeTarget = this.controls.target.clone();
    if (this.flight) {
      const f = this.flight;
      const t = clamp((now - f.start) / f.duration, 0, 1);
      const k = ease(t);
      this.controls.target.lerpVectors(f.fromTarget, f.toTarget, k);
      const p = new THREE.Vector3().lerpVectors(f.from, f.to, k);
      // A small upward arc on long flights, so as not to pass through the houses
      p.y += Math.sin(Math.PI * k) * Math.min(60, f.from.distanceTo(f.to) * f.arc);
      this.camera.position.copy(p);
      if (t >= 1) this.flight = null;
    }
    this.controls.update();
    this.applyLimits();
    return before.distanceToSquared(this.camera.position) > 1e-8 || beforeTarget.distanceToSquared(this.controls.target) > 1e-8 || this.flight !== null;
  }

  /** Is this point visible from the camera, with no hill in between? */
  sees(point: THREE.Vector3) {
    const from = this.camera.position;
    for (let i = 1; i < 30; i++) {
      const t = i / 30;
      if (this.groundAt(from.x + (point.x - from.x) * t, from.z + (point.z - from.z) * t) > from.y + (point.y - from.y) * t) return false;
    }
    return true;
  }

  get flying() {
    return this.flight !== null;
  }

  /** The target does not leave the village area and the camera does not go below the ground or the water */
  private applyLimits() {
    const t = this.controls.target;
    const b = this.setup.bounds.target;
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
