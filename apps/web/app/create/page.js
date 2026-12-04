"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CHAINS } from "@lauchpad/config";
import { useLaunches } from "../../components/LaunchStore";

export default function CreatePage() {
  const router = useRouter();
  const { ready, create } = useLaunches();
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [chainId, setChainId] = useState(CHAINS[0].id);
  const [error, setError] = useState("");

  function onSubmit(event) {
    event.preventDefault();
    const cleaned = symbol.trim().toUpperCase();
    if (name.trim().length < 1 || name.trim().length > 32) {
      setError("Name must be 1 to 32 characters.");
      return;
    }
    if (!/^[A-Z0-9]{1,8}$/.test(cleaned)) {
      setError("Symbol must be 1 to 8 letters or numbers.");
      return;
    }
    const launch = create({ name, symbol: cleaned, description, chainId });
    router.push(`/token/${launch.id}`);
  }

  return (
    <main>
      <h1>Launch a coin</h1>
      <p className="lede">Name and symbol match the on-chain create arguments. Description stays in this browser preview.</p>
      <form className="form" onSubmit={onSubmit}>
        <label>
          Name
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={32} required />
        </label>
        <label>
          Symbol
          <input value={symbol} onChange={(event) => setSymbol(event.target.value)} maxLength={8} required />
        </label>
        <label>
          Description
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
        </label>
        <div className="choices">
          {CHAINS.map((chain) => (
            <button key={chain.id} type="button" aria-pressed={chainId === chain.id} onClick={() => setChainId(chain.id)}>
              {chain.label}
            </button>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
        <button className="button" type="submit" disabled={!ready}>Create preview</button>
        <p className="fine">No wallet popup. The curve uses the same integers as the Solidity and Rust tests.</p>
      </form>
    </main>
  );
}
