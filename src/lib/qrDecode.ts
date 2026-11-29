import jsQR from 'jsqr';

export interface QrBounds {
  x: number;
  y: number;
  size: number;
}

export interface DecodedRgbaQrResult {
  decoded: boolean;
  payload: string | null;
  bounds: QrBounds | null;
}

function locationToSquareBounds(
  location: {
    topLeftCorner: { x: number; y: number };
    topRightCorner: { x: number; y: number };
    bottomLeftCorner: { x: number; y: number };
    bottomRightCorner: { x: number; y: number };
  },
  scale: number,
  origW: number,
  origH: number
): QrBounds {
  const xs = [
    location.topLeftCorner.x,
    location.topRightCorner.x,
    location.bottomLeftCorner.x,
    location.bottomRightCorner.x,
  ].map((v) => v * scale);
  const ys = [
    location.topLeftCorner.y,
    location.topRightCorner.y,
    location.bottomLeftCorner.y,
    location.bottomRightCorner.y,
  ].map((v) => v * scale);

  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const rawSide = Math.max(maxX - minX, maxY - minY);
  const pad = Math.round(rawSide * 0.08);
  const desiredSize = Math.round(rawSide + pad * 2);
  const size = Math.max(16, Math.min(origW, origH, desiredSize));

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const x = Math.max(0, Math.min(origW - size, Math.round(cx - size / 2)));
  const y = Math.max(0, Math.min(origH - size, Math.round(cy - size / 2)));

  return { x, y, size };
}

function downsampleAndThreshold(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  scale: number,
  mode: 'minRgb' | 'luma'
): { avgGrid: Uint8Array; nw: number; nh: number } {
  const nw = Math.floor(width / scale);
  const nh = Math.floor(height / scale);
  const avgGrid = new Uint8Array(nw * nh);
  const area = scale * scale;

  for (let y = 0; y < nh; y++) {
    const baseY = y * scale;
    for (let x = 0; x < nw; x++) {
      const baseX = x * scale;
      let sum = 0;
      for (let dy = 0; dy < scale; dy++) {
        let rowIdx = ((baseY + dy) * width + baseX) * 4;
        for (let dx = 0; dx < scale; dx++) {
          const r = rgba[rowIdx];
          const g = rgba[rowIdx + 1];
          const b = rgba[rowIdx + 2];
          if (mode === 'minRgb') {
            sum += r < g ? (r < b ? r : b) : g < b ? g : b;
          } else {
            sum += (r * 77 + g * 150 + b * 29) >> 8;
          }
          rowIdx += 4;
        }
      }
      avgGrid[y * nw + x] = Math.round(sum / area);
    }
  }

  return { avgGrid, nw, nh };
}

function tryThresholdsOnGrid(
  avgGrid: Uint8Array,
  nw: number,
  nh: number,
  thresholds: number[],
  scale: number,
  origW: number,
  origH: number
): DecodedRgbaQrResult | null {
  const buf = new Uint8ClampedArray(nw * nh * 4);
  for (const threshold of thresholds) {
    for (let i = 0; i < avgGrid.length; i++) {
      const v = avgGrid[i] < threshold ? 0 : 255;
      const o = i * 4;
      buf[o] = v;
      buf[o + 1] = v;
      buf[o + 2] = v;
      buf[o + 3] = 255;
    }
    const code = jsQR(buf, nw, nh, { inversionAttempts: 'attemptBoth' });
    if (code && code.data) {
      return {
        decoded: true,
        payload: code.data,
        bounds: locationToSquareBounds(code.location, scale, origW, origH),
      };
    }
  }
  return null;
}

/**
 * Multi-pass QR decoder supporting both standard black-on-white QRs and
 * colored / circular-dot mobile banking screenshots (such as BluBank).
 */
export function decodeRgbaQr(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): DecodedRgbaQrResult {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return { decoded: false, payload: null, bounds: null };
  }

  // Pass 1: Direct decode on original pixels
  const direct = jsQR(rgba, width, height, { inversionAttempts: 'attemptBoth' });
  if (direct && direct.data) {
    return {
      decoded: true,
      payload: direct.data,
      bounds: locationToSquareBounds(direct.location, 1, width, height),
    };
  }

  // Candidate downscale factors tailored to screenshot & phone resolutions
  const candidateScales = new Set<number>();
  if (width <= 900 && height <= 900) {
    candidateScales.add(1);
  }
  for (const targetW of [640, 420, 300, 220]) {
    if (width > targetW) {
      const s = Math.max(2, Math.round(width / targetW));
      if (Math.floor(width / s) >= 80 && Math.floor(height / s) >= 80) {
        candidateScales.add(s);
      }
    }
  }
  if (width >= 300 && height >= 300) {
    candidateScales.add(2);
    candidateScales.add(3);
    if (width >= 900) candidateScales.add(4);
  }

  const scales = Array.from(candidateScales).sort((a, b) => a - b);

  // Pass 2: min(R,G,B) across scales — turns colored QR dots (blue/green/red) on white into crisp dark modules
  for (const scale of scales) {
    const { avgGrid, nw, nh } = downsampleAndThreshold(rgba, width, height, scale, 'minRgb');
    const hit = tryThresholdsOnGrid(avgGrid, nw, nh, [185, 155, 210], scale, width, height);
    if (hit) return hit;
  }

  // Pass 3: Luminance across scales — handles light-on-dark or dark-mode banking screenshots
  for (const scale of scales) {
    const { avgGrid, nw, nh } = downsampleAndThreshold(rgba, width, height, scale, 'luma');
    const hit = tryThresholdsOnGrid(avgGrid, nw, nh, [145, 110, 185], scale, width, height);
    if (hit) return hit;
  }

  return { decoded: false, payload: null, bounds: null };
}
