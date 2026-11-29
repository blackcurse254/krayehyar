import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { decodeRgbaQr, type QrBounds } from '../lib/qrDecode';

export function isPaymentQrPayloadMatch(paymentLink: string | null | undefined, decodedPayload: string | null | undefined): boolean {
  if (!paymentLink || !decodedPayload) return false;
  try {
    const paymentUrl = new URL(paymentLink.trim());
    const qrUrl = new URL(decodedPayload.trim());
    if (paymentUrl.protocol !== 'https:' || qrUrl.protocol !== 'https:') return false;
    return paymentUrl.toString().replace(/\/+$/, '') === qrUrl.toString().replace(/\/+$/, '');
  } catch {
    return false;
  }
}

export interface DecodedQrFileResult {
  dataUrl: string;
  decodedPayload: string | null;
  qrBounds: QrBounds | null;
  width: number;
  height: number;
  fileSizeBytes: number;
  mimeType: string;
}

export async function decodeQrFile(file: File): Promise<DecodedQrFileResult> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('خطا در خواندن فایل تصویر.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('فایل انتخاب‌شده یک تصویر معتبر نیست.'));
    el.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('مرورگر از پردازش تصویر پشتیبانی نمی‌کند.');

  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const decoded = decodeRgbaQr(imageData.data, imageData.width, imageData.height);

  return {
    dataUrl,
    decodedPayload: decoded.payload,
    qrBounds: decoded.bounds,
    width: canvas.width,
    height: canvas.height,
    fileSizeBytes: file.size,
    mimeType: file.type,
  };
}

type CropRect = { sx: number; sy: number; sw: number; sh: number };
const cropCache = new Map<string, CropRect>();
const previewUrlCache = new Map<string, string>();

function setBoundedCache<T>(cache: Map<string, T>, key: string, value: T, max = 10) {
  if (cache.size >= max) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

export function extractSquareQrFromImage(img: HTMLImageElement): CropRect {
  const srcKey = img.currentSrc || img.src;
  if (srcKey) {
    const cached = cropCache.get(srcKey);
    if (cached) return cached;
  }

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const ratio = w / Math.max(1, h);

  // Already roughly square: draw whole image
  if (ratio >= 0.85 && ratio <= 1.18) {
    const rect = { sx: 0, sy: 0, sw: w, sh: h };
    if (srcKey) setBoundedCache(cropCache, srcKey, rect);
    return rect;
  }

  // Non-square banking app screenshot: locate exact QR square
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const tctx = tmp.getContext('2d');
  if (tctx) {
    tctx.drawImage(img, 0, 0);
    const data = tctx.getImageData(0, 0, w, h);
    const decoded = decodeRgbaQr(data.data, w, h);
    if (decoded.bounds) {
      const rect = {
        sx: decoded.bounds.x,
        sy: decoded.bounds.y,
        sw: decoded.bounds.size,
        sh: decoded.bounds.size,
      };
      if (srcKey) setBoundedCache(cropCache, srcKey, rect);
      return rect;
    }
  }

  // Fallback centered square crop
  const side = Math.min(w, h);
  const fallback = {
    sx: Math.round((w - side) / 2),
    sy: Math.round((h - side) / 2),
    sw: side,
    sh: side,
  };
  if (srcKey) setBoundedCache(cropCache, srcKey, fallback);
  return fallback;
}

export async function createCroppedQrPreviewUrl(src: string): Promise<string> {
  const cached = previewUrlCache.get(src);
  if (cached) return cached;

  const img = await loadImage(src);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const ratio = w / Math.max(1, h);
  if (ratio >= 0.85 && ratio <= 1.18) {
    setBoundedCache(previewUrlCache, src, src);
    return src;
  }
  const crop = extractSquareQrFromImage(img);
  const out = document.createElement('canvas');
  out.width = crop.sw;
  out.height = crop.sh;
  const ctx = out.getContext('2d');
  if (!ctx) return src;
  ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.sw, crop.sh);
  const resultUrl = out.toDataURL('image/png');
  setBoundedCache(previewUrlCache, src, resultUrl);
  return resultUrl;
}

export interface CardRenderOptions {
  driverTitle: string;
  subtitle: string;
  plateNumber?: string | null;
  theme: 'navy_gold' | 'light_contrast';
  qrPayloadFallback?: string | null;
  variant: 'high_res_png' | 'mobile_card' | 'a6_print' | 'a5_print_sheet';
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تصویر QR بارگذاری نشد.'));
    img.src = src;
  });
}

export async function createBrandedQrDataUrl(payload: string, width = 640): Promise<string> {
  const value = payload.trim();
  if (!value) throw new Error('لینک پرداخت معتبر برای ساخت QR اختصاصی موجود نیست.');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('محتوای QR باید یک نشانی اینترنتی معتبر باشد.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('برای ساخت QR پرداخت، لینک باید از HTTPS استفاده کند.');
  }

  const qrUrl = await QRCode.toDataURL(value, {
    width,
    margin: 4,
    errorCorrectionLevel: 'H',
    color: { dark: '#111111', light: '#FFFFFF' },
  });
  const qrImage = await loadImage(qrUrl);
  const canvas = document.createElement('canvas');
  const size = Math.max(qrImage.naturalWidth, qrImage.naturalHeight);
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ساخت تصویر QR اختصاصی ممکن نشد.');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImage, 0, 0, size, size);

  const badgeSize = Math.round(size * 0.17);
  const x = Math.round((size - badgeSize) / 2);
  const y = x;
  const radius = Math.round(badgeSize * 0.22);
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.18)';
  ctx.shadowBlur = Math.max(4, Math.round(size * 0.008));
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, x, y, badgeSize, badgeSize, radius);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#D6A900';
  ctx.lineWidth = Math.max(2, Math.round(size * 0.006));
  drawRoundedRect(ctx, x + 1, y + 1, badgeSize - 2, badgeSize - 2, radius);
  ctx.stroke();
  // Match the actual KerayehChi brand mark used in the site header:
  // a clean front-facing taxi/car symbol, not a text-only lettermark.
  const markSize = Math.round(badgeSize * 0.58);
  const cx = size / 2;
  const cy = size / 2;
  const left = cx - markSize * 0.42;
  const right = cx + markSize * 0.42;
  const top = cy - markSize * 0.30;
  const bottom = cy + markSize * 0.31;

  ctx.strokeStyle = '#111827';
  ctx.lineWidth = Math.max(3, Math.round(markSize * 0.075));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  // Windshield and hood silhouette.
  ctx.moveTo(left + markSize * 0.08, cy - markSize * 0.02);
  ctx.lineTo(left + markSize * 0.19, top + markSize * 0.10);
  ctx.quadraticCurveTo(left + markSize * 0.22, top, cx - markSize * 0.12, top);
  ctx.lineTo(cx + markSize * 0.12, top);
  ctx.quadraticCurveTo(right - markSize * 0.22, top, right - markSize * 0.19, top + markSize * 0.10);
  ctx.lineTo(right - markSize * 0.08, cy - markSize * 0.02);
  // Front bumper and side edges.
  ctx.lineTo(right, cy + markSize * 0.08);
  ctx.lineTo(right, bottom - markSize * 0.05);
  ctx.lineTo(right - markSize * 0.12, bottom - markSize * 0.05);
  ctx.moveTo(left + markSize * 0.12, bottom - markSize * 0.05);
  ctx.lineTo(left, bottom - markSize * 0.05);
  ctx.lineTo(left, cy + markSize * 0.08);
  ctx.closePath();
  ctx.stroke();

  // Grille and headlights make the symbol read clearly at QR size.
  ctx.beginPath();
  ctx.moveTo(cx - markSize * 0.16, cy + markSize * 0.16);
  ctx.lineTo(cx + markSize * 0.16, cy + markSize * 0.16);
  ctx.moveTo(left + markSize * 0.10, cy + markSize * 0.01);
  ctx.lineTo(left + markSize * 0.25, cy + markSize * 0.01);
  ctx.moveTo(right - markSize * 0.25, cy + markSize * 0.01);
  ctx.lineTo(right - markSize * 0.10, cy + markSize * 0.01);
  ctx.stroke();

  // Two compact wheels.
  ctx.beginPath();
  ctx.arc(left + markSize * 0.17, bottom - markSize * 0.01, markSize * 0.055, 0, Math.PI * 2);
  ctx.arc(right - markSize * 0.17, bottom - markSize * 0.01, markSize * 0.055, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  return canvas.toDataURL('image/png');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawIranPlateBadge(ctx: CanvasRenderingContext2D, rawPlate: string, centerX: number, centerY: number, maxWidth: number, cardHeight: number) {
  const latinDigits = rawPlate
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/\s/g, '');
  const parts = latinDigits.split('-');
  const region = parts.length === 4 && parts[3].startsWith('ایران')
    ? parts[3].slice('ایران'.length)
    : '';
  const isDigits = (part: string, length: number) =>
    part.length === length && [...part].every((char) => char >= '0' && char <= '9');
  const valid = parts.length === 4 &&
    isDigits(parts[0], 2) &&
    Boolean(parts[1]) && parts[1].length <= 2 &&
    isDigits(parts[2], 3) &&
    isDigits(region, 2);
  const toFa = (value: string) => value.replace(/[0-9]/g, digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

  const width = Math.min(Math.round(maxWidth * 0.46), 520);
  const height = Math.round(cardHeight * 0.045);
  const x = Math.round(centerX - width / 2);
  const y = Math.round(centerY - height / 2);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';

  if (!valid) {
    drawRoundedRect(ctx, x, y, width, height, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 ${Math.max(14, Math.round(height * 0.27))}px Vazirmatn, sans-serif`;
    ctx.fillText('پلاک خودرو: ' + rawPlate, centerX, centerY, width - 28);
    ctx.restore();
    return;
  }

  const sideWidth = Math.round(width * 0.19);
  const flagWidth = Math.round(width * 0.075);
  const bodyX = x + sideWidth;
  const bodyWidth = width - sideWidth - flagWidth;

  drawRoundedRect(ctx, x, y, width, height, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.save();
  drawRoundedRect(ctx, x, y, width, height, 12);
  ctx.clip();
  ctx.fillStyle = '#174A86';
  ctx.fillRect(x, y, sideWidth, height);
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(x + width - flagWidth, y, flagWidth, height);
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.direction = 'ltr';
  ctx.font = `700 ${Math.max(13, Math.round(height * 0.16))}px Arial, sans-serif`;
  ctx.fillText('IR', x + sideWidth / 2, y + height * 0.22);
  ctx.font = `800 ${Math.max(15, Math.round(height * 0.2))}px Arial, sans-serif`;
  ctx.fillText(toFa(region), x + sideWidth / 2, y + height * 0.58);
  ctx.font = `600 ${Math.max(9, Math.round(height * 0.105))}px Vazirmatn, sans-serif`;
  ctx.direction = 'rtl';
  ctx.fillText('ایران', x + sideWidth / 2, y + height * 0.82);

  const numberFont = Math.max(22, Math.round(height * 0.43));
  ctx.fillStyle = '#111827';
  ctx.direction = 'ltr';
  ctx.font = `800 ${numberFont}px Vazirmatn, sans-serif`;
  ctx.fillText(toFa(parts[0]), bodyX + bodyWidth * 0.16, centerY);
  ctx.fillText(toFa(parts[2]), bodyX + bodyWidth * 0.78, centerY);
  ctx.direction = 'rtl';
  ctx.font = `800 ${Math.max(22, Math.round(height * 0.46))}px Vazirmatn, sans-serif`;
  ctx.fillText(parts[1], bodyX + bodyWidth * 0.48, centerY);

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bodyX + bodyWidth * 0.32, y + height * 0.2);
  ctx.lineTo(bodyX + bodyWidth * 0.32, y + height * 0.8);
  ctx.moveTo(bodyX + bodyWidth * 0.64, y + height * 0.2);
  ctx.lineTo(bodyX + bodyWidth * 0.64, y + height * 0.8);
  ctx.stroke();

  ctx.fillStyle = '#174A86';
  ctx.direction = 'rtl';
  ctx.font = `700 ${Math.max(9, Math.round(height * 0.105))}px Vazirmatn, sans-serif`;
  ctx.save();
  ctx.translate(x + width - flagWidth / 2, centerY);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('جمهوری اسلامی ایران', 0, 0, height - 8);
  ctx.restore();
  ctx.restore();
}

export async function renderKerayehChiCardCanvas(
  opts: CardRenderOptions
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const isMobile = opts.variant === 'mobile_card';
  const isSheet = opts.variant === 'a5_print_sheet';

  const canvas = document.createElement('canvas');
  canvas.width = isMobile ? 1080 : isSheet ? 1480 : 1240;
  canvas.height = isMobile ? 1920 : isSheet ? 2100 : 1748;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ساخت بوم خروجی کارت ممکن نشد.');
  ctx.direction = 'rtl';

  const W = canvas.width;
  const H = canvas.height;
  const isNavy = opts.theme === 'navy_gold';

  // A5 canvas is 1480 x 2100 px at 10 px/mm. Center an exact
  // A6 cut area (1050 x 1480 px) with equal side and vertical margins.
  const sheetCard = { x: 215, y: 310, width: 1050, height: 1480 };

  // Background
  if (isSheet) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    const { x: cutX, y: cutY, width: cutW, height: cutH } = sheetCard;
    const tick = 28;
    const gap = 12;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cutX - gap - tick, cutY);
    ctx.lineTo(cutX - gap, cutY);
    ctx.moveTo(cutX, cutY - gap - tick);
    ctx.lineTo(cutX, cutY - gap);
    ctx.moveTo(cutX + cutW + gap, cutY);
    ctx.lineTo(cutX + cutW + gap + tick, cutY);
    ctx.moveTo(cutX + cutW, cutY - gap - tick);
    ctx.lineTo(cutX + cutW, cutY - gap);
    ctx.moveTo(cutX - gap - tick, cutY + cutH);
    ctx.lineTo(cutX - gap, cutY + cutH);
    ctx.moveTo(cutX, cutY + cutH + gap);
    ctx.lineTo(cutX, cutY + cutH + gap + tick);
    ctx.moveTo(cutX + cutW + gap, cutY + cutH);
    ctx.lineTo(cutX + cutW + gap + tick, cutY + cutH);
    ctx.moveTo(cutX + cutW, cutY + cutH + gap);
    ctx.lineTo(cutX + cutW, cutY + cutH + gap + tick);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '500 24px Vazirmatn, sans-serif';
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.fillText('کرایه‌چی — برش روی خط‌چین برای ابعاد استاندارد چاپی (A6)', W / 2, 130, W - 160);

    ctx.fillStyle = '#64748B';
    ctx.font = '400 21px Vazirmatn, sans-serif';
    ctx.fillText('پیشنهاد چاپ: کاغذ گلاسه ۲۵۰ گرم با روکش لمینت مات · اسکن آزمایشی پس از چاپ', W / 2, H - 105, W - 160);
  }

  const cardX = isSheet ? sheetCard.x : 0;
  const cardY = isSheet ? sheetCard.y : 0;
  const cardW = isSheet ? sheetCard.width : W;
  const cardH = isSheet ? sheetCard.height : H;
  const maxTextWidth = Math.round(cardW * 0.86);

  // Card base fill
  ctx.fillStyle = isNavy ? '#0F172A' : '#FFFFFF';
  if (isSheet) {
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
    ctx.fill();
    ctx.strokeStyle = isNavy ? '#1E293B' : '#CBD5E1';
    ctx.lineWidth = 4;
    ctx.stroke();
  } else {
    ctx.fillRect(0, 0, W, H);
  }

  // Top Amber Band
  const headerH = Math.round(cardH * 0.16);
  ctx.fillStyle = '#F59E0B';
  if (isSheet) {
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
    ctx.clip();
    ctx.fillRect(cardX, cardY, cardW, headerH);
    ctx.restore();
  } else {
    ctx.fillRect(cardX, cardY, cardW, headerH);
  }

  // Brand Title inside Amber Header
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.font = `800 ${Math.round(cardW * 0.068)}px Vazirmatn, sans-serif`;
  ctx.fillText('کرایه‌چی', cardX + cardW / 2, cardY + headerH * 0.5, maxTextWidth);

  ctx.font = `600 ${Math.round(cardW * 0.028)}px Vazirmatn, sans-serif`;
  ctx.fillText('پرداخت آسان‌تر، سفر راحت‌تر', cardX + cardW / 2, cardY + headerH * 0.8, maxTextWidth);

  // Driver Name / Card Title
  const titleY = cardY + headerH + Math.round(cardH * 0.075);
  ctx.fillStyle = isNavy ? '#F8FAFC' : '#0F172A';
  ctx.font = `700 ${Math.round(cardW * 0.048)}px Vazirmatn, sans-serif`;
  ctx.fillText(opts.driverTitle || 'راننده تاکسی', cardX + cardW / 2, titleY, maxTextWidth);

  // Subtitle (city + vehicle)
  ctx.fillStyle = isNavy ? '#CBD5E1' : '#475569';
  ctx.font = `500 ${Math.round(cardW * 0.027)}px Vazirmatn, sans-serif`;
  ctx.fillText(
    opts.subtitle || 'پرداخت مستقیم کرایه تاکسی',
    cardX + cardW / 2,
    titleY + Math.round(cardH * 0.038),
    maxTextWidth
  );

  if (opts.plateNumber) {
    drawIranPlateBadge(ctx, opts.plateNumber, cardX + cardW / 2,
      titleY + Math.round(cardH * 0.08), maxTextWidth, cardH);
  }

  // Generous White Quiet Zone Box for QR
  const qrBoxSize = Math.round(cardW * 0.66);
  const qrBoxX = cardX + (cardW - qrBoxSize) / 2;
  const qrBoxY = titleY + Math.round(cardH * 0.13);

  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 28);
  ctx.fill();
  ctx.strokeStyle = isNavy ? '#F59E0B' : '#0F172A';
  ctx.lineWidth = 5;
  ctx.stroke();

  const innerQuietPad = Math.round(qrBoxSize * 0.1);
  const qrDrawSize = qrBoxSize - innerQuietPad * 2;
  const qrDrawX = qrBoxX + innerQuietPad;
  const qrDrawY = qrBoxY + innerQuietPad;

  if (!opts.qrPayloadFallback) {
    throw new Error('لینک پرداخت با محتوای QR راننده تطابق ندارد؛ ساخت کارت متوقف شد.');
  }
  const brandedQrUrl = await createBrandedQrDataUrl(opts.qrPayloadFallback, Math.max(640, qrDrawSize));
  const brandedQrImage = await loadImage(brandedQrUrl);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(brandedQrImage, qrDrawX, qrDrawY, qrDrawSize, qrDrawSize);
  ctx.imageSmoothingEnabled = true;

  // Passenger Instruction
  const instrY = qrBoxY + qrBoxSize + Math.round(cardH * 0.065);
  ctx.fillStyle = isNavy ? '#FCD34D' : '#0F172A';
  ctx.font = `700 ${Math.round(cardW * 0.032)}px Vazirmatn, sans-serif`;
  ctx.fillText(
    'اسکن کنید و کرایه را مستقیم پرداخت نمایید',
    cardX + cardW / 2,
    instrY,
    maxTextWidth
  );

  ctx.fillStyle = isNavy ? '#94A3B8' : '#475569';
  ctx.font = `400 ${Math.round(cardW * 0.023)}px Vazirmatn, sans-serif`;
  ctx.fillText(
    'دوربین گوشی یا اپلیکیشن بانکی خود را مقابل کد \u2066QR\u2069 قرار دهید.',
    cardX + cardW / 2,
    instrY + Math.round(cardH * 0.035),
    maxTextWidth
  );

  // Draw the exact A6 trim boundary on the A5 sheet.
  if (isSheet) {
    ctx.save();
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 10]);
    ctx.strokeRect(cardX, cardY, cardW, cardH);
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Footer non-custodial disclosure
  const footerY = cardY + cardH - Math.round(cardH * 0.045);
  ctx.fillStyle = '#64748B';
  ctx.font = `400 ${Math.round(cardW * 0.019)}px Vazirmatn, sans-serif`;
  ctx.fillText(
    'پرداخت مستقیم به مقصد بانکی راننده • کرایه‌چی وجهی دریافت یا نگهداری نمی‌کند',
    cardX + cardW / 2,
    footerY,
    maxTextWidth
  );

  return canvas;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadCardPng(
  opts: CardRenderOptions,
  filename: string
): Promise<void> {
  const canvas = await renderKerayehChiCardCanvas(opts);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('تولید فایل PNG ناموفق بود.'))),
      'image/png',
      1.0
    );
  });
  triggerBlobDownload(blob, filename);
}

export async function generateCardPdfBlob(opts: CardRenderOptions): Promise<Blob> {
  const canvas = await renderKerayehChiCardCanvas(opts);
  const imgData = canvas.toDataURL('image/png', 1.0);
  const isSheet = opts.variant === 'a5_print_sheet';
  const format = isSheet ? 'a5' : 'a6';
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format,
  });
  doc.setProperties({
    title: `کارت پرداخت کرایه‌چی - ${opts.driverTitle || 'راننده تاکسی'}`,
    subject: 'کارت پرداخت مستقیم کرایه تاکسی',
    creator: 'کرایه‌چی',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.addImage(imgData, 'PNG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
  return doc.output('blob');
}

export async function downloadCardPdf(
  opts: CardRenderOptions,
  filename: string
): Promise<void> {
  const pdfBlob = await generateCardPdfBlob(opts);
  triggerBlobDownload(pdfBlob, filename);
}
