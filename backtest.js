/* AI Trading Pro V8 - Historical backtest engine.
   Uses the SAME decision function as the live button (AITradingPro.buildAnalysis).
   Results describe past simulated trades only; they are not live performance. */
(function (global) {
  'use strict';

  var DEFAULTS = {
    takerFee: 0.0005, makerFee: 0.0002, slippage: 0.0002,
    maxBars: 96, step: 4, minD1: 60, minH4: 120, minH1: 120, minM15: 120
  };

  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function yieldUi() { return new Promise(function (r) { setTimeout(r, 0); }); }

  function lastClosedIdx(arr, t) {
    var lo = 0, hi = arr.length - 1, ans = -1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (arr[mid].closeTime <= t) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    return ans;
  }
  function sliceTo(arr, t, n) {
    var k = lastClosedIdx(arr, t);
    if (k < 0) return [];
    return arr.slice(Math.max(0, k - n + 1), k + 1);
  }

  var VARIANTS = [
    { id: 'baseline', label: 'پایه (قواعد فعلی)' },
    { id: 'cvd', label: '+ جهت CVD هم‌راستا' },
    { id: 'div', label: '+ بدون واگرایی CVD مخالف' },
    { id: 'pd', label: '+ بدون ورود در ناحیه نامناسب پریمیوم/دیسکانت' },
    { id: 'norange', label: '+ حذف رژیم رنج' }
  ];

  function compact(res) {
    if (!res) return null;
    return {
      signal: res.signal, score: res.score,
      plan: res.plan ? { ok: res.plan.ok, risk: res.plan.risk } : { ok: false },
      flow: res.flow && res.flow.ok ? { ok: true, cvdTrend: res.flow.cvdTrend, divergence: res.flow.divergence ? res.flow.divergence.type : null } : { ok: false },
      pd: res.pd && res.pd.ok ? { ok: true, zone: res.pd.zone } : { ok: false },
      regimeId: res.regime ? res.regime.id : null
    };
  }

  function applyFilter(id, res) {
    if (!res || (res.signal !== 'LONG' && res.signal !== 'SHORT') || id === 'baseline') return res;
    var long = res.signal === 'LONG';
    var veto = false;
    if (id === 'cvd') veto = !!(res.flow && res.flow.ok && ((long && res.flow.cvdTrend === 'falling') || (!long && res.flow.cvdTrend === 'rising')));
    else if (id === 'div') veto = !!(res.flow && res.flow.ok && ((long && res.flow.divergence === 'bearish') || (!long && res.flow.divergence === 'bullish')));
    else if (id === 'pd') veto = !!(res.pd && res.pd.ok && ((long && res.pd.zone === 'premium') || (!long && res.pd.zone === 'discount')));
    else if (id === 'norange') veto = res.regimeId === 'range';
    return veto ? Object.assign({}, res, { signal: 'WAIT' }) : res;
  }

  function verdict(base, v) {
    if (!v || !v.overall.n) return 'بدون معامله';
    if (v.overall.n < 30) return 'نمونه کم';
    var isOk = v.inSample.n > 0 && base.inSample.n > 0 && v.inSample.expectancyR > base.inSample.expectancyR;
    var oosOk = v.outOfSample.n > 0 && base.outOfSample.n > 0 && v.outOfSample.expectancyR > base.outOfSample.expectancyR;
    return isOk && oosOk ? 'بهتر از پایه در درون‌ و برون‌نمونه؛ نیازمند بازه طولانی‌تر' : 'شواهد کافی نیست';
  }

  function wilson(w, n) {
    if (!n) return [NaN, NaN];
    var z = 1.96, p = w / n, d = 1 + z * z / n, c = p + z * z / (2 * n);
    var m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
    return [(c - m) / d, (c + m) / d];
  }

  function metrics(trades) {
    var n = trades.length;
    if (!n) return { n: 0 };
    var wins = 0, gw = 0, gl = 0, sum = 0, sq = 0, cum = 0, peak = 0, dd = 0, cost = 0;
    var winR = [], lossR = [];
    trades.forEach(function (t) {
      var r = t.R;
      sum += r; sq += r * r; cost += t.costR || 0;
      if (r > 0) { wins++; gw += r; winR.push(r); } else { gl += -r; lossR.push(r); }
      cum += r; if (cum > peak) peak = cum; if (peak - cum > dd) dd = peak - cum;
    });
    var mean = sum / n;
    var sd = n > 1 ? Math.sqrt(Math.max(0, (sq - n * mean * mean) / (n - 1))) : NaN;
    var ci = wilson(wins, n);
    var avgWin = winR.length ? gw / winR.length : NaN;
    var avgLoss = lossR.length ? gl / lossR.length : NaN;
    return {
      n: n, wins: wins, winRate: wins / n, winRateLow: ci[0], winRateHigh: ci[1],
      profitFactor: gl > 0 ? gw / gl : null, expectancyR: mean,
      expectancyLow: n > 1 ? mean - 1.96 * sd / Math.sqrt(n) : NaN,
      expectancyHigh: n > 1 ? mean + 1.96 * sd / Math.sqrt(n) : NaN,
      totalR: sum, maxDrawdownR: dd, avgWinR: avgWin, avgLossR: avgLoss,
      avgRealizedRR: avgWin && avgLoss ? avgWin / avgLoss : NaN, avgCostR: cost / n,
      lowSample: n < 30
    };
  }

  function splitTrades(all) {
    var s = all.slice().sort(function (a, b) { return a.entryTime - b.entryTime; });
    var cut = Math.floor(s.length * 0.6);
    var third = Math.floor(s.length / 3);
    return {
      inSample: s.slice(0, cut), outOfSample: s.slice(cut),
      folds: s.length >= 3 ? [s.slice(0, third), s.slice(third, 2 * third), s.slice(2 * third)] : []
    };
  }

  async function simulate(symbol, data, opts, hooks) {
    var o = Object.assign({}, DEFAULTS, opts || {});
    var decide = o.decide || function (sym, d) { return global.AITradingPro.buildAnalysis(sym, d, {}); };
    var m15 = data.m15, h1 = data.h1, h4 = data.h4, d1 = data.d1;
    var funding = data.funding || [];
    var trades = [], errors = 0, decisions = 0, unfinished = 0;
    var i = 0;
    while (i < m15.length - 2) {
      var t0 = m15[i].closeTime;
      if (lastClosedIdx(d1, t0) + 1 >= o.minD1 && lastClosedIdx(h4, t0) + 1 >= o.minH4 &&
          lastClosedIdx(h1, t0) + 1 >= o.minH1 && i + 1 >= o.minM15) break;
      i++;
    }
    var i0 = i;
    while (i < m15.length - 2) {
      if (hooks && hooks.cancelled && hooks.cancelled()) throw new Error('cancelled');
      var t = m15[i].closeTime;
      var slice = { '1d': sliceTo(d1, t, 220), '4h': sliceTo(h4, t, 220), '1h': sliceTo(h1, t, 220), '15m': sliceTo(m15, t, 220) };
      var res = null;
      decisions++;
      try { res = decide(symbol, slice, t); } catch (e) { errors++; }
      if (res && (res.signal === 'LONG' || res.signal === 'SHORT') && res.plan && res.plan.ok && res.plan.risk > 0) {
        var tr = execute(symbol, res, i, m15, funding, o);
        if (tr === null) { unfinished++; }
        else { trades.push(tr.record); i = i0 + (Math.floor((tr.exitIdx - i0) / o.step)) * o.step; }
      }
      i += o.step;
      if (decisions % 20 === 0) { await yieldUi(); if (hooks && hooks.onStep) hooks.onStep(i / m15.length); }
    }
    return { symbol: symbol, trades: trades, errors: errors, decisions: decisions, unfinished: unfinished };
  }

  function execute(symbol, res, i, m15, funding, o) {
    var dir = res.signal === 'LONG' ? 1 : -1;
    var eIdx = i + 1;
    var c0 = m15[eIdx];
    var entry = c0.open * (1 + dir * o.slippage);
    var risk = res.plan.risk;
    var stop = entry - dir * risk;
    var tps = [1, 2, 3].map(function (k) { return entry + dir * risk * k; });
    var open = [true, true, true];
    var legs = [];
    var exitIdx = -1;
    function closeLeg(k, px, time, reason, maker) { open[k] = false; legs.push({ k: k, px: px, time: time, reason: reason, maker: maker }); }
    for (var j = eIdx; j < m15.length && j <= eIdx + o.maxBars; j++) {
      var c = m15[j];
      var stopHit = dir === 1 ? c.low <= stop : c.high >= stop;
      if (stopHit) {
        var spx = stop * (1 - dir * o.slippage);
        for (var k = 0; k < 3; k++) if (open[k]) closeLeg(k, spx, c.closeTime, 'SL', false);
        exitIdx = j; break;
      }
      for (var q = 0; q < 3; q++) {
        if (open[q] && (dir === 1 ? c.high >= tps[q] : c.low <= tps[q])) closeLeg(q, tps[q], c.closeTime, 'TP' + (q + 1), true);
      }
      if (!open[0] && !open[1] && !open[2]) { exitIdx = j; break; }
      if (j === eIdx + o.maxBars) {
        var tpx = c.close * (1 - dir * o.slippage);
        for (var z = 0; z < 3; z++) if (open[z]) closeLeg(z, tpx, c.closeTime, 'TIME', false);
        exitIdx = j; break;
      }
    }
    if (exitIdx < 0) return null;
    var w = 1 / 3, net = 0, fees = 0, fund = 0, lastTime = 0;
    legs.forEach(function (lg) {
      net += dir * (lg.px - entry) * w;
      fees += w * (o.takerFee * entry + (lg.maker ? o.makerFee : o.takerFee) * lg.px);
      funding.forEach(function (f) { if (f.time > c0.time && f.time <= lg.time) fund += dir * f.rate * entry * w; });
      if (lg.time > lastTime) lastTime = lg.time;
    });
    var pnl = net - fees - fund;
    return {
      exitIdx: exitIdx,
      record: {
        symbol: symbol, dir: res.signal, entryTime: c0.time, exitTime: lastTime, entry: entry, stop: stop, risk: risk,
        R: pnl / risk, costR: (fees + fund) / risk, bars: exitIdx - eIdx + 1, score: res.score,
        exits: legs.map(function (l) { return l.reason; }).join('/')
      }
    };
  }

  async function fetchRange(symbol, interval, count, hooks, endTimeStart) {
    var core = global.AITradingPro, all = [], endTime = endTimeStart || null;
    while (all.length < count) {
      if (hooks && hooks.cancelled && hooks.cancelled()) throw new Error('cancelled');
      var limit = Math.min(1500, count - all.length);
      var q = '/fapi/v1/klines?symbol=' + encodeURIComponent(symbol) + '&interval=' + interval + '&limit=' + limit + (endTime ? '&endTime=' + endTime : '');
      var rows = await core.apiFetch(q, { timeout: 20000, retries: 2 });
      if (!Array.isArray(rows) || !rows.length) break;
      all = core.parseKlines(rows).concat(all);
      endTime = Number(rows[0][0]) - 1;
      if (rows.length < limit) break;
      await delay(150);
    }
    if (all.length < Math.min(count, 150)) throw new Error('داده تاریخی کافی برای ' + symbol + ' ' + interval + ' دریافت نشد.');
    return all;
  }

  async function fetchFunding(symbol, startTime) {
    var rows = await global.AITradingPro.apiFetch('/fapi/v1/fundingRate?symbol=' + encodeURIComponent(symbol) + '&startTime=' + startTime + '&limit=1000', { timeout: 15000, retries: 1 });
    if (!Array.isArray(rows)) throw new Error('funding invalid');
    return rows.map(function (r) { return { time: Number(r.fundingTime), rate: Number(r.fundingRate) }; })
      .filter(function (r) { return Number.isFinite(r.time) && Number.isFinite(r.rate); });
  }

  async function run(params, hooks) {
    hooks = hooks || {};
    var days = Math.min(45, Math.max(7, Number(params.days) || 30));
    var opts = { takerFee: params.takerFee, makerFee: params.makerFee, slippage: params.slippage };
    Object.keys(opts).forEach(function (k) { if (!(opts[k] >= 0)) delete opts[k]; });
    var symbols = params.symbols, per = {}, all = [], notes = [];
    var off = Math.max(0, Math.min(365, Number(params.endOffsetDays) || 0));
    var endMs = Date.now() - Math.round(off * 864e5);
    var windowFrom = null, windowTo = null;
    var variantTrades = {};
    VARIANTS.forEach(function (v) { variantTrades[v.id] = []; });
    for (var s = 0; s < symbols.length; s++) {
      var sym = symbols[s];
      if (hooks.onStatus) hooks.onStatus('(' + (s + 1) + '/' + symbols.length + ') دریافت داده تاریخی ' + sym);
      var data = {};
      data.d1 = await fetchRange(sym, '1d', days + 80, hooks, endMs);
      data.h4 = await fetchRange(sym, '4h', days * 6 + 200, hooks, endMs);
      data.h1 = await fetchRange(sym, '1h', days * 24 + 260, hooks, endMs);
      data.m15 = await fetchRange(sym, '15m', days * 96 + 120, hooks, endMs);
      var fundingIncluded = true;
      try { data.funding = await fetchFunding(sym, data.m15[0].time); } catch (e) { data.funding = []; fundingIncluded = false; notes.push('هزینه Funding برای ' + sym + ' محاسبه نشد.'); }
      if (hooks.onStatus) hooks.onStatus('(' + (s + 1) + '/' + symbols.length + ') شبیه‌سازی ' + sym);
      var baseDecide = (params.simOpts && params.simOpts.decide) || function (sy, d) { return global.AITradingPro.buildAnalysis(sy, d, {}); };
      var memo = {};
      var memoDecide = function (sy, d, t) {
        if (!Object.prototype.hasOwnProperty.call(memo, t)) {
          try { memo[t] = compact(baseDecide(sy, d, t)); } catch (e) { memo[t] = { __err: e }; }
        }
        if (memo[t] && memo[t].__err) throw memo[t].__err;
        return memo[t];
      };
      var ids = params.compare ? VARIANTS.map(function (v) { return v.id; }) : ['baseline'];
      var sim = null;
      for (var vi = 0; vi < ids.length; vi++) {
        var vid = ids[vi];
        var vs = await simulate(sym, data, Object.assign({}, opts, params.simOpts || {}, { decide: function (sy, d, t) { return applyFilter(vid, memoDecide(sy, d, t)); } }), {
          cancelled: hooks.cancelled,
          onStep: vid === 'baseline' ? function (f) { if (hooks.onProgress) hooks.onProgress((s + Math.min(1, f)) / symbols.length); } : null
        });
        variantTrades[vid] = variantTrades[vid].concat(vs.trades);
        if (vid === 'baseline') sim = vs;
      }
      sim.metrics = metrics(sim.trades);
      sim.fundingIncluded = fundingIncluded;
      sim.candles = { m15: data.m15.length, h1: data.h1.length, h4: data.h4.length, d1: data.d1.length };
      if (s === 0) { windowFrom = data.m15[0].time; windowTo = data.m15[data.m15.length - 1].closeTime; }
      per[sym] = sim;
      all = all.concat(sim.trades);
    }
    var sp = splitTrades(all);
    var variants = null;
    if (params.compare) {
      variants = {};
      VARIANTS.forEach(function (v) {
        var vsp = splitTrades(variantTrades[v.id]);
        variants[v.id] = { label: v.label, overall: metrics(variantTrades[v.id]), inSample: metrics(vsp.inSample), outOfSample: metrics(vsp.outOfSample) };
      });
      VARIANTS.forEach(function (v) { variants[v.id].verdict = v.id === 'baseline' ? '—' : verdict(variants.baseline, variants[v.id]); });
    }
    var cfg = Object.assign({}, DEFAULTS, opts);
    return {
      window: { from: windowFrom, to: windowTo, offsetDays: off },
      config: { days: days, takerFee: cfg.takerFee, makerFee: cfg.makerFee, slippage: cfg.slippage, maxBars: cfg.maxBars, step: cfg.step, symbols: symbols },
      overall: metrics(all), inSample: metrics(sp.inSample), outOfSample: metrics(sp.outOfSample),
      folds: sp.folds.map(metrics), variants: variants, perSymbol: per, trades: all, notes: notes, finishedAt: Date.now()
    };
  }


  /* ---------- best bullish window finder ---------- */
  async function findBullishWindow(days, hooks) {
    hooks = hooks || {};
    var core = global.AITradingPro;
    if (!core) throw new Error('موتور اصلی بارگذاری نشده است.');
    var rows = await core.apiFetch('/fapi/v1/klines?symbol=BTCUSDT&interval=1d&limit=400', { timeout: 15000, retries: 2 });
    var candles = core.parseKlines(rows);
    var need = days + 1;
    if (candles.length < need + 5) throw new Error('داده روزانه کافی دریافت نشد.');
    var best = null, minEnd = Date.now() - 365 * 864e5;
    for (var e = need; e <= candles.length - 3; e++) {
      if (hooks.cancelled && hooks.cancelled()) throw new Error('cancelled');
      if (candles[e].closeTime < minEnd) continue;
      var a = candles[e - need].close, z = candles[e].close;
      if (!(a > 0)) continue;
      var chg = (z / a - 1) * 100;
      if (!best || chg > best.changePct) best = { changePct: chg, from: candles[e - need].closeTime, to: candles[e].closeTime, endMs: candles[e].closeTime };
    }
    if (!best) throw new Error('دوره‌ای پیدا نشد.');
    var off = Math.max(0, Math.round((Date.now() - best.endMs) / 864e5));
    return { offsetDays: off, changePct: best.changePct, from: best.from, to: best.to };
  }

  /* ---------- UI ---------- */
  function $(id) { return document.getElementById(id); }
  function fmtDate(ms) { var d = new Date(ms); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  function pct(x) { return Number.isFinite(x) ? (x * 100).toFixed(1) + '٪' : '—'; }
  function num(x, d) { return Number.isFinite(x) ? x.toFixed(d === undefined ? 2 : d) : '—'; }
  function metricRow(label, m) {
    if (!m || !m.n) return '<tr><td>' + label + '</td><td colspan="8" class="empty-cell">بدون معامله</td></tr>';
    return '<tr><td>' + label + (m.lowSample ? ' <small class="negative">(نمونه کم)</small>' : '') + '</td><td>' + m.n + '</td><td>' + pct(m.winRate) + '<br><small>' + pct(m.winRateLow) + ' تا ' + pct(m.winRateHigh) + '</small></td><td>' +
      (m.profitFactor === null ? '∞' : num(m.profitFactor)) + '</td><td class="' + (m.expectancyR >= 0 ? 'positive' : 'negative') + '">' + num(m.expectancyR, 3) + 'R<br><small>' + num(m.expectancyLow, 2) + ' تا ' + num(m.expectancyHigh, 2) + '</small></td><td>' +
      num(m.totalR) + 'R</td><td>' + num(m.maxDrawdownR) + 'R</td><td>' + num(m.avgRealizedRR) + '</td><td>' + num(m.avgCostR, 3) + 'R</td></tr>';
  }
  var HEAD = '<thead><tr><th></th><th>معاملات</th><th>نرخ برد (بازه ۹۵٪)</th><th>Profit Factor</th><th>Expectancy (بازه ۹۵٪)</th><th>مجموع</th><th>Max DD</th><th>میانگین RR واقعی</th><th>هزینه/معامله</th></tr></thead>';

  function compareHtml(r) {
    if (!r.variants) return '';
    var rows = Object.keys(r.variants).map(function (id) {
      var v = r.variants[id];
      return '<tr><td>' + v.label + '</td><td>' + (v.overall.n || 0) + '</td><td>' + (v.overall.n ? num(v.overall.expectancyR, 3) + 'R' : '—') + '</td><td>' + (v.overall.n ? (v.overall.profitFactor === null ? '∞' : num(v.overall.profitFactor)) : '—') +
        '</td><td>' + (v.inSample.n ? num(v.inSample.expectancyR, 3) + 'R' : '—') + '</td><td>' + (v.outOfSample.n ? num(v.outOfSample.expectancyR, 3) + 'R' : '—') + '</td><td>' + v.verdict + '</td></tr>';
    }).join('');
    return '<h4 style="margin:14px 0 6px">مقایسه فیلترهای «فقط نمایشی» با قواعد پایه</h4>' +
      '<div class="table-wrap"><table><thead><tr><th>سناریو</th><th>معاملات</th><th>Expectancy</th><th>PF</th><th>درون‌نمونه</th><th>برون‌نمونه</th><th>ارزیابی</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="fine-print">چهار فیلتر از پیش تعیین‌شده آزمایش شده‌اند و بهینه‌سازی نشده‌اند. با چند مقایسه هم‌زمان، احتمال یافتن بهبود تصادفی بالاست؛ بهبود فقط وقتی جدی گرفته شود که معاملات کافی باشد و در هر دو بخش دیده شود. ورود/خروج Order Book قابل بک‌تست نیست، چون عکس تاریخی آن موجود نیست.</p>';
  }

  function render(r) {
    var box = $('btResults');
    if (!box) return;
    var rows = Object.keys(r.perSymbol).map(function (s) { return metricRow(s, r.perSymbol[s].metrics); }).join('');
    var warn = [];
    if (r.overall.n === 0) warn.push('هیچ معامله‌ای در این بازه ساخته نشد؛ یعنی فیلترهای محافظه‌کارانه سیگنالی صادر نکردند.');
    else if (r.overall.lowSample) warn.push('تعداد معاملات کمتر از ۳۰ است؛ نتیجه از نظر آماری قابل اتکا نیست.');
    if (r.overall.n && r.overall.expectancyR <= 0) warn.push('Expectancy پس از هزینه‌ها صفر یا منفی است؛ این قواعد در این بازه سودآور نبوده‌اند.');
    var unf = Object.keys(r.perSymbol).reduce(function (a, s) { return a + r.perSymbol[s].unfinished; }, 0);
    if (unf) warn.push(unf + ' معامله تا پایان داده بسته نشد و کنار گذاشته شد.');
    var errs = Object.keys(r.perSymbol).reduce(function (a, s) { return a + r.perSymbol[s].errors; }, 0);
    if (errs) warn.push(errs + ' تحلیل در شبیه‌سازی با خطا روبه‌رو شد و رد شد.');
    warn = warn.concat(r.notes || []);
    var win = r.window && r.window.from ? ('<div class="bt-window">بازه واقعی داده: <b>' + fmtDate(r.window.from) + '</b> تا <b>' + fmtDate(r.window.to) + '</b>' + (r.window.offsetDays ? ' — پایان بازه ' + r.window.offsetDays + ' روز پیش از امروز' : ' — تا امروز') + '</div>') : '';
    box.innerHTML = win + '<div class="error-panel" style="margin-bottom:10px">این نتیجه فقط شبیه‌سازی گذشته است و عملکرد آینده یا زنده را نشان نمی‌دهد. ورود در باز شدن کندل بعدی، حد ضرر قبل از هدف در کندل مشترک، کارمزد taker ' + (r.config.takerFee * 100).toFixed(3) + '٪ ، maker ' + (r.config.makerFee * 100).toFixed(3) + '٪ ، slippage ' + (r.config.slippage * 100).toFixed(3) + '٪ و هزینه Funding لحاظ شده است. قواعد بهینه‌سازی نشده‌اند.</div>' +
      (warn.length ? '<ul class="bt-warn">' + warn.map(function (w) { return '<li>' + w + '</li>'; }).join('') + '</ul>' : '') +
      '<div class="table-wrap"><table>' + HEAD + '<tbody>' + metricRow('کل', r.overall) + metricRow('درون‌نمونه (۶۰٪ اول)', r.inSample) + metricRow('برون‌نمونه (۴۰٪ آخر)', r.outOfSample) +
      r.folds.map(function (f, i) { return metricRow('بخش ' + (i + 1) + ' از ۳', f); }).join('') + '</tbody></table></div>' +
      compareHtml(r) +
      '<h4 style="margin:14px 0 6px">عملکرد به تفکیک ارز</h4><div class="table-wrap"><table>' + HEAD + '<tbody>' + rows + '</tbody></table></div>' +
      '<p class="fine-print">تایم‌فریم‌ها ثابت‌اند (۱D/۴H/۱H/۱۵M)؛ مقایسه عملکرد بین تایم‌فریم‌های مختلف در این نسخه پشتیبانی نمی‌شود. بازه: ' + r.config.days + ' روز. شمار معاملات هر ارز به فیلترهای محافظه‌کارانه بستگی دارد.</p>';
    box.classList.remove('hidden');
    var csv = $('btCsvBtn'); if (csv) csv.disabled = !r.trades.length;
  }

  function toCsv(r) {
    var head = 'symbol,direction,entry_time,exit_time,entry,stop,risk,R,cost_R,bars,exits,score';
    return head + '\n' + r.trades.map(function (t) {
      return [t.symbol, t.dir, new Date(t.entryTime).toISOString(), new Date(t.exitTime).toISOString(), t.entry, t.stop, t.risk, t.R.toFixed(4), t.costR.toFixed(4), t.bars, t.exits, t.score].join(',');
    }).join('\n');
  }

  var uiState = { running: false, cancel: false, last: null };
  async function onRun() {
    if (uiState.running) return;
    var status = $('btStatus'), bar = $('btBar'), runBtn = $('btRunBtn'), stopBtn = $('btStopBtn'), box = $('btResults');
    uiState.running = true; uiState.cancel = false;
    if (runBtn) runBtn.disabled = true; if (stopBtn) stopBtn.disabled = false;
    if (box) box.classList.add('hidden');
    if (bar) bar.style.width = '0%';
    try {
      var core = global.AITradingPro;
      if (!core) throw new Error('موتور اصلی بارگذاری نشده است.');
      if (status) status.textContent = 'در حال دریافت فهرست بازار…';
      var tick = await core.apiFetch('/fapi/v1/ticker/24hr', { timeout: 15000, retries: 2 });
      var skip = /^(USDC|FDUSD|TUSD|BUSD|USDP|EUR|DAI)/;
      var count = Number($('btSymbols').value) || 3;
      var syms = tick.filter(function (x) { return String(x.symbol).endsWith('USDT') && !skip.test(x.symbol) && Number(x.quoteVolume) > 0; })
        .sort(function (a, b) { return Number(b.quoteVolume) - Number(a.quoteVolume); }).slice(0, count).map(function (x) { return x.symbol; });
      if (!syms.length) throw new Error('نماد واجد شرایط پیدا نشد.');
      var res = await run({
        symbols: syms, days: Number($('btDays').value) || 30, endOffsetDays: Number(($('btEnd') || {}).value) || 0,
        takerFee: Number($('btFee').value) / 100, slippage: Number($('btSlip').value) / 100, makerFee: 0.0002,
        compare: ($('btCompare') || { value: '0' }).value === '1'
      }, {
        cancelled: function () { return uiState.cancel; },
        onStatus: function (s) { if (status) status.textContent = s; },
        onProgress: function (f) { if (bar) bar.style.width = Math.round(f * 100) + '%'; }
      });
      uiState.last = res;
      if (bar) bar.style.width = '100%';
      if (status) status.textContent = 'تکمیل شد: ' + res.overall.n + ' معامله شبیه‌سازی‌شده روی ' + syms.join('، ');
      render(res);
    } catch (e) {
      if (status) status.textContent = e && e.message === 'cancelled' ? 'بک‌تست متوقف شد.' : 'بک‌تست ناموفق بود: ' + (e && e.message ? e.message : 'خطای نامشخص');
    } finally {
      uiState.running = false;
      if (runBtn) runBtn.disabled = false; if (stopBtn) stopBtn.disabled = true;
    }
  }

  function bind() {
    var run_ = $('btRunBtn'); if (run_) run_.addEventListener('click', onRun);
    var stop = $('btStopBtn'); if (stop) stop.addEventListener('click', function () { uiState.cancel = true; stop.disabled = true; });
    var bull = $('btBullBtn'); if (bull) bull.addEventListener('click', async function () {
      var st = $('btStatus'), inp = $('btEnd'); bull.disabled = true;
      try {
        if (st) st.textContent = 'در حال جست‌وجوی صعودی‌ترین دوره ۴۵ روزه…';
        var w = await findBullishWindow(45, {});
        if (inp) inp.value = String(w.offsetDays);
        if (st) st.textContent = 'صعودی‌ترین دوره ۴۵ روزه: ' + fmtDate(w.from) + ' تا ' + fmtDate(w.to) + ' با رشد ' + w.changePct.toFixed(1) + '٪ بیت‌کوین. «پایان بازه» روی ' + w.offsetDays + ' روز پیش تنظیم شد.';
      } catch (e) {
        if (st) st.textContent = 'جست‌وجو ناموفق بود: ' + (e && e.message ? e.message : 'خطای نامشخص');
      } finally { bull.disabled = false; }
    });
    var csv = $('btCsvBtn'); if (csv) csv.addEventListener('click', function () {
      if (!uiState.last) return;
      var blob = new Blob([toCsv(uiState.last)], { type: 'text/csv' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'backtest_trades.csv'; document.body.appendChild(a); a.click(); a.remove();
    });
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
  }

  global.AITPBacktest = Object.freeze({ version: '1.1.0', applyFilter: applyFilter, verdict: verdict, VARIANTS: VARIANTS, simulate: simulate, metrics: metrics, splitTrades: splitTrades, run: run, fetchRange: fetchRange, findBullishWindow: findBullishWindow, DEFAULTS: DEFAULTS });
})(typeof window !== 'undefined' ? window : globalThis);
