// Fetches the photo-scanned surfaces and the sky from Poly Haven (all CC0, see docs/model-credits.md) and packs them for
// the game:  node tools/textures/build.mjs
//   public/textures/<name>_{c,n,r}.v1.ktx2   colour, normal, and occlusion/roughness/metal
//   public/textures/<sky>.v1.webp            the sky, all the way round
// Raise the version after a change: versioned files are cached for good. Sources are kept in assets/source/ (not in git).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encodeToKTX2 } from 'ktx2-encoder';
import sharp from 'sharp';

const ROOT = fileURLToPath(new URL('../../', import.meta.url)), SRC = ROOT + 'assets/source/textures/', OUT = ROOT + 'public/textures/', V = 'v1';
export const SETS = { plaster: 'white_rough_plaster', tiles: 'clay_roof_tiles_03', slate: 'roof_slates_03', planks: 'weathered_brown_planks', wall: 'castle_wall_slates', blocks: 'medieval_blocks_03', brick: 'brick_wall_006', cobble: 'cobblestone_floor_08', path: 'grass_path_2', grass: 'leafy_grass' };
const SKY = 'kloofendal_48d_partly_cloudy_puresky';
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
    const png = await sharp(await get(`${base}${file}_1k.jpg`, `${id}_${file}.jpg`)).resize(size, size).png().toBuffer();
    console.log = () => {};
    const data = await encodeToKTX2(new Uint8Array(png), { generateMipmap: true, isKTX2File: true, imageDecoder, isUASTC: false, qualityLevel: k === 'n' ? 235 : k === 'c' ? 190 : 150, compressionLevel: 2, isSetKTX2SRGBTransferFunc: k === 'c', isPerceptual: k === 'c', isNormalMap: k === 'n' });
    console.log = log; writeFileSync(`${OUT}${name}_${k}.${V}.ktx2`, data); sizes.push(`${k} ${(data.length / 1024).toFixed(0)}`); total += data.length;
  }
  log(name, sizes.join(', '), 'KB');
}
if (!only || only === 'sky') {
  const jpg = await get(`https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/${SKY}.jpg`, SKY + '.jpg'), out = `${OUT}sky.${V}.webp`;
  await sharp(jpg, { limitInputPixels: false }).resize(4096, 2048).webp({ quality: 78 }).toFile(out);
  const { data } = await sharp(out).resize(256, 128).greyscale().raw().toBuffer({ resolveWithObject: true }); let b = 0; data.forEach((v, i) => { if (v > data[b]) b = i; });
  log(`sky ${(statSync(out).size / 1024).toFixed(0)} KB, sun at u ${((b % 256) / 256).toFixed(3)}, v ${(Math.floor(b / 256) / 128).toFixed(3)}`);
}
if (total) log(`${(total / 1048576).toFixed(2)} MB`);
