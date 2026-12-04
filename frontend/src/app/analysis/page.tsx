"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import type { AiPrediction, MarketMode, Ticker } from "@/lib/types";
import {
  marketBias,
  pickOverviewTickers,
  signalCounts,
  topPicksToday,
  type ScannerRow,
} from "@/lib/analysisView";
import { cn, formatPct, formatPrice } from "@/lib/utils";
import type { InvestMode } from "@/lib/chartHorizon";
import { AnalysisDetailCard } from "@/components/AnalysisDetailCard";
import { OpportunityCard } from "@/components/OpportunityCard";
import { PairSearchSelect } from "@/components/PairSearchSelect";
import { TodayTopPicks } from "@/components/TodayTopPicks";

function AnalysisInner() {
  const params = useSearchParams();
  const initialPair = params.get("pair") || "B-BTC_USDT";
  const [pair, setPair] = useState(initialPair);
  const [investMode, setInvestMode] = useState<InvestMode>("short");
  const [timeframe, setTimeframe] = useState("1h");
  const [prediction, setPrediction] = useState<AiPrediction | null>(null);
  const [scanner, setScanner] = useState<ScannerRow[]>([]);
  const [tickers, setTickers] = useState<Ticker[]>([]);
  const [mode, setMode] = useState<MarketMode | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [scanLoading, setScanLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const overview = useMemo(() => pickOverviewTickers(tickers), [tickers]);
  const bias = useMemo(() => marketBias(scanner), [scanner]);
  const counts = useMemo(() => signalCounts(scanner), [scanner]);
  const opportunities = useMemo(() => {
    const actionable = scanner.filter(
      (r) => r.signal === "BUY" || r.signal === "SELL"
    );
    const sorted = [...(actionable.length ? actionable : scanner)].sort(
      (a, b) => b.confidence - a.confidence
    );
    return sorted.slice(0, 6);
  }, [scanner]);
  const topBuys = useMemo(() => topPicksToday(scanner, "BUY", 5), [scanner]);
  const topSells = useMemo(() => topPicksToday(scanner, "SELL", 5), [scanner]);

  const loadInsight = async (nextPair = pair) => {
    setLoading(true);
    setError(null);
    try {
      const insightRes = await api<{
        prediction: AiPrediction;
        analysisWindow?: AiPrediction["analysisWindow"];
      }>(
        `/api/ai/insight/${encodeURIComponent(nextPair)}?timeframe=${timeframe}&mode=${investMode}`
      );
      const pred = {
        ...insightRes.prediction,
        analysisWindow:
          insightRes.analysisWindow || insightRes.prediction.analysisWindow,
      };
      setPrediction(pred);
      setPair(pred.pair || nextPair);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to load analysis";
      setError(message);
      setPrediction(null);
    } finally {
      setLoading(false);
    }
  };

  const loadMarketContext = async () => {
    setScanLoading(true);
    try {
      const [tickerRes, scanRes] = await Promise.all([
        api<{ tickers: Ticker[]; mode: MarketMode }>(
          "/api/market/tickers?venue=futures"
        ),
        api<{
          results: ScannerRow[];
          topBuysToday?: ScannerRow[];
          topSellsToday?: ScannerRow[];
        }>(`/api/ai/scanner?limit=40&mode=${investMode}`).catch(() => ({
          results: [] as ScannerRow[],
        })),
      ]);
      setTickers(tickerRes.tickers || []);
      setMode(tickerRes.mode);
      // Prefer server-ranked tops when present; still keep full results for counts
      const rows = scanRes.results || [];
      setScanner(rows);
    } catch (err) {
      console.error(err);
    } finally {
      setScanLoading(false);
    }
  };

  useEffect(() => {
    void loadMarketContext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [investMode]);

  useEffect(() => {
    // Short mode always uses combined 1m–1h stack (horizon label 1h)
    setTimeframe((prev) => {
      if (investMode === "long") {
        return prev === "7d" || prev === "30d" ? prev : "30d";
      }
      return "1h";
    });
  }, [investMode]);

  useEffect(() => {
    void loadInsight(pair);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pair, timeframe, investMode]);

  // Keep overview prices + insight fresh without a full page refresh
  useEffect(() => {
    const tickersTimer = setInterval(() => {
      void api<{ tickers: Ticker[]; mode: MarketMode }>(
        "/api/market/tickers?venue=futures"
      )
        .then((res) => {
          setTickers(res.tickers || []);
          setMode(res.mode);
        })
        .catch(() => undefined);
    }, 5_000);
    const insightTimer = setInterval(() => {
      void loadInsight(pair);
    }, investMode === "short" ? 300_000 : 600_000);
    return () => {
      clearInterval(tickersTimer);
      clearInterval(insightTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pair, investMode, timeframe]);

  const openPair = (next: string) => {
    setPair(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("pair", next);
      window.history.replaceState({}, "", url.toString());
    }
  };

  const resetOneHourLock = async () => {
    setResetting(true);
    setError(null);
    try {
      const res = await api<{
        prediction: AiPrediction;
        analysisWindow?: AiPrediction["analysisWindow"];
      }>(
        `/api/ai/insight/${encodeURIComponent(pair)}/reset-lock?mode=${investMode}&timeframe=${timeframe}`,
        {
          method: "POST",
          body: JSON.stringify({
            symbol: prediction?.symbol || "",
            mode: investMode,
            timeframe,
          }),
        }
      );
      const pred = {
        ...res.prediction,
        analysisWindow: res.analysisWindow || res.prediction.analysisWindow,
      };
      setPrediction(pred);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to reset 1h prediction"
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="mx-auto min-w-0 max-w-3xl space-y-5 lg:max-w-5xl">
      {/* Market overview */}
      <section className="panel rounded-xl p-4 sm:p-5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          Market overview
        </div>
        <h1
          className={cn(
            "mt-1 text-2xl font-semibold sm:text-3xl",
            bias.tone === "buy" && "positive",
            bias.tone === "sell" && "negative"
          )}
        >
          {scanLoading && !scanner.length ? "Scanning…" : bias.label}
        </h1>
        <p className="mt-1 text-xs text-[var(--muted)]">
          AI reads the chart for you ·{" "}
          {investMode === "long" ? "long-term hold" : "short-term trade"}{" "}
          predictions with suggested open/close levels
          {mode?.demo ? " · demo fallback" : ""} · not trade execution
        </p>
        <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-4">
          {(overview.length
            ? overview
            : [
                { symbol: "BTC", lastPrice: 0, change24h: 0 },
                { symbol: "ETH", lastPrice: 0, change24h: 0 },
                { symbol: "SOL", lastPrice: 0, change24h: 0 },
              ]
          ).map((t) => (
            <div key={t.symbol} className="min-w-0">
              <div className="text-xs text-[var(--muted)]">{t.symbol}</div>
              <div className="truncate text-sm font-semibold sm:text-base">
                ${formatPrice(t.lastPrice)}
              </div>
              <div
                className={cn(
                  "text-xs",
                  (t.change24h || 0) >= 0 ? "positive" : "negative"
                )}
              >
                {formatPct(t.change24h)}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Signal summary */}
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
          Today&apos;s AI trading signals
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard
            value={String(counts.buy).padStart(2, "0")}
            label="Buy / Long"
            tone="buy"
          />
          <StatCard
            value={String(counts.sell).padStart(2, "0")}
            label="Sell / Short"
            tone="sell"
          />
          <StatCard
            value={String(counts.wait).padStart(2, "0")}
            label="Wait / Hold"
            sub="No clear setup"
          />
          <StatCard
            value={String(counts.total).padStart(2, "0")}
            label="Signals"
            sub="Analyzed coins"
          />
        </div>
      </section>

      <TodayTopPicks
        buys={topBuys}
        sells={topSells}
        loading={scanLoading}
        onOpen={openPair}
        selectedPair={pair}
      />

      {/* Controls */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="inline-flex w-full rounded-md border border-[var(--border)] p-0.5 sm:w-auto">
          <button
            type="button"
            onClick={() => setInvestMode("short")}
            className={`flex-1 rounded px-3 py-2 text-sm font-medium sm:flex-none ${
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
            className={`flex-1 rounded px-3 py-2 text-sm font-medium sm:flex-none ${
              investMode === "long"
                ? "bg-[var(--accent)] text-black"
                : "text-[var(--muted)] hover:bg-[var(--bg-elevated)]"
            }`}
          >
            Long-term
          </button>
        </div>
        <PairSearchSelect
          tickers={tickers}
          value={pair}
          onSelect={openPair}
          className="w-full sm:w-auto sm:min-w-[280px] sm:flex-1 sm:max-w-md"
        />
        {investMode === "short" ? (
          <div className="rounded-md border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 text-sm text-[var(--muted)]">
            All charts{" "}
            <span className="text-[var(--text)]">
              1m · 5m · 15m · 30m · 1h · 1d · 1w · 1M · 1Y
            </span>
          </div>
        ) : (
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 text-sm sm:w-auto"
          >
            <option value="7d">~1 week</option>
            <option value="30d">~1 month</option>
          </select>
        )}
        <button
          type="button"
          onClick={() => {
            void loadInsight(pair);
            void loadMarketContext();
          }}
          disabled={loading}
          className="rounded-md border border-[var(--border)] px-3 py-2 text-sm hover:bg-[var(--bg-elevated)] disabled:opacity-50"
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-[var(--danger)]/40 bg-[rgba(239,68,68,0.08)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}

      {/* Full detail for selected pair */}
      {prediction ? (
        <AnalysisDetailCard
          prediction={prediction}
          venue="futures"
          onResetLock={() => void resetOneHourLock()}
          resetting={resetting}
        />
      ) : (
        <div className="panel rounded-xl p-6 text-sm text-[var(--muted)]">
          {loading
            ? "Computing live TA + ML prediction…"
            : "Select a pair to load AI analysis."}
        </div>
      )}

      {/* Top opportunities */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
          Top AI opportunities
        </h2>
        {scanLoading && !opportunities.length && (
          <div className="text-sm text-[var(--muted)]">Scanning markets…</div>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          {opportunities.map((row) => (
            <OpportunityCard
              key={row.pair}
              row={row}
              expanded={row.pair === pair}
              detail={row.pair === pair ? prediction : null}
              onOpen={() => openPair(row.pair)}
            />
          ))}
        </div>
        {!scanLoading && !opportunities.length && (
          <div className="text-sm text-[var(--muted)]">
            No scanner opportunities yet. Insight for the selected pair above
            still uses live candles.
          </div>
        )}
      </section>
    </div>
  );
}

function StatCard({
  value,
  label,
  sub,
  tone,
}: {
  value: string;
  label: string;
  sub?: string;
  tone?: "buy" | "sell";
}) {
  return (
    <div className="panel rounded-xl p-4">
      <div
        className={cn(
          "text-2xl font-semibold sm:text-3xl",
          tone === "buy" && "positive",
          tone === "sell" && "negative"
        )}
      >
        {value}
      </div>
      <div className="mt-1 text-sm font-medium">{label}</div>
      {sub && <div className="text-xs text-[var(--muted)]">{sub}</div>}
    </div>
  );
}

export default function AnalysisPage() {
  return (
    <Suspense
      fallback={<div className="text-[var(--muted)]">Loading analysis…</div>}
    >
      <AnalysisInner />
    </Suspense>
  );
}
