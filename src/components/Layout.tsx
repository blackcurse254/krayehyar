import { useState, type ReactNode } from 'react';
import { Menu, X } from 'lucide-react';
import type { UserSummary } from '../lib/types';

export type AppRoute =
  | '/'
  | '/guide'
  | '/terms'
  | '/privacy'
  | '/login'
  | '/register'
  | '/driver'
  | '/admin';

interface PublicLayoutProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute, hash?: string) => void;
  user: UserSummary | null;
  children: ReactNode;
}

export function PublicLayout({
  currentRoute,
  onNavigate,
  user,
  children,
}: PublicLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLinkClick = (route: AppRoute, hash?: string) => {
    setMobileMenuOpen(false);
    onNavigate(route, hash);
  };

  const primaryCtaLabel = user
    ? user.role === 'admin'
      ? 'پنل دستیار تاکسی'
      : 'پنل راننده'
    : 'ورود / ثبت‌نام راننده';

  const primaryCtaRoute: AppRoute = user
    ? user.role === 'admin'
      ? '/admin'
      : '/driver'
    : '/login';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 min-h-16 py-2 flex items-center justify-between gap-2 sm:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('/');
            }}
            className="text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            کرایه‌چی
          </a>

          {/* Zone 2: 5 concise single-line text links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#benefits"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('/', 'benefits');
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              مزایا
            </a>
            <a
              href="#how-it-works"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('/', 'how-it-works');
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              نحوه کار
            </a>
            <a
              href="#card-studio"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('/', 'card-studio');
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              کارت QR
            </a>
            <a
              href="#/guide"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('/guide');
              }}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                currentRoute === '/guide' ? 'text-slate-950 font-semibold' : ''
              }`}
            >
              راهنما
            </a>
            <a
              href="#contact"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('/', 'contact');
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              تماس با ما
            </a>
          </nav>

          {/* Zone 3: 1 Primary CTA + Mobile menu toggle */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleLinkClick(primaryCtaRoute)}
              className="px-2.5 sm:px-4 py-2 min-h-[44px] rounded-lg bg-slate-900 text-white text-[11px] sm:text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {primaryCtaLabel}
            </button>
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'بستن منو' : 'باز کردن منو'}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen ? (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1 shadow-lg">
            <a
              href="#benefits"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('/', 'benefits');
              }}
              className="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-slate-700 active:bg-slate-100"
            >
              مزایا
            </a>
            <a
              href="#how-it-works"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('/', 'how-it-works');
              }}
              className="block py-2.5 text-sm font-medium text-slate-700"
            >
              نحوه کار
            </a>
            <a
              href="#card-studio"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('/', 'card-studio');
              }}
              className="block py-2.5 text-sm font-medium text-slate-700"
            >
              پیش‌نمایش کارت QR
            </a>
            <a
              href="#/guide"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('/guide');
              }}
              className="block py-2.5 text-sm font-medium text-slate-700"
            >
              راهنمای استفاده و چاپ
            </a>
            <a
              href="#contact"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('/', 'contact');
              }}
              className="block py-2.5 text-sm font-medium text-slate-700"
            >
              تماس با ما
            </a>
          </div>
        ) : null}
      </header>

      <main className="flex-1">{children}</main>

      {/* Professional Navy Footer */}
      <footer className="bg-slate-950 text-slate-300 border-t border-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-2 space-y-3">
            <div className="text-xl font-extrabold text-white">کرایه‌چی</div>
            <p className="text-sm text-slate-400 leading-relaxed max-w-md">
              پرداخت آسان‌تر، سفر راحت‌تر. سامانه اختصاصی تولید کارت پرداخت مستقیم و اعتبارسنجی فنی QR برای رانندگان تاکسی در سراسر شهرهای ایران. کرایه‌چی هیچ‌گونه وجهی از مسافران دریافت یا نگهداری نمی‌کند.
            </p>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-white">دسترسی سریع</div>
            <ul className="space-y-2 text-slate-400">
              <li>
                <a
                  href="#/register"
                  onClick={(e) => {
                    e.preventDefault();
                    handleLinkClick('/register');
                  }}
                  className="hover:text-amber-400 transition-colors"
                >
                  ثبت‌نام رانندگان
                </a>
              </li>
              <li>
                <a
                  href="#/login"
                  onClick={(e) => {
                    e.preventDefault();
                    handleLinkClick('/login');
                  }}
                  className="hover:text-amber-400 transition-colors"
                >
                  ورود به پنل راننده
                </a>
              </li>
              <li>
                <a
                  href="#/guide"
                  onClick={(e) => {
                    e.preventDefault();
                    handleLinkClick('/guide');
                  }}
                  className="hover:text-amber-400 transition-colors"
                >
                  راهنمای استفاده و چاپ
                </a>
              </li>
              <li>
                <a
                  href="#/admin"
                  onClick={(e) => {
                    e.preventDefault();
                    handleLinkClick('/admin');
                  }}
                  className="hover:text-amber-400 transition-colors"
                >
                  پنل مدیریت دستیار تاکسی
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-white">شفافیت و قوانین</div>
            <ul className="space-y-2 text-slate-400">
              <li>
                <a
                  href="#/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    handleLinkClick('/terms');
                  }}
                  className="hover:text-amber-400 transition-colors"
                >
                  قوانین و شرایط استفاده
                </a>
              </li>
              <li>
                <a
                  href="#/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    handleLinkClick('/privacy');
                  }}
                  className="hover:text-amber-400 transition-colors"
                >
                  حریم خصوصی و امنیت داده‌ها
                </a>
              </li>
              <li>
                <a
                  href="#faq"
                  onClick={(e) => {
                    e.preventDefault();
                    handleLinkClick('/', 'faq');
                  }}
                  className="hover:text-amber-400 transition-colors"
                >
                  سوالات متداول
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-slate-900">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <span>© ۱۴۰۵ کرایه‌چی — تمامی حقوق محفوظ است.</span>
            <span>پرداخت مستقیم از مسافر به مقصد بانکی راننده</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
