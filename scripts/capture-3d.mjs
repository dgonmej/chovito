/*
 * Recreates the image shown when the browser cannot handle the 3D (src/assets/reconstruction.webp),
 * with a transparent background so it works in light and dark. Needs the site running (npm run dev):
 *
 *   node scripts/capture-3d.mjs
 */
import { webkit } from '@playwright/test';
import sharp from 'sharp';

const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
await page.addInitScript(() => {
  // Without this the canvas is cleared before it can be read
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    return original.call(this, type, type.startsWith('webgl') ? { ...options, preserveDrawingBuffer: true } : options);
  };
});
await page.goto('http://localhost:4333/reconstruccion/');
const veil = page.locator('.chovito-3d .veil');
await veil.waitFor({ state: 'attached' });
await veil.waitFor({ state: 'hidden', timeout: 60_000 });
await page.waitForTimeout(500);
const data = await page.locator('.chovito-3d canvas').evaluate((canvas) => canvas.toDataURL('image/png'));
await browser.close();
await (await import('node:fs/promises')).mkdir('src/assets', { recursive: true });
const { width, height, size } = await sharp(Buffer.from(data.split(',')[1], 'base64')).trim().resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 80 }).toFile('src/assets/reconstruction.webp');
console.log(`reconstruction.webp: ${width} × ${height}, ${Math.round(size / 1024)} KB`);
