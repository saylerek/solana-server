// transfer_sol.js
// Generuje 2 Keypair, zapisuje je (base58), a potem przesyła SOL z pierwszego na drugi (devnet).
// Uwaga: prywatne klucze zapisywane są niezaszyfrowane — tylko do testów.

const fs = require('fs');
const path = require('path');
const bs58 = require('bs58');
const {
  Keypair,
  Connection,
  clusterApiUrl,
  LAMPORTS_PER_SOL,
  Transaction,
  SystemProgram,
  sendAndConfirmTransaction,
} = require('@solana/web3.js');

const SENDER_FILE = path.join(__dirname, 'sender.json');
const RECEIVER_FILE = path.join(__dirname, 'receiver.json');

// Helper: save keypair as base58 secret
function saveKeypairToFile(kp, filepath) {
  const payload = {
    publicKey: kp.publicKey.toBase58(),
    secretKeyBase58: bs58.encode(Buffer.from(kp.secretKey)),
    note: 'UNENCRYPTED private key as base58 string. For testing only.'
  };
  fs.writeFileSync(filepath, JSON.stringify(payload, null, 2), 'utf8');
}

// Helper: load keypair from file with secretKeyBase58
function loadKeypairFromFile(filepath) {
  const raw = JSON.parse(fs.readFileSync(filepath, 'utf8'));
  const secretBytes = bs58.decode(raw.secretKeyBase58);
  return Keypair.fromSecretKey(Uint8Array.from(secretBytes));
}

async function main() {
  // 1) Połączenie do devnet (zmień na 'mainnet-beta' i RPC jeśli chcesz mainnet)
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed');

  // 2) Generujemy dwa Keypair (sender + receiver) i zapisujemy pliki
  const sender = Keypair.generate();
  const receiver = Keypair.generate();
  saveKeypairToFile(sender, SENDER_FILE);
  saveKeypairToFile(receiver, RECEIVER_FILE);
  console.log('Wygenerowano i zapisano klucze:');
  console.log('Sender:', sender.publicKey.toBase58(), '->', SENDER_FILE);
  console.log('Receiver:', receiver.publicKey.toBase58(), '->', RECEIVER_FILE);

  // 3) Pokaż początkowe salda (powinny być 0)
  let balSender = await connection.getBalance(sender.publicKey);
  let balReceiver = await connection.getBalance(receiver.publicKey);
  console.log('Saldo początkowe (lamports): sender=', balSender, 'receiver=', balReceiver);

  // 4) Airdrop 1 SOL do sendera (tylko na devnet / testnet)
  console.log('Requesting airdrop 1 SOL to sender (devnet)...');
  const airdropSig = await connection.requestAirdrop(sender.publicKey, 1 * LAMPORTS_PER_SOL);
  await connection.confirmTransaction(airdropSig, 'confirmed');
  console.log('Airdrop potwierdzony:', airdropSig);

  balSender = await connection.getBalance(sender.publicKey);
  console.log('Saldo sender po airdrop (lamports):', balSender, ' (~', balSender / LAMPORTS_PER_SOL, 'SOL )');

  // 5) Stwórz transakcję transferu (np. 0.5 SOL)
  const amountSol = 0.5;
  const lamportsToSend = Math.floor(amountSol * LAMPORTS_PER_SOL);

  console.log(`Wysyłam ${amountSol} SOL (${lamportsToSend} lamports) z ${sender.publicKey.toBase58()} -> ${receiver.publicKey.toBase58()}`);

  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: sender.publicKey,
      toPubkey: receiver.publicKey,
      lamports: lamportsToSend,
    })
  );

  // 6) Wyślij i poczekaj na potwierdzenie
  try {
    const signature = await sendAndConfirmTransaction(connection, tx, [sender], {
      commitment: 'confirmed',
    });
    console.log('Transakcja wysłana. Signature:', signature);
  } catch (err) {
    console.error('Błąd przy wysyłaniu transakcji:', err);
    process.exit(1);
  }

  // 7) Pokaż salda po transferze
  balSender = await connection.getBalance(sender.publicKey);
  balReceiver = await connection.getBalance(receiver.publicKey);
  console.log('Saldo po transferze (lamports): sender=', balSender, ' receiver=', balReceiver);
  console.log('sender SOL:', balSender / LAMPORTS_PER_SOL, ' receiver SOL:', balReceiver / LAMPORTS_PER_SOL);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
