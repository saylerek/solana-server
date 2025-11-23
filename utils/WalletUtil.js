// server/utils/WalletUtil.js
import fs from "fs";
import path from "path";
import bs58 from "bs58";
import { Keypair } from "@solana/web3.js";

const LOG_DIR = path.join(process.cwd(), "server", "utils", "chain_logs");
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

export function createWallet() {
  const kp = Keypair.generate();
  const secretBase58 = bs58.encode(Buffer.from(kp.secretKey));
  const obj = {
    publicKey: kp.publicKey.toBase58(),
    secretKeyBase58: secretBase58,
    note: "UNENCRYPTED private key (base58) - devnet testing only",
  };

  const filename = `wallet-${obj.publicKey}.json`;
  const filepath = path.join(LOG_DIR, filename);
  fs.writeFileSync(filepath, JSON.stringify(obj, null, 2), "utf8");

  return { ...obj, filepath };
}

export function saveWalletObj(obj, name) {
  const filepath = path.join(LOG_DIR, name);
  fs.writeFileSync(filepath, JSON.stringify(obj, null, 2), "utf8");
  return filepath;
}

export { LOG_DIR };
