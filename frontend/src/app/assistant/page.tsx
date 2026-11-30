"use client";

import { useState } from "react";
import { api } from "@/lib/api";

interface Msg {
  role: "user" | "assistant";
  text: string;
}

export default function AssistantPage() {
  const [pair, setPair] = useState("B-BTC_USDT");
  const [input, setInput] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      role: "assistant",
      text: "Ask about trends, entry/exit zones, or market context. I only explain structured SignalDesk analysis — I never invent prices or confidence scores.",
    },
  ]);
  const [loading, setLoading] = useState(false);

  const send = async () => {
    if (!input.trim() || loading) return;
    const message = input.trim();
    setInput("");
    setMsgs((m) => [...m, { role: "user", text: message }]);
    setLoading(true);
    try {
      const res = await api<{ reply: string }>("/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ message, pair }),
      });
      setMsgs((m) => [...m, { role: "assistant", text: res.reply }]);
    } catch (err) {
      setMsgs((m) => [
        ...m,
        {
          role: "assistant",
          text: err instanceof Error ? err.message : "Assistant unavailable",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">AI Crypto Assistant</h1>
        <p className="text-sm text-[var(--muted)]">
          LLM explanations over computed indicators and model outputs.
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={pair}
          onChange={(e) => setPair(e.target.value)}
          className="min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 text-sm"
          placeholder="Context pair e.g. B-BTC_USDT"
        />
      </div>
      <div className="panel flex h-[60vh] flex-col rounded-lg">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {msgs.map((m, i) => (
            <div
              key={i}
              className={`max-w-[90%] rounded-lg px-3 py-2 text-sm ${
                m.role === "user"
                  ? "ml-auto bg-[var(--accent)] text-black"
                  : "bg-[var(--bg-elevated)]"
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>
        <div className="flex gap-2 border-t border-[var(--border)] p-3">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void send()}
            placeholder="Is Bitcoin showing a bullish or bearish trend?"
            className="flex-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <button
            onClick={() => void send()}
            disabled={loading}
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-black disabled:opacity-50"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
