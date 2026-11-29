import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { AppRoute } from '../components/Layout';
import type { AuthSessionResponse } from '../lib/types';
import {
  isValidIranMobile,
  normalizeIranMobile,
  validatePasswordStrength,
} from '../lib/validation';
import { apiFetch } from '../utils/api';

interface AuthPagesProps {
  mode: 'login' | 'register';
  registrationOpen?: boolean;
  onNavigate: (route: AppRoute) => void;
  onAuthenticated: (session: AuthSessionResponse) => void;
}

export function AuthPage({
  mode,
  registrationOpen = true,
  onNavigate,
  onAuthenticated,
}: AuthPagesProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [mode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalizedPhone = normalizeIranMobile(phone);
    if (!isValidIranMobile(normalizedPhone)) {
      setError('لطفاً شماره موبایل معتبر ایران وارد کنید (مثال: 09123456789).');
      return;
    }

    if (mode === 'register') {
      if (!registrationOpen) {
        setError('ثبت‌نام رانندگان جدید موقتاً توسط مدیریت متوقف شده است.');
        return;
      }
      if (fullName.trim().length < 3) {
        setError('نام و نام خانوادگی باید حداقل ۳ کاراکتر باشد.');
        return;
      }
      const pw = validatePasswordStrength(password);
      if (!pw.valid) {
        setError(pw.error || 'رمز عبور معتبر نیست.');
        return;
      }
    } else if (!password) {
      setError('رمز عبور خود را وارد کنید.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        mode === 'register'
          ? { fullName: fullName.trim(), phone: normalizedPhone, password }
          : { phone: normalizedPhone, password };

      const data = await apiFetch<AuthSessionResponse>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      onAuthenticated(data);
      onNavigate(data.user.role === 'admin' ? '/admin' : '/driver');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'عملیات ناموفق بود.');
    } finally {
      setSubmitting(false);
    }
  };

  if (mode === 'register' && !registrationOpen) {
    return (
      <div className="max-w-md mx-auto px-4 py-8 sm:py-14">
        <div className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 space-y-5 text-center">
          <h1 className="text-xl font-extrabold text-slate-950">ثبت‌نام موقتاً متوقف است</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            ثبت‌نام رانندگان جدید در حال حاضر توسط مدیریت سامانه متوقف شده است. در صورت داشتن حساب کاربری می‌توانید وارد پنل خود شوید.
          </p>
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="w-full h-11 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm hover:bg-amber-400"
            >
              ورود به حساب کاربری
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="w-full h-11 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50"
            >
              بازگشت به صفحه اصلی
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-8 sm:py-14">
      <div className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-8 space-y-5 sm:space-y-6 shadow-xl shadow-slate-900/5">
        <div className="space-y-1.5 text-center">
          <h1 className="text-2xl font-extrabold text-slate-950">
            {mode === 'register' ? 'ثبت‌نام راننده در کرایه‌چی' : 'ورود به حساب کاربری'}
          </h1>
          <p className="text-sm text-slate-600">
            {mode === 'register'
              ? 'حساب خود را بسازید و کارت پرداخت مستقیم تاکسی دریافت کنید.'
              : 'با شماره موبایل و رمز عبور وارد پنل راننده یا مدیریت شوید.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' ? (
            <div>
              <label htmlFor="auth-fullname" className="block text-xs font-semibold text-slate-700 mb-1.5">
                نام و نام خانوادگی
              </label>
              <input
                id="auth-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-12 px-3.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                placeholder="مثال: علیرضا کریمی"
              />
            </div>
          ) : null}

          <div>
            <label htmlFor="auth-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
              شماره موبایل
            </label>
            <input
              id="auth-phone"
              type="tel"
              required
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-12 px-3.5 rounded-xl border border-slate-300 text-sm text-right tabular-nums focus:border-amber-500 focus:ring-2 focus:ring-amber-200 focus:outline-none"
              placeholder="09123456789"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
              رمز عبور
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-12 pl-11 pr-3.5 rounded-xl border border-slate-300 text-sm text-right focus:border-amber-500 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                placeholder={mode === 'register' ? 'حداقل ۸ کاراکتر (حروف و عدد)' : 'رمز عبور'}
              />
              <button
                type="button"
                aria-label={showPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute left-1 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-500 hover:text-slate-800"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error ? (
            <div role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-12 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm hover:bg-amber-400 disabled:opacity-60 transition-colors"
          >
            {submitting
              ? 'لطفاً صبر کنید...'
              : mode === 'register'
                ? 'ساخت حساب راننده'
                : 'ورود به حساب'}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 text-center text-xs text-slate-600 space-y-2">
          {mode === 'register' ? (
            <div>
              قبلاً ثبت‌نام کرده‌اید؟{' '}
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="font-bold text-slate-900 underline underline-offset-4 hover:text-amber-600"
              >
                وارد شوید
              </button>
            </div>
          ) : (
            <div>
              راننده جدید هستید؟{' '}
              <button
                type="button"
                onClick={() => onNavigate('/register')}
                className="font-bold text-slate-900 underline underline-offset-4 hover:text-amber-600"
              >
                ثبت‌نام راننده
              </button>
            </div>
          )}
          <div>
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="text-slate-500 hover:text-slate-800 underline underline-offset-4"
            >
              ورود / راه‌اندازی پنل مدیریت دستیار تاکسی
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
