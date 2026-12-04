"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { api, API_URL } from "@/lib/api";
import type {
  AiPrediction,
  AnalysisWindow,
  Candle,
  MarketMode,
  MarketVenue,
  OrderBook,
  Ticker,
  TradeTick,
} from "@/lib/types";
import {
  horizonForChartInterval,
  type InvestMode,
} from "@/lib/chartHorizon";
import { applyPriceToCandles } from "@/lib/liveCandle";
import { formatCompact, formatPct, formatPrice } from "@/lib/utils";
import { Watchlist, type QuoteFilter } from "./Watchlist";
import { CandleChart } from "./CandleChart";
import { OrderBookPanel } from "./OrderBook";
import { AiInsightPanel } from "./AiInsightPanel";

/** Prefer real backend host; ignore baked localhost WS URLs on Render. */
function resolveWsUrl(): string {
  const ws = process.env.NEXT_PUBLIC_WS_URL || "";
  const api = API_URL || "";
  const pick = (u: string) => u.replace(/\/$/, "");
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (ws && !/localhost|127\.0\.0\.1/i.test(ws)) return pick(ws);
    if (api && !/localhost|127\.0\.0\.1/i.test(api)) return pick(api);
    // Same-origin only works if frontend proxies Socket.IO (it does not) —
    // fall back to API URL even if local.
    if (api) return pick(api);
    if (host && host !== "localhost") return window.location.origin;
  }
  return pick(ws || api || "http://localhost:4000");
}

export function DashboardTerminal({ initialPair = "B-BTC_USDT" }: { initialPair?: string }) {
  const [pair, setPair] = useState(initialPair);
  const [interval, setIntervalTf] = useState("1h");
  const [investMode, setInvestMode] = useState<InvestMode>("short");
  const [venue, setVenue] = useState<MarketVenue>("futures");
  const [quote, setQuote] = useState<QuoteFilter>("USDT");
  const [tickers, setTickers] = useState<Ticker[]>([]);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [candleSource, setCandleSource] = useState<"live" | "aggregated" | "demo">("live");
  const [candleRangeLabel, setCandleRangeLabel] = useState<string | undefined>();
  const [orderbook, setOrderbook] = useState<OrderBook | null>(null);
  const [trades, setTrades] = useState<TradeTick[]>([]);
  const [mode, setMode] = useState<MarketMode | null>(null);
  const [prediction, setPrediction] = useState<AiPrediction | null>(null);
  const [analysisWindow, setAnalysisWindow] = useState<AnalysisWindow | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [resettingLock, setResettingLock] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [livePulse, setLivePulse] = useState(false);
  const aiTimeframe = horizonForChartInterval(interval, investMode);
  const pairRef = useRef(pair);
  const intervalRef = useRef(interval);
  pairRef.current = pair;
  intervalRef.current = interval;

  const selected = useMemo(
    () => tickers.find((t) => t.pair === pair),
    [tickers, pair]
  );

  const candleLimit = interval === "1Y" ? 400 : interval === "3M" ? 100 : 300;

  const loadStatic = useCallback(async () => {
    try {
      const venueQs = `venue=${venue}`;
      const [tickerRes, candleRes, bookRes, tradeRes] = await Promise.all([
        api<{ tickers: Ticker[]; mode: MarketMode; venue?: MarketVenue }>(
          `/api/market/tickers?${venueQs}`
        ),
        api<{
          candles: Candle[];
          mode: MarketMode;
          source?: "live" | "aggregated" | "demo";
          pair?: string;
          rangeLabel?: string;
        }>(
          `/api/market/candles/${encodeURIComponent(pair)}?interval=${interval}&limit=${candleLimit}&${venueQs}&fresh=1`
        ),
        api<{ orderbook: OrderBook; mode: MarketMode }>(
          `/api/market/orderbook/${encodeURIComponent(pair)}?depth=40&${venueQs}`
        ),
        api<{ trades: TradeTick[]; mode: MarketMode }>(
          `/api/market/trades/${encodeURIComponent(pair)}?limit=40&${venueQs}`
        ),
      ]);
      setTickers(tickerRes.tickers);
      setCandles(candleRes.candles);
      setCandleSource(candleRes.source || "live");
      setCandleRangeLabel(candleRes.rangeLabel);
      if (candleRes.pair && candleRes.pair !== pair) setPair(candleRes.pair);
      setOrderbook(bookRes.orderbook);
      setTrades(tradeRes.trades);
      setMode(tickerRes.mode);
      setLoadError(null);

      if (
        tickerRes.tickers.length &&
        !tickerRes.tickers.some((t) => t.pair === pair)
      ) {
        const top = [...tickerRes.tickers].sort(
          (a, b) => b.volume24h - a.volume24h
        )[0];
        if (top) setPair(top.pair);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load market data");
    }
  }, [pair, interval, venue, candleLimit]);

  const loadInsight = useCallback(async () => {
    setInsightLoading(true);
    try {
      const data = await api<{
        prediction: AiPrediction;
        analysisWindow?: AnalysisWindow;
      }>(
        `/api/ai/insight/${encodeURIComponent(pair)}?timeframe=${aiTimeframe}&mode=${investMode}`
      );
      setPrediction(data.prediction);
      setAnalysisWindow(data.analysisWindow || data.prediction.analysisWindow || null);
    } catch (err) {
      console.error(err);
    } finally {
      setInsightLoading(false);
    }
  }, [pair, aiTimeframe, investMode]);

  const resetOneHourLock = useCallback(async () => {
    setResettingLock(true);
    try {
      const data = await api<{
        prediction: AiPrediction;
        analysisWindow?: AnalysisWindow;
      }>(
        `/api/ai/insight/${encodeURIComponent(pair)}/reset-lock?timeframe=${aiTimeframe}&mode=${investMode}`,
        {
          method: "POST",
          body: JSON.stringify({
            symbol: prediction?.symbol || "",
            mode: investMode,
            timeframe: aiTimeframe,
          }),
        }
      );
      setPrediction(data.prediction);
      setAnalysisWindow(
        data.analysisWindow || data.prediction.analysisWindow || null
      );
    } catch (err) {
      console.error(err);
    } finally {
      setResettingLock(false);
    }
  }, [pair, aiTimeframe, investMode, prediction?.symbol]);

  const nudgeCandle = useCallback(
    (price: number, atMs?: number, volumeDelta = 0) => {
      if (!Number.isFinite(price) || price <= 0) return;
      setCandles((prev) =>
        applyPriceToCandles(prev, price, intervalRef.current, atMs, volumeDelta)
      );
      setLivePulse(true);
    },
    []
  );

  useEffect(() => {
    void loadStatic();
  }, [loadStatic]);

  useEffect(() => {
    void loadInsight();
  }, [loadInsight]);

  // Keep chart / book moving via REST even if Socket.IO is cold on Render free tier
  useEffect(() => {
    const venueQs = `venue=${venue}`;
    const tickMs = 4_000;
    const candleMs = 12_000;
    // Keep AI / future levels stable; chart still polls live separately
    const insightMs = investMode === "short" ? 300_000 : 600_000;

    const pollBook = async () => {
      try {
        const [bookRes, tradeRes, tickerRes] = await Promise.all([
          api<{ orderbook: OrderBook }>(
            `/api/market/orderbook/${encodeURIComponent(pairRef.current)}?depth=40&${venueQs}`
          ),
          api<{ trades: TradeTick[] }>(
            `/api/market/trades/${encodeURIComponent(pairRef.current)}?limit=40&${venueQs}`
          ),
          api<{ tickers: Ticker[]; mode: MarketMode }>(
            `/api/market/tickers?${venueQs}`
          ),
        ]);
        setOrderbook(bookRes.orderbook);
        setTrades(tradeRes.trades);
        if (tickerRes.tickers?.length) {
          setTickers(tickerRes.tickers);
          setMode(tickerRes.mode);
          const hit = tickerRes.tickers.find((t) => t.pair === pairRef.current);
          if (hit?.lastPrice) nudgeCandle(hit.lastPrice, hit.timestamp || Date.now());
        }
        if (tradeRes.trades?.[0]?.price) {
          const t = tradeRes.trades[0];
          if (!t.pair || t.pair === pairRef.current) {
            nudgeCandle(t.price, t.timestamp, t.quantity || 0);
          }
        }
      } catch {
        /* keep last good snapshot */
      }
    };

    const pollCandles = async () => {
      try {
        const candleRes = await api<{
          candles: Candle[];
          source?: "live" | "aggregated" | "demo";
          rangeLabel?: string;
        }>(
          `/api/market/candles/${encodeURIComponent(pairRef.current)}?interval=${intervalRef.current}&limit=${
            intervalRef.current === "1Y" ? 400 : intervalRef.current === "3M" ? 100 : 300
          }&${venueQs}&fresh=1`
        );
        if (candleRes.candles?.length) {
          setCandles(candleRes.candles);
          setCandleSource(candleRes.source || "live");
          setCandleRangeLabel(candleRes.rangeLabel);
          setLivePulse(true);
        }
      } catch {
        /* ignore */
      }
    };

    void pollBook();
    const bookTimer = setInterval(() => void pollBook(), tickMs);
    const candleTimer = setInterval(() => void pollCandles(), candleMs);
    const insightTimer = setInterval(() => void loadInsight(), insightMs);
    return () => {
      clearInterval(bookTimer);
      clearInterval(candleTimer);
      clearInterval(insightTimer);
    };
  }, [pair, venue, investMode, loadInsight, nudgeCandle]);

  useEffect(() => {
    if (!livePulse) return;
    const t = setTimeout(() => setLivePulse(false), 900);
    return () => clearTimeout(t);
  }, [livePulse]);

  useEffect(() => {
    const wsUrl = resolveWsUrl();
    const socket: Socket = io(wsUrl, {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
    });
    socket.emit("subscribe:pair", pair);

    socket.on("tickers", (data: Ticker[]) => {
      if (!data?.length) return;
      const sample = data[0]?.venue;
      if (sample && sample !== venue) return;
      if (!sample && venue === "futures") return;
      setTickers(data);
      const hit = data.find((t) => t.pair === pair);
      if (hit?.lastPrice) nudgeCandle(hit.lastPrice, hit.timestamp || Date.now());
    });
    socket.on("ticker", (t: Ticker) => {
      if (t?.pair !== pair || !t.lastPrice) return;
      setTickers((prev) => {
        const i = prev.findIndex((x) => x.pair === t.pair);
        if (i < 0) return prev;
        const next = prev.slice();
        next[i] = { ...next[i], ...t };
        return next;
      });
      nudgeCandle(t.lastPrice, t.timestamp || Date.now());
    });
    socket.on("market:mode", (m: MarketMode) => setMode(m));
    socket.on("orderbook", (book: OrderBook) => {
      if (book.pair === pair) setOrderbook(book);
    });
    socket.on("trades", (list: TradeTick[]) => {
      setTrades(list);
      const latest = list?.[0];
      if (latest?.price && (!latest.pair || latest.pair === pair)) {
        nudgeCandle(latest.price, latest.timestamp, latest.quantity || 0);
      }
    });
    socket.on("trade", (t: TradeTick) => {
      if (!t?.price) return;
      if (t.pair && t.pair !== pair) return;
      setTrades((prev) => [t, ...prev].slice(0, 40));
      nudgeCandle(t.price, t.timestamp, t.quantity || 0);
    });
    socket.on("candles", (payload: { pair?: string; interval?: string; candles?: Candle[] }) => {
      if (!payload?.candles?.length) return;
      if (payload.pair && payload.pair !== pair) return;
      if (payload.interval && payload.interval !== interval) return;
      setCandles(payload.candles);
      setLivePulse(true);
    });

    return () => {
      socket.emit("unsubscribe:pair", pair);
      socket.disconnect();
    };
  }, [pair, venue, interval, nudgeCandle]);

  useEffect(() => {
    if (!watchlistOpen && !bookOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setWatchlistOpen(false);
        setBookOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [watchlistOpen, bookOpen]);

  const quoteLabel = venue === "futures" ? "USDT" : quote;

  const selectPair = (next: string) => {
    setPair(next);
    setWatchlistOpen(false);
  };

  return (
    <div className="space-y-3">
      {loadError && (
        <div className="rounded-md border border-[var(--danger)]/40 bg-[rgba(239,68,68,0.08)] px-3 py-2 text-sm text-[var(--danger)]">
          {loadError}
        </div>
      )}
      {mode?.demo && (
        <div className="rounded-md border border-[var(--warning)]/40 bg-[rgba(240,180,41,0.08)] px-3 py-2 text-sm text-[var(--warning)]">
          Demo mode — {mode.message || "Showing labelled demo market data, not live feeds."}
        </div>
      )}

      {/* Mobile / tablet toolbar */}
      <div className="flex flex-wrap items-center gap-2 xl:hidden">
        <button
          type="button"
          onClick={() => setWatchlistOpen(true)}
          className="inline-flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 text-sm"
          aria-label="Open watchlist"
        >
          <span className="flex flex-col gap-[3px]" aria-hidden>
            <span className="block h-0.5 w-4 rounded bg-current" />
            <span className="block h-0.5 w-4 rounded bg-current" />
            <span className="block h-0.5 w-4 rounded bg-current" />
          </span>
          Pairs
        </button>
        <button
          type="button"
          onClick={() => setBookOpen(true)}
          className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 text-sm md:hidden"
          aria-label="Open order book"
        >
          Book
        </button>
        <span className="min-w-0 flex-1 truncate text-xs text-[var(--muted)]">
          {selected?.symbol || pair} · {venue === "futures" ? "Futures" : "Spot"}
        </span>
      </div>

      {/* Watchlist drawer (< xl) */}
      {watchlistOpen && (
        <div className="fixed inset-0 z-50 xl:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            className="absolute inset-0 bg-black/55"
            aria-label="Close watchlist"
            onClick={() => setWatchlistOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-[min(92vw,340px)] flex-col bg-[var(--bg)] shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
              <span className="text-sm font-semibold">Watchlist</span>
              <button
                type="button"
                onClick={() => setWatchlistOpen(false)}
                className="rounded-md border border-[var(--border)] px-2 py-1 text-sm"
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              <Watchlist
                tickers={tickers}
                selectedPair={pair}
                onSelect={selectPair}
                quote={quote}
                onQuoteChange={setQuote}
                venue={venue}
                onVenueChange={setVenue}
              />
            </div>
          </aside>
        </div>
      )}

      {/* Order book drawer (mobile only) */}
      {bookOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            className="absolute inset-0 bg-black/55"
            aria-label="Close order book"
            onClick={() => setBookOpen(false)}
          />
          <aside className="absolute inset-y-0 right-0 flex w-[min(92vw,360px)] flex-col bg-[var(--bg)] shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
              <span className="text-sm font-semibold">Order book</span>
              <button
                type="button"
                onClick={() => setBookOpen(false)}
                className="rounded-md border border-[var(--border)] px-2 py-1 text-sm"
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden p-2">
              <OrderBookPanel orderbook={orderbook} trades={trades} />
            </div>
          </aside>
        </div>
      )}

      {/*
        Layout:
        - mobile: single column (chart + insight)
        - tablet md+: chart | orderbook
        - desktop xl+: watchlist | chart | orderbook
        Chart and insight are separate stacked blocks (not competing flex-1)
        so the dual-engine panel never paints over the candles.
      */}
      <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_240px] lg:grid-cols-[minmax(0,1fr)_260px] xl:grid-cols-[240px_minmax(0,1fr)_260px] xl:items-start 2xl:grid-cols-[260px_minmax(0,1fr)_280px]">
        <div className="hidden xl:sticky xl:top-3 xl:block xl:max-h-[calc(100dvh-6rem)] xl:self-start">
          <Watchlist
            tickers={tickers}
            selectedPair={pair}
            onSelect={setPair}
            quote={quote}
            onQuoteChange={setQuote}
            venue={venue}
            onVenueChange={setVenue}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="panel shrink-0 rounded-lg p-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-lg font-semibold sm:text-xl">
                    {selected?.symbol || pair} / {quoteLabel}
                  </h1>
                  <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-[var(--muted)]">
                    {venue === "futures" ? "Futures" : "Spot"}
                  </span>
                  {(mode?.live || livePulse) && (
                    <span
                      className={`live-dot ${livePulse ? "animate-pulse" : ""}`}
                      title="Live price stream"
                    />
                  )}
                </div>
                <div className="mt-1 truncate text-xs text-[var(--muted)] sm:text-sm">
                  {pair}
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className="inline-flex rounded-md border border-[var(--border)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setInvestMode("short")}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                      investMode === "short"
                        ? "bg-[var(--accent)] text-black"
                        : "text-[var(--muted)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    Short-term
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvestMode("long")}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                      investMode === "long"
                        ? "bg-[var(--accent)] text-black"
                        : "text-[var(--muted)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    Long-term
                  </button>
                </div>
                <div className="text-right">
                  <div className="text-xl font-semibold sm:text-2xl">
                    {formatPrice(selected?.lastPrice)}
                  </div>
                  <div
                    className={
                      (selected?.change24h || 0) >= 0 ? "positive" : "negative"
                    }
                  >
                    {formatPct(selected?.change24h)}
                  </div>
                </div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Stat label="24h High" value={formatPrice(selected?.high24h)} />
              <Stat label="24h Low" value={formatPrice(selected?.low24h)} />
              <Stat label="Volume" value={formatCompact(selected?.volume24h)} />
              <Stat
                label={venue === "futures" ? "Mark" : "Spread"}
                value={
                  venue === "futures"
                    ? formatPrice(selected?.markPrice ?? selected?.lastPrice)
                    : selected
                      ? formatPrice(Math.abs(selected.ask - selected.bid), 4)
                      : "—"
                }
              />
            </div>
          </div>

          <div className="h-[280px] w-full shrink-0 sm:h-[360px] lg:h-[420px]">
            <CandleChart
              candles={candles}
              interval={interval}
              onIntervalChange={setIntervalTf}
              source={candleSource}
              rangeLabel={candleRangeLabel}
            />
          </div>

          <div className="relative z-10 shrink-0">
            <AiInsightPanel
              prediction={prediction}
              loading={insightLoading}
              onRefresh={() => void loadInsight()}
              onResetLock={() => void resetOneHourLock()}
              resetting={resettingLock}
              analysisWindow={analysisWindow}
            />
          </div>
        </div>

        <div className="hidden md:sticky md:top-3 md:block md:max-h-[calc(100dvh-6rem)] md:self-start">
          <OrderBookPanel orderbook={orderbook} trades={trades} />
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5">
      <div className="text-[10px] uppercase text-[var(--muted)]">{label}</div>
      <div className="truncate font-medium">{value}</div>
    </div>
  );
}
