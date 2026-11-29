import { ArrowRight } from 'lucide-react';
import type { AppRoute } from '../components/Layout';

export function GuidePage({ onNavigate }: { onNavigate: (r: AppRoute) => void }) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-10">
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowRight className="w-4 h-4" />
          <span>بازگشت به صفحه اصلی</span>
        </button>
        <h1 className="text-3xl font-extrabold text-slate-950">
          راهنمای استفاده و چاپ کارت کرایه‌چی
        </h1>
        <p className="text-slate-600 text-base leading-relaxed">
          این راهنما به رانندگان کمک می‌کند تصویر QR پرداخت بانکی خود را با بالاترین کیفیت ثبت کرده و کارت نهایی را برای نصب داخل خودرو چاپ کنند.
        </p>
      </div>

      <div className="space-y-6">
        <section className="rounded-3xl bg-white border border-slate-200 p-6 space-y-3 shadow-sm shadow-slate-900/5">
          <h2 className="text-lg font-bold text-slate-950">۱. تهیه لینک و تصویر QR بانکی</h2>
          <ul className="list-disc pr-5 space-y-2 text-sm text-slate-700 leading-relaxed">
            <li>از اپلیکیشن بانکی یا پرداخت‌یار شخصی خود (که حساب آن متعلق به خودتان است) کد QR یا لینک پرداخت اختصاصی را دریافت کنید.</li>
            <li>تصویر QR را مستقیماً به صورت اسکرین‌شات واضح یا فایل اصلی PNG/JPG بارگذاری کنید و از عکاسی با زاویه کج یا نور بازتابی خودداری نمایید.</li>
            <li>لینک پرداخت باید حتماً با پروتکل امن <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">https://</code> آغاز شود.</li>
          </ul>
        </section>

        <section className="rounded-3xl bg-white border border-slate-200 p-6 space-y-3 shadow-sm shadow-slate-900/5">
          <h2 className="text-lg font-bold text-slate-950">۲. استانداردهای چاپ و لمینت داخل خودرو</h2>
          <ul className="list-disc pr-5 space-y-2 text-sm text-slate-700 leading-relaxed">
            <li>برای چاپ روی پشت‌سری صندلی جلو یا داشبورد، فایل <strong>PDF استاندارد A6 (۱۰۵×۱۴۸ میلی‌متر)</strong> را روی کاغذ گلاسه ۲۵۰ تا ۳۰۰ گرم چاپ کنید.</li>
            <li>حتماً از <strong>لمینت مات</strong> به جای لمینت براق استفاده کنید تا نور خورشید یا چراغ شب روی کد QR انعکاس نیفتد و دوربین مسافر سریع‌تر کد را بخواند.</li>
            <li>پس از چاپ، حتماً یک بار با دوربین گوشی خودتان کارت چاپ‌شده را اسکن کنید تا از باز شدن لینک پرداخت صحیح مطمئن شوید.</li>
          </ul>
        </section>

        <section className="rounded-2xl bg-amber-50 border border-amber-200 p-6 space-y-2">
          <h2 className="text-base font-bold text-amber-950">تذکر مهم درباره امنیت و مالکیت</h2>
          <p className="text-sm text-amber-900 leading-relaxed">
            کرایه‌چی تنها سلامت فنی کد QR و لینک را بررسی می‌کند و هیچ‌گاه رمز کارت، CVV2 یا رمز پویا دریافت نمی‌کند. مسئولیت مالکیت حساب بانکی متصل به لینک و QR بر عهده راننده ثبت‌کننده است.
          </p>
        </section>
      </div>
    </div>
  );
}

export function TermsPage({ onNavigate }: { onNavigate: (r: AppRoute) => void }) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowRight className="w-4 h-4" />
          <span>بازگشت به صفحه اصلی</span>
        </button>
        <h1 className="text-3xl font-extrabold text-slate-950">قوانین و شرایط استفاده از کرایه‌چی</h1>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 space-y-5 text-sm text-slate-700 leading-relaxed">
        <div>
          <h2 className="text-base font-bold text-slate-950 mb-1.5">۱. عدم دریافت و نگهداری وجوه مسافران</h2>
          <p>
            سامانه کرایه‌چی یک ابزار فنی برای آماده‌سازی و استانداردسازی کارت‌های پرداخت شخصی رانندگان تاکسی است و به هیچ عنوان نقش درگاه پرداخت، کیف پول یا واسط تسویه مالی ندارد. کلیه تراکنش‌ها مستقیماً از طریق زیرساخت بانکی متعلق به راننده انجام می‌شود.
          </p>
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-950 mb-1.5">۲. تفکیک اعتبار فنی و مالکیت حساب بانکی</h2>
          <p>
            بررسی فنی انجام‌شده توسط کرایه‌چی (شامل خوانایی QR و بررسی ساختار URL) به معنای تأیید حقوقی یا بانکی مالکیت حساب مقصد نیست. راننده موظف است تنها لینک و QR متعلق به حساب قانونی خود را ثبت نماید.
          </p>
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-950 mb-1.5">۳. صحت اطلاعات خودرو و هویت</h2>
          <p>
            ثبت اطلاعات نادرست خودرو، پلاک متعلق به غیر یا لینک‌های فیشینگ و غیرمجاز منجر به رد پرونده و تعلیق دسترسی کاربر خواهد شد.
          </p>
        </div>
      </div>
    </div>
  );
}

export function PrivacyPage({ onNavigate }: { onNavigate: (r: AppRoute) => void }) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowRight className="w-4 h-4" />
          <span>بازگشت به صفحه اصلی</span>
        </button>
        <h1 className="text-3xl font-extrabold text-slate-950">حریم خصوصی و امنیت داده‌ها</h1>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 space-y-5 text-sm text-slate-700 leading-relaxed">
        <div>
          <h2 className="text-base font-bold text-slate-950 mb-1.5">۱. عدم دریافت داده‌های محرمانه بانکی</h2>
          <p>
            کرایه‌چی هرگز شماره کامل کارت همراه با رمز، CVV2، رمز پویا یا نام کاربری و رمز اپلیکیشن‌های بانکی شما را درخواست، دریافت یا ذخیره نمی‌کند.
          </p>
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-950 mb-1.5">۲. حفاظت از اطلاعات رانندگان و فایل‌های QR</h2>
          <p>
            اطلاعات پروفایل رانندگان، شماره موبایل، پلاک خودرو و تصاویر QR در مسیرهای خصوصی ذخیره شده و به صورت عمومی قابل دسترس نیستند. مشاهده تصاویر بارگذاری‌شده فقط برای خود راننده و کارشناسان دارای مجوز در پنل دستیار تاکسی ممکن است و تمام بررسی‌ها در گزارش ممیزی (Audit Log) ثبت می‌شوند.
          </p>
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-950 mb-1.5">۳. امنیت رمز عبور و نشست‌ها</h2>
          <p>
            رمز عبور کاربران به صورت غیرقابل بازگشت با الگوریتم استاندارد <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">scrypt</code> و نمک یکتا هش می‌شود و نشست‌های کاربری دارای زمان انقضای مشخص هستند.
          </p>
        </div>
      </div>
    </div>
  );
}
