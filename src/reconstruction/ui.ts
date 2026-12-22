/*
 * Scene interface, inside a Shadow DOM: it neither inherits nor touches the styles of the host site.
 * It takes the colours and fonts of the Cho Vito site if they exist (--paper, --ink, --sea, --rule, --font-serif,
 * --font-sans) and, if not, uses the same default values. Paper, ink and sea grey, square corners, no shadows.
 */
import type { MarkerSpec, ViewName, ViewSpec } from './layout.ts';

const css = /* css */ `
  :host {
    --cv-paper: var(--paper, #f3eee4);
    --cv-ink: var(--ink, #2b2925);
    --cv-muted: var(--ui-color-text-muted, #635d52);
    --cv-rule: var(--rule, #d3c9b6);
    --cv-sea: var(--sea, #4c5d66);
    --cv-focus: var(--ui-color-focus, var(--cv-sea));
    --cv-serif: var(--font-serif, 'Newsreader', 'Iowan Old Style', Palatino, Georgia, serif);
    --cv-sans: var(--font-sans, -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif);
    --cv-gap: var(--ui-space-3, 12px);
    --cv-ease: cubic-bezier(0.32, 0.72, 0, 1);
    display: block;
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 18rem;
    overflow: hidden;
    background: #9fb0ba;
    color: var(--cv-ink);
    font-family: var(--cv-sans);
    -webkit-tap-highlight-color: transparent;
  }

  @media (prefers-color-scheme: dark) {
    :host {
      --cv-paper: var(--paper, #17191a);
      --cv-ink: var(--ink, #e6e0d4);
      --cv-muted: var(--ui-color-text-muted, #a8a194);
      --cv-rule: var(--rule, #34383a);
      --cv-sea: var(--sea, #9fb3bd);
      background: #2a3338;
    }
  }

  /* Scene without sky: the page paper shows */
  :host([data-paper]) {
    background: var(--cv-paper);
  }

  /* Full screen without the native API (iPhone): it fills the window */
  :host([data-expanded]) {
    position: fixed;
    inset: 0;
    z-index: 2147483000;
    height: 100dvh;
    min-height: 0;
  }

  :host(:fullscreen) {
    width: 100vw;
    height: 100vh;
  }

  .root {
    position: absolute;
    inset: 0;
    container-type: size;
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    cursor: grab;
    outline: none;
  }

  canvas:active {
    cursor: grabbing;
  }

  canvas:focus-visible {
    outline: 2px solid var(--cv-focus);
    outline-offset: -4px;
  }

  /* Surface of the controls: paper, almost opaque, with a thin edge */
  .panel {
    background: var(--cv-paper);
    border: 1px solid var(--cv-rule);
    border-radius: 2px;
  }

  @supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    .panel {
      background: color-mix(in srgb, var(--cv-paper) 86%, transparent);
      -webkit-backdrop-filter: blur(14px) saturate(140%);
      backdrop-filter: blur(14px) saturate(140%);
    }
  }

  .views {
    position: absolute;
    left: 50%;
    bottom: max(var(--cv-gap), env(safe-area-inset-bottom));
    transform: translateX(-50%);
    display: grid;
    grid-template-columns: repeat(4, auto);
    padding: 3px;
    gap: 3px;
  }

  .actions {
    position: absolute;
    top: max(var(--cv-gap), env(safe-area-inset-top));
    right: max(var(--cv-gap), env(safe-area-inset-right));
    display: flex;
    flex-direction: column;
    padding: 3px;
    gap: 3px;
  }

  button {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: 44px;
    min-height: 44px;
    margin: 0;
    padding: 0 14px;
    border: 0;
    border-radius: 1px;
    background: transparent;
    color: var(--cv-ink);
    font: 500 0.8125rem/1.15 var(--cv-sans);
    letter-spacing: 0.005em;
    text-align: center;
    cursor: pointer;
    transition: background-color 180ms ease-out, color 180ms ease-out, transform 150ms ease-out;
  }

  .actions button {
    padding: 0;
  }

  button[aria-pressed='true'] {
    background: var(--cv-ink);
    color: var(--cv-paper);
  }

  @media (hover: hover) {
    button:hover:not([aria-pressed='true']) {
      background: color-mix(in srgb, var(--cv-ink) 9%, transparent);
    }
  }

  button:active {
    transform: scale(0.97);
  }

  button:focus-visible {
    outline: 2px solid var(--cv-focus);
    outline-offset: 2px;
  }

  svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* Markers: the dot touches the place and the label sits above */
  .marker {
    position: absolute;
    top: 0;
    left: 0;
    flex-direction: column;
    justify-content: flex-end;
    gap: 0;
    padding: 0;
    will-change: transform;
  }

  .marker[hidden] {
    display: none;
  }

  .marker:hover:not([aria-pressed='true']) {
    background: transparent;
  }

  /* The offset goes in transform: pressing does not scale it */
  .marker:active {
    transform: var(--at);
  }

  .marker {
    transform: var(--at);
    transition: none;
  }

  .marker span {
    padding: 6px 10px;
    white-space: nowrap;
  }

  .marker::after {
    content: '';
    width: 1px;
    height: 14px;
    background: var(--cv-ink);
  }

  .marker[data-below] {
    flex-direction: column-reverse;
  }

  @media (hover: hover) {
    .marker:hover span {
      background: var(--cv-ink);
      color: var(--cv-paper);
    }
  }

  .hint {
    position: absolute;
    top: max(var(--cv-gap), env(safe-area-inset-top));
    left: max(var(--cv-gap), env(safe-area-inset-left));
    box-sizing: border-box;
    max-width: min(22rem, calc(100% - 2 * var(--cv-gap) - 64px));
    margin: 0;
    padding: 8px 12px;
    font-size: 0.8125rem;
    line-height: 1.4;
    color: var(--cv-ink);
    transition: opacity 400ms var(--cv-ease);
    pointer-events: none;
  }

  .hint[data-hidden] {
    opacity: 0;
  }

  .veil {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 14px;
    padding: 24px;
    background: var(--cv-paper);
    text-align: center;
    transition: opacity 600ms var(--cv-ease), visibility 0s linear 600ms;
  }

  .veil[data-hidden] {
    opacity: 0;
    visibility: hidden;
  }

  .veil p {
    margin: 0;
    max-width: 26rem;
    font: 400 1.1875rem/1.45 var(--cv-serif);
  }

  .veil small {
    font-size: 0.8125rem;
    color: var(--cv-muted);
  }

  /* No 3D: an image of the scene, with the notice below */
  .veil img {
    max-width: 100%;
    max-height: min(60cqh, 30rem);
    object-fit: contain;
  }

  .bar {
    width: min(14rem, 60vw);
    height: 2px;
    background: var(--cv-rule);
    overflow: hidden;
  }

  .bar span {
    display: block;
    height: 100%;
    background: var(--cv-sea);
    transform-origin: left;
    transform: scaleX(var(--progress, 0));
    transition: transform 250ms ease-out;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* Narrow container: the four views take the width and their names may break into two lines */
  @container (max-width: 559px) {
    .views {
      left: var(--cv-gap);
      right: var(--cv-gap);
      transform: none;
      grid-template-columns: repeat(4, 1fr);
    }

    .views button {
      padding: 0 4px;
      font-size: 0.75rem;
    }

    .hint {
      font-size: 0.75rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .veil,
    .hint,
    .bar span,
    button {
      transition: none;
    }

    button:active {
      transform: none;
    }
  }
`;

const icons = {
  reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg>',
  closer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  farther: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
  water: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9c2 0 2-1.5 4.5-1.5S9.5 9 12 9s2.5-1.5 4.5-1.5S19 9 21 9"/><path d="M3 15c2 0 2-1.5 4.5-1.5S9.5 15 12 15s2.5-1.5 4.5-1.5S19 15 21 15"/></svg>',
  expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  collapse: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
};

export interface UiHandlers {
  onView: (view: ViewName) => void;
  onReset: () => void;
  /** Less than 1 zooms in; more than 1 zooms out */
  onZoom: (factor: number) => void;
  onMarker: (marker: MarkerSpec) => void;
  onWater: () => void;
  onFullscreen: () => void;
}

export interface UiTexts {
  /** Scene name for screen readers */
  region: string;
  loading: string;
}

/** Image shown if the scene cannot be drawn */
export interface Poster {
  src: string;
  alt: string;
}

export function createUi(shadow: ShadowRoot, options: { controls: boolean; touch: boolean; texts: UiTexts; views: Record<ViewName, ViewSpec>; markers: MarkerSpec[]; poster?: Poster }) {
  const style = document.createElement('style');
  style.textContent = css;
  const root = document.createElement('div');
  root.className = 'root';
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', options.texts.region);

  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Escena 3D del poblado. Arrastra o usa las flechas para girar, y las teclas más y menos para acercarte.');
  canvas.setAttribute('aria-roledescription', 'escena 3D');

  const hint = document.createElement('p');
  hint.className = 'hint panel';
  hint.textContent = options.touch
    ? 'Arrastra para girar. Con dos dedos, acércate y desplázate.'
    : 'Arrastra para girar, usa la rueda para acercarte y el botón derecho para desplazarte.';

  const views = document.createElement('div');
  views.className = 'views panel';
  views.setAttribute('role', 'group');
  views.setAttribute('aria-label', 'Vistas');
  const viewButtons = new Map<ViewName, HTMLButtonElement>();
  for (const [name, view] of Object.entries(options.views) as [ViewName, ViewSpec][]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = view.label;
    button.setAttribute('aria-pressed', 'false');
    button.dataset.view = name;
    views.append(button);
    viewButtons.set(name, button);
  }

  const actions = document.createElement('div');
  actions.className = 'actions panel';
  actions.setAttribute('role', 'group');
  actions.setAttribute('aria-label', 'Escena');
  const action = (label: string, icon: string, pressed?: boolean) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.innerHTML = icon;
    button.setAttribute('aria-label', label);
    button.title = label;
    if (pressed !== undefined) button.setAttribute('aria-pressed', String(pressed));
    actions.append(button);
    return button;
  };
  const closer = action('Acercar', icons.closer);
  const farther = action('Alejar', icons.farther);
  const reset = action('Volver a la vista inicial', icons.reset);
  const water = action('Movimiento del mar', icons.water, true);
  const fullscreen = action('Pantalla completa', icons.expand, false);

  const places = document.createElement('div');
  places.setAttribute('role', 'group');
  places.setAttribute('aria-label', 'Lugares');
  const markers = options.markers.map((marker) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'marker';
    button.hidden = true;
    button.toggleAttribute('data-below', !!marker.below);
    const label = document.createElement('span');
    label.className = 'panel';
    label.textContent = marker.label;
    button.append(label);
    places.append(button);
    return { marker, button };
  });

  const veil = document.createElement('div');
  veil.className = 'veil';
  veil.setAttribute('role', 'status');
  veil.innerHTML = '<p></p><div class="bar" aria-hidden="true"><span></span></div><small></small>';
  const veilText = veil.querySelector('p')!;
  veilText.textContent = options.texts.loading;
  const veilNote = veil.querySelector('small')!;

  root.append(canvas);
  if (options.controls) root.append(places, hint, views, actions);
  root.append(veil);
  shadow.append(style, root);

  return {
    canvas,
    bind(handlers: UiHandlers) {
      views.addEventListener('click', (event) => {
        const button = (event.target as HTMLElement).closest('button');
        if (button?.dataset.view) handlers.onView(button.dataset.view as ViewName);
      });
      closer.addEventListener('click', () => handlers.onZoom(0.75));
      farther.addEventListener('click', () => handlers.onZoom(1 / 0.75));
      for (const { marker, button } of markers)
        button.addEventListener('click', () => {
          handlers.onMarker(marker);
          // The marker disappears when zooming in: focus moves to the scene so it is not lost
          canvas.focus({ preventScroll: true });
        });
      reset.addEventListener('click', handlers.onReset);
      water.addEventListener('click', handlers.onWater);
      fullscreen.addEventListener('click', handlers.onFullscreen);
    },
    setProgress(progress: number, step: string) {
      veil.style.setProperty('--progress', String(progress));
      veilNote.textContent = step;
    },
    ready() {
      veil.dataset.hidden = '';
      veil.removeAttribute('role');
      veil.setAttribute('aria-hidden', 'true');
    },
    fail(message: string) {
      veilText.textContent = message;
      veil.querySelector('.bar')?.remove();
      veilNote.textContent = '';
      for (const part of [views, actions, hint, places]) part.remove();
      canvas.remove();
      if (!options.poster) return;
      const image = document.createElement('img');
      image.src = options.poster.src;
      image.alt = options.poster.alt;
      veil.prepend(image);
    },
    hideHint() {
      hint.dataset.hidden = '';
    },
    setView(view: ViewName | null) {
      for (const [name, button] of viewButtons) button.setAttribute('aria-pressed', String(name === view));
    },
    /**
     * Places the markers. `project` gives the point in pixels, or null if it is not visible. Those that go off screen, cover the
     * buttons or overlap an earlier one are hidden
     */
    placeMarkers(project: (marker: MarkerSpec) => { x: number; y: number } | null) {
      if (!markers.length || !options.controls) return;
      const { clientWidth, clientHeight } = root;
      const taken = [views, actions, hint].filter((panel) => !('hidden' in panel.dataset)).map((panel) => ({ left: panel.offsetLeft - (panel === views && clientWidth >= 560 ? panel.offsetWidth / 2 : 0), top: panel.offsetTop, width: panel.offsetWidth, height: panel.offsetHeight }));
      for (const { marker, button } of markers) {
        const point = project(marker);
        if (!point) {
          button.hidden = true;
          continue;
        }
        button.hidden = false;
        const width = button.offsetWidth;
        const height = button.offsetHeight;
        const box = { left: Math.round(point.x - width / 2), top: Math.round(marker.below ? point.y : point.y - height), width, height };
        const clash = taken.some((t) => box.left < t.left + t.width && t.left < box.left + width && box.top < t.top + t.height && t.top < box.top + height);
        if (clash || box.left < 0 || box.top < 0 || box.left + width > clientWidth || box.top + height > clientHeight) {
          button.hidden = true;
          continue;
        }
        button.style.setProperty('--at', `translate(${box.left}px, ${box.top}px)`);
        taken.push(box);
      }
    },
    setWater(on: boolean) {
      water.setAttribute('aria-pressed', String(on));
    },
    setFullscreen(on: boolean) {
      fullscreen.setAttribute('aria-pressed', String(on));
      fullscreen.innerHTML = on ? icons.collapse : icons.expand;
    },
  };
}

export type Ui = ReturnType<typeof createUi>;
