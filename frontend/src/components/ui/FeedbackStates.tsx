import React from 'react';
import { AlertTriangle, FlaskConical, FolderOpen, RefreshCw } from 'lucide-react';
import { Button } from './Button';

export function SyntheticBanner({ message }: { message?: string }) {
  return (
    <div
      role="note"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50/90 px-4 py-2.5 text-xs text-sky-950"
    >
      <div className="flex items-center gap-2.5">
        <FlaskConical className="h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
        <span>
          <strong className="font-semibold">Synthetic Demonstration Dataset:</strong>{' '}
          {message ||
            'All clinical records, operational counts, and schedules are fictional de-identified demo records. Clinical decisions remain strictly under qualified medical supervision.'}
        </span>
      </div>
    </div>
  );
}

export function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
        >
          <div className="h-3.5 w-28 rounded bg-slate-200" />
          <div className="mt-4 h-7 w-16 rounded bg-slate-200" />
          <div className="mt-3 h-3 w-24 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-700">
        <FolderOpen className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
    >
      <div className="flex items-center gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </Button>
      )}
    </div>
  );
}
