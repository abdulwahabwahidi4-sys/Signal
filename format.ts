export function fmtPrice(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs === 0) return '0.00';
  if (abs >= 1000) return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (abs >= 10) return val.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  if (abs >= 1) return val.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  if (abs >= 0.01) return val.toLocaleString('en-US', { minimumFractionDigits: 5, maximumFractionDigits: 5 });
  return val.toLocaleString('en-US', { minimumFractionDigits: 7, maximumFractionDigits: 7 });
}

export function fmtUsd(val: number | null | undefined, compact = false): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (compact) {
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  }
  return `${sign}$${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtPct(val: number | null | undefined, digits = 2, showSign = true): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = showSign && val > 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}%`;
}

export function fmtNum(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtTimeAgo(ts: number | string | null | undefined, lang: 'fa' | 'en' = 'en'): string {
  if (!ts) return '—';
  const ms = typeof ts === 'string' ? new Date(ts).getTime() : ts;
  if (!Number.isFinite(ms)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return lang === 'fa' ? `${diffSec} ثانیه پیش` : `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return lang === 'fa' ? `${diffMin} دقیقه پیش` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'fa' ? `${diffHr} ساعت پیش` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return lang === 'fa' ? `${diffDay} روز پیش` : `${diffDay}d ago`;
}
