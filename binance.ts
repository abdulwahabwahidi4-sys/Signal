import WebSocket from 'ws';

const SPOT_BASES = [
  'https://api.binance.com',
  'https://data-api.binance.vision',
];
const FUTURES_BASE = 'https://fapi.binance.com';

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
  expiresAt: number;
  source: string;
}

const cache = new Map<string, CacheEntry<unknown>>();

export interface ApiCallStatus {
  endpoint: string;
  ok: boolean;
  latencyMs: number;
  lastUpdated: number;
  error?: string;
}

export const serviceHealth: Record<string, ApiCallStatus> = {};

function recordHealth(key: string, endpoint: string, ok: boolean, latencyMs: number, error?: string) {
  serviceHealth[key] = {
    endpoint,
    ok,
    latencyMs,
    lastUpdated: Date.now(),
    error,
  };
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'AI-Trading-Pro-V9/1.0',
      },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function cachedFetch<T>(
  cacheKey: string,
  ttlMs: number,
  sourceLabel: string,
  fn: () => Promise<T>,
): Promise<{ data: T; fetchedAt: number; source: string; cached: boolean }> {
  const now = Date.now();
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return {
      data: hit.data as T,
      fetchedAt: hit.fetchedAt,
      source: hit.source,
      cached: true,
    };
  }
  const data = await fn();
  cache.set(cacheKey, {
    data,
    fetchedAt: now,
    expiresAt: now + ttlMs,
    source: sourceLabel,
  });
  return { data, fetchedAt: now, source: sourceLabel, cached: false };
}

async function fetchSpot(pathWithQuery: string, healthKey = 'spot_rest') {
  let lastErr: Error | null = null;
  for (const base of SPOT_BASES) {
    const start = Date.now();
    try {
      const url = `${base}${pathWithQuery}`;
      const json = await fetchJsonWithTimeout(url, 8000);
      recordHealth(healthKey, base, true, Date.now() - start);
      return { json, source: base };
    } catch (err: any) {
      lastErr = err;
      recordHealth(healthKey, base, false, Date.now() - start, err?.message || 'Request failed');
    }
  }
  throw lastErr || new Error('All Binance Spot endpoints failed');
}

async function fetchFutures(pathWithQuery: string, healthKey = 'futures_rest') {
  const start = Date.now();
  const url = `${FUTURES_BASE}${pathWithQuery}`;
  try {
    const json = await fetchJsonWithTimeout(url, 8000);
    recordHealth(healthKey, FUTURES_BASE, true, Date.now() - start);
    return { json, source: FUTURES_BASE };
  } catch (err: any) {
    recordHealth(healthKey, FUTURES_BASE, false, Date.now() - start, err?.message || 'Request failed');
    throw err;
  }
}

export interface NormalizedSymbol {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  status: string;
  market: 'spot' | 'futures';
}

export async function getSymbols(market: 'spot' | 'futures') {
  return cachedFetch(`symbols:${market}`, 10 * 60_000, market === 'futures' ? FUTURES_BASE : SPOT_BASES[0], async () => {
    const res =
      market === 'futures'
        ? await fetchFutures('/fapi/v1/exchangeInfo', 'futures_exchangeInfo')
        : await fetchSpot('/api/v3/exchangeInfo', 'spot_exchangeInfo');

    const symbols: NormalizedSymbol[] = (res.json?.symbols || [])
      .filter((s: any) => {
        if (s.quoteAsset !== 'USDT' || s.status !== 'TRADING') return false;
        if (market === 'futures') return s.contractType === 'PERPETUAL';
        return s.isSpotTradingAllowed !== false;
      })
      .map((s: any) => ({
        symbol: String(s.symbol),
        baseAsset: String(s.baseAsset),
        quoteAsset: String(s.quoteAsset),
        status: String(s.status),
        market,
      }));

    return symbols;
  });
}

export interface NormalizedTicker {
  symbol: string;
  lastPrice: number;
  priceChange: number;
  priceChangePercent: number;
  highPrice: number;
  lowPrice: number;
  volume: number;
  quoteVolume: number;
  openPrice: number;
  count: number;
}

export async function getTickers24h(market: 'spot' | 'futures', symbol?: string) {
  const key = `ticker24:${market}:${symbol || 'ALL'}`;
  const ttl = symbol ? 2_500 : 12_000;
  return cachedFetch(key, ttl, market === 'futures' ? FUTURES_BASE : SPOT_BASES[0], async () => {
    const qs = symbol ? `?symbol=${encodeURIComponent(symbol)}` : '';
    const path = market === 'futures' ? `/fapi/v1/ticker/24hr${qs}` : `/api/v3/ticker/24hr${qs}`;
    const res = market === 'futures' ? await fetchFutures(path) : await fetchSpot(path);
    const arr = Array.isArray(res.json) ? res.json : [res.json];
    const normalized: NormalizedTicker[] = arr
      .filter((t: any) => String(t.symbol).endsWith('USDT'))
      .map((t: any) => ({
        symbol: String(t.symbol),
        lastPrice: Number(t.lastPrice),
        priceChange: Number(t.priceChange),
        priceChangePercent: Number(t.priceChangePercent),
        highPrice: Number(t.highPrice),
        lowPrice: Number(t.lowPrice),
        volume: Number(t.volume),
        quoteVolume: Number(t.quoteVolume),
        openPrice: Number(t.openPrice),
        count: Number(t.count || 0),
      }))
      .sort((a: NormalizedTicker, b: NormalizedTicker) => b.quoteVolume - a.quoteVolume);
    return normalized;
  });
}

export interface NormalizedCandle {
  openTime: number;
  time: number; // unix seconds for lightweight-charts
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
  quoteVolume: number;
  trades: number;
  takerBuyBase: number;
  takerBuyQuote: number;
  isClosed: boolean;
}

export async function getKlines(
  market: 'spot' | 'futures',
  symbol: string,
  interval: string,
  limit: number,
) {
  const key = `klines:${market}:${symbol}:${interval}:${limit}`;
  const ttl = ['1m', '3m', '5m'].includes(interval) ? 4_000 : 12_000;
  return cachedFetch(key, ttl, market === 'futures' ? FUTURES_BASE : SPOT_BASES[0], async () => {
    const path =
      market === 'futures'
        ? `/fapi/v1/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`
        : `/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`;
    const res = market === 'futures' ? await fetchFutures(path) : await fetchSpot(path);
    const now = Date.now();
    const candles: NormalizedCandle[] = (res.json || []).map((k: any[]) => ({
      openTime: Number(k[0]),
      time: Math.floor(Number(k[0]) / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5]),
      closeTime: Number(k[6]),
      quoteVolume: Number(k[7]),
      trades: Number(k[8]),
      takerBuyBase: Number(k[9]),
      takerBuyQuote: Number(k[10]),
      isClosed: Number(k[6]) < now,
    }));
    return candles;
  });
}

export async function getOrderBook(market: 'spot' | 'futures', symbol: string, limit = 50) {
  const allowedLimits = [5, 10, 20, 50, 100];
  const safeLimit = allowedLimits.find((v) => v >= limit) || 50;
  const key = `depth:${market}:${symbol}:${safeLimit}`;
  return cachedFetch(key, 2_000, market === 'futures' ? FUTURES_BASE : SPOT_BASES[0], async () => {
    const path =
      market === 'futures'
        ? `/fapi/v1/depth?symbol=${encodeURIComponent(symbol)}&limit=${safeLimit}`
        : `/api/v3/depth?symbol=${encodeURIComponent(symbol)}&limit=${safeLimit}`;
    const res = market === 'futures' ? await fetchFutures(path) : await fetchSpot(path);
    return {
      lastUpdateId: res.json.lastUpdateId,
      bids: (res.json.bids || []).map((b: string[]) => ({ price: Number(b[0]), qty: Number(b[1]) })),
      asks: (res.json.asks || []).map((a: string[]) => ({ price: Number(a[0]), qty: Number(a[1]) })),
    };
  });
}

export interface NormalizedTrade {
  id: number;
  price: number;
  qty: number;
  quoteQty: number;
  time: number;
  isBuyerMaker: boolean; // true = aggressive seller hit bid; false = aggressive buyer lifted ask
}

export async function getRecentTrades(market: 'spot' | 'futures', symbol: string, limit = 500) {
  const safeLimit = Math.min(Math.max(limit, 50), 1000);
  const key = `aggTrades:${market}:${symbol}:${safeLimit}`;
  return cachedFetch(key, 2_500, market === 'futures' ? FUTURES_BASE : SPOT_BASES[0], async () => {
    const path =
      market === 'futures'
        ? `/fapi/v1/aggTrades?symbol=${encodeURIComponent(symbol)}&limit=${safeLimit}`
        : `/api/v3/aggTrades?symbol=${encodeURIComponent(symbol)}&limit=${safeLimit}`;
    const res = market === 'futures' ? await fetchFutures(path) : await fetchSpot(path);
    const trades: NormalizedTrade[] = (res.json || []).map((t: any) => {
      const price = Number(t.p);
      const qty = Number(t.q);
      return {
        id: Number(t.a),
        price,
        qty,
        quoteQty: price * qty,
        time: Number(t.T),
        isBuyerMaker: Boolean(t.m),
      };
    });
    return trades;
  });
}

export async function getDerivatives(symbol: string, period = '1h') {
  const safePeriod = ['5m', '15m', '30m', '1h', '2h', '4h', '1d'].includes(period) ? period : '1h';
  const key = `derivatives:${symbol}:${safePeriod}`;
  return cachedFetch(key, 12_000, FUTURES_BASE, async () => {
    const results = await Promise.allSettled([
      fetchFutures(`/fapi/v1/premiumIndex?symbol=${encodeURIComponent(symbol)}`, 'futures_funding'),
      fetchFutures(`/fapi/v1/fundingRate?symbol=${encodeURIComponent(symbol)}&limit=12`, 'futures_funding_hist'),
      fetchFutures(`/fapi/v1/openInterest?symbol=${encodeURIComponent(symbol)}`, 'futures_oi'),
      fetchFutures(`/futures/data/openInterestHist?symbol=${encodeURIComponent(symbol)}&period=${safePeriod}&limit=30`, 'futures_oi_hist'),
      fetchFutures(`/futures/data/globalLongShortAccountRatio?symbol=${encodeURIComponent(symbol)}&period=${safePeriod}&limit=30`, 'futures_ls_global'),
      fetchFutures(`/futures/data/topLongShortPositionRatio?symbol=${encodeURIComponent(symbol)}&period=${safePeriod}&limit=30`, 'futures_ls_top'),
      fetchFutures(`/futures/data/takerlongshortRatio?symbol=${encodeURIComponent(symbol)}&period=${safePeriod}&limit=30`, 'futures_taker_ratio'),
    ]);

    const getVal = (idx: number) => (results[idx].status === 'fulfilled' ? (results[idx] as PromiseFulfilledResult<any>).value.json : null);

    const premium = getVal(0);
    const fundingHist = getVal(1) || [];
    const oi = getVal(2);
    const oiHist = getVal(3) || [];
    const globalLS = getVal(4) || [];
    const topLS = getVal(5) || [];
    const takerRatio = getVal(6) || [];

    const markPrice = premium ? Number(premium.markPrice) : 0;
    const indexPrice = premium ? Number(premium.indexPrice) : 0;
    const lastFundingRate = premium ? Number(premium.lastFundingRate) : 0;
    const nextFundingTime = premium ? Number(premium.nextFundingTime) : 0;

    const currentOI = oi ? Number(oi.openInterest) : 0;
    const oiValueUsd = currentOI * markPrice;

    const oiSeries = Array.isArray(oiHist)
      ? oiHist.map((d: any) => ({
          timestamp: Number(d.timestamp),
          sumOpenInterest: Number(d.sumOpenInterest),
          sumOpenInterestValue: Number(d.sumOpenInterestValue),
        }))
      : [];

    let oiChange1hPct = 0;
    let oiChange24hPct = 0;
    if (oiSeries.length >= 2) {
      const last = oiSeries[oiSeries.length - 1].sumOpenInterestValue;
      const prev = oiSeries[oiSeries.length - 2].sumOpenInterestValue;
      if (prev > 0) oiChange1hPct = ((last - prev) / prev) * 100;
      const base24 = oiSeries[Math.max(0, oiSeries.length - 25)].sumOpenInterestValue;
      if (base24 > 0) oiChange24hPct = ((last - base24) / base24) * 100;
    }

    const latestGlobalLS = Array.isArray(globalLS) && globalLS.length ? globalLS[globalLS.length - 1] : null;
    const latestTopLS = Array.isArray(topLS) && topLS.length ? topLS[topLS.length - 1] : null;
    const latestTaker = Array.isArray(takerRatio) && takerRatio.length ? takerRatio[takerRatio.length - 1] : null;

    // Estimated liquidation clusters derived from current mark price, OI & common leverage tiers
    // Explicitly flagged as ESTIMATED — NOT exchange-reported historical liquidation data!
    const leverageTiers = [5, 10, 20, 25, 50, 100];
    const longWeight = latestGlobalLS ? Number(latestGlobalLS.longAccount) : 0.5;
    const shortWeight = latestGlobalLS ? Number(latestGlobalLS.shortAccount) : 0.5;
    const tierShare: Record<number, number> = { 5: 0.14, 10: 0.24, 20: 0.24, 25: 0.16, 50: 0.14, 100: 0.08 };
    const maintenanceMargin = 0.005;

    const estimatedClusters = markPrice > 0
      ? leverageTiers.flatMap((lev) => {
          const longLiqPrice = markPrice * (1 - (1 / lev) + maintenanceMargin);
          const shortLiqPrice = markPrice * (1 + (1 / lev) - maintenanceMargin);
          const baseEst = oiValueUsd * tierShare[lev];
          return [
            {
              side: 'long' as const,
              leverage: lev,
              price: longLiqPrice,
              distancePct: ((longLiqPrice - markPrice) / markPrice) * 100,
              estimatedUsd: baseEst * longWeight,
            },
            {
              side: 'short' as const,
              leverage: lev,
              price: shortLiqPrice,
              distancePct: ((shortLiqPrice - markPrice) / markPrice) * 100,
              estimatedUsd: baseEst * shortWeight,
            },
          ];
        }).sort((a, b) => a.price - b.price)
      : [];

    // Sentiment composite based on genuine futures metrics
    let sentimentScore = 50;
    if (lastFundingRate > 0.0005) sentimentScore += 10;
    else if (lastFundingRate < -0.0002) sentimentScore -= 10;
    if (latestTaker) {
      const r = Number(latestTaker.buySellRatio);
      if (r > 1.1) sentimentScore += 15;
      else if (r < 0.9) sentimentScore -= 15;
    }
    if (oiChange1hPct > 1.5) sentimentScore += 5;
    if (oiChange1hPct < -1.5) sentimentScore -= 5;
    if (latestTopLS) {
      const r = Number(latestTopLS.longShortRatio);
      if (r > 1.3) sentimentScore += 10;
      else if (r < 0.8) sentimentScore -= 10;
    }
    sentimentScore = Math.max(0, Math.min(100, sentimentScore));

    return {
      symbol,
      period: safePeriod,
      source: FUTURES_BASE,
      markPrice,
      indexPrice,
      basisPct: indexPrice > 0 ? ((markPrice - indexPrice) / indexPrice) * 100 : 0,
      lastFundingRate,
      nextFundingTime,
      fundingHistory: (Array.isArray(fundingHist) ? fundingHist : []).map((f: any) => ({
        fundingTime: Number(f.fundingTime),
        fundingRate: Number(f.fundingRate),
        markPrice: Number(f.markPrice || 0),
      })),
      openInterest: currentOI,
      openInterestValueUsd: oiValueUsd,
      oiChange1hPct,
      oiChange24hPct,
      oiHistory: oiSeries,
      globalLongShort: {
        current: latestGlobalLS
          ? {
              longAccount: Number(latestGlobalLS.longAccount),
              shortAccount: Number(latestGlobalLS.shortAccount),
              ratio: Number(latestGlobalLS.longShortRatio),
              timestamp: Number(latestGlobalLS.timestamp),
            }
          : null,
        history: (Array.isArray(globalLS) ? globalLS : []).map((d: any) => ({
          timestamp: Number(d.timestamp),
          longAccount: Number(d.longAccount),
          shortAccount: Number(d.shortAccount),
          ratio: Number(d.longShortRatio),
        })),
      },
      topTraderLongShort: {
        current: latestTopLS
          ? {
              longAccount: Number(latestTopLS.longAccount),
              shortAccount: Number(latestTopLS.shortAccount),
              ratio: Number(latestTopLS.longShortRatio),
              timestamp: Number(latestTopLS.timestamp),
            }
          : null,
        history: (Array.isArray(topLS) ? topLS : []).map((d: any) => ({
          timestamp: Number(d.timestamp),
          longAccount: Number(d.longAccount),
          shortAccount: Number(d.shortAccount),
          ratio: Number(d.longShortRatio),
        })),
      },
      takerBuySell: {
        current: latestTaker
          ? {
              ratio: Number(latestTaker.buySellRatio),
              buyVol: Number(latestTaker.buyVol),
              sellVol: Number(latestTaker.sellVol),
              timestamp: Number(latestTaker.timestamp),
            }
          : null,
        history: (Array.isArray(takerRatio) ? takerRatio : []).map((d: any) => ({
          timestamp: Number(d.timestamp),
          ratio: Number(d.buySellRatio),
          buyVol: Number(d.buyVol),
          sellVol: Number(d.sellVol),
        })),
      },
      liquidationDataStatus: 'UNAVAILABLE' as const,
      liquidationDataReason:
        'Binance public REST endpoint /fapi/v1/allForceOrders is restricted without authenticated access; CoinGlass historical liquidation heatmaps require a paid API key.',
      estimatedLiquidationClusters: estimatedClusters,
      estimatedLiquidationNote:
        'ESTIMATED from live Binance Open Interest, Mark Price, and Global Long/Short ratio across 5x–100x leverage tiers. Not exchange-reported liquidation orders.',
      sentimentScore,
      sentimentLabel: sentimentScore >= 60 ? 'bullish' : sentimentScore <= 40 ? 'bearish' : 'neutral',
    };
  });
}

function testWebSocket(url: string, timeoutMs = 4500): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  return new Promise((resolve) => {
    const start = Date.now();
    let settled = false;
    const finish = (ok: boolean, error?: string) => {
      if (settled) return;
      settled = true;
      resolve({ ok, latencyMs: Date.now() - start, error });
    };
    try {
      const ws = new WebSocket(url);
      const timer = setTimeout(() => {
        ws.terminate();
        finish(false, 'Timeout waiting for WebSocket message');
      }, timeoutMs);

      ws.on('message', () => {
        clearTimeout(timer);
        ws.close();
        finish(true);
      });
      ws.on('error', (err) => {
        clearTimeout(timer);
        finish(false, err.message);
      });
      ws.on('close', () => {
        clearTimeout(timer);
        if (!settled) finish(false, 'Closed before first message');
      });
    } catch (err: any) {
      finish(false, err?.message || 'WS init error');
    }
  });
}

export async function checkAllBinanceHealth() {
  const [spotPing, futuresPing, spotWs, futuresWs] = await Promise.all([
    fetchSpot('/api/v3/time', 'spot_ping').then(
      (r) => ({ ok: true, source: r.source, latencyMs: serviceHealth.spot_ping?.latencyMs || 0 }),
      (e) => ({ ok: false, source: SPOT_BASES[0], latencyMs: 0, error: e.message }),
    ),
    fetchFutures('/fapi/v1/time', 'futures_ping').then(
      (r) => ({ ok: true, source: r.source, latencyMs: serviceHealth.futures_ping?.latencyMs || 0 }),
      (e) => ({ ok: false, source: FUTURES_BASE, latencyMs: 0, error: e.message }),
    ),
    testWebSocket('wss://stream.binance.com:9443/ws/btcusdt@miniTicker'),
    testWebSocket('wss://fstream.binance.com/ws/btcusdt@markPrice@1s'),
  ]);

  return {
    checkedAt: Date.now(),
    spotRest: spotPing,
    futuresRest: futuresPing,
    spotWs: { ...spotWs, source: 'wss://stream.binance.com:9443' },
    futuresWs: { ...futuresWs, source: 'wss://fstream.binance.com' },
    endpointHistory: serviceHealth,
  };
}
