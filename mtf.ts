import type { Candle, MTFEntry, Timeframe } from './types.ts';
import { analyzeIndicators } from './indicators.ts';
import { analyzeSMC } from './smc.ts';

export const MTF_STRUCTURE: Array<{ tf: Timeframe; roleEn: string; roleFa: string }> = [
  { tf: '1d', roleEn: 'Main direction', roleFa: 'جهت اصلی بازار' },
  { tf: '4h', roleEn: 'Major structure', roleFa: 'ساختار اصلی' },
  { tf: '1h', roleEn: 'Trading setup', roleFa: 'ستاپ معاملاتی' },
  { tf: '15m', roleEn: 'Entry confirmation', roleFa: 'تأیید ورود' },
  { tf: '5m', roleEn: 'Precise execution', roleFa: 'اجرای دقیق' },
  { tf: '1m', roleEn: 'Optional refinement', roleFa: 'اصلاح اختیاری ورود' },
];

export function evaluateMTFEntry(tf: Timeframe, role: string, candles: Candle[]): MTFEntry {
  if (candles.length < 30) {
    return {
      timeframe: tf,
      role,
      bias: 'neutral',
      price: candles[candles.length - 1]?.close || 0,
      ema20: null,
      ema50: null,
      rsi: null,
      lastBos: 'N/A',
      zone: 'N/A',
    };
  }
  const ind = analyzeIndicators(candles);
  const smc = analyzeSMC(candles, tf);
  const price = candles[candles.length - 1].close;

  // Combine indicator bias + SMC structure trend (never single-indicator)
  let score = 0;
  if (ind.bias === 'bullish') score += 1;
  else if (ind.bias === 'bearish') score -= 1;
  if (smc.trend === 'bullish') score += 1;
  else if (smc.trend === 'bearish') score -= 1;

  const bias: MTFEntry['bias'] = score >= 1 ? 'bullish' : score <= -1 ? 'bearish' : 'neutral';

  return {
    timeframe: tf,
    role,
    bias,
    price,
    ema20: ind.latest.ema20,
    ema50: ind.latest.ema50,
    rsi: ind.latest.rsi14,
    lastBos: smc.summary.lastBos
      ? `${smc.summary.lastBos.direction.toUpperCase()} @ ${smc.summary.lastBos.price.toFixed(4)}`
      : 'None',
    zone: smc.premiumDiscount?.zone || 'N/A',
  };
}

export function computeMTFAlignment(entries: MTFEntry[]) {
  const weights: Record<string, number> = {
    '1d': 3,
    '4h': 3,
    '1h': 2,
    '15m': 2,
    '5m': 1,
    '1m': 0.5,
  };
  let bull = 0;
  let bear = 0;
  let total = 0;
  for (const e of entries) {
    const w = weights[e.timeframe] ?? 1;
    total += w;
    if (e.bias === 'bullish') bull += w;
    else if (e.bias === 'bearish') bear += w;
  }
  const net = total > 0 ? (bull - bear) / total : 0;
  const overall: 'bullish' | 'bearish' | 'neutral' =
    net >= 0.35 ? 'bullish' : net <= -0.35 ? 'bearish' : 'neutral';
  const agreementPct = Math.round(Math.abs(net) * 100);
  return { overall, agreementPct, bullWeight: bull, bearWeight: bear, totalWeight: total };
}
