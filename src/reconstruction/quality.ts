/*
 * Niveles de calidad y resolución adaptativa. En móviles y equipos modestos se reduce el detalle del terreno, las
 * sombras y el número de plantas y rocas; mientras se navega, la resolución baja si los fotogramas se alargan y
 * vuelve a subir cuando hay margen.
 */
export type QualityLevel = 'high' | 'medium' | 'low';

export interface QualitySettings {
  level: QualityLevel;
  /** Metros entre vértices del terreno */
  terrainCell: number;
  oceanSegments: number;
  /** 0 a 1: rizos finos del agua */
  waterDetail: number;
  shadowMapSize: number;
  /** Multiplica el número de rocas y plantas */
  density: number;
  textureSize: number;
  maxPixelRatio: number;
  antialias: boolean;
  gulls: number;
}

const PRESETS: Record<QualityLevel, QualitySettings> = {
  high: { level: 'high', terrainCell: 0.75, oceanSegments: 300, waterDetail: 1, shadowMapSize: 4096, density: 1, textureSize: 512, maxPixelRatio: 2, antialias: true, gulls: 9 },
  medium: { level: 'medium', terrainCell: 1, oceanSegments: 220, waterDetail: 0.85, shadowMapSize: 2048, density: 0.7, textureSize: 256, maxPixelRatio: 1.5, antialias: true, gulls: 6 },
  low: { level: 'low', terrainCell: 1.4, oceanSegments: 140, waterDetail: 0.6, shadowMapSize: 1024, density: 0.45, textureSize: 256, maxPixelRatio: 1.25, antialias: false, gulls: 4 },
};

/** Estima el nivel según el dispositivo: pantalla táctil y pequeña, pocos núcleos o poca memoria */
export function detectQuality(): QualityLevel {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const touch = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 700;
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 8;
  if ((touch && small) || cores <= 2 || memory <= 2) return 'low';
  if (touch || cores <= 4 || memory <= 4) return 'medium';
  return 'high';
}

export function qualitySettings(level: QualityLevel | 'auto'): QualitySettings {
  return { ...PRESETS[level === 'auto' ? detectQuality() : level] };
}

/**
 * Ajusta la escala de render según el tiempo de los fotogramas (media móvil).
 * Devuelve el nuevo factor cuando cambia; null si se queda igual.
 */
export class AdaptiveResolution {
  private avg = 16;
  private sinceChange = 0;
  private slowFrames = 0;
  scale = 1;
  /** Ni con la resolución mínima llega: es mejor no animar nada */
  overwhelmed = false;

  /** `floor` es solo para equipos que no pueden ni con `min`, como los que dibujan sin tarjeta gráfica */
  constructor(private readonly min = 0.55, private readonly floor = 0.35) {}

  sample(frameMs: number): number | null {
    // Un salto grande suelto (pestaña en segundo plano) no cuenta; dos seguidos, sí: el equipo no puede
    if (frameMs > 250) {
      if (++this.slowFrames < 2) return null;
      this.slowFrames = 0;
      this.sinceChange = 0;
      if (this.scale === this.floor) {
        this.overwhelmed = true;
        return null;
      }
      this.scale = this.floor;
      return this.scale;
    }
    this.slowFrames = 0;
    this.avg = this.avg * 0.94 + frameMs * 0.06;
    this.sinceChange += frameMs;
    if (this.sinceChange < 1500) return null;
    let next = this.scale;
    if (this.avg > 24) next = Math.min(this.scale, Math.max(this.min, this.scale * 0.85));
    else if (this.avg < 13 && this.scale < 1) next = Math.min(1, this.scale * 1.1);
    if (next === this.scale) return null;
    this.sinceChange = 0;
    this.scale = next;
    return next;
  }
}
