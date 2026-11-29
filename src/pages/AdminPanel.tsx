import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Search,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react';
import type { AppRoute } from '../components/Layout';
import { ReviewStatusLabel, TechnicalStatusLabel, TicketStatusLabel } from '../components/StatusBadge';
import type {
  AdminRoleItem,
  AdminStats,
  AdminUserItem,
  AuditLogItem,
  AuthSessionResponse,
  City,
  DriverHistoryEntry,
  DriverRecord,
  ModeratorPerformanceRow,
  SupportTicketItem,
  SystemSettingsMap,
  TicketStatus,
  UserSummary,
} from '../lib/types';
import { isValidIranMobile, normalizeIranMobile, validatePasswordStrength } from '../lib/validation';
import { ApiError, apiFetch, fetchProtectedImageObjectUrl, setAuthToken } from '../utils/api';

type AdminTab =
  | 'dashboard'
  | 'drivers'
  | 'cities'
  | 'admins'
  | 'reports'
  | 'audit'
  | 'tickets'
  | 'settings';

interface AdminPanelProps {
  user: UserSummary | null;
  adminUser: AdminUserItem | null;
  bootstrapStatus: {
    hasAdmin: boolean;
    isSandboxMode: boolean;
    databaseConfigured: boolean;
    envBootstrapPasscodeSet: boolean;
  };
  onRefreshBootstrap: () => Promise<void>;
  onRefreshPublicData?: () => Promise<void>;
  onAuthenticated: (session: AuthSessionResponse) => void;
  onNavigate: (route: AppRoute) => void;
  onLogout: () => void;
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

export function AdminPanel({
  user,
  adminUser,
  bootstrapStatus,
  onRefreshBootstrap,
  onRefreshPublicData,
  onAuthenticated,
  onNavigate,
  onLogout,
}: AdminPanelProps) {
  // First-run / Admin Login state
  const [claimName, setClaimName] = useState('');
  const [claimPhone, setClaimPhone] = useState('');
  const [claimPw, setClaimPw] = useState('');
  const [claimPasscode, setClaimPasscode] = useState('');
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [loginPhone, setLoginPhone] = useState('');
  const [loginPw, setLoginPw] = useState('');

  // Console state
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [driversList, setDriversList] = useState<DriverRecord[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [roles, setRoles] = useState<AdminRoleItem[]>([]);
  const [adminUsersList, setAdminUsersList] = useState<AdminUserItem[]>([]);
  const [reports, setReports] = useState<ModeratorPerformanceRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [settings, setSettings] = useState<SystemSettingsMap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Filters
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected Driver Inspection Drawer
  const [selectedDriver, setSelectedDriver] = useState<DriverRecord | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<DriverHistoryEntry[]>([]);
  const [selectedQrUrl, setSelectedQrUrl] = useState<string | null>(null);
  const [selectedQrState, setSelectedQrState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewMsg, setReviewMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);

  // City form
  const [newCityName, setNewCityName] = useState('');
  const [newCityProvince, setNewCityProvince] = useState('');
  const [newCitySlug, setNewCitySlug] = useState('');
  const [cityMsg, setCityMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Sub-admin form
  const [newAdmName, setNewAdmName] = useState('');
  const [newAdmPhone, setNewAdmPhone] = useState('');
  const [newAdmPw, setNewAdmPw] = useState('');
  const [newAdmRoleId, setNewAdmRoleId] = useState<number>(2);
  const [admMsg, setAdmMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Ticket reply
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyStatus, setReplyStatus] = useState<TicketStatus>('answered');
  const [ticketBusyId, setTicketBusyId] = useState<string | null>(null);
  const [ticketMsg, setTicketMsg] = useState<string | null>(null);

  // Settings feedback
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [settingsSaving, setSettingsSaving] = useState(false);

  const hasPermission = useCallback(
    (perm: string) => Boolean(adminUser?.permissions?.includes(perm as never)),
    [adminUser]
  );

  const loadDrivers = useCallback(async () => {
    if (!adminUser || !hasPermission('review_drivers')) return;
    try {
      const params = new URLSearchParams();
      if (cityFilter !== 'all') params.set('cityId', cityFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      const dRes = await apiFetch<{ drivers: DriverRecord[] }>(
        `/api/admin/drivers?${params.toString()}`
      );
      setDriversList(dRes.drivers);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setLoadError(err instanceof Error ? err.message : 'خطا در بارگذاری فهرست رانندگان.');
    }
  }, [adminUser, hasPermission, cityFilter, statusFilter, searchQuery, onLogout]);

  const loadConsoleData = useCallback(async () => {
    if (!adminUser) return;
    setLoadError(null);
    try {
      const [statsRes, citiesRes] = await Promise.all([
        apiFetch<{ stats: AdminStats }>('/api/admin/stats'),
        apiFetch<{ cities: City[] }>('/api/admin/cities'),
      ]);
      setStats(statsRes.stats);
      setCities(citiesRes.cities);

      if (hasPermission('manage_admins')) {
        const [rRes, uRes] = await Promise.all([
          apiFetch<{ roles: AdminRoleItem[] }>('/api/admin/roles'),
          apiFetch<{ adminUsers: AdminUserItem[] }>('/api/admin/users'),
        ]);
        setRoles(rRes.roles);
        setAdminUsersList(uRes.adminUsers);
        if (rRes.roles.length > 0) {
          setNewAdmRoleId((prev) =>
            rRes.roles.some((r) => r.id === prev) ? prev : (rRes.roles[1]?.id ?? rRes.roles[0].id)
          );
        }
      }

      if (hasPermission('view_audit')) {
        const [repRes, logRes] = await Promise.all([
          apiFetch<{ report: ModeratorPerformanceRow[] }>('/api/admin/reports/moderators'),
          apiFetch<{ logs: AuditLogItem[] }>('/api/admin/audit-logs'),
        ]);
        setReports(repRes.report);
        setAuditLogs(logRes.logs);
      }

      if (hasPermission('manage_tickets')) {
        const tRes = await apiFetch<{ tickets: SupportTicketItem[] }>('/api/admin/tickets');
        setTickets(tRes.tickets);
      }

      if (hasPermission('manage_settings')) {
        const sRes = await apiFetch<{ settings: SystemSettingsMap }>('/api/public/settings');
        setSettings(sRes.settings);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setLoadError(err instanceof Error ? err.message : 'خطا در بارگذاری اطلاعات پنل مدیریت.');
    }
  }, [adminUser, hasPermission, onLogout]);

  useEffect(() => {
    loadConsoleData();
  }, [loadConsoleData]);

  useEffect(() => {
    loadDrivers();
  }, [loadDrivers]);

  useEffect(() => {
    const assetId = selectedDriver?.currentQr?.id;
    if (!assetId) {
      setSelectedQrUrl(null);
      setSelectedQrState('idle');
      return;
    }
    let cancelled = false;
    let urlRef: string | null = null;
    setSelectedQrUrl(null);
    setSelectedQrState('loading');
    fetchProtectedImageObjectUrl(`/api/assets/qr/${assetId}`)
      .then((u) => {
        if (cancelled) {
          URL.revokeObjectURL(u);
          return;
        }
        urlRef = u;
        setSelectedQrUrl(u);
        setSelectedQrState('ready');
      })
      .catch(() => {
        if (!cancelled) {
          setSelectedQrUrl(null);
          setSelectedQrState('error');
        }
      });
    return () => {
      cancelled = true;
      if (urlRef) URL.revokeObjectURL(urlRef);
    };
  }, [selectedDriver?.currentQr?.id]);

  useEffect(() => {
    if (!selectedDriver) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedDriver(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDriver]);

  const handleBootstrapAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    const phone = normalizeIranMobile(claimPhone);
    if (claimName.trim().length < 3 || !isValidIranMobile(phone)) {
      setAuthErr('نام کامل و شماره موبایل معتبر مدیر را وارد کنید.');
      return;
    }
    const pw = validatePasswordStrength(claimPw);
    if (!pw.valid) {
      setAuthErr(pw.error || 'رمز عبور معتبر نیست.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await apiFetch<AuthSessionResponse>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify({
          fullName: claimName.trim(),
          phone,
          password: claimPw,
          passcode: claimPasscode.trim(),
        }),
      });
      if (res.token) setAuthToken(res.token);
      await onRefreshBootstrap();
      onAuthenticated(res);
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'راه‌اندازی مدیر ناموفق بود.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleAdminLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    const phone = normalizeIranMobile(loginPhone);
    if (!isValidIranMobile(phone) || !loginPw) {
      setAuthErr('شماره موبایل و رمز عبور را وارد کنید.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await apiFetch<AuthSessionResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone, password: loginPw }),
      });
      if (res.user.role !== 'admin') {
        setAuthErr('این حساب کاربری مجوز دسترسی به پنل دستیار تاکسی ندارد.');
        setAuthSubmitting(false);
        return;
      }
      if (res.token) setAuthToken(res.token);
      onAuthenticated(res);
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'ورود ناموفق بود.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const openDriverDetail = async (driverId: string) => {
    setReviewNote('');
    setReviewMsg(null);
    setActionError(null);
    try {
      const res = await apiFetch<{ driver: DriverRecord; history: DriverHistoryEntry[] }>(
        `/api/admin/drivers/${driverId}`
      );
      setSelectedDriver(res.driver);
      setSelectedHistory(res.history);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setActionError(err instanceof Error ? err.message : 'دریافت جزئیات پرونده راننده ناموفق بود.');
    }
  };

  const handleReviewDecision = async (decision: 'approved' | 'needs_correction' | 'rejected') => {
    if (!selectedDriver) return;
    setReviewMsg(null);
    setReviewBusy(true);
    try {
      const res = await apiFetch<{ driver: DriverRecord; message: string }>(
        `/api/admin/drivers/${selectedDriver.id}/review`,
        {
          method: 'POST',
          body: JSON.stringify({ decision, note: reviewNote.trim() }),
        }
      );
      setSelectedDriver(res.driver);
      setReviewMsg({ type: 'ok', text: res.message });
      await Promise.all([loadConsoleData(), loadDrivers()]);
      const dRes = await apiFetch<{ driver: DriverRecord; history: DriverHistoryEntry[] }>(
        `/api/admin/drivers/${selectedDriver.id}`
      );
      setSelectedHistory(dRes.history);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setReviewMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'ثبت بررسی ناموفق بود.',
      });
    } finally {
      setReviewBusy(false);
    }
  };

  const handleAddCity = async (e: FormEvent) => {
    e.preventDefault();
    setCityMsg(null);
    setActionError(null);
    try {
      await apiFetch('/api/admin/cities', {
        method: 'POST',
        body: JSON.stringify({
          name: newCityName.trim(),
          province: newCityProvince.trim(),
          slug: newCitySlug.trim().toLowerCase(),
        }),
      });
      setNewCityName('');
      setNewCityProvince('');
      setNewCitySlug('');
      setCityMsg({ type: 'ok', text: 'شهر جدید با موفقیت اضافه شد.' });
      await loadConsoleData();
      await onRefreshPublicData?.();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setCityMsg({ type: 'err', text: err instanceof Error ? err.message : 'خطا در افزودن شهر.' });
    }
  };

  const handleToggleCity = async (city: City) => {
    setActionError(null);
    try {
      await apiFetch(`/api/admin/cities/${city.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !city.isActive }),
      });
      await loadConsoleData();
      await onRefreshPublicData?.();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setActionError(err instanceof Error ? err.message : 'تغییر وضعیت شهر ناموفق بود.');
    }
  };

  const handleCreateAdminUser = async (e: FormEvent) => {
    e.preventDefault();
    setAdmMsg(null);
    setActionError(null);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: newAdmName.trim(),
          phone: normalizeIranMobile(newAdmPhone),
          password: newAdmPw,
          roleId: newAdmRoleId,
        }),
      });
      setNewAdmName('');
      setNewAdmPhone('');
      setNewAdmPw('');
      setAdmMsg({ type: 'ok', text: 'کاربر مدیریتی با موفقیت ایجاد شد.' });
      await loadConsoleData();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setAdmMsg({ type: 'err', text: err instanceof Error ? err.message : 'خطا در ایجاد کاربر مدیریتی.' });
    }
  };

  const handleToggleAdmin = async (adm: AdminUserItem) => {
    setActionError(null);
    try {
      await apiFetch(`/api/admin/users/${adm.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !adm.isActive }),
      });
      await loadConsoleData();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setActionError(err instanceof Error ? err.message : 'تغییر وضعیت مدیر ناموفق بود.');
    }
  };

  const handleReplyTicket = async (ticketId: string) => {
    setTicketMsg(null);
    setActionError(null);
    if (replyText.trim().length < 3) {
      setTicketMsg('لطفاً پاسخ معتبر (حداقل ۳ کاراکتر) وارد کنید.');
      return;
    }
    setTicketBusyId(ticketId);
    try {
      await apiFetch(`/api/admin/tickets/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: replyStatus, adminReply: replyText.trim() }),
      });
      setReplyTargetId(null);
      setReplyText('');
      await loadConsoleData();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setTicketMsg(err instanceof Error ? err.message : 'ثبت پاسخ تیکت ناموفق بود.');
    } finally {
      setTicketBusyId(null);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSettingsSavedMsg(null);
    setSettingsSaving(true);
    try {
      const res = await apiFetch<{ settings: SystemSettingsMap; message: string }>(
        '/api/admin/settings',
        {
          method: 'PUT',
          body: JSON.stringify(settings),
        }
      );
      setSettings(res.settings);
      setSettingsSavedMsg({ type: 'ok', text: res.message });
      await onRefreshPublicData?.();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setSettingsSavedMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'ذخیره تنظیمات ناموفق بود.',
      });
    } finally {
      setSettingsSaving(false);
    }
  };

  // --- First-Run Admin Claim / Login Gate ---
  if (!bootstrapStatus.hasAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 space-y-6">
          <div className="space-y-2 text-center">
            <div className="text-xs font-bold text-amber-700">راه‌اندازی اولیه سامانه</div>
            <h1 className="text-2xl font-extrabold text-slate-950">ایجاد مدیر کل «دستیار تاکسی»</h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              هنوز هیچ حساب مدیریتی در سامانه ثبت نشده است. نخستین حساب مدیر کل را تعریف کنید؛ این فرم پس از ثبت، به‌صورت خودکار قفل خواهد شد.
            </p>
          </div>

          <form onSubmit={handleBootstrapAdmin} className="space-y-4">
            <div>
              <label htmlFor="claim-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                نام و نام خانوادگی مدیر
              </label>
              <input
                id="claim-name"
                type="text"
                required
                value={claimName}
                onChange={(e) => setClaimName(e.target.value)}
                placeholder="مثال: مدیر کل کرایهیار"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label htmlFor="claim-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                شماره موبایل مدیر
              </label>
              <input
                id="claim-phone"
                type="tel"
                required
                dir="ltr"
                value={claimPhone}
                onChange={(e) => setClaimPhone(e.target.value)}
                placeholder="09121112233"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-right tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="claim-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">
                رمز عبور مدیر (حداقل ۸ کاراکتر ترکیبی)
              </label>
              <input
                id="claim-pw"
                type="password"
                required
                dir="ltr"
                value={claimPw}
                onChange={(e) => setClaimPw(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-right"
              />
            </div>

            {bootstrapStatus.envBootstrapPasscodeSet ? (
              <div>
                <label htmlFor="claim-code" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  کد مجوز راه‌اندازی (ADMIN_BOOTSTRAP_PASSCODE)
                </label>
                <input
                  id="claim-code"
                  type="password"
                  required
                  dir="ltr"
                  value={claimPasscode}
                  onChange={(e) => setClaimPasscode(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-right"
                />
              </div>
            ) : (
              <div role="alert" className="text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                برای ساخت مدیر، ابتدا متغیر ADMIN_BOOTSTRAP_PASSCODE را روی سرور تنظیم و سرور را دوباره اجرا کنید.
              </div>
            )}

            {authErr ? (
              <div role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                {authErr}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={authSubmitting || !bootstrapStatus.envBootstrapPasscodeSet}
              className="w-full h-12 rounded-xl bg-slate-900 text-white font-bold text-sm hover:bg-slate-800 disabled:opacity-60"
            >
              {authSubmitting ? 'در حال ثبت...' : 'ایجاد مدیر کل و ورود به دستیار تاکسی'}
            </button>
          </form>

          <div className="text-center">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="text-xs text-slate-500 hover:text-slate-900 underline underline-offset-4"
            >
              بازگشت به صفحه اصلی کرایهیار
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user || user.role !== 'admin' || !adminUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5 text-center">
            <div className="text-xs font-bold text-amber-700">پنل مدیریت سامانه کرایهیار</div>
            <h1 className="text-2xl font-extrabold text-slate-950">ورود به دستیار تاکسی</h1>
          </div>

          {user && user.role !== 'admin' ? (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 space-y-2">
              <p>شما هم‌اکنون با حساب راننده وارد شده‌اید. برای ورود به پنل مدیریت ابتدا خارج شوید.</p>
              <button
                type="button"
                onClick={() => {
                  setAuthToken(null);
                  onLogout();
                }}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
              >
                خروج از حساب راننده
              </button>
            </div>
          ) : (
            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <label htmlFor="adm-login-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  شماره موبایل مدیر
                </label>
                <input
                  id="adm-login-phone"
                  type="tel"
                  required
                  dir="ltr"
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-right tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="adm-login-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  رمز عبور
                </label>
                <input
                  id="adm-login-pw"
                  type="password"
                  required
                  dir="ltr"
                  value={loginPw}
                  onChange={(e) => setLoginPw(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-right"
                />
              </div>
              {authErr ? (
                <div role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  {authErr}
                </div>
              ) : null}
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full h-12 rounded-xl bg-slate-900 text-white font-bold text-sm hover:bg-slate-800"
              >
                {authSubmitting ? 'در حال بررسی...' : 'ورود به دستیار تاکسی'}
              </button>
            </form>
          )}

          <div className="text-center">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="text-xs text-slate-500 hover:text-slate-900 underline underline-offset-4"
            >
              بازگشت به صفحه اصلی
            </button>
          </div>
        </div>
      </div>
    );
  }

  const menuItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard; perm?: string }> = [
    { id: 'dashboard', label: 'داشبورد مدیریتی', icon: LayoutDashboard },
    { id: 'drivers', label: 'بررسی و مدیریت رانندگان', icon: Users, perm: 'review_drivers' },
    { id: 'cities', label: 'مدیریت شهرها', icon: Building2, perm: 'manage_cities' },
    { id: 'admins', label: 'کاربران و نقش‌ها', icon: Shield, perm: 'manage_admins' },
    { id: 'reports', label: 'گزارش عملکرد مدیران', icon: BarChart3, perm: 'view_audit' },
    { id: 'audit', label: 'تاریخچه تغییرات (Audit)', icon: Activity, perm: 'view_audit' },
    { id: 'tickets', label: 'مدیریت تیکت‌ها', icon: LifeBuoy, perm: 'manage_tickets' },
    { id: 'settings', label: 'تنظیمات عمومی', icon: Settings, perm: 'manage_settings' },
  ];

  const visibleMenu = menuItems.filter((m) => !m.perm || hasPermission(m.perm));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Admin Top Header */}
      <header className="sticky top-0 z-30 bg-slate-950 text-white border-b border-slate-800 h-14 px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="text-base sm:text-lg font-extrabold text-amber-400 whitespace-nowrap"
          >
            دستیار تاکسی
          </button>
          <span className="text-slate-600 hidden sm:inline">|</span>
          <span className="text-xs text-slate-300 truncate">
            {adminUser.fullName} ({adminUser.roleTitleFa})
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setAuthToken(null);
              onLogout();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
        </div>
      </header>

      {bootstrapStatus.isSandboxMode ? (
        <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2 text-xs text-amber-950">
          حالت پیش‌نمایش فعال است (متغیر <code className="font-mono">DATABASE_URL</code> برای اتصال به Neon PostgreSQL هنوز تنظیم نشده است). داده‌های نمونه با برچسب [آزمایشی] جدا از دیتابیس واقعی نگهداری می‌شوند.
        </div>
      ) : null}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-3">
          <nav className="rounded-2xl bg-white border border-slate-200 p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {visibleMenu.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                    active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-400' : 'text-slate-500'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="lg:col-span-9 space-y-6">
          {loadError ? (
            <div
              role="alert"
              className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-800 flex flex-wrap items-center justify-between gap-3"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => {
                  loadConsoleData();
                  loadDrivers();
                }}
                className="px-3 py-1.5 rounded-lg bg-red-700 text-white font-semibold hover:bg-red-800"
              >
                تلاش مجدد
              </button>
            </div>
          ) : null}

          {actionError ? (
            <div
              role="alert"
              className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-800 flex items-center justify-between gap-3"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="text-red-700 font-bold hover:underline"
              >
                بستن
              </button>
            </div>
          ) : null}

          {/* DASHBOARD */}
          {tab === 'dashboard' && !stats && !loadError ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
              در حال بارگذاری آمار داشبورد...
            </div>
          ) : null}
          {tab === 'dashboard' && stats ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'کل رانندگان', value: stats.totalDrivers },
                  { label: 'رانندگان فعال (تأییدشده)', value: stats.activeDrivers },
                  { label: 'در انتظار بررسی', value: stats.pendingReview },
                  { label: 'درخواست‌های جدید (پیش‌نویس)', value: stats.newRequests },
                  { label: 'نیاز به اصلاح', value: stats.needsCorrection },
                  { label: 'تأییدشده', value: stats.approvedDrivers },
                  { label: 'ردشده', value: stats.rejectedDrivers },
                  { label: 'تیکت‌های باز', value: stats.openTickets },
                ].map((k) => (
                  <div key={k.label} className="rounded-2xl bg-white border border-slate-200 p-5 space-y-1">
                    <div className="text-xs text-slate-500">{k.label}</div>
                    <div className="text-2xl font-extrabold text-slate-950 tabular-nums">{k.value}</div>
                  </div>
                ))}
              </div>

              {hasPermission('review_drivers') ? (
                <div className="rounded-2xl bg-white border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-950">صف بررسی پرونده‌های جدید</h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      هم‌اکنون {stats.pendingReview} درخواست در انتظار بررسی کارشناس است.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('pending');
                      setTab('drivers');
                    }}
                    className="px-5 py-2.5 min-h-[42px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 whitespace-nowrap"
                  >
                    مشاهده صف در انتظار بررسی
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* DRIVERS QUEUE */}
          {tab === 'drivers' ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-white border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2 relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="جست‌وجوی نام، موبایل یا پلاک..."
                    className="w-full h-10 pr-9 pl-3 rounded-xl border border-slate-300 text-xs focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <select
                  aria-label="فیلتر بر اساس شهر"
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="all">همه شهرها</option>
                  {cities.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="فیلتر بر اساس وضعیت"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="all">همه وضعیت‌ها</option>
                  <option value="pending">در انتظار بررسی</option>
                  <option value="needs_correction">نیاز به اصلاح</option>
                  <option value="approved">تأییدشده</option>
                  <option value="rejected">ردشده</option>
                  <option value="draft">پیش‌نویس</option>
                </select>
              </div>

              <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-3 px-4 font-semibold">نام راننده</th>
                        <th className="py-3 px-4 font-semibold">موبایل</th>
                        <th className="py-3 px-4 font-semibold">شهر</th>
                        <th className="py-3 px-4 font-semibold">پلاک</th>
                        <th className="py-3 px-4 font-semibold">وضعیت پرونده</th>
                        <th className="py-3 px-4 font-semibold">عملیات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {driversList.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-500">
                            راننده‌ای با این فیلتر یافت نشد.
                          </td>
                        </tr>
                      ) : (
                        driversList.map((d) => (
                          <tr key={d.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-semibold text-slate-900">{d.fullName}</td>
                            <td className="py-3 px-4 tabular-nums" dir="ltr">
                              {d.phone}
                            </td>
                            <td className="py-3 px-4">{d.cityName || '—'}</td>
                            <td className="py-3 px-4 tabular-nums">{d.vehicle?.plateNumber || '—'}</td>
                            <td className="py-3 px-4">
                              <ReviewStatusLabel status={d.reviewStatus} />
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => openDriverDetail(d.id)}
                                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
                              >
                                بررسی پرونده
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}

          {/* CITIES */}
          {tab === 'cities' ? (
            <div className="space-y-6">
              <form
                onSubmit={handleAddCity}
                className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4"
              >
                <h2 className="text-base font-bold text-slate-950">افزودن شهر جدید</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={newCityName}
                    onChange={(e) => setNewCityName(e.target.value)}
                    placeholder="نام شهر (مثال: بندرعباس)"
                    className="h-10 px-3 rounded-xl border border-slate-300 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={newCityProvince}
                    onChange={(e) => setNewCityProvince(e.target.value)}
                    placeholder="استان (مثال: هرمزگان)"
                    className="h-10 px-3 rounded-xl border border-slate-300 text-xs"
                  />
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={newCitySlug}
                    onChange={(e) => setNewCitySlug(e.target.value)}
                    placeholder="slug (bandar-abbas)"
                    className="h-10 px-3 rounded-xl border border-slate-300 text-xs text-left font-mono"
                  />
                </div>
                {cityMsg ? (
                  <div
                    role="status"
                    className={`text-xs font-medium ${
                      cityMsg.type === 'err' ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {cityMsg.text}
                  </div>
                ) : null}
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  ثبت شهر
                </button>
              </form>

              <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">شهر</th>
                      <th className="py-3 px-4 font-semibold">استان</th>
                      <th className="py-3 px-4 font-semibold">وضعیت</th>
                      <th className="py-3 px-4 font-semibold">تغییر وضعیت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cities.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 px-4 font-semibold">{c.name}</td>
                        <td className="py-2.5 px-4 text-slate-600">{c.province}</td>
                        <td className="py-2.5 px-4">
                          {c.isActive ? (
                            <span className="text-emerald-700 font-semibold">فعال</span>
                          ) : (
                            <span className="text-slate-400 font-semibold">غیرفعال</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => handleToggleCity(c)}
                            className="px-3 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold"
                          >
                            {c.isActive ? 'غیرفعال کردن' : 'فعال کردن'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* ADMINS & RBAC */}
          {tab === 'admins' ? (
            <div className="space-y-6">
              <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-3">
                <h2 className="text-base font-bold text-slate-950">نقش‌ها و سطوح دسترسی (RBAC)</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {roles.map((r) => (
                    <div key={r.id} className="rounded-xl border border-slate-200 p-4 space-y-1.5">
                      <div className="font-bold text-slate-900">{r.titleFa}</div>
                      <div className="text-slate-500 font-mono text-[11px]">
                        {r.permissions.join(' · ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <form
                onSubmit={handleCreateAdminUser}
                className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4"
              >
                <h3 className="text-base font-bold text-slate-950">افزودن کاربر مدیریتی</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={newAdmName}
                    onChange={(e) => setNewAdmName(e.target.value)}
                    placeholder="نام و نام خانوادگی"
                    className="h-10 px-3 rounded-xl border border-slate-300 text-xs"
                  />
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={newAdmPhone}
                    onChange={(e) => setNewAdmPhone(e.target.value)}
                    placeholder="09120000000"
                    className="h-10 px-3 rounded-xl border border-slate-300 text-xs text-right tabular-nums"
                  />
                  <input
                    type="password"
                    required
                    dir="ltr"
                    value={newAdmPw}
                    onChange={(e) => setNewAdmPw(e.target.value)}
                    placeholder="رمز عبور (حداقل ۸ کاراکتر)"
                    className="h-10 px-3 rounded-xl border border-slate-300 text-xs text-right"
                  />
                  <select
                    aria-label="انتخاب نقش مدیریتی"
                    value={newAdmRoleId}
                    onChange={(e) => setNewAdmRoleId(Number(e.target.value))}
                    className="h-10 px-3 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.titleFa}
                      </option>
                    ))}
                  </select>
                </div>
                {admMsg ? (
                  <div
                    role="status"
                    className={`text-xs font-medium ${
                      admMsg.type === 'err' ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {admMsg.text}
                  </div>
                ) : null}
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  ایجاد مدیر جدید
                </button>
              </form>

              <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">نام</th>
                      <th className="py-3 px-4 font-semibold">موبایل</th>
                      <th className="py-3 px-4 font-semibold">نقش</th>
                      <th className="py-3 px-4 font-semibold">وضعیت</th>
                      <th className="py-3 px-4 font-semibold">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adminUsersList.map((a) => (
                      <tr key={a.id}>
                        <td className="py-3 px-4 font-semibold">{a.fullName}</td>
                        <td className="py-3 px-4 tabular-nums" dir="ltr">
                          {a.phone}
                        </td>
                        <td className="py-3 px-4">{a.roleTitleFa}</td>
                        <td className="py-3 px-4">
                          {a.isActive ? (
                            <span className="text-emerald-700 font-semibold">فعال</span>
                          ) : (
                            <span className="text-red-700 font-semibold">معلق</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            disabled={a.id === adminUser.id}
                            onClick={() => handleToggleAdmin(a)}
                            className="px-3 py-1 rounded-lg border border-slate-300 text-xs font-semibold disabled:opacity-40"
                          >
                            {a.isActive ? 'تعلیق' : 'فعال‌سازی'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* MODERATOR PERFORMANCE */}
          {tab === 'reports' ? (
            <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
              <div className="p-5 border-b border-slate-200">
                <h2 className="text-base font-bold text-slate-950">گزارش عملکرد مدیران و کارشناسان</h2>
              </div>
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-semibold">مدیر</th>
                    <th className="py-3 px-4 font-semibold">نقش</th>
                    <th className="py-3 px-4 font-semibold">کل بررسی‌ها</th>
                    <th className="py-3 px-4 font-semibold">تأیید</th>
                    <th className="py-3 px-4 font-semibold">اصلاح</th>
                    <th className="py-3 px-4 font-semibold">رد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.map((r) => (
                    <tr key={r.adminUserId}>
                      <td className="py-3 px-4 font-semibold">{r.fullName}</td>
                      <td className="py-3 px-4 text-slate-600">{r.roleTitleFa}</td>
                      <td className="py-3 px-4 tabular-nums font-bold">{r.totalReviews}</td>
                      <td className="py-3 px-4 tabular-nums text-emerald-700">{r.approvedCount}</td>
                      <td className="py-3 px-4 tabular-nums text-amber-700">{r.correctionCount}</td>
                      <td className="py-3 px-4 tabular-nums text-red-700">{r.rejectedCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {/* AUDIT LOG */}
          {tab === 'audit' ? (
            <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-slate-700" />
                <h2 className="text-base font-bold text-slate-950">گزارش ممیزی عملیات حساس (Audit Log)</h2>
              </div>
              <div className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">هنوز رویدادی ثبت نشده است.</div>
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="p-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-1">
                        <div className="font-bold text-slate-900">
                          <span className="font-mono text-amber-700">{log.action}</span> ·{' '}
                          {log.actorName || log.actorRole}
                        </div>
                        {log.reason ? <div className="text-slate-600">{log.reason}</div> : null}
                      </div>
                      <div className="text-slate-500 tabular-nums shrink-0">
                        {formatDateFa(log.createdAt)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {/* TICKETS */}
          {tab === 'tickets' ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-950">مدیریت تیکت‌های پشتیبانی</h2>
              {tickets.length === 0 ? (
                <div className="text-sm text-slate-500 py-8 text-center">تیکتی وجود ندارد.</div>
              ) : (
                <div className="space-y-4">
                  {tickets.map((t) => (
                    <div key={t.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-bold text-slate-900">{t.subject}</span>
                          <span className="text-xs text-slate-500 mr-2 tabular-nums">
                            ({t.driverName || t.userPhone || t.userId})
                          </span>
                        </div>
                        <TicketStatusLabel status={t.status} />
                      </div>
                      <p className="text-xs text-slate-700">{t.message}</p>
                      {t.adminReply ? (
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-800">
                          <strong>پاسخ ثبت‌شده: </strong>
                          {t.adminReply}
                        </div>
                      ) : null}

                      {replyTargetId === t.id ? (
                        <div className="space-y-2 pt-2 border-t border-slate-100">
                          <textarea
                            rows={2}
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder="متن پاسخ پشتیبانی..."
                            className="w-full p-2.5 rounded-xl border border-slate-300 text-xs"
                          />
                          {ticketMsg ? (
                            <div role="alert" className="text-xs font-medium text-red-700">
                              {ticketMsg}
                            </div>
                          ) : null}
                          <div className="flex items-center gap-2">
                            <select
                              value={replyStatus}
                              onChange={(e) => setReplyStatus(e.target.value as TicketStatus)}
                              className="h-9 px-2.5 rounded-lg border border-slate-300 text-xs bg-white"
                            >
                              <option value="answered">پاسخ داده‌شده</option>
                              <option value="in_progress">در حال بررسی</option>
                              <option value="closed">بسته شده</option>
                            </select>
                            <button
                              type="button"
                              disabled={ticketBusyId === t.id}
                              onClick={() => handleReplyTicket(t.id)}
                              className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold disabled:opacity-60"
                            >
                              {ticketBusyId === t.id ? 'در حال ثبت...' : 'ثبت پاسخ'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTargetId(null);
                                setTicketMsg(null);
                              }}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                            >
                              انصراف
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTargetId(t.id);
                            setReplyText(t.adminReply || '');
                            setReplyStatus(t.status === 'closed' ? 'closed' : 'answered');
                            setTicketMsg(null);
                          }}
                          className="text-xs font-bold text-slate-900 underline underline-offset-4"
                        >
                          پاسخ / تغییر وضعیت
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* SETTINGS */}
          {tab === 'settings' && settings ? (
            <form
              onSubmit={handleSaveSettings}
              className="rounded-2xl bg-white border border-slate-200 p-6 space-y-5 max-w-2xl"
            >
              <h2 className="text-base font-bold text-slate-950">تنظیمات عمومی سامانه کرایهیار</h2>

              <label className="flex items-center justify-between gap-4 py-2 border-b border-slate-100 cursor-pointer">
                <span className="text-sm font-medium text-slate-800">باز بودن ثبت‌نام رانندگان جدید</span>
                <input
                  type="checkbox"
                  checked={settings.registrationOpen}
                  onChange={(e) =>
                    setSettings({ ...settings, registrationOpen: e.target.checked })
                  }
                  className="w-4 h-4 accent-amber-500"
                />
              </label>

              <label className="flex items-center justify-between gap-4 py-2 border-b border-slate-100 cursor-pointer">
                <span className="text-sm font-medium text-slate-800">حالت تعمیر و نگهداری</span>
                <input
                  type="checkbox"
                  checked={settings.maintenanceMode}
                  onChange={(e) =>
                    setSettings({ ...settings, maintenanceMode: e.target.checked })
                  }
                  className="w-4 h-4 accent-amber-500"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="set-maxsize" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    حداکثر حجم فایل QR (کیلوبایت)
                  </label>
                  <input
                    id="set-maxsize"
                    type="number"
                    min={256}
                    max={5120}
                    value={settings.maxQrSizeKb}
                    onChange={(e) =>
                      setSettings({ ...settings, maxQrSizeKb: Number(e.target.value) || 5120 })
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="set-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    شماره تماس پشتیبانی عمومی
                  </label>
                  <input
                    id="set-phone"
                    type="text"
                    dir="ltr"
                    value={settings.supportPhone}
                    onChange={(e) => setSettings({ ...settings, supportPhone: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-right tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="set-notice" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  اطلاعیه عمومی بالای صفحه اصلی (اختیاری)
                </label>
                <input
                  id="set-notice"
                  type="text"
                  value={settings.publicNotice}
                  onChange={(e) => setSettings({ ...settings, publicNotice: e.target.value })}
                  placeholder="در صورت خالی بودن، بنری نمایش داده نمی‌شود"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {settingsSavedMsg ? (
                <div
                  role="status"
                  className={`text-xs font-medium ${
                    settingsSavedMsg.type === 'err' ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {settingsSavedMsg.text}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={settingsSaving}
                className="px-6 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60"
              >
                {settingsSaving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
              </button>
            </form>
          ) : null}
        </main>
      </div>

      {/* Driver Inspection Modal / Drawer */}
      {selectedDriver ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="پرونده راننده"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedDriver(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs text-slate-500">پرونده بررسی راننده</div>
                <div className="flex items-center gap-3 mt-0.5">
                  <h3 className="text-lg font-extrabold text-slate-950">{selectedDriver.fullName}</h3>
                  <ReviewStatusLabel status={selectedDriver.reviewStatus} />
                </div>
              </div>
              <button
                type="button"
                aria-label="بستن پنجره پرونده"
                onClick={() => setSelectedDriver(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 hover:bg-slate-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-7 space-y-4 text-xs">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                  <div className="font-bold text-slate-900">مشخصات فردی و خودرو</div>
                  <div>شماره موبایل: <span className="tabular-nums font-semibold" dir="ltr">{selectedDriver.phone}</span></div>
                  <div>شهر و محدوده: {selectedDriver.cityName || '—'} · {selectedDriver.activityZone || '—'}</div>
                  <div>خودرو: {selectedDriver.vehicle ? `${selectedDriver.vehicle.modelName} (${selectedDriver.vehicle.color})` : 'ثبت نشده'}</div>
                  <div>پلاک: <span className="tabular-nums font-semibold">{selectedDriver.vehicle?.plateNumber || '—'}</span></div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">اطلاعات پرداخت و اعتبار فنی</span>
                    <TechnicalStatusLabel
                      status={selectedDriver.paymentProfile?.technicalCheckStatus || 'unchecked'}
                    />
                  </div>
                  <div className="break-all">
                    لینک پرداخت:{' '}
                    {selectedDriver.paymentProfile?.paymentLink ? (
                      <a
                        href={selectedDriver.paymentProfile.paymentLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-blue-700 underline inline-flex items-center gap-1"
                        dir="ltr"
                      >
                        <span>{selectedDriver.paymentProfile.paymentLink}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      'ثبت نشده'
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-slate-700">
                      <span>محتوای QR استخراج‌شده:</span>
                      {selectedDriver.paymentProfile?.technicalCheckDetails?.linkMatchesQr === true ? (
                        <span className="text-[11px] font-semibold text-emerald-700">
                          تطابق کامل با لینک پرداخت
                        </span>
                      ) : selectedDriver.paymentProfile?.technicalCheckDetails?.linkMatchesQr === false ? (
                        <span className="text-[11px] font-semibold text-amber-700">
                          عدم تطابق لینک با QR
                        </span>
                      ) : null}
                    </div>
                    <div
                      dir="ltr"
                      className="font-mono text-[11px] bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 break-all text-slate-800"
                    >
                      {selectedDriver.currentQr?.decodedPayload || '—'}
                    </div>
                  </div>
                  <div className="text-slate-600 pt-1">
                    وضعیت مالکیت حساب بانکی: خوداظهاری راننده (بررسی فنی به معنای اثبات مالکیت نیست).
                  </div>
                </div>

                {selectedHistory.length > 0 ? (
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <div className="font-bold text-slate-900">تاریخچه تغییرات</div>
                    {selectedHistory.map((h) => (
                      <div key={h.id} className="text-[11px] text-slate-600 flex justify-between gap-2">
                        <span>{h.action} {h.note ? `— ${h.note}` : ''}</span>
                        <span className="tabular-nums shrink-0">{formatDateFa(h.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="md:col-span-5 flex flex-col items-center space-y-2">
                <div className="text-xs font-bold text-slate-900">پیش‌نمایش تصویر QR اصلی</div>
                <div className="w-48 h-48 rounded-2xl border border-slate-200 bg-white p-3 flex items-center justify-center">
                  {selectedQrState === 'ready' && selectedQrUrl ? (
                    <img
                      src={selectedQrUrl}
                      alt="تصویر QR راننده"
                      className="w-full h-full object-contain [image-rendering:pixelated]"
                    />
                  ) : selectedQrState === 'loading' ? (
                    <span className="text-xs text-slate-500 text-center">در حال بارگذاری تصویر...</span>
                  ) : selectedQrState === 'error' ? (
                    <span className="text-xs text-red-600 text-center">خطا در بارگذاری تصویر QR</span>
                  ) : (
                    <span className="text-xs text-slate-400 text-center">تصویر QR موجود نیست</span>
                  )}
                </div>
              </div>
            </div>

            {/* Review Decision Form */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <label htmlFor="admin-review-note" className="block text-xs font-bold text-slate-800">
                توضیح کارشناس (برای درخواست اصلاح یا رد پرونده الزامی است)
              </label>
              <textarea
                id="admin-review-note"
                rows={2}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="نتیجه بررسی فنی یا مورد نیازمند اصلاح را بنویسید..."
                className="w-full p-3 rounded-xl border border-slate-300 text-xs"
              />

              {reviewMsg ? (
                <div
                  className={`text-xs font-medium rounded-xl px-3.5 py-2.5 border ${
                    reviewMsg.type === 'err'
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  {reviewMsg.text}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={reviewBusy}
                  onClick={() => handleReviewDecision('approved')}
                  className="px-5 py-2.5 min-h-[42px] rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>تأیید نهایی پرونده</span>
                </button>
                <button
                  type="button"
                  disabled={reviewBusy}
                  onClick={() => handleReviewDecision('needs_correction')}
                  className="px-5 py-2.5 min-h-[42px] rounded-xl bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400"
                >
                  درخواست اصلاح اطلاعات
                </button>
                <button
                  type="button"
                  disabled={reviewBusy}
                  onClick={() => handleReviewDecision('rejected')}
                  className="px-5 py-2.5 min-h-[42px] rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700"
                >
                  رد درخواست
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
