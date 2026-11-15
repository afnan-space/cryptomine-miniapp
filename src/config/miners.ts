/**
 * Miners catalogue — sample data for UI development only.
 * Tapping a machine card opens the mining screen that plays its
 * transparent WebM. Prices are mock values; buying is a local demo
 * action (no real payments) stored in page state.
 */

const videoModules = import.meta.glob<string>(
  "../assets/miners/*.webm",
  { eager: true, query: "?url", import: "default" },
);

export type MachineTier = "basic" | "advanced" | "premium";

export interface Machine {
  id: string;
  name: string;
  video: string;
  /** Demo hashrate label shown on the card. */
  power: string;
  /** Numeric coins/hour at level 1 (drives profit math). */
  rate: number;
  /** Mock price in USDT. */
  price: string;
  /** Numeric price for upgrade math. */
  priceNum: number;
  tier: MachineTier;
  /** Hex tint sampled from the artwork's edge — used for the card's shade. */
  accent: string;
}

const MACHINES: Array<Omit<Machine, "video" | "power" | "price">> = [
  { id: "m5", name: "Stone Miner", rate: 100, priceNum: 100, tier: "basic", accent: "#672424" },
  { id: "m10", name: "Coal Miner", rate: 250, priceNum: 250, tier: "basic", accent: "#3b3358" },
  { id: "m6", name: "Steam Miner", rate: 500, priceNum: 500, tier: "basic", accent: "#372665" },
  { id: "m4", name: "Frost Miner", rate: 800, priceNum: 800, tier: "advanced", accent: "#0f357c" },
  { id: "m3", name: "Plasma Miner", rate: 1200, priceNum: 1200, tier: "advanced", accent: "#361d6e" },
  { id: "m1", name: "Crystal Miner", rate: 2000, priceNum: 2000, tier: "advanced", accent: "#422369" },
  { id: "m8", name: "Gold Miner", rate: 3000, priceNum: 3000, tier: "premium", accent: "#593239" },
  { id: "m7", name: "Magma Miner", rate: 5000, priceNum: 5000, tier: "premium", accent: "#65262f" },
  { id: "m2", name: "Lava Miner", rate: 10000, priceNum: 10000, tier: "premium", accent: "#662550" },
  { id: "m9", name: "Quantum Miner", rate: 50000, priceNum: 50000, tier: "premium", accent: "#402e5d" },
];

export const MINERS: Machine[] = MACHINES.map((m) => ({
  ...m,
  video: videoModules[`../assets/miners/${m.id}.webm`] ?? "",
  power: `${m.rate.toLocaleString("en-US")} /hour`,
  price: `${m.priceNum.toLocaleString("en-US")} USDT`,
}));
