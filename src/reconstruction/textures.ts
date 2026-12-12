/*
 * Texturas generadas en el navegador con <canvas>: cal, hormigón, tierra y teja. Sin archivos que descargar.
 * Se aplican en coordenadas del mundo y se combinan a dos escalas para que no se note la repetición.
 */
import * as THREE from 'three';
import { createRandom, fbm, noise2 } from './noise.ts';

function canvasTexture(size: number, paint: (ctx: CanvasRenderingContext2D, image: ImageData) => void, srgb = true) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  paint(ctx, image);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Ruido periódico (se repite sin costura en el borde de la textura) */
function tileable(x: number, y: number, size: number, scale: number, octaves: number) {
  const s = scale;
  const u = x / size;
  const v = y / size;
  const a = fbm(u * s, v * s, octaves);
  const b = fbm((u - 1) * s, v * s, octaves);
  const c = fbm(u * s, (v - 1) * s, octaves);
  const d = fbm((u - 1) * s, (v - 1) * s, octaves);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function grayNoise(size: number, base: number, contrast: number, scales: [number, number][], grain = 0) {
  return canvasTexture(size, (ctx, image) => {
    const rnd = createRandom(size * 31 + base * 1000);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let n = 0;
        for (const [scale, weight] of scales) n += tileable(x, y, size, scale, 4) * weight;
        const g = rnd.next() * 2 - 1;
        const v = Math.max(0, Math.min(255, (base + n * contrast + g * grain) * 255));
        const i = (y * size + x) * 4;
        image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
        image.data[i + 3] = 255;
      }
    ctx.putImageData(image, 0, 0);
  });
}

/** Cal: casi blanca, con manchas suaves de humedad y salitre */
export const createWhitewashTexture = (size: number) => grayNoise(size, 0.9, 0.16, [[4, 0.7], [16, 0.3]], 0.025);

/** Hormigón y piedra: más contraste y grano */
export const createConcreteTexture = (size: number) => grayNoise(size, 0.8, 0.28, [[6, 0.6], [24, 0.4]], 0.06);

/** Detalle del terreno: tierra, piedrecillas y grietas */
export function createGroundTexture(size: number) {
  return canvasTexture(size, (ctx, image) => {
    const rnd = createRandom(77);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const n = tileable(x, y, size, 8, 4) * 0.5 + tileable(x, y, size, 32, 3) * 0.35;
        const pebble = noise2(x * 0.35, y * 0.35) > 0.82 ? -0.18 : 0;
        const v = Math.max(0, Math.min(255, (0.8 + n * 0.3 + pebble + (rnd.next() - 0.5) * 0.1) * 255));
        const i = (y * size + x) * 4;
        image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
        image.data[i + 3] = 255;
      }
    ctx.putImageData(image, 0, 0);
  });
}

/** Teja árabe: hileras onduladas con sombra entre ellas */
export function createTileTexture(size: number) {
  return canvasTexture(size, (ctx, image) => {
    const rows = 8;
    const cols = 8;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const row = (y / size) * rows;
        const fr = row - Math.floor(row);
        const col = (x / size) * cols;
        const fc = col - Math.floor(col);
        const curve = Math.sin(fc * Math.PI); // el lomo de cada teja
        const overlap = fr < 0.12 ? 0.55 : 1; // sombra donde una hilera pisa a la otra
        const n = tileable(x, y, size, 12, 3) * 0.12;
        const v = Math.max(0, Math.min(255, (0.62 + curve * 0.3 + n) * overlap * 255));
        const i = (y * size + x) * 4;
        image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
        image.data[i + 3] = 255;
      }
    ctx.putImageData(image, 0, 0);
  });
}

/**
 * Combina dos lecturas del mapa a escalas distintas, para romper la repetición.
 * Se usa con materiales estándar de Three.js que tienen `map`.
 */
export function breakTiling(material: THREE.MeshStandardMaterial, secondScale = 0.137, gain = 1.3) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec4 sampledDiffuseColor = texture2D( map, vMapUv ) * texture2D( map, vMapUv * ${secondScale.toFixed(3)} + vec2( 0.31, 0.17 ) ) * ${gain.toFixed(2)};
        diffuseColor *= sampledDiffuseColor;
      #endif`,
    );
  };
  material.customProgramCacheKey = () => `break-tiling-${secondScale}-${gain}`;
}

/**
 * UV en metros según la orientación de cada cara (proyección por el eje dominante de la normal).
 * Así la textura no se estira en volúmenes de tamaños distintos ni se repite igual en cada casa.
 */
export function applyWorldUVs(geometry: THREE.BufferGeometry, metersPerRepeat: number) {
  const pos = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(normal.getX(i));
    const ny = Math.abs(normal.getY(i));
    const nz = Math.abs(normal.getZ(i));
    let u: number;
    let v: number;
    if (ny >= nx && ny >= nz) [u, v] = [pos.getX(i), pos.getZ(i)];
    else if (nx >= nz) [u, v] = [pos.getZ(i), pos.getY(i)];
    else [u, v] = [pos.getX(i), pos.getY(i)];
    uv[i * 2] = u / metersPerRepeat;
    uv[i * 2 + 1] = v / metersPerRepeat;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
