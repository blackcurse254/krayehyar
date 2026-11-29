export type UserRole = 'driver' | 'admin';

export type ReviewStatus =
  | 'draft'
  | 'pending'
  | 'needs_correction'
  | 'approved'
  | 'rejected';

export type TechnicalCheckStatus = 'unchecked' | 'valid' | 'warning' | 'invalid';

export type VehicleType =
  | 'yellow_taxi'
  | 'green_taxi'
  | 'van'
  | 'line_taxi'
  | 'internet_taxi'
  | 'other';

export type TicketStatus = 'open' | 'in_progress' | 'answered' | 'closed';

export type AdminPermission =
  | 'review_drivers'
  | 'manage_cities'
  | 'manage_admins'
  | 'view_audit'
  | 'manage_tickets'
  | 'manage_settings';

export interface City {
  id: number;
  name: string;
  province: string;
  slug: string;
  isActive: boolean;
  sortOrder: number;
}

export interface UserSummary {
  id: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface TechnicalCheckDetails {
  linkValid: boolean;
  linkDomain: string | null;
  linkWarnings: string[];
  linkErrors: string[];
  qrDecoded: boolean;
  qrPayloadType: 'url' | 'iban' | 'emv_qr' | 'text' | 'empty';
  qrWarnings: string[];
  qrErrors: string[];
  linkMatchesQr?: boolean | null;
  checkedAt: string;
}

export interface VehicleInfo {
  id: string;
  driverId: string;
  vehicleType: VehicleType;
  modelName: string;
  color: string;
  plateNumber: string;
  taxiCode: string | null;
}

export interface PaymentProfile {
  id: string;
  driverId: string;
  paymentLink: string;
  linkDomain: string | null;
  technicalCheckStatus: TechnicalCheckStatus;
  technicalCheckDetails: TechnicalCheckDetails | null;
  ownershipDisclaimerAccepted: boolean;
  ownershipVerificationStatus: 'unverified_self_declared';
  updatedAt: string;
}

export interface QrAssetSummary {
  id: string;
  driverId: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Hash: string;
  decodedPayload: string | null;
  qrScanVerified: boolean;
  isCurrent: boolean;
  uploadedAt: string;
}

export interface DriverDocumentSummary {
  id: string;
  driverId: string;
  docType: 'taxi_card' | 'vehicle_card' | 'other';
  mimeType: string;
  fileSizeBytes: number;
  status: 'pending' | 'verified' | 'rejected';
  uploadedAt: string;
}

export interface DriverHistoryEntry {
  id: string;
  action: string;
  statusFrom: ReviewStatus | null;
  statusTo: ReviewStatus | null;
  note: string | null;
  actorRole: string;
  createdAt: string;
}

export interface DriverRecord {
  id: string;
  userId: string;
  phone: string;
  fullName: string;
  cardDisplayTitle: string | null;
  nationalCodeLast4: string | null;
  cityId: number | null;
  cityName?: string | null;
  activityZone: string | null;
  reviewStatus: ReviewStatus;
  adminNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  isSandbox: boolean;
  createdAt: string;
  updatedAt: string;
  vehicle: VehicleInfo | null;
  paymentProfile: PaymentProfile | null;
  currentQr: QrAssetSummary | null;
  documents: DriverDocumentSummary[];
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  isRead: boolean;
  createdAt: string;
}

export interface SupportTicketItem {
  id: string;
  userId: string;
  userPhone?: string;
  driverName?: string | null;
  subject: string;
  category: string;
  message: string;
  status: TicketStatus;
  adminReply: string | null;
  repliedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminRoleItem {
  id: number;
  name: string;
  titleFa: string;
  permissions: AdminPermission[];
}

export interface AdminUserItem {
  id: string;
  userId: string;
  phone: string;
  fullName: string;
  roleId: number;
  roleName: string;
  roleTitleFa: string;
  permissions: AdminPermission[];
  isActive: boolean;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorUserId: string | null;
  actorName?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  reason: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface SystemSettingsMap {
  registrationOpen: boolean;
  maintenanceMode: boolean;
  maxQrSizeKb: number;
  supportPhone: string;
  publicNotice: string;
}

export interface AdminStats {
  totalDrivers: number;
  activeDrivers: number;
  newRequests: number;
  pendingReview: number;
  needsCorrection: number;
  approvedDrivers: number;
  rejectedDrivers: number;
  openTickets: number;
}

export interface ModeratorPerformanceRow {
  adminUserId: string;
  fullName: string;
  roleTitleFa: string;
  totalReviews: number;
  approvedCount: number;
  correctionCount: number;
  rejectedCount: number;
}

export interface AuthSessionResponse {
  user: UserSummary;
  driver?: DriverRecord | null;
  admin?: AdminUserItem | null;
  token?: string;
}
