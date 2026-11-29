import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { decodeQrImageBuffer } from './qrServer';

const pngBuf = fs.readFileSync('src/lib/fixtures/sample-dot-qr.png');

test('server decodes both PNG and JPEG QR images', () => {
  const png = PNG.sync.read(pngBuf);
  const jpg = jpeg.encode({ data: png.data, width: png.width, height: png.height }, 90).data;
  for (const [buf, mime] of [[pngBuf, 'image/png'], [jpg, 'image/jpeg']] as const) {
    assert.equal(decodeQrImageBuffer(buf, mime).payload, 'https://example.com/pay/DEMO-ONLY');
  }
});

test('server rejects images without a readable QR', () => {
  const blank = { data: Buffer.alloc(200 * 200 * 4, 255), width: 200, height: 200 };
  assert.equal(decodeQrImageBuffer(jpeg.encode(blank, 90).data, 'image/jpeg').decoded, false);
  assert.equal(decodeQrImageBuffer(Buffer.from('broken'), 'image/png').decoded, false);
});
