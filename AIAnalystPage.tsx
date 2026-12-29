import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { Language, MarketType, Timeframe } from '../lib/engines/types.ts';
import { fmtPrice } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { ErrorNote, LoadingBlock, MetricBlock, Panel, StatusText } from '../components/ui.tsx';

interface AIResult {
  symbol: string;
  market: string;
  timeframe: string;
  livePrice: number;
  generatedAt: number;
  model: string;
  analysis: {
    decision: string;
    confidenceScore: number;
    currentCondition: string;
    mainTrend: string;
    keySupportResistance: string;
    liquidityLevels: string;
    smcStructure: string;
    orderFlowConfirmation: string;
    volumeProfileLevels: string;
    derivativesConditions: string;
    bullishScenario: string;
    bearishScenario: string;
    entryConditions: string;
    stopLoss: string;
    takeProfit1: string;
    takeProfit2: string;
    takeProfit3: string;
    riskRewardRatio: string;
    supportingReasons: string[];
    invalidatingReasons: string[];
    waitConditions: string[];
    disclaimer: string;
  };
}

export function AIAnalystPage({
  lang,
  symbol,
  market,
  timeframe,
}: {
  lang: Language;
  symbol: string;
  market: MarketType;
  timeframe: Timeframe;
}) {
  const [result, setResult] = useState<AIResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runAnalysis = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol, market, timeframe, language: lang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI analysis failed');
      setResult(data);
    } catch (err: any) {
      setError(err?.message || 'Could not generate AI market brief.');
    } finally {
      setLoading(false);
    }
  };

  const a = result?.analysis;

  return (
    <div className="space-y-4">
      <Panel
        title={tr(lang, 'تحلیل‌گر هوشمند بازار (۱۹ محور حرفه‌ای)', 'AI Market Analyst (19-Point Intelligence Brief)')}
        meta={tr(
          lang,
          'ترکیب داده‌های واقعی SMC/ICT، جریان سفارش، پروفایل حجم، اندیکاتورها، مشتقات، شاخص ترس و طمع و اخبار زنده',
          'Synthesizes live SMC/ICT, Order Flow, Volume Profile, Indicators, Derivatives, Fear & Greed, and News',
        )}
        action={
          <button
            onClick={runAnalysis}
            disabled={loading}
            className="flex min-h-[42px] items-center gap-2 rounded-lg bg-[#2F81F7] px-4 text-xs font-medium text-white hover:bg-[#256ED8] disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" />
            {loading
              ? tr(lang, 'در حال تحلیل داده زنده...', 'Analyzing live data...')
              : tr(lang, `اجرای تحلیل ${symbol} (${timeframe})`, `Run ${symbol} (${timeframe}) Analysis`)}
          </button>
        }
      >
        <p className="text-xs leading-relaxed text-[#9AA5B8]">
          {tr(
            lang,
            'اگر هم‌گرایی تایم‌فریم‌ها کافی نباشد یا نسبت ریسک به ریوارد نامناسب باشد، موتور تحلیل صریحاً وضعیت NO TRADE اعلام می‌کند. تصمیم نهایی معامله همیشه با شماست.',
            'If higher and lower timeframes conflict or risk/reward is insufficient, the engine explicitly outputs NO TRADE. Final trading decisions are always yours.',
          )}
        </p>
      </Panel>

      {error && <ErrorNote message={error} onRetry={runAnalysis} />}
      {loading && (
        <Panel>
          <LoadingBlock rows={8} />
        </Panel>
      )}

      {a && result && !loading && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricBlock
              label={tr(lang, 'تصمیم تحلیلی', 'Analytical Decision')}
              value={a.decision}
              sub={`${result.symbol} · ${result.timeframe} · $${fmtPrice(result.livePrice)}`}
              tone={a.decision === 'LONG' ? 'bull' : a.decision === 'SHORT' ? 'bear' : 'warn'}
            />
            <MetricBlock
              label={tr(lang, 'امتیاز هم‌گرایی', 'Confluence Score')}
              value={`${a.confidenceScore}/100`}
              sub={tr(lang, 'احتمال تضمینی نیست', 'Not a win probability')}
            />
            <MetricBlock label="Stop Loss" value={a.stopLoss} tone="bear" />
            <MetricBlock label="Risk / Reward" value={a.riskRewardRatio} sub={`TP1: ${a.takeProfit1}`} tone="accent" />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel title={tr(lang, 'وضعیت بازار و ساختار', 'Market Condition & Structure')}>
              <dl className="space-y-3 text-xs leading-relaxed">
                <div>
                  <dt className="font-semibold text-[#9AA5B8]">{tr(lang, '۱. وضعیت فعلی بازار', '1. Current Market Condition')}</dt>
                  <dd className="mt-0.5 text-[#E5E9F0]">{a.currentCondition}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#9AA5B8]">{tr(lang, '۲. روند اصلی', '2. Main Trend')}</dt>
                  <dd className="mt-0.5 text-[#E5E9F0]">{a.mainTrend}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#9AA5B8]">{tr(lang, '۳. حمایت و مقاومت کلیدی', '3. Key Support & Resistance')}</dt>
                  <dd className="mt-0.5 text-[#E5E9F0]">{a.keySupportResistance}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#9AA5B8]">{tr(lang, '۴. سطوح نقدینگی', '4. Liquidity Levels')}</dt>
                  <dd className="mt-0.5 text-[#E5E9F0]">{a.liquidityLevels}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#9AA5B8]">{tr(lang, '۵. ساختار SMC / ICT', '5. SMC Structure')}</dt>
                  <dd className="mt-0.5 text-[#E5E9F0]">{a.smcStructure}</dd>
                </div>
              </dl>
            </Panel>

            <Panel title={tr(lang, 'جریان سفارش، حجم و مشتقات', 'Order Flow, Volume Profile & Derivatives')}>
              <dl className="space-y-3 text-xs leading-relaxed">
                <div>
                  <dt className="font-semibold text-[#9AA5B8]">{tr(lang, '۶. تأیید جریان سفارش', '6. Order Flow Confirmation')}</dt>
                  <dd className="mt-0.5 text-[#E5E9F0]">{a.orderFlowConfirmation}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#9AA5B8]">{tr(lang, '۷. سطوح پروفایل حجم', '7. Volume Profile Levels')}</dt>
                  <dd className="mt-0.5 text-[#E5E9F0]">{a.volumeProfileLevels}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#9AA5B8]">{tr(lang, '۸. شرایط بازار مشتقات', '8. Derivatives Conditions')}</dt>
                  <dd className="mt-0.5 text-[#E5E9F0]">{a.derivativesConditions}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#22C55E]">{tr(lang, '۹. سناریوی صعودی', '9. Bullish Scenario')}</dt>
                  <dd className="mt-0.5 text-[#E5E9F0]">{a.bullishScenario}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#EF4444]">{tr(lang, '۱۰. سناریوی نزولی', '10. Bearish Scenario')}</dt>
                  <dd className="mt-0.5 text-[#E5E9F0]">{a.bearishScenario}</dd>
                </div>
              </dl>
            </Panel>
          </div>

          <Panel title={tr(lang, 'شرایط ورود، حد ضرر و اهداف قیمتی', 'Execution Plan & Levels')}>
            <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-3 lg:col-span-2">
                <div className="text-[#6C788E]">{tr(lang, '۱۱. شرایط ورود', '11. Entry Conditions')}</div>
                <div className="mt-1 text-[#E5E9F0]">{a.entryConditions}</div>
              </div>
              <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-3">
                <div className="text-[#6C788E]">12. Stop Loss</div>
                <div className="mt-1 font-mono-num text-[#EF4444]">{a.stopLoss}</div>
              </div>
              <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-3">
                <div className="text-[#6C788E]">13–14. TP1 / TP2</div>
                <div className="mt-1 font-mono-num text-[#22C55E]">
                  {a.takeProfit1} / {a.takeProfit2}
                </div>
              </div>
              <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-3">
                <div className="text-[#6C788E]">15–16. TP3 / R:R</div>
                <div className="mt-1 font-mono-num text-[#E5E9F0]">
                  {a.takeProfit3} · {a.riskRewardRatio}
                </div>
              </div>
            </div>
          </Panel>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Panel title={tr(lang, '۱۷. دلایل تأیید تحلیل', '17. Supporting Reasons')}>
              <ul className="list-disc space-y-1.5 ps-4 text-xs leading-relaxed text-[#E5E9F0]">
                {a.supportingReasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </Panel>
            <Panel title={tr(lang, '۱۸. دلایل ابطال تحلیل', '18. Invalidating Reasons')}>
              <ul className="list-disc space-y-1.5 ps-4 text-xs leading-relaxed text-[#FCA5A5]">
                {a.invalidatingReasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </Panel>
            <Panel title={tr(lang, '۱۹. شرایط صبر کردن (NO TRADE)', '19. Conditions to Wait')}>
              <ul className="list-disc space-y-1.5 ps-4 text-xs leading-relaxed text-[#FCD34D]">
                {a.waitConditions.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </Panel>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6C788E]">
            <span>{a.disclaimer}</span>
            <span>
              <StatusText status="ACTIVE" /> · {new Date(result.generatedAt).toLocaleString()}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
