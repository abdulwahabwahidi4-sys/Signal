export interface RiskInput {
  balance: number;
  riskPct: number;
  side: 'LONG' | 'SHORT';
  entry: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  leverage: number;
  takerFeePct: number;
  fundingRatePct: number; // per 8h funding interval
  expectedHours: number;
  maxDailyLossPct: number;
  maxWeeklyLossPct: number;
}

export interface RiskOutput {
  valid: boolean;
  error?: string;
  riskUsd: number;
  stopDistance: number;
  stopDistancePct: number;
  positionSizeBase: number;
  positionNotionalUsd: number;
  requiredMarginUsd: number;
  effectiveLeverage: number;
  estimatedLiquidationPrice: number;
  distanceToLiqPct: number;
  feeCostUsd: number;
  fundingCostUsd: number;
  totalEstCostUsd: number;
  netRiskUsd: number;
  tpMetrics: Array<{ label: string; price: number; profitUsd: number; rr: number }>;
  maxDailyLossUsd: number;
  maxWeeklyLossUsd: number;
  warnings: string[];
}

export function calculateRisk(input: RiskInput): RiskOutput {
  const {
    balance,
    riskPct,
    side,
    entry,
    stopLoss,
    tp1,
    tp2,
    tp3,
    leverage,
    takerFeePct,
    fundingRatePct,
    expectedHours,
    maxDailyLossPct,
    maxWeeklyLossPct,
  } = input;

  const empty: RiskOutput = {
    valid: false,
    riskUsd: 0,
    stopDistance: 0,
    stopDistancePct: 0,
    positionSizeBase: 0,
    positionNotionalUsd: 0,
    requiredMarginUsd: 0,
    effectiveLeverage: 0,
    estimatedLiquidationPrice: 0,
    distanceToLiqPct: 0,
    feeCostUsd: 0,
    fundingCostUsd: 0,
    totalEstCostUsd: 0,
    netRiskUsd: 0,
    tpMetrics: [],
    maxDailyLossUsd: (balance * maxDailyLossPct) / 100,
    maxWeeklyLossUsd: (balance * maxWeeklyLossPct) / 100,
    warnings: [],
  };

  if (!(balance > 0) || !(entry > 0) || !(stopLoss > 0) || !(riskPct > 0)) {
    return { ...empty, error: 'Balance, entry, stop-loss, and risk % must be positive numbers.' };
  }
  if (side === 'LONG' && stopLoss >= entry) {
    return { ...empty, error: 'For a LONG trade, Stop Loss must be strictly below Entry Price.' };
  }
  if (side === 'SHORT' && stopLoss <= entry) {
    return { ...empty, error: 'For a SHORT trade, Stop Loss must be strictly above Entry Price.' };
  }

  const safeLev = Math.max(1, Math.min(125, leverage || 1));
  const riskUsd = (balance * riskPct) / 100;
  const stopDistance = Math.abs(entry - stopLoss);
  const stopDistancePct = (stopDistance / entry) * 100;

  // Position size in base asset so price reaching SL loses riskUsd (before fees)
  const positionSizeBase = riskUsd / stopDistance;
  const positionNotionalUsd = positionSizeBase * entry;
  const requiredMarginUsd = positionNotionalUsd / safeLev;
  const effectiveLeverage = positionNotionalUsd / balance;

  // Approximate Isolated liquidation price (assuming 0.5% maintenance margin rate)
  const mmr = 0.005;
  const estimatedLiquidationPrice =
    side === 'LONG'
      ? Math.max(0, entry * (1 - 1 / safeLev + mmr))
      : entry * (1 + 1 / safeLev - mmr);
  const distanceToLiqPct = (Math.abs(entry - estimatedLiquidationPrice) / entry) * 100;

  // Round-trip taker fees (entry + exit)
  const feeCostUsd = positionNotionalUsd * ((takerFeePct / 100) * 2);
  const intervals = Math.max(0, expectedHours) / 8;
  const fundingPaid = side === 'LONG' ? fundingRatePct : -fundingRatePct;
  const fundingCostUsd = positionNotionalUsd * ((fundingPaid / 100) * intervals);
  const totalEstCostUsd = feeCostUsd + Math.max(0, fundingCostUsd);
  const netRiskUsd = riskUsd + totalEstCostUsd;

  const makeTp = (label: string, price: number) => {
    if (!(price > 0)) return { label, price: 0, profitUsd: 0, rr: 0 };
    const move = side === 'LONG' ? price - entry : entry - price;
    const profitUsd = move * positionSizeBase - feeCostUsd;
    const rr = stopDistance > 0 ? move / stopDistance : 0;
    return { label, price, profitUsd, rr };
  };

  const tpMetrics = [makeTp('TP1', tp1), makeTp('TP2', tp2), makeTp('TP3', tp3)];

  const warnings: string[] = [];
  if (riskPct > 2) {
    warnings.push('Risk per trade exceeds the recommended 2% maximum.');
  }
  if (safeLev >= 20) {
    warnings.push(`High leverage (${safeLev}x) sharply increases liquidation risk on normal volatility.`);
  }
  if (effectiveLeverage > 10) {
    warnings.push(`Effective account leverage is ${effectiveLeverage.toFixed(1)}x. Consider reducing position size.`);
  }
  if (requiredMarginUsd > balance) {
    warnings.push('Required margin exceeds account balance at this leverage and stop distance.');
  }
  if (
    (side === 'LONG' && estimatedLiquidationPrice >= stopLoss) ||
    (side === 'SHORT' && estimatedLiquidationPrice <= stopLoss)
  ) {
    warnings.push('CRITICAL: Estimated liquidation occurs BEFORE Stop Loss! Lower leverage immediately.');
  }
  if (tp1 > 0 && tpMetrics[0].rr < 1.5) {
    warnings.push(`TP1 Risk/Reward (${tpMetrics[0].rr.toFixed(2)}) is below 1.5. Evaluate whether skipping is safer.`);
  }

  return {
    valid: true,
    riskUsd,
    stopDistance,
    stopDistancePct,
    positionSizeBase,
    positionNotionalUsd,
    requiredMarginUsd,
    effectiveLeverage,
    estimatedLiquidationPrice,
    distanceToLiqPct,
    feeCostUsd,
    fundingCostUsd,
    totalEstCostUsd,
    netRiskUsd,
    tpMetrics,
    maxDailyLossUsd: (balance * maxDailyLossPct) / 100,
    maxWeeklyLossUsd: (balance * maxWeeklyLossPct) / 100,
    warnings,
  };
}
