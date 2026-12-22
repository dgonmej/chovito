/*
 * Integration example for Angular (standalone component, Angular 17 or later).
 *
 * 1. Build the standalone module in this repository (npm run build:3d) and copy dist-reconstruction/chovito-3d.js
 *    next to this component, with chovito-3d.d.ts (the types). It bundles Three.js: nothing else to install.
 * 2. Use the component:  <app-cho-vito-3d view="aerial" />
 *
 * The scene is created outside the Angular zone, so its render loop does not trigger change detection,
 * and it is released when the component is destroyed.
 */
import { ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';
import { mountChoVito, type ChoVitoScene, type ViewName } from './chovito-3d.js';

@Component({
  selector: 'app-cho-vito-3d',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #host class="scene" [attr.aria-busy]="!ready()"></div>`,
  styles: [
    `
      :host {
        display: block;
      }
      .scene {
        height: var(--cho-vito-height, min(70vh, 40rem));
      }
    `,
  ],
})
export class ChoVito3dComponent implements OnDestroy {
  /** View shown; when it changes, the camera flies to it */
  readonly view = input<ViewName>('aerial');
  readonly quality = input<'auto' | 'high' | 'medium' | 'low'>('auto');
  readonly ready = signal(false);

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly zone = inject(NgZone);
  private scene: ChoVitoScene | null = null;

  constructor() {
    // Only in the browser (not in server-side rendering)
    afterNextRender(() => {
      this.scene = this.zone.runOutsideAngular(() =>
        mountChoVito(this.host().nativeElement, { quality: this.quality(), initialView: this.view() }),
      );
      this.scene.ready.then((ok) => this.zone.run(() => this.ready.set(ok)));
    });

    effect(() => {
      const view = this.view();
      this.zone.runOutsideAngular(() => this.scene?.setView(view));
    });
  }

  ngOnDestroy() {
    this.scene?.dispose();
    this.scene = null;
  }
}
