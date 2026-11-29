import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { decodeRgbaQr, type QrBounds } from '../lib/qrDecode';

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
  qrImageSrc?: string | null;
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

  // Background
  if (isSheet) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    // Print crop marks around A6 card centered inside A5 sheet
    const padX = 160;
    const padY = 200;
    const cutW = W - padX * 2;
    const cutH = H - padY * 2;

    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 10]);
    ctx.strokeRect(padX, padY, cutW, cutH);
    ctx.setLineDash([]);

    // Corner registration trim ticks for print shops
    const tick = 28;
    const gap = 12;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(padX - gap - tick, padY);
    ctx.lineTo(padX - gap, padY);
    ctx.moveTo(padX, padY - gap - tick);
    ctx.lineTo(padX, padY - gap);
    // Top-right
    ctx.moveTo(padX + cutW + gap, padY);
    ctx.lineTo(padX + cutW + gap + tick, padY);
    ctx.moveTo(padX + cutW, padY - gap - tick);
    ctx.lineTo(padX + cutW, padY - gap);
    // Bottom-left
    ctx.moveTo(padX - gap - tick, padY + cutH);
    ctx.lineTo(padX - gap, padY + cutH);
    ctx.moveTo(padX, padY + cutH + gap);
    ctx.lineTo(padX, padY + cutH + gap + tick);
    // Bottom-right
    ctx.moveTo(padX + cutW + gap, padY + cutH);
    ctx.lineTo(padX + cutW + gap + tick, padY + cutH);
    ctx.moveTo(padX + cutW, padY + cutH + gap);
    ctx.lineTo(padX + cutW, padY + cutH + gap + tick);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '500 24px Vazirmatn, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('کرایه‌چی — برش روی خط‌چین برای ابعاد استاندارد چاپی (\u2066A6\u2069)', W / 2, 130, W - 160);

    ctx.fillStyle = '#64748B';
    ctx.font = '400 21px Vazirmatn, sans-serif';
    ctx.fillText('پیشنهاد چاپ: کاغذ گلاسه ۲۵۰ گرم با روکش لمینت مات · اسکن آزمایشی پس از چاپ', W / 2, H - 105, W - 160);
  }

  const cardX = isSheet ? 170 : 0;
  const cardY = isSheet ? 210 : 0;
  const cardW = isSheet ? W - 340 : W;
  const cardH = isSheet ? H - 420 : H;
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
    ctx.fillStyle = '#F59E0B';
    ctx.font = `600 ${Math.round(cardW * 0.025)}px Vazirmatn, sans-serif`;
    ctx.fillText(
      `پلاک: \u2068${opts.plateNumber}\u2069`,
      cardX + cardW / 2,
      titleY + Math.round(cardH * 0.072),
      maxTextWidth
    );
  }

  // Generous White Quiet Zone Box for QR
  const qrBoxSize = Math.round(cardW * 0.66);
  const qrBoxX = cardX + (cardW - qrBoxSize) / 2;
  const qrBoxY = titleY + Math.round(cardH * 0.11);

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

  let qrDrawn = false;
  if (opts.qrImageSrc) {
    try {
      const img = await loadImage(opts.qrImageSrc);
      const crop = extractSquareQrFromImage(img);
      ctx.imageSmoothingEnabled = crop.sw !== img.naturalWidth;
      ctx.drawImage(
        img,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        qrDrawX,
        qrDrawY,
        qrDrawSize,
        qrDrawSize
      );
      ctx.imageSmoothingEnabled = true;
      qrDrawn = true;
    } catch {
      // Fallback to vector QR generation from exact preserved payload if available
      qrDrawn = false;
    }
  }

  if (!qrDrawn && opts.qrPayloadFallback) {
    const generatedUrl = await QRCode.toDataURL(opts.qrPayloadFallback, {
      width: qrDrawSize,
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
    const img = await loadImage(generatedUrl);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, qrDrawX, qrDrawY, qrDrawSize, qrDrawSize);
    ctx.imageSmoothingEnabled = true;
    qrDrawn = true;
  }

  if (!qrDrawn) {
    throw new Error('تصویر یا محتوای کد QR برای تولید کارت آماده نیست.');
  }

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
