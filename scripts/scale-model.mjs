/*
 * Convierte la maqueta (GLB con meshopt) en los dos archivos que carga src/reconstruction/model/:
 *
 *   node scripts/scale-model.mjs ruta/al/chovito-exp.glb
 *
 * La web no permite WebAssembly ni blob: (Content-Security-Policy), que es lo que necesitan el descompresor de meshopt
 * y las texturas dentro de un GLB. Aquí se descomprime una vez y se guarda la geometría en diferencias, por planos de
 * bytes y con gzip, que el navegador sabe abrir solo; la textura va aparte, como una imagen normal.
 * El GLB trae dos primitivas: la 0 es la tierra y la 1 el mar, con la máscara de orilla en COLOR_0.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const sharp = createRequire(import.meta.url)('sharp');
const OUT = new URL('../src/reconstruction/model/', import.meta.url);
const input = process.argv[2];
if (!input) throw new Error('Falta la ruta del GLB');

await MeshoptDecoder.ready;
const glb = readFileSync(input);
const jsonLength = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
const bin = glb.subarray(28 + jsonLength);

function bytes(view) {
  const ext = view.extensions?.EXT_meshopt_compression;
  if (!ext) return bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  const out = new Uint8Array(ext.count * ext.byteStride);
  MeshoptDecoder.decodeGltfBuffer(out, ext.count, ext.byteStride, bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength), ext.mode, ext.filter);
  return out;
}

const READ = { 5120: ['getInt8', 1], 5121: ['getUint8', 1], 5122: ['getInt16', 2], 5123: ['getUint16', 2], 5125: ['getUint32', 4] };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3 };
function accessor(i) {
  const a = gltf.accessors[i];
  const view = gltf.bufferViews[a.bufferView];
  const data = bytes(view);
  const [read, width] = READ[a.componentType];
  const size = SIZE[a.type];
  const stride = view.byteStride ?? width * size;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return Array.from({ length: size }, (_, c) => Int32Array.from({ length: a.count }, (_, k) => dv[read]((a.byteOffset ?? 0) + k * stride + c * width, true)));
}

const planes = [];
const zigzag = (v) => (v << 1) ^ (v >> 31);
/** Diferencia con el anterior, en zigzag y separada en planos de bytes */
function delta(values, width) {
  const low = new Uint8Array(values.length);
  const high = new Uint8Array(values.length);
  const shift = 32 - width * 8;
  let prev = 0;
  values.forEach((v, i) => {
    const d = zigzag(((v - prev) << shift) >> shift);
    low[i] = d & 255;
    high[i] = (d >> 8) & 255;
    prev = v;
  });
  planes.push(low);
  if (width === 2) planes.push(high);
}

const header = [];
for (const [p, primitive] of gltf.meshes[0].primitives.entries()) {
  const source = accessor(primitive.indices)[0];
  // Vértices en el orden en que se usan: así cada índice es «uno nuevo» o uno cercano
  const order = [];
  const remap = new Map();
  const codes = new Uint32Array(source.length);
  source.forEach((v, i) => {
    let k = remap.get(v);
    if (k === undefined) {
      codes[i] = 0;
      remap.set(v, (k = order.length));
      order.push(v);
    } else codes[i] = order.length - k;
  });
  for (const shift of [0, 8, 16]) planes.push(Uint8Array.from(codes, (c) => (c >> shift) & 255));
  const pick = (channel) => Int32Array.from(order, (v) => channel[v]);
  const { POSITION, NORMAL, TEXCOORD_0, COLOR_0 } = primitive.attributes;
  for (const channel of accessor(POSITION)) delta(pick(channel), 2);
  for (const channel of accessor(TEXCOORD_0)) delta(pick(channel), 2);
  // El mar calcula sus normales; a la tierra no le hace falta la máscara
  if (p === 0) for (const channel of accessor(NORMAL)) delta(pick(channel), 1);
  else delta(pick(accessor(COLOR_0)[0]), 1);
  header.push(order.length, source.length);
  console.log(p === 0 ? 'tierra' : 'mar', order.length, 'vértices', source.length / 3, 'triángulos');
}

const packed = gzipSync(Buffer.concat([Buffer.from(Uint32Array.from(header).buffer), ...planes]), { level: 9 });
writeFileSync(new URL('scale-model.bin', OUT), packed);
const image = gltf.bufferViews[gltf.images[0].bufferView];
const texture = await sharp(Buffer.from(bytes(image))).webp({ quality: 82 }).toBuffer();
writeFileSync(new URL('scale-model.webp', OUT), texture);
console.log(`geometría ${(packed.length / 1024) | 0} KB, textura ${(texture.length / 1024) | 0} KB (el GLB, ${(glb.length / 1024) | 0} KB)`);
