import { Download } from 'lucide-react';
import type { Language, MarketType, Timeframe, UserSettings } from '../lib/engines/types.ts';
import { tr } from '../lib/i18n.ts';
import { Panel } from '../components/ui.tsx';

export function SettingsPage({
  lang,
  settings,
  onUpdate,
}: {
  lang: Language;
  settings: UserSettings;
  onUpdate: (next: UserSettings) => void;
}) {
  return (
    <div className="space-y-4">
      <Panel title={tr(lang, 'تنظیمات زبان و حساب معاملاتی', 'Language & Default Workspace Settings')}>
        <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-[#6C788E]">
            {tr(lang, 'زبان رابط کاربری', 'Interface Language')}
            <select
              value={settings.language}
              onChange={(e) => onUpdate({ ...settings, language: e.target.value as Language })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 text-[#E5E9F0]"
            >
              <option value="fa">فارسی / دری (RTL)</option>
              <option value="en">English (LTR)</option>
            </select>
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'بازار پیش‌فرض', 'Default Market')}
            <select
              value={settings.defaultMarket}
              onChange={(e) => onUpdate({ ...settings, defaultMarket: e.target.value as MarketType })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 text-[#E5E9F0]"
            >
              <option value="futures">USDT-M Futures</option>
              <option value="spot">Spot</option>
            </select>
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'تایم‌فریم پیش‌فرض', 'Default Timeframe')}
            <select
              value={settings.defaultTimeframe}
              onChange={(e) => onUpdate({ ...settings, defaultTimeframe: e.target.value as Timeframe })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 text-[#E5E9F0]"
            >
              {['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w'].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'موجودی پیش‌فرض حساب ($)', 'Default Account Balance ($)')}
            <input
              type="number"
              value={settings.accountBalance}
              onChange={(e) => onUpdate({ ...settings, accountBalance: Number(e.target.value) || 0 })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 font-mono-num text-[#E5E9F0]"
            />
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'سقف ضرر روزانه (%)', 'Max Daily Loss (%)')}
            <input
              type="number"
              step="0.5"
              value={settings.maxDailyLossPct}
              onChange={(e) => onUpdate({ ...settings, maxDailyLossPct: Number(e.target.value) || 1 })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 font-mono-num text-[#E5E9F0]"
            />
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'کارمزد Taker (%)', 'Taker Fee (%)')}
            <input
              type="number"
              step="0.01"
              value={settings.takerFeePct}
              onChange={(e) => onUpdate({ ...settings, takerFeePct: Number(e.target.value) || 0 })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 font-mono-num text-[#E5E9F0]"
            />
          </label>
        </div>
      </Panel>

      <Panel
        title={tr(lang, 'امنیت و دسترسی بایننس', 'Security & API Boundaries')}
      >
        <ul className="list-disc space-y-1.5 ps-4 text-xs leading-relaxed text-[#9AA5B8]">
          <li>{tr(lang, 'برنامه بدون نیاز به کلید API با داده‌های عمومی و رسمی بایننس کار می‌کند.', 'The platform operates strictly on public official Binance APIs without requiring private API keys.')}</li>
          <li>{tr(lang, 'هیچ مجوز برداشت (Withdrawal) یا معامله خودکار درخواست نمی‌شود.', 'No withdrawal permissions or automated live execution are enabled.')}</li>
          <li>{tr(lang, 'تمام کلیدهای سمت سرور (مانند کلید هوش مصنوعی) منحصراً روی سرور باقی می‌مانند.', 'All server credentials remain exclusively on the backend server.')}</li>
        </ul>
      </Panel>

      <Panel
        title={tr(lang, 'خروجی کامل سورس‌کد (ZIP)', 'Export Verified Source Archive (ZIP)')}
        meta={tr(lang, 'بدون فایل‌های محرمانه (.env) و بدون پوشه node_modules', 'Excludes secrets (.env), data, dist, and node_modules')}
      >
        <a
          href="/api/export/zip"
          download="ai-trading-pro-v9.zip"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#2F81F7] px-4 text-xs font-medium text-white hover:bg-[#256ED8]"
        >
          <Download className="h-4 w-4" />
          {tr(lang, 'دانلود فایل ZIP پروژه', 'Download ai-trading-pro-v9.zip')}
        </a>
      </Panel>
    </div>
  );
}
