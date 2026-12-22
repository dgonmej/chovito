/*
 * Textured and bumped surfaces on top of the Three.js materials. Textures are projected in world coordinates
 * (according to which way each face points), so no UVs are needed and they do not stretch on the cliffs. The tone comes from the
 * vertex colour; the texture varies it and its height tilts the normal so the light picks out the stones.
 */
import * as THREE from 'three';

const PARS = /* glsl */ `
  varying vec3 vSpot;
  vec4 projected(sampler2D t, vec3 p, vec3 n) {
    vec3 w = pow(abs(n), vec3(5.0));
    w /= w.x + w.y + w.z;
    return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z;
  }
  // Tilts the normal according to how the height (in metres) changes from one pixel to the next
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
  /** Vertex and fragment declarations */
  vertexPars?: string;
  vertexMain?: string;
  fragmentPars?: string;
  /** Must leave the height in metres in `bump` and modify `diffuseColor` */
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
  // These textures are not in the material properties: they are freed along with it
  material.addEventListener('dispose', () => Object.values(patch.uniforms).forEach((texture) => texture.dispose()));
  material.customProgramCacheKey = () => `superficie-${patch.key}`;
  return material;
}

/** The ground: a mix of earth, lava, boulders and concrete according to `aMix` (lava, boulders, smooth, wet) */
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
      // The height of each texture decides which one shows at the border: the stone pokes out of the earth
      float lavaMix = smoothstep(0.35, 0.65, vMix.x + (rock.a - 0.5) * 0.5 * step(0.02, vMix.x));
      float stoneMix = smoothstep(0.35, 0.65, vMix.y + (stones.a - 0.5) * 0.4 * step(0.02, vMix.y));
      // Boulders roll: they do not stay on a wall, and the lava shows there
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

/** Loose lava: blocks, stacks and the edge of the block */
export const lavaMaterial = (lava: THREE.Texture, size: number, height: number) =>
  patchSurface(new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.6 }), {
    key: `lava-${size}-${height}`,
    uniforms: { uLava: lava },
    color: /* glsl */ `
      vec4 rock = projected(uLava, vSpot / ${size.toFixed(2)}, facing);
      diffuseColor.rgb *= rock.rgb * 2.2;
      // Wet and darker next to the water
      float damp = 1.0 - smoothstep(0.1, 1.1, vSpot.y + rock.a * 0.4);
      diffuseColor.rgb *= mix(1.0, 0.5, damp);
      bump = rock.a * ${height.toFixed(3)};
    `,
    roughness: 'roughnessFactor = mix(roughnessFactor, 0.4, damp);',
  });

export type Finish = 'lime' | 'plain' | 'roof' | 'paint';

/**
 * Aged masonry and paint. `aFoot` is the height above each house's ground: dirt and flaking pile up at the
 * bottom, and streaks run down from the top.
 */
export function wornMaterial(wear: THREE.Texture, finish: Finish) {
  const color: Record<Finish, string> = {
    lime: /* glsl */ `
      float stain = smoothstep(0.42, 0.72, texture2D(uWear, wallUv / 7.0).r);
      float drip = smoothstep(0.5, 0.75, texture2D(uWear, vec2(wallUv.x / 1.9, wallUv.y / 26.0)).r) * upright;
      float low = 1.0 - smoothstep(0.0, 1.5, vFoot);
      vec4 coat = texture2D(uWear, wallUv / 3.4);
      // The lime falls off mostly at the bottom, and shows the render underneath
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
      // The paint wears off and the cement shows; water stays on the low parts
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

/** Tile and sheet: here there are UVs, which follow the roof slope */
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
