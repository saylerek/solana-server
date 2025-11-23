// server/modules/solanaFlow.js
import fetch from "node-fetch";
import { getHeliusApiKey } from "../config/config.js";

function convertToMs(value, unit) {
  switch (unit) {
    case "ms": return value;
    case "sec": return value * 1000;
    case "min": return value * 60 * 1000;
    case "hour": return value * 60 * 60 * 1000;
    case "day": return value * 24 * 60 * 60 * 1000;
    default: return value * 1000;
  }
}

function formatTimeAgo(ms) {
  let remaining = ms;
  const days = Math.floor(remaining / (24 * 60 * 60 * 1000));
  remaining %= 24 * 60 * 60 * 1000;
  const hours = Math.floor(remaining / (60 * 60 * 1000));
  remaining %= 60 * 60 * 1000;
  const minutes = Math.floor(remaining / (60 * 1000));
  remaining %= 60 * 1000;
  const seconds = Math.floor(remaining / 1000);

  const parts = [];
  if (days) parts.push(`${days} day${days > 1 ? "s" : ""}`);
  if (hours) parts.push(`${hours} hour${hours > 1 ? "s" : ""}`);
  if (minutes) parts.push(`${minutes} min`);
  if (seconds) parts.push(`${seconds} sec`);

  return parts.length ? parts.join(", ") : "just now";
}

export function registerSolanaFlow(io, socket, wallet, jobs) {
  socket.on("start-solanaFlow", async ({
    wallet: walletAddress,
    minSol,
    maxSol,
    maxTimeDifference,
    unit,
    retryCount = 0,
    retryDelay = 5,
    retryUnit = "sec"
  }, callback) => {

    if (!walletAddress) {
      callback({ error: "No wallet provided" });
      return;
    }

    const jobId = `${walletAddress}-${Date.now()}`;
    console.log(`🚀 SolanaFlow start for ${walletAddress}, jobId=${jobId}`);

    const visited = new Set();
    const receivedAt = {};
    let stopFlag = false;

    jobs[jobId] = {
      stop: () => (stopFlag = true),
    };

    async function getTransactions(address) {
      const apiKey = getHeliusApiKey();
      const url = `https://api.helius.xyz/v0/addresses/${address}/transactions?api-key=${apiKey}&limit=5`;
      const res = await fetch(url);
      return res.json();
    }

    let retriesLeft = retryCount;

    async function traceWallet(address) {
      if (stopFlag || visited.has(address)) return;

      const now = Date.now();
      const maxTimeMs = convertToMs(maxTimeDifference, unit);
      let foundSomething = false;

      try {
        const txs = await getTransactions(address);

        for (const tx of txs) {
          if (stopFlag) break;

          const txTime = new Date(tx.timestamp * 1000).getTime();
          const timeDiff = now - txTime;

          if (timeDiff > maxTimeMs) continue;

          //
          // 🔥 1. NATIVE TRANSFERS
          //
          for (const transfer of tx.nativeTransfers || []) {
            const sol = transfer.amount / 1e9;

            if (
              transfer.fromUserAccount === address &&
              sol >= minSol &&
              sol <= maxSol
            ) {

              const lastReceived = receivedAt[address];
              if (lastReceived && txTime < lastReceived - 60_000) continue;

              foundSomething = true;
              const timeAgo = formatTimeAgo(timeDiff);
              visited.add(address);

              receivedAt[transfer.toUserAccount] = txTime;

              const msg = `[<#CCCCCC>${new Date().toLocaleTimeString()}<#FFFFFF>] <#FFD700>${address} ➡️ <#4ADE80>${transfer.toUserAccount} <white>| <#60A5FA>${sol.toFixed(4)} SOL <#FFFFFF>(<#F87171>${timeAgo} ago<#FFFFFF>)`;

              socket.emit("log", { jobId, message: msg });
              socket.emit("current-wallet", { jobId, wallet: transfer.toUserAccount });
              console.log(msg);

              await traceWallet(transfer.toUserAccount);
              break;
            }
          }

          //
          // 🔥🔥 2. WITHDRAW STAKE (NOWY BLOK)
          //
          for (const instr of tx.instructions || []) {
            if (stopFlag) break;

            if (
              instr.programId === "Stake11111111111111111111111111111111111111" &&
              instr.parsed?.type === "withdraw"
            ) {
              const lamports = instr.parsed.info.lamports;
              const from = instr.parsed.info.stakeAccount;
              const to = instr.parsed.info.destination;

              const sol = lamports / 1e9;

              if (from !== address) continue;
              if (sol < minSol || sol > maxSol) continue;

              foundSomething = true;
              const timeAgo = formatTimeAgo(timeDiff);
              visited.add(address);

              receivedAt[to] = txTime;

              const msg = `[${new Date().toLocaleTimeString()}] <#FACC15>WITHDRAW STAKE</> | <#FFD700>${from} ➡️ <#4ADE80>${to} | <#60A5FA>${sol.toFixed(4)} SOL <#FFFFFF>(${timeAgo} ago)`;

              socket.emit("log", { jobId, message: msg });
              socket.emit("current-wallet", { jobId, wallet: to });
              console.log(msg);

              await traceWallet(to);
              break;
            }
          }

          //
          // 🔥 3. TOKEN TRANSFERS
          //
          for (const tokenTransfer of tx.tokenTransfers || []) {
            if (stopFlag) break;
            if (tokenTransfer.mint == "So11111111111111111111111111111111111111112") continue;

            const msg = `[${new Date().toLocaleTimeString()}] 🪙 Token account found: ${tokenTransfer.mint} (${tokenTransfer.tokenAmount})`;

            foundSomething = true;
            socket.emit("log", { jobId, message: msg });
            socket.emit("token-found", { jobId, token: tokenTransfer.mint });
            console.log(msg);
          }
        }

        //
        // RETRIES
        //
        if (!foundSomething && retriesLeft > 0) {
          const delayMs = convertToMs(retryDelay, retryUnit);
          retriesLeft--;

          socket.emit("log", {
            jobId,
            message: `⏳ No new tx, retrying in ${retryDelay} ${retryUnit} (${retriesLeft} left)`
          });

          setTimeout(() => traceWallet(address), delayMs);
        } else if (!foundSomething && retriesLeft <= 0) {
          socket.emit("log", {
            jobId,
            message: `❌ No new transactions. Stopping trace for ${address}`
          });
          socket.emit("solanaFlow-done", { wallet: address });
        }

      } catch (e) {
        console.error("traceWallet error:", e);
        socket.emit("log", { jobId, message: `⚠️ Error: ${e.message}` });
      }
    }

    traceWallet(walletAddress);
    callback({ jobId });
  });

  socket.on("stop-solanaFlow", (jobId, callback) => {
    const job = jobs[jobId];
    if (job) {
      job.stop?.();
      delete jobs[jobId];
      callback({ stopped: true });
      console.log(`🛑 Stopped SolanaFlow job ${jobId}`);
    } else {
      callback({ stopped: false });
    }
  });
}
