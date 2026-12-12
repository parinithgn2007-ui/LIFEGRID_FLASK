import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Inbox,
  Info,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { IncidentCategory, IncidentSeverity, IncidentStatus } from '../types/lifegrid';

export function formatCategoryLabel(category: IncidentCategory): string {
  const map: Record<IncidentCategory, string> = {
    flood_waterlogging: 'Flood & Waterlogging',
    medical_emergency: 'Medical Triage',
    road_obstruction: 'Road & Corridor Blockage',
    power_outage: 'Power & Critical Infrastructure',
    structural_damage: 'Structural & Landslide',
    supply_shortage: 'Relief Supply Shortage',
  };
  return map[category];
}

export function formatStatusLabel(status: IncidentStatus): string {
  const map: Record<IncidentStatus, string> = {
    reported: 'Reported',
    triaged: 'Triaged',
    dispatched: 'Dispatched',
    in_progress: 'Field Active',
    resolved: 'Resolved',
  };
  return map[status];
}

export function formatTimeAgo(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }) + ' IST';
}

export const VerificationBadge: React.FC<{
  status?: 'pending' | 'verified' | 'rejected';
}> = ({ status }) => {
  if (!status) return null;
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        Verified
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
      Pending Verification
    </span>
  );
};

export const AlertBanner: React.FC<{
  tone: 'error' | 'success' | 'warning' | 'info';
  message: string;
  onDismiss?: () => void;
}> = ({ tone, message, onDismiss }) => {
  const styles = {
    error: 'bg-red-50 border-red-200 text-red-800',
    success: 'bg-teal-50 border-teal-200 text-teal-900',
    warning: 'bg-amber-50 border-amber-200 text-amber-900',
    info: 'bg-slate-100 border-slate-200 text-navy-900',
  }[tone];

  const Icon =
    tone === 'error'
      ? AlertCircle
      : tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
      ? AlertTriangle
      : Info;

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`border rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${styles}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="leading-relaxed">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="p-1 rounded hover:bg-black/5 shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

export const SeverityText: React.FC<{ severity: IncidentSeverity }> = ({ severity }) => {
  if (severity === 'critical') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Critical
      </span>
    );
  }
  if (severity === 'high') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        High Priority
      </span>
    );
  }
  if (severity === 'moderate') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 whitespace-nowrap">
        <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Moderate
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      Low
    </span>
  );
};

export const StatusText: React.FC<{ status: IncidentStatus }> = ({ status }) => {
  if (status === 'resolved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Resolved
      </span>
    );
  }
  if (status === 'dispatched' || status === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {formatStatusLabel(status)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-navy-800 whitespace-nowrap">
      <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {formatStatusLabel(status)}
    </span>
  );
};

export const ResilientImage: React.FC<{
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}> = ({ src, alt, className = 'w-full h-full object-cover', fallbackTitle }) => {
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 border border-slate-200 text-slate-500 p-6 text-center ${className}`}
      >
        <ShieldAlert className="w-8 h-8 text-navy-700 mb-2" aria-hidden="true" />
        <p className="text-sm font-medium text-navy-900">
          {fallbackTitle || alt}
        </p>
        <p className="text-xs text-slate-500 mt-1">Field media attachment unavailable</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const LoadingSkeletonRows: React.FC<{ rows?: number }> = ({ rows = 4 }) => {
  return (
    <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="p-4 flex items-center justify-between gap-4">
          <div className="space-y-2 flex-1">
            <div className="h-4 bg-slate-200 rounded w-1/3" />
            <div className="h-3 bg-slate-100 rounded w-2/3" />
          </div>
          <div className="h-4 bg-slate-200 rounded w-24 shrink-0" />
        </div>
      ))}
    </div>
  );
};

export const EmptyStatePanel: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto my-6">
    <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto mb-4 text-navy-800">
      <Inbox className="w-5 h-5" aria-hidden="true" />
    </div>
    <h3 className="text-base font-semibold text-navy-900">{title}</h3>
    <p className="text-sm text-slate-600 mt-1.5 max-w-md mx-auto leading-relaxed">
      {description}
    </p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-5 px-4 py-2 text-sm font-medium bg-navy-900 text-white rounded-lg hover:bg-navy-800 transition-colors"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const ErrorStatePanel: React.FC<{
  title?: string;
  errorMessage: string;
  onRetry?: () => void;
  onSwitchToDemo?: () => void;
}> = ({
  title = 'Unable to load workspace data',
  errorMessage,
  onRetry,
  onSwitchToDemo,
}) => (
  <div className="bg-white border border-red-200 rounded-xl p-8 max-w-2xl mx-auto my-6">
    <div className="flex items-start gap-4">
      <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0 text-red-700">
        <AlertTriangle className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="flex-1">
        <h3 className="text-base font-semibold text-navy-900">{title}</h3>
        <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{errorMessage}</p>
        <div className="flex flex-wrap items-center gap-3 mt-5">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-navy-900 text-white rounded-lg hover:bg-navy-800 transition-colors"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Retry Connection
            </button>
          )}
          {import.meta.env.DEV && onSwitchToDemo && (
            <button
              type="button"
              onClick={onSwitchToDemo}
              className="px-4 py-2 text-sm font-medium bg-white border border-slate-300 text-navy-900 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Switch to Demonstration Data
            </button>
          )}
        </div>
      </div>
    </div>
  </div>
);
