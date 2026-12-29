# AI Trading Pro V9 — Documentation & Delivery Guide

## 1. Overview
**AI Trading Pro V9** is a real-time, bilingual (Persian/Dari RTL & English LTR), mobile-first cryptocurrency market intelligence platform built with:
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, TradingView Lightweight Charts v5, Recharts
- **Backend**: Node.js + Express (`server.ts`) with server-side Binance REST proxy, news/calendar aggregator, rate limiting, input validation, JSON persistence (`data/`), and Gemini AI Market Analyst (`@google/genai` Interactions API)
- **Live Data**: Official Binance Spot (`api.binance.com` / `data-api.binance.vision`), Binance USDT-M Futures (`fapi.binance.com`), Binance WebSockets (`wss://stream.binance.com:9443` & `wss://fstream.binance.com`), Binance Announcements, CoinDesk/Cointelegraph/Decrypt RSS, ForexFactory Economic Calendar, Alternative.me Fear & Greed Index

## 2. Preserved From Your Existing GitHub Repo (`abdulwahabwahidi4-sys/Signal`)
- Pump/Dump abnormal volume & velocity detector (`src/lib/engines/pumpdump.ts`, upgraded from `pumpdump.js` — labeled alert-only, not an entry signal)
- Historical backtest filter comparison (`src/lib/engines/backtest.ts`, upgraded from `backtest.js`)
- Separation between closed-candle analytical price and live WebSocket ticker price
- Honest feature status reporting (`ACTIVE`, `PARTIAL`, `ESTIMATED`, `INACTIVE`, `UNAVAILABLE`)

## 3. Environment Variables (`.env.example`)
- `GEMINI_API_KEY`: Optional/recommended server-side key for the 19-point AI Market Analyst (`gemini-helium`). Configured in **Settings > Secrets**. Never exposed to the browser.
- `PORT`: Server port (default `3000`).
- No private Binance API key or withdrawal permissions are required or requested.

## 4. Installation & Running Locally
```bash
npm install
npm run dev      # Starts Express + Vite on http://localhost:3000
npm run build    # Builds frontend (dist/) and server (dist/server.js)
npm start        # Runs production server
```

## 5. API Endpoints
- `GET /api/binance/symbols?market=spot|futures`
- `GET /api/binance/ticker24h?market=spot|futures&symbol=BTCUSDT`
- `GET /api/binance/klines?market=spot|futures&symbol=BTCUSDT&interval=15m&limit=250`
- `GET /api/binance/depth?market=spot|futures&symbol=BTCUSDT&limit=50`
- `GET /api/binance/trades?market=spot|futures&symbol=BTCUSDT&limit=500`
- `GET /api/binance/derivatives?symbol=BTCUSDT&period=1h`
- `GET /api/analysis/mtf?market=spot|futures&symbol=BTCUSDT&lang=fa|en`
- `GET /api/scanner?market=spot|futures&timeframe=15m&minVolume=20000000&limit=24`
- `GET /api/news`
- `GET /api/calendar`
- `GET /api/fng`
- `POST /api/ai/analyze`
- `GET|POST|DELETE /api/journal`
- `GET|POST|PATCH|DELETE /api/alerts`
- `GET /api/health`
- `GET /api/export/zip`

## 6. Known Limitations (Honest Disclosure)
1. **Historical Liquidation Heatmap**: Binance restricted public `/fapi/v1/allForceOrders` without authenticated access, and CoinGlass historical heatmaps require a paid API. Marked `UNAVAILABLE`; the app instead displays clearly labeled `ESTIMATED` leverage liquidation clusters from live Open Interest + Long/Short ratio.
2. **Historical Tick Footprint**: Free Binance REST provides live recent `aggTrades` only (not multi-day historical tick footprints). Marked `PARTIAL`; candle-level taker buy/sell volume is provided directly from Binance klines.
3. **Volume Profile**: Computed from live OHLCV candle ranges + exchange taker buy volume. Marked `ESTIMATED`.
4. **Private Auto-Trading**: Disabled (`INACTIVE`) by design for user safety. This platform operates as an analysis and decision-support system only.
