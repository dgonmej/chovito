/*
 * Cada página carga sin errores y sin desbordar a lo ancho, en móvil, tableta y escritorio, en claro y en oscuro;
 * el recorrido, la comparación de antes y ahora, la reconstrucción en 3D y el formulario de fotos funcionan.
 */
import { expect, test, type Page } from '@playwright/test';

const PAGES = ['/', '/la-ley/', '/el-poblado/', '/fotos/', '/reconstruccion/', '/tus-fotos/', '/fuentes/', '/legal/'];
const FILES = ['/robots.txt', '/sitemap.xml', '/favicon.ico', '/og.png', '/mark.svg', '/site.webmanifest', '/404.html'];
const WIDTHS = [320, 375, 768, 1280];
const SCHEMES = ['light', 'dark'] as const;

/** Lo que sobresale a lo ancho (0 si nada) y el elemento responsable, para el mensaje de error */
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
    test(`las páginas a ${width} px en ${scheme === 'light' ? 'claro' : 'oscuro'}`, async ({ page }) => {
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
        expect(excess, `${path} desborda ${excess} px por ${culprit}`).toBe(0);
      }
      expect(errors).toEqual([]);
    });

test('los archivos que genera la web responden', async ({ request }) => {
  for (const path of FILES) expect((await request.get(path)).status(), path).toBe(200);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  for (const path of PAGES) expect(sitemap).toContain(`https://chovito.dgonmej.com${path}`);
});

test('el pie lleva a la página legal de esta web, y explica cómo pedir que se retire una foto', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Legal y privacidad' }).click();
  await expect(page).toHaveURL(/\/legal\/$/);
  await expect(page.getByRole('heading', { name: 'Si sales en una foto, o es tuya' })).toBeVisible();
  // Lo que dice de las cookies y del navegador tiene que ser verdad
  for (const path of PAGES) await page.goto(path);
  expect(await page.context().cookies()).toEqual([]);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
});

test('el menú marca la sección en la que se está', async ({ page }) => {
  await page.goto('/la-ley/');
  const nav = page.getByRole('navigation', { name: 'Secciones' });
  await expect(nav.getByRole('link', { name: 'La ley' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Historia' })).not.toHaveAttribute('aria-current');
  await nav.getByRole('link', { name: 'Fuentes' }).click();
  await expect(page).toHaveURL(/\/fuentes\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lo que se publicó');
});

test('el índice lleva a cada capítulo, y cada capítulo cita sus fuentes', async ({ page }) => {
  await page.goto('/');
  const index = page.getByRole('navigation', { name: 'El recorrido' }).getByRole('link');
  await expect(index).toHaveCount(6);
  await index.nth(4).click();
  await expect(page).toHaveURL(/#los-derribos$/);
  await expect(page.getByRole('heading', { name: 'Los derribos' })).toBeInViewport();
  for (const id of ['el-mar', 'la-vida', 'la-ley', 'la-lucha', 'los-derribos', 'hoy'])
    expect(await page.locator(`#${id} a[href^="https://"]`).count(), id).toBeGreaterThan(0);
});

test('las fotos de los capítulos cargan y enlazan su licencia y su original', async ({ page }) => {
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

test('antes y ahora se compara con la barra y con el teclado', async ({ page }) => {
  await page.goto('/#hoy');
  const slider = page.getByRole('slider', { name: 'Comparar antes y ahora' });
  const frame = page.locator('[data-compare]');
  await expect(frame).toHaveAttribute('style', /--pos: 50%/);
  // Las dos ilustraciones cargan (AVIF o WebP, según el navegador)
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

test('la galería enseña las fotos del álbum con su pie, o invita a compartirlas si aún no hay', async ({ page }) => {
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
  await expect(first.locator('source[type="image/avif"]')).toHaveAttribute('srcset', /^\/fotos\/.+ \d+w/);
  await expect(first.getByRole('link', { name: /^Ver la foto entera/ })).toHaveAttribute('href', /^\/fotos\/[a-f0-9]{24}-\d+\.webp$/);
  // Las fotos con licencia Creative Commons la enlazan, junto a su fuente, como pide la licencia
  for (const link of await gallery.locator('a[rel~="license"]').all()) {
    await expect(link).toHaveAttribute('href', /^https:\/\/creativecommons\.org\/licenses\/[a-z-]+\/\d\.\d\/deed\.es$/);
  }
  for (const link of await gallery.getByRole('link', { name: /^Ver (en Flickr|la fuente):/ }).all()) {
    await expect(link).toHaveAttribute('href', /^https:\/\//);
  }
});

test('la reconstrucción en 3D carga y cambia de vista, o explica por qué no puede', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Con movimiento reducido el mar empieza quieto: la CI dibuja sin tarjeta gráfica y animarlo la bloquea
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/reconstruccion/');
  const scene = page.getByRole('region', { name: 'Reconstrucción en 3D de Cho Vito' });
  await expect(scene).toBeVisible();
  // Sin WebGL 2 (algunos navegadores sin tarjeta gráfica) se avisa en lugar de dibujar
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
  await scene.getByRole('button', { name: 'Volver a la vista inicial' }).click();
  await expect(views.getByRole('button', { name: 'Vista aérea' })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('el formulario de fotos avisa de lo que falta y no envía nada todavía', async ({ page }) => {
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
  await page.getByLabel('Fotos').setInputFiles({ name: 'casa.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('foto') });
  await page.getByLabel(/tengo permiso/).check();
  await page.getByRole('button', { name: 'Enviar las fotos' }).click();
  await expect(page.getByRole('status')).toContainText('todavía no está activo');
  expect(requests).toEqual([]);
});

test('una dirección que no existe da la página 404', async ({ page }) => {
  await page.goto('/no-existe/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aquí no hay nada');
});
