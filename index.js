import express from "express";
import http from "http";
import { Server } from "socket.io";

// import modułów
import { registerSolanaFlow } from "./modules/solanaFlow.js";
import { registerMixer } from "./modules/mixer.js";
import { registerAutoTrace } from "./modules/autoTrace.js";

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "https://solana-rey4qbo1n-saylereks-projects.vercel.app",
    credentials: true,
  },
});

// słownik aktywnych jobów
const jobs = {};

io.on("connection", (socket) => {
  const wallet = socket.handshake.auth.wallet;
  console.log("Wallet podłączony:", wallet);

  // rejestrujemy moduły
  registerSolanaFlow(io, socket, wallet, jobs);
  registerMixer(io, socket, wallet);
  registerAutoTrace(io, socket, wallet);

  socket.on("disconnect", () => {
    console.log("Wallet rozłączony:", wallet);
    // czyszczenie jobów związanych z tym walletem
    Object.keys(jobs).forEach((jobId) => {
      if (jobId.startsWith(wallet)) {
        clearInterval(jobs[jobId].interval);
        delete jobs[jobId];
      }
    });
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`✅ Socket.IO server działa na http://localhost:${PORT}`);
});