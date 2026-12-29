export type MarketType = 'spot' | 'futures';

export type Timeframe = '1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '2h' | '4h' | '1d' | '1w';

export type Language = 'fa' | 'en';

export type FeatureStatus = 'ACTIVE' | 'PARTIAL' | 'ESTIMATED' | 'INACTIVE' | 'UNAVAILABLE';

export interface Candle {
  openTime: number;
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
  quoteVolume: number;
  trades: number;
  takerBuyBase: number;
  takerBuyQuote: number;
  isClosed: boolean;
}

export interface Ticker24h {
  symbol: string;
  lastPrice: number;
  priceChange: number;
  priceChangePercent: number;
  highPrice: number;
  lowPrice: number;
  volume: number;
  quoteVolume: number;
  openPrice: number;
  count: number;
}

export interface OrderBookLevel {
  price: number;
  qty: number;
}

export interface OrderBook {
  lastUpdateId: number;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
}

export interface AggTrade {
  id: number;
  price: number;
  qty: number;
  quoteQty: number;
  time: number;
  isBuyerMaker: boolean;
}

export interface DerivativesData {
  symbol: string;
  period: string;
  source: string;
  markPrice: number;
  indexPrice: number;
  basisPct: number;
  lastFundingRate: number;
  nextFundingTime: number;
  fundingHistory: Array<{ fundingTime: number; fundingRate: number; markPrice: number }>;
  openInterest: number;
  openInterestValueUsd: number;
  oiChange1hPct: number;
  oiChange24hPct: number;
  oiHistory: Array<{ timestamp: number; sumOpenInterest: number; sumOpenInterestValue: number }>;
  globalLongShort: {
    current: { longAccount: number; shortAccount: number; ratio: number; timestamp: number } | null;
    history: Array<{ timestamp: number; longAccount: number; shortAccount: number; ratio: number }>;
  };
  topTraderLongShort: {
    current: { longAccount: number; shortAccount: number; ratio: number; timestamp: number } | null;
    history: Array<{ timestamp: number; longAccount: number; shortAccount: number; ratio: number }>;
  };
  takerBuySell: {
    current: { ratio: number; buyVol: number; sellVol: number; timestamp: number } | null;
    history: Array<{ timestamp: number; ratio: number; buyVol: number; sellVol: number }>;
  };
  liquidationDataStatus: FeatureStatus;
  liquidationDataReason: string;
  estimatedLiquidationClusters: Array<{
    side: 'long' | 'short';
    leverage: number;
    price: number;
    distancePct: number;
    estimatedUsd: number;
  }>;
  estimatedLiquidationNote: string;
  sentimentScore: number;
  sentimentLabel: 'bullish' | 'bearish' | 'neutral';
}

export interface SwingPoint {
  index: number;
  time: number;
  price: number;
  type: 'high' | 'low';
  label: 'HH' | 'LH' | 'HL' | 'LL' | 'H' | 'L';
}

export interface StructureEvent {
  type: 'BOS' | 'CHoCH' | 'MSS' | 'SWEEP' | 'IDM' | 'DISPLACEMENT';
  direction: 'bullish' | 'bearish';
  timeframe: string;
  price: number;
  rangeLow: number;
  rangeHigh: number;
  time: number;
  index: number;
  status: 'CONFIRMED' | 'FORMING';
  detail: string;
}

export interface SMCZone {
  id: string;
  type: 'OB' | 'BREAKER' | 'MITIGATION' | 'FVG' | 'IFVG' | 'BSL' | 'SSL' | 'EQH' | 'EQL';
  direction: 'bullish' | 'bearish' | 'neutral';
  timeframe: string;
  low: number;
  high: number;
  time: number;
  index: number;
  status: 'ACTIVE' | 'MITIGATED' | 'TESTED';
  detail: string;
}

export interface SMCAnalysis {
  timeframe: string;
  trend: 'bullish' | 'bearish' | 'neutral';
  swings: SwingPoint[];
  events: StructureEvent[];
  zones: SMCZone[];
  premiumDiscount: {
    rangeHigh: number;
    rangeLow: number;
    equilibrium: number;
    positionPct: number;
    zone: 'PREMIUM' | 'DISCOUNT' | 'EQUILIBRIUM';
  } | null;
  liquidity: {
    bsl: number[];
    ssl: number[];
    internalHigh: number | null;
    internalLow: number | null;
    externalHigh: number | null;
    externalLow: number | null;
    dailyHigh: number | null;
    dailyLow: number | null;
    weeklyHigh: number | null;
    weeklyLow: number | null;
  };
  summary: {
    lastBos: StructureEvent | null;
    lastChoch: StructureEvent | null;
    lastMss: StructureEvent | null;
    activeBullOB: number;
    activeBearOB: number;
    activeFVG: number;
    activeIFVG: number;
    breakers: number;
    mitigations: number;
    sweeps: number;
  };
}

export interface IndicatorSnapshot {
  ema9: (number | null)[];
  ema20: (number | null)[];
  ema50: (number | null)[];
  ema100: (number | null)[];
  ema200: (number | null)[];
  sma20: (number | null)[];
  sma50: (number | null)[];
  sma200: (number | null)[];
  rsi14: (number | null)[];
  macd: {
    macd: (number | null)[];
    signal: (number | null)[];
    histogram: (number | null)[];
  };
  atr14: (number | null)[];
  vwap: (number | null)[];
  bollinger: {
    upper: (number | null)[];
    middle: (number | null)[];
    lower: (number | null)[];
  };
  adx14: {
    adx: (number | null)[];
    plusDi: (number | null)[];
    minusDi: (number | null)[];
  };
  stochRsi: {
    k: (number | null)[];
    d: (number | null)[];
  };
  volumeMa20: (number | null)[];
  latest: {
    ema9: number | null;
    ema20: number | null;
    ema50: number | null;
    ema100: number | null;
    ema200: number | null;
    sma20: number | null;
    sma50: number | null;
    sma200: number | null;
    rsi14: number | null;
    macd: number | null;
    macdSignal: number | null;
    macdHist: number | null;
    atr14: number | null;
    vwap: number | null;
    bbUpper: number | null;
    bbMiddle: number | null;
    bbLower: number | null;
    adx14: number | null;
    plusDi: number | null;
    minusDi: number | null;
    stochK: number | null;
    stochD: number | null;
    volumeRatio: number | null;
  };
  supportLevels: number[];
  resistanceLevels: number[];
  trendlines: {
    supportSlope: number | null;
    resistanceSlope: number | null;
    direction: 'ascending' | 'descending' | 'flat';
  };
  divergences: Array<{
    type: 'bullish' | 'bearish';
    indicator: 'RSI' | 'MACD';
    index: number;
    time: number;
    price: number;
    detail: string;
  }>;
  bias: 'bullish' | 'bearish' | 'neutral';
  biasScore: number;
}

export interface FootprintLevel {
  price: number;
  bidVol: number;
  askVol: number;
  totalVol: number;
  delta: number;
  imbalance: 'buy' | 'sell' | 'none';
}

export interface OrderFlowAnalysis {
  sourceLabel: string;
  historicalFootprintAvailable: false;
  tradeWindowCount: number;
  tradeWindowDurationSec: number;
  buyVolume: number;
  sellVolume: number;
  delta: number;
  deltaPct: number;
  cvdSeries: Array<{ time: number; cvd: number; delta: number; price: number }>;
  cvdTrend: 'rising' | 'falling' | 'flat';
  footprintLevels: FootprintLevel[];
  stackedImbalances: Array<{ side: 'buy' | 'sell'; startPrice: number; endPrice: number; count: number }>;
  largeTrades: Array<{ price: number; qty: number; quoteQty: number; time: number; side: 'buy' | 'sell' }>;
  largeTradeThresholdUsd: number;
  orderBookMetrics: {
    spread: number;
    spreadPct: number;
    bidDepthUsd: number;
    askDepthUsd: number;
    imbalanceRatio: number; // -1 to +1
    bestBid: number;
    bestAsk: number;
  } | null;
  absorption: { detected: boolean; side: 'buy' | 'sell' | 'none'; detail: string };
  deltaDivergence: { type: 'bullish' | 'bearish' | 'none'; detail: string };
  aggressor: 'buying' | 'selling' | 'balanced';
  candleDeltaNote: string;
}

export interface VolumeProfileLevel {
  priceLow: number;
  priceHigh: number;
  priceMid: number;
  totalVolume: number;
  buyVolume: number;
  sellVolume: number;
  isValueArea: boolean;
  nodeType: 'HVN' | 'LVN' | 'POC' | 'NORMAL';
}

export interface VolumeProfileAnalysis {
  mode: 'visible' | 'fixed' | 'session';
  rangeStartIndex: number;
  rangeEndIndex: number;
  rangeStartTime: number;
  rangeEndTime: number;
  poc: number;
  vah: number;
  val: number;
  totalVolume: number;
  valueAreaVolumePct: number;
  levels: VolumeProfileLevel[];
  hvn: number[];
  lvn: number[];
  developingPoc: Array<{ time: number; poc: number }>;
  sourceNote: string;
}

export interface MTFEntry {
  timeframe: Timeframe;
  role: string;
  bias: 'bullish' | 'bearish' | 'neutral';
  price: number;
  ema20: number | null;
  ema50: number | null;
  rsi: number | null;
  lastBos: string;
  zone: string;
}

export interface ScannerResult {
  symbol: string;
  price: number;
  quoteVolume24h: number;
  change24h: number;
  direction: 'LONG' | 'SHORT' | 'NEUTRAL';
  timeframe: string;
  setup: string;
  entryLow: number | null;
  entryHigh: number | null;
  stopLoss: number | null;
  tp1: number | null;
  tp2: number | null;
  riskReward: number | null;
  confidenceScore: number;
  status: 'CONFIRMED' | 'WATCHLIST' | 'NO TRADE';
  volumeSpikeRatio: number;
  oiChange1hPct: number | null;
  fundingRate: number | null;
  mtfAlignment: string;
  pumpDumpAlert: {
    active: boolean;
    type: 'pump' | 'dump' | 'none';
    score: number;
    note: string;
  };
  updatedAt: number;
}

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

export interface JournalTrade {
  id: string;
  symbol: string;
  side: 'LONG' | 'SHORT';
  market: MarketType;
  entryPrice: number;
  exitPrice: number;
  sizeUsd: number;
  leverage: number;
  feesUsd: number;
  pnlUsd: number;
  pnlPct: number;
  rrPlanned: number;
  strategy: string;
  mistakes: string;
  lessons: string;
  screenshotUrl: string;
  openedAt: string;
  closedAt: string;
}

export interface AlertRule {
  id: string;
  symbol: string;
  market: MarketType;
  timeframe: Timeframe;
  condition:
    | 'PRICE_ABOVE'
    | 'PRICE_BELOW'
    | 'BOS_DETECTED'
    | 'CHOCH_DETECTED'
    | 'FVG_DETECTED'
    | 'LIQUIDITY_SWEEP'
    | 'VOLUME_SPIKE'
    | 'FUNDING_HIGH'
    | 'OI_CHANGE';
  threshold: number;
  active: boolean;
  triggered: boolean;
  triggeredAt?: number;
  lastMessage?: string;
  createdAt: number;
}

export interface UserSettings {
  language: Language;
  defaultMarket: MarketType;
  defaultSymbol: string;
  defaultTimeframe: Timeframe;
  riskPreset: 'conservative' | 'standard' | 'max';
  accountBalance: number;
  maxDailyLossPct: number;
  maxWeeklyLossPct: number;
  takerFeePct: number;
  makerFeePct: number;
  indicators: {
    ema9: boolean;
    ema20: boolean;
    ema50: boolean;
    ema100: boolean;
    ema200: boolean;
    sma20: boolean;
    sma50: boolean;
    sma200: boolean;
    bollinger: boolean;
    vwap: boolean;
    volumeProfile: boolean;
    smcZones: boolean;
  };
}

export type PageId =
  | 'dashboard'
  | 'market'
  | 'scanner'
  | 'ai'
  | 'smc'
  | 'orderflow'
  | 'volume'
  | 'liquidation'
  | 'indicators'
  | 'news'
  | 'calendar'
  | 'risk'
  | 'journal'
  | 'alerts'
  | 'settings'
  | 'health';
