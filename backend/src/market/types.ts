export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type MarketVenue = "spot" | "futures";

export interface TickerSnapshot {
  market: string;
  pair: string;
  symbol: string;
  lastPrice: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  bid: number;
  ask: number;
  timestamp: number;
  /** spot = CoinDCX spot; futures = CoinDCX perpetual (e.g. BSB) */
  venue?: MarketVenue;
  markPrice?: number;
  fundingRate?: number;
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
}

export interface OrderBookSnapshot {
  pair: string;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  timestamp: number;
}

export interface TradeTick {
  pair: string;
  price: number;
  quantity: number;
  timestamp: number;
  isBuyerMaker: boolean;
}

export interface MarketDetails {
  pair: string;
  symbol: string;
  coindcxName: string;
  base: string;
  target: string;
  status: string;
  ecode: string;
}

export interface MarketDataProvider {
  name: string;
  getTickers(): Promise<TickerSnapshot[]>;
  getMarkets(): Promise<MarketDetails[]>;
  getCandles(
    pair: string,
    interval: string,
    limit?: number,
    venue?: MarketVenue
  ): Promise<Candle[]>;
  getOrderBook(pair: string, depth?: number): Promise<OrderBookSnapshot>;
  getTrades(pair: string, limit?: number): Promise<TradeTick[]>;
  resolvePair?(marketOrPair: string): string;
}
