import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";
import { config } from "../config";
import { marketService } from "../market/marketService";
import { coinDcxSocket } from "../market/coindcxSocket";

let io: Server | null = null;

export function initClientHub(server: HttpServer): Server {
  io = new Server(server, {
    cors: {
      origin: config.corsOrigin,
      methods: ["GET", "POST"],
    },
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
  });

  marketService.on("orderbook", (book) => {
    io?.to(`pair:${book.pair}`).emit("orderbook", book);
  });

  coinDcxSocket.on("trade", (payload) => {
    io?.emit("trade:raw", payload);
  });

  return io;
}

export function getIo(): Server | null {
  return io;
}
