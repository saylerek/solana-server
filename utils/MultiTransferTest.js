// MultiHopTransfer.js
const fs = require('fs');
const path = require('path');
const { createWallet, saveWalletObj, LOG_DIR } = require('./WalletUtil');
const { transferAndWait } = require('./TransferUtil');
const { clusterApiUrl, Connection, LAMPORTS_PER_SOL } = require('@solana/web3.js');
const bs58 = require('bs58');

const RPC = process.env.RPC_URL || clusterApiUrl('devnet');
const connection = new Connection(RPC, 'confirmed');

async function airdropIfNeeded(pubkey, amountSol = 1) {
  // próbuj airdrop na devnet; ignore failures (retry small amount)
  try {
    const sig = await connection.requestAirdrop(pubkey, Math.floor(amountSol * LAMPORTS_PER_SOL));
    await connection.confirmTransaction(sig, 'confirmed');
    return sig;
  } catch (e) {
    // fallback: try smaller airdrop
    try {
      const sig2 = await connection.requestAirdrop(pubkey, Math.floor(0.1 * LAMPORTS_PER_SOL));
      await connection.confirmTransaction(sig2, 'confirmed');
      return sig2;
    } catch (err2) {
      throw new Error('Airdrop failed: ' + err2.message);
    }
  }
}

async function runMultiHop(initialSenderSecretBase58, finalReceiverPub, options = {}) {
  // options:
  //  - hops: number (default 10)
  //  - amountSol: desired amount to reach final receiver
  //  - logFile: path
  const hops = options.hops ?? 10;
  const amountSol = options.amountSol ?? 0.5; // what should reach final receiver
  const logFile = options.logFile || path.join(LOG_DIR, `multihop-${Date.now()}.json`);

  const log = {
    startedAt: new Date().toISOString(),
    rpc: RPC,
    hops,
    amountSol,
    steps: []
  };

  // 1) create intermediate wallets
  const intermediates = [];
  for (let i = 0; i < hops; i++) {
    const w = createWallet();
    intermediates.push(w);
    log.steps.push({ step: `create_wallet_${i}`, publicKey: w.publicKey, filepath: w.filepath });
    console.log(`Created intermediate ${i}: ${w.publicKey}`);
  }

  // Build path: sender -> i0 -> i1 -> ... -> iN -> finalReceiver
  const pathKeys = [ { secret: initialSenderSecretBase58, public: null } ];
  intermediates.forEach(w => pathKeys.push({ secret: w.secretKeyBase58, public: w.publicKey }));
  pathKeys.push({ secret: null, public: finalReceiverPub }); // receiver has no secret here (unless provided)

  // 2) ensure sender has funds (airdrop)
  const senderSecret = initialSenderSecretBase58;
  const senderPublic = bs58.decode(senderSecret); // not used; we need public by creating keypair to get pub
  const tempKP = await (async () => {
    // reconstruct Keypair to get pubkey string
    const { Keypair } = require('@solana/web3.js');
    const sk = Uint8Array.from(bs58.decode(senderSecret));
    const kp = Keypair.fromSecretKey(sk);
    return kp;
  })();

  try {
    console.log('Requesting airdrop for initial sender on devnet...');
    const sig = await airdropIfNeeded(tempKP.publicKey, 1);
    console.log('Airdrop sig:', sig);
    log.steps.push({ step: 'airdrop', signature: sig, pubkey: tempKP.publicKey.toBase58() });
  } catch (e) {
    console.error('Airdrop failed:', e.message);
    log.steps.push({ step: 'airdrop_failed', error: e.message });
    fs.writeFileSync(logFile, JSON.stringify(log, null, 2), 'utf8');
    throw e;
  }

  // 3) sequential transfers: for each hop, transfer entire available balance (sendAllAvailable: true)
  // so money flows along chain until finalReceiver receives amountSol (or equals available)
  for (let i = 0; i < pathKeys.length - 1; i++) {
    const from = pathKeys[i];      // { secret, public }
    const to = pathKeys[i + 1];   // { secret?, public }

    // from.secret must exist for sending; pathKeys[0] has secret (initial sender), intermediates have secret.
    if (!from.secret) {
      const msg = `No secret key for step ${i}, cannot send. Aborting.`;
      console.error(msg);
      log.steps.push({ step: `error_step_${i}`, error: msg });
      break;
    }

    const receiverPub = to.public;
    console.log(`STEP ${i}: transferring ALL available from ${i===0 ? 'initial sender' : 'intermediate_'+(i-1)} -> ${receiverPub}`);

    try {
      // use transferAndWait so we ensure money arrived before next hop
      const res = await transferAndWait(from.secret, receiverPub, 0, {
        sendAllAvailable: true,
        timeoutMs: 120000, // 2 min per hop
        pollIntervalMs: 2000,
      });

      console.log(`STEP ${i} done. sig=${res.signature}, sent=${res.lamportsSent}`);
      log.steps.push({ step: `hop_${i}`, fromPublic: i===0 ? tempKP.publicKey.toBase58() : pathKeys[i].public, toPublic: receiverPub, result: res });
    } catch (err) {
      console.error(`STEP ${i} failed:`, err.message || err);
      log.steps.push({ step: `hop_${i}_failed`, error: (err.message || String(err)) });
      // write log and abort
      fs.writeFileSync(logFile, JSON.stringify(log, null, 2), 'utf8');
      throw err;
    }
  }

  log.finishedAt = new Date().toISOString();
  fs.writeFileSync(logFile, JSON.stringify(log, null, 2), 'utf8');
  console.log('Multi-hop completed. Log saved to', logFile);
  return logFile;
}

// Export for CLI usage
module.exports = { runMultiHop };

// If run directly:
if (require.main === module) {
  (async () => {
    try {
      // Example: generate an initial sender now (for tests) and a final receiver
      const { createWallet } = require('./WalletUtil');
      const sender = createWallet();
      const receiver = createWallet();

      console.log('Initial sender pub:', sender.publicKey);
      console.log('Final receiver pub:', receiver.publicKey);
      // run with sender.secretKeyBase58 as source
      const lf = await runMultiHop(sender.secretKeyBase58, receiver.publicKey, { hops: 10, amountSol: 0.5 });
      console.log('Log file:', lf);
    } catch (e) {
      console.error('Fatal error:', e);
    }
  })();
}
