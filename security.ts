import type { Request, Response, NextFunction } from 'express';

export const ALLOWED_TIMEFRAMES = new Set([
  '1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w',
]);

export const ALLOWED_MARKETS = new Set(['spot', 'futures']);

export function validateSymbol(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}USDT$/.test(cleaned)) return null;
  return cleaned;
}

export function validateTimeframe(raw: unknown, fallback = '15m'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim();
  return ALLOWED_TIMEFRAMES.has(cleaned) ? cleaned : fallback;
}

export function validateMarket(raw: unknown, fallback: 'spot' | 'futures' = 'futures'): 'spot' | 'futures' {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().toLowerCase();
  return ALLOWED_MARKETS.has(cleaned) ? (cleaned as 'spot' | 'futures') : fallback;
}

export function validateLimit(raw: unknown, fallback = 250, max = 1000): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.min(Math.floor(num), max);
}

export function sanitizeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function clampString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

interface Bucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, Bucket>();

  setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(windowMs, 30_000)).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'local';
    const now = Date.now();
    let bucket = buckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(ip, bucket);
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please retry shortly.',
        retryAfterMs: bucket.resetAt - now,
      });
      return;
    }
    next();
  };
}
