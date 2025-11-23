import fetch from "node-fetch";

const API_KEY = "72ce9135-2bbf-4c50-afdd-d52b868f5dec";
const WALLET = "8WDQhEo3VPEe88jHnHrUU51uhDJHdwnXNKKf9E8G8MLr";

async function getTransactions(address) {
  const url = `https://api.helius.xyz/v0/addresses/${address}/transactions?api-key=${API_KEY}&limit=20`;

  const res = await fetch(url);
  if (!res.ok) {
    console.error("Błąd:", res.status, await res.text());
    return [];
  }

  return res.json();
}

function formatDate(unix) {
  return new Date(unix * 1000).toLocaleString();
}

function parseStakeInstructions(instructions) {
  const stakeActions = [];
  if (!instructions) return stakeActions;

  for (const instr of instructions) {
    if (!instr.programId) continue;

    if (instr.programId === "Stake11111111111111111111111111111111111111") {
      let type = instr.parsed?.type || "unknown";
      let info = instr.parsed?.info || {};

      if (type === "unknown" && instr.data) {
        type = "withdraw";
        info = {
          stakeAccount: instr.accounts?.[0],
          destination: instr.accounts?.[1],
          lamports: instr.lamports || instr.instructionData?.lamports,
        };
      }

      if (type === "withdraw") {
        stakeActions.push({
          from: info.stakeAccount,
          to: info.destination,
          amount: info.lamports ? (info.lamports / 1e9).toFixed(6) : "unknown",
        });
      }
    }
  }

  return stakeActions;
}

async function run() {
  console.log(`📡 Pobieram transakcje portfela: ${WALLET}\n`);

  const txs = await getTransactions(WALLET);

  if (!txs.length) {
    console.log("❌ Brak transakcji.");
    return;
  }

  for (const tx of txs) {
    console.log("======================================");
    console.log(`🆔 Signature: ${tx.signature}`);
    console.log(`⏰ Timestamp: ${formatDate(tx.timestamp)}`);

    // Native Transfers
    if (tx.nativeTransfers?.length) {
      for (const t of tx.nativeTransfers) {
        if (t.fromUserAccount === WALLET) {
          console.log(`Przesłał do: ${t.toUserAccount} ${(t.amount / 1e9).toFixed(6)} SOL`);
        }
        if (t.toUserAccount === WALLET) {
          console.log(`Otrzymał od: ${t.fromUserAccount} ${(t.amount / 1e9).toFixed(6)} SOL`);
        }
      }
    }

    // Stake Instructions w głównych instrukcjach
    const stakeMain = parseStakeInstructions(tx.instructions);
    // Stake Instructions w innerInstructions
    const stakeInner = parseStakeInstructions(
      tx.innerInstructions?.flatMap(i => i.instructions)
    );

    const stakeAll = [...stakeMain, ...stakeInner];

    if (stakeAll.length) {
      for (const s of stakeAll) {
        if (s.from === WALLET) {
          console.log(`Przesłał do: ${s.to} ${s.amount} SOL`);
        }
        if (s.to === WALLET) {
          console.log(`Otrzymał od: ${s.from} ${s.amount} SOL`);
        }
      }
    }

    console.log("======================================\n");
  }
}

run();
