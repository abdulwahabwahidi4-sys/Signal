/* Adapted from user's existing Signal/backtest.js module.
   Evaluates historical simulated trades on real Binance candles.
   Results describe past simulated trades ONLY, never live performance guarantees. */
import type { Candle } from './types.ts';
import { calcATR, calcEMA, calcRSI } from './indicators.ts';

export interface BacktestStats {
  variant: string;
  trades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  totalReturnPct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  avgR: number;
}

export function runQuickBacktest(candles: Candle[], feePct = 0.05): BacktestStats[] {
  if (candles.length < 120) return [];
  const closes = candles.map((c) => c.close);
  const ema20 = calcEMA(closes, 20);
  const ema50 = calcEMA(closes, 50);
  const rsi14 = calcRSI(closes, 14);
  const atr14 = calcATR(candles, 14);

  const runVariant = (variant: string, requireVol: boolean, requireTrendAlign: boolean): BacktestStats => {
    let wins = 0;
    let losses = 0;
    let equity = 100;
    let peak = 100;
    let maxDd = 0;
    let grossWin = 0;
    let grossLoss = 0;
    const rs: number[] = [];

    let i = 55;
    while (i < candles.length - 12) {
      const e20 = ema20[i];
      const e50 = ema50[i];
      const rsi = rsi14[i];
      const atr = atr14[i];
      if (!e20 || !e50 || !rsi || !atr || atr <= 0) {
        i++;
        continue;
      }

      const avgVol = candles.slice(i - 20, i).reduce((a, c) => a + c.volume, 0) / 20;
      const volOk = !requireVol || candles[i].volume > avgVol * 1.15;

      let side: 'LONG' | 'SHORT' | null = null;
      const trendUp = e20 > e50;
      const trendDown = e20 < e50;

      if (trendUp && rsi > 42 && rsi < 64 && candles[i].close > e20 && (!requireTrendAlign || candles[i].close > candles[i - 10].close) && volOk) {
        side = 'LONG';
      } else if (trendDown && rsi > 36 && rsi < 58 && candles[i].close < e20 && (!requireTrendAlign || candles[i].close < candles[i - 10].close) && volOk) {
        side = 'SHORT';
      }

      if (!side) {
        i++;
        continue;
      }

      const entry = candles[i].close;
      const slDist = atr * 1.5;
      const tpDist = atr * 2.6;
      const sl = side === 'LONG' ? entry - slDist : entry + slDist;
      const tp = side === 'LONG' ? entry + tpDist : entry - tpDist;

      let exitPrice = candles[Math.min(candles.length - 1, i + 20)].close;
      let exitIdx = Math.min(candles.length - 1, i + 20);
      for (let j = i + 1; j < Math.min(candles.length, i + 21); j++) {
        if (side === 'LONG') {
          if (candles[j].low <= sl) { exitPrice = sl; exitIdx = j; break; }
          if (candles[j].high >= tp) { exitPrice = tp; exitIdx = j; break; }
        } else {
          if (candles[j].high >= sl) { exitPrice = sl; exitIdx = j; break; }
          if (candles[j].low <= tp) { exitPrice = tp; exitIdx = j; break; }
        }
      }

      const rawPct = side === 'LONG' ? (exitPrice - entry) / entry : (entry - exitPrice) / entry;
      const netPct = rawPct - (feePct / 100) * 2;
      const rVal = netPct / (slDist / entry);
      rs.push(rVal);

      // 1% fixed risk simulation
      const eqChange = equity * (rVal * 0.01);
      equity += eqChange;
      if (equity > peak) peak = equity;
      const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
      if (dd > maxDd) maxDd = dd;

      if (netPct > 0) {
        wins++;
        grossWin += netPct;
      } else {
        losses++;
        grossLoss += Math.abs(netPct);
      }

      i = exitIdx + 1;
    }

    const total = wins + losses;
    return {
      variant,
      trades: total,
      wins,
      losses,
      winRatePct: total > 0 ? (wins / total) * 100 : 0,
      totalReturnPct: equity - 100,
      profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 9.99 : 0,
      maxDrawdownPct: maxDd,
      avgR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : 0,
    };
  };

  return [
    runVariant('EMA20/50 + RSI Baseline', false, false),
    runVariant('+ Volume Filter (>1.15× MA)', true, false),
    runVariant('+ Momentum & Volume Filter', true, true),
  ];
}
