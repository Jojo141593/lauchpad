import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CHAINS, assertDeployTarget, assertSafeChain } from "../src/index.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

test("configured chains are devnet and BSC testnet only", () => {
  assert.deepEqual(
    CHAINS.map((chain) => [chain.id, chain.cluster, chain.chainId]),
    [
      ["solana", "devnet", null],
      ["bnb", "testnet", 97],
    ],
  );
  const blob = JSON.stringify(CHAINS, (_key, value) => (typeof value === "bigint" ? value.toString() : value));
  assert.equal(blob.includes("mainnet"), false);
  assert.equal(blob.includes("api.mainnet"), false);
  for (const chain of CHAINS) assertSafeChain(chain);
});

test("mainnet targets throw", () => {
  assert.throws(() => assertSafeChain({ cluster: "mainnet-beta", chainId: null }), /mainnet/i);
  assert.throws(() => assertDeployTarget({ cluster: "mainnet-beta" }), /Refusing/);
  assert.throws(() => assertDeployTarget({ chainId: 56 }), /56/);
  assert.throws(() => assertDeployTarget({ chainId: 1 }), /1/);
  assert.doesNotThrow(() => assertDeployTarget({ cluster: "devnet", chainId: 97 }));
});

test("deploy scripts refuse mainnet and do not broadcast", () => {
  const solana = resolve(root, "scripts/deploy-solana.sh");
  const bnb = resolve(root, "scripts/deploy-bnb.sh");
  const ok = execFileSync("bash", [solana], { encoding: "utf8" });
  assert.match(ok, /No transaction sent/);
  const bnbOk = execFileSync("bash", [bnb], { encoding: "utf8" });
  assert.match(bnbOk, /No transaction sent/);
  assert.throws(() => execFileSync("bash", [solana], { encoding: "utf8", env: { ...process.env, CLUSTER: "mainnet-beta" } }));
  assert.throws(() => execFileSync("bash", [bnb], { encoding: "utf8", env: { ...process.env, CHAIN_ID: "56" } }));
});
