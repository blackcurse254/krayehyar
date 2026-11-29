import { AlertTriangle, CheckCircle2, Clock, FileEdit, XCircle } from 'lucide-react';
import type { ReviewStatus, TechnicalCheckStatus, TicketStatus } from '../lib/types';

export function ReviewStatusLabel({ status }: { status: ReviewStatus }) {
  switch (status) {
    case 'approved':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>تأیید شده</span>
        </span>
      );
    case 'pending':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
          <Clock className="w-4 h-4 shrink-0" />
          <span>در انتظار بررسی</span>
        </span>
      );
    case 'needs_correction':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>نیاز به اصلاح اطلاعات</span>
        </span>
      );
    case 'rejected':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>رد شده</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <FileEdit className="w-4 h-4 shrink-0" />
          <span>پیش‌نویس (تکمیل‌نشده)</span>
        </span>
      );
  }
}

export function TechnicalStatusLabel({ status }: { status: TechnicalCheckStatus }) {
  switch (status) {
    case 'valid':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>ساختار فنی معتبر</span>
        </span>
      );
    case 'warning':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>معتبر با هشدار فنی</span>
        </span>
      );
    case 'invalid':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>نقص فنی ساختار</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
          <Clock className="w-4 h-4 shrink-0" />
          <span>بررسی‌نشده</span>
        </span>
      );
  }
}

export function TicketStatusLabel({ status }: { status: TicketStatus }) {
  switch (status) {
    case 'answered':
      return <span className="text-xs font-semibold text-emerald-700">پاسخ داده‌شده</span>;
    case 'in_progress':
      return <span className="text-xs font-semibold text-amber-700">در حال بررسی</span>;
    case 'closed':
      return <span className="text-xs font-semibold text-slate-500">بسته شده</span>;
    default:
      return <span className="text-xs font-semibold text-blue-700">باز (جدید)</span>;
  }
}
