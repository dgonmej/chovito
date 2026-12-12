# Reconstrucción 3D de Cho Vito

Escena 3D interactiva del poblado, hecha con [Three.js](https://threejs.org) y WebGL 2, a partir de una fotografía aérea.
En la web está en [`/reconstruccion/`](https://chovito.dgonmej.com/reconstruccion/). Es un módulo independiente: no
depende del resto de la web y se puede montar en cualquier página.

## Probarla

```bash
npm install
npm run dev            # la web: http://localhost:4333/reconstruccion/
npm run ejemplo:3d     # la escena sola en una página de ejemplo: http://localhost:4334/examples/html/
npm run compilar:3d    # el módulo suelto: dist-reconstruccion/chovito-3d.js (Three.js incluido, ~175 KB comprimido)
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
- Vistas: aérea (el encuadre de la foto), la costa, las casas de cerca y desde el mar. El botón de volver lleva a la
  inicial. Con movimiento reducido, los cambios de vista son instantáneos y el mar empieza quieto.

## Cómo está hecha

Todo es geometría procedural: no hay modelos ni texturas que descargar.

| Archivo | Qué hace |
| --- | --- |
| `layout.ts` | Lo leído de la foto: la línea de costa y sus tramos, las 35 casas (posición, fachada, fondo, plantas, cubierta, color), muros, caminos, el paseo, la carretera, los grupos de árboles, las vistas de cámara y los límites. |
| `terrain.ts` | Malla de alturas: fondo marino, plataforma de lava, cala de callaos, acantilado, terrazas de las casas y ladera. Allana el suelo bajo las casas y la carretera, y pinta el terreno (roca, callaos, hormigón, tierra, matorral) con oclusión ambiental al pie de las casas. |
| `houses.ts` | Cada casa con su semilla: cuerpo encalado, anexo escalonado, zócalo pintado, puertas y ventanas con carpintería de color, azotea con pretil (roja, gris o blanca) o tejado de teja, depósitos, casetas, balcones y escaleras. Todo se fusiona en una malla por material. |
| `rocks.ts` | Escollera, borde de la plataforma, callaos y piedras de la ladera, con instancias. Marca cada roca en el mapa de la orilla para que el mar rompa contra ella. |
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
  margen, vuelve a subir.
- Instancias para rocas y vegetación, y geometrías fusionadas por material para las casas: unas 25 llamadas de dibujo.
- Solo se dibuja cuando hace falta: si el mar está quieto y la cámara no se mueve, no se gasta GPU. Tampoco con la
  escena fuera de la pantalla o la pestaña oculta.
- La carga va por pasos, cediendo el paso al navegador entre uno y otro para pintar el avance, y los shaders se compilan
  en paralelo donde el navegador lo permite.
- En la web, el módulo (y Three.js) se carga aparte, cuando la página ya se ve.

## Personalizar la escena

- **Una casa**: edita su entrada en `HOUSES` (`layout.ts`). `x` es la posición a lo largo de la costa, `d` la distancia
  desde la orilla, `width` la fachada al mar, `depth` el fondo, `floors` las plantas, `roof` la cubierta (`red`,
  `grey`, `white` o `tile`), `tint` el color de la cal y `turn` un giro extra en grados. Los detalles (anexo, ventanas,
  depósitos) salen de una semilla por casa: al mover una casa en la lista cambian sus detalles.
- **La costa**: `coastZones` decide dónde hay plataforma, cala o acantilado; `coastSmooth` y `coastZ` dibujan la línea.
- **Colores**: `palette.ts` (cal, zócalos, puertas, azoteas, piedra, tierra, matorral, agua, niebla y sol).
- **Vistas**: `VIEWS` en `layout.ts` (posición de la cámara y punto de mira, en metros). Para afinar una, muévete hasta
  el encuadre que quieras y lee `camera.position` y `controls.target`.
- **Hora del día**: el ángulo del sol está en `index.ts` (`sunDir`: 55° de altura). La niebla y la exposición, al lado.
- **Mar**: las ondas (`W`, dirección, longitud y altura) y la espuma, en `ocean.ts`.
- **Interfaz**: los textos y estilos, en `ui.ts`.

## Fidelidad

Es una reconstrucción artística a partir de una sola fotografía aérea, no un levantamiento. Las posiciones son
aproximadas, y donde la foto no deja ver (las traseras, lo que queda fuera del encuadre) se ha completado con elementos
sencillos y discretos del mismo tipo. Con más fotos y la memoria de los vecinos se puede ir corrigiendo `layout.ts`.
