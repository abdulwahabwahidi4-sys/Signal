import { sanitizeExternalUrl } from './security.ts';

export interface NewsItem {
  id: string;
  title: string;
  source: string;
  category: 'crypto' | 'binance' | 'regulation' | 'etf' | 'macro' | 'market';
  publishedAt: string;
  url: string;
  coins: string[];
  impact: 'high' | 'medium' | 'low';
  sentiment: 'bullish' | 'bearish' | 'neutral';
  verification: 'CONFIRMED' | 'REPORTED';
}

export interface EconomicEvent {
  id: string;
  title: string;
  country: string;
  date: string;
  impact: 'High' | 'Medium' | 'Low' | 'Holiday';
  forecast: string;
  previous: string;
  source: string;
}

export interface NewsHealth {
  source: string;
  ok: boolean;
  count: number;
  lastUpdated: number;
  error?: string;
}

const NEWS_CACHE: { items: NewsItem[]; health: NewsHealth[]; fetchedAt: number } = {
  items: [],
  health: [],
  fetchedAt: 0,
};

const CAL_CACHE: { events: EconomicEvent[]; ok: boolean; error?: string; fetchedAt: number } = {
  events: [],
  ok: false,
  fetchedAt: 0,
};

const FNG_CACHE: { data: any[]; ok: boolean; error?: string; fetchedAt: number } = {
  data: [],
  ok: false,
  fetchedAt: 0,
};

function stripCdataAndHtml(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? stripCdataAndHtml(m[1]) : '';
}

function classifyText(title: string): {
  category: NewsItem['category'];
  coins: string[];
  impact: NewsItem['impact'];
  sentiment: NewsItem['sentiment'];
} {
  const lower = title.toLowerCase();
  const coins: string[] = [];
  if (/\b(btc|bitcoin)\b/.test(lower)) coins.push('BTC');
  if (/\b(eth|ethereum)\b/.test(lower)) coins.push('ETH');
  if (/\b(bnb|binance coin)\b/.test(lower)) coins.push('BNB');
  if (/\b(sol|solana)\b/.test(lower)) coins.push('SOL');
  if (/\b(xrp|ripple)\b/.test(lower)) coins.push('XRP');
  if (/\b(doge|dogecoin)\b/.test(lower)) coins.push('DOGE');
  if (/\b(ada|cardano)\b/.test(lower)) coins.push('ADA');
  if (!coins.length) coins.push('MARKET');

  let category: NewsItem['category'] = 'crypto';
  if (/\b(sec|cftc|regulat|lawsuit|ban|bill|congress|senate|tax|MiCA|court|compliance)\b/.test(lower)) {
    category = 'regulation';
  } else if (/\b(etf|blackrock|fidelity|grayscale|inflow|outflow)\b/.test(lower)) {
    category = 'etf';
  } else if (/\b(fed|fomc|cpi|inflation|interest rate|powell|payroll|nfp|gdp|treasury|jobs)\b/.test(lower)) {
    category = 'macro';
  } else if (/\b(binance)\b/.test(lower)) {
    category = 'binance';
  }

  let impact: NewsItem['impact'] = 'low';
  if (
    category === 'macro' ||
    /\b(etf|sec|fed|fomc|cpi|hack|exploit|delist|bankrupt|rate cut|rate hike|approve|reject|all-time high|ath|crash|surge)\b/.test(lower)
  ) {
    impact = 'high';
  } else if (coins.includes('BTC') || coins.includes('ETH') || category === 'regulation' || category === 'binance') {
    impact = 'medium';
  }

  const bullWords = ['surge', 'rally', 'soar', 'breakout', 'approve', 'inflow', 'bullish', 'record high', 'ath', 'gain', 'jump', 'launch', 'list', 'adopt', 'cut rate', 'dovish', 'rebound'];
  const bearWords = ['crash', 'plunge', 'drop', 'fall', 'slump', 'hack', 'exploit', 'lawsuit', 'sue', 'delist', 'outflow', 'bearish', 'ban', 'reject', 'bankrupt', 'hawkish', 'liquidation', 'sell-off', 'warning'];

  let score = 0;
  for (const w of bullWords) if (lower.includes(w)) score += 1;
  for (const w of bearWords) if (lower.includes(w)) score -= 1;

  const sentiment: NewsItem['sentiment'] = score > 0 ? 'bullish' : score < 0 ? 'bearish' : 'neutral';
  return { category, coins, impact, sentiment };
}

async function fetchRss(name: string, url: string): Promise<{ items: NewsItem[]; health: NewsHealth }> {
  const now = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'AI-Trading-Pro-V9/1.0' },
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    const itemBlocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
    const items: NewsItem[] = [];
    for (let i = 0; i < Math.min(itemBlocks.length, 15); i++) {
      const b = itemBlocks[i];
      const title = extractTag(b, 'title');
      const link = sanitizeExternalUrl(extractTag(b, 'link'));
      const pubDate = extractTag(b, 'pubDate');
      if (!title || !link) continue;
      const cls = classifyText(title);
      items.push({
        id: `${name}-${i}-${title.slice(0, 16)}`,
        title,
        source: name,
        category: cls.category,
        publishedAt: pubDate ? new Date(pubDate).toISOString() : new Date(now).toISOString(),
        url: link,
        coins: cls.coins,
        impact: cls.impact,
        sentiment: cls.sentiment,
        verification: 'REPORTED',
      });
    }
    return {
      items,
      health: { source: name, ok: true, count: items.length, lastUpdated: now },
    };
  } catch (err: any) {
    return {
      items: [],
      health: { source: name, ok: false, count: 0, lastUpdated: now, error: err?.message || 'Fetch error' },
    };
  }
}

async function fetchBinanceAnnouncements(): Promise<{ items: NewsItem[]; health: NewsHealth }> {
  const now = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(
      'https://www.binance.com/bapi/composite/v1/public/cms/article/list/query?type=1&pageNo=1&pageSize=5',
      {
        signal: controller.signal,
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'Mozilla/5.0',
        },
      },
    );
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json: any = await res.json();
    const catalogs = json?.data?.catalogs || [];
    const items: NewsItem[] = [];
    for (const cat of catalogs.slice(0, 3)) {
      const articles = cat?.articles || [];
      for (const art of articles.slice(0, 6)) {
        const title = String(art.title || '').trim();
        const code = String(art.code || '').trim();
        if (!title || !code) continue;
        const url = `https://www.binance.com/en/support/announcement/${encodeURIComponent(code)}`;
        const cls = classifyText(`Binance ${title}`);
        items.push({
          id: `binance-${art.id || code}`,
          title,
          source: 'Binance Official',
          category: 'binance',
          publishedAt: art.releaseDate ? new Date(Number(art.releaseDate)).toISOString() : new Date(now).toISOString(),
          url,
          coins: cls.coins,
          impact: /\b(delist|listing|will list|perp|futures|maintenance|upgrade)\b/i.test(title) ? 'high' : 'medium',
          sentiment: cls.sentiment,
          verification: 'CONFIRMED',
        });
      }
    }
    return {
      items,
      health: { source: 'Binance Announcements', ok: true, count: items.length, lastUpdated: now },
    };
  } catch (err: any) {
    return {
      items: [],
      health: { source: 'Binance Announcements', ok: false, count: 0, lastUpdated: now, error: err?.message || 'Fetch error' },
    };
  }
}

export async function getNewsFeed() {
  const now = Date.now();
  if (NEWS_CACHE.items.length > 0 && now - NEWS_CACHE.fetchedAt < 3 * 60_000) {
    return { items: NEWS_CACHE.items, health: NEWS_CACHE.health, fetchedAt: NEWS_CACHE.fetchedAt };
  }

  const results = await Promise.all([
    fetchBinanceAnnouncements(),
    fetchRss('CoinDesk', 'https://www.coindesk.com/arc/outboundfeeds/rss/'),
    fetchRss('Cointelegraph', 'https://cointelegraph.com/rss'),
    fetchRss('Decrypt', 'https://decrypt.co/feed'),
  ]);

  const items = results
    .flatMap((r) => r.items)
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

  const health = results.map((r) => r.health);
  if (items.length > 0) {
    NEWS_CACHE.items = items;
    NEWS_CACHE.health = health;
    NEWS_CACHE.fetchedAt = now;
  }
  return { items: NEWS_CACHE.items, health, fetchedAt: now };
}

export async function getEconomicCalendar() {
  const now = Date.now();
  if (CAL_CACHE.events.length > 0 && now - CAL_CACHE.fetchedAt < 10 * 60_000) {
    return { events: CAL_CACHE.events, ok: CAL_CACHE.ok, source: 'ForexFactory Weekly Feed', fetchedAt: CAL_CACHE.fetchedAt };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
      signal: controller.signal,
      headers: { 'User-Agent': 'AI-Trading-Pro-V9/1.0' },
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any[] = await res.json();
    const events: EconomicEvent[] = (Array.isArray(data) ? data : []).map((e, idx) => ({
      id: `ff-${idx}-${e.date}`,
      title: String(e.title || ''),
      country: String(e.country || ''),
      date: String(e.date || ''),
      impact: (['High', 'Medium', 'Low', 'Holiday'].includes(e.impact) ? e.impact : 'Low') as EconomicEvent['impact'],
      forecast: String(e.forecast || ''),
      previous: String(e.previous || ''),
      source: 'ForexFactory',
    }));
    CAL_CACHE.events = events;
    CAL_CACHE.ok = true;
    CAL_CACHE.error = undefined;
    CAL_CACHE.fetchedAt = now;
    return { events, ok: true, source: 'ForexFactory Weekly Feed', fetchedAt: now };
  } catch (err: any) {
    CAL_CACHE.ok = false;
    CAL_CACHE.error = err?.message || 'Calendar fetch error';
    return {
      events: CAL_CACHE.events,
      ok: false,
      error: CAL_CACHE.error,
      source: 'ForexFactory Weekly Feed',
      fetchedAt: now,
    };
  }
}

export async function getFearAndGreed() {
  const now = Date.now();
  if (FNG_CACHE.data.length > 0 && now - FNG_CACHE.fetchedAt < 10 * 60_000) {
    return { data: FNG_CACHE.data, ok: FNG_CACHE.ok, source: 'Alternative.me', fetchedAt: FNG_CACHE.fetchedAt };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch('https://api.alternative.me/fng/?limit=7', {
      signal: controller.signal,
      headers: { 'User-Agent': 'AI-Trading-Pro-V9/1.0' },
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json: any = await res.json();
    const data = (json?.data || []).map((d: any) => ({
      value: Number(d.value),
      classification: String(d.value_classification),
      timestamp: Number(d.timestamp) * 1000,
    }));
    FNG_CACHE.data = data;
    FNG_CACHE.ok = true;
    FNG_CACHE.error = undefined;
    FNG_CACHE.fetchedAt = now;
    return { data, ok: true, source: 'Alternative.me', fetchedAt: now };
  } catch (err: any) {
    return { data: FNG_CACHE.data, ok: false, error: err?.message || 'FNG fetch error', source: 'Alternative.me', fetchedAt: now };
  }
}
