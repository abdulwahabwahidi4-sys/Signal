/* AI Trading Pro - Pump/Dump candidate scanner.
   Rule-based activity detection on real Binance USDT-M data. Scores are NOT probabilities
   and the output is not a trade signal: no entry, stop or target is issued here. */
(function (global) {
  'use strict';

  var TH = { minScore: 45, minVolRatio: 2, minQuoteVol: 3e6, maxSymbols: 150, minCandles: 60 };

  function mean(a) { if (!a.length) return NaN; var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  function fin(x) { return Number.isFinite(x); }

  function analyze(candles, ctx) {
    ctx = ctx || {};
    var p3 = global.AITPPhase3;
    if (!Array.isArray(candles) || candles.length < TH.minCandles || !p3) return null;
    var n = candles.length, last = candles[n - 1];
    var ind = p3.indicators(candles);
    var atr = ind.atr14;
    if (!fin(atr) || atr <= 0 || !(last.close > 0)) return null;
    var closes = candles.map(function (c) { return c.close; });
    var prevVol = mean(candles.slice(n - 21, n - 1).map(function (c) { return c.volume; }));
    if (!(prevVol > 0)) return null;
    var volRatio = last.volume / prevVol;
    var volBoost = Math.max(volRatio, mean([last.volume, candles[n - 2].volume]) / prevVol);
    var ret15 = (closes[n - 1] / closes[n - 2] - 1) * 100;
    var ret1h = (closes[n - 1] / closes[n - 5] - 1) * 100;
    var ret4h = (closes[n - 1] / closes[n - 17] - 1) * 100;
    var moveAtr = (closes[n - 1] - closes[n - 5]) / atr;
    var avgRange = mean(candles.slice(n - 21, n - 1).map(function (c) { return c.high - c.low; }));
    var rangeRatio = avgRange > 0 ? (last.high - last.low) / avgRange : 1;
    var hh = Math.max.apply(null, candles.slice(n - 21, n - 1).map(function (c) { return c.high; }));
    var ll = Math.min.apply(null, candles.slice(n - 21, n - 1).map(function (c) { return c.low; }));
    var range = last.high - last.low;
    var upperWick = range > 0 ? (last.high - Math.max(last.open, last.close)) / range : 0;
    var lowerWick = range > 0 ? (Math.min(last.open, last.close) - last.low) / range : 0;
    var l3 = candles.slice(n - 3), sv = 0, sd = 0, hasTaker = true;
    l3.forEach(function (c) { if (!fin(c.takerBuy)) hasTaker = false; sv += c.volume; sd += 2 * c.takerBuy - c.volume; });
    var delta3 = hasTaker && sv > 0 ? sd / sv : null;
    var ch24 = fin(ctx.change24) ? ctx.change24 : 0;

    function comp(dir) {
      var up = dir === 'pump', s = up ? 1 : -1, parts = [];
      parts.push(['حجم ۱۵ دقیقه نسبت به میانگین ۲۰ کندل', clamp((volBoost - 1) / 4 * 30, 0, 30), 30]);
      parts.push(['حرکت ۱ ساعته نسبت به ATR', clamp(s * moveAtr / 3 * 25, 0, 25), 25]);
      parts.push(['شکست سقف/کف ۲۰ کندل', (up ? last.close > hh : last.close < ll) ? 15 : 0, 15]);
      parts.push(['جریان خرید/فروش تهاجمی', delta3 === null ? 0 : clamp(s * delta3 / 0.5 * 10, 0, 10), 10]);
      parts.push(['گسترش دامنه کندل', clamp((rangeRatio - 1) / 2 * 10, 0, 10) * (s * ret15 > 0 ? 1 : 0), 10]);
      parts.push(['مومنتوم ۲۴ ساعته', clamp(s * ch24 / 20 * 10, 0, 10), 10]);
      var total = parts.reduce(function (a, p) { return a + p[1]; }, 0);
      return { score: Math.round(total), parts: parts };
    }
    var pump = comp('pump'), dump = comp('dump');
    var dir = pump.score >= dump.score ? 'pump' : 'dump';
    var best = dir === 'pump' ? pump : dump;
    var candidate = best.score >= TH.minScore && volBoost >= TH.minVolRatio;
    return {
      price: last.close, atr: atr, rsi: ind.rsi14, volRatio: volRatio, volBoost: volBoost, ret15: ret15, ret1h: ret1h, ret4h: ret4h, moveAtr: moveAtr,
      upperWick: upperWick, lowerWick: lowerWick, delta3: delta3, change24: ch24, dir: dir, score: best.score, parts: best.parts,
      pumpScore: pump.score, dumpScore: dump.score, candidate: candidate, spikeOpen: last.open, spikeLow: Math.min.apply(null, l3.map(function (c) { return c.low; })),
      spikeHigh: Math.max.apply(null, l3.map(function (c) { return c.high; })), closeTime: last.closeTime
    };
  }

  function classify(base, ctx) {
    ctx = ctx || {};
    var dir = base.dir, f = ctx.funding, oi = ctx.oiChange3h, label, note;
    var has = fin(oi), fh = fin(f);
    if (dir === 'pump') {
      if (!has) { label = 'پامپ همراه حجم'; note = 'داده Open Interest در دسترس نبود؛ نوع انگیزه حرکت مشخص نیست.'; }
      else if (oi > 3 && (!fh || f <= 0.0002)) { label = 'فشار شورت (Short Squeeze) محتمل'; note = 'قیمت همراه رشد Open Interest و Funding پایین یا منفی بالا رفته؛ شورت‌های تازه ممکن است گرفتار شده باشند.'; }
      else if (oi > 3 && fh && f > 0.0005) { label = 'پامپ مبتنی بر لانگ‌های تازه؛ ازدحام لانگ'; note = 'Funding بالاست؛ ریسک بازگشت و Long Squeeze زیاد است.'; }
      else if (oi < -3) { label = 'پامپ ناشی از بسته‌شدن شورت‌ها'; note = 'Open Interest کاهش یافته؛ حرکت می‌تواند پایدار نباشد.'; }
      else { label = 'پامپ همراه حجم'; note = 'Open Interest تغییر معناداری نداشته است.'; }
    } else {
      if (!has) { label = 'دامپ همراه حجم'; note = 'داده Open Interest در دسترس نبود؛ نوع انگیزه حرکت مشخص نیست.'; }
      else if (oi > 3 && fh && f > 0.0003) { label = 'لانگ‌اسکوییز / تخلیه لانگ‌ها محتمل'; note = 'Funding مثبت و Open Interest در حال رشد است؛ لانگ‌های ازدحامی در معرض لیکوئید شدن‌اند.'; }
      else if (oi > 3) { label = 'دامپ با شورت‌های تازه'; note = 'ادامه نزول ممکن است، ولی پولبک شدید هم محتمل است.'; }
      else if (oi < -3) { label = 'دامپ همراه بسته‌شدن لانگ‌ها'; note = 'Open Interest کاهش یافته؛ فشار فروش ممکن است نزدیک پایان باشد.'; }
      else { label = 'دامپ همراه حجم'; note = 'Open Interest تغییر معناداری نداشته است.'; }
    }
    var risks = [];
    if (dir === 'pump' && base.rsi > 80) risks.push('RSI بالای ۸۰؛ اشباع خرید.');
    if (dir === 'dump' && base.rsi < 20) risks.push('RSI زیر ۲۰؛ اشباع فروش.');
    if (Math.abs(base.moveAtr) > 4) risks.push('حرکت یک‌ساعته بیش از ۴ برابر ATR؛ ریسک بازگشت.');
    if (dir === 'pump' && base.upperWick > 0.5) risks.push('سایه بالایی بلند؛ قیمت از بالا رد شده است.');
    if (dir === 'dump' && base.lowerWick > 0.5) risks.push('سایه پایینی بلند؛ قیمت از پایین رد شده است.');
    if (fh && Math.abs(f) > 0.001) risks.push('Funding شدید (' + (f * 100).toFixed(3) + '٪).');
    if (fin(ctx.quoteVolume) && ctx.quoteVolume < 5e6) risks.push('نقدینگی ۲۴ ساعته پایین؛ slippage و دست‌کاری بیشتر.');
    return { label: label, note: note, risks: risks };
  }

  function levels(candles, base) {
    var p2 = global.AITPPhase2, price = base.price, atr = base.atr, st = p2 ? p2.analyze(candles) : { ok: false };
    var highs = st.ok ? st.swings.highs.map(function (x) { return x.price; }).filter(function (p) { return p > price; }).sort(function (a, b) { return a - b; }) : [];
    var lows = st.ok ? st.swings.lows.map(function (x) { return x.price; }).filter(function (p) { return p < price; }).sort(function (a, b) { return b - a; }) : [];
    function mk(list, sign) {
      var out = [];
      list.forEach(function (p) {
        if (out.length < 2 && (!out.length || Math.abs(p - out[out.length - 1].price) >= 0.3 * atr)) out.push({ price: p, source: 'swing' });
      });
      for (var k = out.length; k < 2; k++) out.push({ price: price + sign * atr * (k === 0 ? 1.5 : 3), source: 'ATR' });
      out.sort(function (a, b) { return Math.abs(a.price - price) - Math.abs(b.price - price); });
      return out.map(function (o) { o.distAtr = Math.abs(o.price - price) / atr; o.distPct = Math.abs(o.price / price - 1) * 100; return o; });
    }
    return { up: mk(highs, 1), down: mk(lows, -1) };
  }

  function enrich(candles, base, ctx) {
    var cls = classify(base, ctx), lv = levels(candles, base);
    var pump = base.dir === 'pump';
    var invalid = pump ? Math.min(base.spikeLow, base.spikeOpen) : Math.max(base.spikeHigh, base.spikeOpen);
    return Object.assign({}, base, { cls: cls, levels: lv, invalidation: invalid, funding: ctx.funding, oiChange3h: ctx.oiChange3h, oiChange1h: ctx.oiChange1h, quoteVolume: ctx.quoteVolume });
  }

  /* ---------- scanning ---------- */
  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  async function scan(params, hooks) {
    hooks = hooks || {};
    var core = global.AITradingPro;
    if (!core) throw new Error('موتور اصلی بارگذاری نشده است.');
    var minQ = params.minQuoteVol || TH.minQuoteVol;
    if (hooks.onStatus) hooks.onStatus('دریافت فهرست بازار…');
    var tick = await core.apiFetch('/fapi/v1/ticker/24hr', { timeout: 15000, retries: 2 });
    if (!Array.isArray(tick)) throw new Error('فهرست بازار معتبر نیست.');
    var universe = tick.filter(function (x) { return String(x.symbol).endsWith('USDT') && Number(x.quoteVolume) >= minQ && Number(x.lastPrice) > 0; })
      .map(function (x) { return { symbol: x.symbol, change24: Number(x.priceChangePercent), quoteVolume: Number(x.quoteVolume) }; })
      .sort(function (a, b) { return b.quoteVolume - a.quoteVolume; }).slice(0, params.maxSymbols || TH.maxSymbols);
    if (!universe.length) throw new Error('نماد واجد شرایط پیدا نشد.');
    var fundingMap = {}, fundingOk = true;
    try {
      var pi = await core.apiFetch('/fapi/v1/premiumIndex', { timeout: 15000, retries: 1 });
      if (!Array.isArray(pi)) throw new Error('x');
      pi.forEach(function (r) { var v = Number(r.lastFundingRate); if (Number.isFinite(v)) fundingMap[r.symbol] = v; });
    } catch (e) { fundingOk = false; }
    var results = [], failed = 0, done = 0, cursor = 0, total = universe.length, cache = {};
    async function worker() {
      while (!(hooks.cancelled && hooks.cancelled())) {
        var idx = cursor++;
        if (idx >= total) return;
        var u = universe[idx];
        try {
          var rows = await core.apiFetch('/fapi/v1/klines?symbol=' + encodeURIComponent(u.symbol) + '&interval=15m&limit=120', { timeout: 12000, retries: 1 });
          var candles = core.parseKlines(rows);
          var base = analyze(candles, { change24: u.change24 });
          if (base) { cache[u.symbol] = candles; results.push(Object.assign({ symbol: u.symbol, quoteVolume: u.quoteVolume }, base)); }
          else failed++;
        } catch (e) { failed++; }
        done++;
        if (hooks.onProgress) hooks.onProgress(done / total * 0.8, done, total, failed);
        await delay(100);
      }
    }
    if (hooks.onStatus) hooks.onStatus('تحلیل ' + total + ' نماد…');
    await Promise.all([worker(), worker(), worker()]);
    if (hooks.cancelled && hooks.cancelled()) throw new Error('cancelled');
    var cands = results.filter(function (r) { return r.candidate; }).sort(function (a, b) { return b.score - a.score; }).slice(0, 12);
    var oiFailed = 0;
    for (var i = 0; i < cands.length; i++) {
      if (hooks.cancelled && hooks.cancelled()) throw new Error('cancelled');
      if (hooks.onStatus) hooks.onStatus('بررسی Open Interest ' + cands[i].symbol + ' (' + (i + 1) + '/' + cands.length + ')');
      var oi3 = null, oi1 = null;
      try {
        var h = await core.apiFetch('/futures/data/openInterestHist?symbol=' + encodeURIComponent(cands[i].symbol) + '&period=15m&limit=12', { timeout: 10000, retries: 1 });
        if (Array.isArray(h) && h.length >= 5) {
          var a = Number(h[0].sumOpenInterest), b = Number(h[h.length - 1].sumOpenInterest), c = Number(h[h.length - 5].sumOpenInterest);
          if (a > 0 && Number.isFinite(b)) oi3 = (b - a) / a * 100;
          if (c > 0 && Number.isFinite(b)) oi1 = (b - c) / c * 100;
        }
      } catch (e) { oiFailed++; }
      var sym = cands[i].symbol;
      var ctx = { funding: Object.prototype.hasOwnProperty.call(fundingMap, sym) ? fundingMap[sym] : undefined, oiChange3h: oi3, oiChange1h: oi1, quoteVolume: cands[i].quoteVolume };
      cands[i] = Object.assign({ symbol: sym }, enrich(cache[sym], cands[i], ctx));
      if (hooks.onProgress) hooks.onProgress(0.8 + 0.2 * (i + 1) / cands.length, done, total, failed);
      await delay(120);
    }
    return { candidates: cands, scanned: results.length, failed: failed, total: total, fundingOk: fundingOk, oiFailed: oiFailed, finishedAt: Date.now() };
  }

  /* ---------- UI ---------- */
  function $(id) { return document.getElementById(id); }
  function f2(x, d) { return Number.isFinite(x) ? x.toFixed(d === undefined ? 2 : d) : '—'; }
  function price(x) { return Number.isFinite(x) ? (x >= 1000 ? x.toLocaleString('en-US', { maximumFractionDigits: 2 }) : x >= 1 ? x.toLocaleString('en-US', { maximumFractionDigits: 4 }) : x.toLocaleString('en-US', { maximumFractionDigits: 8 })) : '—'; }
  var ui = { running: false, cancel: false };

  function render(res) {
    var card = $('pdResultsCard'), body = $('pdBody');
    if (!card || !body) return;
    card.classList.remove('hidden');
    var meta = $('pdMeta'); if (meta) { meta.textContent = res.candidates.length + ' کاندید از ' + res.scanned + ' نماد'; meta.className = 'badge ' + (res.candidates.length ? 'done' : 'idle'); }
    if (!res.candidates.length) {
      body.innerHTML = '<tr><td colspan="9" class="empty-cell">هیچ نمادی هم‌زمان حجم غیرعادی و حرکت قیمتی کافی نشان نداد. این یعنی در این لحظه کاندیدی وجود ندارد، نه اینکه خطایی رخ داده باشد.</td></tr>';
      return;
    }
    body.innerHTML = res.candidates.map(function (r, i) {
      var pump = r.dir === 'pump';
      var parts = r.parts.map(function (p) { return '<li>' + p[0] + ': ' + p[1].toFixed(0) + ' از ' + p[2] + '</li>'; }).join('');
      var lv = function (arr) { return arr.map(function (l) { return price(l.price) + ' (' + f2(l.distAtr, 1) + ' ATR، ' + f2(l.distPct, 1) + '٪' + (l.source === 'ATR' ? '، بر پایه ATR' : '') + ')'; }).join(' ، '); };
      var det = '<div class="pd-detail"><b>' + r.cls.label + '</b><p>' + r.cls.note + '</p>' +
        '<div class="two-col"><div class="evidence-box"><h4>' + (pump ? 'اگر پامپ ادامه یابد: مقاومت‌های بعدی' : 'اگر دامپ ادامه یابد: حمایت‌های بعدی') + '</h4><p>' + lv(pump ? r.levels.up : r.levels.down) + '</p></div>' +
        '<div class="evidence-box"><h4>' + (pump ? 'اگر پامپ شکست بخورد' : 'اگر دامپ برگردد') + '</h4><p>سطح ابطال حرکت: ' + price(r.invalidation) + '<br>' + (pump ? 'حمایت‌های پایین‌تر: ' + lv(r.levels.down) : 'مقاومت‌های بالاتر: ' + lv(r.levels.up)) + '</p></div></div>' +
        (r.cls.risks.length ? '<h4>هشدارها</h4><ul>' + r.cls.risks.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : '') +
        '<h4>اجزای امتیاز (قاعده‌محور)</h4><ul>' + parts + '</ul>' +
        '<button class="mini-btn" type="button" data-pd-analyze="' + r.symbol + '">تحلیل کامل این نماد</button></div>';
      return '<tr class="pd-row"><td><b>' + r.symbol + '</b></td><td><span class="sig-pill ' + (pump ? 'long' : 'short') + '">' + (pump ? 'پامپ' : 'دامپ') + '</span></td><td class="row-score">' + r.score + '</td><td>' + f2(r.volBoost, 1) + '×</td><td class="' + (r.ret1h >= 0 ? 'positive' : 'negative') + '">' + f2(r.ret1h) + '٪</td><td>' + f2(r.change24, 1) + '٪</td><td>' + (Number.isFinite(r.oiChange3h) ? f2(r.oiChange3h, 1) + '٪' : '—') + '</td><td>' + (Number.isFinite(r.funding) ? (r.funding * 100).toFixed(3) + '٪' : '—') + '</td><td><button class="mini-btn" type="button" data-pd-toggle="' + i + '">جزئیات</button></td></tr>' +
        '<tr class="pd-detail-row hidden" id="pd-detail-' + i + '"><td colspan="9">' + det + '</td></tr>';
    }).join('');
    var notes = [];
    if (!res.fundingOk) notes.push('Funding دریافت نشد.');
    if (res.oiFailed) notes.push('Open Interest برای ' + res.oiFailed + ' نماد دریافت نشد.');
    if (res.failed) notes.push(res.failed + ' نماد به‌دلیل داده ناکافی یا خطا رد شد.');
    var nb = $('pdNotes'); if (nb) nb.textContent = notes.join(' ');
  }

  async function onScan() {
    if (ui.running) return;
    var status = $('pdStatus'), bar = $('pdBar'), run = $('pdScanBtn'), stop = $('pdStopBtn');
    ui.running = true; ui.cancel = false;
    if (run) run.disabled = true; if (stop) stop.disabled = false;
    if (bar) bar.style.width = '0%';
    try {
      var res = await scan({ minQuoteVol: Number(($('pdMinVol') || {}).value) || TH.minQuoteVol }, {
        cancelled: function () { return ui.cancel; },
        onStatus: function (s) { if (status) status.textContent = s; },
        onProgress: function (f, d, t, fl) { if (bar) bar.style.width = Math.round(f * 100) + '%'; if (status && t) status.textContent = d + ' از ' + t + ' نماد بررسی شد' + (fl ? ' · ' + fl + ' ردشده' : ''); }
      });
      if (bar) bar.style.width = '100%';
      if (status) status.textContent = 'اسکن کامل شد: ' + res.candidates.length + ' کاندید از ' + res.scanned + ' نماد.';
      render(res);
    } catch (e) {
      if (status) status.textContent = e && e.message === 'cancelled' ? 'اسکن متوقف شد.' : 'اسکن ناموفق بود: ' + (e && e.message ? e.message : 'خطای نامشخص');
    } finally {
      ui.running = false; if (run) run.disabled = false; if (stop) stop.disabled = true;
    }
  }

  function bind() {
    var run = $('pdScanBtn'); if (run) run.addEventListener('click', onScan);
    var stop = $('pdStopBtn'); if (stop) stop.addEventListener('click', function () { ui.cancel = true; stop.disabled = true; });
    var body = $('pdBody');
    if (body) body.addEventListener('click', function (e) {
      var t = e.target.closest('[data-pd-toggle]');
      if (t) { var row = $('pd-detail-' + t.getAttribute('data-pd-toggle')); if (row) row.classList.toggle('hidden'); return; }
      var a = e.target.closest('[data-pd-analyze]');
      if (a) {
        var sym = a.getAttribute('data-pd-analyze'), sel = $('symbolSelect');
        if (sel) {
          var o = Array.from(sel.options).find(function (x) { return x.value === sym; });
          if (!o) { o = document.createElement('option'); o.value = sym; o.textContent = sym; sel.appendChild(o); }
          sel.value = sym;
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        var hint = $('runHint'); if (hint) hint.textContent = 'نماد ' + sym + ' انتخاب شد. دکمه اصلی را برای تحلیل کامل بزنید.';
      }
    });
  }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind(); }

  global.AITPPumpDump = Object.freeze({ version: '1.0.0', analyze: analyze, classify: classify, levels: levels, enrich: enrich, scan: scan, TH: TH });
})(typeof window !== 'undefined' ? window : globalThis);
