import { Area, AreaChart, Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DerivativesData, Language } from '../lib/engines/types.ts';
import { fmtPct, fmtPrice, fmtUsd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { MetricBlock, Panel, StatusText } from '../components/ui.tsx';

export function LiquidationPage({
  lang,
  symbol,
  derivatives,
}: {
  lang: Language;
  symbol: string;
  derivatives: DerivativesData | null;
}) {
  if (!derivatives) {
    return (
      <Panel title={tr(lang, 'تحلیل مشتقات و لیکوییدیشن', 'Derivatives & Liquidation Analytics')}>
        <p className="text-xs text-[#6C788E]">
          {tr(
            lang,
            'این بخش مخصوص بازار فیوچرز USDT-M است. در حال بارگذاری داده‌های بایننس...',
            'This module uses Binance USDT-M Futures data. Loading...',
          )}
        </p>
      </Panel>
    );
  }

  const oiChart = derivatives.oiHistory.map((d) => ({
    t: new Date(d.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    oiM: Number((d.sumOpenInterestValue / 1e6).toFixed(2)),
  }));

  const maxEst = Math.max(1, ...derivatives.estimatedLiquidationClusters.map((c) => c.estimatedUsd));

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#3B1F24] bg-[#1C1216] px-4 py-3 text-xs text-[#FCA5A5]">
        <div className="font-semibold">
          {tr(lang, 'وضعیت داده‌های واقعی لیکوییدیشن:', 'Real Historical Liquidation Status:')}{' '}
          <StatusText status={derivatives.liquidationDataStatus} />
        </div>
        <p className="mt-1 text-[#E5E9F0]/80">{derivatives.liquidationDataReason}</p>
        <p className="mt-1 text-[#FCD34D]">{derivatives.estimatedLiquidationNote}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricBlock
          label={tr(lang, 'سود باز (Open Interest)', 'Open Interest (USD)')}
          value={fmtUsd(derivatives.openInterestValueUsd, true)}
          sub={`1h: ${fmtPct(derivatives.oiChange1hPct)} · 24h: ${fmtPct(derivatives.oiChange24hPct)}`}
          tone={derivatives.oiChange1hPct > 0 ? 'bull' : derivatives.oiChange1hPct < 0 ? 'bear' : 'neutral'}
        />
        <MetricBlock
          label={tr(lang, 'نرخ فاندینگ (Funding Rate)', 'Funding Rate')}
          value={fmtPct(derivatives.lastFundingRate * 100, 4)}
          sub={`Basis: ${fmtPct(derivatives.basisPct, 3)}`}
          tone={derivatives.lastFundingRate > 0.0005 ? 'warn' : derivatives.lastFundingRate < -0.0002 ? 'bull' : 'neutral'}
        />
        <MetricBlock
          label={tr(lang, 'نسبت لانگ/شورت (کل / برتر)', 'Long/Short (Global / Top)')}
          value={`${derivatives.globalLongShort.current?.ratio.toFixed(2) ?? '—'} / ${derivatives.topTraderLongShort.current?.ratio.toFixed(2) ?? '—'}`}
          sub={`Taker B/S: ${derivatives.takerBuySell.current?.ratio.toFixed(2) ?? '—'}`}
        />
        <MetricBlock
          label={tr(lang, 'احساسات بازار مشتقات', 'Futures Sentiment')}
          value={`${derivatives.sentimentLabel.toUpperCase()} (${derivatives.sentimentScore}/100)`}
          sub={`Mark: $${fmtPrice(derivatives.markPrice)}`}
          tone={
            derivatives.sentimentLabel === 'bullish'
              ? 'bull'
              : derivatives.sentimentLabel === 'bearish'
                ? 'bear'
                : 'neutral'
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title={`${tr(lang, 'تاریخچه Open Interest (میلیون دلار)', 'Open Interest History ($M)')} · ${symbol}`}>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={oiChart}>
                <defs>
                  <linearGradient id="oiGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22C55E" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#22C55E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="t" stroke="#6C788E" fontSize={10} tickLine={false} minTickGap={25} />
                <YAxis stroke="#6C788E" fontSize={10} tickLine={false} domain={['auto', 'auto']} width={58} />
                <Tooltip contentStyle={{ backgroundColor: '#111722', border: '1px solid #1F2A3C', fontSize: 12 }} />
                <Area type="monotone" dataKey="oiM" stroke="#22C55E" strokeWidth={2} fill="url(#oiGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title={tr(lang, 'خوشه‌های تخمینی لیکوییدیشن (بر اساس اهرم ۵× تا ۱۰۰×)', 'Estimated Liquidation Clusters (5x–100x)')}
          meta={tr(lang, 'برچسب: تخمینی (ESTIMATED) — نه داده تاریخی صرافی', 'ESTIMATED model from live OI & L/S ratio')}
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={derivatives.estimatedLiquidationClusters.map((c) => ({
                  label: `${c.leverage}x ${c.side === 'long' ? 'L' : 'S'}`,
                  usdM: Number((c.estimatedUsd / 1e6).toFixed(2)),
                  side: c.side,
                  price: c.price,
                }))}
              >
                <XAxis dataKey="label" stroke="#6C788E" fontSize={10} tickLine={false} />
                <YAxis stroke="#6C788E" fontSize={10} tickLine={false} width={48} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#111722', border: '1px solid #1F2A3C', fontSize: 12 }}
                  formatter={(v: any, _n: any, p: any) => [`$${v}M @ $${fmtPrice(p?.payload?.price)}`, 'Est. Liq']}
                />
                <Bar dataKey="usdM" radius={[4, 4, 0, 0]}>
                  {derivatives.estimatedLiquidationClusters.map((c, idx) => (
                    <Cell key={idx} fill={c.side === 'long' ? '#22C55E' : '#EF4444'} fillOpacity={0.8} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title={tr(lang, 'جزئیات سطوح تخمینی لیکوییدیشن', 'Estimated Liquidation Leverage Levels')}>
        <div className="space-y-1.5 font-mono-num text-xs">
          {derivatives.estimatedLiquidationClusters.map((c, i) => (
            <div key={i} className="grid grid-cols-[72px_100px_72px_1fr_84px] items-center gap-2">
              <span className={c.side === 'long' ? 'text-[#22C55E]' : 'text-[#EF4444]'}>
                {c.leverage}× {c.side.toUpperCase()}
              </span>
              <span className="text-[#E5E9F0]">${fmtPrice(c.price)}</span>
              <span className="text-[#9AA5B8]">{fmtPct(c.distancePct, 1)}</span>
              <div className="h-3 overflow-hidden rounded-sm bg-[#0E141F]">
                <div
                  className={c.side === 'long' ? 'h-full bg-[#22C55E]/70' : 'h-full bg-[#EF4444]/70'}
                  style={{ width: `${(c.estimatedUsd / maxEst) * 100}%` }}
                />
              </div>
              <span className="text-end text-[#E5E9F0]">{fmtUsd(c.estimatedUsd, true)}</span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
