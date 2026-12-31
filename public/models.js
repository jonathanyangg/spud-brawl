// Model loading: glTF/GLB files with Meshopt-compressed geometry and KTX2 (Basis) textures.
// General loads are cached. The soldier separately races two versions of a single rig.
// Nothing here is required to play: if a model is missing or fails to load, the game keeps its box soldiers.
//   initModels(renderer)   once, after the renderer exists (KTX2 needs to know what the GPU can decode)
//   loadModel(url)         a promise of the parsed glTF (the same promise for every call with that url)
//   modelReady(url)        the parsed glTF if it has finished loading, otherwise null (never waits)
//   MODELS                 the loading state: per url { state: 'loading'|'ready'|'failed', loaded, total, error }
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const MODELS = { files: new Map(), pending: 0, onChange: null };
const cache = new Map(); // url -> promise of the glTF
const ready = new Map(); // url -> the glTF, once it has loaded
let loader = null, ktx2 = null;

// the Basis transcoder (JS + WASM) sits next to three.js; the import map knows where that is
export const basisPath = () => {
  try { return import.meta.resolve('three/addons/libs/basis/'); } catch (e) { return null; }
};
export function initModels(renderer) {
  if (loader) return;
  loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const path = basisPath();
  if (path && renderer) {
    try { ktx2 = new KTX2Loader().setTranscoderPath(path).detectSupport(renderer); loader.setKTX2Loader(ktx2); }
    catch (e) { ktx2 = null; console.warn('KTX2 textures unavailable:', e.message); }
  }
}
function setState(url, s) {
  const prev = MODELS.files.get(url) || {};
  MODELS.files.set(url, { ...prev, ...s });
  MODELS.pending = [...MODELS.files.values()].filter(f => f.state === 'loading').length;
  if (MODELS.onChange) MODELS.onChange(url, MODELS.files.get(url));
}
export function loadModel(url) {
  if (cache.has(url)) return cache.get(url);
  if (!loader) initModels(null); // no renderer yet: still loads, just without KTX2 support
  const p = requestModel(url, loader).then(gltf => {
    ready.set(url, gltf);
    return gltf;
  });
  p.catch(() => {}); // modelReady callers only poll the cache
  cache.set(url, p);
  return p;
}

// A pair of static GLBs sharing the same skeleton and geometry. Decide at
// parse time, not request time: either download can stall or fail. Keep
// these one-shot results out of the general-purpose full-scene cache.
export function loadRigVariant(url, installed, detail) {
  if (!loader) initModels(null);
  const variant = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  if (ktx2) variant.setKTX2Loader(ktx2);
  variant.register(parser => ({
    name: 'SpudRigVariant',
    beforeRoot() {
      if (!installed()) return;
      // Three follows scene roots to meshes, skins and compressed vertex
      // buffers. No roots are needed for a material-only upgrade.
      parser.json.scenes = [];
      parser.json.animations = [];
      parser.json.cameras = [];
    },
    async afterRoot(result) {
      if (!result.scene) result.materials = detail ? await parser.getDependencies('material') : [];
    }
  }));
  return requestModel(url, variant);
}

function requestModel(url, source) {
  setState(url, { state: 'loading', loaded: 0, total: 0, error: null });
  return new Promise((resolve, reject) => {
    source.load(url,
      gltf => {
        const variant = gltf.scene ? 'scene' : gltf.materials.length ? 'materials' : 'skipped';
        setState(url, { state: 'ready', variant });
        resolve(gltf);
      },
      ev => setState(url, { loaded: ev.loaded || 0, total: ev.lengthComputable ? ev.total : 0 }),
      err => { const msg = (err && (err.message || err.target?.statusText)) || 'failed to load'; setState(url, { state: 'failed', error: msg }); console.warn('Model failed:', url, msg); reject(err); });
  });
}
// a KTX2 texture on its own (map surfaces). Null when it can't be had: the surface keeps its plain colour
const textures = new Map();
export function loadTexture(url) {
  if (!textures.has(url)) textures.set(url, ktx2 ? ktx2.loadAsync(url).catch(e => { console.warn(`Texture ${url} didn't load`, e?.message || ''); return null; }) : Promise.resolve(null));
  return textures.get(url);
}
export function modelReady(url) {
  if (ready.has(url)) return ready.get(url);
  loadModel(url); // starts it the first time; later calls just find it still loading (or failed)
  return null;
}
// test hook / debugging: forget a url so it can be loaded again
export function forgetModel(url) { cache.delete(url); ready.delete(url); MODELS.files.delete(url); }
