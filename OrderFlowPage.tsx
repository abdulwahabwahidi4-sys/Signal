import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Language, OrderFlowAnalysis } from '../lib/engines/types.ts';
import { fmtPct, fmtPrice, fmtUsd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { MetricBlock, Panel, StatusText } from '../components/ui.tsx';

export function OrderFlowPage({
  lang,
  symbol,
  orderFlow,
}: {
  lang: Language;
  symbol: string;
  orderFlow: OrderFlowAnalysis | null;
}) {
  if (!orderFlow) {
    return (
      <Panel title={tr(lang, 'تحلیل جریان سفارش', 'Order Flow Analysis')}>
        <p className="text-xs text-[#6C788E]">{tr(lang, 'در حال بارگذاری معاملات زنده...', 'Loading live aggTrades...')}</p>
      </Panel>
    );
  }

  const maxBucket = Math.max(
    1,
    ...orderFlow.footprintLevels.map((l) => Math.max(l.bidVol, l.askVol)),
  );

  const cvdChartData = orderFlow.cvdSeries.map((p) => ({
    t: new Date(p.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    cvd: Math.round(p.cvd),
    price: p.price,
  }));

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#3B2E14] bg-[#1A160D] px-4 py-2.5 text-xs text-[#FCD34D]">
        <strong>{tr(lang, 'شفافیت داده:', 'Data Transparency:')}</strong> {orderFlow.candleDeltaNote} ·{' '}
        <StatusText status="PARTIAL" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricBlock
          label={tr(lang, 'دلتای خالص (Live Window)', 'Net Delta (Live Window)')}
          value={fmtUsd(orderFlow.delta, true)}
          sub={`${fmtPct(orderFlow.deltaPct, 1)} · ${orderFlow.tradeWindowCount} trades (${orderFlow.tradeWindowDurationSec}s)`}
          tone={orderFlow.delta >= 0 ? 'bull' : 'bear'}
        />
        <MetricBlock
          label={tr(lang, 'روند CVD / تهاجم غالب', 'CVD Trend / Aggressor')}
          value={orderFlow.cvdTrend.toUpperCase()}
          sub={`${tr(lang, 'طرف غالب', 'Dominant')}: ${orderFlow.aggressor.toUpperCase()}`}
          tone={orderFlow.aggressor === 'buying' ? 'bull' : orderFlow.aggressor === 'selling' ? 'bear' : 'neutral'}
        />
        <MetricBlock
          label={tr(lang, 'عدم تعادل دفتر سفارش', 'Order Book Imbalance')}
          value={orderFlow.orderBookMetrics ? fmtPct(orderFlow.orderBookMetrics.imbalanceRatio * 100, 1) : '—'}
          sub={
            orderFlow.orderBookMetrics
              ? `Bid ${fmtUsd(orderFlow.orderBookMetrics.bidDepthUsd, true)} / Ask ${fmtUsd(orderFlow.orderBookMetrics.askDepthUsd, true)}`
              : '—'
          }
          tone={
            orderFlow.orderBookMetrics
              ? orderFlow.orderBookMetrics.imbalanceRatio > 0.1
                ? 'bull'
                : orderFlow.orderBookMetrics.imbalanceRatio < -0.1
                  ? 'bear'
                  : 'neutral'
              : 'neutral'
          }
        />
        <MetricBlock
          label={tr(lang, 'معاملات بزرگ (آستانه)', 'Large Trades Threshold')}
          value={fmtUsd(orderFlow.largeTradeThresholdUsd, true)}
          sub={`${orderFlow.largeTrades.length} ${tr(lang, 'معامله بزرگ شناسایی شد', 'detected in window')}`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* CVD Chart */}
        <Panel
          title={`${tr(lang, 'نمودار دلتای تجمعی حجم (CVD)', 'Cumulative Volume Delta (CVD)')} · ${symbol}`}
          meta={orderFlow.sourceLabel}
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={cvdChartData}>
                <defs>
                  <linearGradient id="cvdGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2F81F7" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#2F81F7" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="t" stroke="#6C788E" fontSize={10} tickLine={false} minTickGap={30} />
                <YAxis stroke="#6C788E" fontSize={10} tickLine={false} width={58} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#111722', border: '1px solid #1F2A3C', fontSize: 12 }}
                />
                <Area type="monotone" dataKey="cvd" stroke="#2F81F7" strokeWidth={2} fill="url(#cvdGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 space-y-2 border-t border-[#1A2434] pt-3 text-xs">
            <div>
              <span className="text-[#6C788E]">{tr(lang, 'جذب سفارش (Absorption):', 'Absorption:')} </span>
              <span className="text-[#E5E9F0]">{orderFlow.absorption.detail}</span>
            </div>
            <div>
              <span className="text-[#6C788E]">{tr(lang, 'واگرایی دلتا:', 'Delta Divergence:')} </span>
              <span className="text-[#E5E9F0]">{orderFlow.deltaDivergence.detail}</span>
            </div>
            <div>
              <span className="text-[#6C788E]">{tr(lang, 'عدم تعادل پشته‌ای (Stacked 3:1):', 'Stacked Imbalances (3:1):')} </span>
              <span className="text-[#E5E9F0]">
                {orderFlow.stackedImbalances.length
                  ? orderFlow.stackedImbalances
                      .map((s) => `${s.side.toUpperCase()} (${s.count} levels @ ${fmtPrice(s.startPrice)}–${fmtPrice(s.endPrice)})`)
                      .join(' · ')
                  : tr(lang, 'موردی در پنجره زنده یافت نشد', 'None in current live window')}
              </span>
            </div>
          </div>
        </Panel>

        {/* Footprint Table */}
        <Panel
          title={tr(lang, 'جدول فوت‌پرینت (پنجره معاملات زنده)', 'Footprint Buckets (Live Trade Window)')}
          meta={tr(lang, 'فوت‌پرینت تاریخی در REST رایگان بایننس ارائه نمی‌شود', 'Historical tick footprint is unavailable on free Binance REST')}
        >
          <div className="max-h-[340px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[#111722] text-[#6C788E]">
                <tr className="border-b border-[#1A2434]">
                  <th className="py-1.5 text-end font-medium">Bid (Sell)</th>
                  <th className="py-1.5 text-center font-medium">{tr(lang, 'قیمت', 'Price')}</th>
                  <th className="py-1.5 text-start font-medium">Ask (Buy)</th>
                  <th className="py-1.5 text-end font-medium">Delta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A2434]/60 font-mono-num">
                {orderFlow.footprintLevels.map((l) => (
                  <tr key={l.price}>
                    <td className="relative py-1.5 pe-2 text-end">
                      <div
                        className="pointer-events-none absolute inset-y-0 right-0 bg-[#EF4444]/15"
                        style={{ width: `${(l.bidVol / maxBucket) * 100}%` }}
                      />
                      <span className={`relative ${l.imbalance === 'sell' ? 'font-semibold text-[#EF4444]' : 'text-[#9AA5B8]'}`}>
                        {fmtUsd(l.bidVol, true)}
                      </span>
                    </td>
                    <td className="py-1.5 text-center font-semibold text-[#E5E9F0]">{fmtPrice(l.price)}</td>
                    <td className="relative py-1.5 ps-2 text-start">
                      <div
                        className="pointer-events-none absolute inset-y-0 left-0 bg-[#22C55E]/15"
                        style={{ width: `${(l.askVol / maxBucket) * 100}%` }}
                      />
                      <span className={`relative ${l.imbalance === 'buy' ? 'font-semibold text-[#22C55E]' : 'text-[#9AA5B8]'}`}>
                        {fmtUsd(l.askVol, true)}
                      </span>
                    </td>
                    <td className={`py-1.5 text-end ${l.delta >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                      {l.delta >= 0 ? '+' : ''}
                      {fmtUsd(l.delta, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      {/* Large Trades */}
      <Panel title={tr(lang, 'معاملات بزرگ شناسایی‌شده (Large Trades)', 'Detected Large Trades')}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-xs">
            <thead>
              <tr className="border-b border-[#1A2434] text-[#6C788E]">
                <th className="py-1.5 text-start font-medium">{tr(lang, 'زمان', 'Time')}</th>
                <th className="py-1.5 text-start font-medium">{tr(lang, 'سمت', 'Side')}</th>
                <th className="py-1.5 text-end font-medium">{tr(lang, 'قیمت', 'Price')}</th>
                <th className="py-1.5 text-end font-medium">{tr(lang, 'مقدار', 'Qty')}</th>
                <th className="py-1.5 text-end font-medium">{tr(lang, 'ارزش (USD)', 'Value')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A2434] font-mono-num">
              {orderFlow.largeTrades.map((t, i) => (
                <tr key={i}>
                  <td className="py-1.5 text-[#9AA5B8]">{new Date(t.time).toLocaleTimeString()}</td>
                  <td className="py-1.5">
                    <StatusText status={t.side === 'buy' ? 'LONG' : 'SHORT'} />
                  </td>
                  <td className="py-1.5 text-end text-[#E5E9F0]">{fmtPrice(t.price)}</td>
                  <td className="py-1.5 text-end text-[#9AA5B8]">{t.qty.toFixed(4)}</td>
                  <td className="py-1.5 text-end font-semibold text-[#E5E9F0]">{fmtUsd(t.quoteQty, true)}</td>
                </tr>
              ))}
              {orderFlow.largeTrades.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-[#6C788E]">
                    {tr(lang, 'معامله بزرگی در این پنجره دیده نشد.', 'No large trades above threshold in this window.')}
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
