// utils/TransferUtil.js
// Utility do transferu SOL (Node.js, ESM)
// Eksportuje: transfer, transferAndWait, sendAllSol

import bs58 from "bs58";
import {
  Keypair,
  Connection,
  LAMPORTS_PER_SOL,
  Transaction,
  SystemProgram,
  sendAndConfirmTransaction,
  PublicKey,
} from "@solana/web3.js";

/**
 * Helper: create Connection.
 * Uses process.env.RPC_URL if podane, otherwise mainnet RPC.
 */
function makeConnection() {
  const url =
    process.env.RPC_URL ||
    "https://solana-mainnet.api.syndica.io/api-key/2M4yaaFViiAgXXUNZS4WTHvPMTkbL3NLCGrexTjzqpfzmMd3Msxf6BiFrn86iMjwUtjgjbSHqJtFzDyW7BE3J2mwio1ZVddShHU";
  return new Connection(url, "confirmed");
}

/**
 * Helper: normalize private key input to Uint8Array (64 bytes).
 */
function privateKeyToUint8Array(input) {
  if (!input) throw new Error("No private key provided");
  if (typeof input === "string") {
    return Uint8Array.from(bs58.decode(input));
  }
  if (Buffer.isBuffer(input)) return Uint8Array.from(input);
  if (input instanceof Uint8Array) return input;
  if (Array.isArray(input)) return Uint8Array.from(input);
  throw new Error("Unsupported private key format");
}

/**
 * transfer(senderSecret, receiverPub, amountSol, opts)
 */
export async function transfer(senderPrivateKey, receiverPublicKey, amountSol, opts = {}) {
  const connection = makeConnection();
  const secretBytes = privateKeyToUint8Array(senderPrivateKey);
  const senderKeypair = Keypair.fromSecretKey(secretBytes);

  const senderBalance = await connection.getBalance(senderKeypair.publicKey, "confirmed");
  const feeEstimate = 5000;
  let lamportsToSend = Math.floor(amountSol * LAMPORTS_PER_SOL);

  if (opts.sendAllAvailable) {
    if (senderBalance > feeEstimate) {
      lamportsToSend = senderBalance - feeEstimate;
    } else {
      throw new Error("Saldo za niskie, aby wykonać transfer.");
    }
  } else {
    if (lamportsToSend + feeEstimate > senderBalance) {
      throw new Error("Saldo niewystarczające.");
    }
  }

  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: senderKeypair.publicKey,
      toPubkey: new PublicKey(receiverPublicKey),
      lamports: lamportsToSend,
    })
  );

  const signature = await sendAndConfirmTransaction(connection, tx, [senderKeypair], {
    commitment: "confirmed",
  });

  return { signature, lamportsSent: lamportsToSend, from: senderKeypair.publicKey.toBase58() };
}

/**
 * transferAndWait(...)
 */
export async function transferAndWait(senderPrivateKey, receiverPublicKey, amountSol, opts = {}) {
  const connection = makeConnection();
  const secretBytes = privateKeyToUint8Array(senderPrivateKey);
  const senderKeypair = Keypair.fromSecretKey(secretBytes);

  const receiverPub = new PublicKey(receiverPublicKey);
  const lamports = Math.floor(amountSol * LAMPORTS_PER_SOL);
  if (lamports <= 0) throw new Error("Amount must be > 0");

  const startBalance = await connection.getBalance(receiverPub, "confirmed");

  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: senderKeypair.publicKey,
      toPubkey: receiverPub,
      lamports,
    })
  );
  const signature = await sendAndConfirmTransaction(connection, tx, [senderKeypair], {
    commitment: "confirmed",
  });

  const targetBalance = startBalance + lamports;
  const timeoutMs = opts.timeoutMs ?? 60000;
  const pollIntervalMs = opts.pollIntervalMs ?? 2000;
  const startTs = Date.now();

  while (Date.now() - startTs < timeoutMs) {
    const current = await connection.getBalance(receiverPub, "confirmed");
    if (current >= targetBalance) {
      return { signature, lamportsSent: lamports, finalReceiverBalance: current };
    }
    await new Promise((res) => setTimeout(res, pollIntervalMs));
  }

  throw new Error(`Timeout waiting for receiver balance increase. signature=${signature}`);
}

/**
 * sendAllSol(...)
 */
export async function sendAllSol(senderPrivateKey, receiverPublicKey, opts = {}) {
  const connection = makeConnection();
  const senderBytes = privateKeyToUint8Array(senderPrivateKey);
  const senderKeypair = Keypair.fromSecretKey(senderBytes);

  const senderBalance = await connection.getBalance(senderKeypair.publicKey, "confirmed");
  const feeEstimate = opts.feeEstimate ?? 5000;

  if (senderBalance <= feeEstimate) {
    throw new Error("Saldo zbyt niskie, aby wykonać transfer.");
  }

  const lamportsToSend = senderBalance - feeEstimate;

  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: senderKeypair.publicKey,
      toPubkey: new PublicKey(receiverPublicKey),
      lamports: lamportsToSend,
    })
  );

  const signature = await sendAndConfirmTransaction(connection, tx, [senderKeypair], {
    commitment: "confirmed",
  });

  return { signature, lamportsSent: lamportsToSend, from: senderKeypair.publicKey.toBase58() };
}
