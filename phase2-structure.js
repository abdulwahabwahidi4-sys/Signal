/* AI Trading Pro V8 - Phase 2: Pure market-structure module. No DOM writes. */
(function (global) {
  'use strict';

  function num(v) {
    var n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }

  function normalize(candles) {
    if (!Array.isArray(candles)) return [];
    return candles.map(function (c) {
      if (Array.isArray(c)) {
        return { time: +c[0], open: num(c[1]), high: num(c[2]), low: num(c[3]), close: num(c[4]), volume: num(c[5]) };
      }
      return {
        time: num(c.time || c.openTime), open: num(c.open), high: num(c.high),
        low: num(c.low), close: num(c.close), volume: num(c.volume)
      };
    }).filter(function (c) {
      return [c.open, c.high, c.low, c.close].every(Number.isFinite) && c.high >= c.low;
    });
  }

  function swingPoints(candles, left, right) {
    left = left || 2;
    right = right || 2;
    var highs = [];
    var lows = [];
    for (var i = left; i < candles.length - right; i++) {
      var isHigh = true;
      var isLow = true;
      for (var j = i - left; j <= i + right; j++) {
        if (j === i) continue;
        if (candles[j].high >= candles[i].high) isHigh = false;
        if (candles[j].low <= candles[i].low) isLow = false;
      }
      if (isHigh) highs.push({ index: i, price: candles[i].high, time: candles[i].time });
      if (isLow) lows.push({ index: i, price: candles[i].low, time: candles[i].time });
    }
    return { highs: highs.slice(-8), lows: lows.slice(-8) };
  }

  function detectBOS(candles, swings) {
    if (!candles.length || !swings.highs.length || !swings.lows.length) {
      return { bos: null, choch: null };
    }
    var last = candles[candles.length - 1];
    var lastHigh = swings.highs[swings.highs.length - 1];
    var lastLow = swings.lows[swings.lows.length - 1];
    var bos = null;
    if (last.close > lastHigh.price) bos = { direction: 'bullish', level: lastHigh.price, index: lastHigh.index };
    if (last.close < lastLow.price) bos = { direction: 'bearish', level: lastLow.price, index: lastLow.index };

    var prevHigh = swings.highs.length > 1 ? swings.highs[swings.highs.length - 2] : null;
    var prevLow = swings.lows.length > 1 ? swings.lows[swings.lows.length - 2] : null;
    var choch = null;
    if (prevHigh && prevLow) {
      if (last.close > prevHigh.price && last.close < lastHigh.price) {
        choch = { direction: 'bullish', level: prevHigh.price };
      } else if (last.close < prevLow.price && last.close > lastLow.price) {
        choch = { direction: 'bearish', level: prevLow.price };
      }
    }
    return { bos: bos, choch: choch };
  }

  function detectFVG(candles) {
    var gaps = [];
    for (var i = 2; i < candles.length; i++) {
      var a = candles[i - 2];
      var c = candles[i];
      if (c.low > a.high) {
        gaps.push({ type: 'bullish', top: c.low, bottom: a.high, index: i });
      } else if (c.high < a.low) {
        gaps.push({ type: 'bearish', top: a.low, bottom: c.high, index: i });
      }
    }
    return gaps.slice(-4);
  }

  function detectOrderBlocks(candles) {
    var blocks = [];
    var start = Math.max(3, candles.length - 60);
    for (var i = start; i < candles.length - 1; i++) {
      var c = candles[i];
      var next = candles[i + 1];
      var body = Math.abs(next.close - next.open);
      var range = Math.max(next.high - next.low, 0.0000001);
      if (body / range < 0.55) continue;
      if (c.close < c.open && next.close > next.open && next.close > c.high) {
        blocks.push({ type: 'bullish', top: Math.max(c.open, c.close), bottom: c.low, index: i });
      }
      if (c.close > c.open && next.close < next.open && next.close < c.low) {
        blocks.push({ type: 'bearish', top: c.high, bottom: Math.min(c.open, c.close), index: i });
      }
    }
    return blocks.slice(-4);
  }

  function detectEqualLevels(swings, tolerancePct) {
    var tol = tolerancePct || 0.0015;
    var eqh = [];
    var eql = [];
    for (var i = 1; i < swings.highs.length; i++) {
      var a = swings.highs[i - 1].price;
      var b = swings.highs[i].price;
      if (Math.abs(a - b) / Math.max(a, b) <= tol) eqh.push({ level: (a + b) / 2, first: a, second: b });
    }
    for (var j = 1; j < swings.lows.length; j++) {
      var c = swings.lows[j - 1].price;
      var d = swings.lows[j].price;
      if (Math.abs(c - d) / Math.max(c, d) <= tol) eql.push({ level: (c + d) / 2, first: c, second: d });
    }
    return { eqh: eqh.slice(-3), eql: eql.slice(-3) };
  }

  function detectLiquiditySweep(candles, swings) {
    if (candles.length < 3) return null;
    var last = candles[candles.length - 1];
    var prevHigh = swings.highs.length ? swings.highs[swings.highs.length - 1].price : null;
    var prevLow = swings.lows.length ? swings.lows[swings.lows.length - 1].price : null;
    if (prevHigh && last.high > prevHigh && last.close < prevHigh) {
      return { type: 'bearish', level: prevHigh, note: 'Sweep high then close back below' };
    }
    if (prevLow && last.low < prevLow && last.close > prevLow) {
      return { type: 'bullish', level: prevLow, note: 'Sweep low then close back above' };
    }
    return null;
  }

  function analyze(candlesInput) {
    var candles = normalize(candlesInput);
    if (candles.length < 30) {
      return { ok: false, reason: 'کندل کافی برای تحلیل ساختار موجود نیست.', candles: candles };
    }
    var swings = swingPoints(candles, 2, 2);
    var breakInfo = detectBOS(candles, swings);
    var equal = detectEqualLevels(swings, 0.0015);
    var result = {
      ok: true,
      candles: candles,
      swings: swings,
      bos: breakInfo.bos,
      choch: breakInfo.choch,
      fvgs: detectFVG(candles),
      orderBlocks: detectOrderBlocks(candles),
      eqh: equal.eqh,
      eql: equal.eql,
      sweep: detectLiquiditySweep(candles, swings)
    };
    result.trend = result.bos ? result.bos.direction : (result.choch ? result.choch.direction : 'neutral');
    return result;
  }

  global.AITPPhase2 = Object.freeze({ version: '2.4.0', analyze: analyze, normalize: normalize });
})(window);
