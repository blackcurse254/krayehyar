import { relations } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  char,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// 1. users
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    phone: varchar('phone', { length: 11 }).notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    role: varchar('role', { length: 20 }).notNull().default('driver'),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_users_phone').on(table.phone), index('idx_users_role').on(table.role)]
);

// 2. cities
export const cities = pgTable(
  'cities',
  {
    id: serial('id').primaryKey(),
    name: varchar('name', { length: 100 }).notNull().unique(),
    province: varchar('province', { length: 100 }).notNull(),
    slug: varchar('slug', { length: 100 }).notNull().unique(),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('idx_cities_active').on(table.isActive)]
);

// 3. admin_roles
export const adminRoles = pgTable('admin_roles', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 50 }).notNull().unique(),
  titleFa: varchar('title_fa', { length: 100 }).notNull(),
  permissions: jsonb('permissions').$type<string[]>().notNull(),
});

// 4. admin_users
export const adminUsers = pgTable(
  'admin_users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'restrict' }),
    roleId: integer('role_id')
      .notNull()
      .references(() => adminRoles.id, { onDelete: 'restrict' }),
    fullName: varchar('full_name', { length: 120 }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_admin_users_role').on(table.roleId)]
);

// 5. drivers
export const drivers = pgTable(
  'drivers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'restrict' }),
    fullName: varchar('full_name', { length: 120 }).notNull(),
    cardDisplayTitle: varchar('card_display_title', { length: 120 }),
    nationalCodeLast4: char('national_code_last4', { length: 4 }),
    cityId: integer('city_id').references(() => cities.id, { onDelete: 'set null' }),
    activityZone: varchar('activity_zone', { length: 150 }),
    reviewStatus: varchar('review_status', { length: 30 }).notNull().default('draft'),
    adminNote: text('admin_note'),
    reviewedBy: uuid('reviewed_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    isSandbox: boolean('is_sandbox').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_drivers_city').on(table.cityId),
    index('idx_drivers_status').on(table.reviewStatus),
  ]
);

// 6. vehicles
export const vehicles = pgTable(
  'vehicles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    driverId: uuid('driver_id')
      .notNull()
      .unique()
      .references(() => drivers.id, { onDelete: 'cascade' }),
    vehicleType: varchar('vehicle_type', { length: 40 }).notNull().default('yellow_taxi'),
    modelName: varchar('model_name', { length: 80 }).notNull(),
    color: varchar('color', { length: 50 }).notNull(),
    plateNumber: varchar('plate_number', { length: 40 }).notNull().unique(),
    taxiCode: varchar('taxi_code', { length: 40 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_vehicles_plate').on(table.plateNumber)]
);

// 7. payment_profiles
export const paymentProfiles = pgTable('payment_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  driverId: uuid('driver_id')
    .notNull()
    .unique()
    .references(() => drivers.id, { onDelete: 'cascade' }),
  paymentLink: text('payment_link').notNull(),
  linkDomain: varchar('link_domain', { length: 255 }),
  technicalCheckStatus: varchar('technical_check_status', { length: 30 })
    .notNull()
    .default('unchecked'),
  technicalCheckDetails: jsonb('technical_check_details').$type<Record<string, unknown>>(),
  ownershipDisclaimerAccepted: boolean('ownership_disclaimer_accepted').notNull().default(false),
  ownershipVerificationStatus: varchar('ownership_verification_status', { length: 40 })
    .notNull()
    .default('unverified_self_declared'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 8. qr_assets
export const qrAssets = pgTable(
  'qr_assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id, { onDelete: 'cascade' }),
    storageKey: text('storage_key').notNull(),
    imageBase64: text('image_base64').notNull(),
    mimeType: varchar('mime_type', { length: 40 }).notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    sha256Hash: char('sha256_hash', { length: 64 }).notNull(),
    decodedPayload: text('decoded_payload'),
    qrScanVerified: boolean('qr_scan_verified').notNull().default(false),
    isCurrent: boolean('is_current').notNull().default(true),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_qr_assets_driver').on(table.driverId)]
);

// 9. driver_documents
export const driverDocuments = pgTable(
  'driver_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id, { onDelete: 'cascade' }),
    docType: varchar('doc_type', { length: 40 }).notNull(),
    storageKey: text('storage_key').notNull(),
    mimeType: varchar('mime_type', { length: 40 }).notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    status: varchar('status', { length: 30 }).notNull().default('pending'),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_driver_docs_driver').on(table.driverId)]
);

// 10. notifications
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 160 }).notNull(),
    message: text('message').notNull(),
    type: varchar('type', { length: 20 }).notNull().default('info'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_notifications_user').on(table.userId),
    index('idx_notifications_read').on(table.isRead),
  ]
);

// 11. support_tickets
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    subject: varchar('subject', { length: 160 }).notNull(),
    category: varchar('category', { length: 60 }).notNull().default('general'),
    message: text('message').notNull(),
    status: varchar('status', { length: 30 }).notNull().default('open'),
    adminReply: text('admin_reply'),
    repliedBy: uuid('replied_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_tickets_user').on(table.userId),
    index('idx_tickets_status').on(table.status),
  ]
);

// 12. audit_logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorRole: varchar('actor_role', { length: 40 }).notNull(),
    action: varchar('action', { length: 80 }).notNull(),
    entityType: varchar('entity_type', { length: 60 }).notNull(),
    entityId: varchar('entity_id', { length: 120 }).notNull(),
    beforeState: jsonb('before_state').$type<Record<string, unknown>>(),
    afterState: jsonb('after_state').$type<Record<string, unknown>>(),
    reason: text('reason'),
    ipAddress: varchar('ip_address', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_audit_action').on(table.action),
    index('idx_audit_created').on(table.createdAt),
  ]
);

// 13. system_settings
export const systemSettings = pgTable('system_settings', {
  key: varchar('key', { length: 80 }).primaryKey(),
  value: jsonb('value').notNull(),
  description: text('description'),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  driver: one(drivers, { fields: [users.id], references: [drivers.userId] }),
  adminUser: one(adminUsers, { fields: [users.id], references: [adminUsers.userId] }),
  notifications: many(notifications),
  tickets: many(supportTickets),
}));

export const driversRelations = relations(drivers, ({ one, many }) => ({
  user: one(users, { fields: [drivers.userId], references: [users.id] }),
  city: one(cities, { fields: [drivers.cityId], references: [cities.id] }),
  vehicle: one(vehicles, { fields: [drivers.id], references: [vehicles.driverId] }),
  paymentProfile: one(paymentProfiles, {
    fields: [drivers.id],
    references: [paymentProfiles.driverId],
  }),
  qrAssets: many(qrAssets),
  documents: many(driverDocuments),
}));
