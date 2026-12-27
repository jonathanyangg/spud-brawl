import { CustomToneMapping, SRGBColorSpace } from 'three';

// The low tiers have a fixed sun, hemisphere light and no shadow map or
// normal maps. Interpolate these two light terms across each triangle.
// Keep the material's real colour, atlas, emissive, fog and tone mapping.
export function vertexLight(shader) {
  const terms = 'varying vec3 vSun, vSky;\n';
  shader.vertexShader = terms + shader.vertexShader
    .replace('#include <common>', '#include <common>\n#include <lights_pars_begin>')
    .replace('#include <normal_vertex>', `#include <normal_vertex>
      vec3 N = normalize(transformedNormal);
      vSun = vSky = vec3(0.);
      #if NUM_DIR_LIGHTS > 0
        vSun = directionalLights[0].color * (RECIPROCAL_PI * max(0., dot(N, directionalLights[0].direction)));
      #endif
      #if NUM_HEMI_LIGHTS > 0
        vSky = RECIPROCAL_PI * getHemisphereLightIrradiance(hemisphereLights[0], N);
      #endif`);
  shader.fragmentShader = terms + shader.fragmentShader
    .replace('#include <normal_fragment_maps>', '')
    .replace('#include <lights_physical_fragment>', `
      vec3 albedo = diffuseColor.rgb * (1. - 0.5 * metalness);
      reflectedLight.directDiffuse = vSun * albedo;
      reflectedLight.indirectDiffuse = vSky * albedo;`)
    .replace('#include <lights_fragment_begin>', '')
    .replace('#include <lights_fragment_maps>', '')
    .replace('#include <lights_fragment_end>', '')
    // A skinned material may carry its own AO map. Its original specular
    // occlusion uses physical lighting variables that no longer exist.
    .replace('#include <aomap_fragment>', `
      #ifdef USE_AOMAP
        reflectedLight.indirectDiffuse *= mix(1., texture2D(aoMap, vAoMapUv).r, aoMapIntensity);
      #endif`);
  // look.js decodes ACES for Three's final sRGB encoding. These two
  // conversions cancel on the default framebuffer.
  if (shader.toneMapping === CustomToneMapping && shader.outputColorSpace === SRGBColorSpace) {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = ACESFilmicToneMapping(r128Encode(gl_FragColor.rgb));')
      .replace('#include <colorspace_fragment>', '');
  }
}
