"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { formatAmount, formatSpot, parseUnits, applyBuy, applySell } from "@lauchpad/curve-math";
import { useLaunches } from "../../../components/LaunchStore";

function progress(launch) {
  if (launch.phase !== "trading") return 100;
  return Number((launch.realQuote * 10000n) / launch.graduationQuote) / 100;
}

export default function TokenPage() {
  const params = useParams();
  const { ready, get, buy, sell, graduate } = useLaunches();
  const launch = ready ? get(params.id) : null;
  const [quote, setQuote] = useState("");
  const [tokens, setTokens] = useState("");
  const [error, setError] = useState("");

  if (!ready) return <main><p className="quiet">Loading the pond…</p></main>;
  if (!launch) {
    return (
      <main>
        <h1>Coin not in this browser</h1>
        <Link href="/create" className="button">Launch one</Link>
      </main>
    );
  }

  const price = formatSpot(launch);
  let buyPreview = "";
  let sellPreview = "";
  try {
    if (quote && launch.phase === "trading") {
      const result = applyBuy(launch, parseUnits(quote, launch.quoteDecimals));
      buyPreview = `${formatAmount(result.tokensOut, launch.tokenDecimals)} ${launch.symbol} · fee ${formatAmount(result.protocolFee + result.creatorFee, launch.quoteDecimals)} ${launch.quoteSymbol}${result.refund > 0n ? ` · refund ${formatAmount(result.refund, launch.quoteDecimals)}` : ""}${result.launch.phase === "locked" ? " · this buy locks the curve" : ""}`;
    }
  } catch (caught) {
    buyPreview = caught.message;
  }
  try {
    if (tokens && launch.phase === "trading") {
      const result = applySell(launch, parseUnits(tokens, launch.tokenDecimals));
      sellPreview = `You receive ${formatAmount(result.net, launch.quoteDecimals)} ${launch.quoteSymbol}`;
    }
  } catch (caught) {
    sellPreview = caught.message;
  }

  function onBuy(event) {
    event.preventDefault();
    setError("");
    try {
      buy(launch.id, parseUnits(quote, launch.quoteDecimals));
      setQuote("");
    } catch (caught) {
      setError(caught.message);
    }
  }

  function onSell(event) {
    event.preventDefault();
    setError("");
    try {
      sell(launch.id, parseUnits(tokens, launch.tokenDecimals));
      setTokens("");
    } catch (caught) {
      setError(caught.message);
    }
  }

  return (
    <main className="trade-layout">
      <section>
        <p className="tag">{launch.sample ? "Sample" : "Preview"} · {launch.chainLabel}</p>
        <h1>{launch.name}</h1>
        <p className="lede">{launch.description || "No description in this preview."}</p>
        <p>{price} {launch.quoteSymbol} per {launch.symbol}</p>
        <div className="meter" aria-label={`${progress(launch)} percent to graduation`}>
          <span style={{ width: `${progress(launch)}%` }} />
        </div>
        <p className="fine">
          {formatAmount(launch.phase === "graduated" ? launch.poolQuote : launch.realQuote, launch.quoteDecimals)} / {formatAmount(launch.graduationQuote, launch.quoteDecimals, 2)} {launch.quoteSymbol} · {launch.phase}
        </p>
        {launch.phase === "graduated" && (
          <p>
            Graduated to {launch.dex}. Pool holds {formatAmount(launch.poolToken, launch.tokenDecimals)} {launch.symbol} and {formatAmount(launch.poolQuote, launch.quoteDecimals)} {launch.quoteSymbol}. LP is burned in the simulated migration ({launch.pair}).
          </p>
        )}
      </section>
      <section className="form">
        <h2>Trade</h2>
        {launch.phase === "trading" && (
          <>
            <form onSubmit={onBuy}>
              <label>
                Buy with {launch.quoteSymbol}
                <input value={quote} onChange={(event) => setQuote(event.target.value)} inputMode="decimal" placeholder="0.1" />
              </label>
              {buyPreview && <p className="fine">{buyPreview}</p>}
              <button className="button" type="submit">Buy</button>
            </form>
            <form onSubmit={onSell}>
              <label>
                Sell {launch.symbol}
                <input value={tokens} onChange={(event) => setTokens(event.target.value)} inputMode="decimal" placeholder="1000" />
              </label>
              {sellPreview && <p className="fine">{sellPreview}</p>}
              <button className="ghost" type="submit">Sell</button>
            </form>
          </>
        )}
        {launch.phase === "locked" && (
          <button
            className="button"
            type="button"
            onClick={() => {
              setError("");
              try { graduate(launch.id); } catch (caught) { setError(caught.message); }
            }}
          >
            Graduate to {launch.dex}
          </button>
        )}
        {launch.phase === "graduated" && <p>Curve trading is closed. The pool is the market now.</p>}
        {error && <p className="error">{error}</p>}
        <Link href="/" className="fine">Back to the pond</Link>
      </section>
    </main>
  );
}
