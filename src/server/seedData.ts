import type { AdminPermission, SystemSettingsMap } from '../lib/types.ts';

export const SEED_CITIES: Array<{
  name: string;
  province: string;
  slug: string;
  sortOrder: number;
}> = [
  { name: 'تهران', province: 'تهران', slug: 'tehran', sortOrder: 1 },
  { name: 'مشهد', province: 'خراسان رضوی', slug: 'mashhad', sortOrder: 2 },
  { name: 'اصفهان', province: 'اصفهان', slug: 'isfahan', sortOrder: 3 },
  { name: 'شیراز', province: 'فارس', slug: 'shiraz', sortOrder: 4 },
  { name: 'تبریز', province: 'آذربایجان شرقی', slug: 'tabriz', sortOrder: 5 },
  { name: 'کرج', province: 'البرز', slug: 'karaj', sortOrder: 6 },
  { name: 'اهواز', province: 'خوزستان', slug: 'ahvaz', sortOrder: 7 },
  { name: 'قم', province: 'قم', slug: 'qom', sortOrder: 8 },
  { name: 'رشت', province: 'گیلان', slug: 'rasht', sortOrder: 9 },
  { name: 'کرمانشاه', province: 'کرمانشاه', slug: 'kermanshah', sortOrder: 10 },
  { name: 'یزد', province: 'یزد', slug: 'yazd', sortOrder: 11 },
  { name: 'ارومیه', province: 'آذربایجان غربی', slug: 'urmia', sortOrder: 12 },
  { name: 'کرمان', province: 'کرمان', slug: 'kerman', sortOrder: 13 },
  { name: 'همدان', province: 'همدان', slug: 'hamedan', sortOrder: 14 },
  { name: 'ساری', province: 'مازندران', slug: 'sari', sortOrder: 15 },
  { name: 'زاهدان', province: 'سیستان و بلوچستان', slug: 'zahedan', sortOrder: 16 },
];

export const SEED_ADMIN_ROLES: Array<{
  name: string;
  titleFa: string;
  permissions: AdminPermission[];
}> = [
  {
    name: 'super_admin',
    titleFa: 'مدیر کل سامانه',
    permissions: [
      'review_drivers',
      'manage_cities',
      'manage_admins',
      'view_audit',
      'manage_tickets',
      'manage_settings',
    ],
  },
  {
    name: 'reviewer',
    titleFa: 'کارشناس بررسی مدارک و QR',
    permissions: ['review_drivers', 'manage_tickets'],
  },
  {
    name: 'city_manager',
    titleFa: 'مدیر شهرها و ناوگان',
    permissions: ['review_drivers', 'manage_cities'],
  },
  {
    name: 'support',
    titleFa: 'پشتیبان رانندگان',
    permissions: ['manage_tickets'],
  },
];

export const DEFAULT_SYSTEM_SETTINGS: SystemSettingsMap = {
  registrationOpen: true,
  maintenanceMode: false,
  maxQrSizeKb: 5120,
  supportPhone: '021-91001234',
  publicNotice: '',
};
