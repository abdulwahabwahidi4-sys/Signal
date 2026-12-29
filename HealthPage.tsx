import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Language } from '../lib/engines/types.ts';
import type { WsStatus } from '../hooks/useBinanceStream.ts';
import { fmtTimeAgo } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { ErrorNote, LoadingBlock, MetricBlock, Panel, StatusText } from '../components/ui.tsx';

export function HealthPage({
  lang,
  wsStatus,
  wsLastMessage,
  wsReconnects,
}: {
  lang: Language;
  wsStatus: WsStatus;
  wsLastMessage: number | null;
  wsReconnects: number;
}) {
  const [health, setHealth] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Health check failed');
      setHealth(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to run diagnostics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  return (
    <div className="space-y-4">
      <Panel
        title={tr(lang, 'مانیتورینگ اتصالات و سلامت سیستم', 'Connection & System Health Diagnostics')}
        meta={health ? `${tr(lang, 'بررسی‌شده در', 'Checked')}: ${new Date(health.checkedAt).toLocaleTimeString()}` : undefined}
        action={
          <button
            onClick={loadHealth}
            disabled={loading}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#2F81F7] px-3 text-xs font-medium text-white hover:bg-[#256ED8] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {tr(lang, 'تست مجدد', 'Re-test')}
          </button>
        }
      >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricBlock
            label={tr(lang, 'وب‌سوکت مرورگر', 'Browser WebSocket')}
            value={wsStatus.toUpperCase()}
            sub={`Last msg: ${fmtTimeAgo(wsLastMessage, lang)} · Reconnects: ${wsReconnects}`}
            tone={wsStatus === 'connected' ? 'bull' : wsStatus === 'reconnecting' ? 'warn' : 'bear'}
          />
          <MetricBlock
            label="Binance Spot REST"
            value={health?.binance?.spotRest?.ok ? 'ACTIVE' : 'OFFLINE'}
            sub={health?.binance?.spotRest ? `${health.binance.spotRest.latencyMs}ms` : '—'}
            tone={health?.binance?.spotRest?.ok ? 'bull' : 'bear'}
          />
          <MetricBlock
            label="Binance Futures REST"
            value={health?.binance?.futuresRest?.ok ? 'ACTIVE' : 'OFFLINE'}
            sub={health?.binance?.futuresRest ? `${health.binance.futuresRest.latencyMs}ms` : '—'}
            tone={health?.binance?.futuresRest?.ok ? 'bull' : 'bear'}
          />
          <MetricBlock
            label="Server WS Probe (Futures)"
            value={health?.binance?.futuresWs?.ok ? 'ACTIVE' : 'OFFLINE'}
            sub={health?.binance?.futuresWs ? `${health.binance.futuresWs.latencyMs}ms` : '—'}
            tone={health?.binance?.futuresWs?.ok ? 'bull' : 'bear'}
          />
        </div>
      </Panel>

      {error && <ErrorNote message={error} onRetry={loadHealth} />}
      {loading && !health ? (
        <Panel><LoadingBlock rows={6} /></Panel>
      ) : (
        health && (
          <Panel title={tr(lang, 'گزارش صادقانه وضعیت ماژول‌ها و محدودیت‌ها', 'Honest Feature Status Report')}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-xs">
                <thead>
                  <tr className="border-b border-[#1A2434] text-[#6C788E]">
                    <th className="py-2 text-start font-medium">{tr(lang, 'قابلیت / ماژول', 'Feature / Module')}</th>
                    <th className="py-2 text-start font-medium">{tr(lang, 'وضعیت واقعی', 'Status')}</th>
                    <th className="py-2 text-start font-medium">{tr(lang, 'توضیح منبع / محدودیت', 'Source / Note')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A2434]">
                  {health.features.map((f: any) => (
                    <tr key={f.name}>
                      <td className="py-2.5 font-medium text-[#E5E9F0]">{f.name}</td>
                      <td className="py-2.5">
                        <StatusText status={f.status} />
                      </td>
                      <td className="py-2.5 text-[#9AA5B8]">{f.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}
    </div>
  );
}
