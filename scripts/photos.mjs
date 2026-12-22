/*
 * Gallery (CV-04): the photos come from the public «chovito» album in the dgonmej-api library. Before
 * building, their variants (AVIF and WebP in several widths, already optimised) are downloaded to public/photos/ and their
 * data to src/data/photos.json, both outside git. That way they are served from our own domain (the CSP only
 * allows images from here) and the site stays static.
 *
 * If the API does not respond, it builds without photos, except with PHOTOS_REQUIRED=1 (the deploy): then it fails
 * before publishing an empty gallery by mistake.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = process.env.DGONMEJ_API ?? 'https://dgonmej.com';
const ALBUM = 'chovito';
const FILES = new URL('../public/photos/', import.meta.url).pathname;
const DATA = new URL('../src/data/', import.meta.url).pathname;
const required = process.env.PHOTOS_REQUIRED === '1';
const VARIANT = /^\/api\/photos\/([a-f0-9]{24}-\d{2,4}\.(avif|webp))$/;
/** Variants weigh less than 300 KB; with some margin */
const MAX_BYTES = 2 * 1024 * 1024;
const POSITION = /^\d{1,3}% \d{1,3}%$/;
/** Photos downloaded at the same time */
const PARALLEL = 8;

/** Header of each format: «RIFF....WEBP» and the «ftyp» box with the avif brand */
const looksLike = (buf, format) =>
  format === 'webp'
    ? buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP'
    : buf.subarray(4, 8).toString('latin1') === 'ftyp' && /avi[fs]/.test(buf.subarray(8, 32).toString('latin1'));

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
/** Link to the source: https only, no user or password and of a reasonable length; otherwise, none */
const link = (v) => {
  if (typeof v !== 'string' || v.length > 255) return '';
  try {
    const url = new URL(v);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
};
const size = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 10000) throw new Error(`Medida no válida: ${v}`);
  return n;
};

/** Downloads a variant and returns its path on the site; only from our own API and with a known name */
async function download(path) {
  const match = VARIANT.exec(path);
  if (!match) throw new Error(`Variante con una ruta inesperada: ${path}`);
  const [, name, format] = match;
  const file = join(FILES, name);
  if (existsSync(file)) throw new Error(`Variante repetida: ${name}`);
  // Without following redirects: only what our own API serves
  const res = await fetch(new URL(path, API), { redirect: 'error' });
  if (!res.ok) throw new Error(`No se pudo descargar ${name}: ${res.status}`);
  if (res.headers.get('content-type') !== `image/${format}`) throw new Error(`${name} no es una imagen ${format}`);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error(`${name} pesa demasiado`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES || !looksLike(buf, format)) throw new Error(`${name} no parece una imagen ${format} válida`);
  writeFileSync(file, buf);
  return `/photos/${name}`;
}

async function fromLibrary() {
  const res = await fetch(`${API}/api/public/albums/${ALBUM}`);
  if (!res.ok) throw new Error(`No se pudo leer el álbum «${ALBUM}»: ${res.status}`);
  const album = await res.json();
  /** A photo with its variants downloaded */
  const fetchPhoto = async (p) => {
    const variantes = [];
    if (!/^[a-f0-9]{24}$/.test(p.id)) throw new Error(`Id de foto no válido: ${p.id}`);
    for (const v of p.variants) variantes.push({ ancho: size(v.width), avif: await download(v.avif), webp: await download(v.webp) });
    if (!variantes.length) throw new Error(`La foto ${p.id} no tiene variantes`);
    // Only what the page uses, with its shape checked (the crop goes in a style attribute)
    return {
      id: p.id,
      titulo: text(p.title, 160),
      alt: text(p.alt, 300),
      pie: text(p.caption, 600),
      licenciaDetalle: text(p.licenseDetail, 200),
      fuenteUrl: link(p.sourceUrl),
      ancho: size(p.width),
      alto: size(p.height),
      posicion: POSITION.test(p.objectPosition) ? p.objectPosition : '50% 50%',
      variantes,
    };
  };
  // Several photos at once (hundreds of files one by one take minutes), keeping the album order
  const photos = new Array(album.photos.length);
  let next = 0;
  const worker = async () => {
    while (next < album.photos.length) {
      const i = next++;
      photos[i] = await fetchPhoto(album.photos[i]);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return photos;
}

rmSync(FILES, { recursive: true, force: true });
mkdirSync(FILES, { recursive: true });
mkdirSync(DATA, { recursive: true });
let photos = [];
try {
  photos = await fromLibrary();
} catch (err) {
  if (required) throw err;
  console.warn(`Sin fotos de la galería: ${err.message}`);
}
writeFileSync(join(DATA, 'photos.json'), JSON.stringify(photos, null, 2) + '\n');
console.log(`${photos.length} fotos del álbum «${ALBUM}»`);
