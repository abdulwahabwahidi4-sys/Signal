import type { Candle, IndicatorSnapshot } from './types.ts';

function isNum(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

export function calcSMA(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function calcEMA(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function calcRSI(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function calcMACD(closes: number[], fast = 12, slow = 26, signalPeriod = 9) {
  const emaFast = calcEMA(closes, fast);
  const emaSlow = calcEMA(closes, slow);
  const macdLine: (number | null)[] = closes.map((_, i) =>
    isNum(emaFast[i]) && isNum(emaSlow[i]) ? emaFast[i]! - emaSlow[i]! : null,
  );
  const validIndices: number[] = [];
  const validVals: number[] = [];
  macdLine.forEach((v, i) => {
    if (isNum(v)) {
      validIndices.push(i);
      validVals.push(v);
    }
  });
  const sigVals = calcEMA(validVals, signalPeriod);
  const signalLine: (number | null)[] = new Array(closes.length).fill(null);
  const histogram: (number | null)[] = new Array(closes.length).fill(null);
  validIndices.forEach((origIdx, k) => {
    const s = sigVals[k];
    if (isNum(s)) {
      signalLine[origIdx] = s;
      histogram[origIdx] = (macdLine[origIdx] ?? 0) - s;
    }
  });
  return { macd: macdLine, signal: signalLine, histogram };
}

export function calcATR(candles: Candle[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;
  const trs: number[] = candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const prevClose = candles[i - 1].close;
    return Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
  });
  let sum = 0;
  for (let i = 1; i <= period; i++) sum += trs[i];
  let prev = sum / period;
  out[period] = prev;
  for (let i = period + 1; i < candles.length; i++) {
    prev = (prev * (period - 1) + trs[i]) / period;
    out[i] = prev;
  }
  return out;
}

export function calcVWAP(candles: Candle[]): (number | null)[] {
  const out: (number | null)[] = [];
  let cumTPV = 0;
  let cumVol = 0;
  let currentDay = -1;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const day = Math.floor(c.openTime / 86_400_000);
    if (day !== currentDay) {
      cumTPV = 0;
      cumVol = 0;
      currentDay = day;
    }
    const tp = (c.high + c.low + c.close) / 3;
    cumTPV += tp * c.volume;
    cumVol += c.volume;
    out.push(cumVol > 0 ? cumTPV / cumVol : null);
  }
  return out;
}

export function calcBollinger(closes: number[], period = 20, mult = 2) {
  const middle = calcSMA(closes, period);
  const upper: (number | null)[] = new Array(closes.length).fill(null);
  const lower: (number | null)[] = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const m = middle[i];
    if (!isNum(m)) continue;
    let sumSq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = closes[j] - m;
      sumSq += diff * diff;
    }
    const sd = Math.sqrt(sumSq / period);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { upper, middle, lower };
}

export function calcADX(candles: Candle[], period = 14) {
  const n = candles.length;
  const adx: (number | null)[] = new Array(n).fill(null);
  const plusDi: (number | null)[] = new Array(n).fill(null);
  const minusDi: (number | null)[] = new Array(n).fill(null);
  if (n < period * 2 + 1) return { adx, plusDi, minusDi };

  const tr: number[] = [0];
  const pdm: number[] = [0];
  const ndm: number[] = [0];

  for (let i = 1; i < n; i++) {
    const up = candles[i].high - candles[i - 1].high;
    const dn = candles[i - 1].low - candles[i].low;
    pdm.push(up > dn && up > 0 ? up : 0);
    ndm.push(dn > up && dn > 0 ? dn : 0);
    tr.push(
      Math.max(
        candles[i].high - candles[i].low,
        Math.abs(candles[i].high - candles[i - 1].close),
        Math.abs(candles[i].low - candles[i - 1].close),
      ),
    );
  }

  let sTR = 0;
  let sP = 0;
  let sN = 0;
  for (let i = 1; i <= period; i++) {
    sTR += tr[i];
    sP += pdm[i];
    sN += ndm[i];
  }

  const dxArr: number[] = [];
  const dxIndices: number[] = [];

  for (let i = period; i < n; i++) {
    if (i > period) {
      sTR = sTR - sTR / period + tr[i];
      sP = sP - sP / period + pdm[i];
      sN = sN - sN / period + ndm[i];
    }
    const pdi = sTR > 0 ? (100 * sP) / sTR : 0;
    const ndi = sTR > 0 ? (100 * sN) / sTR : 0;
    plusDi[i] = pdi;
    minusDi[i] = ndi;
    const dx = pdi + ndi > 0 ? (100 * Math.abs(pdi - ndi)) / (pdi + ndi) : 0;
    dxArr.push(dx);
    dxIndices.push(i);
  }

  if (dxArr.length >= period) {
    let avg = 0;
    for (let i = 0; i < period; i++) avg += dxArr[i];
    avg /= period;
    adx[dxIndices[period - 1]] = avg;
    for (let i = period; i < dxArr.length; i++) {
      avg = (avg * (period - 1) + dxArr[i]) / period;
      adx[dxIndices[i]] = avg;
    }
  }
  return { adx, plusDi, minusDi };
}

export function calcStochRSI(closes: number[], rsiPeriod = 14, stochPeriod = 14, kSmooth = 3, dSmooth = 3) {
  const rsi = calcRSI(closes, rsiPeriod);
  const rawK: (number | null)[] = new Array(closes.length).fill(null);
  for (let i = stochPeriod - 1; i < closes.length; i++) {
    const window: number[] = [];
    for (let j = i - stochPeriod + 1; j <= i; j++) {
      if (isNum(rsi[j])) window.push(rsi[j]!);
    }
    if (window.length < stochPeriod) continue;
    const minR = Math.min(...window);
    const maxR = Math.max(...window);
    rawK[i] = maxR === minR ? 50 : ((rsi[i]! - minR) / (maxR - minR)) * 100;
  }

  const smoothNullable = (arr: (number | null)[], period: number): (number | null)[] => {
    const out: (number | null)[] = new Array(arr.length).fill(null);
    for (let i = period - 1; i < arr.length; i++) {
      let sum = 0;
      let cnt = 0;
      for (let j = i - period + 1; j <= i; j++) {
        if (isNum(arr[j])) {
          sum += arr[j]!;
          cnt++;
        }
      }
      if (cnt === period) out[i] = sum / period;
    }
    return out;
  };

  const k = smoothNullable(rawK, kSmooth);
  const d = smoothNullable(k, dSmooth);
  return { k, d };
}

function clusterLevels(levels: number[], tolPct = 0.004): number[] {
  if (!levels.length) return [];
  const sorted = [...levels].sort((a, b) => a - b);
  const clusters: number[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const lastCluster = clusters[clusters.length - 1];
    const avg = lastCluster.reduce((a, b) => a + b, 0) / lastCluster.length;
    if (Math.abs(sorted[i] - avg) / avg <= tolPct) {
      lastCluster.push(sorted[i]);
    } else {
      clusters.push([sorted[i]]);
    }
  }
  return clusters
    .sort((a, b) => b.length - a.length)
    .slice(0, 4)
    .map((c) => c.reduce((a, b) => a + b, 0) / c.length)
    .sort((a, b) => a - b);
}

function lastOf(arr: (number | null)[]): number | null {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (isNum(arr[i])) return arr[i]!;
  }
  return null;
}

export function analyzeIndicators(candles: Candle[]): IndicatorSnapshot {
  const closes = candles.map((c) => c.close);
  const vols = candles.map((c) => c.volume);

  const ema9 = calcEMA(closes, 9);
  const ema20 = calcEMA(closes, 20);
  const ema50 = calcEMA(closes, 50);
  const ema100 = calcEMA(closes, 100);
  const ema200 = calcEMA(closes, 200);
  const sma20 = calcSMA(closes, 20);
  const sma50 = calcSMA(closes, 50);
  const sma200 = calcSMA(closes, 200);
  const rsi14 = calcRSI(closes, 14);
  const macd = calcMACD(closes, 12, 26, 9);
  const atr14 = calcATR(candles, 14);
  const vwap = calcVWAP(candles);
  const bollinger = calcBollinger(closes, 20, 2);
  const adx14 = calcADX(candles, 14);
  const stochRsi = calcStochRSI(closes, 14, 14, 3, 3);
  const volumeMa20 = calcSMA(vols, 20);

  const latestClose = closes[closes.length - 1] || 0;
  const lastVolMa = lastOf(volumeMa20);
  const lastVol = vols[vols.length - 1] || 0;

  // Support / Resistance from swing pivots
  const pivotHighs: Array<{ idx: number; price: number }> = [];
  const pivotLows: Array<{ idx: number; price: number }> = [];
  for (let i = 3; i < candles.length - 3; i++) {
    let isH = true;
    let isL = true;
    for (let j = i - 3; j <= i + 3; j++) {
      if (j === i) continue;
      if (candles[j].high >= candles[i].high) isH = false;
      if (candles[j].low <= candles[i].low) isL = false;
    }
    if (isH) pivotHighs.push({ idx: i, price: candles[i].high });
    if (isL) pivotLows.push({ idx: i, price: candles[i].low });
  }

  const supportLevels = clusterLevels(
    pivotLows.filter((p) => p.price < latestClose).map((p) => p.price),
  );
  const resistanceLevels = clusterLevels(
    pivotHighs.filter((p) => p.price > latestClose).map((p) => p.price),
  );

  // Trendline slopes from last 2 major pivots
  let supportSlope: number | null = null;
  let resistanceSlope: number | null = null;
  if (pivotLows.length >= 2) {
    const a = pivotLows[pivotLows.length - 2];
    const b = pivotLows[pivotLows.length - 1];
    if (b.idx > a.idx) supportSlope = (b.price - a.price) / (b.idx - a.idx);
  }
  if (pivotHighs.length >= 2) {
    const a = pivotHighs[pivotHighs.length - 2];
    const b = pivotHighs[pivotHighs.length - 1];
    if (b.idx > a.idx) resistanceSlope = (b.price - a.price) / (b.idx - a.idx);
  }
  const direction: 'ascending' | 'descending' | 'flat' =
    supportSlope !== null && resistanceSlope !== null && supportSlope > 0 && resistanceSlope > 0
      ? 'ascending'
      : supportSlope !== null && resistanceSlope !== null && supportSlope < 0 && resistanceSlope < 0
        ? 'descending'
        : 'flat';

  // Divergences (Regular RSI & MACD)
  const divergences: IndicatorSnapshot['divergences'] = [];
  if (pivotLows.length >= 2) {
    const a = pivotLows[pivotLows.length - 2];
    const b = pivotLows[pivotLows.length - 1];
    if (b.price < a.price && isNum(rsi14[a.idx]) && isNum(rsi14[b.idx]) && rsi14[b.idx]! > rsi14[a.idx]! + 2) {
      divergences.push({
        type: 'bullish',
        indicator: 'RSI',
        index: b.idx,
        time: candles[b.idx].time,
        price: b.price,
        detail: `Price lower low (${b.price.toFixed(4)}) with RSI higher low (${rsi14[b.idx]!.toFixed(1)} > ${rsi14[a.idx]!.toFixed(1)})`,
      });
    }
    if (b.price < a.price && isNum(macd.histogram[a.idx]) && isNum(macd.histogram[b.idx]) && macd.histogram[b.idx]! > macd.histogram[a.idx]!) {
      divergences.push({
        type: 'bullish',
        indicator: 'MACD',
        index: b.idx,
        time: candles[b.idx].time,
        price: b.price,
        detail: 'Price lower low while MACD histogram forms a higher low',
      });
    }
  }
  if (pivotHighs.length >= 2) {
    const a = pivotHighs[pivotHighs.length - 2];
    const b = pivotHighs[pivotHighs.length - 1];
    if (b.price > a.price && isNum(rsi14[a.idx]) && isNum(rsi14[b.idx]) && rsi14[b.idx]! < rsi14[a.idx]! - 2) {
      divergences.push({
        type: 'bearish',
        indicator: 'RSI',
        index: b.idx,
        time: candles[b.idx].time,
        price: b.price,
        detail: `Price higher high (${b.price.toFixed(4)}) with RSI lower high (${rsi14[b.idx]!.toFixed(1)} < ${rsi14[a.idx]!.toFixed(1)})`,
      });
    }
    if (b.price > a.price && isNum(macd.histogram[a.idx]) && isNum(macd.histogram[b.idx]) && macd.histogram[b.idx]! < macd.histogram[a.idx]!) {
      divergences.push({
        type: 'bearish',
        indicator: 'MACD',
        index: b.idx,
        time: candles[b.idx].time,
        price: b.price,
        detail: 'Price higher high while MACD histogram forms a lower high',
      });
    }
  }

  const latest = {
    ema9: lastOf(ema9),
    ema20: lastOf(ema20),
    ema50: lastOf(ema50),
    ema100: lastOf(ema100),
    ema200: lastOf(ema200),
    sma20: lastOf(sma20),
    sma50: lastOf(sma50),
    sma200: lastOf(sma200),
    rsi14: lastOf(rsi14),
    macd: lastOf(macd.macd),
    macdSignal: lastOf(macd.signal),
    macdHist: lastOf(macd.histogram),
    atr14: lastOf(atr14),
    vwap: lastOf(vwap),
    bbUpper: lastOf(bollinger.upper),
    bbMiddle: lastOf(bollinger.middle),
    bbLower: lastOf(bollinger.lower),
    adx14: lastOf(adx14.adx),
    plusDi: lastOf(adx14.plusDi),
    minusDi: lastOf(adx14.minusDi),
    stochK: lastOf(stochRsi.k),
    stochD: lastOf(stochRsi.d),
    volumeRatio: lastVolMa && lastVolMa > 0 ? lastVol / lastVolMa : null,
  };

  // Multi-indicator bias score (-100 to +100)
  let biasScore = 0;
  if (isNum(latest.ema20) && isNum(latest.ema50)) biasScore += latest.ema20 > latest.ema50 ? 20 : -20;
  if (isNum(latest.ema50) && isNum(latest.ema200)) biasScore += latest.ema50 > latest.ema200 ? 15 : -15;
  if (isNum(latest.vwap) && latestClose > 0) biasScore += latestClose > latest.vwap ? 10 : -10;
  if (isNum(latest.rsi14)) {
    if (latest.rsi14 > 55 && latest.rsi14 < 75) biasScore += 15;
    else if (latest.rsi14 < 45 && latest.rsi14 > 25) biasScore -= 15;
  }
  if (isNum(latest.macdHist)) biasScore += latest.macdHist > 0 ? 15 : -15;
  if (isNum(latest.plusDi) && isNum(latest.minusDi) && isNum(latest.adx14) && latest.adx14 > 18) {
    biasScore += latest.plusDi > latest.minusDi ? 15 : -15;
  }
  biasScore = Math.max(-100, Math.min(100, biasScore));
  const bias: 'bullish' | 'bearish' | 'neutral' =
    biasScore >= 20 ? 'bullish' : biasScore <= -20 ? 'bearish' : 'neutral';

  return {
    ema9,
    ema20,
    ema50,
    ema100,
    ema200,
    sma20,
    sma50,
    sma200,
    rsi14,
    macd,
    atr14,
    vwap,
    bollinger,
    adx14,
    stochRsi,
    volumeMa20,
    latest,
    supportLevels,
    resistanceLevels,
    trendlines: { supportSlope, resistanceSlope, direction },
    divergences,
    bias,
    biasScore,
  };
}
