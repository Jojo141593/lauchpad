# Lauchpad

Memecoin launchpad scaffold in the shape of [Pond](https://pond.fun): create a coin, trade it on a bonding curve, then graduate the reserves into a DEX pool.

Pond itself is a Linea launchpad (Quick and Geeky modes, Nile Exchange liquidity). This repo retargets that product shape:

- Solana: Anchor program, devnet only, graduation payload aimed at Raydium CPMM
- BNB: Foundry contracts, BSC testnet (chain id 97) only, PancakeSwap V2 migrator
- Web: one Next.js app

Mainnet is refused. The deploy scripts do not send transactions. Do not use real funds.

## Curve

Virtual constant product, shared by `packages/curve-math`, `programs/solana/curve`, and `contracts/bnb`:

- 800,000,000 tokens on the curve, 6 decimals
- 400,000,000 tokens held back for the pool
- virtual quote starts at the graduation target, virtual tokens at twice the curve supply
- trade fee 1%, split 70% protocol / 30% creator
- a buy that reaches the target locks the curve; `graduate` moves reserves and burns LP

Provisional targets, not mainnet parameters: **1 SOL** on devnet and **1 tBNB** on BSC testnet.

## Tests

```bash
npm install
npm test
cargo test --manifest-path programs/solana/Cargo.toml
forge test --root contracts/bnb
```

`scripts/deploy-solana.sh` and `scripts/deploy-bnb.sh` exit before broadcasting. `CLUSTER=mainnet-beta` and `CHAIN_ID=56` fail closed.

## Web preview

```bash
npm run dev
```

The UI simulates the same integers in the browser. It does not open a wallet or talk to mainnet. On-chain program ids are not deployed.

## Not in this scaffold

Anchor `anchor build` / a local validator, a live Raydium CPI, a PancakeSwap testnet fork, wallet connection, token metadata, and fixed-price sales. Fee levels, the production graduation threshold, branding, and any mainnet launch are open decisions.
