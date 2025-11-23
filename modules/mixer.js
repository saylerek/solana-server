import { PublicKey } from "@solana/web3.js";
import { createWallet } from "../utils/WalletUtil.js";
import { sendAllSol } from "../utils/TransferUtil.js";

export function registerMixer(io, socket) {
  socket.on("start-mix", async ({ senderSecret, finalWallet, numWallets }, callback) => {
    console.log(`[MIXER] Mix start: sender=${senderSecret}, final=${finalWallet}, hops=${numWallets}`);

    const intermediates = [];
    const fullLog = { sender: senderSecret, receiver: finalWallet, intermediates: [], steps: [] };

    // Tworzenie pośrednich portfeli
    for (let i = 0; i < numWallets; i++) {
      const w = createWallet();
      intermediates.push(w);
      fullLog.intermediates.push(w);
      console.log(`[MIXER] Created intermediate wallet ${i + 1}: ${w.publicKey}`);
    }

    const pathKeys = [{ secret: senderSecret }];
    intermediates.forEach((w) => pathKeys.push({ secret: w.secretKeyBase58, public: w.publicKey }));
    pathKeys.push({ secret: null, public: finalWallet });

    console.log(`[MIXER] Full path keys:`, pathKeys.map((k) => k.public ?? "SENDER"));

    // Transfer krok po kroku
    try {
      for (let i = 0; i < pathKeys.length - 1; i++) {
        const from = pathKeys[i];
        const to = pathKeys[i + 1];
        const toPub = new PublicKey(to.public);

        console.log(`[MIXER] Sending SOL from step ${i + 1} (${from.public ?? "SENDER"}) to ${toPub.toBase58()}`);

        const res = await sendAllSol(from.secret, toPub);

        console.log(`[MIXER] Sent ${(res.lamportsSent / 1e9).toFixed(4)} SOL | sig=${res.signature}`);

        socket.emit("mixer-log", {
          message: `${res.from} ➡️ ${toPub.toBase58()} | ${(res.lamportsSent / 1e9).toFixed(4)} SOL | sig=${res.signature} (step ${i + 1}/${numWallets})`
        });

        fullLog.steps.push({
          step: i,
          from: res.from,
          to: toPub.toBase58(),
          sent: res.lamportsSent,
          signature: res.signature
        });
      }

      console.log(`[MIXER] Mix complete!`);
      callback?.({ success: true, log: fullLog });
      socket.emit("mix-complete", { success: true });
    } catch (err) {
      console.error(`[MIXER] ERROR:`, err);
      fullLog.steps.push({ error: err.message });
      callback?.({ success: false, log: fullLog, error: err.message });
      socket.emit("mix-complete", { success: false, error: err.message });
    }
  });
}
