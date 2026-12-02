import { Router } from "express";
import { marketService } from "../market/marketService";
import type { MarketVenue } from "../market/types";

const router = Router();

function parseVenue(raw: unknown): MarketVenue {
  return String(raw || "").toLowerCase() === "spot" ? "spot" : "futures";
}

router.get("/mode", (_req, res) => {
  res.json(marketService.getMode());
});

router.get("/intervals", (_req, res) => {
  res.json({ intervals: marketService.getIntervals() });
});

router.get("/tickers", async (req, res) => {
  const venue = parseVenue(req.query.venue);
  marketService.setVenue(venue);
  const tickers = await marketService.getTickers(venue);
  res.json({ mode: marketService.getMode(), venue, tickers });
});

router.get("/markets", async (_req, res) => {
  const markets = await marketService.getMarkets();
  res.json({ mode: marketService.getMode(), markets });
});

router.get("/ticker/:pair", async (req, res) => {
  const pair = decodeURIComponent(req.params.pair);
  const venue = parseVenue(req.query.venue);
  const ticker = await marketService.getTicker(pair, venue);
  if (!ticker) return res.status(404).json({ error: "Ticker not found" });
  return res.json({ mode: marketService.getMode(), venue, ticker });
});

router.get("/candles/:pair", async (req, res) => {
  const pair = decodeURIComponent(req.params.pair);
  const interval = String(req.query.interval || "1h");
  const limit = Number(req.query.limit || 300);
  const venue = parseVenue(req.query.venue);
  const fresh =
    String(req.query.fresh || "") === "1" ||
    String(req.query.fresh || "").toLowerCase() === "true";
  const result = await marketService.getCandles(pair, interval, limit, venue, {
    fresh,
  });
  res.json({
    mode: marketService.getMode(),
    venue,
    pair: result.pair,
    interval,
    source: result.source,
    rangeLabel: result.rangeLabel,
    candles: result.candles,
  });
});

router.get("/orderbook/:pair", async (req, res) => {
  const pair = decodeURIComponent(req.params.pair);
  const depth = Number(req.query.depth || 50);
  const venue = parseVenue(req.query.venue);
  const orderbook = await marketService.getOrderBook(pair, depth, venue);
  res.json({ mode: marketService.getMode(), venue, orderbook });
});

router.get("/trades/:pair", async (req, res) => {
  const pair = decodeURIComponent(req.params.pair);
  const limit = Number(req.query.limit || 40);
  const venue = parseVenue(req.query.venue);
  const trades = await marketService.getTrades(pair, limit, venue);
  res.json({ mode: marketService.getMode(), venue, trades });
});

router.get("/gainers-losers", async (req, res) => {
  const venue = parseVenue(req.query.venue);
  const tickers = await marketService.getTickers(venue);
  const usdt = tickers.filter((t) => t.pair.includes("_USDT"));
  const sorted = [...usdt].sort((a, b) => b.change24h - a.change24h);
  res.json({
    mode: marketService.getMode(),
    venue,
    gainers: sorted.slice(0, 10),
    losers: sorted.slice(-10).reverse(),
  });
});

export default router;
