import http from "http";
import { config } from "./config";
import { createApp } from "./app";
import { connectDb } from "./db";
import { connectCache } from "./cache";
import { marketService } from "./market/marketService";
import { coinDcxSocket } from "./market/coindcxSocket";
import { initClientHub } from "./ws/clientHub";
import { startAlertWorker } from "./workers/alertWorker";
import { startSettlementWorker } from "./workers/settlementWorker";

async function main() {
  await connectDb();
  await connectCache();

  const app = createApp();
  const server = http.createServer(app);
  initClientHub(server);

  await marketService.start();
  await coinDcxSocket.start();
  startAlertWorker();
  startSettlementWorker();

  server.listen(config.port, () => {
    console.log(`[api] SignalDesk backend listening on :${config.port}`);
    console.log(`[api] market mode`, marketService.getMode());
  });
}

main().catch((err) => {
  console.error("Fatal startup error", err);
  process.exit(1);
});
