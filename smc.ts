import type { Candle, SMCAnalysis, SMCZone, StructureEvent, SwingPoint } from './types.ts';
import { calcATR } from './indicators.ts';

function detectSwings(candles: Candle[], left = 3, right = 3): SwingPoint[] {
  const raw: SwingPoint[] = [];
  for (let i = left; i < candles.length - right; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      if (candles[j].high >= candles[i].high) isHigh = false;
      if (candles[j].low <= candles[i].low) isLow = false;
    }
    if (isHigh) {
      raw.push({ index: i, time: candles[i].time, price: candles[i].high, type: 'high', label: 'H' });
    }
    if (isLow) {
      raw.push({ index: i, time: candles[i].time, price: candles[i].low, type: 'low', label: 'L' });
    }
  }

  let lastHigh: number | null = null;
  let lastLow: number | null = null;
  for (const s of raw) {
    if (s.type === 'high') {
      if (lastHigh === null) s.label = 'H';
      else s.label = s.price > lastHigh ? 'HH' : 'LH';
      lastHigh = s.price;
    } else {
      if (lastLow === null) s.label = 'L';
      else s.label = s.price > lastLow ? 'HL' : 'LL';
      lastLow = s.price;
    }
  }
  return raw;
}

export function analyzeSMC(
  candles: Candle[],
  timeframe: string,
  dailyCandles?: Candle[],
  weeklyCandles?: Candle[],
): SMCAnalysis {
  if (candles.length < 30) {
    return {
      timeframe,
      trend: 'neutral',
      swings: [],
      events: [],
      zones: [],
      premiumDiscount: null,
      liquidity: {
        bsl: [],
        ssl: [],
        internalHigh: null,
        internalLow: null,
        externalHigh: null,
        externalLow: null,
        dailyHigh: null,
        dailyLow: null,
        weeklyHigh: null,
        weeklyLow: null,
      },
      summary: {
        lastBos: null,
        lastChoch: null,
        lastMss: null,
        activeBullOB: 0,
        activeBearOB: 0,
        activeFVG: 0,
        activeIFVG: 0,
        breakers: 0,
        mitigations: 0,
        sweeps: 0,
      },
    };
  }

  const atr = calcATR(candles, 14);
  const swings = detectSwings(candles, 3, 3);
  const events: StructureEvent[] = [];
  const zones: SMCZone[] = [];

  // Track market structure sequentially for BOS / CHoCH / MSS
  let trend: 'bullish' | 'bearish' | 'neutral' = 'neutral';
  let activeHigh: SwingPoint | null = null;
  let activeLow: SwingPoint | null = null;
  let highBroken = false;
  let lowBroken = false;
  let swingPtr = 0;

  for (let i = 10; i < candles.length; i++) {
    while (swingPtr < swings.length && swings[swingPtr].index < i - 1) {
      const s = swings[swingPtr];
      if (s.type === 'high') {
        activeHigh = s;
        highBroken = false;
      } else {
        activeLow = s;
        lowBroken = false;
      }
      swingPtr++;
    }

    const c = candles[i];
    const curAtr = atr[i] || (c.high - c.low) || 1;
    const body = Math.abs(c.close - c.open);

    // Displacement detection
    if (body > curAtr * 1.65 && i > candles.length - 40) {
      const dir = c.close > c.open ? 'bullish' : 'bearish';
      events.push({
        type: 'DISPLACEMENT',
        direction: dir,
        timeframe,
        price: c.close,
        rangeLow: c.low,
        rangeHigh: c.high,
        time: c.time,
        index: i,
        status: c.isClosed ? 'CONFIRMED' : 'FORMING',
        detail: `${dir === 'bullish' ? 'Bullish' : 'Bearish'} displacement (${(body / curAtr).toFixed(2)}× ATR)`,
      });
    }

    // Break above active swing high
    if (activeHigh && !highBroken) {
      if (c.close > activeHigh.price) {
        highBroken = true;
        const isReversal = trend === 'bearish';
        const isDisplacement = body > curAtr * 1.3;
        const type: StructureEvent['type'] = isReversal
          ? isDisplacement ? 'MSS' : 'CHoCH'
          : 'BOS';
        events.push({
          type,
          direction: 'bullish',
          timeframe,
          price: activeHigh.price,
          rangeLow: activeLow?.price ?? c.low,
          rangeHigh: c.high,
          time: c.time,
          index: i,
          status: c.isClosed ? 'CONFIRMED' : 'FORMING',
          detail: `Close above ${activeHigh.label} (${activeHigh.price.toFixed(4)})`,
        });
        trend = 'bullish';

        // Bullish Order Block: last down candle before displacement impulse
        for (let k = i - 1; k >= Math.max(0, i - 6); k--) {
          if (candles[k].close < candles[k].open) {
            zones.push({
              id: `ob-bull-${k}`,
              type: 'OB',
              direction: 'bullish',
              timeframe,
              low: candles[k].low,
              high: candles[k].high,
              time: candles[k].time,
              index: k,
              status: 'ACTIVE',
              detail: `Bullish OB prior to ${type}`,
            });
            break;
          }
        }
      } else if (c.high > activeHigh.price && c.close < activeHigh.price) {
        // Liquidity sweep above swing high
        events.push({
          type: 'SWEEP',
          direction: 'bearish',
          timeframe,
          price: activeHigh.price,
          rangeLow: c.close,
          rangeHigh: c.high,
          time: c.time,
          index: i,
          status: c.isClosed ? 'CONFIRMED' : 'FORMING',
          detail: `Buy-side liquidity sweep above ${activeHigh.price.toFixed(4)}`,
        });
        highBroken = true;
      }
    }

    // Break below active swing low
    if (activeLow && !lowBroken) {
      if (c.close < activeLow.price) {
        lowBroken = true;
        const isReversal = trend === 'bullish';
        const isDisplacement = body > curAtr * 1.3;
        const type: StructureEvent['type'] = isReversal
          ? isDisplacement ? 'MSS' : 'CHoCH'
          : 'BOS';
        events.push({
          type,
          direction: 'bearish',
          timeframe,
          price: activeLow.price,
          rangeLow: c.low,
          rangeHigh: activeHigh?.price ?? c.high,
          time: c.time,
          index: i,
          status: c.isClosed ? 'CONFIRMED' : 'FORMING',
          detail: `Close below ${activeLow.label} (${activeLow.price.toFixed(4)})`,
        });
        trend = 'bearish';

        // Bearish Order Block: last up candle before downward impulse
        for (let k = i - 1; k >= Math.max(0, i - 6); k--) {
          if (candles[k].close > candles[k].open) {
            zones.push({
              id: `ob-bear-${k}`,
              type: 'OB',
              direction: 'bearish',
              timeframe,
              low: candles[k].low,
              high: candles[k].high,
              time: candles[k].time,
              index: k,
              status: 'ACTIVE',
              detail: `Bearish OB prior to ${type}`,
            });
            break;
          }
        }
      } else if (c.low < activeLow.price && c.close > activeLow.price) {
        events.push({
          type: 'SWEEP',
          direction: 'bullish',
          timeframe,
          price: activeLow.price,
          rangeLow: c.low,
          rangeHigh: c.close,
          time: c.time,
          index: i,
          status: c.isClosed ? 'CONFIRMED' : 'FORMING',
          detail: `Sell-side liquidity sweep below ${activeLow.price.toFixed(4)}`,
        });
        lowBroken = true;
      }
    }
  }

  // Evaluate OB mitigation -> classify Breaker / Mitigation blocks
  for (const z of [...zones]) {
    if (z.type !== 'OB') continue;
    let touched = false;
    let invalidated = false;
    let invIdx = -1;
    for (let i = z.index + 2; i < candles.length; i++) {
      const c = candles[i];
      if (z.direction === 'bullish') {
        if (c.low <= z.high && c.low >= z.low) touched = true;
        if (c.close < z.low) {
          invalidated = true;
          invIdx = i;
          break;
        }
      } else {
        if (c.high >= z.low && c.high <= z.high) touched = true;
        if (c.close > z.high) {
          invalidated = true;
          invIdx = i;
          break;
        }
      }
    }
    if (invalidated && invIdx >= 0) {
      z.status = 'MITIGATED';
      // Determine Breaker (if OB broke structure earlier) vs Mitigation block
      const isBreaker = events.some(
        (e) =>
          (e.type === 'BOS' || e.type === 'MSS') &&
          e.index > z.index &&
          e.index < invIdx &&
          e.direction === z.direction,
      );
      zones.push({
        id: `${isBreaker ? 'brk' : 'mit'}-${z.index}`,
        type: isBreaker ? 'BREAKER' : 'MITIGATION',
        direction: z.direction === 'bullish' ? 'bearish' : 'bullish',
        timeframe,
        low: z.low,
        high: z.high,
        time: candles[invIdx].time,
        index: invIdx,
        status: 'ACTIVE',
        detail: isBreaker
          ? `Failed ${z.direction} OB flipped into ${z.direction === 'bullish' ? 'bearish' : 'bullish'} Breaker`
          : `Failed ${z.direction} OB acting as Mitigation Block`,
      });
    } else if (touched) {
      z.status = 'TESTED';
    }
  }

  // Fair Value Gaps (FVG) and Inverse FVG (IFVG)
  for (let i = 2; i < candles.length; i++) {
    const a = candles[i - 2];
    const c = candles[i];
    const curAtr = atr[i] || (c.high - c.low) || 1;

    if (c.low > a.high && c.low - a.high > curAtr * 0.15) {
      const low = a.high;
      const high = c.low;
      let status: SMCZone['status'] = 'ACTIVE';
      let flippedIdx = -1;
      for (let k = i + 1; k < candles.length; k++) {
        if (candles[k].low <= high && candles[k].low >= low) status = 'TESTED';
        if (candles[k].close < low) {
          status = 'MITIGATED';
          flippedIdx = k;
          break;
        }
      }
      zones.push({
        id: `fvg-bull-${i}`,
        type: 'FVG',
        direction: 'bullish',
        timeframe,
        low,
        high,
        time: c.time,
        index: i,
        status,
        detail: 'Bullish 3-candle Fair Value Gap',
      });
      if (flippedIdx >= 0) {
        zones.push({
          id: `ifvg-bear-${flippedIdx}`,
          type: 'IFVG',
          direction: 'bearish',
          timeframe,
          low,
          high,
          time: candles[flippedIdx].time,
          index: flippedIdx,
          status: 'ACTIVE',
          detail: 'Inverse FVG (bearish flip after close below bullish gap)',
        });
      }
    } else if (a.low > c.high && a.low - c.high > curAtr * 0.15) {
      const low = c.high;
      const high = a.low;
      let status: SMCZone['status'] = 'ACTIVE';
      let flippedIdx = -1;
      for (let k = i + 1; k < candles.length; k++) {
        if (candles[k].high >= low && candles[k].high <= high) status = 'TESTED';
        if (candles[k].close > high) {
          status = 'MITIGATED';
          flippedIdx = k;
          break;
        }
      }
      zones.push({
        id: `fvg-bear-${i}`,
        type: 'FVG',
        direction: 'bearish',
        timeframe,
        low,
        high,
        time: c.time,
        index: i,
        status,
        detail: 'Bearish 3-candle Fair Value Gap',
      });
      if (flippedIdx >= 0) {
        zones.push({
          id: `ifvg-bull-${flippedIdx}`,
          type: 'IFVG',
          direction: 'bullish',
          timeframe,
          low,
          high,
          time: candles[flippedIdx].time,
          index: flippedIdx,
          status: 'ACTIVE',
          detail: 'Inverse FVG (bullish flip after close above bearish gap)',
        });
      }
    }
  }

  // Equal Highs (EQH) and Equal Lows (EQL)
  const highs = swings.filter((s) => s.type === 'high');
  const lows = swings.filter((s) => s.type === 'low');
  const eqTol = 0.0025;

  for (let i = 0; i < highs.length; i++) {
    for (let j = i + 1; j < Math.min(highs.length, i + 5); j++) {
      const diff = Math.abs(highs[i].price - highs[j].price) / highs[i].price;
      if (diff <= eqTol) {
        zones.push({
          id: `eqh-${i}-${j}`,
          type: 'EQH',
          direction: 'bearish',
          timeframe,
          low: Math.min(highs[i].price, highs[j].price),
          high: Math.max(highs[i].price, highs[j].price),
          time: highs[j].time,
          index: highs[j].index,
          status: 'ACTIVE',
          detail: 'Equal Highs — Buy-side liquidity resting above',
        });
        break;
      }
    }
  }

  for (let i = 0; i < lows.length; i++) {
    for (let j = i + 1; j < Math.min(lows.length, i + 5); j++) {
      const diff = Math.abs(lows[i].price - lows[j].price) / lows[i].price;
      if (diff <= eqTol) {
        zones.push({
          id: `eql-${i}-${j}`,
          type: 'EQL',
          direction: 'bullish',
          timeframe,
          low: Math.min(lows[i].price, lows[j].price),
          high: Math.max(lows[i].price, lows[j].price),
          time: lows[j].time,
          index: lows[j].index,
          status: 'ACTIVE',
          detail: 'Equal Lows — Sell-side liquidity resting below',
        });
        break;
      }
    }
  }

  // Inducement (IDM): internal minor swing before the most recent BOS/trend leg
  if (swings.length >= 4) {
    const recent = swings.slice(-4);
    const idmCandidate = trend === 'bullish'
      ? [...recent].reverse().find((s) => s.type === 'low')
      : [...recent].reverse().find((s) => s.type === 'high');
    if (idmCandidate) {
      events.push({
        type: 'IDM',
        direction: trend === 'bullish' ? 'bullish' : 'bearish',
        timeframe,
        price: idmCandidate.price,
        rangeLow: idmCandidate.price,
        rangeHigh: idmCandidate.price,
        time: idmCandidate.time,
        index: idmCandidate.index,
        status: 'FORMING',
        detail: `Nearest internal inducement (${idmCandidate.label})`,
      });
    }
  }

  // Premium & Discount dealing range (last 80 candles)
  const lookback = candles.slice(-80);
  const rangeHigh = Math.max(...lookback.map((c) => c.high));
  const rangeLow = Math.min(...lookback.map((c) => c.low));
  const equilibrium = (rangeHigh + rangeLow) / 2;
  const lastPrice = candles[candles.length - 1].close;
  const positionPct = rangeHigh > rangeLow ? ((lastPrice - rangeLow) / (rangeHigh - rangeLow)) * 100 : 50;
  const pdZone = positionPct > 55 ? 'PREMIUM' : positionPct < 45 ? 'DISCOUNT' : 'EQUILIBRIUM';

  // Liquidity levels (Internal vs External + PDH/PDL + PWH/PWL)
  const last25 = candles.slice(-25);
  const internalHigh = Math.max(...last25.map((c) => c.high));
  const internalLow = Math.min(...last25.map((c) => c.low));
  const bsl = [...new Set(highs.filter((h) => h.price > lastPrice).map((h) => h.price))]
    .sort((a, b) => a - b)
    .slice(0, 4);
  const ssl = [...new Set(lows.filter((l) => l.price < lastPrice).map((l) => l.price))]
    .sort((a, b) => b - a)
    .slice(0, 4);

  const prevDay = dailyCandles && dailyCandles.length >= 2 ? dailyCandles[dailyCandles.length - 2] : null;
  const prevWeek = weeklyCandles && weeklyCandles.length >= 2 ? weeklyCandles[weeklyCandles.length - 2] : null;

  // Keep most recent relevant zones to keep chart readable
  const trimmedZones = zones.slice(-40);
  const trimmedEvents = events.slice(-30);

  const findLast = (t: StructureEvent['type']) =>
    [...events].reverse().find((e) => e.type === t) || null;

  return {
    timeframe,
    trend,
    swings: swings.slice(-24),
    events: trimmedEvents,
    zones: trimmedZones,
    premiumDiscount: {
      rangeHigh,
      rangeLow,
      equilibrium,
      positionPct,
      zone: pdZone,
    },
    liquidity: {
      bsl,
      ssl,
      internalHigh,
      internalLow,
      externalHigh: rangeHigh,
      externalLow: rangeLow,
      dailyHigh: prevDay ? prevDay.high : null,
      dailyLow: prevDay ? prevDay.low : null,
      weeklyHigh: prevWeek ? prevWeek.high : null,
      weeklyLow: prevWeek ? prevWeek.low : null,
    },
    summary: {
      lastBos: findLast('BOS'),
      lastChoch: findLast('CHoCH'),
      lastMss: findLast('MSS'),
      activeBullOB: zones.filter((z) => z.type === 'OB' && z.direction === 'bullish' && z.status !== 'MITIGATED').length,
      activeBearOB: zones.filter((z) => z.type === 'OB' && z.direction === 'bearish' && z.status !== 'MITIGATED').length,
      activeFVG: zones.filter((z) => z.type === 'FVG' && z.status !== 'MITIGATED').length,
      activeIFVG: zones.filter((z) => z.type === 'IFVG' && z.status !== 'MITIGATED').length,
      breakers: zones.filter((z) => z.type === 'BREAKER').length,
      mitigations: zones.filter((z) => z.type === 'MITIGATION').length,
      sweeps: events.filter((e) => e.type === 'SWEEP').length,
    },
  };
}
