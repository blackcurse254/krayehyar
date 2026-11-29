import express, { type NextFunction, type Request, type Response } from 'express';
import {
  detectImageMagicBytes,
  evaluateTechnicalCheck,
  isValidIranMobile,
  isValidIranPlate,
  isValidUuid,
  isValidVehicleType,
  normalizeDigits,
  normalizeIranMobile,
  validatePasswordStrength,
  validatePaymentLink,
} from '../lib/validation.ts';
import type {
  AdminPermission,
  AdminUserItem,
  SystemSettingsMap,
  TicketStatus,
  UserRole,
} from '../lib/types.ts';
import {
  RateLimiter,
  hashPassword,
  sha256Hex,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './crypto.ts';
import { decodeQrImageBuffer } from './qrServer.ts';
import { getStore } from './store.ts';

interface AuthedRequest extends Request {
  auth?: {
    userId: string;
    role: UserRole;
  };
  adminUser?: AdminUserItem;
}

const limiter = new RateLimiter();

function getClientIp(req: Request): string {
  // req.ip honours Express "trust proxy"; raw X-Forwarded-For can be spoofed by clients
  return req.ip || req.socket.remoteAddress || 'unknown';
}

const SESSION_COOKIE = 'kc_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
// Browsers cannot add this header cross-site without CORS approval (CSRF protection)
const CSRF_HEADER = 'x-requested-with';
const CSRF_VALUE = 'kerayehchi';

function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/api',
  };
}

function startSession(res: Response, userId: string, role: UserRole) {
  res.cookie(SESSION_COOKIE, signSessionToken(userId, role, SESSION_TTL_MS), {
    ...sessionCookieOptions(),
    maxAge: SESSION_TTL_MS,
  });
}

function getSessionCookie(req: Request): string | null {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === SESSION_COOKIE) return rest.join('=') || null;
  }
  return null;
}

export function createApiRouter() {
  const router = express.Router();

  router.use((req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get(CSRF_HEADER) !== CSRF_VALUE) {
      return res.status(403).json({ error: 'درخواست معتبر نیست. صفحه را دوباره بارگذاری کنید.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=()');
    next();
  });

  const requireAuth = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const token = getSessionCookie(req);
      if (!token) {
        return res.status(401).json({ error: 'برای دسترسی به این بخش ابتدا وارد حساب خود شوید.' });
      }
      const payload = verifySessionToken(token);
      if (!payload) {
        return res.status(401).json({ error: 'نشست شما منقضی شده یا معتبر نیست. لطفاً دوباره وارد شوید.' });
      }
      const store = getStore();
      const user = await store.findUserById(payload.sub);
      if (!user || !user.isActive) {
        return res.status(401).json({ error: 'حساب کاربری یافت نشد یا غیرفعال است.' });
      }
      req.auth = { userId: user.id, role: user.role };
      next();
    } catch (err) {
      console.error('Auth middleware error:', err);
      return res.status(500).json({ error: 'خطا در بررسی نشست کاربری.' });
    }
  };

  const requireDriver = (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth || req.auth.role !== 'driver') {
      return res.status(403).json({ error: 'این بخش مخصوص رانندگان سامانه است.' });
    }
    next();
  };

  const requireAdmin = (permission?: AdminPermission) => {
    return async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        if (!req.auth || req.auth.role !== 'admin') {
          return res.status(403).json({ error: 'دسترسی به پنل دستیار تاکسی مجاز نیست.' });
        }
        const store = getStore();
        const admin = await store.getAdminByUserId(req.auth.userId);
        if (!admin || !admin.isActive) {
          return res.status(403).json({ error: 'حساب مدیریتی غیرفعال است.' });
        }
        if (permission && !admin.permissions.includes(permission)) {
          return res.status(403).json({ error: 'سطح دسترسی شما برای انجام این عملیات کافی نیست.' });
        }
        req.adminUser = admin;
        next();
      } catch (err) {
        console.error('Admin middleware error:', err);
        return res.status(500).json({ error: 'خطا در بررسی دسترسی مدیریتی.' });
      }
    };
  };

  // --- Public Routes ---
  router.get('/health', async (_req, res) => {
    try {
      await getStore().getModeInfo();
      res.json({ status: 'ok' });
    } catch (err) {
      console.error('Health check failed:', err);
      res.status(503).json({ status: 'unavailable' });
    }
  });

  router.get('/public/bootstrap-status', async (_req, res) => {
    try {
      const info = await getStore().getModeInfo();
      res.json({
        ...info,
        envBootstrapPasscodeSet: Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim()),
      });
    } catch (err) {
      console.error('Bootstrap status error:', err);
      res.status(500).json({ error: 'خطا در بررسی وضعیت اولیه سامانه.' });
    }
  });

  router.get('/public/cities', async (_req, res) => {
    try {
      const list = await getStore().getPublicCities();
      res.json({ cities: list });
    } catch (err) {
      console.error('Public cities error:', err);
      res.status(500).json({ error: 'دریافت فهرست شهرها با خطا مواجه شد.' });
    }
  });

  router.get('/public/settings', async (_req, res) => {
    try {
      const settings = await getStore().getSettings();
      res.json({ settings });
    } catch (err) {
      console.error('Public settings error:', err);
      res.status(500).json({ error: 'خطا در دریافت تنظیمات عمومی.' });
    }
  });

  router.post('/public/contact', async (req, res) => {
    const ip = getClientIp(req);
    const rl = limiter.check(`contact:${ip}`, 5, 60_000);
    if (!rl.allowed) {
      return res.status(429).json({
        error: `تعداد درخواست‌ها بیش از حد مجاز است. لطفاً ${rl.retryAfterSec} ثانیه صبر کنید.`,
      });
    }

    const name = String(req.body?.name || '').trim();
    const phone = normalizeIranMobile(String(req.body?.phone || ''));
    const message = String(req.body?.message || '').trim();

    if (name.length < 2 || !isValidIranMobile(phone) || message.length < 10) {
      return res.status(400).json({
        error: 'لطفاً نام معتبر، شماره موبایل صحیح و متن پیام (حداقل ۱۰ کاراکتر) را وارد کنید.',
      });
    }

    try {
      await getStore().saveContactMessage({ name, phone, message });
      res.status(201).json({ ok: true, message: 'پیام شما با موفقیت ثبت شد و کارشناسان ما بررسی خواهند کرد.' });
    } catch (err) {
      console.error('Contact error:', err);
      res.status(500).json({ error: 'ثبت پیام با خطا مواجه شد.' });
    }
  });

  // --- Auth Routes ---
  router.post('/auth/register', async (req, res) => {
    const ip = getClientIp(req);
    const rl = limiter.check(`reg:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return res.status(429).json({
        error: `تعداد تلاش‌های ثبت‌نام بیش از حد مجاز است. لطفاً ${rl.retryAfterSec} ثانیه صبر کنید.`,
      });
    }

    try {
      const store = getStore();
      const settings = await store.getSettings();
      if (!settings.registrationOpen) {
        return res.status(403).json({ error: 'ثبت‌نام جدید موقتاً توسط مدیریت متوقف شده است.' });
      }

      const fullName = String(req.body?.fullName || '').trim();
      const phone = normalizeIranMobile(String(req.body?.phone || ''));
      const password = String(req.body?.password || '');

      if (fullName.length < 3 || fullName.length > 100) {
        return res.status(400).json({ error: 'نام و نام خانوادگی باید حداقل ۳ کاراکتر باشد.' });
      }
      if (!isValidIranMobile(phone)) {
        return res.status(400).json({ error: 'شماره موبایل معتبر ایران وارد کنید (مثال: 09123456789).' });
      }
      const pwCheck = validatePasswordStrength(password);
      if (!pwCheck.valid) {
        return res.status(400).json({ error: pwCheck.error });
      }

      const passwordHash = await hashPassword(password);
      const result = await store.registerDriver(phone, passwordHash, fullName);
      startSession(res, result.user.id, 'driver');
      res.status(201).json({
        user: result.user,
        driver: result.driver,
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'DUPLICATE_PHONE') {
        return res.status(409).json({ error: 'این شماره موبایل قبلاً در سامانه ثبت شده است.' });
      }
      console.error('Register error:', err);
      res.status(500).json({ error: 'ثبت‌نام با خطای سرور مواجه شد.' });
    }
  });

  router.post('/auth/login', async (req, res) => {
    const ip = getClientIp(req);
    const rl = limiter.check(`login:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      return res.status(429).json({
        error: `تعداد تلاش‌های ورود بیش از حد مجاز است. لطفاً ${rl.retryAfterSec} ثانیه صبر کنید.`,
      });
    }

    try {
      const phone = normalizeIranMobile(String(req.body?.phone || ''));
      const password = String(req.body?.password || '');

      if (!isValidIranMobile(phone) || !password) {
        return res.status(400).json({ error: 'شماره موبایل و رمز عبور را به درستی وارد کنید.' });
      }

      const store = getStore();
      const user = await store.findUserByPhone(phone);
      if (!user) {
        return res.status(401).json({ error: 'شماره موبایل یا رمز عبور نادرست است.' });
      }
      if (!user.isActive) {
        return res.status(403).json({ error: 'حساب کاربری شما غیرفعال شده است. با پشتیبانی تماس بگیرید.' });
      }

      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) {
        return res.status(401).json({ error: 'شماره موبایل یا رمز عبور نادرست است.' });
      }

      await store.updateLastLogin(user.id);
      startSession(res, user.id, user.role);
      const { passwordHash: _ph, ...userSummary } = user;

      if (user.role === 'admin') {
        const admin = await store.getAdminByUserId(user.id);
        return res.json({ user: userSummary, admin });
      }

      const driver = await store.getDriverByUserId(user.id);
      return res.json({ user: userSummary, driver });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'ورود به حساب با خطا مواجه شد.' });
    }
  });

  router.post('/auth/bootstrap-admin', async (req, res) => {
    const ip = getClientIp(req);
    const rl = limiter.check(`bootstrap:${ip}`, 5, 60_000);
    if (!rl.allowed) {
      return res.status(429).json({ error: 'تعداد تلاش بیش از حد مجاز است.' });
    }

    try {
      const store = getStore();
      const mode = await store.getModeInfo();
      const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
      const suppliedPasscode = String(req.body?.passcode || '').trim();

      if (mode.hasAdmin) {
        return res.status(403).json({ error: 'مدیر کل سامانه قبلاً راه‌اندازی شده است.' });
      }
      if (!envPasscode) {
        return res.status(403).json({
          error: 'ساخت مدیر غیرفعال است. ابتدا ADMIN_BOOTSTRAP_PASSCODE را روی سرور تنظیم کنید.',
        });
      }
      if (suppliedPasscode !== envPasscode) {
        return res.status(403).json({ error: 'کد مجوز راه‌اندازی مدیر صحیح نیست.' });
      }

      const fullName = String(req.body?.fullName || '').trim();
      const phone = normalizeIranMobile(String(req.body?.phone || ''));
      const password = String(req.body?.password || '');

      if (fullName.length < 3 || !isValidIranMobile(phone)) {
        return res.status(400).json({ error: 'نام کامل و شماره موبایل معتبر مدیر را وارد کنید.' });
      }
      const pwCheck = validatePasswordStrength(password);
      if (!pwCheck.valid) {
        return res.status(400).json({ error: pwCheck.error });
      }

      const passwordHash = await hashPassword(password);
      const result = await store.bootstrapFirstAdmin(phone, passwordHash, fullName, ip);
      startSession(res, result.user.id, 'admin');
      res.status(201).json({ user: result.user, admin: result.admin });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'ADMIN_ALREADY_EXISTS') {
        return res.status(403).json({ error: 'مدیر کل قبلاً تعریف شده است.' });
      }
      if (err instanceof Error && err.message === 'DUPLICATE_PHONE') {
        return res.status(409).json({ error: 'این شماره موبایل قبلاً به عنوان راننده ثبت شده است.' });
      }
      console.error('Bootstrap admin error:', err);
      res.status(500).json({ error: 'خطا در راه‌اندازی مدیر اولیه.' });
    }
  });

  router.post('/auth/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions());
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const store = getStore();
      const user = await store.findUserById(req.auth!.userId);
      if (!user) return res.status(401).json({ error: 'کاربر یافت نشد.' });
      const { passwordHash: _ph, ...userSummary } = user;

      if (user.role === 'admin') {
        const admin = await store.getAdminByUserId(user.id);
        return res.json({ user: userSummary, admin });
      }
      const driver = await store.getDriverByUserId(user.id);
      return res.json({ user: userSummary, driver });
    } catch (err) {
      console.error('Auth me error:', err);
      res.status(500).json({ error: 'خطا در دریافت اطلاعات کاربر.' });
    }
  });

  router.post('/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');
      const store = getStore();
      const user = await store.findUserById(req.auth!.userId);
      if (!user) return res.status(404).json({ error: 'کاربر یافت نشد.' });

      const validOld = await verifyPassword(currentPassword, user.passwordHash);
      if (!validOld) {
        return res.status(400).json({ error: 'رمز عبور فعلی اشتباه است.' });
      }
      const pwCheck = validatePasswordStrength(newPassword);
      if (!pwCheck.valid) {
        return res.status(400).json({ error: pwCheck.error });
      }
      const newHash = await hashPassword(newPassword);
      await store.updateUserPassword(user.id, newHash);
      res.json({ ok: true, message: 'رمز عبور با موفقیت تغییر یافت.' });
    } catch (err) {
      console.error('Change password error:', err);
      res.status(500).json({ error: 'تغییر رمز عبور با خطا مواجه شد.' });
    }
  });

  // --- Private Authenticated QR Asset Serving ---
  router.get('/assets/qr/:assetId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const assetId = String(req.params.assetId);
      if (!isValidUuid(assetId)) {
        return res.status(400).json({ error: 'شناسه تصویر QR معتبر نیست.' });
      }
      const store = getStore();
      const asset = await store.getQrAssetById(assetId);
      if (!asset) {
        return res.status(404).json({ error: 'تصویر QR یافت نشد.' });
      }

      if (req.auth!.role === 'driver') {
        const driver = await store.getDriverByUserId(req.auth!.userId);
        if (!driver || driver.id !== asset.driverId) {
          return res.status(403).json({ error: 'دسترسی غیرمجاز به فایل QR.' });
        }
      } else if (req.auth!.role === 'admin') {
        const admin = await store.getAdminByUserId(req.auth!.userId);
        if (!admin || !admin.isActive || !admin.permissions.includes('review_drivers')) {
          return res.status(403).json({ error: 'سطح دسترسی برای مشاهده تصویر QR کافی نیست.' });
        }
      } else {
        return res.status(403).json({ error: 'دسترسی غیرمجاز.' });
      }

      const buf = Buffer.from(asset.imageBase64, 'base64');
      res.setHeader('Content-Type', asset.mimeType);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(buf);
    } catch (err) {
      console.error('QR asset fetch error:', err);
      res.status(500).json({ error: 'خطا در بازیابی تصویر QR.' });
    }
  });

  // --- Driver Panel Routes ---
  router.get('/driver/profile', requireAuth, requireDriver, async (req: AuthedRequest, res) => {
    try {
      const driver = await getStore().getDriverByUserId(req.auth!.userId);
      if (!driver) return res.status(404).json({ error: 'پروفایل راننده یافت نشد.' });
      res.json({ driver });
    } catch (err) {
      console.error('Driver profile error:', err);
      res.status(500).json({ error: 'خطا در دریافت اطلاعات راننده.' });
    }
  });

  router.put('/driver/profile', requireAuth, requireDriver, async (req: AuthedRequest, res) => {
    try {
      const fullName = String(req.body?.fullName || '').trim();
      const cardDisplayTitle = String(req.body?.cardDisplayTitle || '').trim();
      const nationalCodeLast4Raw = normalizeDigits(String(req.body?.nationalCodeLast4 || '').trim());
      const cityId = Number(req.body?.cityId);
      const activityZone = String(req.body?.activityZone || '').trim();
      const rawVehicleType = String(req.body?.vehicleType || 'yellow_taxi').trim();
      const modelName = String(req.body?.modelName || '').trim();
      const color = String(req.body?.color || '').trim();
      const plateNumber = normalizeDigits(String(req.body?.plateNumber || '').trim());
      const taxiCode = String(req.body?.taxiCode || '').trim() || null;

      if (fullName.length < 3 || fullName.length > 100) {
        return res.status(400).json({ error: 'نام و نام خانوادگی معتبر وارد کنید.' });
      }
      if (nationalCodeLast4Raw && !/^\d{4}$/.test(nationalCodeLast4Raw)) {
        return res.status(400).json({ error: '۴ رقم آخر کد ملی باید دقیقاً ۴ رقم عددی باشد.' });
      }
      if (!Number.isInteger(cityId) || cityId <= 0) {
        return res.status(400).json({ error: 'لطفاً شهر محل فعالیت خود را انتخاب کنید.' });
      }
      if (activityZone.length < 2 || activityZone.length > 140) {
        return res.status(400).json({ error: 'محدوده یا خط فعالیت را معتبر وارد کنید.' });
      }
      if (!isValidVehicleType(rawVehicleType)) {
        return res.status(400).json({ error: 'نوع ناوگان یا خودرو معتبر نیست.' });
      }
      const vehicleType = rawVehicleType;
      if (modelName.length < 2 || color.length < 2) {
        return res.status(400).json({ error: 'مدل و رنگ خودرو را وارد کنید.' });
      }
      if (!isValidIranPlate(plateNumber)) {
        return res.status(400).json({ error: 'فرمت پلاک خودرو معتبر نیست (مثال: 12-ت-345-ایران11).' });
      }

      const driver = await getStore().updateDriverProfile(req.auth!.userId, {
        fullName,
        cardDisplayTitle: cardDisplayTitle || fullName,
        nationalCodeLast4: nationalCodeLast4Raw || null,
        cityId,
        activityZone,
        vehicleType,
        modelName,
        color,
        plateNumber,
        taxiCode,
      });

      res.json({ driver, message: 'اطلاعات شخصی، خودرو و شهر با موفقیت ذخیره شد.' });
    } catch (err: unknown) {
      if (err instanceof Error) {
        if (err.message === 'DUPLICATE_PLATE') {
          return res.status(409).json({ error: 'این شماره پلاک قبلاً برای راننده دیگری ثبت شده است.' });
        }
        if (err.message === 'INVALID_CITY') {
          return res.status(400).json({ error: 'شهر انتخاب‌شده معتبر یا فعال نیست.' });
        }
      }
      console.error('Update driver profile error:', err);
      res.status(500).json({ error: 'ذخیره اطلاعات راننده با خطا مواجه شد.' });
    }
  });

  router.put('/driver/payment', requireAuth, requireDriver, async (req: AuthedRequest, res) => {
    try {
      const rawLink = String(req.body?.paymentLink || '').trim();
      const ownershipDisclaimerAccepted = Boolean(req.body?.ownershipDisclaimerAccepted);

      if (!ownershipDisclaimerAccepted) {
        return res.status(400).json({
          error: 'تأیید اقرارنامه مالکیت حساب و آگاهی از انتقال مستقیم وجه الزامی است.',
        });
      }

      const linkCheck = validatePaymentLink(rawLink);
      if (!linkCheck.valid) {
        return res.status(400).json({ error: linkCheck.errors[0] });
      }

      const store = getStore();
      const currentDriver = await store.getDriverByUserId(req.auth!.userId);
      const qrPayload = currentDriver?.currentQr?.decodedPayload || null;
      const hasQr = Boolean(currentDriver?.currentQr);

      const tech = evaluateTechnicalCheck(linkCheck.normalizedUrl, qrPayload, hasQr);

      const driver = await store.updateDriverPayment(req.auth!.userId, {
        paymentLink: linkCheck.normalizedUrl,
        linkDomain: linkCheck.domain,
        technicalCheckStatus: tech.status,
        technicalCheckDetails: tech.details,
        ownershipDisclaimerAccepted,
      });

      res.json({
        driver,
        message: 'لینک پرداخت ثبت و از نظر فنی بررسی شد.',
      });
    } catch (err) {
      console.error('Update payment error:', err);
      res.status(500).json({ error: 'خطا در ثبت اطلاعات پرداخت.' });
    }
  });

  router.post('/driver/qr-upload', requireAuth, requireDriver, async (req: AuthedRequest, res) => {
    try {
      const dataUrl = String(req.body?.dataUrl || '');

      const match = dataUrl.match(/^data:(image\/png|image\/jpeg);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        return res.status(400).json({ error: 'فقط فایل‌های تصویری PNG یا JPG/JPEG مجاز هستند.' });
      }

      const declaredMime = match[1];
      const base64Data = match[2];

      const store = getStore();
      const settings = await store.getSettings();
      const maxBytes = (settings.maxQrSizeKb || 5120) * 1024;
      if (base64Data.length > Math.ceil(maxBytes * 1.4)) {
        return res.status(400).json({
          error: `حجم فایل QR نباید بیشتر از ${Math.round(maxBytes / 1024)} کیلوبایت باشد.`,
        });
      }

      const buf = Buffer.from(base64Data, 'base64');
      if (buf.length === 0 || buf.length > maxBytes) {
        return res.status(400).json({
          error: `حجم فایل QR نباید بیشتر از ${Math.round(maxBytes / 1024)} کیلوبایت باشد.`,
        });
      }

      const actualMime = detectImageMagicBytes(buf);
      if (!actualMime || actualMime !== declaredMime) {
        return res.status(400).json({
          error: 'ساختار باینری فایل با فرمت تصویر مجاز (PNG/JPG) مطابقت ندارد.',
        });
      }

      // Only the server's own decoding is trusted; client-supplied content is ignored
      const serverDecoded = decodeQrImageBuffer(buf, actualMime);
      const verifiedPayload = serverDecoded.payload;
      const qrScanVerified = serverDecoded.decoded;

      if (!qrScanVerified || !verifiedPayload) {
        return res.status(400).json({
          error: 'کد QR در تصویر قابل خواندن نیست. لطفاً تصویر واضح با حاشیه سفید کافی بارگذاری کنید.',
        });
      }
      if (verifiedPayload.length > 2048) {
        return res.status(400).json({
          error: 'طول محتوای کد QR بیش از حد مجاز است.',
        });
      }

      const driver = await store.getDriverByUserId(req.auth!.userId);
      const linkForCheck = driver?.paymentProfile?.paymentLink || '';
      const tech = evaluateTechnicalCheck(linkForCheck, verifiedPayload, true);

      const result = await store.saveDriverQrAsset(req.auth!.userId, {
        mimeType: actualMime,
        fileSizeBytes: buf.length,
        sha256Hash: sha256Hex(buf),
        imageBase64: base64Data,
        decodedPayload: verifiedPayload,
        qrScanVerified,
        technicalCheckStatus: tech.status,
        technicalCheckDetails: tech.details,
      });

      res.status(201).json({
        driver: result.driver,
        qrAsset: result.qrAsset,
        message: 'تصویر QR با موفقیت بارگذاری و محتوای آن بدون تغییر استخراج شد.',
      });
    } catch (err) {
      console.error('QR upload error:', err);
      res.status(500).json({ error: 'بارگذاری تصویر QR با خطا مواجه شد.' });
    }
  });

  router.post('/driver/submit-review', requireAuth, requireDriver, async (req: AuthedRequest, res) => {
    try {
      const store = getStore();
      const driver = await store.getDriverByUserId(req.auth!.userId);
      if (!driver) return res.status(404).json({ error: 'پروفایل یافت نشد.' });

      if (!driver.fullName || !driver.cityId || !driver.vehicle) {
        return res.status(400).json({ error: 'ابتدا مشخصات فردی، شهر و اطلاعات خودرو را تکمیل و ذخیره کنید.' });
      }
      if (!driver.paymentProfile || !driver.paymentProfile.ownershipDisclaimerAccepted) {
        return res.status(400).json({ error: 'ابتدا لینک پرداخت و اقرارنامه مالکیت را ثبت کنید.' });
      }
      if (!driver.currentQr || !driver.currentQr.qrScanVerified) {
        return res.status(400).json({ error: 'ابتدا تصویر QR خوانا و معتبر خود را بارگذاری کنید.' });
      }
      if (driver.paymentProfile.technicalCheckStatus === 'invalid') {
        return res.status(400).json({ error: 'خطاهای فنی لینک پرداخت یا QR را برطرف کنید.' });
      }

      const updated = await store.submitDriverForReview(req.auth!.userId, getClientIp(req));
      res.json({ driver: updated, message: 'درخواست شما برای بررسی نهایی در دستیار تاکسی ارسال شد.' });
    } catch (err) {
      console.error('Submit review error:', err);
      res.status(500).json({ error: 'ارسال درخواست با خطا مواجه شد.' });
    }
  });

  router.get('/driver/history', requireAuth, requireDriver, async (req: AuthedRequest, res) => {
    try {
      const store = getStore();
      const driver = await store.getDriverByUserId(req.auth!.userId);
      if (!driver) return res.status(404).json({ error: 'پروفایل یافت نشد.' });
      const history = await store.getDriverHistory(driver.id);
      res.json({ history });
    } catch (err) {
      console.error('Driver history error:', err);
      res.status(500).json({ error: 'خطا در دریافت تاریخچه درخواست‌ها.' });
    }
  });

  router.get('/driver/notifications', requireAuth, requireDriver, async (req: AuthedRequest, res) => {
    try {
      const items = await getStore().getNotifications(req.auth!.userId);
      res.json({ notifications: items });
    } catch (err) {
      console.error('Notifications error:', err);
      res.status(500).json({ error: 'خطا در دریافت اعلان‌ها.' });
    }
  });

  router.patch(
    '/driver/notifications/:id/read',
    requireAuth,
    requireDriver,
    async (req: AuthedRequest, res) => {
      try {
        const notifId = String(req.params.id);
        if (!isValidUuid(notifId)) {
          return res.status(400).json({ error: 'شناسه اعلان معتبر نیست.' });
        }
        await getStore().markNotificationRead(req.auth!.userId, notifId);
        res.json({ ok: true });
      } catch (err) {
        console.error('Mark read error:', err);
        res.status(500).json({ error: 'به‌روزرسانی اعلان با خطا مواجه شد.' });
      }
    }
  );

  router.get('/driver/tickets', requireAuth, requireDriver, async (req: AuthedRequest, res) => {
    try {
      const tickets = await getStore().getUserTickets(req.auth!.userId);
      res.json({ tickets });
    } catch (err) {
      console.error('Get tickets error:', err);
      res.status(500).json({ error: 'خطا در دریافت تیکت‌ها.' });
    }
  });

  router.post('/driver/tickets', requireAuth, requireDriver, async (req: AuthedRequest, res) => {
    try {
      const subject = String(req.body?.subject || '').trim();
      const category = String(req.body?.category || 'general').trim();
      const message = String(req.body?.message || '').trim();

      if (subject.length < 3 || message.length < 10) {
        return res.status(400).json({ error: 'موضوع (حداقل ۳ کاراکتر) و شرح پیام (حداقل ۱۰ کاراکتر) را وارد کنید.' });
      }
      const ticket = await getStore().createTicket(req.auth!.userId, { subject, category, message });
      res.status(201).json({ ticket, message: 'تیکت پشتیبانی با موفقیت ثبت شد.' });
    } catch (err) {
      console.error('Create ticket error:', err);
      res.status(500).json({ error: 'ثبت تیکت با خطا مواجه شد.' });
    }
  });

  // --- Admin Panel «دستیار تاکسی» Routes ---
  router.get('/admin/stats', requireAuth, requireAdmin(), async (_req, res) => {
    try {
      const stats = await getStore().getAdminStats();
      res.json({ stats });
    } catch (err) {
      console.error('Admin stats error:', err);
      res.status(500).json({ error: 'خطا در دریافت آمار داشبورد.' });
    }
  });

  router.get(
    '/admin/drivers',
    requireAuth,
    requireAdmin('review_drivers'),
    async (req: AuthedRequest, res) => {
      try {
        let cityId: number | undefined;
        if (typeof req.query.cityId === 'string' && req.query.cityId.trim() !== '') {
          const parsed = Number(req.query.cityId);
          if (!Number.isInteger(parsed) || parsed <= 0) {
            return res.status(400).json({ error: 'شناسه شهر در فیلتر معتبر نیست.' });
          }
          cityId = parsed;
        }
        const status = typeof req.query.status === 'string' ? req.query.status : undefined;
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;

        const list = await getStore().listDriversForAdmin({ cityId, status, search });
        res.json({ drivers: list });
      } catch (err) {
        console.error('Admin list drivers error:', err);
        res.status(500).json({ error: 'خطا در دریافت فهرست رانندگان.' });
      }
    }
  );

  router.get(
    '/admin/drivers/:id',
    requireAuth,
    requireAdmin('review_drivers'),
    async (req: AuthedRequest, res) => {
      try {
        const driverId = String(req.params.id);
        if (!isValidUuid(driverId)) {
          return res.status(400).json({ error: 'شناسه پرونده راننده معتبر نیست.' });
        }
        const store = getStore();
        const driver = await store.getDriverById(driverId);
        if (!driver) return res.status(404).json({ error: 'راننده یافت نشد.' });
        const history = await store.getDriverHistory(driver.id);
        res.json({ driver, history });
      } catch (err) {
        console.error('Admin get driver error:', err);
        res.status(500).json({ error: 'خطا در دریافت پرونده راننده.' });
      }
    }
  );

  router.post(
    '/admin/drivers/:id/review',
    requireAuth,
    requireAdmin('review_drivers'),
    async (req: AuthedRequest, res) => {
      try {
        const driverId = String(req.params.id);
        if (!isValidUuid(driverId)) {
          return res.status(400).json({ error: 'شناسه پرونده راننده معتبر نیست.' });
        }
        const decision = String(req.body?.decision || '');
        const note = String(req.body?.note || '').trim();

        if (!['approved', 'needs_correction', 'rejected'].includes(decision)) {
          return res.status(400).json({ error: 'وضعیت بررسی نامعتبر است.' });
        }
        if ((decision === 'needs_correction' || decision === 'rejected') && note.length < 5) {
          return res.status(400).json({
            error: 'برای درخواست اصلاح یا رد پرونده، ثبت توضیح واضح برای راننده الزامی است.',
          });
        }

        const updated = await getStore().reviewDriver(
          driverId,
          req.adminUser!,
          decision as 'approved' | 'needs_correction' | 'rejected',
          note || 'تأیید بررسی فنی و مطابقت اولیه مدارک',
          getClientIp(req)
        );
        res.json({ driver: updated, message: 'نتیجه بررسی ثبت و در تاریخچه ممیزی ذخیره شد.' });
      } catch (err: unknown) {
        if (err instanceof Error && err.message === 'DRIVER_NOT_FOUND') {
          return res.status(404).json({ error: 'راننده یافت نشد.' });
        }
        console.error('Admin review driver error:', err);
        res.status(500).json({ error: 'ثبت نظر بررسی با خطا مواجه شد.' });
      }
    }
  );

  router.get('/admin/cities', requireAuth, requireAdmin(), async (_req, res) => {
    try {
      const list = await getStore().getAllCities();
      res.json({ cities: list });
    } catch (err) {
      console.error('Admin cities error:', err);
      res.status(500).json({ error: 'خطا در دریافت شهرها.' });
    }
  });

  router.post(
    '/admin/cities',
    requireAuth,
    requireAdmin('manage_cities'),
    async (req: AuthedRequest, res) => {
      try {
        const name = String(req.body?.name || '').trim();
        const province = String(req.body?.province || '').trim();
        const slug = String(req.body?.slug || '').trim().toLowerCase();

        if (name.length < 2 || province.length < 2 || !/^[a-z0-9-]+$/.test(slug)) {
          return res.status(400).json({
            error: 'نام شهر، استان و شناسه انگلیسی معتبر (حروف کوچک و خط تیره) را وارد کنید.',
          });
        }

        const city = await getStore().addCity(
          { name, province, slug },
          req.adminUser!,
          getClientIp(req)
        );
        res.status(201).json({ city, message: 'شهر جدید اضافه شد.' });
      } catch (err: unknown) {
        if (err instanceof Error && err.message === 'DUPLICATE_CITY') {
          return res.status(409).json({ error: 'این شهر یا شناسه قبلاً ثبت شده است.' });
        }
        console.error('Add city error:', err);
        res.status(500).json({ error: 'افزودن شهر با خطا مواجه شد.' });
      }
    }
  );

  router.patch(
    '/admin/cities/:id',
    requireAuth,
    requireAdmin('manage_cities'),
    async (req: AuthedRequest, res) => {
      try {
        const cityId = Number(req.params.id);
        if (!Number.isInteger(cityId) || cityId <= 0) {
          return res.status(400).json({ error: 'شناسه شهر معتبر نیست.' });
        }
        if (typeof req.body?.isActive !== 'boolean') {
          return res.status(400).json({ error: 'وضعیت فعال/غیرفعال شهر مشخص نیست.' });
        }
        const city = await getStore().toggleCity(
          cityId,
          req.body.isActive,
          req.adminUser!,
          getClientIp(req)
        );
        res.json({ city });
      } catch (err: unknown) {
        if (err instanceof Error && err.message === 'CITY_NOT_FOUND') {
          return res.status(404).json({ error: 'شهر مورد نظر یافت نشد.' });
        }
        console.error('Toggle city error:', err);
        res.status(500).json({ error: 'تغییر وضعیت شهر با خطا مواجه شد.' });
      }
    }
  );

  router.get('/admin/roles', requireAuth, requireAdmin('manage_admins'), async (_req, res) => {
    try {
      const roles = await getStore().listAdminRoles();
      res.json({ roles });
    } catch (err) {
      console.error('Admin roles error:', err);
      res.status(500).json({ error: 'خطا در دریافت نقش‌ها.' });
    }
  });

  router.get('/admin/users', requireAuth, requireAdmin('manage_admins'), async (_req, res) => {
    try {
      const usersList = await getStore().listAdminUsers();
      res.json({ adminUsers: usersList });
    } catch (err) {
      console.error('Admin users error:', err);
      res.status(500).json({ error: 'خطا در دریافت کاربران مدیریتی.' });
    }
  });

  router.post('/admin/users', requireAuth, requireAdmin('manage_admins'), async (req: AuthedRequest, res) => {
    try {
      const fullName = String(req.body?.fullName || '').trim();
      const phone = normalizeIranMobile(String(req.body?.phone || ''));
      const password = String(req.body?.password || '');
      const roleId = Number(req.body?.roleId);

      if (fullName.length < 3 || !isValidIranMobile(phone) || !Number.isInteger(roleId)) {
        return res.status(400).json({ error: 'اطلاعات مدیر (نام، موبایل معتبر و نقش) را کامل وارد کنید.' });
      }
      const pwCheck = validatePasswordStrength(password);
      if (!pwCheck.valid) {
        return res.status(400).json({ error: pwCheck.error });
      }

      const hash = await hashPassword(password);
      const created = await getStore().createAdminUser(
        { phone, passwordHash: hash, fullName, roleId },
        req.adminUser!,
        getClientIp(req)
      );
      res.status(201).json({ adminUser: created, message: 'کاربر مدیریتی جدید ایجاد شد.' });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'DUPLICATE_PHONE') {
        return res.status(409).json({ error: 'این شماره موبایل قبلاً در سامانه ثبت شده است.' });
      }
      if (err instanceof Error && err.message === 'ROLE_NOT_FOUND') {
        return res.status(400).json({ error: 'نقش مدیریتی انتخاب‌شده معتبر نیست.' });
      }
      console.error('Create admin user error:', err);
      res.status(500).json({ error: 'ایجاد کاربر مدیریتی با خطا مواجه شد.' });
    }
  });

  router.patch(
    '/admin/users/:id',
    requireAuth,
    requireAdmin('manage_admins'),
    async (req: AuthedRequest, res) => {
      try {
        const targetId = String(req.params.id);
        if (!isValidUuid(targetId)) {
          return res.status(400).json({ error: 'شناسه کاربر مدیریتی معتبر نیست.' });
        }
        if (typeof req.body?.isActive !== 'boolean') {
          return res.status(400).json({ error: 'وضعیت فعال‌سازی مدیر مشخص نیست.' });
        }
        const isActive = req.body.isActive;
        if (targetId === req.adminUser!.id && !isActive) {
          return res.status(400).json({ error: 'نمی‌توانید حساب فعال خودتان را غیرفعال کنید.' });
        }
        const updated = await getStore().toggleAdminActive(
          targetId,
          isActive,
          req.adminUser!,
          getClientIp(req)
        );
        res.json({ adminUser: updated });
      } catch (err: unknown) {
        if (err instanceof Error && err.message === 'ADMIN_NOT_FOUND') {
          return res.status(404).json({ error: 'کاربر مدیریتی یافت نشد.' });
        }
        console.error('Toggle admin user error:', err);
        res.status(500).json({ error: 'تغییر وضعیت مدیر با خطا مواجه شد.' });
      }
    }
  );

  router.get(
    '/admin/reports/moderators',
    requireAuth,
    requireAdmin('view_audit'),
    async (_req, res) => {
      try {
        const report = await getStore().getModeratorPerformance();
        res.json({ report });
      } catch (err) {
        console.error('Moderator report error:', err);
        res.status(500).json({ error: 'خطا در دریافت گزارش عملکرد مدیران.' });
      }
    }
  );

  router.get('/admin/audit-logs', requireAuth, requireAdmin('view_audit'), async (_req, res) => {
    try {
      const logs = await getStore().listAuditLogs(150);
      res.json({ logs });
    } catch (err) {
      console.error('Audit logs error:', err);
      res.status(500).json({ error: 'خطا در دریافت گزارش ممیزی.' });
    }
  });

  router.get('/admin/tickets', requireAuth, requireAdmin('manage_tickets'), async (_req, res) => {
    try {
      const tickets = await getStore().listAllTickets();
      res.json({ tickets });
    } catch (err) {
      console.error('Admin tickets error:', err);
      res.status(500).json({ error: 'خطا در دریافت تیکت‌ها.' });
    }
  });

  router.patch(
    '/admin/tickets/:id',
    requireAuth,
    requireAdmin('manage_tickets'),
    async (req: AuthedRequest, res) => {
      try {
        const ticketId = String(req.params.id);
        if (!isValidUuid(ticketId)) {
          return res.status(400).json({ error: 'شناسه تیکت معتبر نیست.' });
        }
        const status = String(req.body?.status || 'answered') as TicketStatus;
        const adminReply = String(req.body?.adminReply || '').trim();
        if (!['open', 'in_progress', 'answered', 'closed'].includes(status) || adminReply.length < 3) {
          return res.status(400).json({ error: 'وضعیت و متن پاسخ معتبر را وارد کنید.' });
        }
        const ticket = await getStore().replyTicket(
          ticketId,
          status,
          adminReply,
          req.adminUser!,
          getClientIp(req)
        );
        res.json({ ticket, message: 'پاسخ پشتیبانی ثبت و برای راننده ارسال شد.' });
      } catch (err: unknown) {
        if (err instanceof Error && err.message === 'TICKET_NOT_FOUND') {
          return res.status(404).json({ error: 'تیکت مورد نظر یافت نشد.' });
        }
        console.error('Reply ticket error:', err);
        res.status(500).json({ error: 'ثبت پاسخ تیکت با خطا مواجه شد.' });
      }
    }
  );

  router.put(
    '/admin/settings',
    requireAuth,
    requireAdmin('manage_settings'),
    async (req: AuthedRequest, res) => {
      try {
        const patch: Partial<SystemSettingsMap> = {};
        if (typeof req.body?.registrationOpen === 'boolean') {
          patch.registrationOpen = req.body.registrationOpen;
        }
        if (typeof req.body?.maintenanceMode === 'boolean') {
          patch.maintenanceMode = req.body.maintenanceMode;
        }
        if (typeof req.body?.maxQrSizeKb === 'number' && Number.isFinite(req.body.maxQrSizeKb)) {
          patch.maxQrSizeKb = Math.max(256, Math.min(5120, Math.round(req.body.maxQrSizeKb)));
        }
        if (typeof req.body?.supportPhone === 'string') {
          patch.supportPhone = req.body.supportPhone.trim();
        }
        if (typeof req.body?.publicNotice === 'string') {
          patch.publicNotice = req.body.publicNotice.trim();
        }

        const settings = await getStore().updateSettings(
          patch,
          req.auth!.userId,
          req.adminUser!.roleName,
          getClientIp(req)
        );
        res.json({ settings, message: 'تنظیمات سامانه به‌روزرسانی شد.' });
      } catch (err) {
        console.error('Update settings error:', err);
        res.status(500).json({ error: 'به‌روزرسانی تنظیمات با خطا مواجه شد.' });
      }
    }
  );

  return router;
}
