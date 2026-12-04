"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { getChain } from "@lauchpad/config";
import { applyBuy, applyGraduate, applySell, freshLaunch, hydrateLaunch, serializeLaunch } from "@lauchpad/curve-math";

const KEY = "lauchpad.sim.v1";
const StoreContext = createContext(null);

function seed() {
  const lily = freshLaunch({
    id: "sample-lily",
    name: "Lily Pad",
    symbol: "LILY",
    chain: getChain("solana"),
    description: "Sample curve stored in this browser.",
    sample: true,
    createdAt: 1,
  });
  const tadpole = freshLaunch({
    id: "sample-tad",
    name: "Tadpole",
    symbol: "TAD",
    chain: getChain("bnb"),
    description: "Sample curve stored in this browser.",
    sample: true,
    createdAt: 2,
  });
  return [applyBuy(lily, 200_000_000n).launch, applyBuy(tadpole, 15n * 10n ** 16n).launch];
}

function readStored() {
  const raw = localStorage.getItem(KEY);
  if (!raw) {
    const seeded = seed();
    localStorage.setItem(KEY, JSON.stringify(seeded.map(serializeLaunch)));
    return seeded;
  }
  return JSON.parse(raw).map(hydrateLaunch);
}

export function LaunchStore({ children }) {
  const [launches, setLaunches] = useState([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setLaunches(readStored());
    } catch {
      setLaunches(seed());
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(KEY, JSON.stringify(launches.map(serializeLaunch)));
  }, [launches, ready]);

  const api = useMemo(() => {
    function update(id, mutate) {
      const current = launches.find((launch) => launch.id === id);
      if (!current) throw new Error("Launch not found");
      const result = mutate(current);
      setLaunches(launches.map((launch) => (launch.id === id ? result.launch : launch)));
      return result;
    }

    return {
      ready,
      launches,
      get: (id) => launches.find((launch) => launch.id === id) || null,
      create(input) {
        const chain = getChain(input.chainId);
        const launch = freshLaunch({
          id: `local-${crypto.randomUUID()}`,
          name: input.name.trim(),
          symbol: input.symbol.trim().toUpperCase(),
          chain,
          description: input.description.trim(),
          sample: false,
        });
        setLaunches([launch, ...launches]);
        return launch;
      },
      buy: (id, gross) => update(id, (launch) => applyBuy(launch, gross)),
      sell: (id, tokens) => update(id, (launch) => applySell(launch, tokens)),
      graduate: (id) => update(id, (launch) => applyGraduate(launch)),
    };
  }, [launches, ready]);

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>;
}

export function useLaunches() {
  const value = useContext(StoreContext);
  if (!value) throw new Error("Launch store is missing");
  return value;
}
