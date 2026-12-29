import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type {
  AggTrade,
  Candle,
  IndicatorSnapshot,
  Language,
  MarketType,
  OrderBook,
  SMCAnalysis,
  Ticker24h,
  Timeframe,
  UserSettings,
  VolumeProfileAnalysis,
} from '../lib/engines/types.ts';
import { fmtPct, fmtPrice, fmtTimeAgo, fmtUsd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { TradingChart } from '../components/TradingChart.tsx';
import { Panel } from '../components/ui.tsx';

const ALL_TFS: Timeframe[] = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w'];

interface MarketPageProps {
  lang: Language;
  symbol: string;
  market: MarketType;
  timeframe: Timeframe;
  symbols: string[];
  tickers: Ticker24h[];
  livePrice: number | null;
  candles: Candle[];
  orderBook: OrderBook | null;
  trades: AggTrade[];
  indicators: IndicatorSnapshot | null;
  smc: SMCAnalysis | null;
  volumeProfile: VolumeProfileAnalysis | null;
  settings: UserSettings;
  lastUpdated: number | null;
  onSelectSymbol: (sym: string) => void;
  onSelectMarket: (m: MarketType) => void;
  onSelectTimeframe: (tf: Timeframe) => void;
}

export function MarketPage({
  lang,
  symbol,
  market,
  timeframe,
  symbols,
  tickers,
  livePrice,
  candles,
  orderBook,
  trades,
  indicators,
  smc,
  volumeProfile,
  settings,
  lastUpdated,
  onSelectSymbol,
  onSelectMarket,
  onSelectTimeframe,
}: MarketPageProps) {
  const [query, setQuery] = useState('');

  const filteredTickers = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = tickers.length
      ? tickers
      : symbols.map((s) => ({
          symbol: s,
          lastPrice: 0,
          priceChange: 0,
          priceChangePercent: 0,
          highPrice: 0,
          lowPrice: 0,
          volume: 0,
          quoteVolume: 0,
          openPrice: 0,
          count: 0,
        }));
    const matched = q ? list.filter((t) => t.symbol.includes(q)) : list;
    return matched.slice(0, 60);
  }, [tickers, symbols, query]);

  const maxBid = Math.max(1, ...(orderBook?.bids.slice(0, 14).map((b) => b.qty) || [1]));
  const maxAsk = Math.max(1, ...(orderBook?.asks.slice(0, 14).map((a) => a.qty) || [1]));

  return (
    <div className="space-y-4">
      {/* Controls bar */}
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-[#0E141F] p-1">
            {(['futures', 'spot'] as MarketType[]).map((m) => (
              <button
                key={m}
                onClick={() => onSelectMarket(m)}
                className={`min-h-[40px] rounded-md px-3.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  market === m ? 'bg-[#2F81F7] text-white' : 'text-[#9AA5B8] hover:text-white'
                }`}
              >
                {m === 'futures' ? tr(lang, 'فیوچرز USDT-M', 'USDT-M Futures') : tr(lang, 'اسپات Binance', 'Binance Spot')}
              </button>
            ))}
          </div>

          <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-[#0E141F] p-1">
            {ALL_TFS.map((tf) => (
              <button
                key={tf}
                onClick={() => onSelectTimeframe(tf)}
                className={`min-h-[38px] rounded-md px-2.5 font-mono-num text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  timeframe === tf ? 'bg-[#1F2A3C] text-[#E5E9F0]' : 'text-[#6C788E] hover:text-[#E5E9F0]'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-4">
        {/* Main chart + recent trades */}
        <div className="space-y-4 xl:col-span-3">
          <Panel
            title={`${symbol} · ${timeframe} · $${fmtPrice(livePrice ?? candles[candles.length - 1]?.close)}`}
            meta={`${tr(lang, 'منبع', 'Source')}: Binance ${market.toUpperCase()} · ${tr(lang, 'به‌روزرسانی', 'Updated')}: ${fmtTimeAgo(lastUpdated, lang)}`}
          >
            <TradingChart
              candles={candles}
              indicators={indicators}
              smc={smc}
              volumeProfile={volumeProfile}
              config={settings.indicators}
              height={420}
            />
          </Panel>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Panel title={tr(lang, 'دفتر سفارش زنده (Order Book)', 'Live Order Book')}>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="mb-1.5 flex justify-between text-[#6C788E]">
                    <span>{tr(lang, 'خرید (Bid)', 'Bid')}</span>
                    <span>{tr(lang, 'حجم', 'Qty')}</span>
                  </div>
                  <div className="space-y-0.5">
                    {(orderBook?.bids || []).slice(0, 14).map((b, i) => (
                      <div key={i} className="relative flex justify-between overflow-hidden rounded px-1.5 py-0.5 font-mono-num">
                        <div
                          className="pointer-events-none absolute inset-y-0 right-0 bg-[#22C55E]/12"
                          style={{ width: `${Math.min(100, (b.qty / maxBid) * 100)}%` }}
                        />
                        <span className="relative text-[#22C55E]">{fmtPrice(b.price)}</span>
                        <span className="relative text-[#E5E9F0]">{b.qty.toFixed(3)}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 flex justify-between text-[#6C788E]">
                    <span>{tr(lang, 'فروش (Ask)', 'Ask')}</span>
                    <span>{tr(lang, 'حجم', 'Qty')}</span>
                  </div>
                  <div className="space-y-0.5">
                    {(orderBook?.asks || []).slice(0, 14).map((a, i) => (
                      <div key={i} className="relative flex justify-between overflow-hidden rounded px-1.5 py-0.5 font-mono-num">
                        <div
                          className="pointer-events-none absolute inset-y-0 left-0 bg-[#EF4444]/12"
                          style={{ width: `${Math.min(100, (a.qty / maxAsk) * 100)}%` }}
                        />
                        <span className="relative text-[#EF4444]">{fmtPrice(a.price)}</span>
                        <span className="relative text-[#E5E9F0]">{a.qty.toFixed(3)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Panel>

            <Panel title={tr(lang, 'معاملات اخیر (aggTrades)', 'Recent Trades (aggTrades)')}>
              <div className="max-h-[300px] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-[#111722] text-[#6C788E]">
                    <tr className="border-b border-[#1A2434]">
                      <th className="py-1.5 text-start font-medium">{tr(lang, 'قیمت', 'Price')}</th>
                      <th className="py-1.5 text-end font-medium">{tr(lang, 'ارزش (USD)', 'Value')}</th>
                      <th className="py-1.5 text-end font-medium">{tr(lang, 'سمت', 'Side')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A2434]/60 font-mono-num">
                    {[...trades]
                      .reverse()
                      .slice(0, 40)
                      .map((t) => (
                        <tr key={t.id}>
                          <td className={`py-1 ${t.isBuyerMaker ? 'text-[#EF4444]' : 'text-[#22C55E]'}`}>{fmtPrice(t.price)}</td>
                          <td className="py-1 text-end text-[#E5E9F0]">{fmtUsd(t.quoteQty, true)}</td>
                          <td className="py-1 text-end text-[#9AA5B8]">{t.isBuyerMaker ? 'SELL' : 'BUY'}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </div>

        {/* Auto-discovered USDT pairs list */}
        <Panel
          title={tr(lang, 'جفت‌ارزهای USDT بایننس', 'Binance USDT Pairs')}
          meta={`${symbols.length || tickers.length} ${tr(lang, 'قرارداد شناسایی شده', 'discovered contracts')}`}
        >
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#6C788E]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr(lang, 'جستجو (مثل BTC, SOL)...', 'Search pair (e.g. SOL)...')}
              className="min-h-[42px] w-full rounded-lg border border-[#1F2A3C] bg-[#0E141F] pl-9 pr-3 text-xs text-[#E5E9F0] placeholder:text-[#6C788E] focus:border-[#2F81F7] focus:outline-none"
            />
          </div>
          <div className="max-h-[600px] divide-y divide-[#1A2434] overflow-y-auto">
            {filteredTickers.map((t) => (
              <button
                key={t.symbol}
                onClick={() => onSelectSymbol(t.symbol)}
                className={`flex min-h-[48px] w-full items-center justify-between px-2 text-start transition-colors hover:bg-[#161E2E] ${
                  symbol === t.symbol ? 'bg-[#161E2E]' : ''
                }`}
              >
                <div>
                  <div className="font-mono-num text-xs font-semibold text-[#E5E9F0]">{t.symbol}</div>
                  <div className="text-[11px] text-[#6C788E]">{t.quoteVolume > 0 ? fmtUsd(t.quoteVolume, true) : market.toUpperCase()}</div>
                </div>
                <div className="text-end font-mono-num">
                  <div className="text-xs text-[#E5E9F0]">{t.lastPrice > 0 ? fmtPrice(t.lastPrice) : '—'}</div>
                  <div className={`text-[11px] ${t.priceChangePercent >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                    {t.lastPrice > 0 ? fmtPct(t.priceChangePercent) : ''}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
