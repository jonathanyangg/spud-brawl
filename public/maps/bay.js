import * as THREE from 'three';
import { put } from '../dress.js';
import { surface } from '../surfaces.js';
import { LOOKS } from '../looks.js';
import { shore as sections, terrainY } from './ridge.js';

const { lerp, smoothstep } = THREE.MathUtils;
const sea = -4;

// Seeded value noise, optionally wrapping at the edges of a texture.
function noise(x, z, period = 65536) {
  function value(i, j) {
    let h = Math.imul(i & (period - 1), 73856093) ^ Math.imul(j & (period - 1), 19349663);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return ((h ^ (h >>> 16)) | 0) / 2147483648;
  }
  const i = Math.floor(x), j = Math.floor(z);
  const u = smoothstep(x - i, 0, 1), v = smoothstep(z - j, 0, 1);
  return lerp(lerp(value(i, j), value(i + 1, j), u), lerp(value(i, j + 1), value(i + 1, j + 1), u), v);
}

// Join adjacent cross sections in order of increasing azimuth.
function strip() {
  const xyz = [], uv = [], triangles = [];
  return {
    get count() { return xyz.length / 3; },
    point(x, y, z, u, v) { xyz.push(x, y, z); uv.push(u, v); },
    join(i, rows) {
      if (!i) return;
      const first = xyz.length / 3 - 2 * rows;
      for (let a = first; a < first + rows - 1; a++) {
        const b = a + rows;
        triangles.push(a, b, a + 1, a + 1, b, b + 1);
      }
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(triangles);
      g.computeVertexNormals();
      return g;
    },
  };
}

function headlands(land) {
  const count = 320, rows = 21;
  for (let i = 0; i <= count; i++) {
    const a = 2 * Math.PI * i / count, dx = Math.cos(a), dz = Math.sin(a);
    // Leave the channel to the Pacific open between the two anchorages.
    const gate = smoothstep(-dx, 0.64, 0.8);
    const open = smoothstep(-dx + 0.018 * noise(dx * 33, dz * 33), 0.79, 0.91);
    // Pull the opposite coast back into the haze and break it into peninsulas.
    // A constant radius reads as a second storm ring during the approach.
    const inlet = smoothstep(dx + 0.24 * noise(dx * 5, dz * 5), -0.65, 0.34);
    const coast = lerp(186 + 114 * inlet + 46 * noise(dx * 5, dz * 5), 151, gate) + 7 * noise(dx * 23, dz * 23);
    const height = 8.4 + 5.8 * noise(dx * 3, dz * 3) + 5 * gate;
    for (let j = 0; j < rows; j++) {
      const t = Math.min(j / 9, 1), inland = Math.max(0, j - 9);
      const r = coast + 48 * t + inland * (8 + 1.6 * inland);
      const x = dx * r, z = dz * r;
      // Gullies cut the nearer bluffs, with a second, higher ridge behind them.
      const valley = Math.abs(noise(x / 24, z / 24)) * 3 + 1.7 * noise(x / 9, z / 9) + 0.65 * noise(x / 3, z / 3);
      const ridge = height * (0.39 - 0.18 * Math.cos(t * 10) + 0.72 * t) + valley;
      const foothills = 13 + 8 * noise(x / 47, z / 47) + 3 * noise(x / 18, z / 18);
      const bluff = sea - 2 + (1 - open) * smoothstep(t, 0, 0.36) * lerp(ridge, foothills, smoothstep(inland, 0, 3));
      // The bridge's road continues into the cut at either end of its deck.
      const abutment = 1 - smoothstep(Math.abs(x + 138), 6, 17);
      const approach = abutment * smoothstep(Math.abs(z), 76, 93) * (1 - smoothstep(Math.abs(z), 130, 168));
      const y = lerp(bluff, 5 + (Math.abs(z) - 108) * 0.45, approach);
      land.point(x, y, z, i * 0.25, (r + y * 0.6) / 11);
    }
    land.join(i, rows);
  }
}

// Walk both banks in order, preserving every corner of the terrain mesh.
function shoreline() {
  const corners = sections.map(([z, , x]) => [x, z]);
  for (let i = sections.length - 1; i >= 0; i--) corners.push([sections[i][1], sections[i][0]]);
  const rim = [];
  for (let i = 0; i < corners.length; i++) {
    const [x, z] = corners[i], [tx, tz] = corners[(i + 1) % corners.length];
    const n = Math.ceil(Math.hypot(tx - x, tz - z) / 1.25);
    for (let j = 0; j < n; j++) rim.push([lerp(x, tx, j / n), lerp(z, tz, j / n)]);
  }
  return rim;
}

// The wet ledge and first edge of foam share a contour. Keep a narrow berth by the launch.
function shore(land, water) {
  const coast = shoreline(), count = coast.length;
  for (let i = 0; i <= count; i++) {
    const [px, pz] = coast[i % count], rim = Math.hypot(px, pz), top = terrainY(px, pz);
    const x = px / rim, z = pz / rim;
    const wild = 1 - smoothstep(px, 70, 74.8);
    const seam = noise(x * 36, z * 36), split = noise(x * 93, z * 93), crack = noise(x * 59, z * 59);
    const width = 1.05 + wild * Math.max(0.6, 4.6 + 2.5 * noise(x * 9, z * 9) + 1.6 * seam + 0.52 * split);
    const ledge = rim + width;
    // The rock splits along oblique bedding planes. Vary the inclination at each
    // fracture and let some of the fallen blocks break the surface beyond the cliff.
    const profile = [
      [rim - 0.35, top - 0.55], [rim, top],
      [rim + width * (0.22 + 0.12 * crack), lerp(top, sea, 0.16 + 0.11 * split)],
      [rim + width * (0.42 + 0.19 * split), lerp(top, sea, 0.41 + 0.11 * seam)],
      [rim + width * (0.62 + 0.17 * seam), lerp(top, sea, 0.64 + 0.1 * crack)],
      [rim + width * (0.81 + 0.12 * crack), lerp(top, sea, 0.83 + 0.08 * split)],
      [ledge, sea + 0.19 * split],
      [ledge + 0.5 + wild * (1.3 + split), sea - 0.9 + wild * (1.73 * crack - 0.76 * split)],
      [ledge + 3.5, sea - 1.6],
    ];
    for (const [r, y] of profile) {
      land.point(x * r, y, z * r, i * Math.round(count / 4) / count, (r - rim - y) / 6);
    }
    land.join(i, profile.length);
    for (const r of [rim, ledge + 9, 920]) water.point(x * r, sea, z * r, r - ledge, 0);
    water.join(i, 3);
  }
}

function rocks(g, shoreStart) {
  const { position: p, normal: n } = g.attributes, colors = [];
  const stone = new THREE.Color(0x938671), scrub = new THREE.Color(0x283e36), straw = new THREE.Color(0x938950);
  const color = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const dry = noise(x / 13, z / 13) + noise(x / 4, z / 4) * 0.43;
    color.copy(scrub).lerp(straw, smoothstep(dry, -0.06, 0.65));
    color.lerp(stone, 1 - smoothstep(n.getY(i), 0.34, 0.68) * smoothstep(y + dry, -2.8, -0.8));
    if (i >= shoreStart) {
      // Low scrub roots in broad seams on the upper cliffs, above the wet band.
      const cover = smoothstep(noise(x / 5, z / 5), 0.13, 0.65) * smoothstep(y, -2, 0);
      color.lerp(scrub, 0.67 * cover);
      color.multiplyScalar(0.75 + noise(x * 0.43, z * 0.43 + y * 0.33) * 0.23);
    }
    color.multiplyScalar(0.32 + 0.68 * smoothstep(y, -3.9, -2.8));
    colors.push(color.r, color.g, color.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  // This is a single mesh with its own UVs. Leave it intact through mergeWorld to retain the colors.
  const rock = surface('bay_bluffs', 'rock', { tile: 0, tint: 0xb9d8ff, lift: 8, bump: 1.5 });
  rock.vertexColors = true;
  return rock;
}

// Pack slopes, swell and fine chop into one small, filtered texture. No CPU wave simulation.
function waves() {
  const size = 256, data = new Uint8ClampedArray(size * size * 4), field = new Float32Array(size * size);
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
    const sample = n => noise(x * n / size, z * n / size, n);
    const i = z * size + x, swell = sample(8) + sample(16) * 0.7, chop = sample(32) + sample(64) * 0.6;
    field[i] = swell + chop * 0.43;
    data[4 * i + 2] = 128 + swell * 80;
    data[4 * i + 3] = 128 + chop * 90;
  }
  const at = (x, z) => field[(z & 255) * size + (x & 255)];
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
    const i = 4 * (z * size + x);
    data[i] = 128 + (at(x - 1, z) - at(x + 1, z)) * 210;
    data[i + 1] = 128 + (at(x, z - 1) - at(x, z + 1)) * 210;
  }
  const map = new THREE.DataTexture(new Uint8Array(data.buffer), size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

let ocean;
function waterMaterial() {
  const [a, e] = LOOKS.rock.light;
  const material = new THREE.ShaderMaterial({
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      sun: { value: new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)) },
      waves: { value: waves() }, time: { value: 0 },
    },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      #include <fog_pars_vertex>
      varying vec3 at;
      varying float shore;
      void main() {
        at = position;
        shore = uv.x;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <logdepthbuf_pars_fragment>
      #include <fog_pars_fragment>
      varying vec3 at;
      varying float shore;
      uniform vec3 sun;
      uniform float time;
      uniform sampler2D waves;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = at.xz;
        vec3 eye = normalize(cameraPosition - at);
        vec4 swell = texture2D(waves, p * vec2(.013, .007) - time * vec2(.009, .001), -.7) - .5;
        vec4 chop = texture2D(waves, mat2(.042, -.016, .019, .028) * p + time * vec2(-.016, .005), -1.1) - .5;
        vec4 ripple = texture2D(waves, mat2(.079, .065, -.081, .067) * p - time * vec2(.023, .014), -1.5) - .5;
        vec2 slope = swell.rg * .48 + chop.rg * .43 + ripple.rg * .35;
        vec3 n = normalize(vec3(slope.x, 1., slope.y));
        float crest = swell.b * .31 + chop.b * .42 + ripple.b * .35;
        float facing = clamp(dot(n, eye), 0., 1.);
        float fresnel = pow(1. - facing, 4.);
        vec3 water = mix(vec3(.021, .046, .068), vec3(.092, .153, .175), smoothstep(-.33, .36, crest));
        vec3 sky = vec3(.23, .31, .39);
        // Reflect the deck and piers across the broken surface without a second scene pass.
        if (eye.x > .01 && p.x > -138.) {
          float travel = (138. + p.x) / eye.x;
          float h = (eye.y + .54 * slope.x) * travel;
          float z = abs(p.y - (eye.z + .32 * slope.y) * travel);
          float deck = (1. - smoothstep(1., 2.7, abs(h - 13.))) * (1. - smoothstep(113., 120., z));
          float tower = (1. - smoothstep(1., 4., abs(z - 62.))) * (1. - smoothstep(42., 46., h));
          sky = mix(sky, vec3(.19, .055, .033), max(deck, tower) * .85);
        }
        vec3 col = mix(water, sky, .055 + .63 * fresnel);
        col += vec3(.16, .21, .23) * smoothstep(.17, .42, dot(slope, eye.xz) + ripple.a * .19);
        float glint = max(dot(n, normalize(eye + sun)), 0.);
        col += vec3(1., .91, .73) * (pow(glint, 48.) * .27 + pow(glint, 420.) * 3.8);
        float pier = max(abs(p.x + 138.) - 7.5, abs(abs(p.y) - 62.) - 4.);
        float edge = min(shore, pier);
        float spray = chop.a + ripple.b * .7 + swell.a * .65;
        float foam = 1. - smoothstep(.15, 1.9, edge + 3.3 * spray);
        col += vec3(.005, .085, .072) * (1. - smoothstep(0., 8., edge));
        col += vec3(.77, .9, .91) * (foam * (.68 + ripple.a * .61) + .6 * smoothstep(.31, .46, crest + spray * .14));
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  material.onBeforeRender = () => { material.uniforms.time.value = performance.now() / 1000; };
  return material;
}

let horizon;
export function bay() {
  const land = strip(), water = strip();
  // The sky scan ends at the horizon. Blend the fully fogged sea into the sky
  // on high drops as well as at eye level, hiding the scan's lower hemisphere.
  const mist = new THREE.CylinderGeometry(520, 520, 260, 48, 4, true);
  const colors = [], haze = new THREE.Color(LOOKS.rock.haze);
  for (let i = 0; i < mist.attributes.position.count; i++) {
    const y = mist.attributes.position.getY(i) + 65;
    colors.push(haze.r, haze.g, haze.b, 1 - smoothstep(y, 0, 175));
  }
  mist.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  const bank = put(mist, horizon ??= new THREE.MeshBasicMaterial({
    side: THREE.BackSide, vertexColors: true, fog: false, transparent: true, depthWrite: false, toneMapped: false,
  }), 0, 65, 0);
  bank.castShadow = bank.receiveShadow = false;
  headlands(land);
  const shoreStart = land.count;
  shore(land, water);
  const g = land.geometry();
  const hills = put(g, rocks(g, shoreStart), 0, 0, 0);
  hills.castShadow = hills.receiveShadow = false;
  const bay = put(water.geometry(), ocean ||= waterMaterial(), 0, 0, 0);
  bay.castShadow = bay.receiveShadow = false;
  bay.renderOrder = 1; // shade only water still visible after drawing the island
}
