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


function IranPlateBadge({ plateNumber }: { plateNumber: string }) {
  const latin = plateNumber.replace(/[۰-۹٠-٩]/g, (digit) => {
    const fa = '۰۱۲۳۴۵۶۷۸۹';
    const ar = '٠١٢٣٤٥٦٧٨٩';
    const index = fa.indexOf(digit);
    return String(index >= 0 ? index : ar.indexOf(digit));
  });
  const match = latin.match(/^(\\d{2})-([\\u0600-\\u06FF]{1,2})-(\\d{3})-ایران(\\d{2})$/u);
  const toFa = (value: string) => value.replace(/\\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

  if (!match) {
    return (
      <div className="mx-auto mt-3 inline-flex max-w-full items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 shadow-sm">
        <span className="shrink-0 rounded-md bg-slate-900 px-2 py-1 text-[10px] text-white">پلاک</span>
        <span dir="auto" className="truncate tabular-nums">{plateNumber}</span>
      </div>
    );
  }

  const [, firstPair, letter, secondPair, regionCode] = match;
  return (
    <div
      dir="ltr"
      aria-label={`پلاک خودرو: ${toFa(firstPair)} ${letter} ${toFa(secondPair)}، ایران ${toFa(regionCode)}`}
      className="mx-auto mt-3 flex h-11 w-full max-w-[228px] overflow-hidden rounded-md border-2 border-slate-300 bg-white shadow-sm ring-1 ring-slate-900/5"
    >
      <div className="flex min-w-0 flex-1 items-center justify-around px-2 text-slate-950">
        <span className="text-sm font-extrabold tabular-nums">{toFa(firstPair)}</span>
        <span className="h-6 border-l border-slate-300" />
        <span className="text-base font-extrabold">{letter}</span>
        <span className="h-6 border-l border-slate-300" />
        <span className="text-sm font-extrabold tabular-nums">{toFa(secondPair)}</span>
      </div>
      <div className="flex w-12 shrink-0 flex-col items-center justify-center bg-[#174A86] text-white">
        <span className="text-[8px] font-bold leading-none tracking-wide">IR</span>
        <span className="my-0.5 h-[2px] w-5 bg-white/90" />
        <span className="text-[9px] font-extrabold leading-none">{toFa(regionCode)}</span>
        <span className="mt-0.5 text-[7px] leading-none">ایران</span>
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
