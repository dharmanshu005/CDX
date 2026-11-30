import { EventEmitter } from "events";
import { config } from "../config";

/**
 * CoinDCX public Socket.IO ingest.
 * Official guidance historically pins socket.io-client@2.4.0.
 * Failures fall back to REST polling via MarketService.
 */
export class CoinDcxSocketBridge extends EventEmitter {
  private socket: any = null;
  private connected = false;
  private subscriptions = new Set<string>();

  get isConnected() {
    return this.connected;
  }

  async start(): Promise<void> {
    if (config.demoMode) {
      console.log("[coindcx-ws] skipped (demo mode)");
      return;
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const io = require("socket.io-client");
      this.socket = io(config.coindcxWsUrl, {
        transports: ["websocket"],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 2000,
        forceNew: true,
      });

      this.socket.on("connect", () => {
        this.connected = true;
        console.log("[coindcx-ws] connected");
        for (const channel of this.subscriptions) {
          this.socket.emit("join", { channelName: channel });
        }
      });

      this.socket.on("disconnect", () => {
        this.connected = false;
        console.warn("[coindcx-ws] disconnected");
      });

      this.socket.on("connect_error", (err: Error) => {
        this.connected = false;
        console.warn("[coindcx-ws] connect_error", err.message);
      });

      this.socket.on("new-trade", (payload: unknown) => {
        this.emit("trade", payload);
      });
      this.socket.on("depth-snapshot", (payload: unknown) => {
        this.emit("orderbook", payload);
      });
      this.socket.on("depth-update", (payload: unknown) => {
        this.emit("orderbook-update", payload);
      });
      this.socket.on("candlestick", (payload: unknown) => {
        this.emit("candle", payload);
      });
      this.socket.on("currentPrices@spot@10s", (payload: unknown) => {
        this.emit("prices", payload);
      });
    } catch (err) {
      console.warn(
        "[coindcx-ws] failed to initialize, REST polling remains active",
        err
      );
    }
  }

  subscribePair(pair: string) {
    const channels = [
      `${pair}@trades`,
      `${pair}@orderbook@20`,
      `candlestick@${pair}_1m`,
    ];
    for (const channel of channels) {
      this.subscriptions.add(channel);
      if (this.socket && this.connected) {
        this.socket.emit("join", { channelName: channel });
      }
    }
  }

  stop() {
    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        /* ignore */
      }
    }
    this.connected = false;
  }
}

export const coinDcxSocket = new CoinDcxSocketBridge();
