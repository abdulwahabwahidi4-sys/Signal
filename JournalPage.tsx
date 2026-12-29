import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { JournalTrade, Language, MarketType } from '../lib/engines/types.ts';
import { fmtPct, fmtPrice, fmtUsd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { ErrorNote, MetricBlock, Panel, StatusText } from '../components/ui.tsx';

export function JournalPage({
  lang,
  defaultSymbol,
  defaultMarket,
}: {
  lang: Language;
  defaultSymbol: string;
  defaultMarket: MarketType;
}) {
  const [trades, setTrades] = useState<JournalTrade[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    symbol: defaultSymbol,
    side: 'LONG' as 'LONG' | 'SHORT',
    market: defaultMarket,
    entryPrice: '',
    exitPrice: '',
    sizeUsd: '',
    leverage: '5',
    feesUsd: '0',
    rrPlanned: '2',
    strategy: 'SMC OB + MTF',
    mistakes: '',
    lessons: '',
    screenshotUrl: '',
  });

  useEffect(() => {
    fetch('/api/journal')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.trades)) {
          setTrades(d.trades);
          localStorage.setItem('aitp_journal_backup', JSON.stringify(d.trades));
        }
      })
      .catch(() => {
        try {
          const cached = localStorage.getItem('aitp_journal_backup');
          if (cached) setTrades(JSON.parse(cached));
        } catch {
          // ignore
        }
      });
  }, []);

  const submitTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          entryPrice: Number(form.entryPrice),
          exitPrice: Number(form.exitPrice),
          sizeUsd: Number(form.sizeUsd),
          leverage: Number(form.leverage),
          feesUsd: Number(form.feesUsd),
          rrPlanned: Number(form.rrPlanned),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save trade');
      setTrades(data.trades);
      localStorage.setItem('aitp_journal_backup', JSON.stringify(data.trades));
      setForm({ ...form, entryPrice: '', exitPrice: '', sizeUsd: '', mistakes: '', lessons: '', screenshotUrl: '' });
    } catch (err: any) {
      setError(err?.message || 'Error saving trade');
    } finally {
      setSaving(false);
    }
  };

  const deleteTrade = async (id: string) => {
    const res = await fetch(`/api/journal/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      const data = await res.json();
      setTrades(data.trades);
      localStorage.setItem('aitp_journal_backup', JSON.stringify(data.trades));
    }
  };

  const stats = useMemo(() => {
    const wins = trades.filter((t) => t.pnlUsd > 0);
    const totalPnl = trades.reduce((a, t) => a + t.pnlUsd, 0);
    const winRate = trades.length ? (wins.length / trades.length) * 100 : 0;
    const avgRr = trades.length ? trades.reduce((a, t) => a + t.rrPlanned, 0) / trades.length : 0;

    let cum = 0;
    let peak = 0;
    let maxDd = 0;
    const curve = [...trades]
      .reverse()
      .map((t, i) => {
        cum += t.pnlUsd;
        if (cum > peak) peak = cum;
        const dd = peak - cum;
        if (dd > maxDd) maxDd = dd;
        return { idx: `#${i + 1}`, pnl: Number(cum.toFixed(2)), symbol: t.symbol };
      });
    return { totalPnl, winRate, avgRr, maxDd, curve };
  }, [trades]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricBlock
          label={tr(lang, 'سود/زیان کل', 'Total Net PnL')}
          value={fmtUsd(stats.totalPnl)}
          sub={`${trades.length} ${tr(lang, 'معامله ثبت‌شده', 'trades logged')}`}
          tone={stats.totalPnl >= 0 ? 'bull' : 'bear'}
        />
        <MetricBlock label={tr(lang, 'نرخ برد', 'Win Rate')} value={`${stats.winRate.toFixed(1)}%`} />
        <MetricBlock label={tr(lang, 'میانگین R:R برنامه‌ریزی‌شده', 'Average Planned R:R')} value={`1:${stats.avgRr.toFixed(2)}`} />
        <MetricBlock label={tr(lang, 'حداکثر افت سرمایه (Max DD)', 'Max Drawdown ($)')} value={`-${fmtUsd(stats.maxDd)}`} tone="bear" />
      </div>

      {stats.curve.length > 0 && (
        <Panel title={tr(lang, 'منحنی رشد سرمایه (Equity Curve)', 'Cumulative PnL Curve')}>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.curve}>
                <XAxis dataKey="idx" stroke="#6C788E" fontSize={10} />
                <YAxis stroke="#6C788E" fontSize={10} width={56} />
                <Tooltip contentStyle={{ backgroundColor: '#111722', border: '1px solid #1F2A3C', fontSize: 12 }} />
                <Area type="monotone" dataKey="pnl" stroke="#2F81F7" strokeWidth={2} fill="#2F81F7" fillOpacity={0.18} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      )}

      <Panel title={tr(lang, 'ثبت دستی معامله جدید', 'Register Manual Trade')}>
        {error && <div className="mb-3"><ErrorNote message={error} /></div>}
        <form onSubmit={submitTrade} className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <label className="text-[#6C788E]">
            {tr(lang, 'نماد', 'Symbol')}
            <input
              required
              value={form.symbol}
              onChange={(e) => setForm({ ...form, symbol: e.target.value.toUpperCase() })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 font-mono-num text-[#E5E9F0]"
            />
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'جهت', 'Side')}
            <select
              value={form.side}
              onChange={(e) => setForm({ ...form, side: e.target.value as 'LONG' | 'SHORT' })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 text-[#E5E9F0]"
            >
              <option value="LONG">LONG</option>
              <option value="SHORT">SHORT</option>
            </select>
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'قیمت ورود', 'Entry Price')}
            <input
              required
              type="number"
              step="any"
              value={form.entryPrice}
              onChange={(e) => setForm({ ...form, entryPrice: e.target.value })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 font-mono-num text-[#E5E9F0]"
            />
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'قیمت خروج', 'Exit Price')}
            <input
              required
              type="number"
              step="any"
              value={form.exitPrice}
              onChange={(e) => setForm({ ...form, exitPrice: e.target.value })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 font-mono-num text-[#E5E9F0]"
            />
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'حجم پوزیشن ($)', 'Size (USD)')}
            <input
              required
              type="number"
              step="any"
              value={form.sizeUsd}
              onChange={(e) => setForm({ ...form, sizeUsd: e.target.value })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 font-mono-num text-[#E5E9F0]"
            />
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'اهرم', 'Leverage')}
            <input
              type="number"
              min={1}
              max={125}
              value={form.leverage}
              onChange={(e) => setForm({ ...form, leverage: e.target.value })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 font-mono-num text-[#E5E9F0]"
            />
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'کارمزد ($)', 'Fees ($)')}
            <input
              type="number"
              step="any"
              value={form.feesUsd}
              onChange={(e) => setForm({ ...form, feesUsd: e.target.value })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 font-mono-num text-[#E5E9F0]"
            />
          </label>
          <label className="text-[#6C788E]">
            {tr(lang, 'استراتژی', 'Strategy')}
            <input
              value={form.strategy}
              onChange={(e) => setForm({ ...form, strategy: e.target.value })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 text-[#E5E9F0]"
            />
          </label>
          <label className="col-span-2 text-[#6C788E]">
            {tr(lang, 'اشتباهات و درس‌ها', 'Mistakes & Lessons')}
            <input
              value={form.lessons}
              onChange={(e) => setForm({ ...form, lessons: e.target.value })}
              placeholder={tr(lang, 'چه چیزی خوب یا اشتباه بود؟', 'What worked or went wrong?')}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 text-[#E5E9F0]"
            />
          </label>
          <label className="col-span-2 text-[#6C788E]">
            {tr(lang, 'لینک اسکرین‌شات (اختیاری)', 'Screenshot URL (optional)')}
            <input
              value={form.screenshotUrl}
              onChange={(e) => setForm({ ...form, screenshotUrl: e.target.value })}
              placeholder="https://..."
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 text-[#E5E9F0]"
            />
          </label>
          <div className="col-span-2 sm:col-span-4">
            <button
              disabled={saving}
              type="submit"
              className="min-h-[44px] rounded-lg bg-[#2F81F7] px-5 text-xs font-medium text-white hover:bg-[#256ED8] disabled:opacity-50"
            >
              {saving ? tr(lang, 'در حال ذخیره...', 'Saving...') : tr(lang, 'ثبت معامله در ژورنال', 'Save Trade to Journal')}
            </button>
          </div>
        </form>
      </Panel>

      <Panel title={tr(lang, 'تاریخچه معاملات ثبت‌شده', 'Logged Trades')}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="border-b border-[#1A2434] text-[#6C788E]">
                <th className="py-2 text-start font-medium">{tr(lang, 'نماد / جهت', 'Symbol / Side')}</th>
                <th className="py-2 text-end font-medium">{tr(lang, 'ورود / خروج', 'Entry / Exit')}</th>
                <th className="py-2 text-end font-medium">{tr(lang, 'حجم / اهرم', 'Size / Lev')}</th>
                <th className="py-2 text-end font-medium">PnL</th>
                <th className="py-2 text-start font-medium px-3">{tr(lang, 'استراتژی و یادداشت', 'Strategy / Notes')}</th>
                <th className="py-2 text-end font-medium"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A2434]">
              {trades.map((t) => (
                <tr key={t.id}>
                  <td className="py-2.5 font-mono-num">
                    <div className="font-semibold text-[#E5E9F0]">{t.symbol}</div>
                    <StatusText status={t.side} />
                  </td>
                  <td className="py-2.5 text-end font-mono-num text-[#E5E9F0]">
                    {fmtPrice(t.entryPrice)} → {fmtPrice(t.exitPrice)}
                  </td>
                  <td className="py-2.5 text-end font-mono-num text-[#9AA5B8]">
                    {fmtUsd(t.sizeUsd, true)} · {t.leverage}×
                  </td>
                  <td className={`py-2.5 text-end font-mono-num font-semibold ${t.pnlUsd >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                    {fmtUsd(t.pnlUsd)}
                    <div className="text-[10px]">{fmtPct(t.pnlPct, 1)}</div>
                  </td>
                  <td className="px-3 py-2.5 text-[#9AA5B8]">
                    <div className="text-[#E5E9F0]">{t.strategy}</div>
                    {t.lessons && <div className="text-[11px]">{t.lessons}</div>}
                  </td>
                  <td className="py-2.5 text-end">
                    <button
                      onClick={() => deleteTrade(t.id)}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[#6C788E] hover:bg-[#1C1216] hover:text-[#EF4444]"
                      title="Delete trade"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {trades.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#6C788E]">
                    {tr(lang, 'هنوز معامله‌ای ثبت نشده است. اولین معامله خود را در فرم بالا اضافه کنید.', 'No trades logged yet. Add your first trade above.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
