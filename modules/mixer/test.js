import { mixerTransfer } from "./testmixer.js";

// 👇 podaj swój klucz prywatny (Base58) z którego będą wychodzić środki
const SENDER_SECRET_BASE58 = "4QqpXsmpRY4iYa4ZBJNhZYuwpz3K6vUcv6NQpwr6hyiwZCgwpHzDhxxNQevTBGxX4KyZyn1ztdN2ZYwVnLfJwnFQ";

// 👇 podaj publiczny adres odbiorcy
const FINAL_RECEIVER_PUB  = "4M1Vt9sXZQ5xLtCGycCREMKiaLS4BRaCSku7gSqy919K";

// uruchamiamy test
(async () => {
  try {
    const log = await mixerTransfer(SENDER_SECRET_BASE58, FINAL_RECEIVER_PUB, {
      hops: 3,
      branches: 2,
      feeEstimate: 5000, // lamports reserved per wallet to cover tx fees
    });
    console.log("Mixer completed. Summary:");
    console.log(JSON.stringify(log, null, 2));
  } catch (err) {
    console.error("❌ Mixer error:", err.message || err);
    // if error is an object, dump it:
    console.error(err);
  }
})();