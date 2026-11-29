import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { createCroppedQrPreviewUrl } from '../utils/qrClient';

interface QrCardPreviewProps {
  driverTitle: string;
  subtitle: string;
  plateNumber?: string | null;
  theme: 'navy_gold' | 'light_contrast';
  qrImageSrc?: string | null;
  samplePayload?: string;
}


function toPersianDigits(value: string): string {
  return value.replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
}

function parseIranPlate(value: string) {
  const latinDigits = value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/\s/g, '');
  const parts = latinDigits.split('-');
  if (parts.length !== 4 || !parts[3].startsWith('ایران')) return null;
  const region = parts[3].slice('ایران'.length);
  const isDigits = (part: string, length: number) =>
    part.length === length && [...part].every((char) => char >= '0' && char <= '9');
  if (!isDigits(parts[0], 2) || !isDigits(parts[2], 3) || !isDigits(region, 2)) return null;
  if (!parts[1] || parts[1].length > 2) return null;
  return { first: parts[0], letter: parts[1], second: parts[2], region };
}

function IranPlateBadge({ plateNumber }: { plateNumber: string }) {
  const plate = parseIranPlate(plateNumber);
  if (!plate) {
    return (
      <div className="mx-auto mt-3 flex h-12 w-full max-w-[270px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 shadow-sm">
        <span className="ml-2 rounded bg-slate-100 px-2 py-1 text-[10px] text-slate-500">پلاک</span>
        <span dir="auto" className="tabular-nums">{plateNumber}</span>
      </div>
    );
  }

  return (
    <div
      dir="ltr"
      role="img"
      aria-label={`پلاک خودرو: ${toPersianDigits(plate.first)} ${plate.letter} ${toPersianDigits(plate.second)}، ایران ${toPersianDigits(plate.region)}`}
      className="mx-auto mt-3 flex h-[54px] w-full max-w-[270px] overflow-hidden rounded-md border-2 border-slate-300 bg-white shadow-md shadow-slate-950/10 ring-1 ring-white"
    >
      <div className="flex w-[54px] shrink-0 flex-col items-center justify-center border-r border-blue-900/20 bg-[#174A86] text-white">
        <span className="text-[9px] font-bold tracking-wider">IR</span>
        <span className="my-0.5 h-px w-6 bg-white/70" />
        <span className="text-[10px] font-extrabold">IRAN</span>
        <span className="text-[9px] font-bold">{toPersianDigits(plate.region)}</span>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-around px-2 text-slate-950">
        <span className="text-[17px] font-extrabold tracking-wide tabular-nums">{toPersianDigits(plate.first)}</span>
        <span className="h-7 w-px bg-slate-200" />
        <span className="text-[19px] font-extrabold">{plate.letter}</span>
        <span className="h-7 w-px bg-slate-200" />
        <span className="text-[17px] font-extrabold tracking-wide tabular-nums">{toPersianDigits(plate.second)}</span>
      </div>
      <div className="flex w-7 shrink-0 items-center justify-center border-l border-slate-200 bg-slate-50">
        <span className="text-[8px] font-bold text-slate-500" style={{ writingMode: 'vertical-rl' }}>جمهوری اسلامی ایران</span>
      </div>
    </div>
  );
}

export function QrCardPreview({
  driverTitle,
  subtitle,
  plateNumber,
  theme,
  qrImageSrc,
  samplePayload = 'https://example.com/pay/DEMO-ONLY',
}: QrCardPreviewProps) {
  const [fallbackQrUrl, setFallbackQrUrl] = useState<string>('');
  const [croppedQrUrl, setCroppedQrUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!qrImageSrc) {
      setCroppedQrUrl(null);
      return;
    }
    let active = true;
    createCroppedQrPreviewUrl(qrImageSrc)
      .then((url) => {
        if (active) setCroppedQrUrl(url);
      })
      .catch(() => {
        if (active) setCroppedQrUrl(qrImageSrc);
      });
    return () => {
      active = false;
    };
  }, [qrImageSrc]);

  useEffect(() => {
    if (qrImageSrc) return;
    let active = true;
    QRCode.toDataURL(samplePayload, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setFallbackQrUrl(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [qrImageSrc, samplePayload]);

  const isNavy = theme === 'navy_gold';
  const imgSrc = qrImageSrc ? croppedQrUrl || qrImageSrc : fallbackQrUrl;

  return (
    <div
      data-testid="qr-card-preview"
      className={`w-full max-w-[340px] mx-auto rounded-2xl overflow-hidden border transition-colors ${
        isNavy
          ? 'bg-slate-900 border-slate-800 text-slate-50 shadow-xl shadow-slate-950/20'
          : 'bg-white border-slate-300 text-slate-900 shadow-lg shadow-slate-200/70'
      }`}
    >
      {/* Amber Top Header */}
      <div className="bg-slate-950 text-amber-400 px-5 py-4 text-center">
        <div className="text-2xl font-extrabold tracking-tight">کرایه‌چی</div>
        <div className="text-xs font-semibold opacity-90 mt-0.5">پرداخت آسان‌تر، سفر راحت‌تر</div>
      </div>

      {/* Card Body */}
      <div className="px-6 py-6 text-center space-y-4">
        <div>
          <h4 className="text-lg font-bold truncate">{driverTitle || 'راننده تاکسی'}</h4>
          <p className={`text-xs mt-1 truncate ${isNavy ? 'text-slate-300' : 'text-slate-600'}`}>
            {subtitle || 'پرداخت مستقیم کرایه تاکسی'}
          </p>
          {plateNumber ? (
            <IranPlateBadge plateNumber={plateNumber} />
          ) : null}
        </div>

        {/* Generous White Quiet Zone */}
        <div
          className={`mx-auto w-52 h-52 p-4 bg-white rounded-xl border-2 flex items-center justify-center ${
            'border-amber-500'
          }`}
        >
          {imgSrc ? (
            <img
              src={imgSrc}
              alt="کد QR پرداخت مستقیم راننده"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain [image-rendering:pixelated]"
            />
          ) : (
            <div className="text-xs text-slate-400">در حال آماده‌سازی QR...</div>
          )}
        </div>

        <div className="space-y-1 pt-1">
          <p className={`text-xs font-bold ${isNavy ? 'text-amber-300' : 'text-slate-900'}`}>
            اسکن کنید و کرایه را مستقیم پرداخت نمایید
          </p>
          <p className={`text-[11px] leading-relaxed ${isNavy ? 'text-slate-400' : 'text-slate-500'}`}>
            دوربین گوشی یا اپلیکیشن بانکی را مقابل کد بگیرید.
          </p>
        </div>

        <div
          className={`pt-3 border-t text-[10px] ${
            isNavy ? 'border-slate-800 text-slate-400' : 'border-slate-100 text-slate-500'
          }`}
        >
          پرداخت مستقیم به مقصد بانکی راننده بدون دریافت وجه توسط کرایه‌چی
        </div>
      </div>
    </div>
  );
}
