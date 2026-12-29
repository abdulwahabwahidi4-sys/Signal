import { useMemo } from 'react';
import type {
  Candle,
  IndicatorSnapshot,
  Language,
  SMCAnalysis,
  UserSettings,
  VolumeProfileAnalysis,
} from '../lib/engines/types.ts';
import { runQuickBacktest } from '../lib/engines/backtest.ts';
import { fmtNum, fmtPct, fmtPrice } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { TradingChart } from '../components/TradingChart.tsx';
import { MetricBlock, Panel, StatusText } from '../components/ui.tsx';

export function IndicatorsPage({
  lang,
  symbol,
  timeframe,
  candles,
  indicators,
  smc,
  volumeProfile,
  settings,
  onUpdateSettings,
}: {
  lang: Language;
  symbol: string;
  timeframe: string;
  candles: Candle[];
  indicators: IndicatorSnapshot | null;
  smc: SMCAnalysis | null;
  volumeProfile: VolumeProfileAnalysis | null;
  settings: UserSettings;
  onUpdateSettings: (next: UserSettings) => void;
}) {
  const backtest = useMemo(() => runQuickBacktest(candles, settings.takerFeePct), [candles, settings.takerFeePct]);

  const toggle = (key: keyof UserSettings['indicators']) => {
    onUpdateSettings({
      ...settings,
      indicators: { ...settings.indicators, [key]: !settings.indicators[key] },
    });
  };

  if (!indicators) {
    return (
      <Panel title={tr(lang, 'اندیکاتورهای تکنیکال', 'Technical Indicators')}>
        <p className="text-xs text-[#6C788E]">{tr(lang, 'در حال محاسبه...', 'Calculating...')}</p>
      </Panel>
    );
  }

  const l = indicators.latest;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricBlock
          label={tr(lang, 'برآیند چند اندیکاتور', 'Composite Indicator Bias')}
          value={indicators.bias.toUpperCase()}
          sub={`Score: ${indicators.biasScore}`}
          tone={indicators.bias === 'bullish' ? 'bull' : indicators.bias === 'bearish' ? 'bear' : 'neutral'}
        />
        <MetricBlock
          label="RSI (14) / Stoch RSI"
          value={l.rsi14 !== null ? fmtNum(l.rsi14, 1) : '—'}
          sub={`Stoch K/D: ${l.stochK?.toFixed(1) ?? '—'} / ${l.stochD?.toFixed(1) ?? '—'}`}
          tone={l.rsi14 !== null ? (l.rsi14 > 70 ? 'bear' : l.rsi14 < 30 ? 'bull' : 'neutral') : 'neutral'}
        />
        <MetricBlock
          label="MACD (12, 26, 9)"
          value={l.macdHist !== null ? fmtNum(l.macdHist, 4) : '—'}
          sub={`Line ${fmtNum(l.macd, 4)} / Sig ${fmtNum(l.macdSignal, 4)}`}
          tone={l.macdHist !== null ? (l.macdHist >= 0 ? 'bull' : 'bear') : 'neutral'}
        />
        <MetricBlock
          label="ADX (14) / ATR (14)"
          value={l.adx14 !== null ? fmtNum(l.adx14, 1) : '—'}
          sub={`ATR: ${fmtPrice(l.atr14)} · Vol ${fmtNum(l.volumeRatio, 2)}×`}
        />
      </div>

      {/* Configurable Chart Overlays */}
      <Panel title={tr(lang, 'تنظیم اندیکاتورهای روی نمودار', 'Configurable Chart Overlays')}>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['ema9', 'EMA 9'],
              ['ema20', 'EMA 20'],
              ['ema50', 'EMA 50'],
              ['ema100', 'EMA 100'],
              ['ema200', 'EMA 200'],
              ['sma20', 'SMA 20'],
              ['sma50', 'SMA 50'],
              ['sma200', 'SMA 200'],
              ['bollinger', 'Bollinger'],
              ['vwap', 'VWAP'],
              ['volumeProfile', 'POC/VA'],
              ['smcZones', 'SMC'],
            ] as Array<[keyof UserSettings['indicators'], string]>
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => toggle(key)}
              className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                settings.indicators[key]
                  ? 'border-[#2F81F7] bg-[#2F81F7]/20 text-[#93C5FD]'
                  : 'border-[#1F2A3C] bg-[#0E141F] text-[#9AA5B8] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-3">
          <TradingChart
            candles={candles}
            indicators={indicators}
            smc={smc}
            volumeProfile={volumeProfile}
            config={settings.indicators}
            height={360}
          />
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title={tr(lang, 'میانگین‌های متحرک، باندها و سطوح کلیدی', 'Moving Averages, Bands & S/R')}>
          <div className="grid grid-cols-2 gap-2.5 font-mono-num text-xs sm:grid-cols-3">
            {[
              ['EMA 9', l.ema9],
              ['EMA 20', l.ema20],
              ['EMA 50', l.ema50],
              ['EMA 100', l.ema100],
              ['EMA 200', l.ema200],
              ['VWAP', l.vwap],
              ['BB Upper', l.bbUpper],
              ['BB Mid', l.bbMiddle],
              ['BB Lower', l.bbLower],
            ].map(([name, val]) => (
              <div key={name as string} className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-2.5">
                <div className="text-[#6C788E]">{name as string}</div>
                <div className="mt-0.5 text-[#E5E9F0]">{val !== null ? fmtPrice(val as number) : '—'}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#1A2434] pt-3 text-xs">
            <div>
              <div className="text-[#6C788E]">{tr(lang, 'حمایت‌های کلیدی', 'Support Levels')}</div>
              <div className="mt-1 font-mono-num text-[#22C55E]">{indicators.supportLevels.map(fmtPrice).join(' · ') || '—'}</div>
            </div>
            <div>
              <div className="text-[#6C788E]">{tr(lang, 'مقاومت‌های کلیدی', 'Resistance Levels')}</div>
              <div className="mt-1 font-mono-num text-[#EF4444]">{indicators.resistanceLevels.map(fmtPrice).join(' · ') || '—'}</div>
            </div>
          </div>
        </Panel>

        <Panel title={tr(lang, 'واگرایی‌ها و خطوط روند', 'Divergences & Trendlines')}>
          <div className="mb-3 text-xs text-[#9AA5B8]">
            {tr(lang, 'جهت خطوط روند:', 'Trendline structure:')}{' '}
            <strong className="font-mono-num text-[#E5E9F0]">{indicators.trendlines.direction.toUpperCase()}</strong>
          </div>
          <div className="divide-y divide-[#1A2434] text-xs">
            {indicators.divergences.map((d, i) => (
              <div key={i} className="py-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#E5E9F0]">{d.indicator} Divergence</span>
                  <StatusText status={d.type} />
                </div>
                <div className="mt-0.5 text-[#9AA5B8]">{d.detail}</div>
              </div>
            ))}
            {indicators.divergences.length === 0 && (
              <p className="py-4 text-[#6C788E]">{tr(lang, 'واگرایی واضحی در پیوت‌های اخیر یافت نشد.', 'No clear divergence detected on recent pivots.')}</p>
            )}
          </div>
        </Panel>
      </div>

      {/* Preserved Historical Backtest Comparison */}
      <Panel
        title={tr(lang, 'مقایسه بک‌تست تاریخی روی کندل‌های واقعی بایننس', 'Historical Backtest Comparison')}
        meta={`${symbol} · ${timeframe} · ${tr(lang, 'برگرفته از موتور بک‌تست مخزن قبلی شما (فقط شبیه‌سازی گذشته، نه تضمین آینده)', 'Simulated past performance only, not future guarantee')}`}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-xs">
            <thead>
              <tr className="border-b border-[#1A2434] text-[#6C788E]">
                <th className="py-2 text-start font-medium">{tr(lang, 'فیلتر / استراتژی', 'Variant')}</th>
                <th className="py-2 text-end font-medium">{tr(lang, 'تعداد', 'Trades')}</th>
                <th className="py-2 text-end font-medium">{tr(lang, 'نرخ برد', 'Win Rate')}</th>
                <th className="py-2 text-end font-medium">{tr(lang, 'بازده', 'Return')}</th>
                <th className="py-2 text-end font-medium">PF</th>
                <th className="py-2 text-end font-medium">Max DD</th>
                <th className="py-2 text-end font-medium">Avg R</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A2434] font-mono-num">
              {backtest.map((b) => (
                <tr key={b.variant}>
                  <td className="py-2 text-start font-sans text-[#E5E9F0]">{b.variant}</td>
                  <td className="py-2 text-end text-[#9AA5B8]">{b.trades}</td>
                  <td className="py-2 text-end text-[#E5E9F0]">{b.winRatePct.toFixed(1)}%</td>
                  <td className={`py-2 text-end ${b.totalReturnPct >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                    {fmtPct(b.totalReturnPct)}
                  </td>
                  <td className="py-2 text-end text-[#E5E9F0]">{b.profitFactor.toFixed(2)}</td>
                  <td className="py-2 text-end text-[#EF4444]">-{b.maxDrawdownPct.toFixed(2)}%</td>
                  <td className="py-2 text-end text-[#E5E9F0]">{b.avgR.toFixed(2)}R</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
