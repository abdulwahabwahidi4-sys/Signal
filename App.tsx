import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CandlestickChart,
  Compass,
  Flame,
  HeartPulse,
  Layers,
  LayoutDashboard,
  Menu,
  Newspaper,
  Radar,
  Settings,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { DEFAULT_SETTINGS, NAV_LABELS, tr } from './lib/i18n.ts';
import { fmtPrice } from './lib/format.ts';
import { analyzeIndicators } from './lib/engines/indicators.ts';
import { analyzeSMC } from './lib/engines/smc.ts';
import { analyzeOrderFlow } from './lib/engines/orderFlow.ts';
import { analyzeVolumeProfile } from './lib/engines/volumeProfile.ts';
import { useBinanceStream } from './hooks/useBinanceStream.ts';
import type {
  AggTrade,
  AlertRule,
  Candle,
  DerivativesData,
  EconomicEvent,
  MarketType,
  MTFEntry,
  NewsItem,
  OrderBook,
  PageId,
  Ticker24h,
  Timeframe,
  UserSettings,
} from './lib/engines/types.ts';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { MarketPage } from './pages/MarketPage.tsx';
import { ScannerPage } from './pages/ScannerPage.tsx';
import { AIAnalystPage } from './pages/AIAnalystPage.tsx';
import { SMCPage } from './pages/SMCPage.tsx';
import { OrderFlowPage } from './pages/OrderFlowPage.tsx';
import { VolumeProfilePage } from './pages/VolumeProfilePage.tsx';
import { LiquidationPage } from './pages/LiquidationPage.tsx';
import { IndicatorsPage } from './pages/IndicatorsPage.tsx';
import { NewsPage } from './pages/NewsPage.tsx';
import { CalendarPage } from './pages/CalendarPage.tsx';
import { RiskPage } from './pages/RiskPage.tsx';
import { JournalPage } from './pages/JournalPage.tsx';
import { AlertsPage } from './pages/AlertsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { HealthPage } from './pages/HealthPage.tsx';
import { ErrorNote } from './components/ui.tsx';

const NAV_ITEMS: Array<{ id: PageId; icon: any; group: string }> = [
  { id: 'dashboard', icon: LayoutDashboard, group: 'core' },
  { id: 'market', icon: CandlestickChart, group: 'core' },
  { id: 'scanner', icon: Radar, group: 'core' },
  { id: 'ai', icon: Sparkles, group: 'core' },
  { id: 'smc', icon: Layers, group: 'analysis' },
  { id: 'orderflow', icon: Activity, group: 'analysis' },
  { id: 'volume', icon: BarChart3, group: 'analysis' },
  { id: 'liquidation', icon: Flame, group: 'analysis' },
  { id: 'indicators', icon: TrendingUp, group: 'analysis' },
  { id: 'news', icon: Newspaper, group: 'macro' },
  { id: 'calendar', icon: Calendar, group: 'macro' },
  { id: 'risk', icon: ShieldAlert, group: 'tools' },
  { id: 'journal', icon: BookOpen, group: 'tools' },
  { id: 'alerts', icon: Bell, group: 'tools' },
  { id: 'settings', icon: Settings, group: 'system' },
  { id: 'health', icon: HeartPulse, group: 'system' },
];

function loadInitialSettings(): UserSettings {
  try {
    const raw = localStorage.getItem('aitp_v9_settings');
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export default function App() {
  const [settings, setSettings] = useState<UserSettings>(loadInitialSettings);
  const [page, setPage] = useState<PageId>('dashboard');
  const [symbol, setSymbol] = useState<string>(settings.defaultSymbol || 'BTCUSDT');
  const [market, setMarket] = useState<MarketType>(settings.defaultMarket || 'futures');
  const [timeframe, setTimeframe] = useState<Timeframe>(settings.defaultTimeframe || '15m');
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Live market data states
  const [symbols, setSymbols] = useState<string[]>([]);
  const [tickers, setTickers] = useState<Ticker24h[]>([]);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [dailyCandles, setDailyCandles] = useState<Candle[]>([]);
  const [weeklyCandles, setWeeklyCandles] = useState<Candle[]>([]);
  const [orderBook, setOrderBook] = useState<OrderBook | null>(null);
  const [trades, setTrades] = useState<AggTrade[]>([]);
  const [derivatives, setDerivatives] = useState<DerivativesData | null>(null);
  const [mtf, setMtf] = useState<MTFEntry[]>([]);
  const [mtfAlignment, setMtfAlignment] = useState<{ overall: string; agreementPct: number } | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [newsHealth, setNewsHealth] = useState<Array<{ source: string; ok: boolean; count: number; lastUpdated: number; error?: string }>>([]);
  const [newsUpdatedAt, setNewsUpdatedAt] = useState<number | null>(null);
  const [calendar, setCalendar] = useState<{ events: EconomicEvent[]; ok: boolean; source: string }>({ events: [], ok: false, source: 'ForexFactory' });
  const [fng, setFng] = useState<{ value: number; classification: string } | null>(null);
  const [alerts, setAlerts] = useState<AlertRule[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const lang = settings.language;

  // Apply RTL/LTR and lang attribute dynamically
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    localStorage.setItem('aitp_v9_settings', JSON.stringify(settings));
  }, [lang, settings]);

  // Real Binance WebSocket live stream
  const ws = useBinanceStream(symbol, market, timeframe);

  // Merge live WebSocket candle into chart candle array
  useEffect(() => {
    if (!ws.liveCandle) return;
    setCandles((prev) => {
      if (!prev.length) return prev;
      const last = prev[prev.length - 1];
      if (last.time === ws.liveCandle!.time) {
        const next = prev.slice(0, -1);
        next.push(ws.liveCandle!);
        return next;
      }
      if (ws.liveCandle!.time > last.time) {
        return [...prev.slice(-249), ws.liveCandle!];
      }
      return prev;
    });
  }, [ws.liveCandle]);

  // Load symbols & tickers
  const fetchMarketUniverse = useCallback(async () => {
    try {
      const [symRes, tRes] = await Promise.all([
        fetch(`/api/binance/symbols?market=${market}`).then((r) => r.json()),
        fetch(`/api/binance/ticker24h?market=${market}`).then((r) => r.json()),
      ]);
      if (Array.isArray(symRes.symbols)) setSymbols(symRes.symbols.map((s: any) => s.symbol));
      if (Array.isArray(tRes.tickers)) setTickers(tRes.tickers);
    } catch {
      // handled in primary data loader
    }
  }, [market]);

  useEffect(() => {
    fetchMarketUniverse();
    const id = setInterval(fetchMarketUniverse, 30_000);
    return () => clearInterval(id);
  }, [fetchMarketUniverse]);

  // Load primary symbol klines, depth, aggTrades, derivatives & MTF
  const fetchSymbolData = useCallback(async () => {
    setDataError(null);
    try {
      const [kRes, d1Res, w1Res, depthRes, trRes, derivRes, mtfRes] = await Promise.allSettled([
        fetch(`/api/binance/klines?market=${market}&symbol=${symbol}&interval=${timeframe}&limit=250`).then((r) => r.json()),
        fetch(`/api/binance/klines?market=${market}&symbol=${symbol}&interval=1d&limit=30`).then((r) => r.json()),
        fetch(`/api/binance/klines?market=${market}&symbol=${symbol}&interval=1w&limit=20`).then((r) => r.json()),
        fetch(`/api/binance/depth?market=${market}&symbol=${symbol}&limit=50`).then((r) => r.json()),
        fetch(`/api/binance/trades?market=${market}&symbol=${symbol}&limit=500`).then((r) => r.json()),
        market === 'futures'
          ? fetch(`/api/binance/derivatives?symbol=${symbol}&period=1h`).then((r) => r.json())
          : Promise.reject(new Error('spot')),
        fetch(`/api/analysis/mtf?market=${market}&symbol=${symbol}&lang=${lang}`).then((r) => r.json()),
      ]);

      if (kRes.status === 'fulfilled' && Array.isArray(kRes.value.candles)) {
        setCandles(kRes.value.candles);
      } else {
        setDataError(tr(lang, 'خطا در دریافت کندل‌های زنده بایننس. اتصال اینترنت را بررسی کنید.', 'Failed to load live Binance candles.'));
      }
      if (d1Res.status === 'fulfilled' && Array.isArray(d1Res.value.candles)) setDailyCandles(d1Res.value.candles);
      if (w1Res.status === 'fulfilled' && Array.isArray(w1Res.value.candles)) setWeeklyCandles(w1Res.value.candles);
      if (depthRes.status === 'fulfilled' && depthRes.value.orderBook) setOrderBook(depthRes.value.orderBook);
      if (trRes.status === 'fulfilled' && Array.isArray(trRes.value.trades)) setTrades(trRes.value.trades);
      if (derivRes.status === 'fulfilled' && derivRes.value.derivatives) setDerivatives(derivRes.value.derivatives);
      else if (market === 'spot') setDerivatives(null);
      if (mtfRes.status === 'fulfilled' && Array.isArray(mtfRes.value.entries)) {
        setMtf(mtfRes.value.entries);
        setMtfAlignment(mtfRes.value.alignment || null);
      }
      setLastUpdated(Date.now());
    } catch (err: any) {
      setDataError(err?.message || 'Market data sync error');
    }
  }, [market, symbol, timeframe, lang]);

  useEffect(() => {
    fetchSymbolData();
    const id = setInterval(fetchSymbolData, 15_000);
    return () => clearInterval(id);
  }, [fetchSymbolData]);

  // Load news, economic calendar, fear & greed, alerts
  const fetchNewsAndMacro = useCallback(async () => {
    const [nRes, cRes, fRes, aRes] = await Promise.allSettled([
      fetch('/api/news').then((r) => r.json()),
      fetch('/api/calendar').then((r) => r.json()),
      fetch('/api/fng').then((r) => r.json()),
      fetch('/api/alerts').then((r) => r.json()),
    ]);
    if (nRes.status === 'fulfilled' && Array.isArray(nRes.value.items)) {
      setNews(nRes.value.items);
      setNewsHealth(nRes.value.health || []);
      setNewsUpdatedAt(nRes.value.fetchedAt || Date.now());
    }
    if (cRes.status === 'fulfilled' && Array.isArray(cRes.value.events)) {
      setCalendar({ events: cRes.value.events, ok: Boolean(cRes.value.ok), source: cRes.value.source || 'ForexFactory' });
    }
    if (fRes.status === 'fulfilled' && Array.isArray(fRes.value.data) && fRes.value.data[0]) {
      setFng(fRes.value.data[0]);
    }
    if (aRes.status === 'fulfilled' && Array.isArray(aRes.value.alerts)) {
      setAlerts(aRes.value.alerts);
    }
  }, []);

  useEffect(() => {
    fetchNewsAndMacro();
    const id = setInterval(fetchNewsAndMacro, 120_000);
    return () => clearInterval(id);
  }, [fetchNewsAndMacro]);

  // Derived quantitative analysis engines (memoized for mobile performance)
  const indicators = useMemo(() => (candles.length >= 25 ? analyzeIndicators(candles) : null), [candles]);
  const smc = useMemo(
    () => (candles.length >= 30 ? analyzeSMC(candles, timeframe, dailyCandles, weeklyCandles) : null),
    [candles, timeframe, dailyCandles, weeklyCandles],
  );
  const orderFlow = useMemo(
    () => (trades.length ? analyzeOrderFlow(trades, orderBook, candles) : null),
    [trades, orderBook, candles],
  );
  const volumeProfile = useMemo(
    () => (candles.length >= 10 ? analyzeVolumeProfile(candles, 'visible') : null),
    [candles],
  );

  const activeTicker = useMemo(() => tickers.find((t) => t.symbol === symbol) || null, [tickers, symbol]);

  // Evaluate in-app alert rules live
  const triggeredRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const price = ws.livePrice ?? activeTicker?.lastPrice ?? candles[candles.length - 1]?.close;
    if (!price || !alerts.length) return;
    for (const a of alerts) {
      if (!a.active || a.triggered || a.symbol !== symbol || triggeredRef.current.has(a.id)) continue;
      let hitMsg: string | null = null;
      if (a.condition === 'PRICE_ABOVE' && price >= a.threshold) hitMsg = `${a.symbol} crossed above $${fmtPrice(a.threshold)}`;
      else if (a.condition === 'PRICE_BELOW' && price <= a.threshold) hitMsg = `${a.symbol} dropped below $${fmtPrice(a.threshold)}`;
      else if (a.condition === 'BOS_DETECTED' && smc?.summary.lastBos && smc.summary.lastBos.index >= candles.length - 2) hitMsg = `${a.symbol} ${smc.summary.lastBos.direction.toUpperCase()} BOS detected`;
      else if (a.condition === 'CHOCH_DETECTED' && smc?.summary.lastChoch && smc.summary.lastChoch.index >= candles.length - 2) hitMsg = `${a.symbol} ${smc.summary.lastChoch.direction.toUpperCase()} CHoCH detected`;
      else if (a.condition === 'FVG_DETECTED' && smc?.zones.some((z) => z.type === 'FVG' && z.index >= candles.length - 2)) hitMsg = `${a.symbol} new FVG formed`;
      else if (a.condition === 'LIQUIDITY_SWEEP' && smc?.events.some((e) => e.type === 'SWEEP' && e.index >= candles.length - 2)) hitMsg = `${a.symbol} liquidity sweep detected`;
      else if (a.condition === 'VOLUME_SPIKE' && (indicators?.latest.volumeRatio || 0) >= Math.max(1.5, a.threshold)) hitMsg = `${a.symbol} volume spike ${indicators?.latest.volumeRatio?.toFixed(2)}×`;
      else if (a.condition === 'FUNDING_HIGH' && derivatives && derivatives.lastFundingRate * 100 >= a.threshold) hitMsg = `${a.symbol} funding rate reached ${(derivatives.lastFundingRate * 100).toFixed(4)}%`;
      else if (a.condition === 'OI_CHANGE' && derivatives && Math.abs(derivatives.oiChange1hPct) >= a.threshold) hitMsg = `${a.symbol} OI 1h shift ${derivatives.oiChange1hPct.toFixed(2)}%`;

      if (hitMsg) {
        triggeredRef.current.add(a.id);
        setToast(hitMsg);
        fetch(`/api/alerts/${encodeURIComponent(a.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ triggered: true, triggeredAt: Date.now(), lastMessage: hitMsg }),
        })
          .then((r) => r.json())
          .then((d) => {
            if (Array.isArray(d.alerts)) setAlerts(d.alerts);
          })
          .catch(() => {});
      }
    }
  }, [ws.livePrice, activeTicker, candles, smc, indicators, derivatives, alerts, symbol]);

  const handleAddAlert = async (payload: {
    symbol: string;
    market: MarketType;
    timeframe: Timeframe;
    condition: AlertRule['condition'];
    threshold: number;
  }) => {
    const res = await fetch('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (Array.isArray(d.alerts)) setAlerts(d.alerts);
  };

  const handleToggleAlert = async (id: string, active: boolean) => {
    const res = await fetch(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active, triggered: false }),
    });
    const d = await res.json();
    if (Array.isArray(d.alerts)) setAlerts(d.alerts);
  };

  const handleDeleteAlert = async (id: string) => {
    const res = await fetch(`/api/alerts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const d = await res.json();
    if (Array.isArray(d.alerts)) setAlerts(d.alerts);
  };

  const navTo = (p: PageId) => {
    setPage(p);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const currentPrice = ws.livePrice ?? activeTicker?.lastPrice ?? candles[candles.length - 1]?.close ?? null;
  const activeAlertsCount = alerts.filter((a) => a.active && !a.triggered).length;

  return (
    <div className="flex min-h-screen bg-[#0B0F17] text-[#E5E9F0]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[236px] shrink-0 flex-col border-e border-[#1F2A3C] bg-[#0D121C] lg:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-[#1F2A3C] px-4">
          <Compass className="h-5 w-5 text-[#2F81F7]" />
          <span className="truncate text-sm font-bold tracking-tight text-white">AI Trading Pro V9</span>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
          {NAV_ITEMS.map(({ id, icon: Icon }) => {
            const active = page === id;
            return (
              <button
                key={id}
                onClick={() => navTo(id)}
                className={`flex min-h-[40px] w-full items-center justify-between rounded-lg px-3 text-xs font-medium transition-colors ${
                  active ? 'bg-[#2F81F7]/15 text-[#93C5FD]' : 'text-[#9AA5B8] hover:bg-[#161E2E] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{NAV_LABELS[id][lang]}</span>
                </span>
                {id === 'alerts' && activeAlertsCount > 0 && (
                  <span className="font-mono-num text-[11px] text-[#F59E0B]">{activeAlertsCount}</span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="border-t border-[#1F2A3C] p-3 text-[11px] text-[#6C788E]">
          Binance WS: <span className={ws.status === 'connected' ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>{ws.status.toUpperCase()}</span>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Top Header (<= 52px mobile, 3-zone) */}
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-4 border-b border-[#1F2A3C] bg-[#0B0F17]/95 px-4 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold text-white whitespace-nowrap">
              <span className="lg:hidden">AI Trading Pro · </span>
              {NAV_LABELS[page][lang]}
            </span>
          </div>

          <div className="hidden items-center gap-4 text-xs text-[#9AA5B8] sm:flex">
            <button
              onClick={() => navTo('market')}
              className="font-mono-num text-[#E5E9F0] hover:text-[#60A5FA] whitespace-nowrap"
            >
              {symbol} · {timeframe} · ${fmtPrice(currentPrice)}
            </button>
          </div>

          <button
            onClick={() => setSettings({ ...settings, language: lang === 'fa' ? 'en' : 'fa' })}
            className="min-h-[38px] rounded-lg border border-[#1F2A3C] bg-[#161E2E] px-3 text-xs font-medium text-[#E5E9F0] hover:bg-[#1E293B] whitespace-nowrap shrink-0"
          >
            {lang === 'fa' ? 'EN' : 'فارسی'}
          </button>
        </header>

        {/* Live Alert Toast */}
        {toast && (
          <div className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-lg border border-[#3B2E14] bg-[#1A160D] px-4 py-2.5 text-xs text-[#FCD34D]">
            <span>{tr(lang, 'هشدار فعال شد:', 'Alert Triggered:')} {toast}</span>
            <button onClick={() => setToast(null)} className="text-[#9AA5B8] hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {dataError && (
          <div className="mx-4 mt-3">
            <ErrorNote message={dataError} onRetry={fetchSymbolData} />
          </div>
        )}

        {/* Active Page Viewport */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-4 pb-24 sm:px-5 lg:pb-8">
          {page === 'dashboard' && (
            <DashboardPage
              lang={lang}
              symbol={symbol}
              market={market}
              timeframe={timeframe}
              livePrice={ws.livePrice}
              ticker={activeTicker}
              candles={candles}
              indicators={indicators}
              smc={smc}
              orderFlow={orderFlow}
              volumeProfile={volumeProfile}
              derivatives={derivatives}
              mtf={mtf}
              mtfAlignment={mtfAlignment}
              news={news}
              fng={fng}
              settings={settings}
              lastUpdated={lastUpdated}
              onRefresh={fetchSymbolData}
              onNavigate={navTo}
            />
          )}
          {page === 'market' && (
            <MarketPage
              lang={lang}
              symbol={symbol}
              market={market}
              timeframe={timeframe}
              symbols={symbols}
              tickers={tickers}
              livePrice={ws.livePrice}
              candles={candles}
              orderBook={orderBook}
              trades={trades}
              indicators={indicators}
              smc={smc}
              volumeProfile={volumeProfile}
              settings={settings}
              lastUpdated={lastUpdated}
              onSelectSymbol={setSymbol}
              onSelectMarket={setMarket}
              onSelectTimeframe={setTimeframe}
            />
          )}
          {page === 'scanner' && (
            <ScannerPage
              lang={lang}
              market={market}
              timeframe={timeframe}
              onSelectPair={(sym) => {
                setSymbol(sym);
                navTo('market');
              }}
            />
          )}
          {page === 'ai' && (
            <AIAnalystPage lang={lang} symbol={symbol} market={market} timeframe={timeframe} />
          )}
          {page === 'smc' && (
            <SMCPage
              lang={lang}
              symbol={symbol}
              timeframe={timeframe}
              candles={candles}
              indicators={indicators}
              smc={smc}
              volumeProfile={volumeProfile}
              settings={settings}
            />
          )}
          {page === 'orderflow' && <OrderFlowPage lang={lang} symbol={symbol} orderFlow={orderFlow} />}
          {page === 'volume' && (
            <VolumeProfilePage
              lang={lang}
              symbol={symbol}
              candles={candles}
              indicators={indicators}
              smc={smc}
              settings={settings}
            />
          )}
          {page === 'liquidation' && (
            <LiquidationPage lang={lang} symbol={symbol} derivatives={derivatives} />
          )}
          {page === 'indicators' && (
            <IndicatorsPage
              lang={lang}
              symbol={symbol}
              timeframe={timeframe}
              candles={candles}
              indicators={indicators}
              smc={smc}
              volumeProfile={volumeProfile}
              settings={settings}
              onUpdateSettings={setSettings}
            />
          )}
          {page === 'news' && (
            <NewsPage
              lang={lang}
              news={news}
              health={newsHealth}
              lastUpdated={newsUpdatedAt}
              onRefresh={fetchNewsAndMacro}
            />
          )}
          {page === 'calendar' && (
            <CalendarPage lang={lang} events={calendar.events} source={calendar.source} ok={calendar.ok} />
          )}
          {page === 'risk' && (
            <RiskPage
              lang={lang}
              symbol={symbol}
              livePrice={currentPrice}
              fundingRatePct={(derivatives?.lastFundingRate || 0) * 100}
              settings={settings}
            />
          )}
          {page === 'journal' && (
            <JournalPage lang={lang} defaultSymbol={symbol} defaultMarket={market} />
          )}
          {page === 'alerts' && (
            <AlertsPage
              lang={lang}
              symbol={symbol}
              market={market}
              timeframe={timeframe}
              livePrice={currentPrice}
              alerts={alerts}
              onAdd={handleAddAlert}
              onToggle={handleToggleAlert}
              onDelete={handleDeleteAlert}
            />
          )}
          {page === 'settings' && (
            <SettingsPage lang={lang} settings={settings} onUpdate={setSettings} />
          )}
          {page === 'health' && (
            <HealthPage
              lang={lang}
              wsStatus={ws.status}
              wsLastMessage={ws.lastMessageAt}
              wsReconnects={ws.reconnectCount}
            />
          )}
        </main>
      </div>

      {/* Android Mobile Fixed Bottom Tab Bar (56px, thumb-zone ergonomics) */}
      <nav className="fixed right-0 bottom-0 left-0 z-40 grid h-[58px] grid-cols-5 items-center border-t border-[#1F2A3C] bg-[#0B0F17]/95 backdrop-blur-md pb-safe lg:hidden">
        {(
          [
            { id: 'dashboard', icon: LayoutDashboard },
            { id: 'market', icon: CandlestickChart },
            { id: 'scanner', icon: Radar },
            { id: 'ai', icon: Sparkles },
          ] as Array<{ id: PageId; icon: any }>
        ).map(({ id, icon: Icon }) => {
          const active = page === id;
          return (
            <button
              key={id}
              onClick={() => navTo(id)}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-[#2F81F7]' : 'text-[#6C788E]'
              }`}
            >
              <Icon className="h-[19px] w-[19px]" />
              <span className="max-w-[68px] truncate">{NAV_LABELS[id][lang]}</span>
            </button>
          );
        })}
        <button
          onClick={() => setDrawerOpen(true)}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            drawerOpen ? 'text-[#2F81F7]' : 'text-[#6C788E]'
          }`}
        >
          <Menu className="h-[19px] w-[19px]" />
          <span>{tr(lang, 'بیشتر', 'More')}</span>
        </button>
      </nav>

      {/* Mobile Bottom Sheet Menu for All 16 Modules */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-xs lg:hidden" onClick={() => setDrawerOpen(false)}>
          <div
            className="max-h-[78vh] w-full overflow-y-auto rounded-t-2xl border-t border-[#1F2A3C] bg-[#111722] p-4 pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#33435E]" />
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-white">{tr(lang, 'همه بخش‌های AI Trading Pro V9', 'All Modules')}</span>
              <button onClick={() => setDrawerOpen(false)} className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#9AA5B8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => navTo(id)}
                  className={`flex min-h-[46px] items-center gap-2.5 rounded-xl border px-3 text-start text-xs font-medium ${
                    page === id
                      ? 'border-[#2F81F7] bg-[#2F81F7]/15 text-[#93C5FD]'
                      : 'border-[#1F2A3C] bg-[#0E141F] text-[#E5E9F0]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{NAV_LABELS[id][lang]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
