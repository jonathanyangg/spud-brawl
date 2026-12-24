// Keeps the r128 look on modern three.js.
// r128 had no colour management: colours went into the lighting as their sRGB values, and ACES tone mapping ran on
// those same values. That is where the game's look comes from: soft highlights, gentle colour, deep sun/shade contrast.
// three.js now decodes colours to linear light, lights in linear and encodes back to sRGB. With the old numbers this
// came out more saturated and grainier, with paler shade. Two things restore the old frame and keep the modern pipeline
// (sRGB output, sRGB textures, colour management on):
//  - a custom tone mapping curve that encodes to sRGB, runs the same ACES there and decodes again, so ACES acts on the
//    values it acted on in r128 (three encodes to sRGB after it, as usual);
//  - light intensities raised to a power (and times pi for the new light units): in linear light the old light
//    levels L come out roughly as L^(1/2.2) after encoding, so shade looked brighter than in r128. The power is 1.8,
//    not 2.2: that matched the r128 screenshots best (the hemisphere light blends sky and ground in linear now).
// When the lighting is redone for PBR, switch to plain ACES or AgX and drop this file.
import * as THREE from 'three';

const CURVE = `
vec3 r128Encode( vec3 c ) {
	c = max( c, vec3( 0.0 ) );
	return mix( pow( c, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), c * 12.92, vec3( lessThanEqual( c, vec3( 0.0031308 ) ) ) );
}
vec3 r128Decode( vec3 c ) {
	return mix( pow( c * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), c * 0.0773993808, vec3( lessThanEqual( c, vec3( 0.04045 ) ) ) );
}
vec3 CustomToneMapping( vec3 color ) { return r128Decode( ACESFilmicToneMapping( r128Encode( color ) ) ); }`;
const STOCK = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
if (THREE.ShaderChunk.tonemapping_pars_fragment.includes(STOCK)) {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(STOCK, CURVE);
} else console.warn('look.js: three.js tone mapping chunk changed; the r128 curve is not installed');

// ACES on the sRGB values, as in r128
export const R128_TONE = THREE.CustomToneMapping;

// An r128 light intensity in today's units. Lights that add up on the same surface (a hemisphere fill plus a sun) are
// converted together so their sum matches too: pass the fill first, then the lights added on top of it.
const GAMMA = 1.8;
export function r128Lights(fill, ...over) {
  const f = Math.pow(fill, GAMMA);
  return [f * Math.PI, ...over.map(d => (Math.pow(fill + d, GAMMA) - f) * Math.PI)];
}

// colour maths in sRGB, as r128 did it (three's Color maths now works in linear)
const _a = new THREE.Color(), _h = {};
export function mutedSRGB(c, sat, light) { c.getHSL(_h, THREE.SRGBColorSpace); return c.setHSL(_h.h, _h.s * sat, _h.l * light, THREE.SRGBColorSpace); }
export function lerpSRGB(c, to, t) {
  c.convertLinearToSRGB(); _a.copy(to).convertLinearToSRGB();
  return c.lerp(_a, t).convertSRGBToLinear();
}
