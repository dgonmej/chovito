# Cho Vito

Web de [chovito.dgonmej.com](https://chovito.dgonmej.com): la historia de Cho Vito, el poblado marinero de Las Caletillas
(Candelaria, Tenerife) derribado entre 2008 y 2012 en aplicación de la Ley de Costas. Estática, con [Astro](https://astro.build)
y los componentes de [dgonmej-ui](https://ui.dgonmej.com) con un tema propio.

```bash
npm install
npm run dev        # http://localhost:4333
npm run check      # tipos
npm run test:e2e   # compila y prueba todas las páginas en 4 anchos, claro y oscuro (npx playwright install webkit la primera vez)
npm run example:3d   # la reconstrucción 3D sola, en una página de ejemplo (http://localhost:4334/examples/html/)
npm run build:3d  # la reconstrucción 3D como módulo suelto para otras webs (dist-reconstruction/chovito-3d.js)
```

## Cómo está hecha

- `src/lib/history.ts`: la entrada, los seis capítulos del recorrido y las fechas. Cada capítulo dice de qué fuentes sale.
- `src/lib/sources.ts`: lo publicado que usa la web (noticias, opinión y textos de asociaciones, marcados como tales).
- `src/lib/site.ts`: datos comunes y el menú.
- `src/styles/global.css`: el tema. Papel, tinta, sepia y gris de mar; Newsreader (servida desde la propia web) para narrar y la letra del sistema para rótulos; esquinas rectas. Todos los pares cumplen WCAG AA en claro y en oscuro.
- `src/components/`: la cabecera y el pie, `Photo.astro` (foto con pie de archivo, o el hueco mientras falta), `BeforeAfter.astro` (antes y ahora con una barra) y `SourceLinks.astro` (las fuentes de cada bloque).
- `src/pages/`: la historia (`index.astro`), la ley explicada, el poblado, el poblado en 3D, el formulario de fotos (solo maquetado: no envía nada todavía) y las fuentes.
- `src/reconstruction/`: la reconstrucción 3D del poblado con Three.js, un módulo independiente que se monta con
  `mountChoVito(contenedor)`. Cómo se usa, cómo está hecha y cómo personalizarla: [`docs/reconstruction-3d.md`](docs/reconstruction-3d.md).
  Ejemplos de integración en HTML y Angular en `examples/`.

La web sigue el modo claro u oscuro del sistema y no guarda nada en el navegador.

## Galería

Las fotos de `/fotos/` no están en el repo: viven en el álbum público `chovito` de la biblioteca de dgonmej-api (CV-04), con su autor, licencia, fecha, lugar y punto de enfoque, y se eligen en el panel. Solo fotos con permiso.

- `npm run photos` descarga sus variantes (AVIF y WebP) a `public/photos/` y sus datos a `src/data/photos.json`, fuera de git. `dev`, `build` y `check` lo hacen solos. Con `DGONMEJ_API=http://localhost:3001` se usa la API local.
- Si la API no responde, se compila sin fotos; el despliegue, en cambio, falla antes de subir nada.
- Al cambiar el álbum, la web no se actualiza sola: hay que relanzar «Desplegar» (`gh workflow run deploy.yml --repo dgonmej/chovito`).

## Al clonar el repositorio

```bash
git config core.hooksPath .githooks
```

Activa la comprobación del `package-lock.json` en Linux (con Docker) antes de subir.

## Despliegue

Al fusionar en `main`, «Comprobar» prueba la web y, si pasa, «Desplegar» la sube a `/srv/apps/chovito`. La configuración de
nginx está en `deploy/`.

## Licencia

El código es MIT. Los textos de esta web y las fotografías no lo son: las fotos son de sus autores y familias, y los artículos enlazados, de sus medios.
