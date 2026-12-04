#!/usr/bin/env bash
# Refuse every cluster except Solana devnet and localnet.
# This MVP does not send a transaction. Mainnet-beta is not a target.
set -euo pipefail

CLUSTER="${CLUSTER:-devnet}"
case "$CLUSTER" in
  devnet|localnet) ;;
  *)
    echo "Refusing cluster '$CLUSTER'. Only devnet and localnet are allowed." >&2
    exit 1
    ;;
esac

echo "No transaction sent. Mainnet is disabled."
echo "Solana cluster '$CLUSTER' is allowed, and this scaffold does not deploy."
