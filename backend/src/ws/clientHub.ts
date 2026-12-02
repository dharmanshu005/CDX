import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";
import { config } from "../config";
import { marketService } from "../market/marketService";
import { coinDcxSocket } from "../market/coindcxSocket";
import type { TradeTick } from "../market/types";

let io: Server | null = null;
let bookPollTimer: NodeJS.Timeout | null = null;

function normalizeTrade(payload: unknown, fallbackPair?: string): TradeTick | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const nested =
    p.data && typeof p.data === "object"
      ? (p.data as Record<string, unknown>)
      : p;
  const price = Number(nested.p ?? nested.price ?? nested.last_price ?? 0);
  const quantity = Number(nested.q ?? nested.quantity ?? nested.qty ?? 0);
  const timestamp = Number(
    nested.T ?? nested.t ?? nested.timestamp ?? nested.time ?? Date.now()
  );
  const pair = String(
    nested.s ?? nested.pair ?? nested.market ?? nested.symbol ?? fallbackPair ?? ""
  );
  if (!Number.isFinite(price) || price <= 0) return null;
  return {
    pair,
    price,
    quantity: Number.isFinite(quantity) ? quantity : 0,
    timestamp: Number.isFinite(timestamp) ? timestamp : Date.now(),
    isBuyerMaker: Boolean(nested.m ?? nested.isBuyerMaker ?? false),
  };
}

export function initClientHub(server: HttpServer): Server {
  io = new Server(server, {
    cors: {
      origin: config.corsOrigin,
      methods: ["GET", "POST"],
    },
    // Help Render / proxies keep the connection alive
    pingInterval: 20000,
    pingTimeout: 25000,
  });

  io.on("connection", (socket: Socket) => {
    socket.emit("market:mode", marketService.getMode());

    socket.on("subscribe:pair", async (pair: string) => {
      if (!pair || typeof pair !== "string") return;
      socket.join(`pair:${pair}`);
      marketService.trackPair(pair);
      coinDcxSocket.subscribePair(pair);
      try {
        const [ticker, orderbook, trades] = await Promise.all([
          marketService.getTicker(pair),
          marketService.getOrderBook(pair, 20),
          marketService.getTrades(pair, 30),
        ]);
        if (ticker) socket.emit("ticker", ticker);
        socket.emit("orderbook", orderbook);
        socket.emit("trades", trades);
      } catch (err) {
        socket.emit("error:market", {
          message: err instanceof Error ? err.message : "subscribe failed",
        });
      }
    });

    socket.on("unsubscribe:pair", (pair: string) => {
      if (pair) socket.leave(`pair:${pair}`);
    });
  });

  marketService.on("tickers", (tickers) => {
    io?.emit("tickers", tickers);
    io?.emit("market:mode", marketService.getMode());
    // Also push per-pair so subscribed charts update immediately
    if (Array.isArray(tickers)) {
      for (const t of tickers) {
        if (t?.pair) io?.to(`pair:${t.pair}`).emit("ticker", t);
      }
    }
  });

  marketService.on("orderbook", (book) => {
    io?.to(`pair:${book.pair}`).emit("orderbook", book);
  });

  marketService.on("candles", (payload) => {
    if (!payload?.pair) return;
    io?.to(`pair:${payload.pair}`).emit("candles", payload);
  });

  coinDcxSocket.on("trade", (payload) => {
    io?.emit("trade:raw", payload);
    const trade = normalizeTrade(payload);
    if (!trade) return;
    if (trade.pair) {
      io?.to(`pair:${trade.pair}`).emit("trade", trade);
    }
  });

  // Keep books/trades warm for watched pairs (covers WS gaps on free hosts)
  if (bookPollTimer) clearInterval(bookPollTimer);
  bookPollTimer = setInterval(() => {
    void (async () => {
      for (const pair of marketService.getTrackedPairs().slice(0, 12)) {
        try {
          const [book, trades, ticker] = await Promise.all([
            marketService.getOrderBook(pair, 20),
            marketService.getTrades(pair, 30),
            marketService.getTicker(pair),
          ]);
          io?.to(`pair:${pair}`).emit("orderbook", book);
          io?.to(`pair:${pair}`).emit("trades", trades);
          if (ticker) io?.to(`pair:${pair}`).emit("ticker", ticker);
        } catch {
          /* ignore */
        }
      }
    })();
  }, Math.max(4000, config.marketPollIntervalMs));

  return io;
}

export function getIo(): Server | null {
  return io;
}
