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

export function QrCardPreview({
  driverTitle,
  subtitle,
  plateNumber,
  theme,
  qrImageSrc,
  samplePayload = 'https://app.blubank.com/s/EiMIFiqQ3vf7',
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
      <div className="bg-amber-500 text-slate-950 px-5 py-4 text-center">
        <div className="text-2xl font-extrabold tracking-tight">کرایه یار</div>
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
            <div className="text-xs font-semibold text-amber-500 mt-1.5 tabular-nums">
              پلاک: {plateNumber}
            </div>
          ) : null}
        </div>

        {/* Generous White Quiet Zone */}
        <div
          className={`mx-auto w-52 h-52 p-4 bg-white rounded-xl border-2 flex items-center justify-center ${
            isNavy ? 'border-amber-400' : 'border-slate-900'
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
          پرداخت مستقیم به مقصد بانکی راننده بدون دریافت وجه توسط کرایهیار
        </div>
      </div>
    </div>
  );
}
