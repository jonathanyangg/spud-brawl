// The light of each realistic map (a map returns look: '<name>'; game.js setLook puts it into effect).
//   sky: public/textures/<sky>.v1.webp, a photographed sky that also lights things from all round
//   at: where the sun is in that picture (u across, v down); light: which way it shines from here [radians round, up]
//   sun, hemi, env: strengths of the sun, the soft fill and the sky's light; fog: [near, far]
export const LOOKS = {
  day: { sky: 'sky', at: 0.605, light: [0.54, 0.96], sun: 3.7, color: 0xfff0d9, hemi: 1.35, env: 1.15, fog: [40, 190], haze: 0xb9c6d0, exposure: 1 },
  drydock: { sky: 'sky', at: 0.605, light: [0.82, 0.68], sun: 3.9, color: 0xffdfb5, hemi: 1.25, env: 1.07, fog: [42, 188], haze: 0xaebbc1, exposure: 1 },
  rock: { sky: 'sky', at: 0.605, light: [0.84, 0.66], sun: 3.25, color: 0xffe3bc, hemi: 1.5, env: 1.12, fog: [70, 335], haze: 0x9fb6c0, exposure: 1 },
  island: { sky: 'sky', at: 0.605, light: [0.54, 0.96], sun: 3.7, color: 0xfff0d9, hemi: 1.35, env: 1.15, fog: [90, 330], haze: 0xb9c6d0, exposure: 1 },
  depot: { sky: 'sky_depot', at: 0.586, light: [0.6, 0.9], sun: 2.3, color: 0xf3efe6, hemi: 1.7, env: 1.5, fog: [35, 150], haze: 0x8d9299, exposure: 1.08 },
  dunes: { sky: 'sky_dunes', at: 0.598, light: [0.5, 0.86], sun: 4.3, color: 0xffe6bf, hemi: 1.3, env: 1.1, fog: [40, 170], haze: 0xd8cbb4, exposure: 0.94 },
  frost: { sky: 'sky_frost', at: 0.594, light: [0.62, 0.72], sun: 2.9, color: 0xffeedd, hemi: 1.15, env: 1.05, fog: [35, 150], haze: 0xb7c0c8, exposure: 0.86 },
  stack: { sky: 'sky_stack', at: 0.543, light: [0.45, 0.72], sun: 4, color: 0xffcf98, hemi: 1.35, env: 1.35, fog: [30, 130], haze: 0xc3b09a, exposure: 1 },
  highrise: { sky: 'sky_highrise', at: 0.633, light: [0.55, 0.9], sun: 3.4, color: 0xfff1de, hemi: 1.5, env: 1.2, fog: [40, 190], haze: 0xbcc6cf, exposure: 1 },
};
