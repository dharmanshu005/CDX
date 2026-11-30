"use client";

import type { OrderBook as OrderBookType, TradeTick } from "@/lib/types";
import { formatPrice } from "@/lib/utils";

export function OrderBookPanel({
  orderbook,
  trades,
}: {
  orderbook: OrderBookType | null;
  trades: TradeTick[];
}) {
  const asks = [...(orderbook?.asks || [])].slice(0, 12).reverse();
  const bids = [...(orderbook?.bids || [])].slice(0, 12);
  const maxQty = Math.max(
    0.0001,
    ...asks.map((a) => a.quantity),
    ...bids.map((b) => b.quantity)
  );

  return (
    <aside className="panel flex h-full max-h-[70dvh] min-h-0 flex-col overflow-hidden rounded-lg md:max-h-none">
      <div className="shrink-0 border-b border-[var(--border)] px-3 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
        Order book
      </div>
      <div className="grid grid-cols-3 gap-1 px-3 py-1 text-[10px] uppercase text-[var(--muted)]">
        <span>Price</span>
        <span className="text-right">Size</span>
        <span className="text-right">Total</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {asks.map((a) => (
          <div key={`a-${a.price}`} className="relative grid grid-cols-3 text-xs py-0.5">
            <div
              className="absolute inset-y-0 right-0 bg-[rgba(239,68,68,0.12)]"
              style={{ width: `${(a.quantity / maxQty) * 100}%` }}
            />
            <span className="relative negative">{formatPrice(a.price)}</span>
            <span className="relative text-right">{a.quantity.toFixed(4)}</span>
            <span className="relative text-right text-[var(--muted)]">
              {(a.price * a.quantity).toFixed(2)}
            </span>
          </div>
        ))}
        <div className="my-1 border-y border-[var(--border)] py-1 text-center text-sm font-semibold">
          {orderbook ? formatPrice(orderbook.bids[0]?.price) : "—"}
        </div>
        {bids.map((b) => (
          <div key={`b-${b.price}`} className="relative grid grid-cols-3 text-xs py-0.5">
            <div
              className="absolute inset-y-0 right-0 bg-[rgba(34,197,94,0.12)]"
              style={{ width: `${(b.quantity / maxQty) * 100}%` }}
            />
            <span className="relative positive">{formatPrice(b.price)}</span>
            <span className="relative text-right">{b.quantity.toFixed(4)}</span>
            <span className="relative text-right text-[var(--muted)]">
              {(b.price * b.quantity).toFixed(2)}
            </span>
          </div>
        ))}
      </div>
      <div className="border-t border-[var(--border)]">
        <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          Recent trades
        </div>
        <div className="max-h-40 overflow-y-auto px-3 pb-3">
          {trades.slice(0, 20).map((t, i) => (
            <div key={`${t.timestamp}-${i}`} className="flex justify-between text-xs py-0.5">
              <span className={t.isBuyerMaker ? "negative" : "positive"}>
                {formatPrice(t.price)}
              </span>
              <span>{t.quantity.toFixed(4)}</span>
              <span className="text-[var(--muted)]">
                {new Date(t.timestamp).toLocaleTimeString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
