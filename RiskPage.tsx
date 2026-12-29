import { useEffect, useMemo, useState } from 'react';
import { calculateRisk } from '../lib/engines/risk.ts';
import type { Language, UserSettings } from '../lib/engines/types.ts';
import { fmtPrice, fmtUsd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { ErrorNote, MetricBlock, Panel } from '../components/ui.tsx';

export function RiskPage({
  lang,
  symbol,
  livePrice,
  fundingRatePct,
  settings,
}: {
  lang: Language;
  symbol: string;
  livePrice: number | null;
  fundingRatePct: number;
  settings: UserSettings;
}) {
  const [balance, setBalance] = useState(settings.accountBalance);
  const [riskPct, setRiskPct] = useState(
    settings.riskPreset === 'conservative' ? 0.5 : settings.riskPreset === 'max' ? 2 : 1,
  );
  const [side, setSide] = useState<'LONG' | 'SHORT'>('LONG');
  const [entry, setEntry] = useState<number>(livePrice || 50000);
  const [stopLoss, setStopLoss] = useState<number>(livePrice ? Number((livePrice * 0.98).toFixed(2)) : 49000);
  const [tp1, setTp1] = useState<number>(livePrice ? Number((livePrice * 1.03).toFixed(2)) : 51500);
  const [tp2, setTp2] = useState<number>(livePrice ? Number((livePrice * 1.05).toFixed(2)) : 52500);
  const [tp3, setTp3] = useState<number>(livePrice ? Number((livePrice * 1.08).toFixed(2)) : 54000);
  const [leverage, setLeverage] = useState(5);
  const [expectedHours, setExpectedHours] = useState(16);
  const [takerFeePct, setTakerFeePct] = useState(settings.takerFeePct);

  useEffect(() => {
    if (livePrice && livePrice > 0) {
      setEntry(Number(livePrice.toFixed(4)));
      setStopLoss(Number((side === 'LONG' ? livePrice * 0.98 : livePrice * 1.02).toFixed(4)));
      setTp1(Number((side === 'LONG' ? livePrice * 1.03 : livePrice * 0.97).toFixed(4)));
      setTp2(Number((side === 'LONG' ? livePrice * 1.05 : livePrice * 0.95).toFixed(4)));
      setTp3(Number((side === 'LONG' ? livePrice * 1.08 : livePrice * 0.92).toFixed(4)));
    }
  }, [symbol]);

  const out = useMemo(
    () =>
      calculateRisk({
        balance,
        riskPct,
        side,
        entry,
        stopLoss,
        tp1,
        tp2,
        tp3,
        leverage,
        takerFeePct,
        fundingRatePct,
        expectedHours,
        maxDailyLossPct: settings.maxDailyLossPct,
        maxWeeklyLossPct: settings.maxWeeklyLossPct,
      }),
    [balance, riskPct, side, entry, stopLoss, tp1, tp2, tp3, leverage, takerFeePct, fundingRatePct, expectedHours, settings.maxDailyLossPct, settings.maxWeeklyLossPct],
  );

  return (
    <div className="space-y-4">
      <Panel
        title={`${tr(lang, 'ماشین‌حساب حرفه‌ای مدیریت ریسک و حجم پوزیشن', 'Professional Risk & Position Calculator')} · ${symbol}`}
        meta={tr(lang, 'محافظه‌کارانه: ۰.۵% · استاندارد: ۱% · حداکثر پیشنهادی: ۲%', 'Conservative: 0.5% · Standard: 1% · Max suggested: 2%')}
      >
        <div className="mb-4 flex flex-wrap gap-2">
          <div className="flex rounded-lg bg-[#0E141F] p-1">
            {(['LONG', 'SHORT'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setSide(s)}
                className={`min-h-[40px] rounded-md px-4 text-xs font-semibold ${
                  side === s
                    ? s === 'LONG'
                      ? 'bg-[#22C55E] text-[#052E16]'
                      : 'bg-[#EF4444] text-white'
                    : 'text-[#9AA5B8]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          {[0.5, 1, 2].map((p) => (
            <button
              key={p}
              onClick={() => setRiskPct(p)}
              className={`min-h-[40px] rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
                riskPct === p
                  ? 'border-[#2F81F7] bg-[#2F81F7]/20 text-[#93C5FD]'
                  : 'border-[#1F2A3C] bg-[#0E141F] text-[#9AA5B8]'
              }`}
            >
              {p}% {p === 0.5 ? tr(lang, 'محافظه‌کارانه', 'Conservative') : p === 1 ? tr(lang, 'استاندارد', 'Standard') : tr(lang, 'حداکثر', 'Max')}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            [tr(lang, 'موجودی حساب ($)', 'Balance ($)'), balance, setBalance],
            [tr(lang, 'درصد ریسک (%)', 'Risk (%)'), riskPct, setRiskPct],
            [tr(lang, 'قیمت ورود', 'Entry Price'), entry, setEntry],
            [tr(lang, 'حد ضرر (SL)', 'Stop Loss'), stopLoss, setStopLoss],
            [tr(lang, 'اهرم (Leverage)', 'Leverage (x)'), leverage, setLeverage],
            ['TP1', tp1, setTp1],
            ['TP2', tp2, setTp2],
            ['TP3', tp3, setTp3],
            [tr(lang, 'کارمزد Taker (%)', 'Taker Fee (%)'), takerFeePct, setTakerFeePct],
            [tr(lang, 'مدت نگهداری (ساعت)', 'Est. Hold (hrs)'), expectedHours, setExpectedHours],
          ].map(([label, val, setter]) => (
            <label key={label as string} className="text-xs text-[#6C788E]">
              {label as string}
              <input
                type="number"
                step="any"
                value={val as number}
                onChange={(e) => (setter as (n: number) => void)(Number(e.target.value))}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 font-mono-num text-xs text-[#E5E9F0] focus:border-[#2F81F7] focus:outline-none"
              />
            </label>
          ))}
        </div>
      </Panel>

      {!out.valid && out.error && <ErrorNote message={out.error} />}

      {out.warnings.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-[#3B2E14] bg-[#1A160D] p-3 text-xs text-[#FCD34D]">
          {out.warnings.map((w, i) => (
            <div key={i}>• {w}</div>
          ))}
        </div>
      )}

      {out.valid && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricBlock
              label={tr(lang, 'حجم پوزیشن (USD)', 'Position Notional')}
              value={fmtUsd(out.positionNotionalUsd)}
              sub={`${out.positionSizeBase.toFixed(4)} ${symbol.replace('USDT', '')}`}
              tone="accent"
            />
            <MetricBlock
              label={tr(lang, 'مارجین مورد نیاز', 'Required Margin')}
              value={fmtUsd(out.requiredMarginUsd)}
              sub={`Eff. Lev: ${out.effectiveLeverage.toFixed(2)}×`}
            />
            <MetricBlock
              label={tr(lang, 'ریسک واقعی (+ کارمزد/فاندینگ)', 'Net Risk (incl. fees)')}
              value={fmtUsd(out.netRiskUsd)}
              sub={`SL Dist: ${out.stopDistancePct.toFixed(2)}% · Fees: ${fmtUsd(out.totalEstCostUsd)}`}
              tone="bear"
            />
            <MetricBlock
              label={tr(lang, 'قیمت لیکویید تخمینی', 'Est. Liquidation Price')}
              value={`$${fmtPrice(out.estimatedLiquidationPrice)}`}
              sub={`${out.distanceToLiqPct.toFixed(2)}% ${tr(lang, 'فاصله از ورود', 'from entry')}`}
              tone="warn"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel title={tr(lang, 'اهداف قیمتی و نسبت ریسک به ریوارد', 'Take Profit & R:R Breakdown')}>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#1A2434] text-[#6C788E]">
                    <th className="py-2 text-start font-medium">Target</th>
                    <th className="py-2 text-end font-medium">{tr(lang, 'قیمت', 'Price')}</th>
                    <th className="py-2 text-end font-medium">R:R</th>
                    <th className="py-2 text-end font-medium">{tr(lang, 'سود خالص تخمینی', 'Est. Net Profit')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A2434] font-mono-num">
                  {out.tpMetrics.map((t) => (
                    <tr key={t.label}>
                      <td className="py-2 font-semibold text-[#E5E9F0]">{t.label}</td>
                      <td className="py-2 text-end text-[#E5E9F0]">${fmtPrice(t.price)}</td>
                      <td className="py-2 text-end text-[#60A5FA]">1:{t.rr.toFixed(2)}</td>
                      <td className={`py-2 text-end ${t.profitUsd >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                        {fmtUsd(t.profitUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>

            <Panel title={tr(lang, 'سقف ضرر روزانه و هفتگی', 'Capital Preservation Limits')}>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-3">
                  <div className="text-[#6C788E]">{tr(lang, 'حداکثر ضرر روزانه', 'Max Daily Loss')} ({settings.maxDailyLossPct}%)</div>
                  <div className="mt-1 font-mono-num text-base font-semibold text-[#EF4444]">{fmtUsd(out.maxDailyLossUsd)}</div>
                </div>
                <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-3">
                  <div className="text-[#6C788E]">{tr(lang, 'حداکثر ضرر هفتگی', 'Max Weekly Loss')} ({settings.maxWeeklyLossPct}%)</div>
                  <div className="mt-1 font-mono-num text-base font-semibold text-[#EF4444]">{fmtUsd(out.maxWeeklyLossUsd)}</div>
                </div>
              </div>
              <p className="mt-3 text-xs text-[#9AA5B8]">
                {tr(
                  lang,
                  'پس از رسیدن به سقف ضرر روزانه معامله را متوقف کنید. هرگز برای جبران ضرر وارد معامله انتقامی (Revenge Trading) نشوید.',
                  'Stop trading once your daily loss limit is reached. Never chase losses or increase size to recover.',
                )}
              </p>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
