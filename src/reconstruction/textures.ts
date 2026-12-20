/*
 * Texturas generadas en el navegador: lava, callaos, tierra, desconchones, teja, chapa y hojas. Sin archivos que
 * descargar. Las de superficie guardan el color como variación alrededor de un gris medio (el tono lo pone la paleta) y
 * la altura en el canal alfa, para dar relieve a la luz (ver surface.ts).
 */
import * as THREE from 'three';
import { clamp, createRandom, lerp, smoothstep } from './noise.ts';

function hash(x: number, y: number, seed: number) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Ruido de valor que se repite sin costura cada `period` casillas, entre 0 y 1 */
function periodicNoise(x: number, y: number, period: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const at = (i: number, j: number) => hash((xi + i) % period, (yi + j) % period, seed);
  return lerp(lerp(at(0, 0), at(1, 0), u), lerp(at(0, 1), at(1, 1), u), v);
}

/** Octavas de ruido sobre una textura de lado 1; entre 0 y 1 */
function fractal(u: number, v: number, period: number, octaves: number, seed: number, ridged = false) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0, p = period; i < octaves; i++, p *= 2, amp *= 0.5) {
    const n = periodicNoise(u * p, v * p, p, seed + i);
    sum += (ridged ? 1 - Math.abs(n * 2 - 1) : n) * amp;
    norm += amp;
  }
  return sum / norm;
}

/** Celdas al azar: distancia a la semilla más cercana y a la segunda, en casillas, e identificador de la celda */
function cells(u: number, v: number, n: number, seed: number) {
  const x = u * n;
  const y = v * n;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = (xi + i + n) % n;
      const cy = (yi + j + n) % n;
      const d = Math.hypot(xi + i + 0.15 + hash(cx, cy, seed) * 0.7 - x, yi + j + 0.15 + hash(cx, cy, seed + 1) * 0.7 - y);
      if (d < f1) [f2, f1, id] = [f1, d, hash(cx, cy, seed + 2)];
      else if (d < f2) f2 = d;
    }
  return { f1, f2, id };
}

type Texel = [r: number, g: number, b: number, height: number];

function surfaceTexture(size: number, texel: (u: number, v: number) => Texel) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0, i = 0; y < size; y++)
    for (let x = 0; x < size; x++) for (const c of texel((x + 0.5) / size, (y + 0.5) / size)) data[i++] = clamp(c, 0, 1) * 255;
  return dataTexture(data, size, size, true);
}

function dataTexture(data: Uint8Array<ArrayBuffer>, width: number, height: number, repeat: boolean) {
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Lava: bloques rotos, aristas y poros, con algo de óxido */
export const createLavaTexture = (size: number) =>
  surfaceTexture(size, (u, v) => {
    const warp = fractal(u, v, 6, 3, 11) * 0.12;
    const block = cells((u + warp) % 1, (v + warp) % 1, 7, 21);
    const crack = smoothstep(0.02, 0.2, block.f2 - block.f1);
    const ridge = fractal(u, v, 8, 5, 31, true);
    const pores = smoothstep(0.62, 0.78, fractal(u, v, 64, 2, 41));
    const height = clamp(0.2 + crack * 0.22 + ridge * 0.42 + block.id * 0.16 - pores * 0.14, 0, 1);
    const light = 0.16 + height * 0.52 - (1 - crack) * 0.08;
    const rust = smoothstep(0.5, 0.75, fractal(u, v, 5, 4, 51)) * 0.12;
    return [light + rust, light + rust * 0.35, light - rust * 0.25, height];
  });

/** Callaos: piedras rodadas de varios tamaños y tonos */
export const createPebbleTexture = (size: number) =>
  surfaceTexture(size, (u, v) => {
    const stone = (n: number, seed: number) => {
      const c = cells(u, v, n, seed);
      const radius = 0.36 + c.id * 0.26;
      const body = Math.min(1, (c.f2 - c.f1) * 2.6) * Math.sqrt(Math.max(0, 1 - (c.f1 / (radius + 0.12)) ** 2));
      return { id: c.id, h: body };
    };
    const big = stone(13, 5);
    const small = stone(31, 15);
    const isBig = big.id > 0.45 && big.h > 0.12;
    const s = isBig ? big : small;
    const height = isBig ? 0.35 + big.h * 0.65 : small.h * 0.5;
    const tone = (s.id * 7.3) % 1;
    const light = (0.1 + s.h * 0.34) * (0.65 + tone * 0.95) + fractal(u, v, 48, 2, 25) * 0.08;
    const warm = tone > 0.72 ? 0.07 : 0;
    return [light + warm, light + warm * 0.4, light + (tone < 0.2 ? 0.03 : 0), height];
  });

/** Tierra seca de la ladera: terrones, piedrecillas y paja */
export const createEarthTexture = (size: number) =>
  surfaceTexture(size, (u, v) => {
    const soil = fractal(u, v, 8, 6, 61);
    const stone = cells(u, v, 26, 71);
    const grit = stone.id > 0.72 ? smoothstep(0.34, 0.2, stone.f1) : 0;
    const straw = smoothstep(0.68, 0.85, fractal(u * 1, v * 1, 40, 2, 81, true)) * 0.14;
    const light = 0.22 + soil * 0.52 + straw + grit * 0.12;
    return [light + straw * 0.4, light + straw * 0.2, light - straw * 0.3, soil * 0.6 + grit * 0.4];
  });

/** Desgaste de muros y hormigón: manchas (r), grano (g), desconchones (b) y poro (a) */
export const createWearTexture = (size: number) =>
  surfaceTexture(size, (u, v) => [
    fractal(u, v, 4, 5, 91),
    fractal(u, v, 48, 3, 101),
    fractal(u, v, 9, 5, 111),
    fractal(u, v, 24, 4, 121),
  ]);

/** Teja árabe: canales y cobijas en hileras que se pisan */
export const createTileTexture = (size: number) =>
  surfaceTexture(size, (u, v) => {
    const rows = 6;
    const row = v * rows;
    const cols = 8;
    const fr = row - Math.floor(row);
    const fc = (u * cols) % 1;
    const curve = Math.abs(Math.sin(fc * Math.PI));
    const id = hash(Math.floor(u * cols), Math.floor(row), 131);
    const height = curve * 0.7 + (1 - fr) * 0.3;
    const light = (0.2 + curve * 0.3) * (0.75 + id * 0.5) * (fr > 0.93 ? 0.6 : 1) + (fractal(u, v, 12, 3, 141) - 0.5) * 0.18;
    return [light, light * (0.94 + id * 0.1), light * 0.95, height];
  });

/** Chapa ondulada, con óxido en las juntas */
export const createTinTexture = (size: number) =>
  surfaceTexture(size, (u, v) => {
    const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 10);
    const rust = smoothstep(0.52, 0.75, fractal(u, v, 5, 5, 151));
    const seam = v < 0.015 ? 0.6 : 1;
    const light = (0.34 + wave * 0.2) * seam;
    return [light - rust * 0.02, light - rust * 0.1, light - rust * 0.12, wave];
  });

/* ---------- Hojas (con transparencia) ---------- */

function leafTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  paint(ctx);
  const data = new Uint8Array(ctx.getImageData(0, 0, width, height).data);
  // Lo transparente toma un gris medio: si fuera negro, los bordes de las hojas saldrían oscuros de lejos
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 8) data[i] = data[i + 1] = data[i + 2] = 165;
  const texture = dataTexture(data, width, height, false);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const grey = (v: number) => `rgb(${v},${v},${v})`;

/** Un puñado de hojas pequeñas */
export const createFoliageTexture = (size = 256) =>
  leafTexture(size, size, (ctx) => {
    const rnd = createRandom(171);
    for (let i = 0; i < 230; i++) {
      const a = rnd.range(0, Math.PI * 2);
      const r = Math.sqrt(rnd.next()) * size * 0.42;
      ctx.fillStyle = grey(Math.round(110 + (i / 230) * 100 + rnd.range(-25, 25)));
      ctx.beginPath();
      ctx.ellipse(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r, size * rnd.range(0.03, 0.055), size * rnd.range(0.012, 0.022), rnd.range(0, 6.3), 0, 6.3);
      ctx.fill();
    }
  });

/** Hoja de palmera: nervio y pinnas */
export const createFrondTexture = (size = 256) =>
  leafTexture(size / 2, size, (ctx) => {
    const rnd = createRandom(181);
    const mid = size / 4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const t = i / 46;
      const y = size * (0.97 - t * 0.9);
      const reach = mid * 0.96 * Math.sin(Math.PI * (0.16 + t * 0.78));
      for (const side of [-1, 1]) {
        ctx.strokeStyle = grey(Math.round(rnd.range(125, 225)));
        ctx.lineWidth = size * 0.012;
        ctx.beginPath();
        ctx.moveTo(mid, y);
        ctx.lineTo(mid + side * reach, y - reach * rnd.range(0.35, 0.6));
        ctx.stroke();
      }
    }
    ctx.strokeStyle = grey(215);
    ctx.lineWidth = size * 0.018;
    ctx.beginPath();
    ctx.moveTo(mid, size);
    ctx.lineTo(mid, size * 0.06);
    ctx.stroke();
  });

/** Mata de hierba seca */
export const createGrassTexture = (size = 128) =>
  leafTexture(size, size, (ctx) => {
    const rnd = createRandom(191);
    for (let i = 0; i < 30; i++) {
      const x = size * rnd.range(0.34, 0.66);
      const lean = size * rnd.range(-0.34, 0.34);
      ctx.strokeStyle = grey(Math.round(rnd.range(120, 235)));
      ctx.lineWidth = size * rnd.range(0.012, 0.024);
      ctx.beginPath();
      ctx.moveTo(x, size);
      ctx.quadraticCurveTo(x + lean * 0.2, size * 0.5, x + lean, size * rnd.range(0.06, 0.45));
      ctx.stroke();
    }
  });
