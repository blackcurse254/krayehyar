import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Printer,
  QrCode,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { QrCardPreview } from '../components/QrCardPreview';
import type { AppRoute } from '../components/Layout';
import type { City, SystemSettingsMap } from '../lib/types';
import { apiFetch } from '../utils/api';
import { isValidIranMobile, normalizeIranMobile } from '../lib/validation';

interface LandingPageProps {
  cities: City[];
  settings: SystemSettingsMap;
  onNavigate: (route: AppRoute, hash?: string) => void;
}

const FAQ_ITEMS = [
  {
    q: 'آیا کرایه‌چی پول مسافران را دریافت یا نگهداری می‌کند؟',
    a: 'خیر. کرایه‌چی به هیچ وجه در مسیر پول قرار نمی‌گیرد، کیف پول یا درگاه واسط ندارد و مبلغ کرایه مستقیماً از طریق زیرساخت بانکی خود راننده به مقصد پرداخت متعلق به او واریز می‌شود.',
  },
  {
    q: 'بررسی فنی QR و لینک چه چیزی را تأیید می‌کند؟',
    a: 'سامانه کرایه‌چی خوانا بودن تصویر QR، سالم بودن ساختار لینک (پروتکل HTTPS، نبود کدهای مخرب یا کوتاه‌کننده‌های مشکوک) را بررسی می‌کند. بررسی فنی به معنای اثبات مالکیت حقوقی حساب بانکی نیست و این دو موضوع در سامانه کاملاً جدا نمایش داده می‌شوند.',
  },
  {
    q: 'آیا محتوای QR اصلی من هنگام ساخت کارت تغییر می‌کند؟',
    a: 'هرگز. کرایه‌چی تصویر یا کد QR اصلی شما را بدون هیچ تغییری در مقصد پرداخت، درون قالب حرفه‌ای و با حاشیه سفید استاندارد (Quiet Zone) برای اسکن بی‌نقص قرار می‌دهد.',
  },
  {
    q: 'چه اطلاعاتی هرگز از راننده دریافت نمی‌شود؟',
    a: 'اطلاعات محرمانه بانکی شامل رمز کارت، CVV2، رمز پویا، تاریخ انقضا و اطلاعات ورود به همراه‌بانک به هیچ عنوان از راننده درخواست یا ذخیره نمی‌شود.',
  },
  {
    q: 'کارت کرایه‌چی را در چه ابعاد و فرمت‌هایی می‌توانم دریافت کنم؟',
    a: 'پس از تأیید پرونده، می‌توانید کارت را در ۴ خروجی واقعی دریافت کنید: فایل PNG با وضوح بالا، فایل PDF استاندارد چاپی (A6)، نسخه ویژه نمایش روی گوشی موبایل و برگه آماده چاپ با خطوط برش (A5).',
  },
];

export function LandingPage({ cities, settings, onNavigate }: LandingPageProps) {
  const [previewName, setPreviewName] = useState('علیرضا کریمی');
  const [previewCity, setPreviewCity] = useState('تهران');
  const [previewPlate, setPreviewPlate] = useState('12-ت-345-ایران11');
  const [previewTheme, setPreviewTheme] = useState<'navy_gold' | 'light_contrast'>('navy_gold');

  useEffect(() => {
    if (cities.length > 0 && !cities.some((c) => c.name === previewCity)) {
      setPreviewCity(cities[0].name);
    }
  }, [cities, previewCity]);

  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactMsg, setContactMsg] = useState('');
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSuccess, setContactSuccess] = useState<string | null>(null);

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setContactError(null);
    setContactSuccess(null);

    const normalizedPhone = normalizeIranMobile(contactPhone);
    if (contactName.trim().length < 2) {
      setContactError('لطفاً نام خود را وارد کنید.');
      return;
    }
    if (!isValidIranMobile(normalizedPhone)) {
      setContactError('شماره موبایل معتبر ایران وارد کنید (مثال: 09123456789).');
      return;
    }
    if (contactMsg.trim().length < 10) {
      setContactError('متن پیام باید حداقل ۱۰ کاراکتر باشد.');
      return;
    }

    setContactSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: contactName.trim(),
          phone: normalizedPhone,
          message: contactMsg.trim(),
        }),
      });
      setContactSuccess(res.message);
      setContactName('');
      setContactPhone('');
      setContactMsg('');
    } catch (err) {
      setContactError(err instanceof Error ? err.message : 'ثبت پیام با خطا مواجه شد.');
    } finally {
      setContactSubmitting(false);
    }
  };

  return (
    <div>
      {settings.publicNotice ? (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-center text-xs sm:text-sm font-medium text-amber-950">
          {settings.publicNotice}
        </div>
      ) : null}

      {/* Section 2: Hero */}
      <section className="bg-gradient-to-br from-white via-amber-50/60 to-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-7 sm:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-5 sm:space-y-6">
            <div className="text-xs sm:text-sm font-semibold text-amber-700">
              سامانه سراسری رانندگان تاکسی ایران · پرداخت مستقیم بدون واسطه
            </div>
            <h1 className="text-2xl min-[390px]:text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-950 leading-[1.35] sm:leading-tight [text-wrap:balance]">
              پرداخت آسان‌تر کرایه تاکسی، مستقیم به حساب خودتان
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              با «کرایه‌چی»، لینک و کد QR پرداخت بانکی خود را ثبت و از نظر فنی راستی‌آزمایی کنید و یک کارت پرداخت اختصاصی، شکیل و آماده چاپ برای نصب در خودرو دریافت کنید.
            </p>

            <div className="flex flex-col min-[420px]:flex-row min-[420px]:flex-wrap items-stretch min-[420px]:items-center gap-3 sm:gap-4 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('/register')}
                className="w-full min-[420px]:w-auto justify-center px-5 sm:px-6 py-3.5 min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm sm:text-base hover:bg-amber-400 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <span>ثبت‌نام رایگان راننده</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/guide')}
                className="w-full min-[420px]:w-auto justify-center px-5 py-3.5 min-h-[48px] rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold text-sm sm:text-base hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                مشاهده راهنمای استفاده
              </button>
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-500">
              <span>بدون کارمزد و نگهداری پول</span>
              <span aria-hidden="true">·</span>
              <span>حفظ کامل کد QR بانکی راننده</span>
              <span aria-hidden="true">·</span>
              <span>قابل استفاده در تمامی شهرهای ایران</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] lg:min-h-[420px] rounded-3xl overflow-hidden border border-slate-200 bg-slate-900 relative shadow-2xl shadow-slate-900/15">
              <img
                src="/src/assets/images/hero_taxi_interior_1795922960168.jpg"
                alt="نصب کارت پرداخت مستقیم کرایه‌چی روی پشت‌سری صندلی تاکسی"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/60 to-transparent p-4 sm:p-6 text-white">
                <div className="text-sm font-bold">نصب آسان روی پشت‌سری یا داشبورد</div>
                <div className="text-xs text-slate-200 mt-1 leading-relaxed">
                  اسکن سریع توسط مسافر با دوربین گوشی و واریز مستقیم به حساب بانکی راننده
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Benefits */}
      <section id="benefits" className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <div className="max-w-2xl space-y-2 mb-10">
          <h2 className="text-xl sm:text-3xl font-extrabold text-slate-950 leading-snug">
            چرا رانندگان تاکسی کرایه‌چی را انتخاب می‌کنند؟
          </h2>
          <p className="text-slate-600 text-sm sm:text-base">
            ابزاری تخصصی برای حذف دردسر پول خرد و کارت‌به‌کارت دستی در سفرهای شهری، بدون هیچ‌گونه واسطه‌گری مالی.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 rounded-3xl bg-white border border-slate-200 p-6 sm:p-8 flex flex-col justify-between space-y-6 shadow-lg shadow-slate-900/5">
            <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
              <Wallet className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-bold text-slate-950">
                پرداخت مستقیم بدون دریافت یا نگهداری پول توسط سامانه
              </h3>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                مسافر کد QR کارت شما را اسکن می‌کند و مبلغ کرایه مستقیماً به درگاه یا لینک بانکی متعلق به خود شما واریز می‌شود. هیچ وجهی در کرایه‌چی متوقف نمی‌شود و نیازی به درخواست تسویه حساب نیست.
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900 text-white border border-slate-800 p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="w-11 h-11 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center">
              <QrCode className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-bold">حفظ کامل QR اصلی</h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                کرایه‌چی مقصد پرداخت شما را تغییر نمی‌دهد و کد QR بانکی اصلیتان را با حاشیه سفید استاندارد بازآفرینی چاپی می‌کند.
              </p>
            </div>
          </div>

          <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-6 space-y-4 shadow-lg shadow-slate-900/5">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-slate-950">بدون دریافت اطلاعات محرمانه</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              رمز کارت، CVV2، رمز پویا و رمز همراه‌بانک هرگز دریافت نمی‌شود. فقط لینک پرداخت عمومی یا تصویر QR خودتان ثبت می‌شود.
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center">
              <Printer className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-slate-950">خروجی آماده چاپ و لمینت</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              دریافت فوری فایل PDF در سایز استاندارد A6 و برگه برش A5 به همراه فایل PNG با وضوح بالا برای چاپخانه‌ها و دفاتر فنی.
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center">
              <Smartphone className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-slate-950">نسخه ویژه موبایل و پیگیری ساده</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              پنل راننده برای کار سریع با یک دست روی گوشی طراحی شده و امکان نمایش فوری کارت در صفحه گوشی هنگام سفر را دارد.
            </p>
          </div>
        </div>
      </section>

      {/* Section 4: How It Works */}
      <section id="how-it-works" className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
          <div className="max-w-2xl space-y-2 mb-12">
            <h2 className="text-xl sm:text-3xl font-extrabold text-slate-950 leading-snug">
              چگونه کارت اختصاصی کرایه‌چی را دریافت کنید؟
            </h2>
            <p className="text-slate-600 text-sm sm:text-base">
              از ثبت‌نام با شماره موبایل تا دانلود کارت چاپی در چهار مرحله شفاف.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                num: '۰۱',
                title: 'ثبت‌نام و تکمیل مشخصات',
                desc: 'با شماره موبایل خود ثبت‌نام کنید و نام، شهر محل فعالیت و پلاک تاکسی را در پنل راننده ثبت نمایید.',
              },
              {
                num: '۰۲',
                title: 'ثبت لینک و تصویر QR بانکی',
                desc: 'لینک پرداخت بانکی و تصویر کد QR متعلق به خودتان را بارگذاری کنید تا خوانایی و سلامت فنی آن‌ها بررسی شود.',
              },
              {
                num: '۰۳',
                title: 'بررسی در پنل دستیار تاکسی',
                desc: 'کارشناسان تطابق فنی اطلاعات را بررسی می‌کنند و نتیجه از طریق پنل و اعلان به شما اعلام می‌شود.',
              },
              {
                num: '۰۴',
                title: 'دریافت و چاپ کارت اختصاصی',
                desc: 'پس از تأیید، کارت اختصاصی خود را در فرمت‌های PNG و PDF چاپی دانلود و داخل خودرو نصب کنید.',
              },
            ].map((step) => (
              <div
                key={step.num}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 space-y-3"
              >
                <div className="text-2xl font-extrabold text-amber-600 tabular-nums">{step.num}</div>
                <h3 className="text-base font-bold text-slate-950">{step.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 5: Interactive QR Card Preview Studio */}
      <section id="card-studio" className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-2">
              <h2 className="text-xl sm:text-3xl font-extrabold text-slate-950 leading-snug">
                پیش‌نمایش زنده کارت QR کرایه‌چی
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                پیش از ثبت‌نام می‌توانید ظاهر کارت پرداخت تاکسی خود را آزمایش کنید. نام نمایشی و شهر را تغییر دهید تا چیدمان واقعی کارت مسافر را ببینید.
              </p>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="preview-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    نام راننده یا عنوان کارت
                  </label>
                  <input
                    id="preview-name"
                    type="text"
                    value={previewName}
                    onChange={(e) => setPreviewName(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                    placeholder="مثال: تاکسی علیرضا کریمی"
                  />
                </div>
                <div>
                  <label htmlFor="preview-city" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    شهر فعالیت
                  </label>
                  <select
                    id="preview-city"
                    value={previewCity}
                    onChange={(e) => setPreviewCity(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm bg-white focus:border-amber-500 focus:outline-none"
                  >
                    {(cities.length > 0 ? cities : [{ id: 1, name: 'تهران' }]).map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label htmlFor="preview-plate" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    شماره پلاک (نمایشی)
                  </label>
                  <input
                    id="preview-plate"
                    type="text"
                    value={previewPlate}
                    onChange={(e) => setPreviewPlate(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm tabular-nums focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                    قالب رنگی کارت
                  </span>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setPreviewTheme('navy_gold')}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        previewTheme === 'navy_gold'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      سرمه‌ای و زرد تاکسی
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTheme('light_contrast')}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        previewTheme === 'light_contrast'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      روشن چاپی
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-5">
              <div className="sm:col-span-2 h-40 sm:h-auto">
                <img
                  src="/src/assets/images/printed_card_desk_1795922961496.jpg"
                  alt="نمونه استند چاپی کارت پرداخت کرایه‌چی"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="sm:col-span-3 p-5 flex flex-col justify-center space-y-1.5">
                <div className="text-sm font-bold text-slate-950">استاندارد برای چاپ و لمینت</div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  کارت نهایی با رزولوشن ۳۰۰ نقطه بر اینچ و حاشیه سفید استاندارد اطراف QR تولید می‌شود تا در نور کم داخل تاکسی نیز فوراً اسکن شود.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex justify-center">
            <QrCardPreview
              driverTitle={previewName || 'راننده تاکسی'}
              subtitle={`تاکسی شهری · ${previewCity}`}
              plateNumber={previewPlate}
              theme={previewTheme}
              samplePayload="https://example.com/pay/DEMO-ONLY"
            />
          </div>
        </div>
      </section>

      {/* Section 6: Driver Registration Callout */}
      <section className="bg-slate-900 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-extrabold">
              آماده‌اید کارت پرداخت مستقیم خودتان را بسازید؟
            </h2>
            <p className="text-sm sm:text-base text-slate-300">
              ثبت‌نام کمتر از ۳ دقیقه زمان می‌برد و بلافاصله می‌توانید مشخصات خودرو و QR بانکی خود را برای بررسی ارسال کنید.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/register')}
              className="px-6 py-3.5 min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              شروع ثبت‌نام راننده
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="px-5 py-3.5 min-h-[48px] rounded-xl border border-slate-700 text-white font-semibold text-sm hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              ورود به حساب
            </button>
          </div>
        </div>
      </section>

      {/* Section 7: FAQ */}
      <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 py-16">
        <div className="text-center space-y-2 mb-10">
          <h2 className="text-xl sm:text-3xl font-extrabold text-slate-950 leading-snug">سوالات متداول</h2>
          <p className="text-sm sm:text-base text-slate-600">
            پاسخ به پرسش‌های پرتکرار رانندگان درباره امنیت، پرداخت مستقیم و چاپ کارت
          </p>
        </div>

        <div className="space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div
                key={item.q}
                className="rounded-2xl bg-white border border-slate-200 overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  className="w-full px-5 py-4 text-right flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                >
                  <span className="text-sm sm:text-base font-bold text-slate-900">{item.q}</span>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-500 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen ? (
                  <div className="px-5 pb-5 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                    {item.a}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 8: Contact Us */}
      <section id="contact" className="bg-white border-t border-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
            <div className="md:col-span-5 space-y-3">
              <h2 className="text-2xl font-extrabold text-slate-950">تماس با ما</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                سوالی درباره ثبت‌نام، انتخاب لینک پرداخت یا چاپ کارت دارید؟ پیام خود را ارسال کنید تا تیم پشتیبانی راهنمایی‌تان کند.
              </p>
              <div className="pt-2 space-y-1 text-sm text-slate-700">
                <div>
                  <span className="font-semibold">تلفن پشتیبانی: </span>
                  <span className="tabular-nums" dir="ltr">
                    {settings.supportPhone}
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  رانندگان دارای حساب کاربری می‌توانند از داخل پنل تیکت پشتیبانی ثبت کنند.
                </div>
              </div>
            </div>

            <form
              onSubmit={handleContactSubmit}
              className="md:col-span-7 rounded-2xl bg-slate-50 border border-slate-200 p-6 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="contact-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    نام و نام خانوادگی
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                    placeholder="نام شما"
                  />
                </div>
                <div>
                  <label htmlFor="contact-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    شماره موبایل
                  </label>
                  <input
                    id="contact-phone"
                    type="tel"
                    required
                    dir="ltr"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-300 text-sm text-right tabular-nums focus:border-amber-500 focus:outline-none"
                    placeholder="09123456789"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  متن پیام
                </label>
                <textarea
                  id="contact-message"
                  rows={3}
                  required
                  value={contactMsg}
                  onChange={(e) => setContactMsg(e.target.value)}
                  className="w-full p-3.5 rounded-xl bg-white border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                  placeholder="پیام یا پرسش خود را بنویسید..."
                />
              </div>

              {contactError ? (
                <div role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  {contactError}
                </div>
              ) : null}

              {contactSuccess ? (
                <div role="status" className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                  {contactSuccess}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={contactSubmitting}
                className="px-6 py-3 min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                {contactSubmitting ? 'در حال ارسال...' : 'ارسال پیام'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
