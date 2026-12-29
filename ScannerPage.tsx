import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Language, MarketType, ScannerResult, Timeframe } from '../lib/engines/types.ts';
import { fmtPct, fmtPrice, fmtTimeAgo, fmtUsd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { ErrorNote, LoadingBlock, Panel, StatusText } from '../components/ui.tsx';

interface ScannerPageProps {
  lang: Language;
  market: MarketType;
  timeframe: Timeframe;
  onSelectPair: (symbol: string) => void;
}

export function ScannerPage({ lang, market, timeframe, onSelectPair }: ScannerPageProps) {
  const [results, setResults] = useState<ScannerResult[]>([]);
  const [scannedCount, setScannedCount] = useState(0);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tfFilter, setTfFilter] = useState<Timeframe>(timeframe);
  const [dirFilter, setDirFilter] = useState<'ALL' | 'LONG' | 'SHORT' | 'NEUTRAL'>('ALL');
  const [minVol, setMinVol] = useState<number>(20_000_000);
  const [minScore, setMinScore] = useState<number>(0);

  const runScan = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/scanner?market=${market}&timeframe=${tfFilter}&minVolume=${minVol}&limit=24`,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Scanner error');
      setResults(data.results || []);
      setScannedCount(data.scannedCount || 0);
      setFetchedAt(data.fetchedAt || Date.now());
    } catch (err: any) {
      setError(err?.message || 'Failed to scan Binance market');
    } finally {
      setLoading(false);
    }
  }, [market, tfFilter, minVol]);

  useEffect(() => {
    runScan();
  }, [runScan]);

  const filtered = results.filter((r) => {
    if (dirFilter !== 'ALL' && r.direction !== dirFilter) return false;
    if (r.confidenceScore < minScore) return false;
    return true;
  });

  const pumpAlerts = results.filter((r) => r.pumpDumpAlert.active);

  return (
    <div className="space-y-4">
      <Panel
        title={tr(lang, 'اسکنر هوشمند بازار بایننس', 'Automatic Binance Market Scanner')}
        meta={`${tr(lang, 'تعداد جفت‌ارز بررسی‌شده', 'Pairs scanned')}: ${scannedCount} · ${tr(lang, 'آخرین اسکن', 'Last scan')}: ${fmtTimeAgo(fetchedAt, lang)}`}
        action={
          <button
            onClick={runScan}
            disabled={loading}
            className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2F81F7] px-3.5 text-xs font-medium text-white hover:bg-[#256ED8] disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {tr(lang, 'اسکن مجدد', 'Scan Now')}
          </button>
        }
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="text-xs text-[#6C788E]">
            {tr(lang, 'تایم‌فریم', 'Timeframe')}
            <select
              value={tfFilter}
              onChange={(e) => setTfFilter(e.target.value as Timeframe)}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-2.5 text-xs text-[#E5E9F0]"
            >
              {['5m', '15m', '30m', '1h', '4h'].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-[#6C788E]">
            {tr(lang, 'جهت معامله', 'Direction')}
            <select
              value={dirFilter}
              onChange={(e) => setDirFilter(e.target.value as any)}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-2.5 text-xs text-[#E5E9F0]"
            >
              <option value="ALL">{tr(lang, 'همه', 'All')}</option>
              <option value="LONG">LONG</option>
              <option value="SHORT">SHORT</option>
              <option value="NEUTRAL">NO TRADE / NEUTRAL</option>
            </select>
          </label>
          <label className="text-xs text-[#6C788E]">
            {tr(lang, 'حداقل حجم ۲۴ ساعته', 'Min 24h Volume')}
            <select
              value={minVol}
              onChange={(e) => setMinVol(Number(e.target.value))}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-2.5 text-xs text-[#E5E9F0]"
            >
              <option value={5000000}>$5M+</option>
              <option value={20000000}>$20M+</option>
              <option value={100000000}>$100M+</option>
              <option value={500000000}>$500M+</option>
            </select>
          </label>
          <label className="text-xs text-[#6C788E]">
            {tr(lang, 'حداقل امتیاز هم‌گرایی', 'Min Confluence Score')}
            <input
              type="number"
              min={0}
              max={95}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value) || 0)}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-2.5 font-mono-num text-xs text-[#E5E9F0]"
            />
          </label>
        </div>
      </Panel>

      {pumpAlerts.length > 0 && (
        <Panel
          title={tr(lang, 'هشدار فعالیت غیرعادی پامپ / دامپ (فقط هشدار — نه سیگنال ورود)', 'Abnormal Pump/Dump Activity Alerts (Alert Only)')}
          meta={tr(lang, 'برگرفته از الگوریتم پامپ/دامپ مخزن قبلی شما', 'Upgraded from your Signal/pumpdump.js engine')}
        >
          <div className="divide-y divide-[#1A2434]">
            {pumpAlerts.map((r) => (
              <div key={r.symbol} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                <div>
                  <button onClick={() => onSelectPair(r.symbol)} className="font-mono-num font-semibold text-[#F59E0B] hover:underline">
                    {r.symbol}
                  </button>
                  <span className="mx-2 text-[#6C788E]">·</span>
                  <span className="text-[#E5E9F0]">{r.pumpDumpAlert.note}</span>
                </div>
                <span className="font-mono-num text-[#9AA5B8]">Score {r.pumpDumpAlert.score}/100</span>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {error && <ErrorNote message={error} onRetry={runScan} />}
      {loading && results.length === 0 ? (
        <Panel>
          <LoadingBlock rows={6} />
        </Panel>
      ) : (
        <Panel title={`${tr(lang, 'نتایج رتبه‌بندی‌شده', 'Ranked Opportunities')} (${filtered.length})`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-xs">
              <thead>
                <tr className="border-b border-[#1A2434] text-[#6C788E]">
                  <th className="py-2 text-start font-medium">{tr(lang, 'نماد', 'Symbol')}</th>
                  <th className="py-2 text-end font-medium">{tr(lang, 'قیمت', 'Price')}</th>
                  <th className="py-2 text-start font-medium px-3">{tr(lang, 'جهت / وضعیت', 'Direction / Status')}</th>
                  <th className="py-2 text-start font-medium">{tr(lang, 'ستاپ و ساختار', 'Setup')}</th>
                  <th className="py-2 text-end font-medium">{tr(lang, 'ناحیه ورود', 'Entry Zone')}</th>
                  <th className="py-2 text-end font-medium">SL</th>
                  <th className="py-2 text-end font-medium">TP1 / TP2</th>
                  <th className="py-2 text-end font-medium">R:R</th>
                  <th className="py-2 text-end font-medium">{tr(lang, 'امتیاز', 'Score')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A2434] font-mono-num">
                {filtered.map((r) => (
                  <tr key={r.symbol} className="hover:bg-[#161E2E]/60">
                    <td className="py-2.5 text-start">
                      <button
                        onClick={() => onSelectPair(r.symbol)}
                        className="font-semibold text-[#60A5FA] hover:underline"
                      >
                        {r.symbol}
                      </button>
                      <div className="text-[11px] text-[#6C788E]">
                        {fmtUsd(r.quoteVolume24h, true)} · {fmtPct(r.change24h)}
                      </div>
                    </td>
                    <td className="py-2.5 text-end text-[#E5E9F0]">{fmtPrice(r.price)}</td>
                    <td className="px-3 py-2.5 text-start">
                      <StatusText status={r.direction} />
                      <div className="text-[11px] text-[#6C788E]">{r.status} · {r.mtfAlignment}</div>
                    </td>
                    <td className="py-2.5 text-start font-sans text-[#9AA5B8]">
                      {r.setup}
                      {r.oiChange1hPct !== null && (
                        <span className="ms-2 font-mono-num text-[11px] text-[#6C788E]">
                          OI {fmtPct(r.oiChange1hPct, 1)}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-end text-[#E5E9F0]">
                      {r.entryLow && r.entryHigh ? `${fmtPrice(r.entryLow)} – ${fmtPrice(r.entryHigh)}` : '—'}
                    </td>
                    <td className="py-2.5 text-end text-[#EF4444]">{r.stopLoss ? fmtPrice(r.stopLoss) : '—'}</td>
                    <td className="py-2.5 text-end text-[#22C55E]">
                      {r.tp1 && r.tp2 ? `${fmtPrice(r.tp1)} / ${fmtPrice(r.tp2)}` : '—'}
                    </td>
                    <td className="py-2.5 text-end text-[#E5E9F0]">{r.riskReward ? `1:${r.riskReward}` : '—'}</td>
                    <td className="py-2.5 text-end font-semibold text-[#E5E9F0]">{r.confidenceScore}/100</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && filtered.length === 0 && (
              <p className="py-6 text-center text-xs text-[#6C788E]">
                {tr(lang, 'هیچ جفت‌ارزی با این فیلترها پیدا نشد.', 'No pairs matched your current filters.')}
              </p>
            )}
          </div>
        </Panel>
      )}
    </div>
  );
}
