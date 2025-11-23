// server/modules/autoTrace.js
import WebSocket from "ws";

const RPC_URL = "wss://api.mainnet-beta.solana.com";

function formatSol(amount) {
  return (amount / 1e9).toFixed(4);
}

export function registerAutoTrace(io, socket, wallet, jobs) {
  socket.on("start-autoTrace", async ({
    wallet: walletAddress,
    minSol = 0,
    maxSol = Number.MAX_SAFE_INTEGER,
  }, callback) => {
    if (!walletAddress) {
      callback({ error: "No wallet provided" });
      return;
    }

    const jobId = `${walletAddress}-${Date.now()}`;
    console.log(`🚀 [AutoTrace] Start websocket trace for ${walletAddress} (jobId=${jobId})`);

    let stopFlag = false;
    let currentWs = null;

    jobs[jobId] = {
      stop: () => {
        stopFlag = true;
        if (currentWs) {
          try { currentWs.close(); } catch {}
          currentWs = null;
        }
      }
    };

    function startWebSocketTrace(address) {
      if (stopFlag) return;

      // Zamknij poprzedni websocket jeśli istnieje
      if (currentWs) {
        try { currentWs.close(); } catch {}
        currentWs = null;
      }

      const ws = new WebSocket(RPC_URL);
      currentWs = ws;

      ws.on("open", () => {
        console.log(`🌐 WebSocket opened for ${address}`);
        socket.emit("log", { jobId, message: `🌐 Subscribed to ${address}` });

        // Subskrybuj wszystkie logi wspominające adres
        ws.send(JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "logsSubscribe",
          params: [
            { mentions: [address] },
            { commitment: "confirmed" }
          ]
        }));
      });

      ws.on("message", async (data) => {
        if (stopFlag) return;
        const msg = JSON.parse(data);

        if (msg.method === "logsNotification") {
          const logs = msg.params.result.value.logs || [];
          const sig = msg.params.result.value.signature;
          const time = new Date().toLocaleTimeString();

          // Szukamy logów z przelewem SOL (system program)
          const transferLog = logs.find(l => l.includes("transfer") || l.includes("lamports"));
          if (transferLog) {
            // 🔥 W tym miejscu możesz też odpalić getTransaction(sig) żeby mieć szczegóły
            const txDetails = await fetch("https://api.mainnet-beta.solana.com", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: 1,
                method: "getTransaction",
                params: [sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }]
              })
            }).then(r => r.json());

            if (txDetails?.result) {
              const tx = txDetails.result;
              const instructions = tx.transaction.message.instructions;
              const accounts = tx.transaction.message.accountKeys;

              // Przeskanuj instrukcje pod kątem natywnych transferów
              for (const ix of instructions) {
                if (ix.programIdIndex === 1 || ix.programIdIndex === 0) continue; // system prog zazwyczaj index 0
                // uproszczenie - w praktyce sprawdzaj system program
              }

              const inner = tx.meta.innerInstructions || [];
              for (const set of inner) {
                for (const ix of set.instructions) {
                  if (ix.programIdIndex === 1 || ix.programIdIndex === 0) continue;
                }
              }

              // Alternatywnie — Solana RPC meta pre/postBalances
              const pre = tx.meta.preBalances;
              const post = tx.meta.postBalances;

              for (let i = 0; i < pre.length; i++) {
                if (pre[i] > post[i]) {
                  const from = accounts[i];
                  const amount = pre[i] - post[i];
                  const toIndex = post.findIndex((p, idx) => p > pre[idx]);
                  if (toIndex !== -1) {
                    const to = accounts[toIndex];
                    if (from === address && amount >= minSol * 1e9 && amount <= maxSol * 1e9) {
                      const solAmount = formatSol(amount);
                      const logMsg = `[${time}] 💸 ${from} ➡️ ${to} | ${solAmount} SOL`;
                      console.log(logMsg);
                      socket.emit("log", { jobId, message: logMsg });
                      socket.emit("current-wallet", { jobId, wallet: to });

                      // Przełącz websocket na nowy adres
                      startWebSocketTrace(to);
                      return;
                    }
                  }
                }
              }
            }
          }
        }
      });

      ws.on("close", () => {
        console.log(`🔌 WebSocket closed for ${address}`);
      });

      ws.on("error", (err) => {
        console.error(`❌ WebSocket error for ${address}:`, err);
      });
    }

    // Start od początkowego adresu
    startWebSocketTrace(walletAddress);

    callback({ jobId });
  });

  socket.on("stop-autoTrace", (jobId, callback) => {
    const job = jobs[jobId];
    if (job) {
      job.stop?.();
      delete jobs[jobId];
      console.log(`🛑 Zatrzymano autoTrace job ${jobId}`);
      callback({ stopped: true });
    } else {
      callback({ stopped: false });
    }
  });
}
