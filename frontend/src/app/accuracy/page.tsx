"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatPct, formatPrice } from "@/lib/utils";

export default function AccuracyPage() {
  const [accuracy, setAccuracy] = useState<Record<string, unknown> | null>(null);
  const [predictions, setPredictions] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    Promise.all([
      api<Record<string, unknown>>("/api/ai/accuracy"),
      api<{ predictions: Array<Record<string, unknown>> }>("/api/ai/predictions?limit=50"),
    ])
      .then(([a, p]) => {
        setAccuracy(a);
        setPredictions(p.predictions);
      })
      .catch(console.error);
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Prediction History & Accuracy</h1>
        <p className="text-sm text-[var(--muted)]">
          Predictions are stored before outcomes are known. Accuracy includes fee and slippage assumptions.
          Unverified claims are not shown as validated.
        </p>
      </div>

      {accuracy && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Card
            label="Sample size"
            value={String(accuracy.sampleSize ?? 0)}
          />
          <Card
            label="Overall accuracy"
            value={
              accuracy.overallAccuracy == null
                ? "Insufficient data"
                : `${((accuracy.overallAccuracy as number) * 100).toFixed(1)}%`
            }
          />
          <Card
            label="Avg simulated PnL"
            value={
              accuracy.avgSimulatedPnlPct == null
                ? "—"
                : formatPct(accuracy.avgSimulatedPnlPct as number)
            }
          />
        </div>
      )}
      {typeof accuracy?.note === "string" && accuracy.note.length > 0 ? (
        <div className="rounded-md border border-[var(--warning)]/30 bg-[rgba(240,180,41,0.08)] px-3 py-2 text-sm text-[var(--warning)]">
          {accuracy.note}
        </div>
      ) : null}

      <div className="panel overflow-x-auto rounded-lg">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="border-b border-[var(--border)] text-xs uppercase text-[var(--muted)]">
            <tr>
              <th className="px-3 py-2 text-left">Time</th>
              <th className="px-3 py-2 text-left">Coin</th>
              <th className="px-3 py-2 text-left">Signal</th>
              <th className="px-3 py-2 text-left">TF</th>
              <th className="px-3 py-2 text-left">Entry</th>
              <th className="px-3 py-2 text-left">Target</th>
              <th className="px-3 py-2 text-left">Stop</th>
              <th className="px-3 py-2 text-left">Settled</th>
              <th className="px-3 py-2 text-left">Outcome</th>
            </tr>
          </thead>
          <tbody>
            {predictions.map((p) => {
              const outcome = p.outcome as Record<string, unknown> | undefined;
              return (
                <tr key={String(p._id)} className="border-b border-[var(--border)]">
                  <td className="px-3 py-2">
                    {new Date(String(p.predictedAt)).toLocaleString()}
                  </td>
                  <td className="px-3 py-2">{String(p.symbol)}</td>
                  <td className="px-3 py-2">{String(p.signal)}</td>
                  <td className="px-3 py-2">{String(p.timeframe)}</td>
                  <td className="px-3 py-2">{formatPrice(Number(p.currentPrice))}</td>
                  <td className="px-3 py-2">{formatPrice(p.targetPrice as number | null)}</td>
                  <td className="px-3 py-2">{formatPrice(p.stopLoss as number | null)}</td>
                  <td className="px-3 py-2">{p.settled ? "Yes" : "Pending"}</td>
                  <td className="px-3 py-2">
                    {outcome
                      ? `${outcome.directionCorrect ? "Dir OK" : "Miss"} · PnL ${formatPct(outcome.pnlPct as number)}`
                      : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Card({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel rounded-lg p-3">
      <div className="text-xs uppercase text-[var(--muted)]">{label}</div>
      <div className="text-lg font-semibold">{value}</div>
    </div>
  );
}
