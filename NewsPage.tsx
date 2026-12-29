import { useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import type { Language, NewsItem } from '../lib/engines/types.ts';
import { fmtTimeAgo } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { Panel, StatusText } from '../components/ui.tsx';

export function NewsPage({
  lang,
  news,
  health,
  lastUpdated,
  onRefresh,
}: {
  lang: Language;
  news: NewsItem[];
  health: Array<{ source: string; ok: boolean; count: number; lastUpdated: number; error?: string }>;
  lastUpdated: number | null;
  onRefresh: () => void;
}) {
  const [cat, setCat] = useState<string>('all');
  const [sent, setSent] = useState<string>('all');

  const filtered = news.filter((n) => {
    if (cat !== 'all' && n.category !== cat) return false;
    if (sent !== 'all' && n.sentiment !== sent) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <Panel
        title={tr(lang, 'مرکز اخبار زنده کریپتو و اطلاعیه‌های بایننس', 'Live Crypto News & Binance Announcements')}
        meta={`${tr(lang, 'آخرین به‌روزرسانی', 'Last updated')}: ${fmtTimeAgo(lastUpdated, lang)}`}
        action={
          <button
            onClick={onRefresh}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#1F2A3C] bg-[#161E2E] px-3 text-xs text-[#E5E9F0] hover:bg-[#1E293B]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {tr(lang, 'تازه‌سازی', 'Refresh')}
          </button>
        }
      >
        <div className="mb-3 flex flex-wrap gap-2 text-xs text-[#9AA5B8]">
          {health.map((h) => (
            <span key={h.source}>
              {h.source}: <StatusText status={h.ok ? 'ACTIVE' : 'UNAVAILABLE'} /> ({h.count})
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#0E141F] p-1">
            {['all', 'binance', 'etf', 'regulation', 'macro', 'crypto'].map((c) => (
              <button
                key={c}
                onClick={() => setCat(c)}
                className={`min-h-[36px] rounded-md px-2.5 text-xs font-medium whitespace-nowrap ${
                  cat === c ? 'bg-[#2F81F7] text-white' : 'text-[#9AA5B8] hover:text-white'
                }`}
              >
                {c === 'all' ? tr(lang, 'همه', 'All') : c.toUpperCase()}
              </button>
            ))}
          </div>
          <select
            value={sent}
            onChange={(e) => setSent(e.target.value)}
            className="min-h-[40px] rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 text-xs text-[#E5E9F0]"
          >
            <option value="all">{tr(lang, 'همه احساسات', 'All Sentiment')}</option>
            <option value="bullish">BULLISH</option>
            <option value="bearish">BEARISH</option>
            <option value="neutral">NEUTRAL</option>
          </select>
        </div>
      </Panel>

      <Panel title={`${tr(lang, 'اخبار فیلترشده', 'Live Feed')} (${filtered.length})`}>
        <div className="divide-y divide-[#1A2434]">
          {filtered.map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-start justify-between gap-3 py-3 transition-colors hover:bg-[#161E2E]/50"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#E5E9F0]">{item.title}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6C788E]">
                  <span className="text-[#9AA5B8]">{item.source}</span>
                  <span>·</span>
                  <span>{new Date(item.publishedAt).toLocaleString()}</span>
                  <span>·</span>
                  <span>{item.coins.join(', ')}</span>
                  <span>·</span>
                  <span className={item.impact === 'high' ? 'text-[#F59E0B]' : ''}>
                    Impact: {item.impact.toUpperCase()}
                  </span>
                  <span>·</span>
                  <StatusText status={item.sentiment} />
                  <span>·</span>
                  <span className={item.verification === 'CONFIRMED' ? 'text-[#22C55E]' : 'text-[#9AA5B8]'}>
                    {item.verification}
                  </span>
                </div>
              </div>
              <ExternalLink className="mt-1 h-4 w-4 shrink-0 text-[#6C788E]" />
            </a>
          ))}
          {filtered.length === 0 && (
            <p className="py-6 text-center text-xs text-[#6C788E]">{tr(lang, 'خبری با این فیلتر پیدا نشد.', 'No news matched this filter.')}</p>
          )}
        </div>
      </Panel>
    </div>
  );
}
