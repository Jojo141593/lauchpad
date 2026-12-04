"use client";

import Link from "next/link";
import { LaunchStore } from "./LaunchStore";

export function Chrome({ children }) {
  return (
    <LaunchStore>
      <div className="shell">
        <header className="top">
          <Link href="/" className="mark">
            <strong>Lauchpad</strong>
            <span>Devnet and BSC testnet</span>
          </Link>
          <nav className="nav">
            <Link href="/">Coins</Link>
            <Link href="/create" className="primary">Launch</Link>
          </nav>
        </header>
        <p className="banner">
          Solana devnet and BSC testnet only. This screen simulates the curve in your browser.
          It does not send a transaction, spend funds, or connect to mainnet.
        </p>
        {children}
      </div>
    </LaunchStore>
  );
}
