import type { Candle, VolumeProfileAnalysis, VolumeProfileLevel } from './types.ts';

export function analyzeVolumeProfile(
  candles: Candle[],
  mode: 'visible' | 'fixed' | 'session' = 'visible',
  startIndex?: number,
  endIndex?: number,
  rows = 24,
): VolumeProfileAnalysis {
  if (!candles.length) {
    return {
      mode,
      rangeStartIndex: 0,
      rangeEndIndex: 0,
      rangeStartTime: 0,
      rangeEndTime: 0,
      poc: 0,
      vah: 0,
      val: 0,
      totalVolume: 0,
      valueAreaVolumePct: 0,
      levels: [],
      hvn: [],
      lvn: [],
      developingPoc: [],
      sourceNote: 'No candle data available.',
    };
  }

  let sIdx = 0;
  let eIdx = candles.length - 1;

  if (mode === 'session') {
    const lastDay = Math.floor(candles[candles.length - 1].openTime / 86_400_000);
    const firstOfDay = candles.findIndex((c) => Math.floor(c.openTime / 86_400_000) === lastDay);
    sIdx = firstOfDay >= 0 ? firstOfDay : Math.max(0, candles.length - 96);
  } else if (mode === 'fixed' && typeof startIndex === 'number' && typeof endIndex === 'number') {
    sIdx = Math.max(0, Math.min(candles.length - 2, startIndex));
    eIdx = Math.max(sIdx + 1, Math.min(candles.length - 1, endIndex));
  } else {
    sIdx = Math.max(0, candles.length - 120);
  }

  const slice = candles.slice(sIdx, eIdx + 1);
  const minPrice = Math.min(...slice.map((c) => c.low));
  const maxPrice = Math.max(...slice.map((c) => c.high));
  const range = Math.max(maxPrice - minPrice, minPrice * 0.0001);
  const binSize = range / rows;

  const buyBins = new Array<number>(rows).fill(0);
  const sellBins = new Array<number>(rows).fill(0);

  const developingPoc: Array<{ time: number; poc: number }> = [];

  for (let i = 0; i < slice.length; i++) {
    const c = slice[i];
    const cLow = c.low;
    const cHigh = Math.max(c.high, c.low + 1e-12);
    const buyVol = Number.isFinite(c.takerBuyBase) ? Math.min(c.volume, Math.max(0, c.takerBuyBase)) : c.volume * 0.5;
    const sellVol = Math.max(0, c.volume - buyVol);

    const startBin = Math.max(0, Math.min(rows - 1, Math.floor((cLow - minPrice) / binSize)));
    const endBin = Math.max(0, Math.min(rows - 1, Math.floor((cHigh - minPrice) / binSize)));
    const spanBins = endBin - startBin + 1;

    for (let b = startBin; b <= endBin; b++) {
      buyBins[b] += buyVol / spanBins;
      sellBins[b] += sellVol / spanBins;
    }

    if (i % Math.max(1, Math.floor(slice.length / 25)) === 0 || i === slice.length - 1) {
      let bestIdx = 0;
      let bestVol = -1;
      for (let b = 0; b < rows; b++) {
        const tv = buyBins[b] + sellBins[b];
        if (tv > bestVol) {
          bestVol = tv;
          bestIdx = b;
        }
      }
      developingPoc.push({
        time: c.time,
        poc: minPrice + (bestIdx + 0.5) * binSize,
      });
    }
  }

  const totalBins = buyBins.map((b, i) => b + sellBins[i]);
  const totalVolume = totalBins.reduce((a, b) => a + b, 0);

  let pocIdx = 0;
  for (let i = 1; i < rows; i++) {
    if (totalBins[i] > totalBins[pocIdx]) pocIdx = i;
  }

  // Value Area (70% of volume expanding outward from POC)
  const targetVol = totalVolume * 0.7;
  const inVA = new Set<number>([pocIdx]);
  let vaVol = totalBins[pocIdx];
  let lo = pocIdx - 1;
  let hi = pocIdx + 1;

  while (vaVol < targetVol && (lo >= 0 || hi < rows)) {
    const loVol = lo >= 0 ? totalBins[lo] : -1;
    const hiVol = hi < rows ? totalBins[hi] : -1;
    if (hiVol >= loVol && hi < rows) {
      inVA.add(hi);
      vaVol += hiVol;
      hi++;
    } else if (lo >= 0) {
      inVA.add(lo);
      vaVol += loVol;
      lo--;
    }
  }

  const vaIndices = Array.from(inVA).sort((a, b) => a - b);
  const val = minPrice + vaIndices[0] * binSize;
  const vah = minPrice + (vaIndices[vaIndices.length - 1] + 1) * binSize;
  const poc = minPrice + (pocIdx + 0.5) * binSize;

  const avgBinVol = totalVolume / rows;
  const hvn: number[] = [];
  const lvn: number[] = [];

  const levels: VolumeProfileLevel[] = totalBins
    .map((vol, i) => {
      const priceLow = minPrice + i * binSize;
      const priceHigh = priceLow + binSize;
      const priceMid = (priceLow + priceHigh) / 2;
      let nodeType: VolumeProfileLevel['nodeType'] = 'NORMAL';
      if (i === pocIdx) nodeType = 'POC';
      else if (vol >= avgBinVol * 1.35) {
        nodeType = 'HVN';
        hvn.push(priceMid);
      } else if (vol > 0 && vol <= avgBinVol * 0.45) {
        nodeType = 'LVN';
        lvn.push(priceMid);
      }
      return {
        priceLow,
        priceHigh,
        priceMid,
        totalVolume: vol,
        buyVolume: buyBins[i],
        sellVolume: sellBins[i],
        isValueArea: inVA.has(i),
        nodeType,
      };
    })
    .reverse();

  return {
    mode,
    rangeStartIndex: sIdx,
    rangeEndIndex: eIdx,
    rangeStartTime: slice[0].time,
    rangeEndTime: slice[slice.length - 1].time,
    poc,
    vah,
    val,
    totalVolume,
    valueAreaVolumePct: totalVolume > 0 ? (vaVol / totalVolume) * 100 : 0,
    levels,
    hvn: hvn.slice(0, 5),
    lvn: lvn.slice(0, 5),
    developingPoc,
    sourceNote:
      'ESTIMATED volume-by-price distribution derived from real Binance OHLCV candle ranges and exchange-provided taker buy volume.',
  };
}
