import { GoogleGenAI } from '@google/genai';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface AIAnalysisPayload {
  symbol: string;
  market: 'spot' | 'futures';
  timeframe: string;
  language: 'fa' | 'en';
  livePrice: number;
  snapshot: Record<string, unknown>;
}

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    decision: { type: 'string', description: 'One of: LONG, SHORT, NO TRADE' },
    confidenceScore: { type: 'number', description: '0 to 100 disciplined confluence score' },
    currentCondition: { type: 'string' },
    mainTrend: { type: 'string' },
    keySupportResistance: { type: 'string' },
    liquidityLevels: { type: 'string' },
    smcStructure: { type: 'string' },
    orderFlowConfirmation: { type: 'string' },
    volumeProfileLevels: { type: 'string' },
    derivativesConditions: { type: 'string' },
    bullishScenario: { type: 'string' },
    bearishScenario: { type: 'string' },
    entryConditions: { type: 'string' },
    stopLoss: { type: 'string' },
    takeProfit1: { type: 'string' },
    takeProfit2: { type: 'string' },
    takeProfit3: { type: 'string' },
    riskRewardRatio: { type: 'string' },
    supportingReasons: { type: 'array', items: { type: 'string' } },
    invalidatingReasons: { type: 'array', items: { type: 'string' } },
    waitConditions: { type: 'array', items: { type: 'string' } },
    disclaimer: { type: 'string' },
  },
  required: [
    'decision',
    'confidenceScore',
    'currentCondition',
    'mainTrend',
    'keySupportResistance',
    'liquidityLevels',
    'smcStructure',
    'orderFlowConfirmation',
    'volumeProfileLevels',
    'derivativesConditions',
    'bullishScenario',
    'bearishScenario',
    'entryConditions',
    'stopLoss',
    'takeProfit1',
    'takeProfit2',
    'takeProfit3',
    'riskRewardRatio',
    'supportingReasons',
    'invalidatingReasons',
    'waitConditions',
    'disclaimer',
  ],
};

export function isGeminiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY;
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export async function runAIMarketAnalysis(payload: AIAnalysisPayload) {
  const ai = getClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const langLabel = payload.language === 'fa' ? 'Persian / Dari (فارسی/دری)' : 'English';
  const systemInstruction = `You are AI Trading Pro V9, an objective quantitative cryptocurrency market intelligence analyst.
Respond strictly in ${langLabel} (keep standard ticker/SMC abbreviations like BTCUSDT, BOS, CHoCH, FVG, POC, VAH, VAL, R:R clear and readable).
CRITICAL DISCIPLINE RULES:
- Use ONLY the real Binance market snapshot, SMC/ICT structures, Order Flow, Volume Profile, Technical Indicators, Futures Metrics, Fear & Greed Index, and News headlines provided in the prompt. NEVER invent prices, historical liquidations, or unseen indicators.
- Never guarantee profits or invent precision. Always state risk transparently.
- If higher and lower timeframes conflict, liquidity is unclear, risk/reward is below 1.5, or data is insufficient, set decision strictly to "NO TRADE" and explain clearly why waiting is wiser.
- Provide specific numeric price levels grounded directly in the supplied snapshot for entry, stop loss, and TP1/TP2/TP3 (or "N/A — NO TRADE" when no clean setup exists).
- Return strictly valid JSON matching the requested schema.`;

  const prompt = `Analyze ${payload.symbol} (${payload.market.toUpperCase()}) on primary timeframe ${payload.timeframe} at live price ${payload.livePrice}.
Here is the exact live quantitative market snapshot computed from real Binance API data:
${JSON.stringify(payload.snapshot)}

Provide a complete, honest 19-point trading intelligence assessment covering: current market condition, main trend, support & resistance, liquidity levels, SMC structure, Order Flow confirmation (noting estimated vs exchange-provided), Volume Profile levels, derivatives conditions, bullish scenario, bearish scenario, entry conditions, stop loss, TP1, TP2, TP3, R:R ratio, supporting reasons, invalidating reasons, and conditions for waiting instead of trading.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: ANALYSIS_SCHEMA,
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('AI Analyst returned an empty response.');
  }

  return JSON.parse(rawText);
}
