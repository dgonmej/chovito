# chovito

Web histórica de Cho Vito, el poblado marinero de Las Caletillas (Candelaria). Astro estático con dgonmej-ui y un tema propio. Detalle en `README.md`. Tareas en el área **CV** de dgonmej-api.

- Local: `npm run dev` (:4333). Comprobar: `npm run check`, `npm run test:e2e` (4 anchos, claro y oscuro, WebKit).
- Solo en español.
- Tono solemne y reivindicativo, del lado de los vecinos: lo que pasó fue una injusticia (abusos en los desalojos, doble vara de medir, una reforma posterior que salvó a otros) y el texto lo dice. Cada dato sale de una fuente de `src/lib/sources.ts`; lo que solo consta como denuncia de los vecinos se cuenta como denuncia, y si las fuentes no coinciden, el texto lo dice. Nada sin contrastar.
- Estética sobria, no la de Apple por defecto: papel, tinta, sepia y gris de mar, serif para narrar, esquinas rectas, sin colores vivos ni sombras (`src/styles/global.css`).
- Fotos y testimonios, solo con permiso y con su crédito. Enlazar a los medios, no copiar sus textos.
- Si algo guarda datos (el formulario, en la fase 2), contarlo en `src/pages/legal/` y cambiar su fecha.
- Reconstrucción 3D (`src/reconstruction/`, Three.js): módulo independiente, sin depender del resto de la web. El plano calcado de la ortofoto de 2008 está en `layout.ts`; la maqueta con IA, en `model/`, es solo ambiente y la página debe avisarlo. Detalle en `docs/reconstruccion-3d.md`. Probar cambios visuales también en WebKit.
- Despliegue: automático al fusionar en `main`.
