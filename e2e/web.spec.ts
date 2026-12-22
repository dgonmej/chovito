/*
 * Every page loads without errors and without horizontal overflow, on phone, tablet and desktop, in light and dark;
 * the tour, the before-and-now comparison, the 3D reconstruction and the photo form work.
 */
import { expect, test, type Page } from '@playwright/test';

const PAGES = ['/', '/la-ley/', '/el-poblado/', '/fotos/', '/reconstruccion/', '/tus-fotos/', '/fuentes/', '/legal/'];
const FILES = ['/robots.txt', '/sitemap.xml', '/favicon.ico', '/og.png', '/mark.svg', '/site.webmanifest', '/404.html'];
const WIDTHS = [320, 375, 768, 1280];
const SCHEMES = ['light', 'dark'] as const;

/** How much sticks out horizontally (0 if nothing) and the element responsible, for the error message */
async function overflow(page: Page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const excess = document.documentElement.scrollWidth - width;
    if (excess <= 0) return { excess: 0, culprit: '' };
    const culprit = [...document.querySelectorAll('body *')].find((el) => el.getBoundingClientRect().right > width + 1);
    const describe = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.classList.length ? `.${[...el.classList].join('.')}` : ''}`;
    return { excess, culprit: culprit ? describe(culprit) : '' };
  });
}

for (const scheme of SCHEMES)
  for (const width of WIDTHS)
    test(`pages at ${width} px in ${scheme} mode`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 800 });
      const errors: string[] = [];
      page.on('console', (m) => m.type() === 'error' && errors.push(`${page.url()}: ${m.text()}`));
      page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
      for (const path of PAGES) {
        const res = await page.goto(path);
        expect(res?.status(), path).toBe(200);
        await expect(page.locator('main')).toBeVisible();
        await expect(page.locator('h1')).toHaveCount(1);
        const { excess, culprit } = await overflow(page);
        expect(excess, `${path} overflows by ${excess} px because of ${culprit}`).toBe(0);
      }
      expect(errors).toEqual([]);
    });

test('the files the site generates respond', async ({ request }) => {
  for (const path of FILES) expect((await request.get(path)).status(), path).toBe(200);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  for (const path of PAGES) expect(sitemap).toContain(`https://chovito.dgonmej.com${path}`);
});

test('the footer links to this site’s legal page and explains how to ask for a photo to be removed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Legal y privacidad' }).click();
  await expect(page).toHaveURL(/\/legal\/$/);
  await expect(page.getByRole('heading', { name: 'Si sales en una foto, o es tuya' })).toBeVisible();
  // What it says about cookies and the browser has to be true
  for (const path of PAGES) await page.goto(path);
  expect(await page.context().cookies()).toEqual([]);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
});

test('the menu marks the current section', async ({ page }) => {
  await page.goto('/la-ley/');
  const nav = page.getByRole('navigation', { name: 'Secciones' });
  await expect(nav.getByRole('link', { name: 'La ley' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Historia' })).not.toHaveAttribute('aria-current');
  await nav.getByRole('link', { name: 'Fuentes' }).click();
  await expect(page).toHaveURL(/\/fuentes\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lo que se publicó');
});

test('the index leads to each chapter, and each chapter cites its sources', async ({ page }) => {
  await page.goto('/');
  const index = page.getByRole('navigation', { name: 'El recorrido' }).getByRole('link');
  await expect(index).toHaveCount(6);
  await index.nth(4).click();
  await expect(page).toHaveURL(/#los-derribos$/);
  await expect(page.getByRole('heading', { name: 'Los derribos' })).toBeInViewport();
  for (const id of ['el-mar', 'la-vida', 'la-ley', 'la-lucha', 'los-derribos', 'hoy'])
    expect(await page.locator(`#${id} a[href^="https://"]`).count(), id).toBeGreaterThan(0);
});

test('the chapter photos load and link their licence and original', async ({ page }) => {
  await page.goto('/');
  for (const id of ['el-mar', 'la-vida', 'la-lucha', 'los-derribos']) {
    const figure = page.locator(`#${id} figure.photo`);
    const img = figure.getByRole('img');
    await img.scrollIntoViewIfNeeded();
    await expect(img, id).toHaveAttribute('alt', /\S/);
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth), id).toBeGreaterThan(0);
    await expect(figure.locator('figcaption')).toContainText('en blanco y negro');
    await expect(figure.locator('a[rel~="license"]')).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-nc-sa/2.0/deed.es');
    await expect(figure.getByRole('link', { name: /^Ver en Flickr:/ })).toHaveAttribute('href', /^https:\/\/www\.flickr\.com\/photos\/arribalasqueluchan\/\d+\//);
  }
});

test('before and now are compared with the slider and with the keyboard', async ({ page }) => {
  await page.goto('/#hoy');
  const slider = page.getByRole('slider', { name: 'Comparar antes y ahora' });
  const frame = page.locator('[data-compare]');
  await expect(frame).toHaveAttribute('style', /--pos: 50%/);
  // Both illustrations load (AVIF or WebP, depending on the browser)
  for (const name of [/^Antes: ilustración/, /^Ahora: ilustración/]) {
    const img = frame.getByRole('img', { name });
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  }
  await slider.focus();
  await page.keyboard.press('End');
  await expect(frame).toHaveAttribute('style', /--pos: 100%/);
  await expect(slider).toHaveAttribute('aria-valuetext', 'Solo antes');
  await page.keyboard.press('Home');
  await expect(slider).toHaveAttribute('aria-valuetext', 'Solo ahora');
});

test('the gallery shows the album photos with their caption, or invites sharing them if there are none yet', async ({ page }) => {
  await page.goto('/fotos/');
  const gallery = page.getByRole('list', { name: 'Fotos de Cho Vito' });
  if (!(await gallery.isVisible())) {
    await expect(page.getByRole('heading', { name: 'Todavía no hay fotos' })).toBeVisible();
    await expect(page.getByRole('link', { name: /nos gustaría conocerla/ })).toHaveAttribute('href', '/tus-fotos/');
    return;
  }
  const first = gallery.getByRole('listitem').first();
  await first.scrollIntoViewIfNeeded();
  const img = first.getByRole('img');
  await expect(img).toHaveAttribute('alt', /\S/);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  await expect(first.locator('source[type="image/avif"]')).toHaveAttribute('srcset', /^\/photos\/.+ \d+w/);
  await expect(first.getByRole('link', { name: /^Ver la foto entera/ })).toHaveAttribute('href', /^\/photos\/[a-f0-9]{24}-\d+\.webp$/);
  // Photos with a Creative Commons licence link it, along with their source, as the licence requires
  for (const link of await gallery.locator('a[rel~="license"]').all()) {
    await expect(link).toHaveAttribute('href', /^https:\/\/creativecommons\.org\/licenses\/[a-z-]+\/\d\.\d\/deed\.es$/);
  }
  for (const link of await gallery.getByRole('link', { name: /^Ver (en Flickr|la fuente):/ }).all()) {
    await expect(link).toHaveAttribute('href', /^https:\/\//);
  }
});

test('the 3D reconstruction loads and changes view, or explains why it cannot', async ({ page }) => {
  // CI draws without a graphics card: loading alone can use up the 30 s of a normal test
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // With reduced motion the sea starts still: CI draws without a graphics card and animating it blocks it
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/reconstruccion/');
  const scene = page.getByRole('region', { name: 'Reconstrucción en 3D de Cho Vito' });
  await expect(scene).toBeVisible();
  // Without WebGL 2 (some browsers without a graphics card) it shows a notice instead of drawing
  const unsupported = scene.getByText('necesita WebGL 2');
  const views = scene.getByRole('group', { name: 'Vistas' });
  await expect(unsupported.or(views.getByRole('button', { name: 'Vista aérea' }))).toBeVisible({ timeout: 30_000 });
  if (await unsupported.isVisible()) return;
  await expect(scene.getByRole('status')).toHaveCount(0, { timeout: 30_000 });
  await expect(views.getByRole('button', { name: 'Vista aérea' })).toHaveAttribute('aria-pressed', 'true');
  await views.getByRole('button', { name: 'Desde el mar' }).click();
  await expect(views.getByRole('button', { name: 'Desde el mar' })).toHaveAttribute('aria-pressed', 'true');
  await expect(views.getByRole('button', { name: 'Vista aérea' })).toHaveAttribute('aria-pressed', 'false');
  const water = scene.getByRole('button', { name: 'Movimiento del mar' });
  await expect(water).toHaveAttribute('aria-pressed', 'false');
  await water.click();
  await expect(water).toHaveAttribute('aria-pressed', 'true');
  await water.click();
  await expect(water).toHaveAttribute('aria-pressed', 'false');
  // Zooming in is no longer a preset view
  await scene.getByRole('button', { name: 'Acercar', exact: true }).click();
  await expect(views.getByRole('button', { name: 'Desde el mar' })).toHaveAttribute('aria-pressed', 'false');
  await scene.getByRole('button', { name: 'Volver a la vista inicial' }).click();
  await expect(views.getByRole('button', { name: 'Vista aérea' })).toHaveAttribute('aria-pressed', 'true');
  // The markers lead to each place and hide on arrival
  const plaza = scene.getByRole('group', { name: 'Lugares' }).getByRole('button', { name: 'La plaza' });
  await plaza.click();
  await expect(plaza).toBeHidden();
  await expect(views.getByRole('button', { name: 'Vista aérea' })).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test('without WebGL 2 an image of the reconstruction is shown', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/reconstruccion/');
  const scene = page.getByRole('region', { name: 'Reconstrucción en 3D de Cho Vito' });
  await expect(scene.getByText('necesita WebGL 2')).toBeVisible();
  const image = scene.getByRole('img', { name: /vista desde el aire/ });
  await expect(image).toBeVisible();
  expect(await image.evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth))).toBeGreaterThan(0);
  await expect(scene.getByRole('group', { name: 'Vistas' })).toHaveCount(0);
});

test('if the model fails to download, it says so and you can go back to the reconstruction', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/scale-model.*\.bin/, (route) => route.abort());
  await page.goto('/reconstruccion/');
  const modes = page.getByRole('group', { name: 'Modo' });
  await modes.getByRole('button', { name: 'Maqueta con IA' }).click();
  const model = page.getByRole('region', { name: 'Maqueta en 3D de Cho Vito' });
  await expect(model.getByText(/No se ha podido montar|necesita WebGL 2/)).toBeVisible();
  await expect(model.getByRole('group', { name: 'Vistas' })).toHaveCount(0);
  await modes.getByRole('button', { name: 'Reconstrucción' }).click();
  await expect(page.getByRole('region', { name: 'Reconstrucción en 3D de Cho Vito' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the AI model loads when chosen, warns what it is and you can go back', async ({ page }) => {
  const errors: string[] = [];
  const models: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => /maqueta/.test(r.url()) && models.push(r.url()));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/reconstruccion/');
  const modes = page.getByRole('group', { name: 'Modo' });
  const scene = page.getByRole('region', { name: 'Reconstrucción en 3D de Cho Vito' });
  const model = page.getByRole('region', { name: 'Maqueta en 3D de Cho Vito' });
  const warning = page.getByText('la ha generado una inteligencia artificial');
  await expect(scene).toBeVisible();
  await expect(warning).toBeHidden();
  // It is heavy: it is not downloaded until requested
  expect(models).toEqual([]);

  await modes.getByRole('button', { name: 'Maqueta con IA' }).click();
  await expect(modes.getByRole('button', { name: 'Maqueta con IA' })).toHaveAttribute('aria-pressed', 'true');
  await expect(warning).toBeVisible();
  await expect(model).toBeVisible();
  await expect(scene).toHaveCount(0);
  if (!(await model.getByText('necesita WebGL 2').isVisible())) {
    await expect(model.getByRole('status')).toHaveCount(0, { timeout: 20_000 });
    const aerial = model.getByRole('button', { name: 'Vista aérea' });
    await expect(aerial).toHaveAttribute('aria-pressed', 'true');
    // Navigation works like the reconstruction: also through the marked places
    const square = model.getByRole('button', { name: 'La plaza' });
    await square.click();
    await expect(aerial).toHaveAttribute('aria-pressed', 'false');
    await expect(square).toBeHidden();
  }

  await modes.getByRole('button', { name: 'Reconstrucción' }).click();
  await expect(scene).toBeVisible();
  await expect(model).toHaveCount(0);
  await expect(warning).toBeHidden();
  expect(errors).toEqual([]);
});

test('the photo form flags what is missing and does not send anything yet', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => r.method() === 'POST' && requests.push(r.url()));
  await page.goto('/tus-fotos/');
  await page.getByRole('button', { name: 'Enviar las fotos' }).click();
  await expect(page.getByText('Escribe tu nombre.')).toBeVisible();
  await expect(page.getByText('Elige al menos una foto.')).toBeVisible();
  await expect(page.getByLabel('Tu nombre')).toBeFocused();
  await expect(page.getByLabel('Tu nombre')).toHaveAttribute('aria-invalid', 'true');

  await page.getByLabel('Tu nombre').fill('Ana');
  await expect(page.getByText('Escribe tu nombre.')).toBeHidden();
  await page.getByLabel('Correo o teléfono').fill('ana@example.com');
  await page.getByLabel('Fotos').setInputFiles({ name: 'house.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('photo') });
  await page.getByLabel(/tengo permiso/).check();
  await page.getByRole('button', { name: 'Enviar las fotos' }).click();
  await expect(page.getByRole('status')).toContainText('todavía no está activo');
  expect(requests).toEqual([]);
});

test('an address that does not exist gives the 404 page', async ({ page }) => {
  await page.goto('/no-existe/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aquí no hay nada');
});
