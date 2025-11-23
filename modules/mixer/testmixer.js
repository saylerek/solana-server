// modules/mixer/mixer.js
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import bs58 from "bs58";
import {
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
  Connection,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_DIR = path.join(__dirname, "../chain_logs");
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const connection = new Connection(RPC, "confirmed");

/** Helper: create random splits of lamports */
function randomSplit(amountLamports, parts) {
  let remain = amountLamports;
  const result = [];
  for (let i = 0; i < parts - 1; i++) {
    // losowy fragment między 1% a 50% pozostałego
    const portion = Math.max(1, Math.floor(Math.random() * (remain / 2)));
    result.push(portion);
    remain -= portion;
  }
  result.push(remain);
  return result;
}

function createWallet() {
  const kp = Keypair.generate();
  return {
    publicKey: kp.publicKey.toBase58(),
    secretKeyBase58: bs58.encode(kp.secretKey),
    kp,
  };
}

/** Send specific lamports from sender Keypair instance to receiverPub (string) */
async function sendLamportsFromKeypair(senderKp, receiverPub, lamports) {
  if (lamports <= 0) return null;
  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: senderKp.publicKey,
      toPubkey: new PublicKey(receiverPub),
      lamports,
    })
  );
  const sig = await sendAndConfirmTransaction(connection, tx, [senderKp], { commitment: "confirmed" });
  return sig;
}

/** Send all available lamports (balance - feeEstimate) from sender Keypair to receiverPub */
async function sendAllFromKeypair(senderKp, receiverPub, feeEstimate = 5000) {
  const bal = await connection.getBalance(senderKp.publicKey, "confirmed");
  if (bal <= feeEstimate) throw new Error("Balance too low to send after subtracting feeEstimate");
  const lamportsToSend = bal - feeEstimate;
  const sig = await sendLamportsFromKeypair(senderKp, receiverPub, lamportsToSend);
  return { sig, lamportsSent: lamportsToSend };
}

/**
 * mixerTransfer
 * - Rozdziela środki na kilka części i przekazuje "całe" środki (po odjęciu fee) przez łańcuch
 *
 * @param {string} senderSecret - base58 private key (64 bytes secretKey)
 * @param {string} finalReceiver - final receiver pubkey (base58)
 * @param {object} options
 */
async function mixerTransfer(senderSecret, finalReceiver, options = {}) {
  const hops = options.hops ?? 3; // ile hopów max na ścieżce
  const branches = options.branches ?? 3; // na ile części rozdzielić
  const feeEstimate = options.feeEstimate ?? 5000; // lamports reserve for tx fee
  const senderKp = Keypair.fromSecretKey(bs58.decode(senderSecret));

  // check balance
  const balance = await connection.getBalance(senderKp.publicKey, "confirmed");
  if (balance <= feeEstimate + 1) throw new Error("Za mało SOL do mixowania (po odjęciu fee).");

  // split the usable balance (we keep feeEstimate in sender to avoid lock)
  const usable = balance - feeEstimate;
  const splits = randomSplit(usable, branches);

  const log = {
    started: new Date().toISOString(),
    rpc: RPC,
    initialPub: senderKp.publicKey.toBase58(),
    initialBalance: balance,
    feeEstimate,
    splits,
    paths: [],
  };

  for (let i = 0; i < splits.length; i++) {
    const branchLamports = splits[i];
    if (branchLamports <= 0) continue;

    // create first intermediate and move entire branchLamports from sender to first intermediate
    const firstHop = createWallet();
    // Instead of sending exact branchLamports (which might fail due to dynamic fees),
    // sendAll from sender but only for this branch: we create a temporary Keypair that will hold branchLamports.
    // Simpler: we send specific lamports (branchLamports) but ensure sender had enough (we use usable).
    try {
      const sig1 = await sendLamportsFromKeypair(senderKp, firstHop.publicKey, branchLamports);
      log.paths.push({
        branch: i,
        hop: 0,
        from: senderKp.publicKey.toBase58(),
        to: firstHop.publicKey,
        lamports: branchLamports,
        sig: sig1,
      });
    } catch (err) {
      log.paths.push({ branch: i, hop: 0, error: String(err) });
      // continue to next branch
      continue;
    }

    // teraz prześlij CAŁE środki z każdego pośrednika do kolejnych pośredników, zawsze używając sendAllFromKeypair
    let currentKp = firstHop.kp;
    for (let h = 1; h < hops; h++) {
      // wygeneruj następny hop
      const nextHop = createWallet();

      try {
        // send all available (balance - feeEstimate) z currentKp -> nextHop
        const res = await sendAllFromKeypair(currentKp, nextHop.publicKey, feeEstimate);
        log.paths.push({
          branch: i,
          hop: h,
          from: currentKp.publicKey.toBase58(),
          to: nextHop.publicKey,
          lamportsSent: res.lamportsSent,
          sig: res.sig,
        });
      } catch (err) {
        log.paths.push({ branch: i, hop: h, error: String(err) });
        // jeśli nie ma co wysyłać, przerwij pętlę tej ścieżki
        break;
      }
      // przełącz currentKp
      currentKp = nextHop.kp;
    }

    // na koniec wyślij wszystko co zostało z currentKp do finalReceiver
    try {
      const resFinal = await sendAllFromKeypair(currentKp, finalReceiver, feeEstimate);
      log.paths.push({
        branch: i,
        hop: "final",
        from: currentKp.publicKey.toBase58(),
        to: finalReceiver,
        lamportsSent: resFinal.lamportsSent,
        sig: resFinal.sig,
      });
    } catch (err) {
      log.paths.push({ branch: i, hop: "final", error: String(err) });
    }
  }

  log.finished = new Date().toISOString();
  const logfile = path.join(LOG_DIR, `mixer-${Date.now()}.json`);
  fs.writeFileSync(logfile, JSON.stringify(log, null, 2));
  console.log("Mixer finished, log saved:", logfile);
  return log;
}

export { mixerTransfer };
