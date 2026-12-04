#!/usr/bin/env bash
# Refuse every chain except BSC testnet (chain id 97).
# This MVP does not send a transaction. Chain id 56 is not a target.
set -euo pipefail

CHAIN_ID="${CHAIN_ID:-97}"
if [[ "$CHAIN_ID" != "97" ]]; then
  echo "Refusing chain id $CHAIN_ID. Only BSC testnet (97) is allowed." >&2
  exit 1
fi

echo "No transaction sent. Mainnet is disabled."
echo "BSC testnet (97) is allowed, and this scaffold does not deploy."
