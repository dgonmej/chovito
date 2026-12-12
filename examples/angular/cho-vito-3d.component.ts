/*
 * Ejemplo de integración en Angular (componente independiente, Angular 17 o posterior).
 *
 * 1. Compila el módulo suelto en este repositorio (npm run compilar:3d) y copia dist-reconstruccion/chovito-3d.js
 *    junto a este componente, con chovito-3d.d.ts (los tipos). Lleva Three.js dentro: no hay que instalar nada más.
 * 2. Usa el componente:  <app-cho-vito-3d view="aerial" />
 *
 * La escena se crea fuera de la zona de Angular, para que su bucle de dibujo no dispare la detección de cambios,
 * y se libera al destruir el componente.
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
  /** Vista que se muestra; al cambiarla, la cámara vuela hasta ella */
  readonly view = input<ViewName>('aerial');
  readonly quality = input<'auto' | 'high' | 'medium' | 'low'>('auto');
  readonly ready = signal(false);

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly zone = inject(NgZone);
  private scene: ChoVitoScene | null = null;

  constructor() {
    // Solo en el navegador (no en el renderizado en servidor)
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
