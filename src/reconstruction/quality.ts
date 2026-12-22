/*
 * Quality levels and adaptive resolution. On phones and modest machines the terrain detail, the
 * shadows and the number of plants and rocks are reduced; while navigating, the resolution drops if frames take longer and
 * goes back up when there is headroom.
 */
export type QualityLevel = 'high' | 'medium' | 'low';

export interface QualitySettings {
  level: QualityLevel;
  /** Metres between terrain vertices */
  terrainCell: number;
  oceanSegments: number;
  /** 0 to 1: fine water ripples */
  waterDetail: number;
  shadowMapSize: number;
  /** Multiplies the number of rocks and plants */
  density: number;
  textureSize: number;
  maxPixelRatio: number;
  antialias: boolean;
  gulls: number;
}

const PRESETS: Record<QualityLevel, QualitySettings> = {
  high: { level: 'high', terrainCell: 0.36, oceanSegments: 240, waterDetail: 1, shadowMapSize: 4096, density: 1, textureSize: 512, maxPixelRatio: 2, antialias: true, gulls: 5 },
  medium: { level: 'medium', terrainCell: 0.5, oceanSegments: 180, waterDetail: 0.85, shadowMapSize: 2048, density: 0.7, textureSize: 256, maxPixelRatio: 1.5, antialias: true, gulls: 3 },
  low: { level: 'low', terrainCell: 0.8, oceanSegments: 120, waterDetail: 0.6, shadowMapSize: 1024, density: 0.45, textureSize: 256, maxPixelRatio: 1.25, antialias: false, gulls: 3 },
};

/** Estimates the level from the device: small touch screen, few cores or little memory */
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
 * Adjusts the render scale from the frame times (moving average).
 * Returns the new factor when it changes; null if it stays the same.
 */
export class AdaptiveResolution {
  private avg = 16;
  private sinceChange = 0;
  private slowFrames = 0;
  /** The most it has been seen to handle: drops if it is slow again after going up, so it does not keep switching */
  private ceiling = 1;
  private raised = false;
  scale = 1;
  /** Not even the minimum resolution is enough: better not to animate anything */
  overwhelmed = false;

  /** `floor` is only for machines that cannot even handle `min`, like those drawing without a graphics card */
  constructor(private readonly min = 0.55, private readonly floor = 0.35) {}

  sample(frameMs: number): number | null {
    // A single big jump (tab in the background) does not count; two in a row do: the machine cannot cope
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
    if (this.avg > 24) {
      next = Math.min(this.scale, Math.max(this.min, this.scale * 0.85));
      // Only if it is slow right after going up: a single hiccup, later on, does not lower the cap
      if (this.raised && this.sinceChange < 8000) this.ceiling = next;
      this.raised = false;
    } else if (this.avg < 18 && this.sinceChange > 4000 && this.scale < this.ceiling) {
      // At 60 Hz a frame never goes below 16.7 ms: that already means plenty of headroom
      next = Math.min(this.ceiling, this.scale * 1.15);
      this.raised = true;
    }
    if (next === this.scale) return null;
    this.sinceChange = 0;
    this.scale = next;
    return next;
  }
}
