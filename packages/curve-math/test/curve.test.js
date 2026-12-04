import test from "node:test";
import assert from "node:assert/strict";
import {
  applyBuy,
  applyGraduate,
  applySell,
  formatSpot,
  freshLaunch,
  hydrateLaunch,
  serializeLaunch,
  tokensOut,
} from "../src/index.js";

const sol = {
  id: "solana",
  label: "Solana Devnet",
  quoteSymbol: "SOL",
  quoteDecimals: 9,
  tokenDecimals: 6,
  graduationQuote: 1_000_000_000n,
  dex: "Raydium",
};

const bnb = {
  id: "bnb",
  label: "BNB Smart Chain Testnet",
  quoteSymbol: "tBNB",
  quoteDecimals: 18,
  tokenDecimals: 6,
  graduationQuote: 10n ** 18n,
  dex: "PancakeSwap",
};

test("0.1 quote buy matches the shared vector and the next buy is worse", () => {
  for (const [chain, gross] of [
    [sol, 100_000_000n],
    [bnb, 10n ** 17n],
  ]) {
    const created = freshLaunch({ id: "t", name: "Lily", symbol: "LILY", chain });
    const first = applyBuy(created, gross);
    assert.equal(first.tokensOut, 144131028207462n);
    assert.equal(first.protocolFee * 10n + first.creatorFee * 10n > 0n, true);
    assert.equal(first.protocolFee + first.creatorFee + first.net, gross);
    const second = applyBuy(first.launch, gross);
    assert.equal(second.tokensOut, 120309706350135n);
    assert.ok(second.tokensOut < first.tokensOut);
  }
});

test("selling half of the first buy returns the shared quote", () => {
  const created = freshLaunch({ id: "t", name: "Lily", symbol: "LILY", chain: bnb });
  const bought = applyBuy(created, 10n ** 17n);
  const sold = applySell(bought.launch, bought.tokensOut / 2n);
  assert.equal(sold.grossQuote, 51834683182468095n);
  assert.equal(sold.net, 51316336350643415n);
  assert.equal(sold.protocolFee, 362842782277276n);
  assert.equal(sold.creatorFee, 155504049547404n);
});

test("a buy larger than the curve caps, locks, and graduation burns LP into the pool", () => {
  const created = freshLaunch({ id: "t", name: "Lily", symbol: "LILY", chain: bnb });
  const bought = applyBuy(created, 2n * 10n ** 18n);
  assert.equal(bought.tokensOut, created.curveSupply);
  assert.equal(bought.refund, 2n * 10n ** 18n - 1010101010101010101n);
  assert.equal(bought.launch.phase, "locked");
  assert.throws(() => applyBuy(bought.launch, 10n ** 17n), /not trading/);
  const graduated = applyGraduate(bought.launch);
  assert.equal(graduated.launch.phase, "graduated");
  assert.equal(graduated.lpBurned, true);
  assert.equal(graduated.poolQuote, 10n ** 18n);
  assert.equal(graduated.poolToken, created.curveSupply / 2n);
  assert.equal(graduated.dex, "PancakeSwap");
  assert.throws(() => applyGraduate(graduated.launch), /not ready/);
});

test("exact graduation quote drains the curve inventory", () => {
  const created = freshLaunch({ id: "t", name: "Lily", symbol: "LILY", chain: sol });
  const out = tokensOut(created.virtualQuote, created.virtualToken, created.graduationQuote);
  assert.equal(out, created.curveSupply);
});

test("a fresh curve has a visible sub-unit spot price", () => {
  const created = freshLaunch({ id: "t", name: "Lily", symbol: "LILY", chain: sol });
  assert.equal(formatSpot(created), "0.000000000625");
});

test("launches round-trip through JSON storage", () => {
  const created = freshLaunch({ id: "t", name: "Lily", symbol: "LILY", chain: sol, description: "local" });
  const bought = applyBuy(created, 100_000_000n).launch;
  const restored = hydrateLaunch(JSON.parse(JSON.stringify(serializeLaunch(bought))));
  assert.equal(restored.realQuote, bought.realQuote);
  assert.equal(restored.virtualToken, bought.virtualToken);
  assert.equal(restored.phase, "trading");
});
