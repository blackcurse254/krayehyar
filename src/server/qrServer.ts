import { PNG } from 'pngjs';
import { decodeRgbaQr } from '../lib/qrDecode';

export function decodePngQrBuffer(buffer: Buffer): { decoded: boolean; payload: string | null } {
  try {
    const png = PNG.sync.read(buffer);
    const clamped = new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.byteLength);
    const result = decodeRgbaQr(clamped, png.width, png.height);
    if (result.decoded && result.payload) {
      return { decoded: true, payload: result.payload };
    }
    return { decoded: false, payload: null };
  } catch {
    return { decoded: false, payload: null };
  }
}
