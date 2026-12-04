/**
 * Shared virtual-reserve bonding curve.
 * Integers only. Solidity and the Rust crate mirror these operations.
 *
 * virtualQuote starts at the graduation target.
 * virtualToken starts at 2 * curveSupply.
 * A net buy of exactly graduationQuote sells curveSupply tokens.
 * lpSupply is curveSupply / 2 so the pool price matches that end price.
 */

export const FEE_BPS = 100n;
export const BPS = 10_000n;
export const PROTOCOL_FEE_SHARE_BPS = 7_000n;
export const CREATOR_FEE_SHARE_BPS = 3_000n;
export const WHOLE_CURVE_TOKENS = 800_000_000n;
export const TOKEN_DECIMALS = 6;

export function curveSupplyUnits(decimals = TOKEN_DECIMALS) {
  return WHOLE_CURVE_TOKENS * 10n ** BigInt(decimals);
}

export function splitFee(gross) {
  if (gross < 0n) throw new Error("negative quote");
  const fee = (gross * FEE_BPS) / BPS;
  const protocolFee = (fee * PROTOCOL_FEE_SHARE_BPS) / BPS;
  const creatorFee = fee - protocolFee;
  const net = gross - fee;
  return { net, fee, protocolFee, creatorFee };
}

export function tokensOut(virtualQuote, virtualToken, quoteIn) {
  if (quoteIn <= 0n) throw new Error("quote");
  const k = virtualQuote * virtualToken;
  const newVirtualToken = k / (virtualQuote + quoteIn);
  if (newVirtualToken >= virtualToken) throw new Error("output");
  return virtualToken - newVirtualToken;
}

export function quoteOut(virtualQuote, virtualToken, tokensIn) {
  if (tokensIn <= 0n) throw new Error("tokens");
  const k = virtualQuote * virtualToken;
  const newVirtualQuote = k / (virtualToken + tokensIn);
  if (newVirtualQuote >= virtualQuote) throw new Error("output");
  return virtualQuote - newVirtualQuote;
}

export function maxQuoteIn(virtualQuote, virtualToken, realToken) {
  if (virtualToken <= realToken) throw new Error("reserve");
  return (realToken * virtualQuote) / (virtualToken - realToken);
}

export function capGross(gross, maxNet) {
  let grossUsed = gross;
  let parts = splitFee(gross);
  if (parts.net > maxNet) {
    grossUsed = (maxNet * BPS) / (BPS - FEE_BPS);
    parts = splitFee(grossUsed);
    if (parts.net > maxNet) {
      grossUsed -= 1n;
      parts = splitFee(grossUsed);
    }
    if (parts.net > maxNet) throw new Error("unable to cap buy");
  }
  if (grossUsed > gross) throw new Error("cap exceeded payment");
  return { grossUsed, refund: gross - grossUsed, ...parts };
}

export function freshLaunch({ id, name, symbol, chain, description = "", sample = false, createdAt = Date.now() }) {
  const decimals = chain.tokenDecimals;
  const curveSupply = curveSupplyUnits(decimals);
  const lpSupply = curveSupply / 2n;
  return {
    id,
    name,
    symbol,
    description,
    sample,
    createdAt,
    chainId: chain.id,
    chainLabel: chain.label,
    quoteSymbol: chain.quoteSymbol,
    dex: chain.dex,
    tokenDecimals: decimals,
    quoteDecimals: chain.quoteDecimals,
    graduationQuote: chain.graduationQuote,
    curveSupply,
    lpSupply,
    virtualQuote: chain.graduationQuote,
    virtualToken: curveSupply * 2n,
    realQuote: 0n,
    realToken: curveSupply,
    protocolFees: 0n,
    creatorFees: 0n,
    phase: "trading",
    poolToken: 0n,
    poolQuote: 0n,
    pair: null,
  };
}

export function applyBuy(launch, gross) {
  if (launch.phase !== "trading") throw new Error("Curve is not trading");
  if (gross <= 0n) throw new Error("Enter a quote amount");
  const maxNet = maxQuoteIn(launch.virtualQuote, launch.virtualToken, launch.realToken);
  const capped = capGross(gross, maxNet);
  if (capped.net === 0n) throw new Error("Amount is smaller than the fee");
  const bought = tokensOut(launch.virtualQuote, launch.virtualToken, capped.net);
  if (bought === 0n || bought > launch.realToken) throw new Error("Curve cannot fill this buy");
  const next = {
    ...launch,
    virtualQuote: launch.virtualQuote + capped.net,
    virtualToken: launch.virtualToken - bought,
    realQuote: launch.realQuote + capped.net,
    realToken: launch.realToken - bought,
    protocolFees: launch.protocolFees + capped.protocolFee,
    creatorFees: launch.creatorFees + capped.creatorFee,
  };
  if (next.realQuote >= next.graduationQuote || next.realToken === 0n) next.phase = "locked";
  return { launch: next, tokensOut: bought, ...capped };
}

export function applySell(launch, tokensIn) {
  if (launch.phase !== "trading") throw new Error("Curve is not trading");
  if (tokensIn <= 0n) throw new Error("Enter a token amount");
  const outstanding = launch.curveSupply - launch.realToken;
  if (tokensIn > outstanding) throw new Error("Amount exceeds tokens sold on the curve");
  const gross = quoteOut(launch.virtualQuote, launch.virtualToken, tokensIn);
  if (gross === 0n || gross > launch.realQuote) throw new Error("Curve cannot fill this sell");
  const parts = splitFee(gross);
  const next = {
    ...launch,
    virtualQuote: launch.virtualQuote - gross,
    virtualToken: launch.virtualToken + tokensIn,
    realQuote: launch.realQuote - gross,
    realToken: launch.realToken + tokensIn,
    protocolFees: launch.protocolFees + parts.protocolFee,
    creatorFees: launch.creatorFees + parts.creatorFee,
  };
  return { launch: next, grossQuote: gross, ...parts };
}

export function applyGraduate(launch) {
  if (launch.phase !== "locked") throw new Error("Curve is not ready to graduate");
  const poolToken = launch.realToken + launch.lpSupply;
  const poolQuote = launch.realQuote;
  const next = {
    ...launch,
    phase: "graduated",
    realToken: 0n,
    realQuote: 0n,
    poolToken,
    poolQuote,
    pair: `${launch.dex.toLowerCase()}:simulated`,
  };
  return { launch: next, poolToken, poolQuote, dex: launch.dex, lpBurned: true };
}

export function spotQuotePerWholeToken(launch) {
  const scale = 10n ** BigInt(launch.tokenDecimals);
  if (launch.virtualToken === 0n) return 0n;
  return (launch.virtualQuote * scale) / launch.virtualToken;
}

/** Decimal string of quote per whole token. Keeps sub-unit prices visible. */
export function formatSpot(launch) {
  if (launch.virtualToken === 0n) return "0";
  const extra = 12;
  const scaled = (launch.virtualQuote * 10n ** BigInt(launch.tokenDecimals + extra)) / launch.virtualToken;
  return formatAmount(scaled, launch.quoteDecimals + extra, extra);
}

export function formatAmount(amount, decimals, frac = 4) {
  const negative = amount < 0n;
  const value = negative ? -amount : amount;
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const rest = value % base;
  const trimmed = rest.toString().padStart(Number(decimals), "0").slice(0, frac).replace(/0+$/, "");
  const withCommas = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = trimmed ? `${withCommas}.${trimmed}` : withCommas;
  return negative ? `-${body}` : body;
}

export function parseUnits(input, decimals) {
  const text = String(input).trim();
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error("Enter a positive amount");
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > Number(decimals)) throw new Error("Too many decimal places");
  const padded = (fraction + "0".repeat(Number(decimals))).slice(0, Number(decimals));
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(padded || "0");
}

const BIGINT_FIELDS = [
  "graduationQuote",
  "curveSupply",
  "lpSupply",
  "virtualQuote",
  "virtualToken",
  "realQuote",
  "realToken",
  "protocolFees",
  "creatorFees",
  "poolToken",
  "poolQuote",
];

export function serializeLaunch(launch) {
  const out = { ...launch };
  for (const key of BIGINT_FIELDS) out[key] = launch[key].toString();
  return out;
}

export function hydrateLaunch(raw) {
  const launch = { ...raw };
  for (const key of BIGINT_FIELDS) launch[key] = BigInt(raw[key]);
  return launch;
}
