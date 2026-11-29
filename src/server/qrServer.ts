import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { decodeRgbaQr } from '../lib/qrDecode';

export function decodeQrImageBuffer(
  buffer: Buffer,
  mimeType: string
): { decoded: boolean; payload: string | null } {
  try {
    const png =
      mimeType === 'image/jpeg'
        ? jpeg.decode(buffer, { useTArray: true, maxResolutionInMP: 25, maxMemoryUsageInMB: 256 })
        : PNG.sync.read(buffer);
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
