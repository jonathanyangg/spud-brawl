// No WebGL or DOM required. Transfer the pixel buffer instead of copying it.
import { paintPattern } from './patterns.js';

self.onmessage = ({ data: { pattern, colors, size } }) => {
  const pixels = paintPattern(pattern, colors, size, new Uint8ClampedArray(size * size * 4));
  self.postMessage(pixels, [pixels.buffer]);
};
