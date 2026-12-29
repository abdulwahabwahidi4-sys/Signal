import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';
import {
  checkAllBinanceHealth,
  getDerivatives,
  getKlines,
  getOrderBook,
  getRecentTrades,
  getSymbols,
  getTickers24h,
} from './server/binance.ts';
import { getEconomicCalendar, getFearAndGreed, getNewsFeed } from './server/news.ts';
import { isGeminiConfigured, runAIMarketAnalysis } from './server/ai.ts';
import {
  clampString,
  createRateLimiter,
  sanitizeExternalUrl,
  validateLimit,
  validateMarket,
  validateSymbol,
  validateTimeframe,
} from './server/security.ts';
import { readStore, writeStore } from './server/storage.ts';
import { analyzeIndicators } from './src/lib/engines/indicators.ts';
import { analyzeSMC } from './src/lib/engines/smc.ts';
import { analyzeOrderFlow } from './src/lib/engines/orderFlow.ts';
import { analyzeVolumeProfile } from './src/lib/engines/volumeProfile.ts';
import { detectPumpDump } from './src/lib/engines/pumpdump.ts';
import { computeMTFAlignment, evaluateMTFEntry, MTF_STRUCTURE } from './src/lib/engines/mtf.ts';
import type { AlertRule, JournalTrade, ScannerResult, Timeframe } from './src/lib/engines/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// General API rate limiting (protective against abuse while smooth for mobile polling)
app.use('/api', createRateLimiter(120, 60_000));

// ---------- BINANCE PUBLIC MARKET ENDPOINTS ----------

app.get('/api/binance/symbols', async (req, res) => {
  try {
    const market = validateMarket(req.query.market, 'futures');
    const result = await getSymbols(market);
    res.json({ market, count: result.data.length, fetchedAt: result.fetchedAt, source: result.source, symbols: result.data });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch Binance symbols' });
  }
});

app.get('/api/binance/ticker24h', async (req, res) => {
  try {
    const market = validateMarket(req.query.market, 'futures');
    const rawSymbol = req.query.symbol;
    const symbol = rawSymbol ? validateSymbol(rawSymbol) : undefined;
    if (rawSymbol && !symbol) {
      res.status(400).json({ error: 'Invalid USDT symbol format' });
      return;
    }
    const result = await getTickers24h(market, symbol || undefined);
    res.json({ market, fetchedAt: result.fetchedAt, source: result.source, cached: result.cached, tickers: result.data });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch 24h tickers' });
  }
});

app.get('/api/binance/klines', async (req, res) => {
  try {
    const market = validateMarket(req.query.market, 'futures');
    const symbol = validateSymbol(req.query.symbol || 'BTCUSDT');
    if (!symbol) {
      res.status(400).json({ error: 'Invalid USDT symbol' });
      return;
    }
    const interval = validateTimeframe(req.query.interval, '15m');
    const limit = validateLimit(req.query.limit, 250, 1000);
    const result = await getKlines(market, symbol, interval, limit);
    res.json({ market, symbol, interval, fetchedAt: result.fetchedAt, source: result.source, cached: result.cached, candles: result.data });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch klines' });
  }
});

app.get('/api/binance/depth', async (req, res) => {
  try {
    const market = validateMarket(req.query.market, 'futures');
    const symbol = validateSymbol(req.query.symbol || 'BTCUSDT');
    if (!symbol) {
      res.status(400).json({ error: 'Invalid USDT symbol' });
      return;
    }
    const limit = validateLimit(req.query.limit, 50, 100);
    const result = await getOrderBook(market, symbol, limit);
    res.json({ market, symbol, fetchedAt: result.fetchedAt, source: result.source, orderBook: result.data });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch order book' });
  }
});

app.get('/api/binance/trades', async (req, res) => {
  try {
    const market = validateMarket(req.query.market, 'futures');
    const symbol = validateSymbol(req.query.symbol || 'BTCUSDT');
    if (!symbol) {
      res.status(400).json({ error: 'Invalid USDT symbol' });
      return;
    }
    const limit = validateLimit(req.query.limit, 500, 1000);
    const result = await getRecentTrades(market, symbol, limit);
    res.json({ market, symbol, fetchedAt: result.fetchedAt, source: result.source, trades: result.data });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch recent trades' });
  }
});

app.get('/api/binance/derivatives', async (req, res) => {
  try {
    const symbol = validateSymbol(req.query.symbol || 'BTCUSDT');
    if (!symbol) {
      res.status(400).json({ error: 'Invalid USDT symbol' });
      return;
    }
    const period = typeof req.query.period === 'string' ? req.query.period : '1h';
    const result = await getDerivatives(symbol, period);
    res.json({ fetchedAt: result.fetchedAt, source: result.source, cached: result.cached, derivatives: result.data });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch derivatives metrics' });
  }
});

// ---------- MULTI-TIMEFRAME SNAPSHOT ----------

app.get('/api/analysis/mtf', async (req, res) => {
  try {
    const market = validateMarket(req.query.market, 'futures');
    const symbol = validateSymbol(req.query.symbol || 'BTCUSDT');
    if (!symbol) {
      res.status(400).json({ error: 'Invalid USDT symbol' });
      return;
    }
    const lang = req.query.lang === 'en' ? 'en' : 'fa';

    const results = await Promise.allSettled(
      MTF_STRUCTURE.map((item) => getKlines(market, symbol, item.tf, 180)),
    );

    const entries = MTF_STRUCTURE.map((item, idx) => {
      const r = results[idx];
      const role = lang === 'fa' ? item.roleFa : item.roleEn;
      if (r.status !== 'fulfilled') {
        return evaluateMTFEntry(item.tf, role, []);
      }
      return evaluateMTFEntry(item.tf, role, r.value.data);
    });

    const alignment = computeMTFAlignment(entries);
    res.json({
      symbol,
      market,
      fetchedAt: Date.now(),
      entries,
      alignment,
    });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to run multi-timeframe analysis' });
  }
});

// ---------- REAL MULTI-PAIR MARKET SCANNER ----------

let scannerCache: { key: string; results: ScannerResult[]; fetchedAt: number; scannedCount: number } | null = null;

app.get('/api/scanner', async (req, res) => {
  try {
    const market = validateMarket(req.query.market, 'futures');
    const tf = validateTimeframe(req.query.timeframe, '15m') as Timeframe;
    const minVol = Math.max(0, Number(req.query.minVolume) || 10_000_000);
    const maxPairs = Math.min(36, Math.max(8, Number(req.query.limit) || 24));
    const cacheKey = `${market}:${tf}:${minVol}:${maxPairs}`;

    if (scannerCache && scannerCache.key === cacheKey && Date.now() - scannerCache.fetchedAt < 25_000) {
      res.json({
        market,
        timeframe: tf,
        scannedCount: scannerCache.scannedCount,
        fetchedAt: scannerCache.fetchedAt,
        cached: true,
        results: scannerCache.results,
      });
      return;
    }

    const tickersRes = await getTickers24h(market);
    const candidates = tickersRes.data
      .filter((t) => t.quoteVolume >= minVol && !/(USDC|FDUSD|TUSD|EUR|BUSD)USDT$/.test(t.symbol))
      .slice(0, maxPairs);

    const scanResults: ScannerResult[] = [];
    const batchSize = 6;
    for (let i = 0; i < candidates.length; i += batchSize) {
      const batch = candidates.slice(i, i + batchSize);
      const batchOut = await Promise.allSettled(
        batch.map(async (ticker) => {
          const [kRes, kH4Res, derivRes] = await Promise.allSettled([
            getKlines(market, ticker.symbol, tf, 140),
            getKlines(market, ticker.symbol, '4h', 80),
            market === 'futures' ? getDerivatives(ticker.symbol, '1h') : Promise.reject(new Error('spot')),
          ]);

          if (kRes.status !== 'fulfilled' || kRes.value.data.length < 40) return null;
          const candles = kRes.value.data;
          const ind = analyzeIndicators(candles);
          const smc = analyzeSMC(candles, tf);
          const pdAlert = detectPumpDump(candles, ticker.priceChangePercent);

          let h4Bias: 'bullish' | 'bearish' | 'neutral' = 'neutral';
          if (kH4Res.status === 'fulfilled' && kH4Res.value.data.length >= 30) {
            const h4Ind = analyzeIndicators(kH4Res.value.data);
            h4Bias = h4Ind.bias;
          }

          let oiChange1hPct: number | null = null;
          let fundingRate: number | null = null;
          if (derivRes.status === 'fulfilled') {
            oiChange1hPct = derivRes.value.data.oiChange1hPct;
            fundingRate = derivRes.value.data.lastFundingRate;
          }

          const price = ticker.lastPrice;
          const atr = ind.latest.atr14 || price * 0.01;
          const bullPoints =
            (ind.bias === 'bullish' ? 25 : 0) +
            (smc.trend === 'bullish' ? 20 : 0) +
            (h4Bias === 'bullish' ? 25 : 0) +
            (smc.premiumDiscount?.zone === 'DISCOUNT' ? 10 : 0) +
            ((ind.latest.volumeRatio || 1) >= 1.3 ? 10 : 0) +
            (smc.summary.lastBos?.direction === 'bullish' ? 10 : 0);

          const bearPoints =
            (ind.bias === 'bearish' ? 25 : 0) +
            (smc.trend === 'bearish' ? 20 : 0) +
            (h4Bias === 'bearish' ? 25 : 0) +
            (smc.premiumDiscount?.zone === 'PREMIUM' ? 10 : 0) +
            ((ind.latest.volumeRatio || 1) >= 1.3 ? 10 : 0) +
            (smc.summary.lastBos?.direction === 'bearish' ? 10 : 0);

          let direction: ScannerResult['direction'] = 'NEUTRAL';
          let confidence = 0;
          if (bullPoints > bearPoints + 15 && bullPoints >= 50) {
            direction = 'LONG';
            confidence = Math.min(95, bullPoints);
          } else if (bearPoints > bullPoints + 15 && bearPoints >= 50) {
            direction = 'SHORT';
            confidence = Math.min(95, bearPoints);
          } else {
            confidence = Math.max(bullPoints, bearPoints);
          }

          const setupParts: string[] = [];
          if (smc.summary.lastChoch && smc.summary.lastChoch.index > candles.length - 20) setupParts.push(`CHoCH ${smc.summary.lastChoch.direction}`);
          else if (smc.summary.lastBos && smc.summary.lastBos.index > candles.length - 20) setupParts.push(`BOS ${smc.summary.lastBos.direction}`);
          const recentSweep = [...smc.events].reverse().find((e) => e.type === 'SWEEP' && e.index > candles.length - 12);
          if (recentSweep) setupParts.push('Liquidity Sweep');
          if ((ind.latest.volumeRatio || 1) >= 1.8) setupParts.push(`Volume Spike ${(ind.latest.volumeRatio || 1).toFixed(1)}×`);
          if (oiChange1hPct !== null && Math.abs(oiChange1hPct) >= 2.5) setupParts.push(`OI ${oiChange1hPct >= 0 ? '+' : ''}${oiChange1hPct.toFixed(1)}%`);
          if (!setupParts.length) setupParts.push(direction === 'NEUTRAL' ? 'Range / No Confluence' : `MTF Trend ${direction}`);

          let entryLow: number | null = null;
          let entryHigh: number | null = null;
          let stopLoss: number | null = null;
          let tp1: number | null = null;
          let tp2: number | null = null;
          let riskReward: number | null = null;

          if (direction === 'LONG') {
            entryLow = price - atr * 0.3;
            entryHigh = price + atr * 0.1;
            stopLoss = price - atr * 1.4;
            tp1 = price + atr * 2.2;
            tp2 = price + atr * 3.5;
            riskReward = 2.2 / 1.4;
          } else if (direction === 'SHORT') {
            entryLow = price - atr * 0.1;
            entryHigh = price + atr * 0.3;
            stopLoss = price + atr * 1.4;
            tp1 = price - atr * 2.2;
            tp2 = price - atr * 3.5;
            riskReward = 2.2 / 1.4;
          }

          const status: ScannerResult['status'] =
            direction !== 'NEUTRAL' && confidence >= 65 && h4Bias === (direction === 'LONG' ? 'bullish' : 'bearish')
              ? 'CONFIRMED'
              : direction !== 'NEUTRAL' && confidence >= 50
                ? 'WATCHLIST'
                : 'NO TRADE';

          return {
            symbol: ticker.symbol,
            price,
            quoteVolume24h: ticker.quoteVolume,
            change24h: ticker.priceChangePercent,
            direction,
            timeframe: tf,
            setup: setupParts.join(' · '),
            entryLow,
            entryHigh,
            stopLoss,
            tp1,
            tp2,
            riskReward: riskReward ? Number(riskReward.toFixed(2)) : null,
            confidenceScore: confidence,
            status,
            volumeSpikeRatio: Number((ind.latest.volumeRatio || 1).toFixed(2)),
            oiChange1hPct: oiChange1hPct !== null ? Number(oiChange1hPct.toFixed(2)) : null,
            fundingRate,
            mtfAlignment: `4H: ${h4Bias.toUpperCase()} / ${tf}: ${ind.bias.toUpperCase()}`,
            pumpDumpAlert: {
              active: pdAlert.active,
              type: pdAlert.type,
              score: pdAlert.score,
              note: pdAlert.note,
            },
            updatedAt: Date.now(),
          } satisfies ScannerResult;
        }),
      );

      for (const r of batchOut) {
        if (r.status === 'fulfilled' && r.value) scanResults.push(r.value);
      }
    }

    scanResults.sort((a, b) => {
      const rank = { CONFIRMED: 3, WATCHLIST: 2, 'NO TRADE': 1 };
      if (rank[b.status] !== rank[a.status]) return rank[b.status] - rank[a.status];
      return b.confidenceScore - a.confidenceScore;
    });

    scannerCache = {
      key: cacheKey,
      results: scanResults,
      fetchedAt: Date.now(),
      scannedCount: candidates.length,
    };

    res.json({
      market,
      timeframe: tf,
      scannedCount: candidates.length,
      fetchedAt: scannerCache.fetchedAt,
      cached: false,
      results: scanResults,
    });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Market scanner failed' });
  }
});

// ---------- NEWS, ECONOMIC CALENDAR & FEAR/GREED ----------

app.get('/api/news', async (_req, res) => {
  try {
    const data = await getNewsFeed();
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to load news feed' });
  }
});

app.get('/api/calendar', async (_req, res) => {
  try {
    const data = await getEconomicCalendar();
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to load economic calendar' });
  }
});

app.get('/api/fng', async (_req, res) => {
  try {
    const data = await getFearAndGreed();
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to load Fear & Greed Index' });
  }
});

// ---------- SERVER-SIDE AI MARKET ANALYST ----------

app.post('/api/ai/analyze', createRateLimiter(15, 60_000), async (req, res) => {
  try {
    if (!isGeminiConfigured()) {
      res.status(503).json({
        error: 'AI Analyst is unavailable because GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
      return;
    }

    const symbol = validateSymbol(req.body?.symbol || 'BTCUSDT');
    if (!symbol) {
      res.status(400).json({ error: 'Invalid USDT symbol' });
      return;
    }
    const market = validateMarket(req.body?.market, 'futures');
    const timeframe = validateTimeframe(req.body?.timeframe, '15m');
    const language = req.body?.language === 'en' ? 'en' : 'fa';

    // Gather REAL live data directly on the server before calling Gemini
    const [kCur, kD1, kH4, kH1, tradesRes, depthRes, derivRes, newsRes, fngRes] = await Promise.allSettled([
      getKlines(market, symbol, timeframe, 220),
      getKlines(market, symbol, '1d', 90),
      getKlines(market, symbol, '4h', 120),
      getKlines(market, symbol, '1h', 120),
      getRecentTrades(market, symbol, 500),
      getOrderBook(market, symbol, 50),
      market === 'futures' ? getDerivatives(symbol, '1h') : Promise.reject(new Error('spot')),
      getNewsFeed(),
      getFearAndGreed(),
    ]);

    if (kCur.status !== 'fulfilled' || !kCur.value.data.length) {
      res.status(502).json({ error: 'Could not retrieve live Binance candles for AI analysis.' });
      return;
    }

    const candles = kCur.value.data;
    const livePrice = candles[candles.length - 1].close;
    const ind = analyzeIndicators(candles);
    const smc = analyzeSMC(
      candles,
      timeframe,
      kD1.status === 'fulfilled' ? kD1.value.data : undefined,
      undefined,
    );
    const of = analyzeOrderFlow(
      tradesRes.status === 'fulfilled' ? tradesRes.value.data : [],
      depthRes.status === 'fulfilled' ? depthRes.value.data : null,
      candles,
    );
    const vp = analyzeVolumeProfile(candles, 'visible');

    const htfSummary = {
      d1: kD1.status === 'fulfilled' ? { trend: analyzeSMC(kD1.value.data, '1d').trend, indBias: analyzeIndicators(kD1.value.data).bias } : null,
      h4: kH4.status === 'fulfilled' ? { trend: analyzeSMC(kH4.value.data, '4h').trend, indBias: analyzeIndicators(kH4.value.data).bias } : null,
      h1: kH1.status === 'fulfilled' ? { trend: analyzeSMC(kH1.value.data, '1h').trend, indBias: analyzeIndicators(kH1.value.data).bias } : null,
    };

    const baseCoin = symbol.replace('USDT', '');
    const relevantNews =
      newsRes.status === 'fulfilled'
        ? newsRes.value.items
            .filter((n) => n.coins.includes(baseCoin) || n.coins.includes('BTC') || n.impact === 'high')
            .slice(0, 6)
            .map((n) => ({ title: n.title, source: n.source, sentiment: n.sentiment, impact: n.impact, verification: n.verification }))
        : [];

    const snapshot = {
      symbol,
      market,
      timeframe,
      livePrice,
      htfSummary,
      indicators: {
        bias: ind.bias,
        biasScore: ind.biasScore,
        latest: ind.latest,
        supports: ind.supportLevels,
        resistances: ind.resistanceLevels,
        divergences: ind.divergences.slice(0, 4),
      },
      smc: {
        trend: smc.trend,
        premiumDiscount: smc.premiumDiscount,
        liquidity: smc.liquidity,
        summary: smc.summary,
        recentEvents: smc.events.slice(-6).map((e) => ({ type: e.type, direction: e.direction, price: e.price, status: e.status })),
        activeZones: smc.zones
          .filter((z) => z.status !== 'MITIGATED')
          .slice(-8)
          .map((z) => ({ type: z.type, direction: z.direction, low: z.low, high: z.high })),
      },
      orderFlow: {
        source: of.sourceLabel,
        deltaPct: of.deltaPct,
        cvdTrend: of.cvdTrend,
        aggressor: of.aggressor,
        absorption: of.absorption,
        deltaDivergence: of.deltaDivergence,
        orderBookImbalance: of.orderBookMetrics?.imbalanceRatio ?? null,
        stackedImbalances: of.stackedImbalances.slice(0, 3),
        historicalFootprintAvailable: false,
      },
      volumeProfile: {
        poc: vp.poc,
        vah: vp.vah,
        val: vp.val,
        hvn: vp.hvn,
        lvn: vp.lvn,
        note: vp.sourceNote,
      },
      derivatives:
        derivRes.status === 'fulfilled'
          ? {
              fundingRate: derivRes.value.data.lastFundingRate,
              openInterestUsd: derivRes.value.data.openInterestValueUsd,
              oiChange1hPct: derivRes.value.data.oiChange1hPct,
              globalLongShortRatio: derivRes.value.data.globalLongShort.current?.ratio ?? null,
              topTraderRatio: derivRes.value.data.topTraderLongShort.current?.ratio ?? null,
              takerBuySellRatio: derivRes.value.data.takerBuySell.current?.ratio ?? null,
              liquidationDataStatus: 'UNAVAILABLE (historical/public REST restricted)',
            }
          : 'Not applicable (Spot market)',
      fearAndGreed: fngRes.status === 'fulfilled' && fngRes.value.data[0] ? fngRes.value.data[0] : null,
      relevantNews,
    };

    const analysis = await runAIMarketAnalysis({
      symbol,
      market,
      timeframe,
      language,
      livePrice,
      snapshot,
    });

    res.json({
      symbol,
      market,
      timeframe,
      livePrice,
      generatedAt: Date.now(),
      model: 'gemini-helium',
      analysis,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'AI analysis failed' });
  }
});

// ---------- PERSISTENT TRADING JOURNAL ----------

app.get('/api/journal', (_req, res) => {
  const trades = readStore<JournalTrade[]>('journal.json', []);
  res.json({ trades });
});

app.post('/api/journal', (req, res) => {
  const b = req.body || {};
  const symbol = validateSymbol(b.symbol);
  const side = b.side === 'SHORT' ? 'SHORT' : 'LONG';
  const market = validateMarket(b.market, 'futures');
  const entryPrice = Number(b.entryPrice);
  const exitPrice = Number(b.exitPrice);
  const sizeUsd = Number(b.sizeUsd);
  const leverage = Math.max(1, Math.min(125, Number(b.leverage) || 1));
  const feesUsd = Math.max(0, Number(b.feesUsd) || 0);
  const rrPlanned = Number(b.rrPlanned) || 0;

  if (!symbol || !(entryPrice > 0) || !(exitPrice > 0) || !(sizeUsd > 0)) {
    res.status(400).json({ error: 'Valid symbol, entryPrice, exitPrice, and sizeUsd are required.' });
    return;
  }

  const rawRet = side === 'LONG' ? (exitPrice - entryPrice) / entryPrice : (entryPrice - exitPrice) / entryPrice;
  const pnlUsd = rawRet * sizeUsd - feesUsd;
  const margin = sizeUsd / leverage;
  const pnlPct = margin > 0 ? (pnlUsd / margin) * 100 : 0;

  const trade: JournalTrade = {
    id: `trd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    symbol,
    side,
    market,
    entryPrice,
    exitPrice,
    sizeUsd,
    leverage,
    feesUsd,
    pnlUsd,
    pnlPct,
    rrPlanned,
    strategy: clampString(b.strategy, 80) || 'SMC / MTF',
    mistakes: clampString(b.mistakes, 300),
    lessons: clampString(b.lessons, 300),
    screenshotUrl: sanitizeExternalUrl(b.screenshotUrl) || '',
    openedAt: clampString(b.openedAt, 40) || new Date().toISOString(),
    closedAt: clampString(b.closedAt, 40) || new Date().toISOString(),
  };

  const trades = readStore<JournalTrade[]>('journal.json', []);
  trades.unshift(trade);
  writeStore('journal.json', trades);
  res.status(201).json({ trade, trades });
});

app.delete('/api/journal/:id', (req, res) => {
  const id = String(req.params.id || '');
  const trades = readStore<JournalTrade[]>('journal.json', []);
  const next = trades.filter((t) => t.id !== id);
  writeStore('journal.json', next);
  res.json({ trades: next });
});

// ---------- PERSISTENT ALERTS ----------

app.get('/api/alerts', (_req, res) => {
  const alerts = readStore<AlertRule[]>('alerts.json', []);
  res.json({ alerts });
});

app.post('/api/alerts', (req, res) => {
  const b = req.body || {};
  const symbol = validateSymbol(b.symbol);
  if (!symbol) {
    res.status(400).json({ error: 'Valid USDT symbol required.' });
    return;
  }
  const allowedConditions = new Set([
    'PRICE_ABOVE', 'PRICE_BELOW', 'BOS_DETECTED', 'CHOCH_DETECTED',
    'FVG_DETECTED', 'LIQUIDITY_SWEEP', 'VOLUME_SPIKE', 'FUNDING_HIGH', 'OI_CHANGE',
  ]);
  const condition = allowedConditions.has(b.condition) ? b.condition : 'PRICE_ABOVE';
  const alert: AlertRule = {
    id: `alr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    symbol,
    market: validateMarket(b.market, 'futures'),
    timeframe: validateTimeframe(b.timeframe, '15m') as Timeframe,
    condition,
    threshold: Number(b.threshold) || 0,
    active: true,
    triggered: false,
    createdAt: Date.now(),
  };
  const alerts = readStore<AlertRule[]>('alerts.json', []);
  alerts.unshift(alert);
  writeStore('alerts.json', alerts);
  res.status(201).json({ alert, alerts });
});

app.patch('/api/alerts/:id', (req, res) => {
  const id = String(req.params.id || '');
  const alerts = readStore<AlertRule[]>('alerts.json', []);
  const next = alerts.map((a) =>
    a.id === id
      ? {
          ...a,
          active: typeof req.body?.active === 'boolean' ? req.body.active : a.active,
          triggered: typeof req.body?.triggered === 'boolean' ? req.body.triggered : a.triggered,
          triggeredAt: req.body?.triggeredAt ? Number(req.body.triggeredAt) : a.triggeredAt,
          lastMessage: req.body?.lastMessage ? clampString(req.body.lastMessage, 200) : a.lastMessage,
        }
      : a,
  );
  writeStore('alerts.json', next);
  res.json({ alerts: next });
});

app.delete('/api/alerts/:id', (req, res) => {
  const id = String(req.params.id || '');
  const alerts = readStore<AlertRule[]>('alerts.json', []);
  const next = alerts.filter((a) => a.id !== id);
  writeStore('alerts.json', next);
  res.json({ alerts: next });
});

// ---------- SYSTEM HEALTH & HONEST FEATURE STATUS ----------

app.get('/api/health', async (_req, res) => {
  const [binance, news, cal, fng] = await Promise.all([
    checkAllBinanceHealth(),
    getNewsFeed().then((r) => r.health),
    getEconomicCalendar().then((r) => ({ ok: r.ok, count: r.events.length, source: r.source, error: r.error, fetchedAt: r.fetchedAt })),
    getFearAndGreed().then((r) => ({ ok: r.ok, source: r.source, fetchedAt: r.fetchedAt, latest: r.data[0] || null })),
  ]);

  const features = [
    { name: 'Binance Spot REST API', status: binance.spotRest.ok ? 'ACTIVE' : 'UNAVAILABLE', note: binance.spotRest.source },
    { name: 'Binance USDT-M Futures REST API', status: binance.futuresRest.ok ? 'ACTIVE' : 'UNAVAILABLE', note: binance.futuresRest.source },
    { name: 'Binance Real-Time WebSockets', status: binance.futuresWs.ok ? 'ACTIVE' : 'PARTIAL', note: 'Auto-reconnect with REST fallback' },
    { name: 'Multi-Timeframe Analysis (1M–1W)', status: 'ACTIVE', note: '1D/4H/1H/15M/5M/1M confluence' },
    { name: 'SMC / ICT Engine', status: 'ACTIVE', note: 'BOS, CHoCH, MSS, OB, Breaker, Mitigation, FVG, IFVG, Liquidity, PDH/PDL/PWH/PWL' },
    { name: 'Technical Indicators Suite', status: 'ACTIVE', note: 'EMA 9-200, SMA, RSI, MACD, ATR, VWAP, BB, ADX, Stoch RSI, S/R, Divergences' },
    { name: 'Order Flow (Live aggTrades)', status: 'PARTIAL', note: 'Live recent trades window & candle delta ACTIVE; historical tick footprint UNAVAILABLE on free Binance REST' },
    { name: 'Volume Profile (POC/VAH/VAL/HVN/LVN)', status: 'ESTIMATED', note: 'Computed from live Binance OHLCV candle ranges + taker buy volume' },
    { name: 'Futures OI, Funding & L/S Ratios', status: binance.futuresRest.ok ? 'ACTIVE' : 'UNAVAILABLE', note: 'Official Binance Futures data endpoints' },
    { name: 'Historical Liquidation Heatmap', status: 'UNAVAILABLE', note: 'Binance /allForceOrders requires auth; CoinGlass heatmap requires paid API. Showing ESTIMATED leverage clusters instead.' },
    { name: 'Automatic Market Scanner + Pump/Dump Alert', status: 'ACTIVE', note: 'Scans live USDT pairs with ATR/SMC/MTF confluence' },
    { name: 'AI Market Analyst (19-Point Brief)', status: isGeminiConfigured() ? 'ACTIVE' : 'UNAVAILABLE', note: isGeminiConfigured() ? 'Server-side Gemini Interactions API (gemini-helium)' : 'GEMINI_API_KEY not configured' },
    { name: 'Crypto News & Binance Announcements', status: news.some((h) => h.ok) ? 'ACTIVE' : 'UNAVAILABLE', note: 'Binance Official, CoinDesk, Cointelegraph, Decrypt' },
    { name: 'Economic Calendar & Fear/Greed', status: cal.ok ? 'ACTIVE' : 'PARTIAL', note: 'ForexFactory Weekly JSON + Alternative.me' },
    { name: 'Risk Calculator & Trading Journal', status: 'ACTIVE', note: 'Server-persisted JSON storage + client localStorage backup' },
    { name: 'In-App Alerts Engine', status: 'ACTIVE', note: 'Evaluates live prices, SMC events, volume spikes, funding & OI while app is active' },
    { name: 'Private Binance Auto-Trading', status: 'INACTIVE', note: 'Disabled by design for safety (analysis & decision-support only)' },
  ];

  res.json({
    checkedAt: Date.now(),
    binance,
    news,
    calendar: cal,
    fearAndGreed: fng,
    aiConfigured: isGeminiConfigured(),
    features,
  });
});

// ---------- VERIFIED CLEAN SOURCE ZIP EXPORT ----------

app.get('/api/export/zip', (_req, res) => {
  const outZip = path.resolve('/tmp', 'ai-trading-pro-v9-source.zip');
  const rootDir = path.resolve(__dirname);
  const pyScript = `
import os, zipfile, sys
root = sys.argv[1]
out_path = sys.argv[2]
exclude_dirs = {'node_modules', '.git', 'dist', 'data', '.cache'}
exclude_files = {'.env', '.env.local', '.env.production'}
with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as zf:
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in exclude_dirs]
        for fname in filenames:
            if fname in exclude_files or fname.endswith('.log'):
                continue
            full = os.path.join(dirpath, fname)
            arc = os.path.relpath(full, root)
            zf.write(full, arc)
print('OK')
`;
  execFile('python3', ['-c', pyScript, rootDir, outZip], { timeout: 20_000 }, (err) => {
    if (err || !fs.existsSync(outZip)) {
      res.status(500).json({ error: 'Could not generate project ZIP archive.' });
      return;
    }
    res.download(outZip, 'ai-trading-pro-v9.zip');
  });
});

// ---------- VITE DEV MIDDLEWARE / PRODUCTION STATIC ----------

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const staticDir = fs.existsSync(path.join(distDir, 'index.html'))
      ? distDir
      : path.resolve(__dirname, 'dist');
    app.use(express.static(staticDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Trading Pro V9 listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
