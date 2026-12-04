"use client";

import Link from "next/link";
import { CHAINS } from "@lauchpad/config";
import { formatAmount, formatSpot } from "@lauchpad/curve-math";
import { useLaunches } from "../components/LaunchStore";

function progress(launch) {
  if (launch.phase !== "trading") return 100;
  return Number((launch.realQuote * 10000n) / launch.graduationQuote) / 100;
}

export default function HomePage() {
  const { ready, launches } = useLaunches();
  return (
    <main>
      <section className="hero">
        <div>
          <h1>Open a coin. Trade the curve. Graduate the pool.</h1>
          <p className="lede">
            A Pond-style launchpad for Solana and BNB. Coins start on a virtual-reserve curve.
            When the quote target is met, trading locks and liquidity is handed to Raydium or PancakeSwap.
          </p>
        </div>
        <aside className="panel">
          <h2>Test defaults</h2>
          {CHAINS.map((chain) => (
            <p key={chain.id}>
              <strong>{chain.label}</strong>
              <br />
              <span className="quiet">
                Graduate at {formatAmount(chain.graduationQuote, chain.quoteDecimals, 2)} {chain.quoteSymbol} into {chain.dex}. Trade fee 1%.
              </span>
            </p>
          ))}
        </aside>
      </section>
      <section className="grid">
        {!ready && <p className="quiet">Loading the pond…</p>}
        {ready && launches.map((launch) => {
          return (
            <Link key={launch.id} href={`/token/${launch.id}`} className="card">
              <header>
                <span className="symbol">{launch.symbol.slice(0, 1)}</span>
                <span className="tag">{launch.phase}</span>
              </header>
              <h2>{launch.name}</h2>
              <p className="quiet">{launch.symbol} · {launch.chainLabel}</p>
              <div className="meter" aria-label={`${progress(launch)} percent to graduation`}>
                <span style={{ width: `${progress(launch)}%` }} />
              </div>
              <p>
                {formatSpot(launch)} {launch.quoteSymbol} / token
              </p>
            </Link>
          );
        })}
      </section>
    </main>
  );
}
