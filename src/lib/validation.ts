import type {
  SystemSettingsMap,
  TechnicalCheckDetails,
  TechnicalCheckStatus,
  VehicleType,
} from './types';

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const ALLOWED_VEHICLE_TYPES: readonly VehicleType[] = [
  'yellow_taxi',
  'green_taxi',
  'van',
  'line_taxi',
  'internet_taxi',
  'other',
];

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function isValidVehicleType(value: string): value is VehicleType {
  return (ALLOWED_VEHICLE_TYPES as readonly string[]).includes(value);
}

export function mergeDefinedSettings(
  base: SystemSettingsMap,
  partial: Partial<SystemSettingsMap>
): SystemSettingsMap {
  const next: SystemSettingsMap = { ...base };
  if (typeof partial.registrationOpen === 'boolean') {
    next.registrationOpen = partial.registrationOpen;
  }
  if (typeof partial.maintenanceMode === 'boolean') {
    next.maintenanceMode = partial.maintenanceMode;
  }
  if (typeof partial.maxQrSizeKb === 'number' && Number.isFinite(partial.maxQrSizeKb)) {
    next.maxQrSizeKb = Math.max(256, Math.min(5120, Math.round(partial.maxQrSizeKb)));
  }
  if (typeof partial.supportPhone === 'string') {
    next.supportPhone = partial.supportPhone.trim();
  }
  if (typeof partial.publicNotice === 'string') {
    next.publicNotice = partial.publicNotice.trim();
  }
  return next;
}

export function normalizeDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const pIdx = PERSIAN_DIGITS.indexOf(ch);
    if (pIdx !== -1) {
      out += String(pIdx);
      continue;
    }
    const aIdx = ARABIC_DIGITS.indexOf(ch);
    if (aIdx !== -1) {
      out += String(aIdx);
      continue;
    }
    out += ch;
  }
  return out;
}

export function normalizeIranMobile(raw: string): string {
  const digits = normalizeDigits(raw).replace(/[\s\-().+]/g, '');
  if (digits.startsWith('989') && digits.length === 12) {
    return '0' + digits.slice(2);
  }
  if (digits.startsWith('00989') && digits.length === 14) {
    return '0' + digits.slice(4);
  }
  return digits;
}

export function isValidIranMobile(raw: string): boolean {
  const normalized = normalizeIranMobile(raw);
  return /^09\d{9}$/.test(normalized);
}

export function validatePasswordStrength(password: string): { valid: boolean; error?: string } {
  if (!password || password.length < 8) {
    return { valid: false, error: 'رمز عبور باید حداقل ۸ کاراکتر باشد.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'رمز عبور بیش از حد طولانی است.' };
  }
  if (!/[0-9۰-۹]/.test(password) || !/[A-Za-z\u0600-\u06FF]/.test(password)) {
    return { valid: false, error: 'رمز عبور باید ترکیبی از حروف و اعداد باشد.' };
  }
  return { valid: true };
}

export function normalizePlateNumber(
  part1: string,
  letter: string,
  part2: string,
  iranCode: string
): string {
  const p1 = normalizeDigits(part1).replace(/\D/g, '').slice(0, 2);
  const p2 = normalizeDigits(part2).replace(/\D/g, '').slice(0, 3);
  const ic = normalizeDigits(iranCode).replace(/\D/g, '').slice(0, 2);
  return `${p1}-${letter.trim()}-${p2}-ایران${ic}`;
}

export function isValidIranPlate(plateNumber: string): boolean {
  const normalized = normalizeDigits(plateNumber).trim();
  return /^\d{2}-[\u0600-\u06FF]{1,2}-\d{3}-ایران\d{2}$/.test(normalized);
}

const URL_SHORTENERS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'rb.gy',
  'yun.ir',
  'b2n.ir',
  'zil.ink',
  'rizy.ir',
  'cutt.ly',
]);

const FORBIDDEN_SECRET_PATTERNS = [
  /cvv2?/i,
  /pin2?/i,
  /ramz/i,
  /password=/i,
  /card_?pin/i,
];

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }
  const m172 = host.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export interface PaymentLinkCheckResult {
  valid: boolean;
  normalizedUrl: string;
  domain: string | null;
  errors: string[];
  warnings: string[];
}

export function validatePaymentLink(rawLink: string): PaymentLinkCheckResult {
  const trimmed = rawLink.trim();
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!trimmed) {
    return {
      valid: false,
      normalizedUrl: '',
      domain: null,
      errors: ['لینک پرداخت بانکی نمی‌تواند خالی باشد.'],
      warnings: [],
    };
  }

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return {
      valid: false,
      normalizedUrl: trimmed,
      domain: null,
      errors: ['پروتکل لینک واردشده غیرمجاز و ناامن است.'],
      warnings: [],
    };
  }

  for (const pat of FORBIDDEN_SECRET_PATTERNS) {
    if (pat.test(trimmed)) {
      errors.push('لینک نباید شامل اطلاعات محرمانه بانکی (مانند رمز یا CVV2) باشد.');
      break;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalizedUrl: trimmed,
      domain: null,
      errors: ['ساختار نشانی اینترنتی (URL) معتبر نیست. مثال: https://app.blubank.com/s/EiMIFiqQ3vf7'],
      warnings: [],
    };
  }

  if (parsed.protocol !== 'https:') {
    errors.push('لینک پرداخت باید حتماً با پروتکل امن https:// آغاز شود.');
  }

  const domain = parsed.hostname.toLowerCase();
  if (isPrivateOrLoopbackHost(domain)) {
    errors.push('آدرس‌های شبکه داخلی یا لوکال برای لینک پرداخت مجاز نیستند.');
  }

  if (URL_SHORTENERS.has(domain)) {
    warnings.push('استفاده از کوتاه‌کننده لینک شناسایی شد؛ توصیه می‌شود نشانی مستقیم درگاه بانکی یا پرداخت‌یار را ثبت کنید.');
  }

  if (!domain.includes('.')) {
    errors.push('دامنه لینک پرداخت معتبر نیست.');
  }

  return {
    valid: errors.length === 0,
    normalizedUrl: parsed.toString(),
    domain,
    errors,
    warnings,
  };
}

export function analyzeQrPayload(payload: string | null): {
  decoded: boolean;
  payloadType: TechnicalCheckDetails['qrPayloadType'];
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!payload || !payload.trim()) {
    return {
      decoded: false,
      payloadType: 'empty',
      errors: ['کد QR در تصویر شناسایی نشد. لطفاً تصویر واضح‌تری بارگذاری کنید.'],
      warnings: [],
    };
  }

  const trimmed = payload.trim();
  const lower = trimmed.toLowerCase();

  if (lower.startsWith('javascript:') || lower.startsWith('data:')) {
    return {
      decoded: true,
      payloadType: 'text',
      errors: ['محتوای کد QR حاوی اسکریپت یا پروتکل غیرمجاز است.'],
      warnings: [],
    };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (u.protocol !== 'https:') {
        warnings.push('لینک داخل QR از HTTPS استفاده نمی‌کند.');
      }
      if (isPrivateOrLoopbackHost(u.hostname)) {
        errors.push('مقصد QR به نشانی محلی اشاره دارد و معتبر نیست.');
      }
      if (URL_SHORTENERS.has(u.hostname.toLowerCase())) {
        warnings.push('لینک داخل QR از سرویس کوتاه‌کننده استفاده می‌کند.');
      }
      return { decoded: true, payloadType: 'url', errors, warnings };
    } catch {
      errors.push('نشانی موجود در QR ساختار معتبری ندارد.');
      return { decoded: true, payloadType: 'url', errors, warnings };
    }
  }

  if (/^IR\d{24}$/i.test(trimmed.replace(/\s+/g, ''))) {
    return { decoded: true, payloadType: 'iban', errors, warnings };
  }

  if (/^000201/.test(trimmed)) {
    return { decoded: true, payloadType: 'emv_qr', errors, warnings };
  }

  warnings.push('محتوای QR به‌صورت متن خام است؛ لطفاً مطمئن شوید توسط اپلیکیشن‌های بانکی اسکن و پرداخت می‌شود.');
  return { decoded: true, payloadType: 'text', errors, warnings };
}

export function evaluateTechnicalCheck(
  rawLink: string,
  qrPayload: string | null,
  hasQrAsset: boolean
): {
  status: TechnicalCheckStatus;
  details: TechnicalCheckDetails;
} {
  const linkCheck = validatePaymentLink(rawLink);
  const qrCheck = hasQrAsset
    ? analyzeQrPayload(qrPayload)
    : {
        decoded: false,
        payloadType: 'empty' as const,
        errors: ['تصویر QR بانکی هنوز بارگذاری نشده است.'],
        warnings: [],
      };

  let linkMatchesQr: boolean | null = null;
  if (linkCheck.valid && qrCheck.decoded && qrCheck.payloadType === 'url' && qrPayload) {
    try {
      const a = new URL(linkCheck.normalizedUrl).toString().replace(/\/+$/, '');
      const b = new URL(qrPayload.trim()).toString().replace(/\/+$/, '');
      linkMatchesQr = a === b;
      if (!linkMatchesQr) {
        qrCheck.warnings.push(
          'لینک پرداخت واردشده با لینک استخراج‌شده از تصویر QR یکسان نیست؛ لطفاً از تطابق هر دو مطمئن شوید.'
        );
      }
    } catch {
      linkMatchesQr = null;
    }
  }

  const allErrors = [...linkCheck.errors, ...qrCheck.errors];
  const allWarnings = [...linkCheck.warnings, ...qrCheck.warnings];

  let status: TechnicalCheckStatus = 'valid';
  if (allErrors.length > 0) {
    status = 'invalid';
  } else if (allWarnings.length > 0) {
    status = 'warning';
  }

  return {
    status,
    details: {
      linkValid: linkCheck.valid,
      linkDomain: linkCheck.domain,
      linkWarnings: linkCheck.warnings,
      linkErrors: linkCheck.errors,
      qrDecoded: qrCheck.decoded,
      qrPayloadType: qrCheck.payloadType,
      qrWarnings: qrCheck.warnings,
      qrErrors: qrCheck.errors,
      linkMatchesQr,
      checkedAt: new Date().toISOString(),
    },
  };
}

export function detectImageMagicBytes(buffer: Uint8Array): 'image/png' | 'image/jpeg' | null {
  if (buffer.length < 4) return null;
  // PNG: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  return null;
}
