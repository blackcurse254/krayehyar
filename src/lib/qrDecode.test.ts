import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { decodeRgbaQr } from './qrDecode';

test('decodes real BluBank full-screen colored circular-dot QR screenshot and locates square bounds', () => {
  const imgPath = path.resolve(process.cwd(), 'public/assets/aistudio/IMG_0096_eaf67b26.png');
  assert.equal(fs.existsSync(imgPath), true);

  const buf = fs.readFileSync(imgPath);
  const png = PNG.sync.read(buf);
  const clamped = new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.byteLength);

  const result = decodeRgbaQr(clamped, png.width, png.height);
  assert.equal(result.decoded, true);
  assert.equal(result.payload, 'https://app.blubank.com/s/EiMIFiqQ3vf7');
  assert.ok(result.bounds);
  assert.ok(result.bounds.size > 300 && result.bounds.size <= png.width);
  assert.ok(result.bounds.x >= 0 && result.bounds.y >= 0);
});
