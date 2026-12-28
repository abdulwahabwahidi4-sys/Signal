/* AI Trading Pro V8 - Phase 3: indicators, volume profile and risk planning. */
(function (global) {
  'use strict';

  function finite(n) { return Number.isFinite(Number(n)); }

  function ema(values, period) {
    if (!Array.isArray(values) || values.length < period) return NaN;
    var k = 2 / (period + 1);
    var out = values[0];
    for (var i = 1; i < values.length; i++) out = values[i] * k + out * (1 - k);
    return out;
  }

  function emaSeries(values, period) {
    if (!Array.isArray(values) || values.length < period) return [];
    var k = 2 / (period + 1);
    var out = [];
    var prev = values.slice(0, period).reduce(function (a, b) { return a + b; }, 0) / period;
    out[period - 1] = prev;
    for (var i = period; i < values.length; i++) {
      prev = values[i] * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  }

  function rsi(values, period) {
    period = period || 14;
    if (!Array.isArray(values) || values.length <= period) return NaN;
    var gain = 0;
    var loss = 0;
    for (var i = 1; i <= period; i++) {
      var diff = values[i] - values[i - 1];
      if (diff >= 0) gain += diff; else loss -= diff;
    }
    var avgGain = gain / period;
    var avgLoss = loss / period;
    for (var j = period + 1; j < values.length; j++) {
      var d = values[j] - values[j - 1];
      avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
      avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
    }
    if (avgLoss === 0) return 100;
    var rs = avgGain / avgLoss;
    return 100 - 100 / (1 + rs);
  }

  function atr(candles, period) {
    period = period || 14;
    if (!Array.isArray(candles) || candles.length <= period) return NaN;
    var trs = [];
    for (var i = 1; i < candles.length; i++) {
      var c = candles[i];
      var p = candles[i - 1];
      trs.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
    }
    var sum = trs.slice(0, period).reduce(function (a, b) { return a + b; }, 0);
    var value = sum / period;
    for (var j = period; j < trs.length; j++) value = (value * (period - 1) + trs[j]) / period;
    return value;
  }

  function indicators(candles) {
    var closes = candles.map(function (c) { return c.close; });
    var last = closes[closes.length - 1];
    var e20 = emaSeries(closes, 20);
    var e50 = emaSeries(closes, 50);
    var e200 = emaSeries(closes, 200);
    return {
      close: last,
      ema20: e20.length ? e20[e20.length - 1] : NaN,
      ema50: e50.length ? e50[e50.length - 1] : NaN,
      ema200: e200.length ? e200[e200.length - 1] : NaN,
      rsi14: rsi(closes, 14),
      atr14: atr(candles, 14)
    };
  }

  function volumeProfile(candles, binCount) {
    binCount = binCount || 24;
    var rows = candles.slice(-160).filter(function (c) {
      return finite(c.high) && finite(c.low) && finite(c.volume) && c.volume > 0;
    });
    if (rows.length < 10) return { ok: false, reason: 'داده کافی برای پروفایل حجم موجود نیست.' };
    var min = Math.min.apply(null, rows.map(function (c) { return c.low; }));
    var max = Math.max.apply(null, rows.map(function (c) { return c.high; }));
    if (!(max > min)) return { ok: false, reason: 'دامنه قیمت نامعتبر است.' };
    var step = (max - min) / binCount;
    var bins = new Array(binCount).fill(0);
    rows.forEach(function (c) {
      var typical = (c.high + c.low + c.close) / 3;
      var idx = Math.min(binCount - 1, Math.max(0, Math.floor((typical - min) / step)));
      bins[idx] += c.volume;
    });
    var pocIndex = bins.indexOf(Math.max.apply(null, bins));
    var total = bins.reduce(function (a, b) { return a + b; }, 0);
    var selected = new Set([pocIndex]);
    var covered = bins[pocIndex];
    var left = pocIndex - 1;
    var right = pocIndex + 1;
    while (covered < total * 0.7 && (left >= 0 || right < binCount)) {
      var lv = left >= 0 ? bins[left] : -1;
      var rv = right < binCount ? bins[right] : -1;
      if (rv >= lv) { selected.add(right); covered += Math.max(rv, 0); right++; }
      else { selected.add(left); covered += Math.max(lv, 0); left--; }
    }
    var indexes = Array.from(selected);
    return {
      ok: true,
      poc: min + (pocIndex + 0.5) * step,
      vah: min + (Math.max.apply(null, indexes) + 1) * step,
      val: min + Math.min.apply(null, indexes) * step,
      totalVolume: total
    };
  }

  function roundPrice(value) {
    if (!Number.isFinite(value)) return NaN;
    if (value >= 1000) return Math.round(value * 10) / 10;
    if (value >= 1) return Math.round(value * 10000) / 10000;
    return Math.round(value * 100000000) / 100000000;
  }

  function buildRiskPlan(direction, price, atrValue, structure) {
    if (!Number.isFinite(price) || !Number.isFinite(atrValue) || atrValue <= 0) {
      return { ok: false, reason: 'ATR یا قیمت معتبر نیست؛ برنامه ریسک قابل ساخت نیست.' };
    }
    var risk = atrValue * 1.5;
    if (direction === 'LONG') {
      var longStop = price - risk;
      var longSwing = structure && structure.swings && structure.swings.lows.length
        ? structure.swings.lows[structure.swings.lows.length - 1].price : null;
      if (longSwing && longSwing < price && price - longSwing < risk * 1.8) {
        longStop = Math.min(longStop, longSwing - atrValue * 0.15);
      }
      var longRisk = price - longStop;
      return {
        ok: longRisk > 0,
        entry: roundPrice(price),
        stop: roundPrice(longStop),
        tp1: roundPrice(price + longRisk),
        tp2: roundPrice(price + longRisk * 2),
        tp3: roundPrice(price + longRisk * 3),
        riskReward: 3,
        risk: longRisk
      };
    }
    if (direction === 'SHORT') {
      var shortStop = price + risk;
      var shortSwing = structure && structure.swings && structure.swings.highs.length
        ? structure.swings.highs[structure.swings.highs.length - 1].price : null;
      if (shortSwing && shortSwing > price && shortSwing - price < risk * 1.8) {
        shortStop = Math.max(shortStop, shortSwing + atrValue * 0.15);
      }
      var shortRisk = shortStop - price;
      return {
        ok: shortRisk > 0,
        entry: roundPrice(price),
        stop: roundPrice(shortStop),
        tp1: roundPrice(price - shortRisk),
        tp2: roundPrice(price - shortRisk * 2),
        tp3: roundPrice(price - shortRisk * 3),
        riskReward: 3,
        risk: shortRisk
      };
    }
    return { ok: false, reason: 'جهت سیگنال مشخص نیست.' };
  }

  function evaluateSignal(context) {
    var htf = context.htfIndicators;
    var mtf = context.mtfIndicators;
    var ltf = context.ltfIndicators;
    var structure = context.ltfStructure;
    var htfStructure = context.htfStructure;
    var score = 0;
    var supporting = [];
    var conflicting = [];

    if (!htf || !mtf || !ltf || !structure || !structure.ok) {
      return { signal: 'WAIT', score: 0, supporting: [], conflicting: ['داده چندتایم‌فریمی کامل نیست.'], reason: 'داده معتبر کافی برای تصمیم‌گیری وجود ندارد.' };
    }

    var htfBull = htf.close > htf.ema50 && htf.ema20 > htf.ema50;
    var htfBear = htf.close < htf.ema50 && htf.ema20 < htf.ema50;
    if (htfBull) { score += 25; supporting.push('روند ۴ ساعته صعودی است (EMA20 بالای EMA50).'); }
    else if (htfBear) { score -= 25; supporting.push('روند ۴ ساعته نزولی است (EMA20 زیر EMA50).'); }
    else { conflicting.push('روند ۴ ساعته خنثی است.'); }

    var mtfBull = mtf.close > mtf.ema50 && mtf.ema20 > mtf.ema50;
    var mtfBear = mtf.close < mtf.ema50 && mtf.ema20 < mtf.ema50;
    if (mtfBull) { score += 20; supporting.push('ساختار میان‌مدت ۱ ساعته صعودی است.'); }
    else if (mtfBear) { score -= 20; supporting.push('ساختار میان‌مدت ۱ ساعته نزولی است.'); }
    else { conflicting.push('روند ۱ ساعته جهت روشنی ندارد.'); }

    if (ltf.close > ltf.ema20) { score += 10; supporting.push('قیمت بالای EMA20 در تایم ۱۵ دقیقه است.'); }
    else { score -= 10; conflicting.push('قیمت زیر EMA20 در تایم ۱۵ دقیقه است.'); }

    if (structure.bos) {
      if (structure.bos.direction === 'bullish') { score += 12; supporting.push('BOS صعودی در ساختار ۱۵ دقیقه ثبت شده است.'); }
      else { score -= 12; supporting.push('BOS نزولی در ساختار ۱۵ دقیقه ثبت شده است.'); }
    }
    if (structure.choch) {
      if (structure.choch.direction === 'bullish') { score += 6; supporting.push('CHoCH صعودی نشانه تغییر رفتار خریداران است.'); }
      else { score -= 6; supporting.push('CHoCH نزولی نشانه تغییر رفتار فروشندگان است.'); }
    }
    if (structure.sweep) {
      if (structure.sweep.type === 'bullish') { score += 5; supporting.push('جاروی نقدینگی پایین و بازگشت قیمت دیده شد.'); }
      else { score -= 5; supporting.push('جاروی نقدینگی بالا و بازگشت قیمت دیده شد.'); }
    }
    if (htfStructure && htfStructure.trend && htfStructure.trend !== 'neutral') {
      if (htfStructure.trend === 'bullish') score += 5;
      if (htfStructure.trend === 'bearish') score -= 5;
    }

    if (ltf.rsi14 >= 50 && ltf.rsi14 <= 68) { score += 8; supporting.push('RSI در محدوده سالم مومنتوم صعودی است.'); }
    else if (ltf.rsi14 >= 32 && ltf.rsi14 <= 50) { score -= 8; supporting.push('RSI در محدوده سالم مومنتوم نزولی است.'); }
    if (ltf.rsi14 > 74) { score -= 10; conflicting.push('RSI بالای ۷۴ است؛ ورود دیرهنگام ریسک دارد.'); }
    if (ltf.rsi14 < 26) { score += 10; conflicting.push('RSI زیر ۲۶ است؛ فروش دیرهنگام ریسک دارد.'); }

    var bullSetup = htfBull && mtfBull && ltf.close > ltf.ema20 && ltf.rsi14 >= 48 && ltf.rsi14 <= 72;
    var bearSetup = htfBear && mtfBear && ltf.close < ltf.ema20 && ltf.rsi14 >= 28 && ltf.rsi14 <= 52;
    var signal = 'WAIT';
    var reason = '';

    if (score >= 45 && bullSetup) {
      signal = 'LONG';
      reason = 'هم‌راستایی روند ۴ ساعته و ۱ ساعته، تأیید مومنتوم ۱۵ دقیقه و ساختار صعودی، شرایط یک ستاپ محافظه‌کارانه لانگ را فراهم کرده است.';
    } else if (score <= -45 && bearSetup) {
      signal = 'SHORT';
      reason = 'هم‌راستایی روند نزولی در تایم‌فریم‌های بالاتر، تأیید مومنتوم و ساختار نزولی، شرایط یک ستاپ محافظه‌کارانه شورت را فراهم کرده است.';
    } else {
      reason = 'فیلترهای محافظه‌کارانه هم‌راستایی کافی را تأیید نکردند. تا روشن‌شدن جهت، تصمیم WAIT است.';
      if (!htfBull && !htfBear) conflicting.push('۴ ساعت بدون روند تأییدشده است.');
      if (!mtfBull && !mtfBear) conflicting.push('۱ ساعت بدون روند تأییدشده است.');
      if (score > 0 && score < 45) conflicting.push('امتیاز مثبت هست اما به آستانه ورود نرسیده است.');
      if (score < 0 && score > -45) conflicting.push('امتیاز منفی هست اما به آستانه ورود نرسیده است.');
      if (score >= 45 && !bullSetup) {
        if (ltf.rsi14 > 72) conflicting.push('امتیاز صعودی کافی است اما RSI 15 دقیقه ' + ltf.rsi14.toFixed(1) + ' (بالای ۷۲) است؛ ورود دیرهنگام رد شد.');
        else if (ltf.rsi14 < 48) conflicting.push('امتیاز صعودی کافی است اما RSI 15 دقیقه ' + ltf.rsi14.toFixed(1) + ' زیر ۴۸ است.');
        if (!htfBull) conflicting.push('تأیید روند صعودی ۴ ساعته کامل نیست.');
        if (!mtfBull) conflicting.push('تأیید روند صعودی ۱ ساعته کامل نیست.');
        if (!(ltf.close > ltf.ema20)) conflicting.push('قیمت ۱۵ دقیقه زیر EMA20 است.');
      }
      if (score <= -45 && !bearSetup) {
        if (ltf.rsi14 < 28) conflicting.push('امتیاز نزولی کافی است اما RSI 15 دقیقه ' + ltf.rsi14.toFixed(1) + ' (زیر ۲۸) است؛ ورود دیرهنگام رد شد.');
        else if (ltf.rsi14 > 52) conflicting.push('امتیاز نزولی کافی است اما RSI 15 دقیقه ' + ltf.rsi14.toFixed(1) + ' بالای ۵۲ است.');
        if (!htfBear) conflicting.push('تأیید روند نزولی ۴ ساعته کامل نیست.');
        if (!mtfBear) conflicting.push('تأیید روند نزولی ۱ ساعته کامل نیست.');
        if (!(ltf.close < ltf.ema20)) conflicting.push('قیمت ۱۵ دقیقه بالای EMA20 است.');
      }
    }

    return {
      signal: signal,
      score: Math.max(-100, Math.min(100, Math.round(score))),
      supporting: supporting,
      conflicting: conflicting,
      reason: reason,
      calibratedScore: signal === 'WAIT' ? null : Math.min(85, Math.max(50, Math.round(50 + Math.abs(score) * 0.35)))
    };
  }


  function median(arr) {
    var a = arr.filter(finite).slice().sort(function (x, y) { return x - y; });
    if (!a.length) return NaN;
    var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  function regime(candles, ind) {
    if (!Array.isArray(candles) || candles.length < 80 || !ind || !finite(ind.atr14) || ind.atr14 <= 0) {
      return { id: 'unknown', label: 'نامشخص', volRatio: NaN, spread: NaN };
    }
    var atrs = [];
    for (var end = candles.length - 60; end <= candles.length; end++) {
      var slice = candles.slice(0, end);
      var v = atr(slice, 14);
      if (finite(v)) atrs.push(v);
    }
    var med = median(atrs);
    var volRatio = finite(med) && med > 0 ? ind.atr14 / med : NaN;
    var spread = Math.abs(ind.ema20 - ind.ema50) / ind.atr14;
    var id = 'range';
    var label = 'رنج / بدون روند';
    if (finite(volRatio) && volRatio > 1.8) { id = 'volatile'; label = 'پرنوسان'; }
    else if (spread > 1 && ind.close > ind.ema50 && ind.ema20 > ind.ema50) { id = 'trend_up'; label = 'روند صعودی'; }
    else if (spread > 1 && ind.close < ind.ema50 && ind.ema20 < ind.ema50) { id = 'trend_down'; label = 'روند نزولی'; }
    return { id: id, label: label, volRatio: volRatio, spread: spread };
  }

  function positionSize(balance, riskPct, entry, stop, maxLev) {
    var out = { ok: false, warnings: [] };
    if (![balance, riskPct, entry, stop, maxLev].every(finite) || balance <= 0 || riskPct <= 0 || maxLev < 1) {
      out.reason = 'تنظیمات ریسک نامعتبر است.';
      return out;
    }
    var dist = Math.abs(entry - stop);
    if (!(dist > 0)) { out.reason = 'فاصله حد ضرر نامعتبر است.'; return out; }
    var riskAmount = balance * riskPct / 100;
    var qty = riskAmount / dist;
    var notional = qty * entry;
    var capped = false;
    if (notional > balance * maxLev) {
      notional = balance * maxLev;
      qty = notional / entry;
      riskAmount = qty * dist;
      capped = true;
      out.warnings.push('حجم پوزیشن به سقف اهرم تنظیم‌شده محدود شد؛ ریسک واقعی کمتر از ریسک هدف است.');
    }
    var leverage = Math.max(1, Math.ceil(notional / balance));
    var stopPct = dist / entry;
    if (stopPct * leverage > 0.5) out.warnings.push('فاصله حد ضرر نسبت به اهرم زیاد است؛ خطر لیکوئید شدن پیش از حد ضرر وجود دارد.');
    if (riskPct > 2) out.warnings.push('ریسک بیش از ۲٪ برای معامله‌گر محافظه‌کار توصیه نمی‌شود.');
    out.ok = true;
    out.qty = qty;
    out.notional = notional;
    out.riskAmount = riskAmount;
    out.riskPctActual = riskAmount / balance * 100;
    out.leverage = leverage;
    out.capped = capped;
    out.stopPct = stopPct * 100;
    return out;
  }

  global.AITPPhase3 = Object.freeze({
    version: '3.5.0',
    regime: regime,
    positionSize: positionSize,
    indicators: indicators,
    volumeProfile: volumeProfile,
    buildRiskPlan: buildRiskPlan,
    evaluateSignal: evaluateSignal
  });
})(window);
