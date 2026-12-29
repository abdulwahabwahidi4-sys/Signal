import React from 'react';
import type { FeatureStatus } from '../lib/engines/types.ts';

export function Panel({
  title,
  meta,
  action,
  children,
  className = '',
}: {
  title?: string;
  meta?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-[#1F2A3C] bg-[#111722] p-4 ${className}`}>
      {(title || meta || action) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#1A2434] pb-2.5">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold text-[#E5E9F0]">{title}</h2>}
            {meta && <p className="mt-0.5 text-xs text-[#6C788E]">{meta}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function MetricBlock({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'neutral' | 'bull' | 'bear' | 'warn' | 'accent';
}) {
  const valueColor =
    tone === 'bull'
      ? 'text-[#22C55E]'
      : tone === 'bear'
        ? 'text-[#EF4444]'
        : tone === 'warn'
          ? 'text-[#F59E0B]'
          : tone === 'accent'
            ? 'text-[#60A5FA]'
            : 'text-[#E5E9F0]';
  return (
    <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] px-3 py-2.5">
      <div className="text-xs text-[#6C788E]">{label}</div>
      <div className={`font-mono-num mt-1 text-base font-semibold ${valueColor}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-[#9AA5B8]">{sub}</div>}
    </div>
  );
}

export function StatusText({ status }: { status: FeatureStatus | string }) {
  const map: Record<string, string> = {
    ACTIVE: 'text-[#22C55E]',
    CONFIRMED: 'text-[#22C55E]',
    BULLISH: 'text-[#22C55E]',
    LONG: 'text-[#22C55E]',
    PARTIAL: 'text-[#F59E0B]',
    ESTIMATED: 'text-[#F59E0B]',
    WATCHLIST: 'text-[#F59E0B]',
    FORMING: 'text-[#F59E0B]',
    REPORTED: 'text-[#9AA5B8]',
    NEUTRAL: 'text-[#9AA5B8]',
    'NO TRADE': 'text-[#9AA5B8]',
    INACTIVE: 'text-[#6C788E]',
    UNAVAILABLE: 'text-[#EF4444]',
    BEARISH: 'text-[#EF4444]',
    SHORT: 'text-[#EF4444]',
  };
  const key = status.toUpperCase();
  const cls = map[key] || 'text-[#9AA5B8]';
  return <span className={`font-mono-num text-xs font-medium ${cls}`}>{key}</span>;
}

export function LoadingBlock({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 py-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-9 animate-pulse rounded-lg bg-[#161E2E]" />
      ))}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#3B1F24] bg-[#1C1216] px-4 py-3 text-sm text-[#FCA5A5]">
      <span>{message}</span>
      {onRetry && (
        <button
          onClick={onRetry}
          className="min-h-[40px] rounded-lg border border-[#5B2930] bg-[#28161B] px-3 text-xs font-medium text-[#FCA5A5] hover:bg-[#351C23] whitespace-nowrap shrink-0"
        >
          Retry
        </button>
      )}
    </div>
  );
}
