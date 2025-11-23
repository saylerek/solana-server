// utils/MultiHopSend.js
const fs = require("fs");
const path = require("path");
const { createWallet, LOG_DIR } = require("./WalletUtil");
const { sendAllSol } = require("./TransferUtil");
const { PublicKey } = require("@solana/web3.js");

async function multiHopTransfer(senderSecret, finalReceiverPub, numHops, logCallback) {
  const intermediates = [];
  for (let i = 0; i < numHops; i++) {
    const w = createWallet();
    intermediates.push(w);
    logCallback?.(`Generated intermediate wallet ${i}: ${w.publicKey}`);
  }

  const logFile = path.join(LOG_DIR, `multihop-${Date.now()}.json`);
  const logObj = { sender: senderSecret, receiver: finalReceiverPub, intermediates, steps: [] };
  fs.writeFileSync(logFile, JSON.stringify(logObj, null, 2));

  const pathKeys = [{ secret: senderSecret }];
  intermediates.forEach((w) => pathKeys.push({ secret: w.secretKeyBase58, public: w.publicKey }));
  pathKeys.push({ secret: null, public: finalReceiverPub });

  for (let i = 0; i < pathKeys.length - 1; i++) {
    const from = pathKeys[i];
    const to = pathKeys[i + 1];
    const toPub = new PublicKey(to.public);

    logCallback?.(`STEP ${i}: sending all from ${i === 0 ? "sender" : "intermediate_" + (i - 1)} -> ${toPub}`);
    try {
      const res = await sendAllSol(from.secret, toPub);
      logCallback?.(`STEP ${i} done: sent ${res.lamportsSent} lamports, sig=${res.signature}`);
      logObj.steps.push({ step: i, to: toPub, result: res });
      fs.writeFileSync(logFile, JSON.stringify(logObj, null, 2));
    } catch (err) {
      logCallback?.(`STEP ${i} failed: ${err.message}`);
      logObj.steps.push({ step: i, error: err.message });
      fs.writeFileSync(logFile, JSON.stringify(logObj, null, 2));
      throw err;
    }
  }

  logCallback?.("Multi-hop transfer completed");
  return logFile;
}

module.exports = { multiHopTransfer };
