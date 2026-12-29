import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { AlertRule, Language, MarketType, Timeframe } from '../lib/engines/types.ts';
import { tr } from '../lib/i18n.ts';
import { Panel, StatusText } from '../components/ui.tsx';

const CONDITIONS: Array<{ value: AlertRule['condition']; fa: string; en: string }> = [
  { value: 'PRICE_ABOVE', fa: 'عبور قیمت به بالای سطح', en: 'Price Above Level' },
  { value: 'PRICE_BELOW', fa: 'عبور قیمت به پایین سطح', en: 'Price Below Level' },
  { value: 'BOS_DETECTED', fa: 'تشخیص شکست ساختار (BOS)', en: 'BOS Detected' },
  { value: 'CHOCH_DETECTED', fa: 'تغییر کاراکتر (CHoCH)', en: 'CHoCH Detected' },
  { value: 'FVG_DETECTED', fa: 'تشکیل گپ ارزش منصفانه (FVG)', en: 'FVG Formation' },
  { value: 'LIQUIDITY_SWEEP', fa: 'جاروب نقدینگی (Sweep)', en: 'Liquidity Sweep' },
  { value: 'VOLUME_SPIKE', fa: 'جهش حجم (نسبت ×)', en: 'Volume Spike (Ratio ×)' },
  { value: 'FUNDING_HIGH', fa: 'نرخ فاندینگ بالاتر از (%)', en: 'Funding Rate Above (%)' },
  { value: 'OI_CHANGE', fa: 'تغییر ۱ ساعته OI بیشتر از (%)', en: 'OI 1h Change Above (%)' },
];

export function AlertsPage({
  lang,
  symbol,
  market,
  timeframe,
  livePrice,
  alerts,
  onAdd,
  onToggle,
  onDelete,
}: {
  lang: Language;
  symbol: string;
  market: MarketType;
  timeframe: Timeframe;
  livePrice: number | null;
  alerts: AlertRule[];
  onAdd: (payload: { symbol: string; market: MarketType; timeframe: Timeframe; condition: AlertRule['condition']; threshold: number }) => Promise<void>;
  onToggle: (id: string, active: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [cond, setCond] = useState<AlertRule['condition']>('PRICE_ABOVE');
  const [threshold, setThreshold] = useState<string>(livePrice ? String(Number((livePrice * 1.01).toFixed(2))) : '50000');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onAdd({ symbol, market, timeframe, condition: cond, threshold: Number(threshold) || 0 });
    } finally {
      setSaving(false);
    }
  };

  const needsNumber = ['PRICE_ABOVE', 'PRICE_BELOW', 'VOLUME_SPIKE', 'FUNDING_HIGH', 'OI_CHANGE'].includes(cond);

  return (
    <div className="space-y-4">
      <Panel
        title={tr(lang, 'ایجاد هشدار لحظه‌ای (داخل برنامه)', 'Create Live In-App Alert')}
        meta={tr(lang, 'هشدارها زمانی که برنامه باز است روی داده‌های واقعی بایننس بررسی می‌شوند.', 'Evaluated continuously against live Binance feeds while the app is open.')}
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-4">
          <label className="text-[#6C788E]">
            {tr(lang, 'شرط هشدار', 'Condition')}
            <select
              value={cond}
              onChange={(e) => setCond(e.target.value as AlertRule['condition'])}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 text-[#E5E9F0]"
            >
              {CONDITIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {lang === 'fa' ? c.fa : c.en}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'مقدار آستانه', 'Threshold')}
            <input
              type="number"
              step="any"
              disabled={!needsNumber}
              value={needsNumber ? threshold : '0'}
              onChange={(e) => setThreshold(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 font-mono-num text-[#E5E9F0] disabled:opacity-40"
            />
          </label>
          <div className="flex items-end text-[#9AA5B8]">
            {symbol} · {timeframe} · {market.toUpperCase()}
          </div>
          <div className="flex items-end">
            <button
              disabled={saving}
              type="submit"
              className="min-h-[42px] w-full rounded-lg bg-[#2F81F7] px-4 font-medium text-white hover:bg-[#256ED8] disabled:opacity-50"
            >
              {tr(lang, 'افزودن هشدار', 'Add Alert')}
            </button>
          </div>
        </form>
      </Panel>

      <Panel title={`${tr(lang, 'هشدارهای ثبت‌شده', 'Configured Alerts')} (${alerts.length})`}>
        <div className="divide-y divide-[#1A2434] text-xs">
          {alerts.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="font-mono-num font-semibold text-[#E5E9F0]">
                  {a.symbol} · {a.timeframe} · {a.condition} {a.threshold > 0 ? `@ ${a.threshold}` : ''}
                </div>
                <div className="mt-0.5 text-[#6C788E]">
                  <StatusText status={a.triggered ? 'WATCHLIST' : a.active ? 'ACTIVE' : 'INACTIVE'} />
                  {a.lastMessage && <span className="ms-2 text-[#FCD34D]">{a.lastMessage}</span>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onToggle(a.id, !a.active)}
                  className="min-h-[38px] rounded-lg border border-[#1F2A3C] bg-[#161E2E] px-3 text-xs text-[#E5E9F0] hover:bg-[#1E293B]"
                >
                  {a.active ? tr(lang, 'توقف', 'Pause') : tr(lang, 'فعال‌سازی', 'Resume')}
                </button>
                <button
                  onClick={() => onDelete(a.id)}
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-[#6C788E] hover:bg-[#1C1216] hover:text-[#EF4444]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
          {alerts.length === 0 && (
            <p className="py-6 text-center text-[#6C788E]">
              {tr(lang, 'هیچ هشداری تعریف نشده است.', 'No alerts created yet.')}
            </p>
          )}
        </div>
      </Panel>
    </div>
  );
}
