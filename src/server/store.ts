import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { and, desc, eq, or } from 'drizzle-orm';
import QRCode from 'qrcode';
import { getPostgresDb } from '../db/index.ts';
import { mergeDefinedSettings } from '../lib/validation.ts';
import {
  adminRoles,
  adminUsers,
  auditLogs,
  cities,
  driverDocuments,
  drivers,
  notifications,
  paymentProfiles,
  qrAssets,
  supportTickets,
  systemSettings,
  users,
  vehicles,
} from '../db/schema.ts';
import type {
  AdminPermission,
  AdminRoleItem,
  AdminStats,
  AdminUserItem,
  AuditLogItem,
  City,
  DriverDocumentSummary,
  DriverHistoryEntry,
  DriverRecord,
  ModeratorPerformanceRow,
  NotificationItem,
  PaymentProfile,
  QrAssetSummary,
  ReviewStatus,
  SupportTicketItem,
  SystemSettingsMap,
  TechnicalCheckDetails,
  TechnicalCheckStatus,
  TicketStatus,
  UserRole,
  UserSummary,
  VehicleInfo,
  VehicleType,
} from '../lib/types.ts';
import { sha256Hex } from './crypto.ts';
import { DEFAULT_SYSTEM_SETTINGS, SEED_ADMIN_ROLES, SEED_CITIES } from './seedData.ts';

export interface StoredUserRecord extends UserSummary {
  passwordHash: string;
}

export interface StoredQrAsset extends QrAssetSummary {
  storageKey: string;
  imageBase64: string;
}

export interface ContactMessageRecord {
  id: string;
  name: string;
  phone: string;
  message: string;
  createdAt: string;
}

interface SandboxDbState {
  users: StoredUserRecord[];
  cities: City[];
  adminRoles: AdminRoleItem[];
  adminUsers: AdminUserItem[];
  drivers: DriverRecord[];
  qrAssets: StoredQrAsset[];
  notifications: NotificationItem[];
  tickets: SupportTicketItem[];
  auditLogs: AuditLogItem[];
  settings: SystemSettingsMap;
  contactMessages: ContactMessageRecord[];
  sandboxSeeded: boolean;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const SANDBOX_FILE = path.join(DATA_DIR, 'kerayehchi-sandbox.json');

let writeQueue: Promise<void> = Promise.resolve();

function runLocked<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function createSampleQrBase64(payload: string): Promise<{ base64: string; size: number; sha: string }> {
  const buf = await QRCode.toBuffer(payload, {
    type: 'png',
    width: 360,
    margin: 3,
    errorCorrectionLevel: 'M',
  });
  return {
    base64: buf.toString('base64'),
    size: buf.length,
    sha: sha256Hex(buf),
  };
}

class SandboxStore {
  private state: SandboxDbState | null = null;

  private async ensureLoaded(): Promise<SandboxDbState> {
    if (this.state) return this.state;

    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (fs.existsSync(SANDBOX_FILE)) {
      try {
        const raw = fs.readFileSync(SANDBOX_FILE, 'utf8');
        this.state = JSON.parse(raw) as SandboxDbState;
        return this.state;
      } catch {
        // Reinitialize cleanly if corrupted
      }
    }

    const initialCities: City[] = SEED_CITIES.map((c, idx) => ({
      id: idx + 1,
      name: c.name,
      province: c.province,
      slug: c.slug,
      isActive: true,
      sortOrder: c.sortOrder,
    }));

    const initialRoles: AdminRoleItem[] = SEED_ADMIN_ROLES.map((r, idx) => ({
      id: idx + 1,
      name: r.name,
      titleFa: r.titleFa,
      permissions: r.permissions,
    }));

    this.state = {
      users: [],
      cities: initialCities,
      adminRoles: initialRoles,
      adminUsers: [],
      drivers: [],
      qrAssets: [],
      notifications: [],
      tickets: [],
      auditLogs: [],
      settings: { ...DEFAULT_SYSTEM_SETTINGS },
      contactMessages: [],
      sandboxSeeded: false,
    };

    await this.seedSandboxDriversInternal(this.state);
    this.persist();
    return this.state;
  }

  private async seedSandboxDriversInternal(s: SandboxDbState): Promise<void> {
    if (s.sandboxSeeded) return;
    const now = new Date().toISOString();

    const samples: Array<{
      phone: string;
      fullName: string;
      cardTitle: string;
      cityId: number;
      zone: string;
      status: ReviewStatus;
      note: string | null;
      plate: string;
      model: string;
      color: string;
      vType: VehicleType;
      link: string;
      qrPayload: string;
    }> = [
      {
        phone: '09120001001',
        fullName: 'رضا محمدی [آزمایشی]',
        cardTitle: 'تاکسی رضا محمدی',
        cityId: 1,
        zone: 'میدان انقلاب - ونک',
        status: 'pending',
        note: null,
        plate: '12-ت-345-ایران11',
        model: 'سمند سورن پلاس',
        color: 'زرد',
        vType: 'yellow_taxi',
        link: 'https://idpay.ir/taxi-reza-demo',
        qrPayload: 'https://idpay.ir/taxi-reza-demo',
      },
      {
        phone: '09150002002',
        fullName: 'حسین رضایی [آزمایشی]',
        cardTitle: 'تاکسی حسین رضایی',
        cityId: 2,
        zone: 'بلوار وکیل‌آباد',
        status: 'approved',
        note: 'تصویر QR خوانا و لینک با پروتکل امن بررسی شد.',
        plate: '44-ت-718-ایران12',
        model: 'پژو ۴۰۵',
        color: 'زرد',
        vType: 'line_taxi',
        link: 'https://zarinp.al/mashhad-taxi-demo',
        qrPayload: 'https://zarinp.al/mashhad-taxi-demo',
      },
      {
        phone: '09130003003',
        fullName: 'مهدی کریمی [آزمایشی]',
        cardTitle: 'ون شهری مهدی کریمی',
        cityId: 3,
        zone: 'میدان آزادی اصفهان',
        status: 'needs_correction',
        note: 'کد QR ارسالی از کوتاه‌کننده لینک استفاده کرده است؛ لطفاً نشانی مستقیم پرداخت بانکی ثبت شود.',
        plate: '28-ت-512-ایران13',
        model: 'ون وانا',
        color: 'سبز',
        vType: 'van',
        link: 'https://bit.ly/esf-van-demo',
        qrPayload: 'https://bit.ly/esf-van-demo',
      },
    ];

    for (const item of samples) {
      const userId = crypto.randomUUID();
      const driverId = crypto.randomUUID();
      const qr = await createSampleQrBase64(item.qrPayload);
      const qrId = crypto.randomUUID();

      s.users.push({
        id: userId,
        phone: item.phone,
        passwordHash: 'sandbox:disabled',
        role: 'driver',
        isActive: true,
        lastLoginAt: null,
        createdAt: now,
      });

      const qrSummary: QrAssetSummary = {
        id: qrId,
        driverId,
        mimeType: 'image/png',
        fileSizeBytes: qr.size,
        sha256Hash: qr.sha,
        decodedPayload: item.qrPayload,
        qrScanVerified: true,
        isCurrent: true,
        uploadedAt: now,
      };

      s.qrAssets.push({
        ...qrSummary,
        storageKey: `sandbox/qr/${qrId}.png`,
        imageBase64: qr.base64,
      });

      const cityObj = s.cities.find((c) => c.id === item.cityId);

      s.drivers.push({
        id: driverId,
        userId,
        phone: item.phone,
        fullName: item.fullName,
        cardDisplayTitle: item.cardTitle,
        nationalCodeLast4: '4321',
        cityId: item.cityId,
        cityName: cityObj?.name || 'تهران',
        activityZone: item.zone,
        reviewStatus: item.status,
        adminNote: item.note,
        reviewedBy: null,
        reviewedAt: item.status === 'pending' ? null : now,
        isSandbox: true,
        createdAt: now,
        updatedAt: now,
        vehicle: {
          id: crypto.randomUUID(),
          driverId,
          vehicleType: item.vType,
          modelName: item.model,
          color: item.color,
          plateNumber: item.plate,
          taxiCode: 'TX-402',
        },
        paymentProfile: {
          id: crypto.randomUUID(),
          driverId,
          paymentLink: item.link,
          linkDomain: new URL(item.link).hostname,
          technicalCheckStatus: item.status === 'needs_correction' ? 'warning' : 'valid',
          technicalCheckDetails: {
            linkValid: true,
            linkDomain: new URL(item.link).hostname,
            linkWarnings: item.status === 'needs_correction' ? ['استفاده از کوتاه‌کننده لینک شناسایی شد'] : [],
            linkErrors: [],
            qrDecoded: true,
            qrPayloadType: 'url',
            qrWarnings: [],
            qrErrors: [],
            checkedAt: now,
          },
          ownershipDisclaimerAccepted: true,
          ownershipVerificationStatus: 'unverified_self_declared',
          updatedAt: now,
        },
        currentQr: qrSummary,
        documents: [],
      });
    }

    s.tickets.push({
      id: crypto.randomUUID(),
      userId: s.drivers[0].userId,
      userPhone: s.drivers[0].phone,
      driverName: s.drivers[0].fullName,
      subject: 'سوال درباره ابعاد چاپ کارت روی پشت‌سری صندلی',
      category: 'print',
      message: 'سلام، آیا سایز A6 برای لمینت پشت صندلی مناسب است؟',
      status: 'open',
      adminReply: null,
      repliedBy: null,
      createdAt: now,
      updatedAt: now,
    });

    s.sandboxSeeded = true;
  }

  private persist() {
    if (!this.state) return;
    const tmp = `${SANDBOX_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmp, SANDBOX_FILE);
  }

  async getModeInfo() {
    const s = await this.ensureLoaded();
    return {
      isSandboxMode: true,
      databaseConfigured: false,
      hasAdmin: s.adminUsers.length > 0,
    };
  }

  async getPublicCities(): Promise<City[]> {
    const s = await this.ensureLoaded();
    return s.cities.filter((c) => c.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async getAllCities(): Promise<City[]> {
    const s = await this.ensureLoaded();
    return [...s.cities].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async getSettings(): Promise<SystemSettingsMap> {
    const s = await this.ensureLoaded();
    return { ...s.settings };
  }

  async updateSettings(
    partial: Partial<SystemSettingsMap>,
    actorUserId: string,
    actorRole: string,
    ip: string
  ): Promise<SystemSettingsMap> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const before = { ...s.settings };
      s.settings = mergeDefinedSettings(s.settings, partial);
      s.auditLogs.unshift({
        id: String(s.auditLogs.length + 1),
        actorUserId,
        actorRole,
        action: 'UPDATE_SYSTEM_SETTINGS',
        entityType: 'system_settings',
        entityId: 'global',
        beforeState: before as unknown as Record<string, unknown>,
        afterState: s.settings as unknown as Record<string, unknown>,
        reason: 'به‌روزرسانی تنظیمات عمومی سامانه',
        ipAddress: ip,
        createdAt: new Date().toISOString(),
      });
      this.persist();
      return { ...s.settings };
    });
  }

  async findUserByPhone(phone: string): Promise<StoredUserRecord | null> {
    const s = await this.ensureLoaded();
    return s.users.find((u) => u.phone === phone) || null;
  }

  async findUserById(id: string): Promise<StoredUserRecord | null> {
    const s = await this.ensureLoaded();
    return s.users.find((u) => u.id === id) || null;
  }

  async updateUserPassword(userId: string, passwordHash: string): Promise<void> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const user = s.users.find((u) => u.id === userId);
      if (user) {
        user.passwordHash = passwordHash;
        this.persist();
      }
    });
  }

  async updateLastLogin(userId: string): Promise<void> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const user = s.users.find((u) => u.id === userId);
      if (user) {
        user.lastLoginAt = new Date().toISOString();
        this.persist();
      }
    });
  }

  async registerDriver(phone: string, passwordHash: string, fullName: string): Promise<{
    user: UserSummary;
    driver: DriverRecord;
  }> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      if (s.users.some((u) => u.phone === phone)) {
        throw new Error('DUPLICATE_PHONE');
      }
      const now = new Date().toISOString();
      const userId = crypto.randomUUID();
      const driverId = crypto.randomUUID();

      const storedUser: StoredUserRecord = {
        id: userId,
        phone,
        passwordHash,
        role: 'driver',
        isActive: true,
        lastLoginAt: now,
        createdAt: now,
      };
      s.users.push(storedUser);

      const driver: DriverRecord = {
        id: driverId,
        userId,
        phone,
        fullName,
        cardDisplayTitle: fullName,
        nationalCodeLast4: null,
        cityId: null,
        cityName: null,
        activityZone: null,
        reviewStatus: 'draft',
        adminNote: null,
        reviewedBy: null,
        reviewedAt: null,
        isSandbox: true,
        createdAt: now,
        updatedAt: now,
        vehicle: null,
        paymentProfile: null,
        currentQr: null,
        documents: [],
      };
      s.drivers.push(driver);

      s.notifications.unshift({
        id: crypto.randomUUID(),
        userId,
        title: 'خوش آمدید به کرایه‌چی',
        message: 'حساب راننده شما ساخته شد. لطفاً اطلاعات شخصی، خودرو و QR بانکی خود را تکمیل کنید.',
        type: 'info',
        isRead: false,
        createdAt: now,
      });

      this.persist();
      const { passwordHash: _ph, ...userSummary } = storedUser;
      return { user: userSummary, driver };
    });
  }

  async bootstrapFirstAdmin(
    phone: string,
    passwordHash: string,
    fullName: string,
    ip: string
  ): Promise<{ user: UserSummary; admin: AdminUserItem }> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      if (s.adminUsers.length > 0) {
        throw new Error('ADMIN_ALREADY_EXISTS');
      }
      if (s.users.some((u) => u.phone === phone)) {
        throw new Error('DUPLICATE_PHONE');
      }
      const superRole = s.adminRoles.find((r) => r.name === 'super_admin') || s.adminRoles[0];
      const now = new Date().toISOString();
      const userId = crypto.randomUUID();
      const adminId = crypto.randomUUID();

      const storedUser: StoredUserRecord = {
        id: userId,
        phone,
        passwordHash,
        role: 'admin',
        isActive: true,
        lastLoginAt: now,
        createdAt: now,
      };
      s.users.push(storedUser);

      const admin: AdminUserItem = {
        id: adminId,
        userId,
        phone,
        fullName,
        roleId: superRole.id,
        roleName: superRole.name,
        roleTitleFa: superRole.titleFa,
        permissions: superRole.permissions,
        isActive: true,
        createdAt: now,
      };
      s.adminUsers.push(admin);

      s.auditLogs.unshift({
        id: String(s.auditLogs.length + 1),
        actorUserId: userId,
        actorName: fullName,
        actorRole: superRole.name,
        action: 'BOOTSTRAP_SUPER_ADMIN',
        entityType: 'admin_users',
        entityId: adminId,
        beforeState: null,
        afterState: { phone, fullName, role: superRole.name },
        reason: 'راه‌اندازی نخستین مدیر کل سامانه دستیار تاکسی',
        ipAddress: ip,
        createdAt: now,
      });

      this.persist();
      const { passwordHash: _ph, ...userSummary } = storedUser;
      return { user: userSummary, admin };
    });
  }

  async getAdminByUserId(userId: string): Promise<AdminUserItem | null> {
    const s = await this.ensureLoaded();
    return s.adminUsers.find((a) => a.userId === userId) || null;
  }

  async getDriverByUserId(userId: string): Promise<DriverRecord | null> {
    const s = await this.ensureLoaded();
    const d = s.drivers.find((item) => item.userId === userId);
    return d ? this.enrichDriver(s, d) : null;
  }

  async getDriverById(driverId: string): Promise<DriverRecord | null> {
    const s = await this.ensureLoaded();
    const d = s.drivers.find((item) => item.id === driverId);
    return d ? this.enrichDriver(s, d) : null;
  }

  private enrichDriver(s: SandboxDbState, d: DriverRecord): DriverRecord {
    const city = s.cities.find((c) => c.id === d.cityId);
    return {
      ...d,
      cityName: city ? city.name : null,
    };
  }

  async updateDriverProfile(
    userId: string,
    input: {
      fullName: string;
      cardDisplayTitle: string;
      nationalCodeLast4: string | null;
      cityId: number;
      activityZone: string;
      vehicleType: VehicleType;
      modelName: string;
      color: string;
      plateNumber: string;
      taxiCode: string | null;
    }
  ): Promise<DriverRecord> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const driver = s.drivers.find((d) => d.userId === userId);
      if (!driver) throw new Error('DRIVER_NOT_FOUND');

      const duplicatePlate = s.drivers.find(
        (d) => d.id !== driver.id && d.vehicle?.plateNumber === input.plateNumber
      );
      if (duplicatePlate) {
        throw new Error('DUPLICATE_PLATE');
      }

      const city = s.cities.find((c) => c.id === input.cityId && c.isActive);
      if (!city) throw new Error('INVALID_CITY');

      const now = new Date().toISOString();
      driver.fullName = input.fullName;
      driver.cardDisplayTitle = input.cardDisplayTitle || input.fullName;
      driver.nationalCodeLast4 = input.nationalCodeLast4;
      driver.cityId = input.cityId;
      driver.cityName = city.name;
      driver.activityZone = input.activityZone;
      driver.updatedAt = now;

      driver.vehicle = {
        id: driver.vehicle?.id || crypto.randomUUID(),
        driverId: driver.id,
        vehicleType: input.vehicleType,
        modelName: input.modelName,
        color: input.color,
        plateNumber: input.plateNumber,
        taxiCode: input.taxiCode,
      };

      this.persist();
      return this.enrichDriver(s, driver);
    });
  }

  async updateDriverPayment(
    userId: string,
    input: {
      paymentLink: string;
      linkDomain: string | null;
      technicalCheckStatus: TechnicalCheckStatus;
      technicalCheckDetails: TechnicalCheckDetails;
      ownershipDisclaimerAccepted: boolean;
    }
  ): Promise<DriverRecord> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const driver = s.drivers.find((d) => d.userId === userId);
      if (!driver) throw new Error('DRIVER_NOT_FOUND');

      const now = new Date().toISOString();
      driver.paymentProfile = {
        id: driver.paymentProfile?.id || crypto.randomUUID(),
        driverId: driver.id,
        paymentLink: input.paymentLink,
        linkDomain: input.linkDomain,
        technicalCheckStatus: input.technicalCheckStatus,
        technicalCheckDetails: input.technicalCheckDetails,
        ownershipDisclaimerAccepted: input.ownershipDisclaimerAccepted,
        ownershipVerificationStatus: 'unverified_self_declared',
        updatedAt: now,
      };
      driver.updatedAt = now;

      this.persist();
      return this.enrichDriver(s, driver);
    });
  }

  async saveDriverQrAsset(
    userId: string,
    input: {
      mimeType: string;
      fileSizeBytes: number;
      sha256Hash: string;
      imageBase64: string;
      decodedPayload: string | null;
      qrScanVerified: boolean;
      technicalCheckStatus: TechnicalCheckStatus;
      technicalCheckDetails: TechnicalCheckDetails;
    }
  ): Promise<{ driver: DriverRecord; qrAsset: QrAssetSummary }> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const driver = s.drivers.find((d) => d.userId === userId);
      if (!driver) throw new Error('DRIVER_NOT_FOUND');

      for (const a of s.qrAssets) {
        if (a.driverId === driver.id) a.isCurrent = false;
      }

      const now = new Date().toISOString();
      const assetId = crypto.randomUUID();
      const summary: QrAssetSummary = {
        id: assetId,
        driverId: driver.id,
        mimeType: input.mimeType,
        fileSizeBytes: input.fileSizeBytes,
        sha256Hash: input.sha256Hash,
        decodedPayload: input.decodedPayload,
        qrScanVerified: input.qrScanVerified,
        isCurrent: true,
        uploadedAt: now,
      };

      s.qrAssets.push({
        ...summary,
        storageKey: `private/qr/${driver.id}/${assetId}`,
        imageBase64: input.imageBase64,
      });

      driver.currentQr = summary;
      if (driver.paymentProfile) {
        driver.paymentProfile.technicalCheckStatus = input.technicalCheckStatus;
        driver.paymentProfile.technicalCheckDetails = input.technicalCheckDetails;
        driver.paymentProfile.updatedAt = now;
      }
      driver.updatedAt = now;

      this.persist();
      return { driver: this.enrichDriver(s, driver), qrAsset: summary };
    });
  }

  async getQrAssetById(assetId: string): Promise<StoredQrAsset | null> {
    const s = await this.ensureLoaded();
    return s.qrAssets.find((a) => a.id === assetId) || null;
  }

  async submitDriverForReview(userId: string, ip: string): Promise<DriverRecord> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const driver = s.drivers.find((d) => d.userId === userId);
      if (!driver) throw new Error('DRIVER_NOT_FOUND');

      const prev = driver.reviewStatus;
      const now = new Date().toISOString();
      driver.reviewStatus = 'pending';
      driver.adminNote = null;
      driver.updatedAt = now;

      s.auditLogs.unshift({
        id: String(s.auditLogs.length + 1),
        actorUserId: userId,
        actorName: driver.fullName,
        actorRole: 'driver',
        action: 'DRIVER_SUBMIT_REVIEW',
        entityType: 'drivers',
        entityId: driver.id,
        beforeState: { reviewStatus: prev },
        afterState: { reviewStatus: 'pending' },
        reason: 'ارسال پرونده برای بررسی در دستیار تاکسی',
        ipAddress: ip,
        createdAt: now,
      });

      s.notifications.unshift({
        id: crypto.randomUUID(),
        userId,
        title: 'درخواست شما ثبت شد',
        message: 'پرونده و QR پرداخت شما برای بررسی کارشناسان دستیار تاکسی ارسال شد.',
        type: 'info',
        isRead: false,
        createdAt: now,
      });

      this.persist();
      return this.enrichDriver(s, driver);
    });
  }

  async getDriverHistory(driverId: string): Promise<DriverHistoryEntry[]> {
    const s = await this.ensureLoaded();
    return s.auditLogs
      .filter((log) => log.entityType === 'drivers' && log.entityId === driverId)
      .map((log) => ({
        id: log.id,
        action: log.action,
        statusFrom: (log.beforeState?.reviewStatus as ReviewStatus) || null,
        statusTo: (log.afterState?.reviewStatus as ReviewStatus) || null,
        note: log.reason,
        actorRole: log.actorRole,
        createdAt: log.createdAt,
      }));
  }

  async getNotifications(userId: string): Promise<NotificationItem[]> {
    const s = await this.ensureLoaded();
    return s.notifications.filter((n) => n.userId === userId);
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<void> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const item = s.notifications.find((n) => n.id === notificationId && n.userId === userId);
      if (item) {
        item.isRead = true;
        this.persist();
      }
    });
  }

  async getUserTickets(userId: string): Promise<SupportTicketItem[]> {
    const s = await this.ensureLoaded();
    return s.tickets.filter((t) => t.userId === userId);
  }

  async createTicket(
    userId: string,
    input: { subject: string; category: string; message: string }
  ): Promise<SupportTicketItem> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const user = s.users.find((u) => u.id === userId);
      const driver = s.drivers.find((d) => d.userId === userId);
      const now = new Date().toISOString();
      const ticket: SupportTicketItem = {
        id: crypto.randomUUID(),
        userId,
        userPhone: user?.phone,
        driverName: driver?.fullName || null,
        subject: input.subject,
        category: input.category,
        message: input.message,
        status: 'open',
        adminReply: null,
        repliedBy: null,
        createdAt: now,
        updatedAt: now,
      };
      s.tickets.unshift(ticket);
      this.persist();
      return ticket;
    });
  }

  async getAdminStats(): Promise<AdminStats> {
    const s = await this.ensureLoaded();
    return {
      totalDrivers: s.drivers.length,
      activeDrivers: s.drivers.filter((d) => d.reviewStatus === 'approved').length,
      newRequests: s.drivers.filter((d) => d.reviewStatus === 'draft').length,
      pendingReview: s.drivers.filter((d) => d.reviewStatus === 'pending').length,
      needsCorrection: s.drivers.filter((d) => d.reviewStatus === 'needs_correction').length,
      approvedDrivers: s.drivers.filter((d) => d.reviewStatus === 'approved').length,
      rejectedDrivers: s.drivers.filter((d) => d.reviewStatus === 'rejected').length,
      openTickets: s.tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
    };
  }

  async listDriversForAdmin(filters: {
    cityId?: number;
    status?: string;
    search?: string;
  }): Promise<DriverRecord[]> {
    const s = await this.ensureLoaded();
    return s.drivers
      .map((d) => this.enrichDriver(s, d))
      .filter((d) => {
        if (filters.cityId && d.cityId !== filters.cityId) return false;
        if (filters.status && filters.status !== 'all' && d.reviewStatus !== filters.status) {
          return false;
        }
        if (filters.search?.trim()) {
          const q = filters.search.trim().toLowerCase();
          const haystack = [
            d.fullName,
            d.phone,
            d.vehicle?.plateNumber || '',
            d.cityName || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async reviewDriver(
    driverId: string,
    adminUser: AdminUserItem,
    decision: 'approved' | 'needs_correction' | 'rejected',
    note: string,
    ip: string
  ): Promise<DriverRecord> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const driver = s.drivers.find((d) => d.id === driverId);
      if (!driver) throw new Error('DRIVER_NOT_FOUND');

      const beforeStatus = driver.reviewStatus;
      const now = new Date().toISOString();
      driver.reviewStatus = decision;
      driver.adminNote = note;
      driver.reviewedBy = adminUser.id;
      driver.reviewedAt = now;
      driver.updatedAt = now;

      const actionLabel =
        decision === 'approved'
          ? 'ADMIN_APPROVE_DRIVER'
          : decision === 'needs_correction'
            ? 'ADMIN_REQUEST_CORRECTION'
            : 'ADMIN_REJECT_DRIVER';

      s.auditLogs.unshift({
        id: String(s.auditLogs.length + 1),
        actorUserId: adminUser.userId,
        actorName: adminUser.fullName,
        actorRole: adminUser.roleName,
        action: actionLabel,
        entityType: 'drivers',
        entityId: driver.id,
        beforeState: { reviewStatus: beforeStatus },
        afterState: { reviewStatus: decision },
        reason: note,
        ipAddress: ip,
        createdAt: now,
      });

      const notifTitle =
        decision === 'approved'
          ? 'کارت کرایه‌چی شما تأیید شد'
          : decision === 'needs_correction'
            ? 'نیاز به اصلاح اطلاعات پرونده'
            : 'درخواست شما تأیید نشد';

      const notifMsg =
        decision === 'approved'
          ? `پرونده شما با موفقیت بررسی و تأیید شد. اکنون می‌توانید کارت QR خود را دانلود و چاپ کنید. ${note ? `توضیح: ${note}` : ''}`
          : `پیام کارشناس دستیار تاکسی: ${note}`;

      s.notifications.unshift({
        id: crypto.randomUUID(),
        userId: driver.userId,
        title: notifTitle,
        message: notifMsg,
        type: decision === 'approved' ? 'success' : decision === 'needs_correction' ? 'warning' : 'error',
        isRead: false,
        createdAt: now,
      });

      this.persist();
      return this.enrichDriver(s, driver);
    });
  }

  async addCity(
    input: { name: string; province: string; slug: string },
    adminUser: AdminUserItem,
    ip: string
  ): Promise<City> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      if (s.cities.some((c) => c.name === input.name || c.slug === input.slug)) {
        throw new Error('DUPLICATE_CITY');
      }
      const nextId = s.cities.reduce((m, c) => Math.max(m, c.id), 0) + 1;
      const city: City = {
        id: nextId,
        name: input.name,
        province: input.province,
        slug: input.slug,
        isActive: true,
        sortOrder: nextId,
      };
      s.cities.push(city);
      s.auditLogs.unshift({
        id: String(s.auditLogs.length + 1),
        actorUserId: adminUser.userId,
        actorName: adminUser.fullName,
        actorRole: adminUser.roleName,
        action: 'CREATE_CITY',
        entityType: 'cities',
        entityId: String(city.id),
        beforeState: null,
        afterState: city as unknown as Record<string, unknown>,
        reason: `افزودن شهر ${city.name}`,
        ipAddress: ip,
        createdAt: new Date().toISOString(),
      });
      this.persist();
      return city;
    });
  }

  async toggleCity(
    cityId: number,
    isActive: boolean,
    adminUser: AdminUserItem,
    ip: string
  ): Promise<City> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const city = s.cities.find((c) => c.id === cityId);
      if (!city) throw new Error('CITY_NOT_FOUND');
      const prev = city.isActive;
      city.isActive = isActive;
      s.auditLogs.unshift({
        id: String(s.auditLogs.length + 1),
        actorUserId: adminUser.userId,
        actorName: adminUser.fullName,
        actorRole: adminUser.roleName,
        action: 'TOGGLE_CITY_STATUS',
        entityType: 'cities',
        entityId: String(city.id),
        beforeState: { isActive: prev },
        afterState: { isActive },
        reason: `${isActive ? 'فعال‌سازی' : 'غیرفعال‌سازی'} شهر ${city.name}`,
        ipAddress: ip,
        createdAt: new Date().toISOString(),
      });
      this.persist();
      return city;
    });
  }

  async listAdminRoles(): Promise<AdminRoleItem[]> {
    const s = await this.ensureLoaded();
    return [...s.adminRoles];
  }

  async listAdminUsers(): Promise<AdminUserItem[]> {
    const s = await this.ensureLoaded();
    return [...s.adminUsers];
  }

  async createAdminUser(
    input: { phone: string; passwordHash: string; fullName: string; roleId: number },
    actor: AdminUserItem,
    ip: string
  ): Promise<AdminUserItem> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      if (s.users.some((u) => u.phone === input.phone)) {
        throw new Error('DUPLICATE_PHONE');
      }
      const role = s.adminRoles.find((r) => r.id === input.roleId);
      if (!role) throw new Error('ROLE_NOT_FOUND');

      const now = new Date().toISOString();
      const userId = crypto.randomUUID();
      const adminId = crypto.randomUUID();

      s.users.push({
        id: userId,
        phone: input.phone,
        passwordHash: input.passwordHash,
        role: 'admin',
        isActive: true,
        lastLoginAt: null,
        createdAt: now,
      });

      const created: AdminUserItem = {
        id: adminId,
        userId,
        phone: input.phone,
        fullName: input.fullName,
        roleId: role.id,
        roleName: role.name,
        roleTitleFa: role.titleFa,
        permissions: role.permissions,
        isActive: true,
        createdAt: now,
      };
      s.adminUsers.push(created);

      s.auditLogs.unshift({
        id: String(s.auditLogs.length + 1),
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorRole: actor.roleName,
        action: 'CREATE_ADMIN_USER',
        entityType: 'admin_users',
        entityId: adminId,
        beforeState: null,
        afterState: { phone: input.phone, fullName: input.fullName, role: role.name },
        reason: `ایجاد کاربر مدیریتی ${input.fullName}`,
        ipAddress: ip,
        createdAt: now,
      });

      this.persist();
      return created;
    });
  }

  async toggleAdminActive(
    adminId: string,
    isActive: boolean,
    actor: AdminUserItem,
    ip: string
  ): Promise<AdminUserItem> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const target = s.adminUsers.find((a) => a.id === adminId);
      if (!target) throw new Error('ADMIN_NOT_FOUND');
      const prev = target.isActive;
      target.isActive = isActive;
      const user = s.users.find((u) => u.id === target.userId);
      if (user) user.isActive = isActive;

      s.auditLogs.unshift({
        id: String(s.auditLogs.length + 1),
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorRole: actor.roleName,
        action: 'TOGGLE_ADMIN_STATUS',
        entityType: 'admin_users',
        entityId: adminId,
        beforeState: { isActive: prev },
        afterState: { isActive },
        reason: `${isActive ? 'فعال‌سازی' : 'تعلیق'} مدیر ${target.fullName}`,
        ipAddress: ip,
        createdAt: new Date().toISOString(),
      });

      this.persist();
      return target;
    });
  }

  async listAllTickets(): Promise<SupportTicketItem[]> {
    const s = await this.ensureLoaded();
    return [...s.tickets];
  }

  async replyTicket(
    ticketId: string,
    status: TicketStatus,
    adminReply: string,
    actor: AdminUserItem,
    ip: string
  ): Promise<SupportTicketItem> {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const ticket = s.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw new Error('TICKET_NOT_FOUND');

      const prevStatus = ticket.status;
      const now = new Date().toISOString();
      ticket.status = status;
      ticket.adminReply = adminReply;
      ticket.repliedBy = actor.id;
      ticket.updatedAt = now;

      s.notifications.unshift({
        id: crypto.randomUUID(),
        userId: ticket.userId,
        title: `پاسخ پشتیبانی: ${ticket.subject}`,
        message: adminReply,
        type: 'info',
        isRead: false,
        createdAt: now,
      });

      s.auditLogs.unshift({
        id: String(s.auditLogs.length + 1),
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorRole: actor.roleName,
        action: 'REPLY_SUPPORT_TICKET',
        entityType: 'support_tickets',
        entityId: ticketId,
        beforeState: { status: prevStatus },
        afterState: { status },
        reason: 'پاسخ به تیکت پشتیبانی راننده',
        ipAddress: ip,
        createdAt: now,
      });

      this.persist();
      return ticket;
    });
  }

  async listAuditLogs(limit = 100): Promise<AuditLogItem[]> {
    const s = await this.ensureLoaded();
    return s.auditLogs.slice(0, limit);
  }

  async getModeratorPerformance(): Promise<ModeratorPerformanceRow[]> {
    const s = await this.ensureLoaded();
    return s.adminUsers.map((admin) => {
      const actions = s.auditLogs.filter((l) => l.actorUserId === admin.userId);
      return {
        adminUserId: admin.id,
        fullName: admin.fullName,
        roleTitleFa: admin.roleTitleFa,
        approvedCount: actions.filter((a) => a.action === 'ADMIN_APPROVE_DRIVER').length,
        correctionCount: actions.filter((a) => a.action === 'ADMIN_REQUEST_CORRECTION').length,
        rejectedCount: actions.filter((a) => a.action === 'ADMIN_REJECT_DRIVER').length,
        totalReviews: actions.filter((a) =>
          ['ADMIN_APPROVE_DRIVER', 'ADMIN_REQUEST_CORRECTION', 'ADMIN_REJECT_DRIVER'].includes(
            a.action
          )
        ).length,
      };
    });
  }

  async saveContactMessage(input: { name: string; phone: string; message: string }) {
    return runLocked(async () => {
      const s = await this.ensureLoaded();
      const record: ContactMessageRecord = {
        id: crypto.randomUUID(),
        name: input.name,
        phone: input.phone,
        message: input.message,
        createdAt: new Date().toISOString(),
      };
      s.contactMessages.unshift(record);
      this.persist();
      return record;
    });
  }
}

class PostgresStore {
  private initialized = false;
  private bootstrapPromise: Promise<void> | null = null;

  private async ensureBootstrapped() {
    if (this.initialized) return;
    if (!this.bootstrapPromise) {
      this.bootstrapPromise = this.runBootstrap().catch((err) => {
        this.bootstrapPromise = null;
        throw err;
      });
    }
    await this.bootstrapPromise;
  }

  private async runBootstrap() {
    const pgConn = getPostgresDb();
    if (!pgConn) throw new Error('DATABASE_URL_MISSING');
    const { pool, db } = pgConn;

    // Ensure tables exist idempotently when connecting to a fresh Neon DB
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        phone VARCHAR(11) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role VARCHAR(20) NOT NULL DEFAULT 'driver',
        is_active BOOLEAN NOT NULL DEFAULT true,
        last_login_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS cities (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL UNIQUE,
        province VARCHAR(100) NOT NULL,
        slug VARCHAR(100) NOT NULL UNIQUE,
        is_active BOOLEAN NOT NULL DEFAULT true,
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS admin_roles (
        id SERIAL PRIMARY KEY,
        name VARCHAR(50) NOT NULL UNIQUE,
        title_fa VARCHAR(100) NOT NULL,
        permissions JSONB NOT NULL
      );
      CREATE TABLE IF NOT EXISTS admin_users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
        role_id INTEGER NOT NULL REFERENCES admin_roles(id) ON DELETE RESTRICT,
        full_name VARCHAR(120) NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS drivers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
        full_name VARCHAR(120) NOT NULL,
        card_display_title VARCHAR(120),
        national_code_last4 CHAR(4),
        city_id INTEGER REFERENCES cities(id) ON DELETE SET NULL,
        activity_zone VARCHAR(150),
        review_status VARCHAR(30) NOT NULL DEFAULT 'draft',
        admin_note TEXT,
        reviewed_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
        reviewed_at TIMESTAMPTZ,
        is_sandbox BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS vehicles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        driver_id UUID NOT NULL UNIQUE REFERENCES drivers(id) ON DELETE CASCADE,
        vehicle_type VARCHAR(40) NOT NULL DEFAULT 'yellow_taxi',
        model_name VARCHAR(80) NOT NULL,
        color VARCHAR(50) NOT NULL,
        plate_number VARCHAR(40) NOT NULL UNIQUE,
        taxi_code VARCHAR(40),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS payment_profiles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        driver_id UUID NOT NULL UNIQUE REFERENCES drivers(id) ON DELETE CASCADE,
        payment_link TEXT NOT NULL,
        link_domain VARCHAR(255),
        technical_check_status VARCHAR(30) NOT NULL DEFAULT 'unchecked',
        technical_check_details JSONB,
        ownership_disclaimer_accepted BOOLEAN NOT NULL DEFAULT false,
        ownership_verification_status VARCHAR(40) NOT NULL DEFAULT 'unverified_self_declared',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS qr_assets (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        driver_id UUID NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
        storage_key TEXT NOT NULL,
        image_base64 TEXT NOT NULL,
        mime_type VARCHAR(40) NOT NULL,
        file_size_bytes INTEGER NOT NULL,
        sha256_hash CHAR(64) NOT NULL,
        decoded_payload TEXT,
        qr_scan_verified BOOLEAN NOT NULL DEFAULT false,
        is_current BOOLEAN NOT NULL DEFAULT true,
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS driver_documents (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        driver_id UUID NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
        doc_type VARCHAR(40) NOT NULL,
        storage_key TEXT NOT NULL,
        mime_type VARCHAR(40) NOT NULL,
        file_size_bytes INTEGER NOT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'pending',
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS notifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(160) NOT NULL,
        message TEXT NOT NULL,
        type VARCHAR(20) NOT NULL DEFAULT 'info',
        is_read BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS support_tickets (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        subject VARCHAR(160) NOT NULL,
        category VARCHAR(60) NOT NULL DEFAULT 'general',
        message TEXT NOT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'open',
        admin_reply TEXT,
        replied_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS audit_logs (
        id BIGSERIAL PRIMARY KEY,
        actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        actor_role VARCHAR(40) NOT NULL,
        action VARCHAR(80) NOT NULL,
        entity_type VARCHAR(60) NOT NULL,
        entity_id VARCHAR(120) NOT NULL,
        before_state JSONB,
        after_state JSONB,
        reason TEXT,
        ip_address VARCHAR(64),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS system_settings (
        key VARCHAR(80) PRIMARY KEY,
        value JSONB NOT NULL,
        description TEXT,
        updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // Rename the former brand in text that is already stored (safe to run repeatedly)
    const oldBrand = '\u06a9\u0631\u0627\u06cc\u0647\u06cc\u0627\u0631';
    const newBrand = '\u06a9\u0631\u0627\u06cc\u0647\u200c\u0686\u06cc';
    const oldLike = `%${oldBrand}%`;
    await pool.query(
      `UPDATE notifications SET title = replace(title, $1, $2), message = replace(message, $1, $2)
       WHERE title LIKE $3 OR message LIKE $3`,
      [oldBrand, newBrand, oldLike]
    );
    await pool.query(
      `UPDATE system_settings SET value = replace(value::text, $1, $2)::jsonb,
       description = replace(description, $1, $2)
       WHERE value::text LIKE $3 OR description LIKE $3`,
      [oldBrand, newBrand, oldLike]
    );

    const existingCities = await db.select().from(cities).limit(1);
    if (existingCities.length === 0) {
      for (const c of SEED_CITIES) {
        await db.insert(cities).values(c).onConflictDoNothing();
      }
    }

    const existingRoles = await db.select().from(adminRoles).limit(1);
    if (existingRoles.length === 0) {
      for (const r of SEED_ADMIN_ROLES) {
        await db
          .insert(adminRoles)
          .values({ name: r.name, titleFa: r.titleFa, permissions: r.permissions })
          .onConflictDoNothing();
      }
    }

    const existingSetting = await db.select().from(systemSettings).limit(1);
    if (existingSetting.length === 0) {
      await db
        .insert(systemSettings)
        .values({
          key: 'global',
          value: DEFAULT_SYSTEM_SETTINGS,
          description: 'تنظیمات عمومی سامانه کرایه‌چی',
        })
        .onConflictDoNothing();
    }

    this.initialized = true;
  }

  private getDb() {
    const conn = getPostgresDb();
    if (!conn) throw new Error('DATABASE_URL_MISSING');
    return conn.db;
  }

  async getModeInfo() {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const admins = await db.select({ id: adminUsers.id }).from(adminUsers).limit(1);
    return {
      isSandboxMode: false,
      databaseConfigured: true,
      hasAdmin: admins.length > 0,
    };
  }

  async getPublicCities(): Promise<City[]> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    return db.select().from(cities).where(eq(cities.isActive, true)).orderBy(cities.sortOrder);
  }

  async getAllCities(): Promise<City[]> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    return db.select().from(cities).orderBy(cities.sortOrder);
  }

  async getSettings(): Promise<SystemSettingsMap> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db.select().from(systemSettings).where(eq(systemSettings.key, 'global'));
    if (rows[0]?.value) {
      return { ...DEFAULT_SYSTEM_SETTINGS, ...(rows[0].value as Partial<SystemSettingsMap>) };
    }
    return { ...DEFAULT_SYSTEM_SETTINGS };
  }

  async updateSettings(
    partial: Partial<SystemSettingsMap>,
    actorUserId: string,
    actorRole: string,
    ip: string
  ): Promise<SystemSettingsMap> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const before = await this.getSettings();
    const next = mergeDefinedSettings(before, partial);
    await db
      .insert(systemSettings)
      .values({ key: 'global', value: next, updatedBy: actorUserId, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: { value: next, updatedBy: actorUserId, updatedAt: new Date() },
      });

    await db.insert(auditLogs).values({
      actorUserId,
      actorRole,
      action: 'UPDATE_SYSTEM_SETTINGS',
      entityType: 'system_settings',
      entityId: 'global',
      beforeState: before as unknown as Record<string, unknown>,
      afterState: next as unknown as Record<string, unknown>,
      reason: 'به‌روزرسانی تنظیمات عمومی سامانه',
      ipAddress: ip,
    });
    return next;
  }

  async findUserByPhone(phone: string): Promise<StoredUserRecord | null> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db.select().from(users).where(eq(users.phone, phone)).limit(1);
    const u = rows[0];
    if (!u) return null;
    return {
      id: u.id,
      phone: u.phone,
      passwordHash: u.passwordHash,
      role: u.role as UserRole,
      isActive: u.isActive,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      createdAt: u.createdAt.toISOString(),
    };
  }

  async findUserById(id: string): Promise<StoredUserRecord | null> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    const u = rows[0];
    if (!u) return null;
    return {
      id: u.id,
      phone: u.phone,
      passwordHash: u.passwordHash,
      role: u.role as UserRole,
      isActive: u.isActive,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      createdAt: u.createdAt.toISOString(),
    };
  }

  async updateUserPassword(userId: string, passwordHash: string): Promise<void> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    await db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  async updateLastLogin(userId: string): Promise<void> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
  }

  async registerDriver(phone: string, passwordHash: string, fullName: string) {
    await this.ensureBootstrapped();
    const db = this.getDb();

    const { createdUser, createdDriver } = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.phone, phone))
        .limit(1);
      if (existing.length > 0) throw new Error('DUPLICATE_PHONE');

      const [u] = await tx
        .insert(users)
        .values({ phone, passwordHash, role: 'driver', lastLoginAt: new Date() })
        .returning();

      const [d] = await tx
        .insert(drivers)
        .values({
          userId: u.id,
          fullName,
          cardDisplayTitle: fullName,
          reviewStatus: 'draft',
          isSandbox: false,
        })
        .returning();

      await tx.insert(notifications).values({
        userId: u.id,
        title: 'خوش آمدید به کرایه‌چی',
        message: 'حساب راننده شما ساخته شد. لطفاً اطلاعات شخصی، خودرو و QR بانکی خود را تکمیل کنید.',
        type: 'info',
      });

      return { createdUser: u, createdDriver: d };
    });

    const driver = (await this.getDriverById(createdDriver.id))!;
    return {
      user: {
        id: createdUser.id,
        phone: createdUser.phone,
        role: 'driver' as UserRole,
        isActive: createdUser.isActive,
        lastLoginAt: createdUser.lastLoginAt?.toISOString() || null,
        createdAt: createdUser.createdAt.toISOString(),
      },
      driver,
    };
  }

  async bootstrapFirstAdmin(phone: string, passwordHash: string, fullName: string, ip: string) {
    await this.ensureBootstrapped();
    const db = this.getDb();

    return db.transaction(async (tx) => {
      const existingAdmins = await tx.select({ id: adminUsers.id }).from(adminUsers).limit(1);
      if (existingAdmins.length > 0) throw new Error('ADMIN_ALREADY_EXISTS');

      const existingUser = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.phone, phone))
        .limit(1);
      if (existingUser.length > 0) throw new Error('DUPLICATE_PHONE');

      const [superRole] = await tx
        .select()
        .from(adminRoles)
        .where(eq(adminRoles.name, 'super_admin'))
        .limit(1);
      if (!superRole) throw new Error('ROLE_NOT_FOUND');

      const [createdUser] = await tx
        .insert(users)
        .values({ phone, passwordHash, role: 'admin', lastLoginAt: new Date() })
        .returning();

      const [createdAdmin] = await tx
        .insert(adminUsers)
        .values({
          userId: createdUser.id,
          roleId: superRole.id,
          fullName,
        })
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: createdUser.id,
        actorRole: superRole.name,
        action: 'BOOTSTRAP_SUPER_ADMIN',
        entityType: 'admin_users',
        entityId: createdAdmin.id,
        beforeState: null,
        afterState: { phone, fullName, role: superRole.name },
        reason: 'راه‌اندازی نخستین مدیر کل سامانه دستیار تاکسی',
        ipAddress: ip,
      });

      return {
        user: {
          id: createdUser.id,
          phone: createdUser.phone,
          role: 'admin' as UserRole,
          isActive: createdUser.isActive,
          lastLoginAt: createdUser.lastLoginAt?.toISOString() || null,
          createdAt: createdUser.createdAt.toISOString(),
        },
        admin: {
          id: createdAdmin.id,
          userId: createdUser.id,
          phone: createdUser.phone,
          fullName: createdAdmin.fullName,
          roleId: superRole.id,
          roleName: superRole.name,
          roleTitleFa: superRole.titleFa,
          permissions: superRole.permissions as AdminPermission[],
          isActive: createdAdmin.isActive,
          createdAt: createdAdmin.createdAt.toISOString(),
        },
      };
    });
  }

  async getAdminByUserId(userId: string): Promise<AdminUserItem | null> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db
      .select({
        admin: adminUsers,
        user: users,
        role: adminRoles,
      })
      .from(adminUsers)
      .innerJoin(users, eq(adminUsers.userId, users.id))
      .innerJoin(adminRoles, eq(adminUsers.roleId, adminRoles.id))
      .where(eq(adminUsers.userId, userId))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    return {
      id: row.admin.id,
      userId: row.admin.userId,
      phone: row.user.phone,
      fullName: row.admin.fullName,
      roleId: row.role.id,
      roleName: row.role.name,
      roleTitleFa: row.role.titleFa,
      permissions: row.role.permissions as AdminPermission[],
      isActive: row.admin.isActive,
      createdAt: row.admin.createdAt.toISOString(),
    };
  }

  private async hydrateDriver(driverRow: typeof drivers.$inferSelect): Promise<DriverRecord> {
    const db = this.getDb();
    const [uRow] = await db.select().from(users).where(eq(users.id, driverRow.userId)).limit(1);
    const cityRow = driverRow.cityId
      ? (await db.select().from(cities).where(eq(cities.id, driverRow.cityId)).limit(1))[0]
      : null;
    const [vRow] = await db.select().from(vehicles).where(eq(vehicles.driverId, driverRow.id)).limit(1);
    const [pRow] = await db
      .select()
      .from(paymentProfiles)
      .where(eq(paymentProfiles.driverId, driverRow.id))
      .limit(1);
    const [qrRow] = await db
      .select()
      .from(qrAssets)
      .where(and(eq(qrAssets.driverId, driverRow.id), eq(qrAssets.isCurrent, true)))
      .limit(1);
    const docRows = await db
      .select()
      .from(driverDocuments)
      .where(eq(driverDocuments.driverId, driverRow.id));

    return {
      id: driverRow.id,
      userId: driverRow.userId,
      phone: uRow?.phone || '',
      fullName: driverRow.fullName,
      cardDisplayTitle: driverRow.cardDisplayTitle,
      nationalCodeLast4: driverRow.nationalCodeLast4,
      cityId: driverRow.cityId,
      cityName: cityRow?.name || null,
      activityZone: driverRow.activityZone,
      reviewStatus: driverRow.reviewStatus as ReviewStatus,
      adminNote: driverRow.adminNote,
      reviewedBy: driverRow.reviewedBy,
      reviewedAt: driverRow.reviewedAt?.toISOString() || null,
      isSandbox: driverRow.isSandbox,
      createdAt: driverRow.createdAt.toISOString(),
      updatedAt: driverRow.updatedAt.toISOString(),
      vehicle: vRow
        ? {
            id: vRow.id,
            driverId: vRow.driverId,
            vehicleType: vRow.vehicleType as VehicleType,
            modelName: vRow.modelName,
            color: vRow.color,
            plateNumber: vRow.plateNumber,
            taxiCode: vRow.taxiCode,
          }
        : null,
      paymentProfile: pRow
        ? {
            id: pRow.id,
            driverId: pRow.driverId,
            paymentLink: pRow.paymentLink,
            linkDomain: pRow.linkDomain,
            technicalCheckStatus: pRow.technicalCheckStatus as TechnicalCheckStatus,
            technicalCheckDetails: (pRow.technicalCheckDetails as unknown as TechnicalCheckDetails) || null,
            ownershipDisclaimerAccepted: pRow.ownershipDisclaimerAccepted,
            ownershipVerificationStatus: 'unverified_self_declared',
            updatedAt: pRow.updatedAt.toISOString(),
          }
        : null,
      currentQr: qrRow
        ? {
            id: qrRow.id,
            driverId: qrRow.driverId,
            mimeType: qrRow.mimeType,
            fileSizeBytes: qrRow.fileSizeBytes,
            sha256Hash: qrRow.sha256Hash,
            decodedPayload: qrRow.decodedPayload,
            qrScanVerified: qrRow.qrScanVerified,
            isCurrent: qrRow.isCurrent,
            uploadedAt: qrRow.uploadedAt.toISOString(),
          }
        : null,
      documents: docRows.map((d) => ({
        id: d.id,
        driverId: d.driverId,
        docType: d.docType as DriverDocumentSummary['docType'],
        mimeType: d.mimeType,
        fileSizeBytes: d.fileSizeBytes,
        status: d.status as DriverDocumentSummary['status'],
        uploadedAt: d.uploadedAt.toISOString(),
      })),
    };
  }

  async getDriverByUserId(userId: string): Promise<DriverRecord | null> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db.select().from(drivers).where(eq(drivers.userId, userId)).limit(1);
    return rows[0] ? this.hydrateDriver(rows[0]) : null;
  }

  async getDriverById(driverId: string): Promise<DriverRecord | null> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db.select().from(drivers).where(eq(drivers.id, driverId)).limit(1);
    return rows[0] ? this.hydrateDriver(rows[0]) : null;
  }

  async updateDriverProfile(
    userId: string,
    input: {
      fullName: string;
      cardDisplayTitle: string;
      nationalCodeLast4: string | null;
      cityId: number;
      activityZone: string;
      vehicleType: VehicleType;
      modelName: string;
      color: string;
      plateNumber: string;
      taxiCode: string | null;
    }
  ): Promise<DriverRecord> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const [driverRow] = await db.select().from(drivers).where(eq(drivers.userId, userId)).limit(1);
    if (!driverRow) throw new Error('DRIVER_NOT_FOUND');

    const [dupPlate] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.plateNumber, input.plateNumber))
      .limit(1);
    if (dupPlate && dupPlate.driverId !== driverRow.id) {
      throw new Error('DUPLICATE_PLATE');
    }

    const [city] = await db
      .select()
      .from(cities)
      .where(and(eq(cities.id, input.cityId), eq(cities.isActive, true)))
      .limit(1);
    if (!city) throw new Error('INVALID_CITY');

    await db
      .update(drivers)
      .set({
        fullName: input.fullName,
        cardDisplayTitle: input.cardDisplayTitle || input.fullName,
        nationalCodeLast4: input.nationalCodeLast4,
        cityId: input.cityId,
        activityZone: input.activityZone,
        updatedAt: new Date(),
      })
      .where(eq(drivers.id, driverRow.id));

    await db
      .insert(vehicles)
      .values({
        driverId: driverRow.id,
        vehicleType: input.vehicleType,
        modelName: input.modelName,
        color: input.color,
        plateNumber: input.plateNumber,
        taxiCode: input.taxiCode,
      })
      .onConflictDoUpdate({
        target: vehicles.driverId,
        set: {
          vehicleType: input.vehicleType,
          modelName: input.modelName,
          color: input.color,
          plateNumber: input.plateNumber,
          taxiCode: input.taxiCode,
          updatedAt: new Date(),
        },
      });

    return (await this.getDriverById(driverRow.id))!;
  }

  async updateDriverPayment(
    userId: string,
    input: {
      paymentLink: string;
      linkDomain: string | null;
      technicalCheckStatus: TechnicalCheckStatus;
      technicalCheckDetails: TechnicalCheckDetails;
      ownershipDisclaimerAccepted: boolean;
    }
  ): Promise<DriverRecord> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const [driverRow] = await db.select().from(drivers).where(eq(drivers.userId, userId)).limit(1);
    if (!driverRow) throw new Error('DRIVER_NOT_FOUND');

    await db
      .insert(paymentProfiles)
      .values({
        driverId: driverRow.id,
        paymentLink: input.paymentLink,
        linkDomain: input.linkDomain,
        technicalCheckStatus: input.technicalCheckStatus,
        technicalCheckDetails: input.technicalCheckDetails as unknown as Record<string, unknown>,
        ownershipDisclaimerAccepted: input.ownershipDisclaimerAccepted,
        ownershipVerificationStatus: 'unverified_self_declared',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: paymentProfiles.driverId,
        set: {
          paymentLink: input.paymentLink,
          linkDomain: input.linkDomain,
          technicalCheckStatus: input.technicalCheckStatus,
          technicalCheckDetails: input.technicalCheckDetails as unknown as Record<string, unknown>,
          ownershipDisclaimerAccepted: input.ownershipDisclaimerAccepted,
          updatedAt: new Date(),
        },
      });

    await db.update(drivers).set({ updatedAt: new Date() }).where(eq(drivers.id, driverRow.id));
    return (await this.getDriverById(driverRow.id))!;
  }

  async saveDriverQrAsset(
    userId: string,
    input: {
      mimeType: string;
      fileSizeBytes: number;
      sha256Hash: string;
      imageBase64: string;
      decodedPayload: string | null;
      qrScanVerified: boolean;
      technicalCheckStatus: TechnicalCheckStatus;
      technicalCheckDetails: TechnicalCheckDetails;
    }
  ): Promise<{ driver: DriverRecord; qrAsset: QrAssetSummary }> {
    await this.ensureBootstrapped();
    const db = this.getDb();

    const { driverId, inserted } = await db.transaction(async (tx) => {
      const [driverRow] = await tx.select().from(drivers).where(eq(drivers.userId, userId)).limit(1);
      if (!driverRow) throw new Error('DRIVER_NOT_FOUND');

      await tx
        .update(qrAssets)
        .set({ isCurrent: false })
        .where(eq(qrAssets.driverId, driverRow.id));

      const assetId = crypto.randomUUID();
      const [asset] = await tx
        .insert(qrAssets)
        .values({
          id: assetId,
          driverId: driverRow.id,
          storageKey: `private/qr/${driverRow.id}/${assetId}`,
          imageBase64: input.imageBase64,
          mimeType: input.mimeType,
          fileSizeBytes: input.fileSizeBytes,
          sha256Hash: input.sha256Hash,
          decodedPayload: input.decodedPayload,
          qrScanVerified: input.qrScanVerified,
          isCurrent: true,
        })
        .returning();

      await tx
        .update(paymentProfiles)
        .set({
          technicalCheckStatus: input.technicalCheckStatus,
          technicalCheckDetails: input.technicalCheckDetails as unknown as Record<string, unknown>,
          updatedAt: new Date(),
        })
        .where(eq(paymentProfiles.driverId, driverRow.id));

      await tx.update(drivers).set({ updatedAt: new Date() }).where(eq(drivers.id, driverRow.id));
      return { driverId: driverRow.id, inserted: asset };
    });

    const driver = (await this.getDriverById(driverId))!;
    return {
      driver,
      qrAsset: {
        id: inserted.id,
        driverId: inserted.driverId,
        mimeType: inserted.mimeType,
        fileSizeBytes: inserted.fileSizeBytes,
        sha256Hash: inserted.sha256Hash,
        decodedPayload: inserted.decodedPayload,
        qrScanVerified: inserted.qrScanVerified,
        isCurrent: inserted.isCurrent,
        uploadedAt: inserted.uploadedAt.toISOString(),
      },
    };
  }

  async getQrAssetById(assetId: string): Promise<StoredQrAsset | null> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db.select().from(qrAssets).where(eq(qrAssets.id, assetId)).limit(1);
    const a = rows[0];
    if (!a) return null;
    return {
      id: a.id,
      driverId: a.driverId,
      storageKey: a.storageKey,
      imageBase64: a.imageBase64,
      mimeType: a.mimeType,
      fileSizeBytes: a.fileSizeBytes,
      sha256Hash: a.sha256Hash,
      decodedPayload: a.decodedPayload,
      qrScanVerified: a.qrScanVerified,
      isCurrent: a.isCurrent,
      uploadedAt: a.uploadedAt.toISOString(),
    };
  }

  async submitDriverForReview(userId: string, ip: string): Promise<DriverRecord> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const [driverRow] = await db.select().from(drivers).where(eq(drivers.userId, userId)).limit(1);
    if (!driverRow) throw new Error('DRIVER_NOT_FOUND');

    const prev = driverRow.reviewStatus;
    await db
      .update(drivers)
      .set({ reviewStatus: 'pending', adminNote: null, updatedAt: new Date() })
      .where(eq(drivers.id, driverRow.id));

    await db.insert(auditLogs).values({
      actorUserId: userId,
      actorRole: 'driver',
      action: 'DRIVER_SUBMIT_REVIEW',
      entityType: 'drivers',
      entityId: driverRow.id,
      beforeState: { reviewStatus: prev },
      afterState: { reviewStatus: 'pending' },
      reason: 'ارسال پرونده برای بررسی در دستیار تاکسی',
      ipAddress: ip,
    });

    await db.insert(notifications).values({
      userId,
      title: 'درخواست شما ثبت شد',
      message: 'پرونده و QR پرداخت شما برای بررسی کارشناسان دستیار تاکسی ارسال شد.',
      type: 'info',
    });

    return (await this.getDriverById(driverRow.id))!;
  }

  async getDriverHistory(driverId: string): Promise<DriverHistoryEntry[]> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const logs = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityType, 'drivers'), eq(auditLogs.entityId, driverId)))
      .orderBy(desc(auditLogs.createdAt));

    return logs.map((l) => ({
      id: String(l.id),
      action: l.action,
      statusFrom: (l.beforeState?.reviewStatus as ReviewStatus) || null,
      statusTo: (l.afterState?.reviewStatus as ReviewStatus) || null,
      note: l.reason,
      actorRole: l.actorRole,
      createdAt: l.createdAt.toISOString(),
    }));
  }

  async getNotifications(userId: string): Promise<NotificationItem[]> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt));
    return rows.map((n) => ({
      id: n.id,
      userId: n.userId,
      title: n.title,
      message: n.message,
      type: n.type as NotificationItem['type'],
      isRead: n.isRead,
      createdAt: n.createdAt.toISOString(),
    }));
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<void> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)));
  }

  async getUserTickets(userId: string): Promise<SupportTicketItem[]> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.userId, userId))
      .orderBy(desc(supportTickets.createdAt));
    return rows.map((t) => ({
      id: t.id,
      userId: t.userId,
      subject: t.subject,
      category: t.category,
      message: t.message,
      status: t.status as TicketStatus,
      adminReply: t.adminReply,
      repliedBy: t.repliedBy,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));
  }

  async createTicket(userId: string, input: { subject: string; category: string; message: string }) {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const [t] = await db
      .insert(supportTickets)
      .values({ userId, subject: input.subject, category: input.category, message: input.message })
      .returning();
    return {
      id: t.id,
      userId: t.userId,
      subject: t.subject,
      category: t.category,
      message: t.message,
      status: t.status as TicketStatus,
      adminReply: t.adminReply,
      repliedBy: t.repliedBy,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    };
  }

  async getAdminStats(): Promise<AdminStats> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const allDrivers = await db.select({ status: drivers.reviewStatus }).from(drivers);
    const allTickets = await db.select({ status: supportTickets.status }).from(supportTickets);
    return {
      totalDrivers: allDrivers.length,
      activeDrivers: allDrivers.filter((d) => d.status === 'approved').length,
      newRequests: allDrivers.filter((d) => d.status === 'draft').length,
      pendingReview: allDrivers.filter((d) => d.status === 'pending').length,
      needsCorrection: allDrivers.filter((d) => d.status === 'needs_correction').length,
      approvedDrivers: allDrivers.filter((d) => d.status === 'approved').length,
      rejectedDrivers: allDrivers.filter((d) => d.status === 'rejected').length,
      openTickets: allTickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
    };
  }

  async listDriversForAdmin(filters: {
    cityId?: number;
    status?: string;
    search?: string;
  }): Promise<DriverRecord[]> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db.select().from(drivers).orderBy(desc(drivers.updatedAt));
    const hydrated = await Promise.all(rows.map((r) => this.hydrateDriver(r)));
    return hydrated.filter((d) => {
      if (filters.cityId && d.cityId !== filters.cityId) return false;
      if (filters.status && filters.status !== 'all' && d.reviewStatus !== filters.status) {
        return false;
      }
      if (filters.search?.trim()) {
        const q = filters.search.trim().toLowerCase();
        const hay = [d.fullName, d.phone, d.vehicle?.plateNumber || '', d.cityName || '']
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  async reviewDriver(
    driverId: string,
    adminUser: AdminUserItem,
    decision: 'approved' | 'needs_correction' | 'rejected',
    note: string,
    ip: string
  ): Promise<DriverRecord> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const [driverRow] = await db.select().from(drivers).where(eq(drivers.id, driverId)).limit(1);
    if (!driverRow) throw new Error('DRIVER_NOT_FOUND');

    const beforeStatus = driverRow.reviewStatus;
    await db
      .update(drivers)
      .set({
        reviewStatus: decision,
        adminNote: note,
        reviewedBy: adminUser.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(drivers.id, driverId));

    const actionLabel =
      decision === 'approved'
        ? 'ADMIN_APPROVE_DRIVER'
        : decision === 'needs_correction'
          ? 'ADMIN_REQUEST_CORRECTION'
          : 'ADMIN_REJECT_DRIVER';

    await db.insert(auditLogs).values({
      actorUserId: adminUser.userId,
      actorRole: adminUser.roleName,
      action: actionLabel,
      entityType: 'drivers',
      entityId: driverId,
      beforeState: { reviewStatus: beforeStatus },
      afterState: { reviewStatus: decision },
      reason: note,
      ipAddress: ip,
    });

    const notifTitle =
      decision === 'approved'
        ? 'کارت کرایه‌چی شما تأیید شد'
        : decision === 'needs_correction'
          ? 'نیاز به اصلاح اطلاعات پرونده'
          : 'درخواست شما تأیید نشد';

    const notifMsg =
      decision === 'approved'
        ? `پرونده شما با موفقیت بررسی و تأیید شد. اکنون می‌توانید کارت QR خود را دانلود و چاپ کنید. ${note ? `توضیح: ${note}` : ''}`
        : `پیام کارشناس دستیار تاکسی: ${note}`;

    await db.insert(notifications).values({
      userId: driverRow.userId,
      title: notifTitle,
      message: notifMsg,
      type: decision === 'approved' ? 'success' : decision === 'needs_correction' ? 'warning' : 'error',
    });

    return (await this.getDriverById(driverId))!;
  }

  async addCity(
    input: { name: string; province: string; slug: string },
    adminUser: AdminUserItem,
    ip: string
  ): Promise<City> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const dup = await db
      .select()
      .from(cities)
      .where(or(eq(cities.name, input.name), eq(cities.slug, input.slug)))
      .limit(1);
    if (dup.length > 0) throw new Error('DUPLICATE_CITY');

    const [created] = await db
      .insert(cities)
      .values({ name: input.name, province: input.province, slug: input.slug, sortOrder: 99 })
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: adminUser.userId,
      actorRole: adminUser.roleName,
      action: 'CREATE_CITY',
      entityType: 'cities',
      entityId: String(created.id),
      beforeState: null,
      afterState: created as unknown as Record<string, unknown>,
      reason: `افزودن شهر ${created.name}`,
      ipAddress: ip,
    });
    return created;
  }

  async toggleCity(
    cityId: number,
    isActive: boolean,
    adminUser: AdminUserItem,
    ip: string
  ): Promise<City> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const [existing] = await db.select().from(cities).where(eq(cities.id, cityId)).limit(1);
    if (!existing) throw new Error('CITY_NOT_FOUND');

    const [updated] = await db
      .update(cities)
      .set({ isActive })
      .where(eq(cities.id, cityId))
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: adminUser.userId,
      actorRole: adminUser.roleName,
      action: 'TOGGLE_CITY_STATUS',
      entityType: 'cities',
      entityId: String(cityId),
      beforeState: { isActive: existing.isActive },
      afterState: { isActive },
      reason: `${isActive ? 'فعال‌سازی' : 'غیرفعال‌سازی'} شهر ${existing.name}`,
      ipAddress: ip,
    });
    return updated;
  }

  async listAdminRoles(): Promise<AdminRoleItem[]> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db.select().from(adminRoles);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      titleFa: r.titleFa,
      permissions: r.permissions as AdminPermission[],
    }));
  }

  async listAdminUsers(): Promise<AdminUserItem[]> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db
      .select({ admin: adminUsers, user: users, role: adminRoles })
      .from(adminUsers)
      .innerJoin(users, eq(adminUsers.userId, users.id))
      .innerJoin(adminRoles, eq(adminUsers.roleId, adminRoles.id));
    return rows.map((r) => ({
      id: r.admin.id,
      userId: r.admin.userId,
      phone: r.user.phone,
      fullName: r.admin.fullName,
      roleId: r.role.id,
      roleName: r.role.name,
      roleTitleFa: r.role.titleFa,
      permissions: r.role.permissions as AdminPermission[],
      isActive: r.admin.isActive,
      createdAt: r.admin.createdAt.toISOString(),
    }));
  }

  async createAdminUser(
    input: { phone: string; passwordHash: string; fullName: string; roleId: number },
    actor: AdminUserItem,
    ip: string
  ): Promise<AdminUserItem> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const existing = await this.findUserByPhone(input.phone);
    if (existing) throw new Error('DUPLICATE_PHONE');

    const [role] = await db.select().from(adminRoles).where(eq(adminRoles.id, input.roleId)).limit(1);
    if (!role) throw new Error('ROLE_NOT_FOUND');

    const [createdUser] = await db
      .insert(users)
      .values({ phone: input.phone, passwordHash: input.passwordHash, role: 'admin' })
      .returning();

    const [createdAdmin] = await db
      .insert(adminUsers)
      .values({ userId: createdUser.id, roleId: role.id, fullName: input.fullName })
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: actor.userId,
      actorRole: actor.roleName,
      action: 'CREATE_ADMIN_USER',
      entityType: 'admin_users',
      entityId: createdAdmin.id,
      beforeState: null,
      afterState: { phone: input.phone, fullName: input.fullName, role: role.name },
      reason: `ایجاد کاربر مدیریتی ${input.fullName}`,
      ipAddress: ip,
    });

    return {
      id: createdAdmin.id,
      userId: createdUser.id,
      phone: createdUser.phone,
      fullName: createdAdmin.fullName,
      roleId: role.id,
      roleName: role.name,
      roleTitleFa: role.titleFa,
      permissions: role.permissions as AdminPermission[],
      isActive: createdAdmin.isActive,
      createdAt: createdAdmin.createdAt.toISOString(),
    };
  }

  async toggleAdminActive(
    adminId: string,
    isActive: boolean,
    actor: AdminUserItem,
    ip: string
  ): Promise<AdminUserItem> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const [target] = await db.select().from(adminUsers).where(eq(adminUsers.id, adminId)).limit(1);
    if (!target) throw new Error('ADMIN_NOT_FOUND');

    await db.update(adminUsers).set({ isActive }).where(eq(adminUsers.id, adminId));
    await db.update(users).set({ isActive }).where(eq(users.id, target.userId));

    await db.insert(auditLogs).values({
      actorUserId: actor.userId,
      actorRole: actor.roleName,
      action: 'TOGGLE_ADMIN_STATUS',
      entityType: 'admin_users',
      entityId: adminId,
      beforeState: { isActive: target.isActive },
      afterState: { isActive },
      reason: `${isActive ? 'فعال‌سازی' : 'تعلیق'} مدیر ${target.fullName}`,
      ipAddress: ip,
    });

    return (await this.getAdminByUserId(target.userId))!;
  }

  async listAllTickets(): Promise<SupportTicketItem[]> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const rows = await db
      .select({ ticket: supportTickets, user: users, driver: drivers })
      .from(supportTickets)
      .innerJoin(users, eq(supportTickets.userId, users.id))
      .leftJoin(drivers, eq(supportTickets.userId, drivers.userId))
      .orderBy(desc(supportTickets.createdAt));

    return rows.map((r) => ({
      id: r.ticket.id,
      userId: r.ticket.userId,
      userPhone: r.user.phone,
      driverName: r.driver?.fullName || null,
      subject: r.ticket.subject,
      category: r.ticket.category,
      message: r.ticket.message,
      status: r.ticket.status as TicketStatus,
      adminReply: r.ticket.adminReply,
      repliedBy: r.ticket.repliedBy,
      createdAt: r.ticket.createdAt.toISOString(),
      updatedAt: r.ticket.updatedAt.toISOString(),
    }));
  }

  async replyTicket(
    ticketId: string,
    status: TicketStatus,
    adminReply: string,
    actor: AdminUserItem,
    ip: string
  ): Promise<SupportTicketItem> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const [existing] = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.id, ticketId))
      .limit(1);
    if (!existing) throw new Error('TICKET_NOT_FOUND');

    const [updated] = await db
      .update(supportTickets)
      .set({ status, adminReply, repliedBy: actor.id, updatedAt: new Date() })
      .where(eq(supportTickets.id, ticketId))
      .returning();

    await db.insert(notifications).values({
      userId: existing.userId,
      title: `پاسخ پشتیبانی: ${existing.subject}`,
      message: adminReply,
      type: 'info',
    });

    await db.insert(auditLogs).values({
      actorUserId: actor.userId,
      actorRole: actor.roleName,
      action: 'REPLY_SUPPORT_TICKET',
      entityType: 'support_tickets',
      entityId: ticketId,
      beforeState: { status: existing.status },
      afterState: { status },
      reason: 'پاسخ به تیکت پشتیبانی راننده',
      ipAddress: ip,
    });

    return {
      id: updated.id,
      userId: updated.userId,
      subject: updated.subject,
      category: updated.category,
      message: updated.message,
      status: updated.status as TicketStatus,
      adminReply: updated.adminReply,
      repliedBy: updated.repliedBy,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async listAuditLogs(limit = 100): Promise<AuditLogItem[]> {
    await this.ensureBootstrapped();
    const db = this.getDb();
    const [rows, adminsList, driversList] = await Promise.all([
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit),
      db.select({ userId: adminUsers.userId, fullName: adminUsers.fullName }).from(adminUsers),
      db.select({ userId: drivers.userId, fullName: drivers.fullName }).from(drivers),
    ]);
    const nameMap = new Map<string, string>();
    for (const d of driversList) nameMap.set(d.userId, d.fullName);
    for (const a of adminsList) nameMap.set(a.userId, a.fullName);

    return rows.map((l) => ({
      id: String(l.id),
      actorUserId: l.actorUserId,
      actorName: l.actorUserId ? nameMap.get(l.actorUserId) || null : null,
      actorRole: l.actorRole,
      action: l.action,
      entityType: l.entityType,
      entityId: l.entityId,
      beforeState: l.beforeState,
      afterState: l.afterState,
      reason: l.reason,
      ipAddress: l.ipAddress,
      createdAt: l.createdAt.toISOString(),
    }));
  }

  async getModeratorPerformance(): Promise<ModeratorPerformanceRow[]> {
    await this.ensureBootstrapped();
    const admins = await this.listAdminUsers();
    const logs = await this.listAuditLogs(500);
    return admins.map((a) => {
      const mine = logs.filter((l) => l.actorUserId === a.userId);
      return {
        adminUserId: a.id,
        fullName: a.fullName,
        roleTitleFa: a.roleTitleFa,
        approvedCount: mine.filter((m) => m.action === 'ADMIN_APPROVE_DRIVER').length,
        correctionCount: mine.filter((m) => m.action === 'ADMIN_REQUEST_CORRECTION').length,
        rejectedCount: mine.filter((m) => m.action === 'ADMIN_REJECT_DRIVER').length,
        totalReviews: mine.filter((m) =>
          ['ADMIN_APPROVE_DRIVER', 'ADMIN_REQUEST_CORRECTION', 'ADMIN_REJECT_DRIVER'].includes(
            m.action
          )
        ).length,
      };
    });
  }

  async saveContactMessage(input: { name: string; phone: string; message: string }) {
    await this.ensureBootstrapped();
    const db = this.getDb();
    await db.insert(auditLogs).values({
      actorUserId: null,
      actorRole: 'visitor',
      action: 'PUBLIC_CONTACT_MESSAGE',
      entityType: 'contact',
      entityId: input.phone,
      beforeState: null,
      afterState: { name: input.name, phone: input.phone, message: input.message },
      reason: 'پیام تماس با ما از صفحه اصلی',
      ipAddress: null,
    });
    return {
      id: crypto.randomUUID(),
      name: input.name,
      phone: input.phone,
      message: input.message,
      createdAt: new Date().toISOString(),
    };
  }
}

const sandboxStore = new SandboxStore();
const postgresStore = new PostgresStore();

export function getStore() {
  return process.env.DATABASE_URL?.trim() ? postgresStore : sandboxStore;
}
