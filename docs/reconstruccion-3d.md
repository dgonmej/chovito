# Reconstrucción 3D de Cho Vito

Escena 3D interactiva del poblado, hecha con [Three.js](https://threejs.org) y WebGL 2, sobre el
plano calcado de la ortofoto de 2008 y el relieve real del IGN.
En la web está en [`/reconstruccion/`](https://chovito.dgonmej.com/reconstruccion/). Es un módulo independiente: no
depende del resto de la web y se puede montar en cualquier página.

## Probarla

```bash
npm install
npm run dev            # la web: http://localhost:4333/reconstruccion/
npm run ejemplo:3d     # la escena sola en una página de ejemplo: http://localhost:4334/examples/html/
npm run compilar:3d    # el módulo suelto: dist-reconstruccion/chovito-3d.js (Three.js incluido, ~200 KB comprimido)
```

## Cómo se usa

```js
import { mountChoVito } from './chovito-3d.js'; // o '../reconstruction/index.ts' dentro de este proyecto

const scene = mountChoVito(document.querySelector('#cho-vito'), {
  quality: 'auto',        // 'auto' | 'high' | 'medium' | 'low'
  initialView: 'aerial',  // 'aerial' | 'coast' | 'houses' | 'sea'
  controls: true,         // los controles propios; con false se manejan desde fuera con la API
  animateWater: true,     // por defecto, sí, salvo que el sistema pida reducir el movimiento
  onProgress: (p) => {},  // avance de la carga, de 0 a 1
});

await scene.ready;        // true si se ha dibujado; false si el navegador no puede (sin WebGL 2)
scene.setView('sea');     // vuela a una vista; { instant: true } para saltar
scene.resetView();        // vuelve a la vista inicial
scene.setWaterAnimation(false);
await scene.toggleFullscreen();
scene.dispose();          // al desmontar: para el bucle, libera la GPU y quita la escena del DOM
```

- El contenedor solo necesita una altura (la escena ocupa todo su tamaño y se adapta al cambiar, con `ResizeObserver`).
  Sirve igual para una sección de una página que para una a pantalla completa.
- Todo se dibuja dentro de un Shadow DOM: no hereda estilos de la página ni deja estilos globales.
- La interfaz toma los colores y las letras de la web de Cho Vito si existen (`--paper`, `--ink`, `--sea`, `--rule`,
  `--font-serif`, `--font-sans`) y sigue el modo claro u oscuro del sistema. En otra web, basta con definir esas
  variables para adaptarla.
- Ejemplos: [`examples/html/index.html`](../examples/html/index.html) (página normal, montar y desmontar) y
  [`examples/angular/cho-vito-3d.component.ts`](../examples/angular/cho-vito-3d.component.ts) (componente
  independiente, creado fuera de la zona de Angular y liberado en `ngOnDestroy`).

## Navegación

- Ratón: arrastrar para girar (360°), rueda para acercar hacia el puntero, botón derecho para desplazar a ras del suelo.
- Táctil: un dedo gira; dos dedos acercan y desplazan.
- Teclado (con la escena enfocada): flechas para girar e inclinar (con mayúsculas, más deprisa), `+` y `-` para acercar.
- Límites: el punto de mira no sale de la zona del poblado, la cámara no baja del suelo ni del agua, y la distancia y la
  inclinación están acotadas (`BOUNDS` en `layout.ts`).
- Vistas: aérea (desde el mismo lado que la foto original), la costa, las casas de cerca y desde el mar. El botón de volver lleva a la
  inicial. Con movimiento reducido, los cambios de vista son instantáneos y el mar empieza quieto.

## Cómo está hecha

Todo es geometría procedural: no hay modelos ni texturas que descargar.

| Archivo | Qué hace |
| --- | --- |
| `layout.ts` | El plano: la orilla y su tipo, las casas (contorno, cotas, cubierta), explanadas, caminos, muros, escaleras, barcas, árboles, los edificios del entorno, las vistas y los límites. |
| `terrain.ts` | Malla de alturas: el relieve del IGN con la orilla, las explanadas, los caminos y el suelo de cada casa tallados encima; las losas de hormigón, las cintas de camino y, alrededor, las laderas del fondo. |
| `houses.ts` | Levanta cada casa sobre su contorno: muros, azotea con pretil, teja o chapa, porches, balcones, y puertas y ventanas solo donde la pared queda a la vista. También muros, escaleras, barcas, postes y el entorno en volumen. Una malla por material. |
| `relief.ts` | El relieve real (MDT05 y MDT25 del IGN), remuestreado y guardado en base64. |
| `rocks.ts` | Lava en los tramos de roca, callaos en las playas, los roques de la punta y piedras de la ladera, con instancias. Marca cada roca en el mapa de la orilla para que el mar rompa contra ella. |
| `vegetation.ts` | Matas, árboles y palmeras con instancias, y las gaviotas. |
| `ocean.ts` | Shader del mar: oleaje (suma de ondas), rizos por píxel, color según la profundidad, reflejo del cielo, brillo del sol y espuma en la orilla y en las olas que rompen. |
| `textures.ts` | Texturas generadas con canvas (cal, hormigón, tierra, teja) y UV en metros para que no se repitan. |
| `quality.ts` | Niveles de calidad y resolución adaptativa. |
| `camera.ts` | OrbitControls, límites, teclado y vuelos entre vistas. |
| `ui.ts` | La interfaz (carga, vistas, volver, mar, pantalla completa) y sus estilos. |
| `index.ts` | Monta todo, el bucle de dibujo y `dispose()`. |

### Rendimiento

- Tres niveles (`quality.ts`): en móviles y equipos modestos baja la resolución del terreno, el tamaño de las sombras,
  el número de rocas y plantas y el detalle del agua. El pixel ratio tiene tope (2, 1,5 o 1,25).
- Resolución adaptativa: si los fotogramas pasan de ~24 ms, la resolución baja poco a poco (hasta el 55 %); si sobra
  margen, vuelve a subir. Si ni así puede (equipos sin tarjeta gráfica), baja al 35 % y, si sigue igual, el mar se para
  solo; se puede volver a mover con su botón.
- Instancias para rocas y vegetación, y geometrías fusionadas por material para las casas: unas 36 llamadas de dibujo.
- Las sombras se calculan una sola vez, porque nada de lo que las da se mueve.
- Solo se dibuja cuando hace falta: si el mar está quieto y la cámara no se mueve, no se gasta GPU. Tampoco con la
  escena fuera de la pantalla o la pestaña oculta.
- La carga va por pasos, cediendo el paso al navegador entre uno y otro para pintar el avance, y los shaders se compilan
  en paralelo donde el navegador lo permite.
- En la web, el módulo (y Three.js) se carga aparte, cuando la página ya se ve.

## Personalizar la escena

- **El calco**: todo `layout.ts` va en píxeles de una ventana fija de la ortofoto, con el norte arriba. Para volver a
  ponerlo encima, pide esa misma imagen a GRAFCAN (servicio `OrtoUrb_2008`, capa `OU`, EPSG:4326, WMS 1.1.1,
  `BBOX=-16.36010,28.37975,-16.35890,28.38055`, 1500 × 1133 px) y lee las coordenadas en cualquier editor de imágenes.
- **Una casa**: edita su entrada en `HOUSES`. `plan` es el contorno; `base` y `top`, las cotas del suelo y de la azotea en
  metros sobre el mar; `roof`, la cubierta (`red`, `green`, `grey`, `white`, `tile` o `tin`). Con `porch`, `balcony`,
  `plinth`, `stones` y `fall` se añaden porche, balcón, zócalo, piedras en la cal y caída del tejado. Las ventanas salen de
  una semilla por casa: al cambiar el orden de la lista cambian.
- **La costa**: `SHORE` es la línea de agua y el tipo de cada tramo (`beach`, `rock` o `wall`).
- **Explanadas y caminos**: `PADS` (con su cota) y `PATHS`.
- **Colores**: `palette.ts` (cal, zócalos, puertas, azoteas, piedra, tierra, matorral, agua, niebla y sol).
- **Vistas**: `VIEWS` en `layout.ts` (posición de la cámara y punto de mira, en metros). Para afinar una, muévete hasta
  el encuadre que quieras y lee `camera.position` y `controls.target`.
- **Hora del día**: el ángulo del sol está en `index.ts` (`sunDir`: 46° de altura). La niebla y la exposición, al lado.
- **Mar**: las ondas (`W`, dirección, longitud y altura) y la espuma, en `ocean.ts`.
- **Interfaz**: los textos y estilos, en `ui.ts`.

## Fidelidad y fuentes

Es una reconstrucción artística, no un levantamiento:

- **Planta**: calcada a ojo de la ortofoto urbana de 2007-2008 de GRAFCAN, a 8 cm por píxel. Los contornos pueden desviarse
  algunos decímetros, y algún volumen pegado a otro puede estar mal separado.
- **Relieve**: modelo digital del terreno del IGN (MDT05 y MDT25, CC BY 4.0 scne.es). Es posterior al derribo: las terrazas de
  las casas están puestas a mano.
- **Alturas, colores y detalles**: estimados con las fotos del Ministerio anteriores a las obras. Las traseras y lo que no
  sale en ninguna foto se ha completado con lo más sencillo.
- **Entorno** (pueblo, bloques, central térmica): solo volúmenes, para situar el poblado.

La ortofoto y las fotos se han usado como referencia; no se incluyen en el repositorio ni en la web.
