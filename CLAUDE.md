# chovito

Web histórica de Cho Vito, el poblado marinero de Las Caletillas (Candelaria). Astro estático con dgonmej-ui y un tema propio. Detalle en `README.md`. Tareas en el área **CV** de dgonmej-api.

- Local: `npm run dev` (:4333). Comprobar: `npm run check`, `npm run test:e2e` (4 anchos, claro y oscuro, WebKit).
- Solo en español.
- Tono neutro y solemne, «como la historia de nuestros abuelos». Cada dato sale de una fuente de `src/lib/sources.ts`; si las fuentes no coinciden, el texto lo dice. Nada sin contrastar.
- Estética sobria, no la de Apple por defecto: papel, tinta, sepia y gris de mar, serif para narrar, esquinas rectas, sin colores vivos ni sombras (`src/styles/global.css`).
- Fotos y testimonios, solo con permiso y con su crédito. Enlazar a los medios, no copiar sus textos.
- Si algo guarda datos (el formulario, en la fase 2), añadirlo a la página legal de portfolio.
- Despliegue: automático al fusionar en `main`.
- Reconstrucción 3D (`src/reconstruction/`, Three.js): módulo independiente, sin depender del resto de la web. Lo leído de la foto está en `layout.ts`; detalle en `docs/reconstruccion-3d.md`. Probar cambios visuales también en WebKit.
