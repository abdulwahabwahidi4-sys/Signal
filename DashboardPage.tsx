import { ArrowUpRight, RefreshCw } from 'lucide-react';
import type {
  Candle,
  DerivativesData,
  IndicatorSnapshot,
  Language,
  MarketType,
  MTFEntry,
  NewsItem,
  OrderFlowAnalysis,
  PageId,
  SMCAnalysis,
  Ticker24h,
  Timeframe,
  UserSettings,
  VolumeProfileAnalysis,
} from '../lib/engines/types.ts';
import { fmtPct, fmtPrice, fmtTimeAgo, fmtUsd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { TradingChart } from '../components/TradingChart.tsx';
import { MetricBlock, Panel, StatusText } from '../components/ui.tsx';

interface DashboardProps {
  lang: Language;
  symbol: string;
  market: MarketType;
  timeframe: Timeframe;
  livePrice: number | null;
  ticker: Ticker24h | null;
  candles: Candle[];
  indicators: IndicatorSnapshot | null;
  smc: SMCAnalysis | null;
  orderFlow: OrderFlowAnalysis | null;
  volumeProfile: VolumeProfileAnalysis | null;
  derivatives: DerivativesData | null;
  mtf: MTFEntry[];
  mtfAlignment: { overall: string; agreementPct: number } | null;
  news: NewsItem[];
  fng: { value: number; classification: string } | null;
  settings: UserSettings;
  lastUpdated: number | null;
  onRefresh: () => void;
  onNavigate: (page: PageId) => void;
}

export function DashboardPage({
  lang,
  symbol,
  market,
  timeframe,
  livePrice,
  ticker,
  candles,
  indicators,
  smc,
  orderFlow,
  volumeProfile,
  derivatives,
  mtf,
  mtfAlignment,
  news,
  fng,
  settings,
  lastUpdated,
  onRefresh,
  onNavigate,
}: DashboardProps) {
  const closedPrice = candles.length ? candles[candles.length - 1].close : null;
  const displayPrice = livePrice ?? ticker?.lastPrice ?? closedPrice;
  const ch24 = ticker?.priceChangePercent ?? null;

  return (
    <div className="space-y-4">
      {/* Top KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricBlock
          label={`${symbol} · ${market.toUpperCase()}`}
          value={displayPrice !== null ? `$${fmtPrice(displayPrice)}` : '—'}
          sub={
            ch24 !== null
              ? `${tr(lang, '۲۴ ساعته', '24h')}: ${fmtPct(ch24)} · ${tr(lang, 'کندل بسته', 'Closed')}: ${fmtPrice(closedPrice)}`
              : tr(lang, 'در حال دریافت...', 'Loading...')
          }
          tone={ch24 === null ? 'neutral' : ch24 >= 0 ? 'bull' : 'bear'}
        />
        <MetricBlock
          label={tr(lang, 'حجم ۲۴ ساعته (USDT)', '24h Volume (USDT)')}
          value={ticker ? fmtUsd(ticker.quoteVolume, true) : '—'}
          sub={derivatives ? `OI: ${fmtUsd(derivatives.openInterestValueUsd, true)} (${fmtPct(derivatives.oiChange1hPct)})` : tr(lang, 'اسپات فعال', 'Spot market')}
        />
        <MetricBlock
          label={tr(lang, 'هم‌جهتی مولتی‌تایم‌فریم', 'MTF Alignment')}
          value={mtfAlignment ? `${mtfAlignment.overall.toUpperCase()} (${mtfAlignment.agreementPct}%)` : '—'}
          sub={smc ? `SMC ${timeframe}: ${smc.trend.toUpperCase()} · ${smc.premiumDiscount?.zone || '—'}` : '—'}
          tone={
            mtfAlignment?.overall === 'bullish'
              ? 'bull'
              : mtfAlignment?.overall === 'bearish'
                ? 'bear'
                : 'neutral'
          }
        />
        <MetricBlock
          label={tr(lang, 'شاخص ترس و طمع / فاندینگ', 'Fear & Greed / Funding')}
          value={fng ? `${fng.value} · ${fng.classification}` : '—'}
          sub={
            derivatives
              ? `${tr(lang, 'فاندینگ', 'Funding')}: ${fmtPct(derivatives.lastFundingRate * 100, 4)}`
              : tr(lang, 'منبع: Alternative.me', 'Source: Alternative.me')
          }
          tone={fng ? (fng.value <= 25 ? 'bear' : fng.value >= 65 ? 'bull' : 'warn') : 'neutral'}
        />
      </div>

      {/* Main Chart + Live Intelligence Summary */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title={`${symbol} · ${timeframe} · ${tr(lang, 'نمودار زنده + SMC + پروفایل حجم', 'Live Chart + SMC + Volume Profile')}`}
          meta={`${tr(lang, 'منبع', 'Source')}: Binance ${market === 'futures' ? 'USDT-M Futures' : 'Spot'} · ${tr(lang, 'به‌روزرسانی', 'Updated')}: ${fmtTimeAgo(lastUpdated, lang)}`}
          action={
            <button
              onClick={onRefresh}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#1F2A3C] bg-[#161E2E] px-3 text-xs text-[#E5E9F0] hover:bg-[#1E293B] whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {tr(lang, 'به‌روزرسانی', 'Refresh')}
            </button>
          }
        >
          <TradingChart
            candles={candles}
            indicators={indicators}
            smc={smc}
            volumeProfile={volumeProfile}
            config={settings.indicators}
            height={380}
          />
          {volumeProfile && volumeProfile.poc > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#9AA5B8]">
              <span>
                POC: <strong className="font-mono-num text-[#F59E0B]">${fmtPrice(volumeProfile.poc)}</strong>
              </span>
              <span>
                VAH: <strong className="font-mono-num text-[#60A5FA]">${fmtPrice(volumeProfile.vah)}</strong>
              </span>
              <span>
                VAL: <strong className="font-mono-num text-[#60A5FA]">${fmtPrice(volumeProfile.val)}</strong>
              </span>
              {orderFlow && (
                <span>
                  Delta ({orderFlow.tradeWindowCount} trades):{' '}
                  <strong className={`font-mono-num ${orderFlow.delta >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                    {fmtPct(orderFlow.deltaPct, 1)}
                  </strong>
                </span>
              )}
            </div>
          )}
        </Panel>

        <Panel
          title={tr(lang, 'ماتریس مولتی‌تایم‌فریم', 'Multi-Timeframe Matrix')}
          meta={tr(lang, 'ترکیب SMC و اندیکاتورها (بدون تک‌اندیکاتور)', 'SMC + Indicators combined')}
          action={
            <button
              onClick={() => onNavigate('ai')}
              className="flex min-h-[38px] items-center gap-1 rounded-lg bg-[#2F81F7] px-3 text-xs font-medium text-white hover:bg-[#256ED8] whitespace-nowrap"
            >
              {tr(lang, 'تحلیل ۱۹ بندی AI', 'AI 19-Point Brief')}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          }
        >
          <div className="divide-y divide-[#1A2434]">
            {mtf.map((row) => (
              <div key={row.timeframe} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="font-mono-num font-semibold text-[#E5E9F0]">{row.timeframe.toUpperCase()}</div>
                  <div className="truncate text-[11px] text-[#6C788E]">{row.role}</div>
                </div>
                <div className="text-end">
                  <StatusText status={row.bias} />
                  <div className="font-mono-num text-[11px] text-[#9AA5B8]">
                    RSI {row.rsi ? row.rsi.toFixed(1) : '—'} · {row.zone}
                  </div>
                </div>
              </div>
            ))}
          </div>
          {mtfAlignment && (
            <div className="mt-3 rounded-lg border border-[#1A2434] bg-[#0E141F] px-3 py-2 text-xs text-[#9AA5B8]">
              {tr(lang, 'نتیجه کلی:', 'Overall bias:')}{' '}
              <StatusText status={mtfAlignment.overall} />
              <span className="mx-1.5">·</span>
              <span className="font-mono-num">{mtfAlignment.agreementPct}%</span>
            </div>
          )}
        </Panel>
      </div>

      {/* Bottom Row: SMC Quick Summary + Latest Headlines */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel
          title={tr(lang, 'خلاصه ساختار SMC / ICT', 'SMC / ICT Structure Snapshot')}
          action={
            <button onClick={() => onNavigate('smc')} className="text-xs text-[#60A5FA] hover:underline whitespace-nowrap">
              {tr(lang, 'مشاهده جزئیات', 'Open SMC')}
            </button>
          }
        >
          {smc ? (
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
              <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-2.5">
                <div className="text-[#6C788E]">BOS</div>
                <div className="mt-1 font-mono-num text-[#E5E9F0]">
                  {smc.summary.lastBos ? `${smc.summary.lastBos.direction.toUpperCase()} ${fmtPrice(smc.summary.lastBos.price)}` : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-2.5">
                <div className="text-[#6C788E]">CHoCH / MSS</div>
                <div className="mt-1 font-mono-num text-[#E5E9F0]">
                  {smc.summary.lastMss
                    ? `MSS ${fmtPrice(smc.summary.lastMss.price)}`
                    : smc.summary.lastChoch
                      ? `CHoCH ${fmtPrice(smc.summary.lastChoch.price)}`
                      : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-2.5">
                <div className="text-[#6C788E]">{tr(lang, 'ناحیه قیمتی', 'Dealing Range')}</div>
                <div className="mt-1 font-mono-num text-[#E5E9F0]">
                  {smc.premiumDiscount ? `${smc.premiumDiscount.zone} (${smc.premiumDiscount.positionPct.toFixed(0)}%)` : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-2.5">
                <div className="text-[#6C788E]">{tr(lang, 'اردربلاک فعال', 'Active OB')}</div>
                <div className="mt-1 font-mono-num text-[#E5E9F0]">
                  +{smc.summary.activeBullOB} / -{smc.summary.activeBearOB}
                </div>
              </div>
              <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-2.5">
                <div className="text-[#6C788E]">FVG / IFVG</div>
                <div className="mt-1 font-mono-num text-[#E5E9F0]">
                  {smc.summary.activeFVG} / {smc.summary.activeIFVG}
                </div>
              </div>
              <div className="rounded-lg border border-[#1A2434] bg-[#0E141F] p-2.5">
                <div className="text-[#6C788E]">{tr(lang, 'جاروب نقدینگی', 'Sweeps')}</div>
                <div className="mt-1 font-mono-num text-[#E5E9F0]">{smc.summary.sweeps}</div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#6C788E]">{tr(lang, 'در حال محاسبه ساختار...', 'Calculating structure...')}</p>
          )}
        </Panel>

        <Panel
          title={tr(lang, 'آخرین اخبار بازار و بایننس', 'Latest Crypto & Binance News')}
          action={
            <button onClick={() => onNavigate('news')} className="text-xs text-[#60A5FA] hover:underline whitespace-nowrap">
              {tr(lang, 'مرکز اخبار', 'News Center')}
            </button>
          }
        >
          <div className="divide-y divide-[#1A2434]">
            {news.slice(0, 4).map((item) => (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block py-2.5 transition-colors hover:bg-[#161E2E]/60"
              >
                <div className="line-clamp-1 text-sm text-[#E5E9F0]">{item.title}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6C788E]">
                  <span>{item.source}</span>
                  <span>·</span>
                  <span>{fmtTimeAgo(item.publishedAt, lang)}</span>
                  <span>·</span>
                  <StatusText status={item.sentiment} />
                  <span>·</span>
                  <span>{item.verification}</span>
                </div>
              </a>
            ))}
            {news.length === 0 && (
              <p className="py-4 text-xs text-[#6C788E]">{tr(lang, 'در حال بارگذاری اخبار زنده...', 'Loading live news...')}</p>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
