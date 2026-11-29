import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { PublicLayout, type AppRoute } from './components/Layout';
import type {
  AdminUserItem,
  AuthSessionResponse,
  City,
  DriverRecord,
  SystemSettingsMap,
  UserSummary,
} from './lib/types';
const AdminPanel = lazy(() => import('./pages/AdminPanel').then((module) => ({ default: module.AdminPanel })));
const AuthPage = lazy(() => import('./pages/AuthPages').then((module) => ({ default: module.AuthPage })));
const DriverPanel = lazy(() => import('./pages/DriverPanel').then((module) => ({ default: module.DriverPanel })));
const LandingPage = lazy(() => import('./pages/LandingPage').then((module) => ({ default: module.LandingPage })));
const GuidePage = lazy(() => import('./pages/StaticPages').then((module) => ({ default: module.GuidePage })));
const TermsPage = lazy(() => import('./pages/StaticPages').then((module) => ({ default: module.TermsPage })));
const PrivacyPage = lazy(() => import('./pages/StaticPages').then((module) => ({ default: module.PrivacyPage })));
import { apiFetch } from './utils/api';

function parseRouteFromHash(): AppRoute {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash === '/guide') return '/guide';
  if (hash === '/terms') return '/terms';
  if (hash === '/privacy') return '/privacy';
  if (hash === '/login') return '/login';
  if (hash === '/register') return '/register';
  if (hash === '/driver') return '/driver';
  if (hash === '/admin') return '/admin';
  return '/';
}

function PageLoading() {
  return (
    <div role="status" className="min-h-[40vh] flex items-center justify-center text-sm text-slate-600">
      در حال بارگذاری صفحه...
    </div>
  );
}

const DEFAULT_SETTINGS: SystemSettingsMap = {
  registrationOpen: true,
  maintenanceMode: false,
  maxQrSizeKb: 5120,
  supportPhone: '021-91001234',
  publicNotice: '',
};

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromHash());
  const [cities, setCities] = useState<City[]>([]);
  const [settings, setSettings] = useState<SystemSettingsMap>(DEFAULT_SETTINGS);
  const [bootstrapStatus, setBootstrapStatus] = useState({
    hasAdmin: true,
    isSandboxMode: false,
    databaseConfigured: false,
    envBootstrapPasscodeSet: false,
  });

  const [user, setUser] = useState<UserSummary | null>(null);
  const [driver, setDriver] = useState<DriverRecord | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUserItem | null>(null);

  const [sessionChecked, setSessionChecked] = useState(false);

  const loadBootstrapStatus = useCallback(async () => {
    try {
      const status = await apiFetch<typeof bootstrapStatus>('/api/public/bootstrap-status');
      setBootstrapStatus(status);
    } catch {
      // ignore
    }
  }, []);

  const loadPublicData = useCallback(async () => {
    await Promise.all([
      apiFetch<{ cities: City[] }>('/api/public/cities')
        .then((res) => setCities(res.cities))
        .catch(() => undefined),
      apiFetch<{ settings: SystemSettingsMap }>('/api/public/settings')
        .then((res) => setSettings(res.settings))
        .catch(() => undefined),
    ]);
  }, []);

  useEffect(() => {
    loadBootstrapStatus();
    loadPublicData();
  }, [loadBootstrapStatus, loadPublicData]);

  // Restore an existing login after a page refresh
  useEffect(() => {
    apiFetch<AuthSessionResponse>('/api/auth/me')
      .then((session) => {
        setUser(session.user);
        setDriver(session.driver || null);
        setAdminUser(session.admin || null);
      })
      .catch(() => undefined)
      .finally(() => setSessionChecked(true));
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseRouteFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((nextRoute: AppRoute, sectionId?: string) => {
    setRoute(nextRoute);
    window.location.hash = nextRoute === '/' ? '/' : nextRoute;
    if (sectionId) {
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleAuthenticated = useCallback((session: AuthSessionResponse) => {
    setUser(session.user);
    setDriver(session.driver || null);
    setAdminUser(session.admin || null);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      window.alert('خروج انجام نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.');
      return;
    }
    setUser(null);
    setDriver(null);
    setAdminUser(null);
    navigate('/');
  }, [navigate]);

  if (!sessionChecked && ['/admin', '/driver', '/login', '/register'].includes(route)) {
    return (
      <div role="status" className="min-h-screen flex items-center justify-center text-sm text-slate-600">
        در حال بارگذاری...
      </div>
    );
  }

  if (route === '/admin') {
    return (
      <Suspense fallback={<PageLoading />}>
        <AdminPanel
        user={user}
        adminUser={adminUser}
        bootstrapStatus={bootstrapStatus}
        onRefreshBootstrap={loadBootstrapStatus}
        onRefreshPublicData={loadPublicData}
        onAuthenticated={handleAuthenticated}
        onNavigate={navigate}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  }

  if (route === '/driver') {
    if (!user || user.role !== 'driver') {
      return (
        <PublicLayout currentRoute="/login" onNavigate={navigate} user={user}>
          <Suspense fallback={<PageLoading />}>
            <AuthPage
            mode="login"
            registrationOpen={settings.registrationOpen}
            onNavigate={navigate}
              onAuthenticated={handleAuthenticated}
            />
          </Suspense>
        </PublicLayout>
      );
    }
    return (
      <Suspense fallback={<PageLoading />}>
        <DriverPanel
        user={user}
        initialDriver={driver}
        cities={cities}
        maxQrSizeKb={settings.maxQrSizeKb}
        maintenanceMode={settings.maintenanceMode}
        onNavigate={navigate}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  }

  return (
    <PublicLayout currentRoute={route} onNavigate={navigate} user={user}>
      <Suspense fallback={<PageLoading />}>
      {settings.maintenanceMode ? (
        <div
          role="status"
          className="bg-slate-900 text-amber-300 border-b border-slate-800 px-4 py-2.5 text-center text-xs sm:text-sm font-medium"
        >
          سامانه در حال به‌روزرسانی و نگهداری فنی است؛ ممکن است برخی خدمات با تأخیر موقت همراه باشند.
        </div>
      ) : null}
      {route === '/guide' ? <GuidePage onNavigate={navigate} /> : null}
      {route === '/terms' ? <TermsPage onNavigate={navigate} /> : null}
      {route === '/privacy' ? <PrivacyPage onNavigate={navigate} /> : null}
      {route === '/login' ? (
        <AuthPage
          mode="login"
          registrationOpen={settings.registrationOpen}
          onNavigate={navigate}
          onAuthenticated={handleAuthenticated}
        />
      ) : null}
      {route === '/register' ? (
        <AuthPage
          mode="register"
          registrationOpen={settings.registrationOpen}
          onNavigate={navigate}
          onAuthenticated={handleAuthenticated}
        />
      ) : null}
      {route === '/' ? (
        <LandingPage cities={cities} settings={settings} onNavigate={navigate} />
      ) : null}
      </Suspense>
    </PublicLayout>
  );
}
