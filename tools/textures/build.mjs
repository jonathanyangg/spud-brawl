// Fetches the photo-scanned surfaces and the sky from Poly Haven (all CC0, see docs/model-credits.md) and packs them for
// the game:  node tools/textures/build.mjs
//   public/textures/<name>_{c,n,r}.v1.ktx2   colour, normal, and occlusion/roughness/metal
//   public/textures/<sky>.v1.webp            a sky, all the way round
// Raise the version after a change: versioned files are cached for good. Sources are kept in assets/source/ (not in git).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encodeToKTX2 } from 'ktx2-encoder';
import sharp from 'sharp';

const ROOT = fileURLToPath(new URL('../../', import.meta.url)), SRC = ROOT + 'assets/source/textures/', OUT = ROOT + 'public/textures/', V = 'v1';
export const SETS = { plaster: 'white_rough_plaster', tiles: 'clay_roof_tiles_03', slate: 'roof_slates_03', planks: 'weathered_brown_planks', wall: 'castle_wall_slates', blocks: 'medieval_blocks_03', brick: 'brick_wall_006', cobble: 'cobblestone_floor_08', path: 'grass_path_2', grass: 'leafy_grass',
  asphalt: 'asphalt_02', concrete: 'concrete_layers_02', cfloor: 'concrete_floor_02', ribs: 'container_side', sheet: 'corrugated_iron_02', steel: 'blue_metal_plate', gravel: 'gravel_floor_02',
  sand: 'coast_sand_01', mud: 'clay_plaster', sandblock: 'sandstone_blocks_05', rock: 'rock_face_03', snow: 'snow_02', logs: 'weathered_plank_siding', thatch: 'thatch_roof_angled' };
const GREY = new Set(['ribs', 'sheet', 'steel']); // painted metal: packed as light grey, so a tint is the colour of the paint
const SKIES = { sky: 'kloofendal_48d_partly_cloudy_puresky', sky_depot: 'kloofendal_overcast_puresky', sky_dunes: 'kloofendal_43d_clear_puresky', sky_frost: 'kloofendal_38d_partly_cloudy_puresky', sky_stack: 'kloppenheim_06_puresky', sky_highrise: 'table_mountain_1_puresky' };
mkdirSync(SRC, { recursive: true }); mkdirSync(OUT, { recursive: true });
async function get(url, name) {
  if (!existsSync(SRC + name)) { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); writeFileSync(SRC + name, Buffer.from(await r.arrayBuffer())); }
  return readFileSync(SRC + name);
}
const imageDecoder = async b => { const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), width: info.width, height: info.height }; };
const log = console.log; let total = 0;
const only = process.argv[2]; // one set, so several can be packed at once
for (const [name, id] of Object.entries(SETS)) {
  if (only && only !== name) continue;
  const base = `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${id}/${id}_`, sizes = [];
  for (const [k, file, size] of [['c', 'diff', 1024], ['n', 'nor_gl', 1024], ['r', 'arm', 512]]) {
    let img = sharp(await get(`${base}${file}_1k.jpg`, `${id}_${file}.jpg`)).resize(size, size);
    if (k === 'c' && GREY.has(name)) { const g = await img.greyscale().png().toBuffer(), m = (await sharp(g).stats()).channels[0].mean; img = sharp(g).linear(1, 205 - m).toColourspace('srgb'); }
    const png = await img.png().toBuffer();
    console.log = () => {};
    const data = await encodeToKTX2(new Uint8Array(png), { generateMipmap: true, isKTX2File: true, imageDecoder, isUASTC: false, qualityLevel: k === 'n' ? 235 : k === 'c' ? 190 : 150, compressionLevel: 2, isSetKTX2SRGBTransferFunc: k === 'c', isPerceptual: k === 'c', isNormalMap: k === 'n' });
    console.log = log; writeFileSync(`${OUT}${name}_${k}.${V}.ktx2`, data); sizes.push(`${k} ${(data.length / 1024).toFixed(0)}`); total += data.length;
  }
  log(name, sizes.join(', '), 'KB');
}
for (const [name, id] of Object.entries(SKIES)) {
  if (only && only !== name) continue;
  const jpg = await get(`https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/${id}.jpg`, id + '.jpg'), out = `${OUT}${name}.${V}.webp`;
  await sharp(jpg, { limitInputPixels: false }).resize(4096, 2048).webp({ quality: 78 }).toFile(out);
  const { data } = await sharp(out).resize(256, 128).greyscale().raw().toBuffer({ resolveWithObject: true }); let b = 0; for (let i = 0; i < 256 * 62; i++) if (data[i] > data[b]) b = i;
  const hz = await sharp(await sharp(out).extract({ left: 0, top: 930, width: 4096, height: 80 }).png().toBuffer()).resize(1, 1).removeAlpha().raw().toBuffer(); // the colour along the horizon, for the fog
  log(`${name} ${(statSync(out).size / 1024).toFixed(0)} KB, sun at u ${((b % 256) / 256).toFixed(3)}, v ${(Math.floor(b / 256) / 128).toFixed(3)}, horizon #${hz.toString('hex')}`);
}
if (total) log(`${(total / 1048576).toFixed(2)} MB`);
