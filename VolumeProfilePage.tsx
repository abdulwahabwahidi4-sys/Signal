import { useMemo, useState } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { analyzeVolumeProfile } from '../lib/engines/volumeProfile.ts';
import type { Candle, IndicatorSnapshot, Language, SMCAnalysis, UserSettings } from '../lib/engines/types.ts';
import { fmtPrice } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { TradingChart } from '../components/TradingChart.tsx';
import { MetricBlock, Panel, StatusText } from '../components/ui.tsx';

export function VolumeProfilePage({
  lang,
  symbol,
  candles,
  indicators,
  smc,
  settings,
}: {
  lang: Language;
  symbol: string;
  candles: Candle[];
  indicators: IndicatorSnapshot | null;
  smc: SMCAnalysis | null;
  settings: UserSettings;
}) {
  const [mode, setMode] = useState<'visible' | 'session' | 'fixed'>('visible');
  const [startPct, setStartPct] = useState(30);
  const [endPct, setEndPct] = useState(100);

  const vp = useMemo(() => {
    const startIdx = Math.floor((startPct / 100) * Math.max(0, candles.length - 1));
    const endIdx = Math.max(startIdx + 10, Math.floor((endPct / 100) * Math.max(0, candles.length - 1)));
    return analyzeVolumeProfile(candles, mode, startIdx, endIdx, 24);
  }, [candles, mode, startPct, endPct]);

  const maxVol = Math.max(1, ...vp.levels.map((l) => l.totalVolume));

  const devPocData = vp.developingPoc.map((d) => ({
    t: new Date(d.time * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    poc: Number(d.poc.toFixed(4)),
  }));

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#3B2E14] bg-[#1A160D] px-4 py-2.5 text-xs text-[#FCD34D]">
        <StatusText status="ESTIMATED" /> · {vp.sourceNote}
      </div>

      <Panel
        title={tr(lang, 'تنظیم بازه پروفایل حجم', 'Volume Profile Range Selector')}
        action={
          <div className="flex items-center gap-1 rounded-lg bg-[#0E141F] p-1">
            {(['visible', 'session', 'fixed'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`min-h-[38px] rounded-md px-3 text-xs font-medium whitespace-nowrap ${
                  mode === m ? 'bg-[#2F81F7] text-white' : 'text-[#9AA5B8] hover:text-white'
                }`}
              >
                {m === 'visible'
                  ? tr(lang, 'محدوده نمایشی', 'Visible')
                  : m === 'session'
                    ? tr(lang, 'سشن روزانه', 'Session')
                    : tr(lang, 'بازه دلخواه', 'Fixed Range')}
              </button>
            ))}
          </div>
        }
      >
        {mode === 'fixed' && (
          <div className="grid grid-cols-1 gap-4 text-xs text-[#9AA5B8] sm:grid-cols-2">
            <label>
              {tr(lang, 'شروع بازه', 'Range Start')}: {startPct}%
              <input
                type="range"
                min={0}
                max={Math.max(0, endPct - 10)}
                value={startPct}
                onChange={(e) => setStartPct(Number(e.target.value))}
                className="mt-2 w-full accent-[#2F81F7]"
              />
            </label>
            <label>
              {tr(lang, 'پایان بازه', 'Range End')}: {endPct}%
              <input
                type="range"
                min={Math.min(100, startPct + 10)}
                max={100}
                value={endPct}
                onChange={(e) => setEndPct(Number(e.target.value))}
                className="mt-2 w-full accent-[#2F81F7]"
              />
            </label>
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricBlock label="POC (Point of Control)" value={`$${fmtPrice(vp.poc)}`} tone="warn" />
        <MetricBlock label="VAH (Value Area High)" value={`$${fmtPrice(vp.vah)}`} tone="accent" />
        <MetricBlock label="VAL (Value Area Low)" value={`$${fmtPrice(vp.val)}`} tone="accent" />
        <MetricBlock
          label={tr(lang, 'ارزش منطقه (Value Area)', 'Value Area Share')}
          value={`${vp.valueAreaVolumePct.toFixed(1)}%`}
          sub={`HVN: ${vp.hvn.length} · LVN: ${vp.lvn.length}`}
        />
      </div>

      <Panel title={`${tr(lang, 'سطوح POC / VAH / VAL روی نمودار', 'Chart Overlay')} · ${symbol}`}>
        <TradingChart
          candles={candles}
          indicators={indicators}
          smc={smc}
          volumeProfile={vp}
          config={{ ...settings.indicators, volumeProfile: true }}
          height={340}
          showVolumeProfileLines
        />
      </Panel>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title={tr(lang, 'توزیع حجم در قیمت (HVN / LVN)', 'Volume-by-Price Distribution')}>
          <div className="space-y-1">
            {vp.levels.map((l, i) => {
              const buyW = (l.buyVolume / maxVol) * 100;
              const sellW = (l.sellVolume / maxVol) * 100;
              return (
                <div key={i} className="grid grid-cols-[88px_1fr_52px] items-center gap-2 text-[11px] font-mono-num">
                  <span className={l.nodeType === 'POC' ? 'font-semibold text-[#F59E0B]' : 'text-[#9AA5B8]'}>
                    {fmtPrice(l.priceMid)}
                  </span>
                  <div className={`flex h-4 overflow-hidden rounded-sm ${l.isValueArea ? 'bg-[#161E2E]' : 'bg-[#0E141F]'}`}>
                    <div className="bg-[#22C55E]/70" style={{ width: `${buyW}%` }} />
                    <div className="bg-[#EF4444]/70" style={{ width: `${sellW}%` }} />
                  </div>
                  <span
                    className={`text-end ${
                      l.nodeType === 'POC'
                        ? 'text-[#F59E0B]'
                        : l.nodeType === 'HVN'
                          ? 'text-[#60A5FA]'
                          : l.nodeType === 'LVN'
                            ? 'text-[#6C788E]'
                            : 'text-[#6C788E]'
                    }`}
                  >
                    {l.nodeType === 'NORMAL' ? '' : l.nodeType}
                  </span>
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel title={tr(lang, 'مسیر POC در حال توسعه (Developing POC)', 'Developing POC Curve')}>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={devPocData}>
                <XAxis dataKey="t" stroke="#6C788E" fontSize={10} tickLine={false} minTickGap={24} />
                <YAxis stroke="#6C788E" fontSize={10} tickLine={false} domain={['auto', 'auto']} width={66} />
                <Tooltip contentStyle={{ backgroundColor: '#111722', border: '1px solid #1F2A3C', fontSize: 12 }} />
                <Line type="stepAfter" dataKey="poc" stroke="#F59E0B" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#1A2434] pt-3 text-xs">
            <div>
              <div className="text-[#6C788E]">HVN (High Volume Nodes)</div>
              <div className="mt-1 font-mono-num text-[#60A5FA]">{vp.hvn.map(fmtPrice).join(' · ') || '—'}</div>
            </div>
            <div>
              <div className="text-[#6C788E]">LVN (Low Volume Nodes)</div>
              <div className="mt-1 font-mono-num text-[#9AA5B8]">{vp.lvn.map(fmtPrice).join(' · ') || '—'}</div>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
