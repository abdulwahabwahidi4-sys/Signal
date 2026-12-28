/* AI Trading Pro V8 - Stability Edition orchestrator.
   This file is the single owner of DOM state and the analysis button. */
(function () {
  'use strict';

  const VERSION = '8.5.0';
  const API_ROOT = 'https://fapi.binance.com';
  const TIMEOUT_MS = 10000;
  const state = {
    connection: 'unknown',
    running: false,
    lastScan: [],
    analysis: null,
    marketResults: [],
    scanAllRunning: false,
    allCancel: false,
    serviceWorkerRegistration: null
  };

  const stageOrder = ['connection', 'scan', 'data', 'indicators', 'structure', 'volume', 'signal'];
  const stageLabels = {
    connection: 'اتصال', scan: 'اسکن', data: 'داده', indicators: 'اندیکاتورها',
    structure: 'ساختار', volume: 'حجم', signal: 'سیگنال'
  };

  function $(id) { return document.getElementById(id); }
  function setText(id, text) {
    const el = $(id);
    if (el) el.textContent = text;
  }
  function setHTML(id, html) {
    const el = $(id);
    if (el) el.innerHTML = html;
  }
  function show(id, visible) {
    const el = $(id);
    if (el) el.classList.toggle('hidden', !visible);
  }
  function safeArray(value) { return Array.isArray(value) ? value : []; }

  function fmtPrice(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
    if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 4 });
    return n.toLocaleString('en-US', { maximumFractionDigits: 8 });
  }
  function fmtPct(value) {
    const n = Number(value);
    return Number.isFinite(n) ? (n >= 0 ? '+' : '') + n.toFixed(2) + '%' : '—';
  }
  function fmtVolume(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return n.toFixed(0);
  }
  function ageText(timestamp) {
    const age = Math.max(0, Date.now() - Number(timestamp));
    const mins = Math.floor(age / 60000);
    if (mins < 1) return 'کمتر از یک دقیقه';
    if (mins < 60) return mins + ' دقیقه';
    return Math.floor(mins / 60) + ' ساعت و ' + (mins % 60) + ' دقیقه';
  }

  function setConnection(mode, text) {
    state.connection = mode;
    setText('connectionStatus', text);
    const dot = $('connectionDot');
    if (dot) dot.className = 'dot ' + (mode === 'ok' ? 'ok' : mode === 'bad' ? 'bad' : 'pending');
  }

  function setStage(stage, status, note) {
    const el = document.querySelector('[data-stage="' + stage + '"]');
    if (!el) return;
    el.classList.remove('running', 'done', 'error');
    if (status === 'running' || status === 'done' || status === 'error') el.classList.add(status);
    const small = el.querySelector('small');
    if (small) small.textContent = note || (status === 'done' ? 'کامل شد' : status === 'running' ? 'در حال اجرا…' : status === 'error' ? 'خطا' : 'در انتظار');
    updateProgress();
  }
  function resetStages() {
    stageOrder.forEach(function (stage) {
      const el = document.querySelector('[data-stage="' + stage + '"]');
      if (el) {
        el.classList.remove('running', 'done', 'error');
        const small = el.querySelector('small');
        if (small) small.textContent = 'در انتظار';
      }
    });
    const bar = $('progressBar');
    if (bar) bar.style.width = '0%';
    const badge = $('progressBadge');
    if (badge) { badge.className = 'badge idle'; badge.textContent = 'آماده'; }
  }
  function updateProgress() {
    const stages = Array.from(document.querySelectorAll('.stage'));
    const done = stages.filter(function (el) { return el.classList.contains('done'); }).length;
    const running = stages.filter(function (el) { return el.classList.contains('running'); }).length;
    const pct = Math.round(((done + running * 0.35) / Math.max(1, stages.length)) * 100);
    const bar = $('progressBar');
    if (bar) bar.style.width = Math.min(100, pct) + '%';
    const badge = $('progressBadge');
    if (badge) {
      badge.className = 'badge ' + (running ? 'running' : done === stages.length ? 'done' : 'idle');
      badge.textContent = running ? 'در حال اجرا ' + pct + '%' : done === stages.length ? 'تکمیل شد' : 'آماده';
    }
  }
  function showError(message) {
    const panel = $('errorPanel');
    if (!panel) return;
    panel.textContent = message || 'خطای نامشخص رخ داد.';
    panel.classList.remove('hidden');
  }
  function clearError() { show('errorPanel', false); }

  async function apiFetch(path, options) {
    const opts = options || {};
    const timeout = opts.timeout || TIMEOUT_MS;
    const retries = Number.isInteger(opts.retries) ? opts.retries : 2;
    let lastError = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(function () { controller.abort(); }, timeout);
      try {
        const response = await fetch(API_ROOT + path, {
          method: 'GET',
          signal: controller.signal,
          cache: 'no-store',
          headers: { 'Accept': 'application/json' }
        });
        clearTimeout(timer);
        if (!response.ok) {
          if (response.status === 429 || response.status === 418) {
            throw new Error('محدودیت نرخ درخواست بایننس (HTTP ' + response.status + '). لطفاً کمی بعد تلاش کنید.');
          }
          throw new Error('پاسخ نامعتبر از بایننس (HTTP ' + response.status + ').');
        }
        const data = await response.json();
        if (data === null || data === undefined) throw new Error('پاسخ خالی از بایننس دریافت شد.');
        return data;
      } catch (error) {
        clearTimeout(timer);
        lastError = error && error.name === 'AbortError'
          ? new Error('زمان پاسخ بایننس بیش از حد طول کشید.')
          : error;
        if (attempt < retries) await new Promise(function (resolve) { setTimeout(resolve, 700 * (attempt + 1)); });
      }
    }
    throw lastError || new Error('اتصال به بایننس برقرار نشد.');
  }

  async function checkConnection(silent) {
    if (!silent) setConnection('pending', 'در حال بررسی اتصال…');
    setStage('connection', 'running', 'در حال تست API');
    try {
      const ping = await apiFetch('/fapi/v1/ping', { timeout: 8000, retries: 1 });
      if (ping === null || typeof ping !== 'object') throw new Error('پاسخ ping معتبر نیست.');
      const time = await apiFetch('/fapi/v1/time', { timeout: 8000, retries: 1 });
      if (!time || !Number.isFinite(Number(time.serverTime))) throw new Error('زمان سرور بایننس معتبر نیست.');
      setConnection('ok', 'متصل به بایننس');
      setStage('connection', 'done', 'اتصال تأیید شد');
      clearError();
      return true;
    } catch (error) {
      setConnection('bad', 'عدم اتصال');
      setStage('connection', 'error', 'اتصال ناموفق');
      if (!silent) showError('اتصال به Binance Futures برقرار نشد: ' + error.message + ' اگر از شبکه محدود استفاده می‌کنید، VPN یا شبکه دیگری را امتحان کنید.');
      return false;
    }
  }

  function normalizeKlines(rows) {
    if (!Array.isArray(rows) || rows.length < 50) return [];
    return rows.map(function (row) {
      return {
        time: Number(row[0]), open: Number(row[1]), high: Number(row[2]),
        low: Number(row[3]), close: Number(row[4]), volume: Number(row[5])
      };
    }).filter(function (c) {
      return [c.time, c.open, c.high, c.low, c.close, c.volume].every(Number.isFinite)
        && c.high >= c.low && c.close > 0;
    });
  }

  async function fetchKlines(symbol, interval, limit, retries) {
    const query = '?symbol=' + encodeURIComponent(symbol) + '&interval=' + encodeURIComponent(interval) + '&limit=' + (limit || 220);
    const data = await apiFetch('/fapi/v1/klines' + query, { timeout: 12000, retries: Number.isInteger(retries) ? retries : 2 });
    const candles = normalizeKlines(data);
    if (candles.length < 60) throw new Error('کندل معتبر کافی برای ' + interval + ' دریافت نشد.');
    return candles;
  }

  async function loadScanner(silent) {
    setStage('scan', 'running', 'دریافت بازار');
    try {
      const tickers = await apiFetch('/fapi/v1/ticker/24hr', { timeout: 12000, retries: 1 });
      if (!Array.isArray(tickers)) throw new Error('داده اسکنر آرایه نیست.');
      const rows = tickers.filter(function (item) {
        const symbol = String(item.symbol || '');
        return symbol.endsWith('USDT') && Number(item.quoteVolume) > 5000000;
      }).map(function (item) {
        return {
          symbol: item.symbol,
          price: Number(item.lastPrice),
          change: Number(item.priceChangePercent),
          volume: Number(item.quoteVolume)
        };
      }).filter(function (item) { return Number.isFinite(item.price) && Number.isFinite(item.change); })
        .sort(function (a, b) { return b.volume - a.volume; })
        .slice(0, 15);
      if (!rows.length) throw new Error('نماد معتبری در اسکنر پیدا نشد.');
      state.lastScan = rows;
      renderScanner(rows);
      setStage('scan', 'done', rows.length + ' نماد');
      setText('scannerMeta', rows.length + ' نماد فعال');
      const meta = $('scannerMeta');
      if (meta) meta.className = 'badge done';
      return rows;
    } catch (error) {
      setStage('scan', 'error', 'خطای اسکن');
      setText('scannerMeta', 'اسکنر در دسترس نیست');
      if (!silent) showError('اسکن بازار ناموفق بود: ' + error.message);
      return [];
    }
  }

  function renderScanner(rows) {
    const body = $('scannerBody');
    if (!body) return;
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="5" class="empty-cell">داده‌ای برای نمایش وجود ندارد.</td></tr>';
      return;
    }
    body.innerHTML = rows.map(function (row) {
      const cls = row.change >= 0 ? 'positive' : 'negative';
      return '<tr><td><b>' + row.symbol + '</b></td><td>' + fmtPrice(row.price) + '</td><td class="' + cls + '">' + fmtPct(row.change) + '</td><td>' + fmtVolume(row.volume) + '</td><td><button class="mini-btn" data-symbol="' + row.symbol + '">تحلیل</button></td></tr>';
    }).join('');
    body.querySelectorAll('[data-symbol]').forEach(function (button) {
      button.addEventListener('click', function () {
        const select = $('symbolSelect');
        const symbol = button.getAttribute('data-symbol');
        if (select && symbol) {
          let option = Array.from(select.options).find(function (o) { return o.value === symbol; });
          if (!option) {
            option = document.createElement('option');
            option.value = symbol;
            option.textContent = symbol;
            select.appendChild(option);
          }
          select.value = symbol;
        }
        runAnalysis();
      });
    });
  }

  function renderResult(result) {
    const section = $('resultSection');
    if (section) section.classList.remove('hidden');
    const badge = $('signalBadge');
    if (badge) {
      badge.className = 'signal-badge ' + result.signal.toLowerCase();
      badge.textContent = result.signal;
    }
    setHTML('decisionSummary', '<div><strong>' + result.symbol + ' · ' + result.signal + '</strong><p>' + result.summary + '</p></div><div class="score-chip">امتیاز قاعده‌محور<br><b>' + (result.score > 0 ? '+' : '') + result.score + '</b> / 100</div>');

    const plan = result.plan;
    const metrics = [
      ['قیمت فعلی', fmtPrice(result.currentPrice)],
      ['ورود پیشنهادی', plan && plan.ok ? fmtPrice(plan.entry) : '—'],
      ['حد ضرر', plan && plan.ok ? fmtPrice(plan.stop) : '—'],
      ['TP1 / TP2 / TP3', plan && plan.ok ? fmtPrice(plan.tp1) + ' / ' + fmtPrice(plan.tp2) + ' / ' + fmtPrice(plan.tp3) : '—'],
      ['ریسک به ریوارد', plan && plan.ok ? '1 : ' + plan.riskReward : '—'],
      ['تایم‌فریم', '4H · 1H · 15M'],
      ['امتیاز', (result.score > 0 ? '+' : '') + result.score + ' از ۱۰۰'],
      ['اعتبار سیگنال', result.expiry || '—'],
      ['تازگی داده', result.freshness || '—'],
      ['POC', result.profile && result.profile.ok ? fmtPrice(result.profile.poc) : '—'],
      ['VAH / VAL', result.profile && result.profile.ok ? fmtPrice(result.profile.vah) + ' / ' + fmtPrice(result.profile.val) : '—'],
      ['ساختار', result.structureLabel || '—']
    ];
    setHTML('tradeGrid', metrics.map(function (m) {
      return '<div class="metric"><label>' + m[0] + '</label><b>' + m[1] + '</b></div>';
    }).join(''));

    function list(items, fallback) {
      const safe = safeArray(items).filter(Boolean);
      return safe.length ? safe.map(function (x) { return '<li>' + x + '</li>'; }).join('') : '<li>' + fallback + '</li>';
    }
    setHTML('supportingList', list(result.supporting, 'شاهد تأییدکننده‌ای ثبت نشد.'));
    setHTML('conflictingList', list(result.conflicting, 'شاهد مخالفی ثبت نشد.'));
    setHTML('invalidationList', list(result.invalidation, 'شرط ابطال اختصاصی ثبت نشد.'));
    setText('explanationText', result.explanation || result.summary);
    setText('dataFreshness', 'آخرین کندل ۱۵ دقیقه: ' + (result.freshness || 'نامشخص') + ' · منبع: Binance USD-M Futures · نسخه موتور: ' + VERSION);
  }

  function renderWaitResult(symbol, reason, extra) {
    const now = new Date();
    const expiry = new Date(now.getTime() + 45 * 60000);
    renderResult({
      symbol: symbol || '—',
      signal: 'WAIT',
      score: 0,
      currentPrice: extra && extra.price ? extra.price : null,
      summary: reason,
      plan: { ok: false },
      supporting: extra && extra.supporting ? extra.supporting : [],
      conflicting: extra && extra.conflicting ? extra.conflicting : [reason],
      invalidation: ['تا زمان تأیید داده و هم‌راستایی روند، هیچ ورودی مجاز نیست.'],
      explanation: reason + ' سیستم عمداً سیگنال ساختگی تولید نمی‌کند.',
      expiry: expiry.toLocaleString('fa-IR'),
      freshness: extra && extra.freshness ? extra.freshness : 'نامشخص',
      profile: null,
      structureLabel: 'نامشخص'
    });
  }

  function buildAnalysis(symbol, data) {
    const p2 = window.AITPPhase2;
    const p3 = window.AITPPhase3;
    if (!p2 || !p3) throw new Error('ماژول‌های تحلیل Phase 2/3 بارگذاری نشده‌اند.');
    const htf = data['4h'];
    const mtf = data['1h'];
    const ltf = data['15m'];
    const htfStructure = p2.analyze(htf);
    const mtfStructure = p2.analyze(mtf);
    const ltfStructure = p2.analyze(ltf);
    const htfInd = p3.indicators(htf);
    const mtfInd = p3.indicators(mtf);
    const ltfInd = p3.indicators(ltf);
    const profile = p3.volumeProfile(ltf, 24);
    const evaluation = p3.evaluateSignal({
      htfIndicators: htfInd, mtfIndicators: mtfInd, ltfIndicators: ltfInd,
      htfStructure: htfStructure, ltfStructure: ltfStructure
    });
    const price = ltf[ltf.length - 1].close;
    const plan = evaluation.signal === 'WAIT' ? { ok: false } : p3.buildRiskPlan(evaluation.signal, price, ltfInd.atr14, ltfStructure);
    const lastCandle = ltf[ltf.length - 1];
    const freshness = ageText(lastCandle.time) + ' پیش';
    const expiryTime = new Date(Date.now() + 45 * 60000);
    const support = evaluation.supporting.slice();
    const conflict = evaluation.conflicting.slice();

    if (profile.ok) {
      if (price > profile.vah) conflict.push('قیمت بالای VAH است؛ ریسک بازگشت به میانگین وجود دارد.');
      else if (price < profile.val) conflict.push('قیمت زیر VAL است؛ ریسک بازگشت به میانگین وجود دارد.');
      else support.push('قیمت داخل ناحیه ارزش حجمی (VAL تا VAH) قرار دارد.');
    }
    if (ltfStructure.fvgs.length) support.push('ناحیه FVG در تایم ۱۵ دقیقه شناسایی شد (' + ltfStructure.fvgs.length + ' ناحیه).');
    if (ltfStructure.orderBlocks.length) support.push('بلوک سفارش احتمالی در ساختار ۱۵ دقیقه شناسایی شد.');
    if (ltfStructure.eqh.length || ltfStructure.eql.length) support.push('سطوح EQH/EQL برای نقدینگی شناسایی شد.');
    if (!plan.ok && evaluation.signal !== 'WAIT') conflict.push(plan.reason || 'برنامه ریسک معتبر ساخته نشد.');
    if (!Number.isFinite(ltfInd.atr14) || ltfInd.atr14 <= 0) conflict.push('ATR معتبر نیست.');

    let invalidation = ['بسته‌شدن کندل ۱۵ دقیقه‌ای خلاف جهت سیگنال، سیگنال را باطل می‌کند.'];
    if (plan.ok) invalidation.push('عبور قیمت از حد ضرر ' + fmtPrice(plan.stop) + ' بدون بازگشت.');
    if (ltfStructure.bos) invalidation.push('شکست ساختار ' + (evaluation.signal === 'LONG' ? 'صعودی' : 'نزولی') + ' و از دست رفتن BOS اخیر.');

    return {
      symbol: symbol,
      signal: evaluation.signal,
      score: evaluation.score,
      calibratedScore: evaluation.calibratedScore,
      currentPrice: price,
      plan: plan,
      summary: evaluation.reason,
      explanation: evaluation.reason + ' این تصمیم از داده واقعی ۴ ساعت، ۱ ساعت و ۱۵ دقیقه و فیلترهای محافظه‌کارانه ساخته شده است.',
      supporting: support,
      conflicting: conflict,
      invalidation: invalidation,
      expiry: expiryTime.toLocaleString('fa-IR'),
      freshness: freshness,
      profile: profile,
      structureLabel: ltfStructure.trend === 'bullish' ? 'صعودی' : ltfStructure.trend === 'bearish' ? 'نزولی' : 'خنثی',
      details: { htfInd: htfInd, mtfInd: mtfInd, ltfInd: ltfInd, htfStructure: htfStructure, mtfStructure: mtfStructure, ltfStructure: ltfStructure }
    };
  }

  async function runAnalysis() {
    if (state.running || state.scanAllRunning) {
      if (state.scanAllRunning) setText('runHint', 'ابتدا اسکن کل بازار را متوقف کنید یا پایان آن را صبر کنید.');
      return;
    }
    state.running = true;
    const button = $('analysisBtn');
    if (button) button.disabled = true;
    clearError();
    show('resultSection', false);
    resetStages();
    setText('runHint', 'تحلیل در حال اجراست. لطفاً صفحه را نبندید.');
    const startedAt = Date.now();

    try {
      const connected = await checkConnection(false);
      if (!connected) {
        renderWaitResult(getSelectedSymbol(), 'اتصال به Binance Futures برقرار نشد؛ تحلیل متوقف شد.', { conflicting: ['بدون اتصال، هیچ داده بازاری معتبر نیست.'] });
        return;
      }

      await loadScanner(true);
      const symbol = getSelectedSymbol();
      setStage('data', 'running', 'دریافت ۳ تایم‌فریم');
      const data = {};
      data['4h'] = await fetchKlines(symbol, '4h', 220);
      setStage('data', 'running', '۴ ساعت ✓');
      data['1h'] = await fetchKlines(symbol, '1h', 220);
      setStage('data', 'running', '۱ ساعت ✓');
      data['15m'] = await fetchKlines(symbol, '15m', 220);
      setStage('data', 'done', '۳ تایم‌فریم');

      setStage('indicators', 'running', 'محاسبه EMA/RSI/ATR');
      const p3 = window.AITPPhase3;
      const p2 = window.AITPPhase2;
      if (!p3 || !p2) throw new Error('Phase 2/3 در دسترس نیست.');
      const htfInd = p3.indicators(data['4h']);
      const mtfInd = p3.indicators(data['1h']);
      const ltfInd = p3.indicators(data['15m']);
      if (![htfInd.ema50, mtfInd.ema50, ltfInd.atr14].every(Number.isFinite)) {
        throw new Error('اندیکاتورهای کلیدی مقدار معتبر تولید نکردند.');
      }
      setStage('indicators', 'done', 'EMA/RSI/ATR');

      setStage('structure', 'running', 'SMC / BOS / FVG');
      const htfStructure = p2.analyze(data['4h']);
      const ltfStructure = p2.analyze(data['15m']);
      if (!htfStructure.ok || !ltfStructure.ok) throw new Error('ساختار بازار قابل محاسبه نبود.');
      setStage('structure', 'done', 'ساختار کامل');

      setStage('volume', 'running', 'POC / VAH / VAL');
      const profile = p3.volumeProfile(data['15m'], 24);
      if (!profile.ok) throw new Error(profile.reason || 'پروفایل حجم نامعتبر است.');
      setStage('volume', 'done', 'پروفایل حجم');

      setStage('signal', 'running', 'اعمال فیلترها');
      const result = buildAnalysis(symbol, data);
      state.analysis = result;
      setStage('signal', 'done', result.signal);
      renderResult(result);
      setText('runHint', 'تحلیل کامل شد در ' + ((Date.now() - startedAt) / 1000).toFixed(1) + ' ثانیه.');
    } catch (error) {
      console.error('Analysis failure:', error);
      const message = error && error.message ? error.message : 'خطای نامشخص در تحلیل.';
      showError('تحلیل متوقف شد: ' + message);
      const current = stageOrder.find(function (stage) {
        const el = document.querySelector('[data-stage="' + stage + '"]');
        return el && el.classList.contains('running');
      });
      if (current) setStage(current, 'error', 'متوقف شد');
      renderWaitResult(getSelectedSymbol(), 'داده معتبر برای صدور سیگنال کافی نبود: ' + message, {
        conflicting: [message],
        freshness: 'نامشخص'
      });
      setText('runHint', 'تحلیل با خطا متوقف شد؛ دلیل در پنل خطا نمایش داده شد.');
    } finally {
      state.running = false;
      if (button) button.disabled = false;
      updateProgress();
    }
  }

  function getSelectedSymbol() {
    const select = $('symbolSelect');
    return select && select.value ? select.value : 'BTCUSDT';
  }

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function fetchAllTickers() {
    const tickers = await apiFetch('/fapi/v1/ticker/24hr', { timeout: 15000, retries: 2 });
    if (!Array.isArray(tickers)) throw new Error('فهرست بازار بایننس معتبر نیست.');
    return tickers.filter(function (item) {
      const symbol = String(item.symbol || '');
      return symbol.endsWith('USDT')
        && Number(item.lastPrice) > 0
        && Number(item.quoteVolume) >= 1000000;
    }).map(function (item) {
      return {
        symbol: item.symbol,
        price: Number(item.lastPrice),
        change: Number(item.priceChangePercent),
        volume: Number(item.quoteVolume)
      };
    }).filter(function (item) {
      return Number.isFinite(item.price) && Number.isFinite(item.change) && Number.isFinite(item.volume);
    }).sort(function (a, b) { return b.volume - a.volume; });
  }

  async function analyzeBulkSymbol(ticker) {
    const data = {};
    const intervals = [['4h', 200], ['1h', 200], ['15m', 200]];
    for (let i = 0; i < intervals.length; i++) {
      if (state.allCancel) throw new Error('اسکن توسط کاربر متوقف شد.');
      data[intervals[i][0]] = await fetchKlines(ticker.symbol, intervals[i][0], intervals[i][1], 1);
      await delay(110);
    }
    const result = buildAnalysis(ticker.symbol, data);
    result.price = ticker.price;
    result.change = ticker.change;
    result.volume = ticker.volume;
    return result;
  }

  function rankResults(rows) {
    return rows.slice().sort(function (a, b) {
      const aAction = a.signal === 'LONG' || a.signal === 'SHORT' ? 2 : 1;
      const bAction = b.signal === 'LONG' || b.signal === 'SHORT' ? 2 : 1;
      if (aAction !== bAction) return bAction - aAction;
      const aStrength = Math.abs(Number(a.score) || 0);
      const bStrength = Math.abs(Number(b.score) || 0);
      if (aStrength !== bStrength) return bStrength - aStrength;
      return String(a.symbol).localeCompare(String(b.symbol));
    });
  }

  function renderMarketResults() {
    const card = $('marketResultsCard');
    if (card) card.classList.remove('hidden');
    const body = $('marketResultsBody');
    if (!body) return;
    const rows = rankResults(state.marketResults);
    const actionable = rows.filter(function (r) { return r.signal === 'LONG' || r.signal === 'SHORT'; }).length;
    setText('marketResultsMeta', rows.length + ' نماد · ' + actionable + ' فرصت تأییدشده');
    const meta = $('marketResultsMeta');
    if (meta) meta.className = 'badge ' + (actionable ? 'done' : 'idle');
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="9" class="empty-cell">نتیجه‌ای برای نمایش وجود ندارد.</td></tr>';
      return;
    }
    body.innerHTML = rows.map(function (r) {
      const sig = (r.signal || 'WAIT').toLowerCase();
      const plan = r.plan && r.plan.ok ? r.plan : null;
      const changeClass = Number(r.change) >= 0 ? 'positive' : 'negative';
      return '<tr>' +
        '<td><b>' + r.symbol + '</b></td>' +
        '<td><span class="sig-pill ' + sig + '">' + (r.signal || 'WAIT') + '</span></td>' +
        '<td class="row-score">' + (Number(r.score) > 0 ? '+' : '') + (r.score || 0) + '</td>' +
        '<td>' + fmtPrice(r.currentPrice || r.price) + '</td>' +
        '<td class="' + changeClass + '">' + fmtPct(r.change) + '</td>' +
        '<td>' + (plan ? fmtPrice(plan.entry) : '—') + '</td>' +
        '<td>' + (plan ? fmtPrice(plan.stop) : '—') + '</td>' +
        '<td>' + (plan ? fmtPrice(plan.tp1) : '—') + '</td>' +
        '<td><button class="mini-btn" type="button" data-open-symbol="' + r.symbol + '">جزئیات</button></td>' +
      '</tr>';
    }).join('');
  }

  function selectSymbol(symbol) {
    const select = $('symbolSelect');
    if (!select || !symbol) return;
    let option = Array.from(select.options).find(function (o) { return o.value === symbol; });
    if (!option) {
      option = document.createElement('option');
      option.value = symbol;
      option.textContent = symbol;
      select.appendChild(option);
    }
    select.value = symbol;
  }

  async function scanAllMarkets() {
    if (state.scanAllRunning || state.running) return;
    state.scanAllRunning = true;
    state.allCancel = false;
    state.marketResults = [];
    const startBtn = $('scanAllBtn');
    const stopBtn = $('stopAllBtn');
    const badge = $('allScanBadge');
    const bar = $('allProgressBar');
    if (startBtn) startBtn.disabled = true;
    if (stopBtn) stopBtn.disabled = false;
    if (badge) { badge.className = 'badge running'; badge.textContent = 'در حال آماده‌سازی'; }
    if (bar) bar.style.width = '0%';
    setText('allScanStatus', 'در حال دریافت فهرست کامل بازار…');
    show('marketResultsCard', true);
    setHTML('marketResultsBody', '<tr><td colspan="9" class="empty-cell">فهرست بازار در حال دریافت است…</td></tr>');

    try {
      const connected = await checkConnection(false);
      if (!connected) throw new Error('اتصال به بایننس برقرار نیست.');
      const tickers = await fetchAllTickers();
      if (!tickers.length) throw new Error('نماد واجدشرطی پیدا نشد.');
      const total = tickers.length;
      let completed = 0;
      let failed = 0;
      let lastRender = 0;
      setText('allScanStatus', '۰ از ' + total + ' نماد بررسی شد.');

      let cursor = 0;
      const concurrency = 3;
      async function worker() {
        while (!state.allCancel) {
          const index = cursor++;
          if (index >= total) return;
          const ticker = tickers[index];
          try {
            const result = await analyzeBulkSymbol(ticker);
            if (!state.allCancel) state.marketResults.push(result);
          } catch (error) {
            failed++;
            if (!state.allCancel) {
              state.marketResults.push({
                symbol: ticker.symbol, signal: 'WAIT', score: 0,
                currentPrice: ticker.price, price: ticker.price,
                change: ticker.change, volume: ticker.volume,
                plan: { ok: false }, summary: error.message,
                supporting: [], conflicting: [error.message],
                invalidation: ['تا دریافت داده معتبر ورودی مجاز نیست.'],
                explanation: 'داده این نماد کامل نشد؛ برای شفافیت WAIT ثبت شد.'
              });
            }
          } finally {
            completed++;
            const pct = Math.round((completed / total) * 100);
            if (bar) bar.style.width = pct + '%';
            if (badge) badge.textContent = pct + '%';
            setText('allScanStatus', completed + ' از ' + total + ' نماد بررسی شد · ' + state.marketResults.length + ' نتیجه · ' + failed + ' خطا');
            const now = Date.now();
            if (now - lastRender > 450 || completed === total) {
              lastRender = now;
              renderMarketResults();
            }
            await delay(90);
          }
        }
      }

      await Promise.all(Array.from({ length: Math.min(concurrency, total) }, worker));
      renderMarketResults();
      if (state.allCancel) {
        if (badge) { badge.className = 'badge idle'; badge.textContent = 'متوقف شد'; }
        setText('allScanStatus', 'اسکن متوقف شد. ' + state.marketResults.length + ' نماد بررسی شده است.');
      } else {
        const actionable = state.marketResults.filter(function (r) { return r.signal === 'LONG' || r.signal === 'SHORT'; }).length;
        if (badge) { badge.className = 'badge done'; badge.textContent = 'تکمیل شد'; }
        if (bar) bar.style.width = '100%';
        setText('allScanStatus', 'همه ' + total + ' نماد بررسی شد. ' + actionable + ' فرصت تأییدشده پیدا شد.');
      }
    } catch (error) {
      if (badge) { badge.className = 'badge error'; badge.textContent = 'خطا'; }
      setText('allScanStatus', 'اسکن کل بازار ناموفق بود: ' + error.message);
      setHTML('marketResultsBody', '<tr><td colspan="9" class="empty-cell">' + error.message + '</td></tr>');
    } finally {
      state.scanAllRunning = false;
      if (startBtn) startBtn.disabled = false;
      if (stopBtn) stopBtn.disabled = true;
    }
  }

  const roadmapFeatures = [
    ['اتصال Binance Futures', true], ['اسکنر ۲۴ ساعته', true], ['چند تایم‌فریمی', true],
    ['EMA 20/50/200', true], ['RSI 14', true], ['ATR 14', true], ['ساختار SMC', true],
    ['BOS', true], ['CHoCH', true], ['FVG', true], ['Order Block احتمالی', true],
    ['EQH / EQL', true], ['Liquidity Sweep', true], ['Volume Profile', true],
    ['POC / VAH / VAL', true], ['حد ضرر مبتنی بر ATR', true], ['TP1/TP2/TP3', true],
    ['فیلتر محافظه‌کارانه', true], ['حالت WAIT صادقانه', true], ['PWA و Service Worker', true],
    ['پشتیبانی RTL فارسی', true], ['طراحی موبایل', true], ['گزارش شواهد', true],
    ['اعتبار و انقضای سیگنال', true], ['مدیریت خطا و Timeout', true], ['جلوگیری از اجرای تکراری', true],
    ['اسکن چندنمادی خودکار', false], ['آموزش مدل ML', false], ['بک‌تست تاریخی', false],
    ['ورود چندپله‌ای', false], ['Trailing Stop', false], ['هشدار Telegram', false],
    ['هشدار ایمیل', false], ['حساب کاربری', false], ['ذخیره واچ‌لیست', false],
    ['داشبورد سود و زیان', false], ['اتصال به صرافی دیگر', false], ['تحلیل Order Flow', false],
    ['داده Open Interest', false], ['Funding Rate', false], ['Long/Short Ratio', false],
    ['Liquidation Heatmap', false], ['داده On-chain', false], ['تحلیل اخبار', false],
    ['تشخیص الگوی کندلی', false], ['Harmonic Patterns', false], ['Elliott Wave', false],
    ['Ichomoku', false], ['Bollinger Bands', false], ['MACD', false], ['Stochastic', false],
    ['Divergence Detection', false], ['Multi-symbol Ranking', false], ['Paper Trading', false],
    ['ژورنال معاملات', false], ['گزارش PDF', false], ['اشتراک‌گذاری سیگنال', false],
    ['API شخصی', false], ['احراز هویت', false], ['پنل مدیریت', false], ['چند زبانه', false],
    ['حالت آفلاین کامل', false], ['همگام‌سازی ابری', false], ['تحلیل سبد', false],
    ['مدیریت ریسک پورتفوی', false], ['Kalman Filter', false], ['Monte Carlo', false]
  ];

  function renderRoadmap() {
    const grid = $('roadmapGrid');
    if (!grid) return;
    grid.innerHTML = roadmapFeatures.map(function (item) {
      return '<div class="road-item ' + (item[1] ? 'done' : '') + '"><span class="road-mark"></span><span>' + item[0] + '</span></div>';
    }).join('');
    setText('roadmapMeta', roadmapFeatures.filter(function (x) { return x[1]; }).length + ' فعال از ۶۷');
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').then(function (registration) {
        state.serviceWorkerRegistration = registration;
        if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        registration.addEventListener('updatefound', function () {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', function () {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              setText('runHint', 'نسخه جدید آماده است؛ صفحه را یک بار ببندید و باز کنید.');
            }
          });
        });
      }).catch(function (error) { console.warn('Service worker registration failed:', error); });
    });
  }

  function bindEvents() {
    const button = $('analysisBtn');
    if (button) button.addEventListener('click', runAnalysis);
    const retry = $('retryConnectionBtn');
    if (retry) retry.addEventListener('click', async function () {
      retry.disabled = true;
      await checkConnection(false);
      await loadScanner(true);
      retry.disabled = false;
    });
    const select = $('symbolSelect');
    if (select) select.addEventListener('change', function () {
      setText('runHint', 'نماد انتخاب شد. برای تحلیل دکمه اصلی را بزنید.');
    });
    const scanAll = $('scanAllBtn');
    if (scanAll) scanAll.addEventListener('click', scanAllMarkets);
    const stopAll = $('stopAllBtn');
    if (stopAll) stopAll.addEventListener('click', function () {
      state.allCancel = true;
      setText('allScanStatus', 'در حال توقف پس از تکمیل درخواست‌های جاری…');
      stopAll.disabled = true;
    });
    const resultsBody = $('marketResultsBody');
    if (resultsBody) resultsBody.addEventListener('click', function (event) {
      const button = event.target.closest('[data-open-symbol]');
      if (!button) return;
      const symbol = button.getAttribute('data-open-symbol');
      selectSymbol(symbol);
      setText('runHint', 'نماد ' + symbol + ' انتخاب شد. برای تحلیل کامل دکمه اصلی را بزنید.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.querySelectorAll('[data-symbol]').forEach(function (el) {
      el.addEventListener('click', runAnalysis);
    });
  }

  async function init() {
    setText('appVersion', 'v' + VERSION);
    bindEvents();
    renderRoadmap();
    registerServiceWorker();
    const ok = await checkConnection(true);
    if (ok) await loadScanner(true);
    if (!ok) setText('runHint', 'اتصال به بایننس برقرار نشد. دکمه ↻ را بزنید یا شبکه/VPN را بررسی کنید.');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.AITradingPro = Object.freeze({
    version: VERSION,
    runAnalysis: runAnalysis,
    scanAllMarkets: scanAllMarkets,
    checkConnection: checkConnection,
    getState: function () { return JSON.parse(JSON.stringify({ version: state.connection, running: state.running })); }
  });
})();
