import { useEffect, useRef, useState } from 'react';
import type { Candle, MarketType, Timeframe } from '../lib/engines/types.ts';

export type WsStatus = 'connecting' | 'connected' | 'reconnecting' | 'error';

interface StreamState {
  livePrice: number | null;
  liveCandle: Candle | null;
  status: WsStatus;
  lastMessageAt: number | null;
  reconnectCount: number;
}

export function useBinanceStream(
  symbol: string,
  market: MarketType,
  timeframe: Timeframe,
): StreamState {
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [liveCandle, setLiveCandle] = useState<Candle | null>(null);
  const [status, setStatus] = useState<WsStatus>('connecting');
  const [lastMessageAt, setLastMessageAt] = useState<number | null>(null);
  const [reconnectCount, setReconnectCount] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptsRef = useRef(0);

  useEffect(() => {
    let active = true;
    attemptsRef.current = 0;
    setLivePrice(null);
    setLiveCandle(null);
    setStatus('connecting');

    const streamSym = symbol.toLowerCase();
    const base =
      market === 'futures'
        ? 'wss://fstream.binance.com/stream?streams='
        : 'wss://stream.binance.com:9443/stream?streams=';
    const url = `${base}${streamSym}@miniTicker/${streamSym}@kline_${timeframe}`;

    const connect = () => {
      if (!active) return;
      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!active) return;
          attemptsRef.current = 0;
          setStatus('connected');
        };

        ws.onmessage = (ev) => {
          if (!active) return;
          try {
            const parsed = JSON.parse(ev.data);
            const stream = String(parsed?.stream || '');
            const d = parsed?.data;
            if (!d) return;
            setLastMessageAt(Date.now());

            if (stream.endsWith('@miniTicker')) {
              const p = Number(d.c);
              if (Number.isFinite(p) && p > 0) setLivePrice(p);
            } else if (stream.includes('@kline_')) {
              const k = d.k;
              if (!k) return;
              const candle: Candle = {
                openTime: Number(k.t),
                time: Math.floor(Number(k.t) / 1000),
                open: Number(k.o),
                high: Number(k.h),
                low: Number(k.l),
                close: Number(k.c),
                volume: Number(k.v),
                closeTime: Number(k.T),
                quoteVolume: Number(k.q),
                trades: Number(k.n),
                takerBuyBase: Number(k.V),
                takerBuyQuote: Number(k.Q),
                isClosed: Boolean(k.x),
              };
              setLiveCandle(candle);
              setLivePrice(candle.close);
            }
          } catch {
            // ignore malformed frame
          }
        };

        ws.onerror = () => {
          if (!active) return;
          setStatus('error');
        };

        ws.onclose = () => {
          if (!active) return;
          attemptsRef.current += 1;
          setReconnectCount((c) => c + 1);
          setStatus('reconnecting');
          const delay = Math.min(15_000, 1000 * Math.pow(1.6, attemptsRef.current));
          retryRef.current = setTimeout(connect, delay);
        };
      } catch {
        setStatus('error');
      }
    };

    connect();

    return () => {
      active = false;
      if (retryRef.current) clearTimeout(retryRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [symbol, market, timeframe]);

  return { livePrice, liveCandle, status, lastMessageAt, reconnectCount };
}
