import type {
  Candle,
  IndicatorSnapshot,
  Language,
  SMCAnalysis,
  Timeframe,
  UserSettings,
  VolumeProfileAnalysis,
} from '../lib/engines/types.ts';
import { fmtPrice } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { TradingChart } from '../components/TradingChart.tsx';
import { MetricBlock, Panel, StatusText } from '../components/ui.tsx';

export function SMCPage({
  lang,
  symbol,
  timeframe,
  candles,
  indicators,
  smc,
  volumeProfile,
  settings,
}: {
  lang: Language;
  symbol: string;
  timeframe: Timeframe;
  candles: Candle[];
  indicators: IndicatorSnapshot | null;
  smc: SMCAnalysis | null;
  volumeProfile: VolumeProfileAnalysis | null;
  settings: UserSettings;
}) {
  if (!smc) {
    return (
      <Panel title="SMC / ICT">
        <p className="text-xs text-[#6C788E]">{tr(lang, 'در حال محاسبه ساختار بازار...', 'Computing market structure...')}</p>
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricBlock
          label={tr(lang, 'روند ساختاری', 'Structure Trend')}
          value={smc.trend.toUpperCase()}
          sub={`${symbol} · ${timeframe}`}
          tone={smc.trend === 'bullish' ? 'bull' : smc.trend === 'bearish' ? 'bear' : 'neutral'}
        />
        <MetricBlock
          label={tr(lang, 'پریمیوم / دیسکانت', 'Premium / Discount')}
          value={smc.premiumDiscount ? smc.premiumDiscount.zone : '—'}
          sub={smc.premiumDiscount ? `EQ: $${fmtPrice(smc.premiumDiscount.equilibrium)} (${smc.premiumDiscount.positionPct.toFixed(1)}%)` : '—'}
          tone={smc.premiumDiscount?.zone === 'DISCOUNT' ? 'bull' : smc.premiumDiscount?.zone === 'PREMIUM' ? 'bear' : 'neutral'}
        />
        <MetricBlock
          label={tr(lang, 'اردربلاک / بریکر / میتیگیشن', 'OB / Breaker / Mitigation')}
          value={`+${smc.summary.activeBullOB} / -${smc.summary.activeBearOB}`}
          sub={`Breaker: ${smc.summary.breakers} · Mitig: ${smc.summary.mitigations}`}
        />
        <MetricBlock
          label="FVG / IFVG / Sweeps"
          value={`${smc.summary.activeFVG} / ${smc.summary.activeIFVG}`}
          sub={`Liquidity Sweeps: ${smc.summary.sweeps}`}
        />
      </div>

      <Panel
        title={`${tr(lang, 'نمودار ساختار هوشمند', 'SMC / ICT Annotated Chart')} · ${symbol} (${timeframe})`}
        meta={tr(lang, 'برچسب‌های BOS، CHoCH، MSS، SWEEP، PDH، PDL و EQ 0.5 از کندل‌های واقعی بایننس', 'BOS, CHoCH, MSS, SWEEP, PDH, PDL & EQ 0.5 derived from real Binance candles')}
      >
        <TradingChart
          candles={candles}
          indicators={indicators}
          smc={smc}
          volumeProfile={volumeProfile}
          config={{ ...settings.indicators, smcZones: true }}
          height={380}
          showSmcMarkers
        />
      </Panel>

      {/* Liquidity Map + PDH/PDL/PWH/PWL */}
      <Panel title={tr(lang, 'نقشه نقدینگی (داخلی، خارجی، روزانه، هفتگی)', 'Liquidity Map (Internal, External, Daily & Weekly)')}>
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-2.5">
            <div className="text-[#6C788E]">PDH / PDL</div>
            <div className="mt-1 font-mono-num text-[#E5E9F0]">
              {smc.liquidity.dailyHigh ? fmtPrice(smc.liquidity.dailyHigh) : '—'} /{' '}
              {smc.liquidity.dailyLow ? fmtPrice(smc.liquidity.dailyLow) : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-2.5">
            <div className="text-[#6C788E]">PWH / PWL</div>
            <div className="mt-1 font-mono-num text-[#E5E9F0]">
              {smc.liquidity.weeklyHigh ? fmtPrice(smc.liquidity.weeklyHigh) : '—'} /{' '}
              {smc.liquidity.weeklyLow ? fmtPrice(smc.liquidity.weeklyLow) : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-2.5">
            <div className="text-[#6C788E]">{tr(lang, 'نقدینگی خرید (BSL)', 'Buy-side Liquidity')}</div>
            <div className="mt-1 font-mono-num text-[#EF4444]">
              {smc.liquidity.bsl.slice(0, 2).map(fmtPrice).join(' · ') || '—'}
            </div>
          </div>
          <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-2.5">
            <div className="text-[#6C788E]">{tr(lang, 'نقدینگی فروش (SSL)', 'Sell-side Liquidity')}</div>
            <div className="mt-1 font-mono-num text-[#22C55E]">
              {smc.liquidity.ssl.slice(0, 2).map(fmtPrice).join(' · ') || '—'}
            </div>
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title={tr(lang, 'رویدادهای ساختاری (BOS / CHoCH / MSS / Sweep / IDM / Displacement)', 'Structure Events')}>
          <div className="max-h-[360px] overflow-x-auto overflow-y-auto">
            <table className="w-full min-w-[460px] text-xs">
              <thead className="sticky top-0 bg-[#111722] text-[#6C788E]">
                <tr className="border-b border-[#1A2434]">
                  <th className="py-2 text-start font-medium">{tr(lang, 'نوع', 'Type')}</th>
                  <th className="py-2 text-start font-medium">{tr(lang, 'جهت', 'Dir')}</th>
                  <th className="py-2 text-end font-medium">{tr(lang, 'محدوده قیمت', 'Price / Range')}</th>
                  <th className="py-2 text-end font-medium">TF</th>
                  <th className="py-2 text-end font-medium">{tr(lang, 'وضعیت', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A2434]">
                {[...smc.events].reverse().map((e, i) => (
                  <tr key={`${e.type}-${e.index}-${i}`}>
                    <td className="py-2 font-mono-num font-semibold text-[#E5E9F0]">{e.type}</td>
                    <td className="py-2">
                      <StatusText status={e.direction} />
                    </td>
                    <td className="py-2 text-end font-mono-num text-[#E5E9F0]">
                      {fmtPrice(e.price)}
                      {e.rangeHigh > e.rangeLow && (
                        <div className="text-[10px] text-[#6C788E]">
                          {fmtPrice(e.rangeLow)} – {fmtPrice(e.rangeHigh)}
                        </div>
                      )}
                    </td>
                    <td className="py-2 text-end font-mono-num text-[#9AA5B8]">{e.timeframe}</td>
                    <td className="py-2 text-end">
                      <StatusText status={e.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={tr(lang, 'زون‌های فعال (OB / Breaker / Mitigation / FVG / IFVG / EQH / EQL)', 'Detected SMC Zones')}>
          <div className="max-h-[360px] overflow-x-auto overflow-y-auto">
            <table className="w-full min-w-[460px] text-xs">
              <thead className="sticky top-0 bg-[#111722] text-[#6C788E]">
                <tr className="border-b border-[#1A2434]">
                  <th className="py-2 text-start font-medium">{tr(lang, 'نوع', 'Zone')}</th>
                  <th className="py-2 text-start font-medium">{tr(lang, 'جهت', 'Dir')}</th>
                  <th className="py-2 text-end font-medium">{tr(lang, 'بازه قیمت', 'Price Range')}</th>
                  <th className="py-2 text-end font-medium">TF</th>
                  <th className="py-2 text-end font-medium">{tr(lang, 'وضعیت', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A2434]">
                {[...smc.zones].reverse().map((z) => (
                  <tr key={z.id}>
                    <td className="py-2 font-mono-num font-semibold text-[#E5E9F0]">{z.type}</td>
                    <td className="py-2">
                      <StatusText status={z.direction} />
                    </td>
                    <td className="py-2 text-end font-mono-num text-[#E5E9F0]">
                      {fmtPrice(z.low)} – {fmtPrice(z.high)}
                    </td>
                    <td className="py-2 text-end font-mono-num text-[#9AA5B8]">{z.timeframe}</td>
                    <td className="py-2 text-end">
                      <StatusText status={z.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}
