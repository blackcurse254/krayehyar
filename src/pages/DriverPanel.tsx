import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bell,
  Car,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  History,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Printer,
  QrCode,
  Send,
  Settings,
  ShieldAlert,
  Upload,
  User,
} from 'lucide-react';
import { QrCardPreview } from '../components/QrCardPreview';
import { ReviewStatusLabel, TechnicalStatusLabel, TicketStatusLabel } from '../components/StatusBadge';
import type { AppRoute } from '../components/Layout';
import type {
  City,
  DriverHistoryEntry,
  DriverRecord,
  NotificationItem,
  SupportTicketItem,
  UserSummary,
  VehicleType,
} from '../lib/types';
import {
  isValidIranPlate,
  normalizeDigits,
  normalizePlateNumber,
  validatePasswordStrength,
  validatePaymentLink,
} from '../lib/validation';
import { ApiError, apiFetch, fetchProtectedImageObjectUrl } from '../utils/api';
import { decodeQrFile, downloadCardPdf, downloadCardPng, isPaymentQrPayloadMatch } from '../utils/qrClient';

type DriverTab =
  | 'dashboard'
  | 'profile'
  | 'payment'
  | 'history'
  | 'card'
  | 'notifications'
  | 'support'
  | 'settings';

interface DriverPanelProps {
  user: UserSummary;
  initialDriver: DriverRecord | null;
  cities: City[];
  maxQrSizeKb?: number;
  maintenanceMode?: boolean;
  onNavigate: (route: AppRoute) => void;
  onLogout: () => void;
}

const PERSIAN_PLATE_LETTERS = ['ت', 'ع', 'ب', 'ج', 'د', 'س', 'ص', 'ط', 'ق', 'ل', 'م', 'ن', 'و', 'ه', 'ی'];

function parsePlateParts(plate?: string | null) {
  if (!plate) return { p1: '', letter: 'ت', p2: '', iran: '' };
  const m = normalizeDigits(plate).match(/^(\d{2})-([^\-]+)-(\d{3})-ایران(\d{2})$/);
  if (!m) return { p1: '', letter: 'ت', p2: '', iran: '' };
  return { p1: m[1], letter: m[2], p2: m[3], iran: m[4] };
}

function formatDateFa(iso: string) {
  try {
    return new Date(iso).toLocaleString('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function DriverPanel({
  user,
  initialDriver,
  cities,
  maxQrSizeKb = 5120,
  maintenanceMode = false,
  onNavigate,
  onLogout,
}: DriverPanelProps) {
  const [tab, setTab] = useState<DriverTab>('dashboard');
  const [driver, setDriver] = useState<DriverRecord | null>(initialDriver);
  const [loading, setLoading] = useState(!initialDriver);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [qrObjectUrl, setQrObjectUrl] = useState<string | null>(null);
  const [qrLoadState, setQrLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  // Profile + Vehicle + City state
  const [fullName, setFullName] = useState(initialDriver?.fullName || '');
  const [cardDisplayTitle, setCardDisplayTitle] = useState(initialDriver?.cardDisplayTitle || '');
  const [nationalLast4, setNationalLast4] = useState(initialDriver?.nationalCodeLast4 || '');
  const [cityId, setCityId] = useState<number>(initialDriver?.cityId || cities[0]?.id || 1);
  const [activityZone, setActivityZone] = useState(initialDriver?.activityZone || '');
  const [vehicleType, setVehicleType] = useState<VehicleType>(
    initialDriver?.vehicle?.vehicleType || 'yellow_taxi'
  );
  const [modelName, setModelName] = useState(initialDriver?.vehicle?.modelName || '');
  const [color, setColor] = useState(initialDriver?.vehicle?.color || 'زرد');
  const initialPlate = parsePlateParts(initialDriver?.vehicle?.plateNumber);
  const [plateP1, setPlateP1] = useState(initialPlate.p1);
  const [plateLetter, setPlateLetter] = useState(initialPlate.letter);
  const [plateP2, setPlateP2] = useState(initialPlate.p2);
  const [plateIran, setPlateIran] = useState(initialPlate.iran);
  const [taxiCode, setTaxiCode] = useState(initialDriver?.vehicle?.taxiCode || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Payment + QR state
  const [paymentLink, setPaymentLink] = useState(initialDriver?.paymentProfile?.paymentLink || '');
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(
    initialDriver?.paymentProfile?.ownershipDisclaimerAccepted || false
  );
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [qrUploading, setQrUploading] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [paymentMsg, setPaymentMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Card Studio state
  const [cardTheme, setCardTheme] = useState<'navy_gold' | 'light_contrast'>('navy_gold');
  const [downloadingVariant, setDownloadingVariant] = useState<string | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [cardSuccess, setCardSuccess] = useState<string | null>(null);

  // History, Notifications, Tickets
  const [history, setHistory] = useState<DriverHistoryEntry[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState('general');
  const [ticketBody, setTicketBody] = useState('');
  const [ticketMsg, setTicketMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Password Change
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const syncDriverFields = useCallback((d: DriverRecord) => {
    setDriver(d);
    setFullName(d.fullName);
    setCardDisplayTitle(d.cardDisplayTitle || d.fullName);
    setNationalLast4(d.nationalCodeLast4 || '');
    if (d.cityId) setCityId(d.cityId);
    setActivityZone(d.activityZone || '');
    if (d.vehicle) {
      setVehicleType(d.vehicle.vehicleType);
      setModelName(d.vehicle.modelName);
      setColor(d.vehicle.color);
      const parts = parsePlateParts(d.vehicle.plateNumber);
      setPlateP1(parts.p1);
      setPlateLetter(parts.letter);
      setPlateP2(parts.p2);
      setPlateIran(parts.iran);
      setTaxiCode(d.vehicle.taxiCode || '');
    }
    if (d.paymentProfile) {
      setPaymentLink(d.paymentProfile.paymentLink);
      setDisclaimerAccepted(d.paymentProfile.ownershipDisclaimerAccepted);
    }
  }, []);

  useEffect(() => {
    if (cities.length > 0 && !cities.some((c) => c.id === cityId)) {
      setCityId(cities[0].id);
    }
  }, [cities, cityId]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [pRes, hRes, nRes, tRes] = await Promise.all([
        apiFetch<{ driver: DriverRecord }>('/api/driver/profile'),
        apiFetch<{ history: DriverHistoryEntry[] }>('/api/driver/history'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/driver/notifications'),
        apiFetch<{ tickets: SupportTicketItem[] }>('/api/driver/tickets'),
      ]);
      syncDriverFields(pRes.driver);
      setHistory(hRes.history);
      setNotifications(nRes.notifications);
      setTickets(tRes.tickets);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setLoadError(
        err instanceof Error ? err.message : 'دریافت اطلاعات پرونده با خطا مواجه شد.'
      );
    } finally {
      setLoading(false);
    }
  }, [syncDriverFields, onLogout]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const assetId = driver?.currentQr?.id;
    if (!assetId) {
      setQrObjectUrl(null);
      setQrLoadState('idle');
      return;
    }
    let cancelled = false;
    let currentUrl: string | null = null;
    setQrLoadState('loading');
    fetchProtectedImageObjectUrl(`/api/assets/qr/${assetId}`)
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        currentUrl = url;
        setQrObjectUrl(url);
        setQrLoadState('ready');
      })
      .catch(() => {
        if (!cancelled) {
          setQrObjectUrl(null);
          setQrLoadState('error');
        }
      });

    return () => {
      cancelled = true;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [driver?.currentQr?.id]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const profileComplete = Boolean(driver?.fullName && driver?.cityId && driver?.vehicle?.plateNumber);
  const paymentComplete = Boolean(
    driver?.paymentProfile?.paymentLink &&
      driver?.paymentProfile?.ownershipDisclaimerAccepted &&
      driver?.paymentProfile?.technicalCheckStatus !== 'invalid'
  );
  const qrComplete = Boolean(driver?.currentQr?.qrScanVerified);
  const canSubmit = profileComplete && paymentComplete && qrComplete;

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    const assembledPlate = normalizePlateNumber(plateP1, plateLetter, plateP2, plateIran);
    if (!isValidIranPlate(assembledPlate)) {
      setProfileMsg({
        type: 'err',
        text: 'لطفاً هر چهار بخش پلاک خودرو را کامل وارد کنید (۲ رقم، حرف، ۳ رقم، کد شهر ۲ رقمی).',
      });
      return;
    }

    setProfileSaving(true);
    try {
      const res = await apiFetch<{ driver: DriverRecord; message: string }>('/api/driver/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: fullName.trim(),
          cardDisplayTitle: cardDisplayTitle.trim() || fullName.trim(),
          nationalCodeLast4: nationalLast4.trim() || null,
          cityId,
          activityZone: activityZone.trim(),
          vehicleType,
          modelName: modelName.trim(),
          color: color.trim(),
          plateNumber: assembledPlate,
          taxiCode: taxiCode.trim() || null,
        }),
      });
      syncDriverFields(res.driver);
      setProfileMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'ذخیره مشخصات با خطا مواجه شد.',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePaymentSave = async (e: FormEvent) => {
    e.preventDefault();
    setPaymentMsg(null);
    const linkCheck = validatePaymentLink(paymentLink);
    if (!linkCheck.valid) {
      setPaymentMsg({ type: 'err', text: linkCheck.errors[0] });
      return;
    }
    if (!disclaimerAccepted) {
      setPaymentMsg({
        type: 'err',
        text: 'تأیید اقرارنامه مالکیت حساب بانکی الزامی است.',
      });
      return;
    }

    setPaymentSaving(true);
    try {
      const res = await apiFetch<{ driver: DriverRecord; message: string }>('/api/driver/payment', {
        method: 'PUT',
        body: JSON.stringify({
          paymentLink: linkCheck.normalizedUrl,
          ownershipDisclaimerAccepted: true,
        }),
      });
      syncDriverFields(res.driver);
      setPaymentMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setPaymentMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'ثبت لینک پرداخت با خطا مواجه شد.',
      });
    } finally {
      setPaymentSaving(false);
    }
  };

  const handleQrFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPaymentMsg(null);

    const lowerName = file.name.toLowerCase();
    const isAllowedType =
      ['image/png', 'image/jpeg', 'image/jpg'].includes(file.type) ||
      (!file.type && /\.(png|jpe?g)$/.test(lowerName));
    if (!isAllowedType) {
      setPaymentMsg({ type: 'err', text: 'فقط فایل‌های تصویری با فرمت PNG یا JPG مجاز هستند.' });
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    const maxBytes = maxQrSizeKb * 1024;
    if (file.size > maxBytes) {
      setPaymentMsg({
        type: 'err',
        text: `حداکثر حجم مجاز فایل تصویر ${maxQrSizeKb} کیلوبایت است.`,
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setQrUploading(true);
    try {
      const decoded = await decodeQrFile(file);
      if (!decoded.decodedPayload) {
        setPaymentMsg({
          type: 'err',
          text: 'کد QR در تصویر انتخابی شناسایی نشد. لطفاً تصویر واضح‌تر با پس‌زمینه سفید بارگذاری کنید.',
        });
        setQrUploading(false);
        return;
      }

      const res = await apiFetch<{ driver: DriverRecord; message: string }>(
        '/api/driver/qr-upload',
        {
          method: 'POST',
          body: JSON.stringify({
            dataUrl: decoded.dataUrl,
            clientDecodedPayload: decoded.decodedPayload,
          }),
        }
      );
      syncDriverFields(res.driver);
      setPaymentMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setPaymentMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'بارگذاری QR با خطا مواجه شد.',
      });
    } finally {
      setQrUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmitReview = async () => {
    setPaymentMsg(null);
    setSubmittingReview(true);
    try {
      const res = await apiFetch<{ driver: DriverRecord; message: string }>(
        '/api/driver/submit-review',
        { method: 'POST' }
      );
      syncDriverFields(res.driver);
      const hRes = await apiFetch<{ history: DriverHistoryEntry[] }>('/api/driver/history');
      setHistory(hRes.history);
      setPaymentMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setPaymentMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'ارسال درخواست با خطا مواجه شد.',
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  const cardSubtitle = useMemo(() => {
    const parts = [driver?.cityName || 'ایران', driver?.vehicle?.modelName || 'تاکسی'];
    if (driver?.vehicle?.taxiCode) parts.push(`کد ${driver.vehicle.taxiCode}`);
    return parts.join(' · ');
  }, [driver]);

  const paymentQrPayload =
    driver?.currentQr?.decodedPayload &&
    isPaymentQrPayloadMatch(driver.paymentProfile?.paymentLink, driver.currentQr.decodedPayload)
      ? driver.currentQr.decodedPayload
      : null;

  const handleCardDownload = async (
    kind: 'high_res_png' | 'mobile_card' | 'a6_print' | 'a5_print_sheet'
  ) => {
    if (!driver) return;
    if (!paymentQrPayload) {
      setCardError('لینک پرداخت با محتوای QR ثبت‌شده مطابقت ندارد؛ ابتدا اطلاعات پرداخت را اصلاح کنید.');
      return;
    }
    setCardError(null);
    setCardSuccess(null);
    setDownloadingVariant(kind);
    try {
      const opts = {
        driverTitle: driver.cardDisplayTitle || driver.fullName,
        subtitle: cardSubtitle,
        plateNumber: driver.vehicle?.plateNumber || null,
        theme: cardTheme,
        qrPayloadFallback: paymentQrPayload,
        variant: kind,
      };
      if (kind === 'high_res_png') {
        await downloadCardPng(opts, `kerayehchi-card-hd-${driver.phone}.png`);
        setCardSuccess('فایل تصویر PNG با وضوح بالا آماده و دانلود شد.');
      } else if (kind === 'mobile_card') {
        await downloadCardPng(opts, `kerayehchi-mobile-${driver.phone}.png`);
        setCardSuccess('تصویر نسخه موبایل (۱۰۸۰×۱۹۲۰) آماده و دانلود شد.');
      } else if (kind === 'a6_print') {
        await downloadCardPdf(opts, `kerayehchi-print-a6-${driver.phone}.pdf`);
        setCardSuccess('فایل PDF چاپی استاندارد (سایز A6) با موفقیت ساخته و دانلود شد.');
      } else {
        await downloadCardPdf(opts, `kerayehchi-print-sheet-a5-${driver.phone}.pdf`);
        setCardSuccess('فایل PDF برگه چاپ با خط برش (سایز A5) با موفقیت ساخته و دانلود شد.');
      }
    } catch (err) {
      setCardError(err instanceof Error ? err.message : 'ساخت یا دانلود فایل کارت ناموفق بود.');
    } finally {
      setDownloadingVariant(null);
    }
  };

  const handleMarkNotifRead = async (id: string) => {
    try {
      await apiFetch(`/api/driver/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      // keep unread state on failure
    }
  };

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    setTicketMsg(null);
    try {
      const res = await apiFetch<{ ticket: SupportTicketItem; message: string }>(
        '/api/driver/tickets',
        {
          method: 'POST',
          body: JSON.stringify({
            subject: ticketSubject.trim(),
            category: ticketCategory,
            message: ticketBody.trim(),
          }),
        }
      );
      setTickets((prev) => [res.ticket, ...prev]);
      setTicketSubject('');
      setTicketBody('');
      setTicketMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setTicketMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'ثبت تیکت با خطا مواجه شد.',
      });
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    const check = validatePasswordStrength(newPw);
    if (!check.valid) {
      setPwMsg({ type: 'err', text: check.error || 'رمز عبور جدید معتبر نیست.' });
      return;
    }
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPw, newPassword: newPw }),
      });
      setCurPw('');
      setNewPw('');
      setPwMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setPwMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'تغییر رمز عبور ناموفق بود.',
      });
    }
  };

  const navItems: Array<{ id: DriverTab; label: string; icon: typeof LayoutDashboard; badge?: number }> = [
    { id: 'dashboard', label: 'داشبورد', icon: LayoutDashboard },
    { id: 'profile', label: 'مشخصات و خودرو', icon: Car },
    { id: 'payment', label: 'پرداخت و QR', icon: CreditCard },
    { id: 'card', label: 'کارت QR من', icon: QrCode },
    { id: 'history', label: 'تاریخچه بررسی', icon: History },
    { id: 'notifications', label: 'اعلان‌ها', icon: Bell, badge: unreadNotifCount },
    { id: 'support', label: 'پشتیبانی', icon: LifeBuoy },
    { id: 'settings', label: 'تنظیمات حساب', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-slate-950 text-white border-b border-slate-800 h-14 px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="text-lg font-extrabold text-amber-400 whitespace-nowrap shrink-0"
          >
            کرایه‌چی
          </button>
          <span className="text-slate-600 hidden sm:inline">/</span>
          <span className="text-xs sm:text-sm text-slate-300 truncate">
            پنل راننده — {driver?.fullName || user.phone}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTab('notifications')}
            aria-label="اعلان‌ها"
            className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-800 text-slate-200"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifCount > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadNotifCount}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
        </div>
      </header>

      {maintenanceMode ? (
        <div
          role="status"
          className="bg-slate-900 text-amber-300 border-b border-slate-800 px-4 sm:px-6 py-2 text-center text-xs font-medium"
        >
          سامانه در حال نگهداری فنی است؛ اطلاعات ذخیره‌شده شما محفوظ است.
        </div>
      ) : null}

      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block lg:col-span-3">
          <nav className="sticky top-20 rounded-2xl bg-white border border-slate-200 p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 ${active ? 'text-amber-400' : 'text-slate-500'}`} />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span className="text-xs font-bold tabular-nums text-amber-500">{item.badge}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content */}
        <main className="lg:col-span-9 space-y-6">
          {/* Quick Horizontal Sub-Nav on mobile for extra tabs */}
          <div className="flex lg:hidden items-center gap-2 overflow-x-auto pb-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border ${
                  tab === item.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
              در حال بارگذاری اطلاعات پرونده...
            </div>
          ) : loadError ? (
            <div role="alert" className="rounded-2xl bg-red-50 border border-red-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-sm text-red-800 font-medium">{loadError}</div>
              <button
                type="button"
                onClick={refreshAll}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 shrink-0"
              >
                تلاش مجدد
              </button>
            </div>
          ) : null}

          {/* TAB 1: DASHBOARD */}
          {!loading && tab === 'dashboard' && driver ? (
            <div className="space-y-6">
              <div className="rounded-2xl bg-white border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500">وضعیت فعلی پرونده کرایه‌چی</div>
                  <div className="flex items-center gap-3">
                    <h1 className="text-xl font-extrabold text-slate-950">{driver.fullName}</h1>
                    <ReviewStatusLabel status={driver.reviewStatus} />
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    شماره موبایل: {driver.phone} {driver.cityName ? `· شهر: ${driver.cityName}` : ''}
                  </div>
                </div>

                {driver.reviewStatus === 'approved' ? (
                  <button
                    type="button"
                    onClick={() => setTab('card')}
                    className="px-5 py-3 min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm hover:bg-amber-400 transition-colors whitespace-nowrap"
                  >
                    مشاهده و دانلود کارت QR
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTab(!profileComplete ? 'profile' : 'payment')}
                    className="px-5 py-3 min-h-[44px] rounded-xl bg-slate-900 text-white font-semibold text-sm hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    ادامه تکمیل پرونده
                  </button>
                )}
              </div>

              {driver.adminNote &&
              (driver.reviewStatus === 'needs_correction' || driver.reviewStatus === 'rejected') ? (
                <div className="rounded-2xl bg-orange-50 border border-orange-200 p-5 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-orange-900">
                    <ShieldAlert className="w-5 h-5 shrink-0" />
                    <span>توضیح کارشناس دستیار تاکسی</span>
                  </div>
                  <p className="text-sm text-orange-900 leading-relaxed">{driver.adminNote}</p>
                  <button
                    type="button"
                    onClick={() => setTab('payment')}
                    className="text-xs font-bold text-orange-950 underline underline-offset-4"
                  >
                    اصلاح اطلاعات و ارسال مجدد
                  </button>
                </div>
              ) : null}

              {/* 4-Step Progress Checklist */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">۱. مشخصات فردی، شهر و خودرو</span>
                    {profileComplete ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <span className="text-xs font-medium text-amber-700">تکمیل‌نشده</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {profileComplete
                      ? `${driver.cityName} · ${driver.vehicle?.modelName} (${driver.vehicle?.plateNumber})`
                      : 'نام نمایشی کارت، شهر فعالیت و پلاک تاکسی را ثبت کنید.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('profile')}
                    className="text-xs font-bold text-slate-900 underline underline-offset-4"
                  >
                    {profileComplete ? 'ویرایش مشخصات' : 'تکمیل مشخصات'}
                  </button>
                </div>

                <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">۲. لینک پرداخت و کد QR بانکی</span>
                    {paymentComplete && qrComplete ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <span className="text-xs font-medium text-amber-700">تکمیل‌نشده</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {driver.paymentProfile
                      ? `دامنه: ${driver.paymentProfile.linkDomain || 'نامشخص'} · QR: ${
                          qrComplete ? 'کدگشایی و ثبت شد' : 'بارگذاری نشده'
                        }`
                      : 'لینک پرداخت HTTPS و تصویر QR بانکی خود را ثبت کنید.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('payment')}
                    className="text-xs font-bold text-slate-900 underline underline-offset-4"
                  >
                    مدیریت پرداخت و QR
                  </button>
                </div>
              </div>

              {/* Separate Technical Check vs Ownership Disclaimer Box */}
              <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-2">
                <div className="text-sm font-bold text-slate-900">شفافیت اعتبار فنی و مالکیت حساب</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-xs">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <div className="text-slate-500">وضعیت بررسی فنی QR و لینک:</div>
                    <TechnicalStatusLabel
                      status={driver.paymentProfile?.technicalCheckStatus || 'unchecked'}
                    />
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <div className="text-slate-500">وضعیت مالکیت حساب بانکی:</div>
                    <div className="font-semibold text-slate-800">
                      {driver.paymentProfile?.ownershipDisclaimerAccepted
                        ? 'اظهار شده توسط راننده (بررسی فنی اثبات مالکیت بانکی نیست)'
                        : 'اقرارنامه مالکیت هنوز تأیید نشده'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* TAB 2: PROFILE + VEHICLE + CITY */}
          {!loading && tab === 'profile' ? (
            <form
              onSubmit={handleProfileSave}
              className="rounded-2xl bg-white border border-slate-200 p-6 space-y-6"
            >
              <div>
                <h2 className="text-lg font-extrabold text-slate-950">اطلاعات شخصی، خودرو و شهر فعالیت</h2>
                <p className="text-xs text-slate-600 mt-1">
                  این اطلاعات روی کارت اختصاصی شما و در پرونده بررسی دستیار تاکسی نمایش داده می‌شود.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="drv-fullname" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    نام و نام خانوادگی
                  </label>
                  <input
                    id="drv-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="drv-cardtitle" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    عنوان نمایشی روی کارت QR
                  </label>
                  <input
                    id="drv-cardtitle"
                    type="text"
                    value={cardDisplayTitle}
                    onChange={(e) => setCardDisplayTitle(e.target.value)}
                    placeholder="مثال: تاکسی علیرضا کریمی"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="drv-national4" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ۴ رقم آخر کد ملی (اختیاری)
                  </label>
                  <input
                    id="drv-national4"
                    type="text"
                    maxLength={4}
                    dir="ltr"
                    value={nationalLast4}
                    onChange={(e) => setNationalLast4(normalizeDigits(e.target.value).replace(/\D/g, ''))}
                    placeholder="4321"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-right tabular-nums focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="drv-city" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    شهر محل فعالیت
                  </label>
                  <select
                    id="drv-city"
                    value={cityId}
                    onChange={(e) => setCityId(Number(e.target.value))}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm bg-white focus:border-amber-500 focus:outline-none"
                  >
                    {cities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.province})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="drv-zone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    محدوده یا خط فعالیت
                  </label>
                  <input
                    id="drv-zone"
                    type="text"
                    required
                    value={activityZone}
                    onChange={(e) => setActivityZone(e.target.value)}
                    placeholder="مثال: میدان انقلاب تا میدان ونک / گردشی سطح شهر"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">مشخصات خودرو</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="veh-type" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      نوع تاکسی / ناوگان
                    </label>
                    <select
                      id="veh-type"
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm bg-white focus:border-amber-500 focus:outline-none"
                    >
                      <option value="yellow_taxi">تاکسی زرد شهری</option>
                      <option value="green_taxi">تاکسی سبز</option>
                      <option value="line_taxi">تاکسی خطی</option>
                      <option value="van">ون تاکسی</option>
                      <option value="internet_taxi">تاکسی اینترنتی</option>
                      <option value="other">سایر</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="veh-model" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      مدل خودرو
                    </label>
                    <input
                      id="veh-model"
                      type="text"
                      required
                      value={modelName}
                      onChange={(e) => setModelName(e.target.value)}
                      placeholder="مثال: سمند سورن"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="veh-color" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      رنگ خودرو
                    </label>
                    <input
                      id="veh-color"
                      type="text"
                      required
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      placeholder="زرد"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Iranian Plate Builder */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                      پلاک انتظامی ایران
                    </span>
                    <div dir="ltr" className="flex items-center gap-1.5">
                      <input
                        aria-label="دو رقم اول پلاک"
                        type="text"
                        maxLength={2}
                        required
                        value={plateP1}
                        onChange={(e) => setPlateP1(normalizeDigits(e.target.value).replace(/\D/g, ''))}
                        placeholder="12"
                        className="w-14 h-11 text-center rounded-xl border border-slate-300 text-sm tabular-nums focus:border-amber-500 focus:outline-none"
                      />
                      <select
                        aria-label="حرف پلاک"
                        value={plateLetter}
                        onChange={(e) => setPlateLetter(e.target.value)}
                        className="w-16 h-11 text-center rounded-xl border border-slate-300 text-sm bg-white focus:border-amber-500 focus:outline-none"
                      >
                        {PERSIAN_PLATE_LETTERS.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label="سه رقم وسط پلاک"
                        type="text"
                        maxLength={3}
                        required
                        value={plateP2}
                        onChange={(e) => setPlateP2(normalizeDigits(e.target.value).replace(/\D/g, ''))}
                        placeholder="345"
                        className="w-20 h-11 text-center rounded-xl border border-slate-300 text-sm tabular-nums focus:border-amber-500 focus:outline-none"
                      />
                      <span className="text-xs font-semibold text-slate-500 px-1">ایران</span>
                      <input
                        aria-label="کد شهر پلاک"
                        type="text"
                        maxLength={2}
                        required
                        value={plateIran}
                        onChange={(e) => setPlateIran(normalizeDigits(e.target.value).replace(/\D/g, ''))}
                        placeholder="11"
                        className="w-14 h-11 text-center rounded-xl border border-slate-300 text-sm tabular-nums focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="veh-taxicode" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      کد تاکسیرانی (اختیاری)
                    </label>
                    <input
                      id="veh-taxicode"
                      type="text"
                      value={taxiCode}
                      onChange={(e) => setTaxiCode(e.target.value)}
                      placeholder="مثال: TX-1204"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm tabular-nums focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {profileMsg ? (
                <div
                  role={profileMsg.type === 'err' ? 'alert' : 'status'}
                  className={`text-xs font-medium rounded-xl px-4 py-3 border ${
                    profileMsg.type === 'err'
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  {profileMsg.text}
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="px-6 py-3 min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm hover:bg-amber-400 disabled:opacity-60 transition-colors"
                >
                  {profileSaving ? 'در حال ذخیره...' : 'ذخیره اطلاعات فردی و خودرو'}
                </button>
              </div>
            </form>
          ) : null}

          {/* TAB 3: PAYMENT LINK + QR UPLOAD + SUBMIT */}
          {!loading && tab === 'payment' ? (
            <div className="space-y-6">
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 leading-relaxed">
                <strong>تذکر امنیتی و بانکی:</strong> کرایه‌چی هیچ‌گاه رمز کارت، CVV2، رمز پویا یا اطلاعات ورود همراه‌بانک را دریافت نمی‌کند. صرفاً لینک پرداخت مستقیم و تصویر کد QR متعلق به حساب شخصی خود را ثبت نمایید.
              </div>

              <form
                onSubmit={handlePaymentSave}
                className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-6 space-y-4"
              >
                <h2 className="text-lg font-extrabold text-slate-950">۱. ثبت لینک پرداخت بانکی</h2>
                <div>
                  <label htmlFor="pay-link" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    نشانی لینک پرداخت مستقیم (با https://)
                  </label>
                  <input
                    id="pay-link"
                    type="url"
                    required
                    dir="ltr"
                    value={paymentLink}
                    onChange={(e) => setPaymentLink(e.target.value)}
                    placeholder="https://example.com/pay/your-code"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-left font-mono focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed cursor-pointer">
                  <input
                    type="checkbox"
                    checked={disclaimerAccepted}
                    onChange={(e) => setDisclaimerAccepted(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-amber-500"
                  />
                  <span>
                    اقرار می‌کنم که لینک پرداخت و تصویر QR متعلق به حساب بانکی قانونی خود من است و می‌دانم بررسی فنی سامانه کرایه‌چی به معنای اثبات یا تأیید مالکیت حساب بانکی نیست.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={paymentSaving}
                  className="px-5 py-2.5 min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors"
                >
                  {paymentSaving ? 'در حال بررسی فنی...' : 'ثبت و بررسی فنی لینک'}
                </button>
              </form>

              {/* QR Upload Card */}
              <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-950">۲. بارگذاری تصویر QR بانکی</h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      تصویر برش‌خورده QR یا اسکرین‌شات کامل صفحه پرداخت در اپلیکیشن بانکی (مانند بلوبانک) با فرمت PNG یا JPG تا ۵ مگابایت.
                    </p>
                  </div>
                  <TechnicalStatusLabel
                    status={driver?.paymentProfile?.technicalCheckStatus || 'unchecked'}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                  <div className="md:col-span-7 space-y-3">
                    <input
                      ref={fileInputRef}
                      id="qr-file-upload"
                      type="file"
                      accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                      disabled={qrUploading}
                      onChange={handleQrFileChange}
                      className="sr-only"
                    />
                    <label
                      htmlFor="qr-file-upload"
                      className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 transition-colors p-6 text-center ${
                        qrUploading ? 'opacity-60 cursor-wait' : 'cursor-pointer'
                      }`}
                    >
                      <Upload className="w-7 h-7 text-amber-600" />
                      <span className="text-sm font-bold text-slate-900">
                        {qrUploading ? 'در حال رمزگشایی و ذخیره امن...' : 'انتخاب تصویر QR یا اسکرین‌شات بانکی'}
                      </span>
                      <span className="text-xs text-slate-500">
                        PNG یا JPG واضح (پشتیبانی از اسکرین‌شات کامل موبایل · حداکثر {maxQrSizeKb} کیلوبایت)
                      </span>
                    </label>

                    {driver?.currentQr ? (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">نتیجه خوانش فنی QR:</span>
                          {driver.paymentProfile?.technicalCheckDetails?.linkMatchesQr === true ? (
                            <span className="text-[11px] font-semibold text-emerald-700">
                              همخوان با لینک پرداخت
                            </span>
                          ) : null}
                        </div>
                        <div className="text-slate-600">
                          محتوای استخراج‌شده (بدون تغییر):
                        </div>
                        <div
                          dir="ltr"
                          className="font-mono text-[11px] bg-white border border-slate-200 rounded-lg p-2 break-all text-slate-800"
                        >
                          {driver.currentQr.decodedPayload}
                        </div>
                      </div>
                    ) : null}

                    {(driver?.paymentProfile?.technicalCheckDetails?.linkWarnings?.length ||
                      driver?.paymentProfile?.technicalCheckDetails?.qrWarnings?.length) ? (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-1">
                        {driver.paymentProfile.technicalCheckDetails.linkWarnings.map((w) => (
                          <div key={w}>• {w}</div>
                        ))}
                        {driver.paymentProfile.technicalCheckDetails.qrWarnings.map((w) => (
                          <div key={w}>• {w}</div>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="md:col-span-5 flex flex-col items-center justify-center">
                    <div className="w-44 h-44 rounded-2xl border border-slate-200 bg-white p-3 flex items-center justify-center">
                      {qrObjectUrl ? (
                        <img
                          src={qrObjectUrl}
                          alt="تصویر QR بارگذاری‌شده راننده"
                          className="w-full h-full object-contain [image-rendering:pixelated]"
                        />
                      ) : (
                        <span className="text-xs text-slate-400 text-center">
                          {qrLoadState === 'loading'
                            ? 'در حال بارگذاری تصویر...'
                            : qrLoadState === 'error'
                              ? 'خطا در بارگذاری تصویر QR'
                              : 'هنوز تصویری بارگذاری نشده است'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {paymentMsg ? (
                <div
                  role={paymentMsg.type === 'err' ? 'alert' : 'status'}
                  className={`text-xs font-medium rounded-xl px-4 py-3 border ${
                    paymentMsg.type === 'err'
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  {paymentMsg.text}
                </div>
              ) : null}

              {/* Final Submit Action */}
              <div className="rounded-2xl bg-slate-900 text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-2 min-w-0">
                  <div className="text-sm font-bold">وضعیت تکمیل پرونده</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className={`flex items-center gap-1.5 ${profileComplete ? 'text-emerald-300' : 'text-slate-300'}`}>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>مشخصات و خودرو</span>
                    </div>
                    <div className={`flex items-center gap-1.5 ${paymentComplete ? 'text-emerald-300' : 'text-slate-300'}`}>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>لینک پرداخت و تأیید مالکیت</span>
                    </div>
                    <div className={`flex items-center gap-1.5 ${qrComplete ? 'text-emerald-300' : 'text-slate-300'}`}>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>QR شناسایی و تأییدشده</span>
                    </div>
                  </div>
                  <div className="text-xs text-slate-300">
                    {canSubmit
                      ? 'همه موارد تکمیل شده‌اند؛ می‌توانید پرونده را برای بررسی نهایی ارسال کنید.'
                      : 'برای فعال شدن دکمه ارسال، موارد تکمیل‌نشده را انجام دهید.'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!canSubmit || submittingReview}
                  onClick={handleSubmitReview}
                  className="px-6 py-3 min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm hover:bg-amber-400 disabled:opacity-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>{submittingReview ? 'در حال ارسال...' : 'ارسال نهایی برای بررسی'}</span>
                </button>
              </div>
            </div>
          ) : null}

          {/* TAB 4: CUSTOM QR CARD STUDIO & DOWNLOADS */}
          {!loading && tab === 'card' && driver ? (
            <div className="space-y-6">
              <div className="rounded-2xl bg-white border border-slate-200 p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-6 space-y-5">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-950">استودیوی کارت اختصاصی راننده</h2>
                    <p className="text-xs text-slate-600 mt-1">
                      کارت پرداخت با حفظ کامل مقصد کد QR اصلی شما در ۴ نسخه آماده دانلود می‌شود.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <span className="block text-xs font-semibold text-slate-700">قالب رنگی کارت</span>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setCardTheme('navy_gold');
                          setCardSuccess(null);
                        }}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold ${
                          cardTheme === 'navy_gold' ? 'bg-slate-900 text-white' : 'text-slate-600'
                        }`}
                      >
                        سرمه‌ای و زرد تاکسی
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCardTheme('light_contrast');
                          setCardSuccess(null);
                        }}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold ${
                          cardTheme === 'light_contrast'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600'
                        }`}
                      >
                        روشن پرتضاد چاپی
                      </button>
                    </div>
                  </div>

                  {!paymentQrPayload ? (
                    <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                      لینک پرداخت با محتوای QR ثبت‌شده مطابقت ندارد. برای جلوگیری از ساخت کارت با مقصد اشتباه، دانلود تا اصلاح و تأیید تطابق غیرفعال است.
                    </div>
                  ) : (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                      مقصد QR با لینک پرداخت ثبت‌شده مطابقت دارد؛ کارت اختصاصی کرایه‌چی از همین لینک ساخته می‌شود.
                    </div>
                  )}

                  {driver.reviewStatus !== 'approved' ? (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 leading-relaxed">
                      پرونده شما هنوز توسط کارشناس دستیار تاکسی تأیید نشده است (وضعیت فعلی:{' '}
                      <strong>
                        {driver.reviewStatus === 'pending'
                          ? 'در انتظار بررسی'
                          : driver.reviewStatus === 'needs_correction'
                            ? 'نیاز به اصلاح'
                            : driver.reviewStatus === 'rejected'
                              ? 'رد شده'
                              : 'پیش‌نویس'}
                      </strong>
                      ). بلافاصله پس از تأیید، دکمه‌های دانلود فایل PDF و PNG نهایی فعال می‌شوند.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <button
                        type="button"
                        data-testid="download-pdf-a6-btn"
                        disabled={Boolean(downloadingVariant) || !paymentQrPayload}
                        aria-busy={downloadingVariant === 'a6_print'}
                        onClick={() => handleCardDownload('a6_print')}
                        className="px-4 py-3 min-h-[44px] rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 disabled:opacity-60 disabled:cursor-wait flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                      >
                        <FileText className="w-4 h-4 shrink-0 text-amber-400" />
                        <span>
                          {downloadingVariant === 'a6_print'
                            ? 'در حال ساخت PDF...'
                            : 'دانلود PDF چاپی (A6)'}
                        </span>
                      </button>
                      <button
                        type="button"
                        data-testid="download-pdf-a5-btn"
                        disabled={Boolean(downloadingVariant) || !paymentQrPayload}
                        aria-busy={downloadingVariant === 'a5_print_sheet'}
                        onClick={() => handleCardDownload('a5_print_sheet')}
                        className="px-4 py-3 min-h-[44px] rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-xs hover:bg-slate-50 disabled:opacity-60 disabled:cursor-wait flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                      >
                        <Printer className="w-4 h-4 shrink-0" />
                        <span>
                          {downloadingVariant === 'a5_print_sheet'
                            ? 'در حال ساخت PDF...'
                            : 'دانلود PDF برگه چاپ (A5)'}
                        </span>
                      </button>
                      <button
                        type="button"
                        data-testid="download-png-hd-btn"
                        disabled={Boolean(downloadingVariant) || !paymentQrPayload}
                        aria-busy={downloadingVariant === 'high_res_png'}
                        onClick={() => handleCardDownload('high_res_png')}
                        className="px-4 py-3 min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 disabled:opacity-60 disabled:cursor-wait flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>
                          {downloadingVariant === 'high_res_png'
                            ? 'در حال ساخت PNG...'
                            : 'دانلود PNG وضوح بالا'}
                        </span>
                      </button>
                      <button
                        type="button"
                        data-testid="download-png-mobile-btn"
                        disabled={Boolean(downloadingVariant) || !paymentQrPayload}
                        aria-busy={downloadingVariant === 'mobile_card'}
                        onClick={() => handleCardDownload('mobile_card')}
                        className="px-4 py-3 min-h-[44px] rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold text-xs hover:bg-slate-50 disabled:opacity-60 disabled:cursor-wait flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>
                          {downloadingVariant === 'mobile_card'
                            ? 'در حال ساخت PNG...'
                            : 'نسخه موبایل (۱۰۸۰×۱۹۲۰)'}
                        </span>
                      </button>
                    </div>
                  )}

                  {cardSuccess ? (
                    <div role="status" className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                      {cardSuccess}
                    </div>
                  ) : null}

                  {cardError ? (
                    <div role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                      {cardError}
                    </div>
                  ) : null}

                  {/* Built-in Print Guide */}
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs text-slate-700">
                    <div className="font-bold text-slate-900">راهنمای سریع چاپ و نصب</div>
                    <ul className="list-disc pr-4 space-y-1">
                      <li>روی کاغذ گلاسه ۲۵۰ گرم چاپ و با روکش مات لمینت کنید.</li>
                      <li>پس از چاپ حتماً یک بار با دوربین گوشی خودتان کارت را تست اسکن بگیرید.</li>
                    </ul>
                  </div>
                </div>

                <div className="lg:col-span-6 flex justify-center">
                  <QrCardPreview
                    driverTitle={driver.cardDisplayTitle || driver.fullName}
                    subtitle={cardSubtitle}
                    plateNumber={driver.vehicle?.plateNumber}
                    theme={cardTheme}
                    samplePayload={paymentQrPayload || ''}
                  />
                </div>
              </div>
            </div>
          ) : null}

          {/* TAB 5: HISTORY */}
          {!loading && tab === 'history' ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
              <h2 className="text-lg font-extrabold text-slate-950">تاریخچه درخواست‌ها و بررسی‌ها</h2>
              {history.length === 0 ? (
                <div className="text-sm text-slate-500 py-8 text-center">
                  هنوز هیچ ارسال یا بررسی روی پرونده شما ثبت نشده است.
                </div>
              ) : (
                <div className="space-y-3">
                  {history.map((h) => (
                    <div
                      key={h.id}
                      className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-slate-900">
                          {h.action === 'DRIVER_SUBMIT_REVIEW'
                            ? 'ارسال پرونده توسط راننده'
                            : h.action === 'ADMIN_APPROVE_DRIVER'
                              ? 'تأیید پرونده توسط کارشناس'
                              : h.action === 'ADMIN_REQUEST_CORRECTION'
                                ? 'درخواست اصلاح اطلاعات'
                                : h.action === 'ADMIN_REJECT_DRIVER'
                                  ? 'رد پرونده توسط کارشناس'
                                  : h.action}
                        </div>
                        {h.note ? <p className="text-xs text-slate-600">{h.note}</p> : null}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums shrink-0">
                        {formatDateFa(h.createdAt)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* TAB 6: NOTIFICATIONS */}
          {!loading && tab === 'notifications' ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
              <h2 className="text-lg font-extrabold text-slate-950">اعلان‌های سامانه</h2>
              {notifications.length === 0 ? (
                <div className="text-sm text-slate-500 py-8 text-center">اعلانی وجود ندارد.</div>
              ) : (
                <div className="space-y-3">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        n.isRead ? 'bg-white border-slate-200' : 'bg-amber-50/70 border-amber-200'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-slate-900">{n.title}</div>
                        <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {formatDateFa(n.createdAt)}
                        </div>
                      </div>
                      {!n.isRead ? (
                        <button
                          type="button"
                          onClick={() => handleMarkNotifRead(n.id)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                        >
                          خوانده شد
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* TAB 7: SUPPORT TICKETS */}
          {!loading && tab === 'support' ? (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateTicket}
                className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4"
              >
                <h2 className="text-lg font-extrabold text-slate-950">ثبت تیکت پشتیبانی جدید</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="tkt-subject" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      موضوع
                    </label>
                    <input
                      id="tkt-subject"
                      type="text"
                      required
                      value={ticketSubject}
                      onChange={(e) => setTicketSubject(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                      placeholder="مثال: مشکل در آپلود تصویر QR"
                    />
                  </div>
                  <div>
                    <label htmlFor="tkt-cat" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      دسته‌بندی
                    </label>
                    <select
                      id="tkt-cat"
                      value={ticketCategory}
                      onChange={(e) => setTicketCategory(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm bg-white focus:border-amber-500 focus:outline-none"
                    >
                      <option value="general">سوال عمومی</option>
                      <option value="qr">کد QR و لینک پرداخت</option>
                      <option value="print">چاپ و فایل کارت</option>
                      <option value="profile">اطلاعات خودرو و پلاک</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="tkt-msg" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    شرح درخواست
                  </label>
                  <textarea
                    id="tkt-msg"
                    rows={3}
                    required
                    value={ticketBody}
                    onChange={(e) => setTicketBody(e.target.value)}
                    className="w-full p-3.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                    placeholder="توضیحات خود را بنویسید..."
                  />
                </div>
                {ticketMsg ? (
                  <div
                    className={`text-xs font-medium rounded-xl px-3.5 py-2.5 border ${
                      ticketMsg.type === 'err'
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    {ticketMsg.text}
                  </div>
                ) : null}
                <button
                  type="submit"
                  className="px-5 py-2.5 min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                >
                  ارسال تیکت
                </button>
              </form>

              <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
                <h3 className="text-base font-bold text-slate-950">تیکت‌های ثبت‌شده</h3>
                {tickets.length === 0 ? (
                  <p className="text-sm text-slate-500">تیکتی ثبت نکرده‌اید.</p>
                ) : (
                  <div className="space-y-3">
                    {tickets.map((t) => (
                      <div key={t.id} className="rounded-xl border border-slate-200 p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900">{t.subject}</span>
                          <TicketStatusLabel status={t.status} />
                        </div>
                        <p className="text-xs text-slate-600">{t.message}</p>
                        {t.adminReply ? (
                          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-800">
                            <span className="font-bold">پاسخ پشتیبانی: </span>
                            {t.adminReply}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {/* TAB 8: ACCOUNT SETTINGS */}
          {!loading && tab === 'settings' ? (
            <form
              onSubmit={handleChangePassword}
              className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4 max-w-lg"
            >
              <div className="flex items-center gap-2">
                <User className="w-5 h-5 text-slate-700" />
                <h2 className="text-lg font-extrabold text-slate-950">تنظیمات حساب و تغییر رمز عبور</h2>
              </div>
              <div className="text-xs text-slate-500 tabular-nums">شماره موبایل حساب: {user.phone}</div>

              <div>
                <label htmlFor="cur-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  رمز عبور فعلی
                </label>
                <input
                  id="cur-pw"
                  type="password"
                  required
                  dir="ltr"
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-right"
                />
              </div>

              <div>
                <label htmlFor="new-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  رمز عبور جدید
                </label>
                <input
                  id="new-pw"
                  type="password"
                  required
                  dir="ltr"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-right"
                />
              </div>

              {pwMsg ? (
                <div
                  className={`text-xs font-medium rounded-xl px-3.5 py-2.5 border ${
                    pwMsg.type === 'err'
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  {pwMsg.text}
                </div>
              ) : null}

              <button
                type="submit"
                className="px-5 py-2.5 min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
              >
                به‌روزرسانی رمز عبور
              </button>
            </form>
          ) : null}
        </main>
      </div>

      {/* Mobile Bottom Thumb Navigation (<= 15% height, 44px+ hitboxes) */}
      <nav
        aria-label="ناوبری پایین پنل راننده"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 min-h-16 pb-[env(safe-area-inset-bottom)]"
      >
        {[
          { id: 'dashboard' as DriverTab, label: 'داشبورد', icon: LayoutDashboard },
          { id: 'profile' as DriverTab, label: 'خودرو', icon: Car },
          { id: 'payment' as DriverTab, label: 'پرداخت/QR', icon: CreditCard },
          { id: 'card' as DriverTab, label: 'کارت من', icon: QrCode },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 min-h-16 px-1 ${
                active ? 'text-amber-600 font-bold' : 'text-slate-600'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px]">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
