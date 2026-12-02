"use client";

import { useEffect, useRef } from "react";
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type HistogramData,
  type Time,
} from "lightweight-charts";
import type { Candle } from "@/lib/types";

const INTERVALS = [
  "1m",
  "5m",
  "15m",
  "30m",
  "1h",
  "4h",
  "1d",
  "1w",
  "1M",
  "3M",
  "1Y",
] as const;

export function CandleChart({
  candles,
  interval,
  onIntervalChange,
  source,
  rangeLabel,
}: {
  candles: Candle[];
  interval: string;
  onIntervalChange: (i: string) => void;
  source?: "live" | "aggregated" | "demo";
  rangeLabel?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      layout: {
        background: { color: "transparent" },
        textColor: "#8b9bb0",
      },
      grid: {
        vertLines: { color: "#1e2936" },
        horzLines: { color: "#1e2936" },
      },
      rightPriceScale: { borderColor: "#1e2936" },
      timeScale: { borderColor: "#1e2936" },
      crosshair: { mode: 0 },
      width: containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
    });
    const candleSeries = chart.addCandlestickSeries({
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderVisible: false,
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
    });
    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
    });
    chart.priceScale("vol").applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });
    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    const ro = new ResizeObserver(() => {
      if (!containerRef.current || !chartRef.current) return;
      chartRef.current.applyOptions({
        width: containerRef.current.clientWidth,
        height: containerRef.current.clientHeight,
      });
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  const lastFullKey = useRef<string>("");

  useEffect(() => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current || !candles.length) {
      return;
    }

    const toCandle = (c: Candle): CandlestickData => ({
      time: Math.floor(c.time / 1000) as Time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    });
    const toVol = (c: Candle): HistogramData => ({
      time: Math.floor(c.time / 1000) as Time,
      value: c.volume,
      color: c.close >= c.open ? "rgba(34,197,94,0.35)" : "rgba(239,68,68,0.35)",
    });

    // Full replace when interval/history changes; incremental update() for live ticks
    const fullKey = `${interval}:${candles[0]?.time}:${candles.length > 2 ? candles[candles.length - 3]?.time : 0}`;
    const last = candles[candles.length - 1]!;
    if (fullKey !== lastFullKey.current) {
      lastFullKey.current = fullKey;
      candleSeriesRef.current.setData(candles.map(toCandle));
      volumeSeriesRef.current.setData(candles.map(toVol));
      chartRef.current?.timeScale().fitContent();
      return;
    }

    candleSeriesRef.current.update(toCandle(last));
    volumeSeriesRef.current.update(toVol(last));
  }, [candles, interval]);

  return (
    <div className="panel flex h-full min-h-0 w-full flex-col overflow-hidden rounded-lg">
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[var(--border)] p-2">
        <div className="flex shrink-0 items-center gap-1">
          {INTERVALS.map((i) => (
            <button
              key={i}
              onClick={() => onIntervalChange(i)}
              className={`rounded px-2 py-1 text-xs ${
                interval === i
                  ? "bg-[var(--accent)] text-black"
                  : "text-[var(--muted)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              {i}
            </button>
          ))}
        </div>
        {(source || rangeLabel) && (
          <span
            className={`ml-auto shrink-0 rounded px-2 py-1 text-[10px] uppercase tracking-wide ${
              source === "demo"
                ? "text-[var(--warning)]"
                : "text-[var(--muted)]"
            }`}
            title={
              rangeLabel ||
              (source === "live"
                ? "Native CoinDCX candle interval"
                : source === "aggregated"
                  ? "Built from native CoinDCX candles"
                  : "Demo candles — live interval unavailable")
            }
          >
            {rangeLabel
              ? interval === "3M"
                ? "3M range"
                : interval === "1Y"
                  ? "1Y range"
                  : rangeLabel
              : source === "live"
                ? "Live"
                : source === "aggregated"
                  ? "Aggregated"
                  : "Demo"}
          </span>
        )}
      </div>
      <div ref={containerRef} className="min-h-0 min-w-0 flex-1" />
    </div>
  );
}
