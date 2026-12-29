import { useEffect, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type {
  Candle,
  IndicatorSnapshot,
  SMCAnalysis,
  UserSettings,
  VolumeProfileAnalysis,
} from '../lib/engines/types.ts';

interface TradingChartProps {
  candles: Candle[];
  indicators: IndicatorSnapshot | null;
  smc: SMCAnalysis | null;
  volumeProfile: VolumeProfileAnalysis | null;
  config: UserSettings['indicators'];
  height?: number;
  showSmcMarkers?: boolean;
  showVolumeProfileLines?: boolean;
}

export function TradingChart({
  candles,
  indicators,
  smc,
  volumeProfile,
  config,
  height = 400,
  showSmcMarkers = true,
  showVolumeProfileLines = true,
}: TradingChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || candles.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth || 320,
      height,
      layout: {
        background: { type: ColorType.Solid, color: '#0E141F' },
        textColor: '#9AA5B8',
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#182233' },
        horzLines: { color: '#182233' },
      },
      crosshair: {
        vertLine: { color: '#33435E', labelBackgroundColor: '#1E293B' },
        horzLine: { color: '#33435E', labelBackgroundColor: '#1E293B' },
      },
      rightPriceScale: {
        borderColor: '#1F2A3C',
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: '#1F2A3C',
        timeVisible: true,
        secondsVisible: false,
      },
    });
    chartRef.current = chart;

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#22C55E',
      downColor: '#EF4444',
      borderVisible: false,
      wickUpColor: '#22C55E',
      wickDownColor: '#EF4444',
    });
    candleSeriesRef.current = candleSeries;

    const mappedCandles = candles.map((c) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    candleSeries.setData(mappedCandles);

    // Volume histogram
    const volSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });
    volSeries.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(34, 197, 94, 0.28)' : 'rgba(239, 68, 68, 0.28)',
      })),
    );

    const addOverlay = (arr: (number | null)[] | undefined, color: string, lineWidth: 1 | 2 = 1) => {
      if (!arr) return;
      const line = chart.addSeries(LineSeries, {
        color,
        lineWidth,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      const data = candles
        .map((c, i) => (arr[i] !== null && Number.isFinite(arr[i]!) ? { time: c.time as UTCTimestamp, value: arr[i]! } : null))
        .filter((x): x is { time: UTCTimestamp; value: number } => x !== null);
      if (data.length) line.setData(data);
    };

    if (indicators) {
      if (config.ema9) addOverlay(indicators.ema9, '#60A5FA', 1);
      if (config.ema20) addOverlay(indicators.ema20, '#FBBF24', 1);
      if (config.ema50) addOverlay(indicators.ema50, '#F97316', 2);
      if (config.ema100) addOverlay(indicators.ema100, '#A78BFA', 1);
      if (config.ema200) addOverlay(indicators.ema200, '#E879F9', 2);
      if (config.sma20) addOverlay(indicators.sma20, '#2DD4BF', 1);
      if (config.sma50) addOverlay(indicators.sma50, '#38BDF8', 1);
      if (config.sma200) addOverlay(indicators.sma200, '#94A3B8', 2);
      if (config.vwap) addOverlay(indicators.vwap, '#FACC15', 2);
      if (config.bollinger) {
        addOverlay(indicators.bollinger.upper, 'rgba(148,163,184,0.6)', 1);
        addOverlay(indicators.bollinger.lower, 'rgba(148,163,184,0.6)', 1);
      }
    }

    // Volume Profile POC / VAH / VAL lines
    if (showVolumeProfileLines && config.volumeProfile && volumeProfile && volumeProfile.poc > 0) {
      candleSeries.createPriceLine({
        price: volumeProfile.poc,
        color: '#F59E0B',
        lineWidth: 2,
        lineStyle: 0,
        axisLabelVisible: true,
        title: 'POC',
      });
      candleSeries.createPriceLine({
        price: volumeProfile.vah,
        color: 'rgba(47, 129, 247, 0.75)',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'VAH',
      });
      candleSeries.createPriceLine({
        price: volumeProfile.val,
        color: 'rgba(47, 129, 247, 0.75)',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'VAL',
      });
    }

    // SMC Liquidity / PDH / PDL / Equilibrium / Active Zones lines & Markers
    if (showSmcMarkers && config.smcZones && smc) {
      if (smc.liquidity.dailyHigh) {
        candleSeries.createPriceLine({
          price: smc.liquidity.dailyHigh,
          color: 'rgba(239, 68, 68, 0.55)',
          lineWidth: 1,
          lineStyle: 1,
          axisLabelVisible: true,
          title: 'PDH',
        });
      }
      if (smc.liquidity.dailyLow) {
        candleSeries.createPriceLine({
          price: smc.liquidity.dailyLow,
          color: 'rgba(34, 197, 94, 0.55)',
          lineWidth: 1,
          lineStyle: 1,
          axisLabelVisible: true,
          title: 'PDL',
        });
      }
      if (smc.premiumDiscount) {
        candleSeries.createPriceLine({
          price: smc.premiumDiscount.equilibrium,
          color: 'rgba(148, 163, 184, 0.45)',
          lineWidth: 1,
          lineStyle: 3,
          axisLabelVisible: true,
          title: 'EQ 0.5',
        });
      }
      // Show top 2 active OBs/FVGs midlines for crisp readability
      const activeObs = smc.zones.filter((z) => z.type === 'OB' && z.status !== 'MITIGATED').slice(-2);
      for (const ob of activeObs) {
        candleSeries.createPriceLine({
          price: (ob.low + ob.high) / 2,
          color: ob.direction === 'bullish' ? 'rgba(34,197,94,0.45)' : 'rgba(239,68,68,0.45)',
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: false,
          title: `${ob.direction === 'bullish' ? '+OB' : '-OB'}`,
        });
      }

      const markers = smc.events
        .filter((e) => e.type === 'BOS' || e.type === 'CHoCH' || e.type === 'MSS' || e.type === 'SWEEP')
        .slice(-14)
        .sort((a, b) => a.time - b.time)
        .map((e) => ({
          time: e.time as UTCTimestamp,
          position: (e.direction === 'bullish' ? 'belowBar' : 'aboveBar') as 'belowBar' | 'aboveBar',
          color: e.direction === 'bullish' ? '#22C55E' : '#EF4444',
          shape: (e.direction === 'bullish' ? 'arrowUp' : 'arrowDown') as 'arrowUp' | 'arrowDown',
          text: e.type,
        }));
      if (markers.length) {
        createSeriesMarkers(candleSeries, markers);
      }
    }

    chart.timeScale().fitContent();

    const ro = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
    };
  }, [candles, indicators, smc, volumeProfile, config, height, showSmcMarkers, showVolumeProfileLines]);

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-[#1F2A3C] bg-[#0E141F]">
      <div ref={containerRef} className="w-full" style={{ height }} />
    </div>
  );
}
