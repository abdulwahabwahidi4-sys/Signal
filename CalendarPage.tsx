import { useState } from 'react';
import type { EconomicEvent, Language } from '../lib/engines/types.ts';
import { tr } from '../lib/i18n.ts';
import { Panel, StatusText } from '../components/ui.tsx';

export function CalendarPage({
  lang,
  events,
  source,
  ok,
}: {
  lang: Language;
  events: EconomicEvent[];
  source: string;
  ok: boolean;
}) {
  const [impactFilter, setImpactFilter] = useState<'ALL' | 'High' | 'Medium' | 'Low'>('ALL');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');

  const countries = Array.from(new Set(events.map((e) => e.country))).sort();
  const filtered = events.filter((e) => {
    if (impactFilter !== 'ALL' && e.impact !== impactFilter) return false;
    if (countryFilter !== 'ALL' && e.country !== countryFilter) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <Panel
        title={tr(lang, 'تقویم اقتصادی جهانی (Fed / CPI / نرخ بهره / اشتغال)', 'Global Economic Calendar')}
        meta={`${tr(lang, 'منبع', 'Source')}: ${source} · ${ok ? 'ACTIVE' : 'UNAVAILABLE'}`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-[#0E141F] p-1">
            {(['ALL', 'High', 'Medium', 'Low'] as const).map((imp) => (
              <button
                key={imp}
                onClick={() => setImpactFilter(imp)}
                className={`min-h-[38px] rounded-md px-3 text-xs font-medium whitespace-nowrap ${
                  impactFilter === imp ? 'bg-[#2F81F7] text-white' : 'text-[#9AA5B8] hover:text-white'
                }`}
              >
                {imp === 'ALL' ? tr(lang, 'همه', 'All') : imp}
              </button>
            ))}
          </div>
          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="min-h-[40px] rounded-lg border border-[#1F2A3C] bg-[#0E141F] px-3 text-xs text-[#E5E9F0]"
          >
            <option value="ALL">{tr(lang, 'همه کشورها', 'All Countries')}</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </Panel>

      <Panel title={`${tr(lang, 'رویدادهای هفته جاری', 'This Week Events')} (${filtered.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-xs">
            <thead>
              <tr className="border-b border-[#1A2434] text-[#6C788E]">
                <th className="py-2 text-start font-medium">{tr(lang, 'زمان', 'Date / Time')}</th>
                <th className="py-2 text-start font-medium">{tr(lang, 'ارز / کشور', 'Currency')}</th>
                <th className="py-2 text-start font-medium">{tr(lang, 'رویداد', 'Event')}</th>
                <th className="py-2 text-center font-medium">{tr(lang, 'تأثیر', 'Impact')}</th>
                <th className="py-2 text-end font-medium">{tr(lang, 'پیش‌بینی', 'Forecast')}</th>
                <th className="py-2 text-end font-medium">{tr(lang, 'قبلی', 'Previous')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A2434]">
              {filtered.map((e) => (
                <tr key={e.id} className="hover:bg-[#161E2E]/50">
                  <td className="py-2.5 font-mono-num text-[#9AA5B8]">
                    {e.date ? new Date(e.date).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                  </td>
                  <td className="py-2.5 font-mono-num font-semibold text-[#E5E9F0]">{e.country}</td>
                  <td className="py-2.5 text-[#E5E9F0]">{e.title}</td>
                  <td className="py-2.5 text-center">
                    <StatusText
                      status={e.impact === 'High' ? 'SHORT' : e.impact === 'Medium' ? 'WATCHLIST' : 'NEUTRAL'}
                    />
                    <span className="sr-only">{e.impact}</span>
                  </td>
                  <td className="py-2.5 text-end font-mono-num text-[#E5E9F0]">{e.forecast || '—'}</td>
                  <td className="py-2.5 text-end font-mono-num text-[#9AA5B8]">{e.previous || '—'}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#6C788E]">
                    {tr(lang, 'رویدادی یافت نشد.', 'No calendar events found.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
