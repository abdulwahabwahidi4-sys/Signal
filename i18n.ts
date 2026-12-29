import type { Language, PageId } from './engines/types.ts';

export const NAV_LABELS: Record<PageId, { en: string; fa: string }> = {
  dashboard: { en: 'Dashboard', fa: 'داشبورد' },
  market: { en: 'Live Market', fa: 'بازار زنده' },
  scanner: { en: 'Scanner', fa: 'اسکنر بازار' },
  ai: { en: 'AI Analyst', fa: 'تحلیل‌گر AI' },
  smc: { en: 'SMC / ICT', fa: 'SMC / ICT' },
  orderflow: { en: 'Order Flow', fa: 'جریان سفارش' },
  volume: { en: 'Volume Profile', fa: 'پروفایل حجم' },
  liquidation: { en: 'Derivatives', fa: 'مشتقات و لیکویید' },
  indicators: { en: 'Indicators', fa: 'اندیکاتورها' },
  news: { en: 'News Center', fa: 'مرکز اخبار' },
  calendar: { en: 'Calendar', fa: 'تقویم اقتصادی' },
  risk: { en: 'Risk Calc', fa: 'مدیریت ریسک' },
  journal: { en: 'Journal', fa: 'ژورنال معاملات' },
  alerts: { en: 'Alerts', fa: 'هشدارها' },
  settings: { en: 'Settings', fa: 'تنظیمات' },
  health: { en: 'System Health', fa: 'وضعیت سیستم' },
};

export function tr(lang: Language, fa: string, en: string): string {
  return lang === 'fa' ? fa : en;
}

export const DEFAULT_SETTINGS = {
  language: 'fa' as Language,
  defaultMarket: 'futures' as const,
  defaultSymbol: 'BTCUSDT',
  defaultTimeframe: '15m' as const,
  riskPreset: 'standard' as const,
  accountBalance: 1000,
  maxDailyLossPct: 3,
  maxWeeklyLossPct: 6,
  takerFeePct: 0.05,
  makerFeePct: 0.02,
  indicators: {
    ema9: true,
    ema20: true,
    ema50: true,
    ema100: false,
    ema200: true,
    sma20: false,
    sma50: false,
    sma200: false,
    bollinger: false,
    vwap: false,
    volumeProfile: true,
    smcZones: true,
  },
};
