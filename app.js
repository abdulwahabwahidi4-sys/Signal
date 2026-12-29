/* AI Trading Pro V8 - Stability Edition orchestrator.
   This file is the single owner of DOM state and the analysis button. */
(function () {
  'use strict';

  const VERSION = '9.3.0';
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

  const RISK_KEY = 'aitp_risk_v1';
  function getRiskSettings() {
    const balance = Number(($('riskBalance') || {}).value);
    const riskPct = Number(($('riskPercent') || {}).value);
    const maxLev = Number(($('riskMaxLev') || {}).value);
    const ok = balance > 0 && riskPct > 0 && riskPct <= 5 && maxLev >= 1 && maxLev <= 20;
    return { ok: ok, balance: balance, riskPct: riskPct, maxLev: maxLev };
  }
  function loadRiskSettings() {
    try {
      const raw = window.localStorage.getItem(RISK_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      [['riskBalance', saved.balance], ['riskPercent', saved.riskPct], ['riskMaxLev', saved.maxLev]].forEach(function (pair) {
        const el = $(pair[0]);
        if (el && Number.isFinite(Number(pair[1]))) el.value = pair[1];
      });
    } catch (e) { /* storage unavailable */ }
  }
  function saveRiskSettings() {
    const s = getRiskSettings();
    const badge = $('riskBadge');
    if (badge) {
      badge.className = 'badge ' + (s.ok ? 'done' : 'error');
      badge.textContent = s.ok ? 'ذخیره شد' : 'مقدار نامعتبر';
    }
    if (!s.ok) return;
    try { window.localStorage.setItem(RISK_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
  }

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
      setSource('connection', 'ok', 'ping و زمان سرور تأیید شد');
      setStage('connection', 'done', 'اتصال تأیید شد');
      clearError();
      return true;
    } catch (error) {
      setConnection('bad', 'عدم اتصال');
      setSource('connection', 'bad', 'ناموفق: ' + error.message);
      setStage('connection', 'error', 'اتصال ناموفق');
      if (!silent) showError('اتصال به Binance Futures برقرار نشد: ' + error.message + ' اگر از شبکه محدود استفاده می‌کنید، VPN یا شبکه دیگری را امتحان کنید.');
      return false;
    }
  }

  function normalizeKlines(rows) {
    if (!Array.isArray(rows) || rows.length < 50) return [];
    return parseKlines(rows);
  }

  function parseKlines(rows) {
    if (!Array.isArray(rows)) return [];
    const now = Date.now();
    return rows.map(function (row) {
      return {
        time: Number(row[0]), open: Number(row[1]), high: Number(row[2]),
        low: Number(row[3]), close: Number(row[4]), volume: Number(row[5]),
        closeTime: Number(row[6]), takerBuy: Number(row[9])
      };
    }).filter(function (c) {
      return [c.time, c.open, c.high, c.low, c.close, c.volume, c.closeTime].every(Number.isFinite)
        && c.high >= c.low && c.close > 0
        && c.closeTime <= now;
    });
  }

  async function fetchKlines(symbol, interval, limit, retries) {
    const query = '?symbol=' + encodeURIComponent(symbol) + '&interval=' + encodeURIComponent(interval) + '&limit=' + (limit || 220);
    const data = await apiFetch('/fapi/v1/klines' + query, { timeout: 12000, retries: Number.isInteger(retries) ? retries : 2 });
    const candles = normalizeKlines(data);
    if (candles.length < 60) throw new Error('کندل معتبر کافی برای ' + interval + ' دریافت نشد.');
    return candles;
  }

  async function fetchDerivatives(symbol) {
    const enc = encodeURIComponent(symbol);
    const out = { ok: false, funding: null, oi: null, oiChangePct: null, notes: [] };
    try {
      const pi = await apiFetch('/fapi/v1/premiumIndex?symbol=' + enc, { timeout: 10000, retries: 1 });
      const f = Number(pi && pi.lastFundingRate);
      if (Number.isFinite(f)) out.funding = f; else out.notes.push('Funding نامعتبر بود.');
    } catch (e) { out.notes.push('Funding: ' + e.message); }
    try {
      const oi = await apiFetch('/fapi/v1/openInterest?symbol=' + enc, { timeout: 10000, retries: 1 });
      const v = Number(oi && oi.openInterest);
      if (Number.isFinite(v) && v > 0) out.oi = v; else out.notes.push('Open Interest نامعتبر بود.');
    } catch (e) { out.notes.push('Open Interest: ' + e.message); }
    try {
      const hist = await apiFetch('/futures/data/openInterestHist?symbol=' + enc + '&period=15m&limit=12', { timeout: 10000, retries: 1 });
      if (Array.isArray(hist) && hist.length >= 4) {
        const first = Number(hist[0].sumOpenInterest);
        const last = Number(hist[hist.length - 1].sumOpenInterest);
        if (Number.isFinite(first) && Number.isFinite(last) && first > 0) out.oiChangePct = (last - first) / first * 100;
      }
    } catch (e) { out.notes.push('تاریخچه OI: ' + e.message); }
    out.ok = out.funding !== null || out.oi !== null;
    return out;
  }

  function setSource(id, state, text) {
    const el = $('src-' + id);
    if (!el) return;
    el.setAttribute('data-state', state);
    const t = el.querySelector('.src-text');
    if (t) t.textContent = text || '';
  }

  async function fetchDepth(symbol) {
    const d = await apiFetch('/fapi/v1/depth?symbol=' + encodeURIComponent(symbol) + '&limit=500', { timeout: 10000, retries: 1 });
    if (!d || !Array.isArray(d.bids) || !Array.isArray(d.asks)) throw new Error('Order Book نامعتبر است.');
    const conv = function (rows) {
      return rows.map(function (r) { return [Number(r[0]), Number(r[1])]; })
        .filter(function (r) { return Number.isFinite(r[0]) && Number.isFinite(r[1]) && r[0] > 0 && r[1] >= 0; });
    };
    const bids = conv(d.bids);
    const asks = conv(d.asks);
    if (!bids.length || !asks.length) throw new Error('Order Book خالی است.');
    const mid = (bids[0][0] + asks[0][0]) / 2;
    const covered = Math.min(mid - bids[bids.length - 1][0], asks[asks.length - 1][0] - mid) / mid;
    const band = Math.min(0.005, covered);
    if (!(band > 0)) throw new Error('عمق Order Book برای محاسبه کافی نیست.');
    let bidN = 0, askN = 0, bidWall = null, askWall = null;
    bids.forEach(function (r) {
      if (r[0] >= mid * (1 - band)) {
        const n = r[0] * r[1]; bidN += n;
        if (!bidWall || n > bidWall.notional) bidWall = { price: r[0], notional: n };
      }
    });
    asks.forEach(function (r) {
      if (r[0] <= mid * (1 + band)) {
        const n = r[0] * r[1]; askN += n;
        if (!askWall || n > askWall.notional) askWall = { price: r[0], notional: n };
      }
    });
    if (bidN + askN <= 0) throw new Error('حجم Order Book صفر است.');
    return {
      mid: mid, bandPct: band * 100, bidNotional: bidN, askNotional: askN,
      imbalance: (bidN - askN) / (bidN + askN),
      spreadBps: (asks[0][0] - bids[0][0]) / mid * 10000, bidWall: bidWall, askWall: askWall
    };
  }

  async function fetchRatios(symbol) {
    const enc = encodeURIComponent(symbol);
    const out = { global: null, top: null, notes: [] };
    try {
      const g = await apiFetch('/futures/data/globalLongShortAccountRatio?symbol=' + enc + '&period=15m&limit=12', { timeout: 10000, retries: 1 });
      if (Array.isArray(g) && g.length) {
        const last = Number(g[g.length - 1].longShortRatio), first = Number(g[0].longShortRatio);
        if (Number.isFinite(last) && last > 0) out.global = { ratio: last, change: Number.isFinite(first) && first > 0 ? (last - first) / first * 100 : null };
      }
    } catch (e) { out.notes.push('نسبت حساب‌ها: ' + e.message); }
    try {
      const t = await apiFetch('/futures/data/topLongShortPositionRatio?symbol=' + enc + '&period=15m&limit=12', { timeout: 10000, retries: 1 });
      if (Array.isArray(t) && t.length) {
        const last = Number(t[t.length - 1].longShortRatio);
        if (Number.isFinite(last) && last > 0) out.top = { ratio: last };
      }
    } catch (e) { out.notes.push('نسبت پوزیشن تاپ‌ترید‌رها: ' + e.message); }
    out.ok = !!(out.global || out.top);
    return out;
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
      setSource('ticker', 'ok', rows.length + ' نماد بارگذاری شد');
      setText('scannerMeta', rows.length + ' نماد فعال');
      const meta = $('scannerMeta');
      if (meta) meta.className = 'badge done';
      return rows;
    } catch (error) {
      setStage('scan', 'error', 'خطای اسکن');
      setSource('ticker', 'bad', 'ناموفق');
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
    const pos = result.position;
    const dv = result.derivatives;
    const metrics = [
      ['قیمت لحظه‌ای (ticker)', result.livePrice ? fmtPrice(result.livePrice) : 'دریافت نشد'],
      ['مبنای تحلیل: بسته شدن کندل ۱۵م', fmtPrice(result.currentPrice) + (result.candleCloseTime ? ' (' + Math.max(0, Math.round((Date.now() - result.candleCloseTime) / 60000)) + ' دقیقه قبل)' : '')],
      ['جهت بازار (۴H)', result.marketDirection || '—'],
      ['رژیم بازار', result.regime ? result.regime.label : '—'],
      ['ورود پیشنهادی', plan && plan.ok ? fmtPrice(plan.entry) : '—'],
      ['حد ضرر', plan && plan.ok ? fmtPrice(plan.stop) : '—'],
      ['TP1 / TP2 / TP3', plan && plan.ok ? fmtPrice(plan.tp1) + ' / ' + fmtPrice(plan.tp2) + ' / ' + fmtPrice(plan.tp3) : '—'],
      ['ریسک به ریوارد (TP1 تا TP3)', plan && plan.ok ? '1:1 تا 1:' + plan.riskReward : '—'],
      ['حجم پوزیشن', pos && pos.ok ? Number(pos.qty).toPrecision(4) + ' (ارزش ' + fmtPrice(pos.notional) + ' USDT)' : '—'],
      ['ریسک واقعی', pos && pos.ok ? fmtPrice(pos.riskAmount) + ' USDT (' + pos.riskPctActual.toFixed(2) + '٪)' : '—'],
      ['اهرم لازم', pos && pos.ok ? pos.leverage + 'x' : '—'],
      ['تایم‌فریم', '1D · 4H · 1H · 15M'],
      ['امتیاز قاعده‌محور', (result.score > 0 ? '+' : '') + result.score + ' از ۱۰۰'],
      ['اعتبار سیگنال تا', result.expiry || '—'],
      ['تازگی داده', result.freshness || '—'],
      ['Funding', dv && dv.funding !== null && dv.funding !== undefined ? (dv.funding * 100).toFixed(4) + '٪' : '—'],
      ['تغییر OI (≈۳ ساعت)', dv && dv.oiChangePct !== null && dv.oiChangePct !== undefined ? dv.oiChangePct.toFixed(1) + '٪' : '—'],
      ['POC', result.profile && result.profile.ok ? fmtPrice(result.profile.poc) : '—'],
      ['VAH / VAL', result.profile && result.profile.ok ? fmtPrice(result.profile.vah) + ' / ' + fmtPrice(result.profile.val) : '—'],
      ['ساختار ۱۵M', result.structureLabel || '—'],
      ['[نمایشی] Delta ۲۰ کندل', result.flow && result.flow.ok ? (result.flow.deltaPct20 * 100).toFixed(1) + '٪ حجم · CVD ' + (result.flow.cvdTrend === 'rising' ? 'صعودی' : result.flow.cvdTrend === 'falling' ? 'نزولی' : 'ثابت') : '—'],
      ['[نمایشی] Order Book', result.depth ? (result.depth.imbalance * 100).toFixed(0) + '٪ (±' + result.depth.bandPct.toFixed(2) + '٪) · اسپرد ' + result.depth.spreadBps.toFixed(1) + ' bps' : '—'],
      ['[نمایشی] پریمیوم/دیسکانت', result.pd && result.pd.ok ? (result.pd.zone === 'premium' ? 'پریمیوم' : 'دیسکانت') + ' ' + result.pd.positionPct.toFixed(0) + '٪' : '—'],
      ['[نمایشی] HVN / LVN', result.profile && result.profile.ok ? (result.profile.hvn.map(function (n) { return fmtPrice(n.price); }).join('، ') || '—') + ' / ' + (result.profile.lvn.map(function (n) { return fmtPrice(n.price); }).join('، ') || '—') : '—'],
      ['[نمایشی] Long/Short حساب‌ها', result.ratios && result.ratios.global ? result.ratios.global.ratio.toFixed(2) + (result.ratios.top ? ' · تاپ‌تریدر ' + result.ratios.top.ratio.toFixed(2) : '') : '—']
    ];
    if (pos && pos.warnings && pos.warnings.length) {
      result.conflicting = safeArray(result.conflicting).concat(pos.warnings);
    }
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


  function dataSanity(ltf, extras) {
    extras = extras || {};
    const issues = [];
    let level = 'ok';
    const bump = function (l) { if (l === 'bad' || level === 'ok') level = l; };
    if (!Array.isArray(ltf) || ltf.length < 30) return { level: 'bad', issues: ['کندل کافی برای بررسی وجود ندارد.'], stamps: {} };
    const last = ltf[ltf.length - 1];
    const ageMin = Math.max(0, (Date.now() - last.closeTime) / 60000);
    if (ageMin > 120) { issues.push('داده کهنه است: آخرین کندل ' + Math.round(ageMin) + ' دقیقه پیش بسته شده.'); bump('bad'); }
    else if (ageMin > 45) { issues.push('تازگی داده کم است: آخرین کندل ' + Math.round(ageMin) + ' دقیقه پیش.'); bump('warn'); }
    let gaps = 0, maxGap = 0;
    for (let i = 1; i < ltf.length; i++) {
      const d = (ltf[i].time - ltf[i - 1].time) / 900000;
      if (d > 1.5) { gaps++; if (d > maxGap) maxGap = d; }
    }
    if (gaps) { issues.push(gaps + ' شکاف زمانی در کندل‌ها' + (maxGap >= 3 ? ' (بزرگ‌ترین ' + Math.round(maxGap) + ' کندل)' : '') + '؛ ممکن است کندل جا افتاده باشد.'); bump(maxGap >= 6 ? 'bad' : 'warn'); }
    const zeroVol = ltf.slice(-48).filter(function (c) { return !(c.volume > 0); }).length;
    if (zeroVol) { issues.push(zeroVol + ' کندل از ۴۸ کندل آخر حجم صفر دارد.'); bump('warn'); }
    const devPct = Number.isFinite(extras.livePrice) && last.close > 0 ? Math.abs(extras.livePrice / last.close - 1) * 100 : null;
    if (devPct !== null && devPct > 2) { issues.push('اختلاف قیمت لحظه‌ای با کندل بسته ' + devPct.toFixed(2) + '٪ است؛ حرکت شدید یا داده ناهم‌زمان.'); bump('bad'); }
    else if (devPct !== null && devPct > 0.5) { issues.push('اختلاف قیمت لحظه‌ای با کندل بسته ' + devPct.toFixed(2) + '٪ است.'); bump('warn'); }
    let spreadPct = null;
    if (extras.depth && extras.depth.ok && Number.isFinite(extras.depth.mid) && extras.depth.mid > 0) {
      const bestBid = Math.max.apply(null, extras.depth.bids.map(function (r) { return r[0]; }));
      const bestAsk = Math.min.apply(null, extras.depth.asks.map(function (r) { return r[0]; }));
      if (Number.isFinite(bestBid) && Number.isFinite(bestAsk) && bestAsk > bestBid) {
        spreadPct = (bestAsk - bestBid) / ((bestAsk + bestBid) / 2) * 100;
        if (spreadPct > 0.5) { issues.push('اسپرد Order Book ' + spreadPct.toFixed(2) + '٪ است؛ نقدینگی ضعیف.'); bump('warn'); }
      }
    }
    return { level: level, issues: issues, stamps: { ageMin: Math.round(ageMin), gaps: gaps, maxGap: Math.round(maxGap), devPct: devPct, spreadPct: spreadPct } };
  }

  function buildAnalysis(symbol, data, extras) {
    extras = extras || {};
    const p2 = window.AITPPhase2;
    const p3 = window.AITPPhase3;
    if (!p2 || !p3) throw new Error('ماژول‌های تحلیل Phase 2/3 بارگذاری نشده‌اند.');
    const htf = data['4h'];
    const mtf = data['1h'];
    const ltf = data['15m'];
    const d1 = data['1d'] || null;
    const htfStructure = p2.analyze(htf);
    const ltfStructure = p2.analyze(ltf);
    const htfInd = p3.indicators(htf);
    const mtfInd = p3.indicators(mtf);
    const ltfInd = p3.indicators(ltf);
    const d1Ind = d1 ? p3.indicators(d1) : null;
    const profile = p3.volumeProfile(ltf, 24);
    const regime = p3.regime(ltf, ltfInd);
    const evaluation = p3.evaluateSignal({
      htfIndicators: htfInd, mtfIndicators: mtfInd, ltfIndicators: ltfInd,
      htfStructure: htfStructure, ltfStructure: ltfStructure
    });
    const price = ltf[ltf.length - 1].close;
    let signal = evaluation.signal;
    let reason = evaluation.reason;
    const support = evaluation.supporting.slice();
    const conflict = evaluation.conflicting.slice();

    if (d1Ind && Number.isFinite(d1Ind.ema50)) {
      const d1Bull = d1Ind.close > d1Ind.ema50;
      if (signal === 'LONG' && !d1Bull) {
        conflict.push('قیمت روزانه زیر EMA50 است؛ لانگ خلاف روند روزانه است.');
        signal = 'WAIT'; reason = 'فیلتر روزانه لانگ را رد کرد.';
      } else if (signal === 'SHORT' && d1Bull) {
        conflict.push('قیمت روزانه بالای EMA50 است؛ شورت خلاف روند روزانه است.');
        signal = 'WAIT'; reason = 'فیلتر روزانه شورت را رد کرد.';
      } else if (signal !== 'WAIT') {
        support.push('روند روزانه با جهت سیگنال هم‌راستا است.');
      }
    } else if (d1) {
      conflict.push('اندیکاتور روزانه محاسبه نشد.');
    }

    if (regime.id === 'volatile' && signal !== 'WAIT') {
      conflict.push('رژیم بازار پرنوسان است (ATR حدود ' + regime.volRatio.toFixed(2) + ' برابر میانه اخیر)؛ حفاظت No-Trade فعال شد.');
      signal = 'WAIT'; reason = 'نوسان غیرعادی؛ ورود محافظه‌کارانه مجاز نیست.';
    } else if (regime.id === 'range') {
      conflict.push('رژیم بازار رنج است؛ سیگنال‌های روندی اعتماد کمتری دارند.');
    } else if (regime.id === 'trend_up' || regime.id === 'trend_down') {
      support.push('رژیم بازار: ' + regime.label + '.');
    }

    const dv = extras.derivatives || null;
    if (dv && dv.ok) {
      if (dv.funding !== null) {
        if (dv.funding > 0.0005 && signal === 'LONG') conflict.push('Funding بالا (' + (dv.funding * 100).toFixed(4) + '٪)؛ ازدحام لانگ‌ها.');
        else if (dv.funding < -0.0005 && signal === 'SHORT') conflict.push('Funding منفی (' + (dv.funding * 100).toFixed(4) + '٪)؛ ازدحام شورت‌ها.');
        else if (signal !== 'WAIT') support.push('Funding در محدوده عادی است (' + (dv.funding * 100).toFixed(4) + '٪).');
      }
      if (dv.oiChangePct !== null && signal !== 'WAIT') {
        if (dv.oiChangePct > 3) support.push('Open Interest در حدود ۳ ساعت اخیر ' + dv.oiChangePct.toFixed(1) + '٪ رشد کرده است.');
        else if (dv.oiChangePct < -3) conflict.push('Open Interest در حدود ۳ ساعت اخیر ' + dv.oiChangePct.toFixed(1) + '٪ کاهش یافته؛ حرکت ضعیف‌تر است.');
      }
    } else if (extras.derivatives) {
      conflict.push('داده Funding/Open Interest در دسترس نبود.');
    }

    if (profile.ok) {
      if (price > profile.vah) conflict.push('قیمت بالای VAH است؛ ریسک بازگشت به میانگین وجود دارد.');
      else if (price < profile.val) conflict.push('قیمت زیر VAL است؛ ریسک بازگشت به میانگین وجود دارد.');
      else support.push('قیمت داخل ناحیه ارزش حجمی (VAL تا VAH) قرار دارد.');
    }
    if (ltfStructure.fvgs.length) support.push('ناحیه FVG در تایم ۱۵ دقیقه شناسایی شد (' + ltfStructure.fvgs.length + ' ناحیه).');
    if (ltfStructure.orderBlocks.length) support.push('بلوک سفارش احتمالی در ساختار ۱۵ دقیقه شناسایی شد.');
    if (ltfStructure.eqh.length || ltfStructure.eql.length) support.push('سطوح EQH/EQL برای نقدینگی شناسایی شد.');

    const flow = p3.orderFlow(ltf);
    const pd = p3.premiumDiscount(ltfStructure, price);
    const dpt = extras.depth || null;
    const rt = extras.ratios || null;
    if (signal !== 'WAIT') {
      const isLong = signal === 'LONG';
      const tag = '[نمایشی، بدون اثر روی امتیاز] ';
      if (flow.ok) {
        if (flow.aggressive !== 'balanced') {
          const buyers = flow.aggressive === 'buyers';
          (buyers === isLong ? support : conflict).push(tag + (buyers ? 'خریدارهای تهاجمی' : 'فروشنده‌های تهاجمی') + ' در ۲۰ کندل اخیر غالب بوده‌اند (Delta ' + (flow.deltaPct20 * 100).toFixed(1) + '٪ از حجم).');
        }
        if (flow.divergence) ((flow.divergence.type === 'bullish') === isLong ? support : conflict).push(tag + 'واگرایی ' + (flow.divergence.type === 'bullish' ? 'صعودی' : 'نزولی') + ' CVD: ' + flow.divergence.note);
        if (flow.absorption) ((flow.absorption.type === 'bullish') === isLong ? support : conflict).push(tag + 'جذب ' + (flow.absorption.type === 'bullish' ? 'صعودی' : 'نزولی') + ': ' + flow.absorption.note);
      }
      if (pd.ok) {
        if (isLong && pd.zone === 'premium') conflict.push(tag + 'ورود لانگ در ناحیه پریمیوم دامنه نوسانی است (' + pd.positionPct.toFixed(0) + '٪ دامنه).');
        else if (!isLong && pd.zone === 'discount') conflict.push(tag + 'ورود شورت در ناحیه دیسکانت دامنه نوسانی است (' + pd.positionPct.toFixed(0) + '٪ دامنه).');
        else support.push(tag + 'ناحیه ' + (pd.zone === 'premium' ? 'پریمیوم' : 'دیسکانت') + ' با جهت سیگنال سازگار است.');
      }
      if (dpt && Math.abs(dpt.imbalance) > 0.15) {
        ((dpt.imbalance > 0) === isLong ? support : conflict).push(tag + 'Order Book در ±' + dpt.bandPct.toFixed(2) + '٪ از قیمت به سمت ' + (dpt.imbalance > 0 ? 'خریداران' : 'فروشندگان') + ' نامتوازن است (' + (dpt.imbalance * 100).toFixed(0) + '٪؛ عکس‌برداری لحظه‌ای و قابل دست‌کاری).');
      }
      if (rt && rt.global) {
        if (rt.global.ratio > 2 && isLong) conflict.push(tag + 'نسبت لانگ به شورت حساب‌ها ' + rt.global.ratio.toFixed(2) + ' است؛ ازدحام لانگ.');
        else if (rt.global.ratio < 0.7 && !isLong) conflict.push(tag + 'نسبت لانگ به شورت حساب‌ها ' + rt.global.ratio.toFixed(2) + ' است؛ ازدحام شورت.');
      }
    }

    let plan = { ok: false };
    if (signal !== 'WAIT') {
      plan = p3.buildRiskPlan(signal, price, ltfInd.atr14, ltfStructure);
      if (plan.ok) {
        const stopPct = plan.risk / price;
        if (stopPct > 0.06) { plan = { ok: false, reason: 'فاصله حد ضرر بیش از ۶٪ است.' }; }
        else if (stopPct < 0.0015) { plan = { ok: false, reason: 'فاصله حد ضرر بسیار کم است و با اسپرد/اسلیپیج سازگار نیست.' }; }
      }
      if (!plan.ok) {
        conflict.push(plan.reason || 'برنامه ریسک معتبر ساخته نشد.');
        signal = 'WAIT'; reason = 'اعتبارسنجی حد ضرر و ریسک موفق نبود.';
      }
    }

    let position = null;
    if (signal !== 'WAIT' && plan.ok) {
      const rs = extras.risk;
      if (rs && rs.ok) position = p3.positionSize(rs.balance, rs.riskPct, plan.entry, plan.stop, rs.maxLev);
      else position = { ok: false, reason: 'تنظیمات ریسک نامعتبر است.', warnings: [] };
    }

    const lastCandle = ltf[ltf.length - 1];
    const freshness = ageText(lastCandle.closeTime) + ' پیش (از بسته‌شدن آخرین کندل ۱۵ دقیقه‌ای)';
    const expiryTime = new Date(Date.now() + 45 * 60000);
    const invalidation = ['بسته‌شدن کندل ۱۵ دقیقه‌ای خلاف جهت سیگنال، سیگنال را باطل می‌کند.'];
    if (plan.ok) invalidation.push('عبور قیمت از حد ضرر ' + fmtPrice(plan.stop) + ' بدون بازگشت.');
    if (signal !== 'WAIT') invalidation.push('عبور از انقضای ۴۵ دقیقه‌ای بدون فعال‌شدن ورود.');
    if (ltfStructure.bos && signal !== 'WAIT') invalidation.push('از دست رفتن سطح BOS اخیر (' + fmtPrice(ltfStructure.bos.level) + ').');

    const marketDirection = htfInd.close > htfInd.ema50 && htfInd.ema20 > htfInd.ema50 ? 'صعودی'
      : htfInd.close < htfInd.ema50 && htfInd.ema20 < htfInd.ema50 ? 'نزولی' : 'خنثی';

    return {
      symbol: symbol,
      signal: signal,
      score: evaluation.score,
      currentPrice: price,
      candleCloseTime: ltf[ltf.length - 1].closeTime,
      sanity: dataSanity(ltf, { livePrice: extras.livePrice, depth: dpt }),
      livePrice: Number.isFinite(extras.livePrice) ? extras.livePrice : null,
      plan: plan,
      position: position,
      regime: regime,
      marketDirection: marketDirection,
      derivatives: dv,
      flow: flow,
      pd: pd,
      depth: dpt,
      ratios: rt,
      summary: signal === 'WAIT' && reason === evaluation.reason ? evaluation.reason : reason,
      explanation: reason + ' این تصمیم از داده واقعی بایننس' + (d1 ? ' (۱ روز، ۴ ساعت، ۱ ساعت و ۱۵ دقیقه)' : ' (۴ ساعت، ۱ ساعت و ۱۵ دقیقه)') + ' و فیلترهای محافظه‌کارانه ساخته شده است. امتیاز قاعده‌محور است و احتمال موفقیت نیست.',
      supporting: support,
      conflicting: conflict,
      invalidation: invalidation,
      expiry: expiryTime.toLocaleString('fa-IR'),
      freshness: freshness,
      profile: profile,
      structureLabel: ltfStructure.trend === 'bullish' ? 'صعودی' : ltfStructure.trend === 'bearish' ? 'نزولی' : 'خنثی',
      details: { htfInd: htfInd, mtfInd: mtfInd, ltfInd: ltfInd, d1Ind: d1Ind, htfStructure: htfStructure, ltfStructure: ltfStructure }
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
      setStage('data', 'running', 'دریافت ۴ تایم‌فریم');
      const data = {};
      data['1d'] = await fetchKlines(symbol, '1d', 220);
      setStage('data', 'running', '۱ روز ✓');
      data['4h'] = await fetchKlines(symbol, '4h', 220);
      setStage('data', 'running', '۴ ساعت ✓');
      data['1h'] = await fetchKlines(symbol, '1h', 220);
      setStage('data', 'running', '۱ ساعت ✓');
      data['15m'] = await fetchKlines(symbol, '15m', 220);
      setStage('data', 'running', 'Funding / OI');
      let livePrice = null;
      try { const tick = await apiFetch('/fapi/v1/ticker/price?symbol=' + encodeURIComponent(symbol), { timeout: 8000, retries: 1 }); if (tick && Number(tick.price) > 0) livePrice = Number(tick.price); } catch (e) { livePrice = null; }
      const derivatives = await fetchDerivatives(symbol);
      setSource('klines', 'ok', 'کندل‌ها دریافت شد');
      setSource('derivatives', derivatives.ok ? 'ok' : 'bad', derivatives.ok ? 'Funding/OI دریافت شد' : 'ناموفق: ' + derivatives.notes.join(' | '));
      setStage('data', 'running', 'Order Book / Long-Short');
      let depth = null;
      try { depth = await fetchDepth(symbol); setSource('orderbook', 'ok', 'عکس‌برداری لحظه‌ای دریافت شد'); }
      catch (e) { setSource('orderbook', 'bad', 'ناموفق: ' + e.message); }
      const ratios = await fetchRatios(symbol);
      setSource('ratios', ratios.ok ? 'ok' : 'bad', ratios.ok ? 'نسبت Long/Short دریافت شد' : 'ناموفق: ' + ratios.notes.join(' | '));
      setStage('data', 'done', '۴ تایم‌فریم + مشتقه + عمق');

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
      const result = buildAnalysis(symbol, data, { derivatives: derivatives, risk: getRiskSettings(), depth: depth, ratios: ratios.ok ? ratios : null, livePrice: livePrice });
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
    ['داده زنده Binance Futures', 'active'],
    ['اسکنر چندارزی', 'active'],
    ['رتبه‌بندی نقدینگی و حجم', 'active'],
    ['تحلیل چندتایم‌فریمی (1D/4H/1H/15M)', 'partial'],
    ['تشخیص رژیم بازار', 'partial'],
    ['تحلیل نوسان (ATR)', 'partial'],
    ['تحلیل مومنتوم (RSI/EMA)', 'partial'],
    ['انتخاب‌گر خودکار استراتژی', 'dev'],
    ['Smart Money Concepts', 'partial'],
    ['متدولوژی ICT', 'dev'],
    ['BOS', 'active'],
    ['CHoCH', 'partial'],
    ['Order Block', 'display'],
    ['Breaker Block', 'dev'],
    ['Mitigation Block', 'dev'],
    ['FVG', 'display'],
    ['Inverse FVG', 'dev'],
    ['شناسایی استخر نقدینگی', 'display'],
    ['EQH / EQL', 'display'],
    ['Liquidity Sweep', 'active'],
    ['Power of Three / AMD', 'dev'],
    ['ICT پیشرفته', 'dev'],
    ['تحلیل Order Book', 'display'],
    ['Order Book Imbalance', 'display'],
    ['Footprint', 'dev'],
    ['Bid/Ask Volume', 'display'],
    ['Delta', 'display'],
    ['CVD', 'display'],
    ['Absorption', 'display'],
    ['خریدار/فروشنده تهاجمی', 'display'],
    ['Open Interest', 'display'],
    ['Funding Rate', 'display'],
    ['Liquidation', 'dev'],
    ['Volume Profile', 'display'],
    ['POC', 'display'],
    ['VAH', 'display'],
    ['VAL', 'display'],
    ['هوش فعالیت نهنگ‌ها', 'dev'],
    ['Stop Hunt', 'dev'],
    ['رفتار Market Maker', 'dev'],
    ['Divergence قیمت/حجم', 'display'],
    ['تشخیص سیگنال کاذب', 'dev'],
    ['اخبار زنده', 'dev'],
    ['Tokenomics و بنیادی', 'dev'],
    ['تحلیل همبستگی', 'dev'],
    ['کیفیت ورود', 'dev'],
    ['زمان‌بندی ورود', 'dev'],
    ['موتور ابطال معامله', 'partial'],
    ['تحلیل سناریوها', 'dev'],
    ['امتیازدهی سیگنال', 'partial'],
    ['Smart Signal Engine', 'partial'],
    ['حفاظت No-Trade', 'active'],
    ['انقضای سیگنال', 'partial'],
    ['سنجش عدم‌قطعیت', 'dev'],
    ['برآورد هزینه اجرا', 'dev'],
    ['محاسبه حجم پوزیشن', 'active'],
    ['نگهبان ریسک پورتفوی', 'dev'],
    ['حفاظت روانی', 'dev'],
    ['کنترل اهرم و ریسک', 'active'],
    ['حفاظت Drawdown', 'dev'],
    ['ممنوعیت رویدادهای اقتصادی', 'dev'],
    ['حفاظت نقدینگی بازار', 'partial'],
    ['بک‌تست تاریخی', 'partial'],
    ['Walk-forward / Out-of-sample', 'partial'],
    ['Paper Trading', 'dev'],
    ['کالیبراسیون و یادگیری مدل', 'dev'],
    ['داشبورد، هشدار، ژورنال و عملیات', 'partial']
  ];

  function renderRoadmap() {
    const grid = $('roadmapGrid');
    if (!grid) return;
    grid.innerHTML = roadmapFeatures.map(function (item, idx) {
      const cls = item[1] === 'active' ? 'done' : item[1] === 'partial' ? 'partial' : item[1] === 'display' ? 'display' : 'dev';
      return '<div class="road-item ' + cls + '"><span class="road-mark"></span><span>' + (idx + 1) + '. ' + item[0] + '</span></div>';
    }).join('');
    const count = function (k) { return roadmapFeatures.filter(function (x) { return x[1] === k; }).length; };
    setText('roadmapMeta', count('active') + ' فعال · ' + count('partial') + ' جزئی · ' + count('display') + ' فقط نمایشی · ' + count('dev') + ' غیرفعال');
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
    ['riskBalance', 'riskPercent', 'riskMaxLev'].forEach(function (id) {
      const el = $(id);
      if (el) el.addEventListener('change', saveRiskSettings);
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
    loadRiskSettings();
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
    apiFetch: apiFetch,
    parseKlines: parseKlines,
    buildAnalysis: buildAnalysis,
    delay: delay,
    getState: function () { return JSON.parse(JSON.stringify({ version: state.connection, running: state.running })); }
  });
})();
