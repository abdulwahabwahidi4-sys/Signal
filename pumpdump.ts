/* Adapted and upgraded from the user's existing Signal/pumpdump.js repository module.
   Rule-based abnormal activity detector on real Binance USDT-M data.
   Scores are NOT probabilities and output is NOT an entry signal. */
import type { Candle } from './types.ts';
import { calcATR } from './indicators.ts';

function mean(arr: number[]): number {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export interface PumpDumpResult {
  active: boolean;
  type: 'pump' | 'dump' | 'none';
  score: number;
  volRatio: number;
  ret15mPct: number;
  ret1hPct: number;
  moveAtr: number;
  note: string;
}

export function detectPumpDump(candles: Candle[], change24hPct = 0): PumpDumpResult {
  const empty: PumpDumpResult = {
    active: false,
    type: 'none',
    score: 0,
    volRatio: 1,
    ret15mPct: 0,
    ret1hPct: 0,
    moveAtr: 0,
    note: 'Normal volume and price velocity',
  };
  if (candles.length < 30) return empty;
  const n = candles.length;
  const last = candles[n - 1];
  const atrArr = calcATR(candles, 14);
  const atr = atrArr[n - 1];
  if (!atr || atr <= 0 || last.close <= 0) return empty;

  const prevVol = mean(candles.slice(Math.max(0, n - 21), n - 1).map((c) => c.volume));
  if (!(prevVol > 0)) return empty;
  const volRatio = last.volume / prevVol;
  const volBoost = Math.max(volRatio, mean([last.volume, candles[n - 2].volume]) / prevVol);

  const ret15 = (last.close / candles[n - 2].close - 1) * 100;
  const ret1h = n >= 5 ? (last.close / candles[n - 5].close - 1) * 100 : ret15;
  const moveAtr = n >= 5 ? (last.close - candles[n - 5].close) / atr : (last.close - candles[n - 2].close) / atr;
  const avgRange = mean(candles.slice(Math.max(0, n - 21), n - 1).map((c) => c.high - c.low));
  const rangeRatio = avgRange > 0 ? (last.high - last.low) / avgRange : 1;
  const hh = Math.max(...candles.slice(Math.max(0, n - 21), n - 1).map((c) => c.high));
  const ll = Math.min(...candles.slice(Math.max(0, n - 21), n - 1).map((c) => c.low));

  const last3 = candles.slice(n - 3);
  const sv = last3.reduce((a, c) => a + c.volume, 0);
  const sd = last3.reduce((a, c) => a + (2 * c.takerBuyBase - c.volume), 0);
  const delta3 = sv > 0 ? sd / sv : 0;

  const scoreDir = (dir: 'pump' | 'dump') => {
    const up = dir === 'pump';
    const s = up ? 1 : -1;
    let total = 0;
    total += clamp(((volBoost - 1) / 4) * 30, 0, 30);
    total += clamp(((s * moveAtr) / 3) * 25, 0, 25);
    total += (up ? last.close > hh : last.close < ll) ? 15 : 0;
    total += clamp(((s * delta3) / 0.5) * 10, 0, 10);
    total += clamp(((rangeRatio - 1) / 2) * 10, 0, 10) * (s * ret15 > 0 ? 1 : 0);
    total += clamp(((s * change24hPct) / 20) * 10, 0, 10);
    return Math.round(total);
  };

  const pumpScore = scoreDir('pump');
  const dumpScore = scoreDir('dump');
  const dir: 'pump' | 'dump' = pumpScore >= dumpScore ? 'pump' : 'dump';
  const bestScore = Math.max(pumpScore, dumpScore);
  const active = bestScore >= 45 && volBoost >= 2;

  return {
    active,
    type: active ? dir : 'none',
    score: bestScore,
    volRatio: Number(volBoost.toFixed(2)),
    ret15mPct: Number(ret15.toFixed(2)),
    ret1hPct: Number(ret1h.toFixed(2)),
    moveAtr: Number(moveAtr.toFixed(2)),
    note: active
      ? `Abnormal ${dir.toUpperCase()} activity alert (${volBoost.toFixed(1)}× vol, ${ret1h >= 0 ? '+' : ''}${ret1h.toFixed(2)}% 1h) — alert only, not an entry signal`
      : 'Normal volume and price velocity',
  };
}
