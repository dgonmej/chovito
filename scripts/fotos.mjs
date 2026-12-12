/*
 * Galería (CV-04): las fotos vienen del álbum público «chovito» de la biblioteca de dgonmej-api. Antes de
 * compilar se descargan sus variantes (AVIF y WebP en varios anchos, ya optimizadas) a public/fotos/ y sus
 * datos a src/data/fotos.json, las dos cosas fuera de git. Así se sirven desde el propio dominio (la CSP solo
 * deja imágenes de aquí) y la web sigue siendo estática.
 *
 * Si la API no responde, se compila sin fotos, salvo con FOTOS_OBLIGATORIAS=1 (el despliegue): ahí falla
 * antes de publicar una galería vacía por error.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = process.env.DGONMEJ_API ?? 'https://dgonmej.com';
const ALBUM = 'chovito';
const FILES = new URL('../public/fotos/', import.meta.url).pathname;
const DATA = new URL('../src/data/', import.meta.url).pathname;
const required = process.env.FOTOS_OBLIGATORIAS === '1';
const VARIANT = /^\/api\/fotos\/([a-f0-9]{24}-\d{2,4}\.(avif|webp))$/;

/** Descarga una variante y devuelve su ruta en la web; solo de la propia API y con un nombre conocido */
async function download(path) {
  const name = VARIANT.exec(path)?.[1];
  if (!name) throw new Error(`Variante con una ruta inesperada: ${path}`);
  const res = await fetch(new URL(path, API));
  if (!res.ok) throw new Error(`No se pudo descargar ${name}: ${res.status}`);
  writeFileSync(join(FILES, name), Buffer.from(await res.arrayBuffer()));
  return `/fotos/${name}`;
}

async function fromLibrary() {
  const res = await fetch(`${API}/api/publico/albumes/${ALBUM}`);
  if (!res.ok) throw new Error(`No se pudo leer el álbum «${ALBUM}»: ${res.status}`);
  const album = await res.json();
  const photos = [];
  for (const p of album.fotos) {
    const variantes = [];
    for (const v of p.variantes) variantes.push({ ancho: v.ancho, avif: await download(v.avif), webp: await download(v.webp) });
    const { id, titulo, alt, autor, fecha, lugar, pie, ancho, alto, posicion } = p;
    photos.push({ id, titulo, alt, autor, fecha, lugar, pie, ancho, alto, posicion, variantes });
  }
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
writeFileSync(join(DATA, 'fotos.json'), JSON.stringify(photos, null, 2) + '\n');
console.log(`${photos.length} fotos del álbum «${ALBUM}»`);
