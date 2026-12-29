import type { AggTrade, Candle, FootprintLevel, OrderBook, OrderFlowAnalysis } from './types.ts';

function chooseBucketSize(minP: number, maxP: number, targetRows = 16): number {
  const span = Math.max(maxP - minP, minP * 0.0002);
  const raw = span / targetRows;
  if (raw <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow;
  const nice = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return nice * pow;
}

export function analyzeOrderFlow(
  trades: AggTrade[],
  orderBook: OrderBook | null,
  candles: Candle[],
): OrderFlowAnalysis {
  const sorted = [...trades].sort((a, b) => a.time - b.time);
  let buyVolume = 0;
  let sellVolume = 0;
  let cvd = 0;

  const cvdSeries: Array<{ time: number; cvd: number; delta: number; price: number }> = [];
  const buckets = new Map<number, { bidVol: number; askVol: number }>();

  const minP = sorted.length ? Math.min(...sorted.map((t) => t.price)) : 0;
  const maxP = sorted.length ? Math.max(...sorted.map((t) => t.price)) : 0;
  const step = sorted.length ? chooseBucketSize(minP, maxP, 16) : 1;

  const quoteSizes = sorted.map((t) => t.quoteQty).sort((a, b) => a - b);
  const p95 = quoteSizes.length ? quoteSizes[Math.floor(quoteSizes.length * 0.95)] : 0;
  const largeTradeThresholdUsd = Math.max(p95, 25_000);

  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    // Binance aggTrades: m=true means buyer was maker -> taker SOLD (hit bid)
    const isBuy = !t.isBuyerMaker;
    const d = isBuy ? t.quoteQty : -t.quoteQty;
    if (isBuy) buyVolume += t.quoteQty;
    else sellVolume += t.quoteQty;
    cvd += d;

    // Sample CVD series to ~80 points for smooth charting
    const sampleRate = Math.max(1, Math.floor(sorted.length / 80));
    if (i % sampleRate === 0 || i === sorted.length - 1) {
      cvdSeries.push({ time: t.time, cvd, delta: d, price: t.price });
    }

    const bucketPrice = Math.floor(t.price / step) * step;
    const b = buckets.get(bucketPrice) || { bidVol: 0, askVol: 0 };
    if (isBuy) b.askVol += t.quoteQty;
    else b.bidVol += t.quoteQty;
    buckets.set(bucketPrice, b);
  }

  // Footprint levels sorted descending by price
  const rawLevels: FootprintLevel[] = Array.from(buckets.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([price, v]) => {
      const total = v.bidVol + v.askVol;
      const delta = v.askVol - v.bidVol;
      let imbalance: FootprintLevel['imbalance'] = 'none';
      if (v.askVol > 0 && v.bidVol > 0) {
        if (v.askVol / v.bidVol >= 3) imbalance = 'buy';
        else if (v.bidVol / v.askVol >= 3) imbalance = 'sell';
      } else if (v.askVol > 10_000 && v.bidVol === 0) {
        imbalance = 'buy';
      } else if (v.bidVol > 10_000 && v.askVol === 0) {
        imbalance = 'sell';
      }
      return {
        price,
        bidVol: v.bidVol,
        askVol: v.askVol,
        totalVol: total,
        delta,
        imbalance,
      };
    });

  // Detect stacked imbalances (3+ consecutive levels same side)
  const stackedImbalances: OrderFlowAnalysis['stackedImbalances'] = [];
  let runSide: 'buy' | 'sell' | null = null;
  let runStart = 0;
  let runCount = 0;
  for (let i = 0; i <= rawLevels.length; i++) {
    const cur = i < rawLevels.length ? rawLevels[i].imbalance : 'none';
    if (cur !== 'none' && cur === runSide) {
      runCount++;
    } else {
      if (runSide && runCount >= 3) {
        stackedImbalances.push({
          side: runSide,
          startPrice: rawLevels[i - 1].price,
          endPrice: rawLevels[runStart].price,
          count: runCount,
        });
      }
      runSide = cur === 'none' ? null : cur;
      runStart = i;
      runCount = 1;
    }
  }

  const totalVol = buyVolume + sellVolume;
  const delta = buyVolume - sellVolume;
  const deltaPct = totalVol > 0 ? (delta / totalVol) * 100 : 0;

  let cvdTrend: OrderFlowAnalysis['cvdTrend'] = 'flat';
  if (cvdSeries.length >= 6) {
    const first = cvdSeries[0].cvd;
    const last = cvdSeries[cvdSeries.length - 1].cvd;
    if (totalVol > 0) {
      const ratio = (last - first) / totalVol;
      if (ratio > 0.08) cvdTrend = 'rising';
      else if (ratio < -0.08) cvdTrend = 'falling';
    }
  }

  // Large trades
  const largeTrades = sorted
    .filter((t) => t.quoteQty >= largeTradeThresholdUsd)
    .sort((a, b) => b.time - a.time)
    .slice(0, 20)
    .map((t) => ({
      price: t.price,
      qty: t.qty,
      quoteQty: t.quoteQty,
      time: t.time,
      side: (t.isBuyerMaker ? 'sell' : 'buy') as 'buy' | 'sell',
    }));

  // Order book imbalance
  let orderBookMetrics: OrderFlowAnalysis['orderBookMetrics'] = null;
  if (orderBook && orderBook.bids.length && orderBook.asks.length) {
    const bestBid = orderBook.bids[0].price;
    const bestAsk = orderBook.asks[0].price;
    const spread = Math.max(0, bestAsk - bestBid);
    const spreadPct = bestAsk > 0 ? (spread / bestAsk) * 100 : 0;
    const bidDepthUsd = orderBook.bids.reduce((a, b) => a + b.price * b.qty, 0);
    const askDepthUsd = orderBook.asks.reduce((a, b) => a + b.price * b.qty, 0);
    const imbalanceRatio =
      bidDepthUsd + askDepthUsd > 0
        ? (bidDepthUsd - askDepthUsd) / (bidDepthUsd + askDepthUsd)
        : 0;
    orderBookMetrics = { spread, spreadPct, bidDepthUsd, askDepthUsd, imbalanceRatio, bestBid, bestAsk };
  }

  // Delta Divergence vs recent price movement
  let deltaDivergence: OrderFlowAnalysis['deltaDivergence'] = {
    type: 'none',
    detail: 'No clear divergence between price and CVD in the live trade window.',
  };
  if (sorted.length >= 20) {
    const priceChange = sorted[sorted.length - 1].price - sorted[0].price;
    if (priceChange > 0 && deltaPct < -10) {
      deltaDivergence = {
        type: 'bearish',
        detail: `Price rose while aggressive net delta stayed negative (${deltaPct.toFixed(1)}%). Possible limit sell absorption.`,
      };
    } else if (priceChange < 0 && deltaPct > 10) {
      deltaDivergence = {
        type: 'bullish',
        detail: `Price dipped while aggressive net delta stayed positive (+${deltaPct.toFixed(1)}%). Possible limit buy absorption.`,
      };
    }
  }

  // Absorption check from candle taker volume (exchange-provided per candle)
  let absorption: OrderFlowAnalysis['absorption'] = {
    detected: false,
    side: 'none',
    detail: 'No abnormal volume absorption on the latest closed candle.',
  };
  if (candles.length >= 22) {
    const closed = candles[candles.length - 2];
    const avgVol = candles.slice(-22, -2).reduce((a, c) => a + c.volume, 0) / 20;
    const avgRange = candles.slice(-22, -2).reduce((a, c) => a + (c.high - c.low), 0) / 20;
    const candleRange = closed.high - closed.low;
    if (avgVol > 0 && avgRange > 0 && closed.volume > avgVol * 1.6 && candleRange < avgRange * 0.85) {
      const candleDelta = 2 * closed.takerBuyBase - closed.volume;
      absorption = {
        detected: true,
        side: candleDelta >= 0 ? 'sell' : 'buy',
        detail: `High volume (${(closed.volume / avgVol).toFixed(2)}× avg) compressed into ${(candleRange / avgRange).toFixed(2)}× avg range — ${candleDelta >= 0 ? 'aggressive buys absorbed by passive sellers' : 'aggressive sells absorbed by passive buyers'}.`,
      };
    }
  }

  const durationSec = sorted.length >= 2 ? Math.max(1, Math.round((sorted[sorted.length - 1].time - sorted[0].time) / 1000)) : 0;

  return {
    sourceLabel: 'EXCHANGE: Binance aggTrades & depth (live window only)',
    historicalFootprintAvailable: false,
    tradeWindowCount: sorted.length,
    tradeWindowDurationSec: durationSec,
    buyVolume,
    sellVolume,
    delta,
    deltaPct,
    cvdSeries,
    cvdTrend,
    footprintLevels: rawLevels,
    stackedImbalances,
    largeTrades,
    largeTradeThresholdUsd,
    orderBookMetrics,
    absorption,
    deltaDivergence,
    aggressor: deltaPct > 8 ? 'buying' : deltaPct < -8 ? 'selling' : 'balanced',
    candleDeltaNote:
      'Candle-level taker buy/sell delta comes directly from Binance klines. Footprint buckets reflect ONLY the live fetched aggTrades window (historical tick footprint is not provided by free Binance REST).',
  };
}
