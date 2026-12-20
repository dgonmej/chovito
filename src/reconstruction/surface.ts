/*
 * Superficies con textura y relieve sobre los materiales de Three.js. Las texturas se proyectan en coordenadas del mundo
 * (según hacia dónde mira cada cara), así no hace falta UV y no se estiran en los riscos. El tono lo pone el color del
 * vértice; la textura lo varía y su altura inclina la normal para que la luz dibuje las piedras.
 */
import * as THREE from 'three';

const PARS = /* glsl */ `
  varying vec3 vSpot;
  vec4 projected(sampler2D t, vec3 p, vec3 n) {
    vec3 w = pow(abs(n), vec3(5.0));
    w /= w.x + w.y + w.z;
    return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z;
  }
  // Inclina la normal según cómo cambia la altura (en metros) de un píxel a otro
  vec3 relief(vec3 n, float h) {
    vec3 dx = dFdx(-vViewPosition);
    vec3 dy = dFdy(-vViewPosition);
    vec3 r1 = cross(dy, n);
    vec3 r2 = cross(n, dx);
    float det = dot(dx, r1);
    return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
  }
`;

interface Patch {
  key: string;
  uniforms: Record<string, THREE.Texture>;
  /** Declaraciones de vértice y de fragmento */
  vertexPars?: string;
  vertexMain?: string;
  fragmentPars?: string;
  /** Debe dejar en `bump` la altura en metros y modificar `diffuseColor` */
  color: string;
  roughness?: string;
}

export function patchSurface(material: THREE.MeshStandardMaterial, patch: Patch) {
  material.onBeforeCompile = (shader) => {
    for (const [name, value] of Object.entries(patch.uniforms)) shader.uniforms[name] = { value };
    const samplers = Object.keys(patch.uniforms).map((name) => `uniform sampler2D ${name};`).join('\n');
    shader.vertexShader = `varying vec3 vSpot;\n${patch.vertexPars ?? ''}\n${shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      vec4 spot = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        spot = instanceMatrix * spot;
      #endif
      vSpot = (modelMatrix * spot).xyz;
      ${patch.vertexMain ?? ''}`,
    )}`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${PARS}\n${samplers}\n${patch.fragmentPars ?? ''}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 facing = inverseTransformDirection(normalize(vNormal), viewMatrix);
        float bump = 0.0;
        ${patch.color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${patch.roughness ?? ''}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = relief(normal, bump);');
  };
  // Estas texturas no están en las propiedades del material: se liberan con él
  material.addEventListener('dispose', () => Object.values(patch.uniforms).forEach((texture) => texture.dispose()));
  material.customProgramCacheKey = () => `superficie-${patch.key}`;
  return material;
}

/** El suelo: mezcla de tierra, lava, callaos y hormigón según `aMix` (lava, callaos, liso, mojado) */
export const groundMaterial = (lava: THREE.Texture, pebbles: THREE.Texture, earth: THREE.Texture) =>
  patchSurface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, envMapIntensity: 0.7 }), {
    key: 'suelo',
    uniforms: { uLava: lava, uPebbles: pebbles, uEarth: earth },
    vertexPars: 'attribute vec4 aMix; varying vec4 vMix;',
    vertexMain: 'vMix = aMix;',
    fragmentPars: 'varying vec4 vMix;',
    color: /* glsl */ `
      vec4 soil = texture2D(uEarth, vSpot.xz / 4.3) * 0.65 + texture2D(uEarth, vSpot.zx / 13.7 + 0.37) * 0.35;
      vec4 rock = projected(uLava, vSpot / 5.1, facing) * 0.6 + projected(uLava, vSpot.yzx / 13.3 + 0.21, facing.yzx) * 0.4;
      vec4 stones = texture2D(uPebbles, vSpot.xz / 2.7);
      // La altura de cada textura decide quién asoma en la frontera: la piedra sale entre la tierra
      float lavaMix = smoothstep(0.35, 0.65, vMix.x + (rock.a - 0.5) * 0.5 * step(0.02, vMix.x));
      float stoneMix = smoothstep(0.35, 0.65, vMix.y + (stones.a - 0.5) * 0.4 * step(0.02, vMix.y));
      // Los callaos ruedan: en una pared no se sostienen, y ahí asoma la lava
      float flatness = smoothstep(0.45, 0.92, facing.y);
      lavaMix = max(lavaMix, stoneMix * (1.0 - flatness));
      stoneMix *= flatness;
      vec4 skin = mix(mix(soil, rock, lavaMix), stones, stoneMix);
      vec3 grain = mix(skin.rgb * 2.1, vec3(0.8 + 0.4 * soil.g), vMix.z);
      diffuseColor.rgb *= grain;
      bump = mix(mix(soil.a * 0.16, rock.a * 0.75, lavaMix), stones.a * 0.11, stoneMix) * (1.0 - vMix.z * 0.9);
    `,
    roughness: 'roughnessFactor = mix(roughnessFactor, 0.42, vMix.w * (1.0 - vMix.z));',
  });

/** Lava suelta: bloques, roques y el canto del bloque */
export const lavaMaterial = (lava: THREE.Texture, size: number, height: number) =>
  patchSurface(new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.6 }), {
    key: `lava-${size}-${height}`,
    uniforms: { uLava: lava },
    color: /* glsl */ `
      vec4 rock = projected(uLava, vSpot / ${size.toFixed(2)}, facing);
      diffuseColor.rgb *= rock.rgb * 2.2;
      // Mojada y más oscura junto al agua
      float damp = 1.0 - smoothstep(0.1, 1.1, vSpot.y + rock.a * 0.4);
      diffuseColor.rgb *= mix(1.0, 0.5, damp);
      bump = rock.a * ${height.toFixed(3)};
    `,
    roughness: 'roughnessFactor = mix(roughnessFactor, 0.4, damp);',
  });

export type Finish = 'lime' | 'plain' | 'roof' | 'paint';

/**
 * Obra y pintura envejecidas. `aFoot` es la altura sobre el suelo de cada casa: abajo se acumulan la suciedad y los
 * desconchones, y desde arriba bajan los churretes.
 */
export function wornMaterial(wear: THREE.Texture, finish: Finish) {
  const color: Record<Finish, string> = {
    lime: /* glsl */ `
      float stain = smoothstep(0.42, 0.72, texture2D(uWear, wallUv / 7.0).r);
      float drip = smoothstep(0.5, 0.75, texture2D(uWear, vec2(wallUv.x / 1.9, wallUv.y / 26.0)).r) * upright;
      float low = 1.0 - smoothstep(0.0, 1.5, vFoot);
      vec4 coat = texture2D(uWear, wallUv / 3.4);
      // La cal se cae sobre todo abajo, y deja ver el enfoscado
      float chip = smoothstep(0.755, 0.775, coat.b + low * 0.1) * upright;
      diffuseColor.rgb *= 1.0 - stain * 0.1 - drip * 0.13 - grain * 0.07;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.69, 0.56), low * (0.3 + stain * 0.4));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.245, 0.19) * (0.7 + grain * 0.6), chip * 0.85);
      diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(-0.3, 0.9, vFoot));
      bump = coat.a * 0.022 - chip * 0.02;`,
    plain: /* glsl */ `
      vec4 coat = texture2D(uWear, wallUv / 4.2);
      diffuseColor.rgb *= 0.72 + coat.r * 0.42 + (grain - 0.5) * 0.3;
      diffuseColor.rgb *= mix(0.65, 1.0, smoothstep(-0.2, 0.9, vFoot));
      bump = coat.a * 0.04 + grain * 0.012;`,
    roof: /* glsl */ `
      vec4 coat = texture2D(uWear, wallUv / 5.5);
      float worn = smoothstep(0.5, 0.68, coat.r);
      diffuseColor.rgb *= 0.82 + (grain - 0.5) * 0.3 + coat.b * 0.22;
      // La pintura se gasta y asoma el cemento; en los bajos se queda el agua
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.4, 0.37, 0.32) * (0.75 + grain * 0.5), worn * 0.45);
      diffuseColor.rgb *= 1.0 - smoothstep(0.58, 0.7, coat.b) * 0.25;
      bump = coat.a * 0.03;`,
    paint: /* glsl */ `
      vec4 coat = texture2D(uWear, wallUv / 1.7);
      diffuseColor.rgb *= 0.86 + grain * 0.26;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55 + 0.1, smoothstep(0.66, 0.7, coat.b) * 0.6);
      bump = grain * 0.004;`,
  };
  return patchSurface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: finish === 'paint' ? 0.62 : 0.92 }), {
    key: `obra-${finish}`,
    uniforms: { uWear: wear },
    vertexPars: 'attribute float aFoot; varying float vFoot;',
    vertexMain: 'vFoot = aFoot;',
    fragmentPars: 'varying float vFoot;',
    color: /* glsl */ `
      float upright = 1.0 - step(0.6, abs(facing.y));
      vec2 along = normalize(vec2(-facing.z, facing.x) + 1e-5);
      vec2 wallUv = mix(vSpot.xz, vec2(dot(vSpot.xz, along), vSpot.y), upright);
      float grain = texture2D(uWear, wallUv / 1.3).g;
      ${color[finish]}`,
  });
}

/** Teja y chapa: aquí sí hay UV, que siguen la caída del tejado */
export const roofingMaterial = (map: THREE.Texture, key: string, height: number) =>
  patchSurface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }), {
    key,
    uniforms: { uSkin: map },
    vertexPars: 'attribute vec2 aSkin; varying vec2 vSkin;',
    vertexMain: 'vSkin = aSkin;',
    fragmentPars: 'varying vec2 vSkin;',
    color: /* glsl */ `
      vec4 skin = texture2D(uSkin, vSkin);
      diffuseColor.rgb *= skin.rgb * 2.1;
      bump = skin.a * ${height.toFixed(3)};`,
  });
