// node tools/soldier/preview.mjs
// First-paint version of the existing operator. Keep every compressed mesh,
// mask and joint byte intact. Only the textures and their references change.
// Bump the output version whenever the asset changes (immutable HTTP cache).
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { runInThisContext } from 'node:vm';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const models = new URL('../../public/models/', import.meta.url);
const source = readFileSync(new URL('soldier.v1.glb', models));
const jsonEnd = 20 + source.readUInt32LE(12);
const doc = JSON.parse(source.subarray(20, jsonEnd));
const bin = source.subarray(jsonEnd + 8);
assert.equal(source.toString('ascii', 0, 4), 'glTF');
assert.equal(source.readUInt32LE(4), 2);
assert.equal(source.toString('ascii', jsonEnd + 4, jsonEnd + 7), 'BIN');

// Three ships the Basis module as a classic CommonJS/browser script in
// an ESM package. Wrap that local script with the CommonJS bindings.
const path = require.resolve('three/addons/libs/basis/basis_transcoder.js');
const mod = { exports: {} };
const wrap = runInThisContext('(function(exports,require,module,__filename,__dirname){\n' + readFileSync(path, 'utf8') + '\n})', { filename: path });
wrap(mod.exports, require, mod, path, dirname(path));
const basis = await mod.exports({ wasmBinary: readFileSync(require.resolve('three/addons/libs/basis/basis_transcoder.wasm')) });
basis.initializeBasis();

async function baseColor(image) {
  const { byteOffset, byteLength } = doc.bufferViews[image.bufferView];
  const file = new basis.KTX2File(new Uint8Array(bin.buffer, bin.byteOffset + byteOffset, byteLength));
  try {
    assert.ok(file.isValid() && file.startTranscoding(), image.name);
    const width = file.getWidth(), height = file.getHeight(), rgba = new Uint8Array(width * height * 4);
    const RGBA32 = 13; // Basis transcoder format used by Three's KTX2Loader
    assert.ok(file.transcodeImage(rgba, 0, 0, 0, RGBA32, 0, -1, -1), image.name);
    return await sharp(rgba, { raw: { width, height, channels: 4 } })
      .removeAlpha().resize(256, 256).jpeg({ quality: 85 }).toBuffer();
  } finally {
    file.close();
    file.delete();
  }
}

// build.mjs places embedded images first, followed by the meshopt stream.
// Offsets on buffer 1 describe the decoded output and must not move.
const count = doc.images.length, geometry = doc.bufferViews.slice(count);
doc.images.forEach((img, i) => {
  assert.equal(img.bufferView, i);
  assert.equal(doc.bufferViews[i].buffer, 0);
});
const streams = geometry.map(v => {
  assert.equal(v.buffer, 1);
  const stream = v.extensions.EXT_meshopt_compression;
  assert.equal(stream.buffer, 0);
  return stream;
});
const start = Math.min(...streams.map(s => s.byteOffset));
const images = [], textures = [], views = [], parts = [];
let offset = 0;
for (const material of doc.materials) {
  const index = material.pbrMetallicRoughness.baseColorTexture.index;
  const texture = doc.textures[index];
  const image = doc.images[texture.extensions.KHR_texture_basisu.source];
  assert.equal(image.name, material.name + '_base');
  const jpeg = await baseColor(image), id = images.length;
  images.push({ name: image.name, mimeType: 'image/jpeg', bufferView: id });
  textures.push({ sampler: texture.sampler, source: id });
  views.push({ buffer: 0, byteOffset: offset, byteLength: jpeg.length });
  parts.push(jpeg, Buffer.alloc((-jpeg.length) & 3));
  offset += (jpeg.length + 3) & ~3;
  material.pbrMetallicRoughness = { baseColorTexture: { index: id }, metallicFactor: 0.15, roughnessFactor: 0.8 };
  delete material.normalTexture;
  delete material.occlusionTexture;
}
for (const s of streams) s.byteOffset += offset - start;
for (const a of doc.accessors) {
  assert.ok(a.bufferView >= count && !a.sparse);
  a.bufferView += images.length - count;
}
doc.asset.generator = 'spud-brawl tools/soldier/preview.mjs';
doc.images = images;
doc.textures = textures;
doc.bufferViews = [...views, ...geometry];
for (const key of ['extensionsRequired', 'extensionsUsed']) doc[key] = doc[key].filter(x => x !== 'KHR_texture_basisu');
const binary = Buffer.concat([...parts, bin.subarray(start)]);
doc.buffers[0].byteLength = binary.length;

const json = Buffer.from(JSON.stringify(doc)), padded = Buffer.concat([json, Buffer.alloc((-json.length) & 3, 32)]);
const header = source.subarray(0, 20), chunk = source.subarray(jsonEnd, jsonEnd + 8);
header.writeUInt32LE(28 + padded.length + binary.length, 8);
header.writeUInt32LE(padded.length, 12);
chunk.writeUInt32LE(binary.length);
const out = Buffer.concat([header, padded, chunk, binary]);
assert.ok(out.length < 400 * 1024);
writeFileSync(new URL('operator.v1.glb', models), out);
console.log('Operator preview:', out.length, 'bytes from', source.length);
