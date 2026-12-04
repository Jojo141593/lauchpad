/**
 * Networks this MVP is allowed to talk about.
 * Solana mainnet-beta, BSC mainnet (56), and Ethereum mainnet (1) are absent on purpose.
 */

export const CHAINS = [
  {
    id: "solana",
    label: "Solana Devnet",
    cluster: "devnet",
    chainId: null,
    rpc: "https://api.devnet.solana.com",
    quoteSymbol: "SOL",
    quoteDecimals: 9,
    tokenDecimals: 6,
    graduationQuote: 1_000_000_000n,
    dex: "Raydium",
  },
  {
    id: "bnb",
    label: "BNB Smart Chain Testnet",
    cluster: "testnet",
    chainId: 97,
    rpc: "https://bsc-testnet-rpc.publicnode.com",
    quoteSymbol: "tBNB",
    quoteDecimals: 18,
    tokenDecimals: 6,
    graduationQuote: 10n ** 18n,
    dex: "PancakeSwap",
  },
];

const FORBIDDEN_CLUSTERS = new Set(["mainnet", "mainnet-beta"]);
const FORBIDDEN_CHAIN_IDS = new Set([1, 56]);

export function getChain(id) {
  const chain = CHAINS.find((item) => item.id === id);
  if (!chain) throw new Error(`Unknown chain ${id}`);
  assertSafeChain(chain);
  return chain;
}

export function assertSafeChain(chain) {
  if (FORBIDDEN_CLUSTERS.has(chain.cluster) || FORBIDDEN_CHAIN_IDS.has(chain.chainId)) {
    throw new Error("Refusing mainnet. This MVP allows Solana devnet and BSC testnet (chain id 97) only.");
  }
}

export function assertDeployTarget({ cluster, chainId }) {
  if (cluster != null && cluster !== "devnet" && cluster !== "localnet") {
    throw new Error(`Refusing Solana cluster ${cluster}`);
  }
  if (chainId != null && chainId !== 97) {
    throw new Error(`Refusing chain id ${chainId}`);
  }
}
