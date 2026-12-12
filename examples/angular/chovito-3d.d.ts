/* Tipos del módulo compilado chovito-3d.js (los mismos que exporta src/reconstruction/index.ts) */
export type ViewName = 'aerial' | 'coast' | 'houses' | 'sea';
export type QualityLevel = 'high' | 'medium' | 'low';

export interface ChoVitoOptions {
  quality?: QualityLevel | 'auto';
  initialView?: ViewName;
  controls?: boolean;
  animateWater?: boolean;
  onProgress?: (progress: number) => void;
}

export interface ChoVitoScene {
  readonly ready: Promise<boolean>;
  setView(view: ViewName, options?: { instant?: boolean }): void;
  resetView(): void;
  setWaterAnimation(on: boolean): void;
  toggleFullscreen(): Promise<void>;
  dispose(): void;
}

export declare const VIEWS: Record<ViewName, { label: string; position: [number, number, number]; target: [number, number, number] }>;
export declare function mountChoVito(container: HTMLElement, options?: ChoVitoOptions): ChoVitoScene;
