/**
 * Miners catalogue — sample data for UI development only.
 * Tapping a machine card opens the mining screen that plays its
 * transparent WebM. Prices and daily yields are mock USD/USDT values;
 * buying is a local demo action (no real payments) stored in page state.
 */

const videoModules = import.meta.glob<string>(
  "../assets/miners/*.webm",
  { eager: true, query: "?url", import: "default" },
);

export type MachineTier = "basic" | "advanced" | "premium";

export interface PlanButtonTheme {
  from: string;
  via: string;
  to: string;
  shade: string;
}

export interface Machine {
  id: string;
  name: string;
  video: string;
  /** Demo yield label shown on the card. */
  power: string;
  /** Numeric daily yield in USD/USDT at level 1. */
  dailyYield: number;
  /** Numeric hourly rate at level 1 (dailyYield / 24). */
  rate: number;
  /** Mock price label. */
  price: string;
  /** Numeric price for upgrade math. */
  priceNum: number;
  tier: MachineTier;
  /** Hex tint sampled from the artwork's edge — used for the card's shade. */
  accent: string;
  /** Unique 3D clay-pill button gradient theme for this plan. */
  buttonTheme: PlanButtonTheme;
}

export function formatDollar(value: number): string {
  if (Number.isInteger(value)) return `${value}$`;
  const twoDec = Number(value.toFixed(2));
  const clean = twoDec % 0.1 === 0 ? twoDec.toFixed(1) : twoDec.toFixed(2);
  return `${clean}$`;
}

const MACHINES: Array<Omit<Machine, "video" | "power" | "price" | "rate">> = [
  {
    id: "m5",
    name: "Stone Miner",
    dailyYield: 0.2,
    priceNum: 3,
    tier: "basic",
    accent: "#672424",
    buttonTheme: { from: "#5ad5ff", via: "#1cb0f6", to: "#1499dc", shade: "rgba(14,122,184,0.38)" },
  },
  {
    id: "m10",
    name: "Coal Miner",
    dailyYield: 0.35,
    priceNum: 5,
    tier: "basic",
    accent: "#3b3358",
    buttonTheme: { from: "#72eb1c", via: "#58CC02", to: "#48ad00", shade: "rgba(61,140,0,0.4)" },
  },
  {
    id: "m6",
    name: "Steam Miner",
    dailyYield: 0.6,
    priceNum: 8,
    tier: "basic",
    accent: "#372665",
    buttonTheme: { from: "#b28dff", via: "#8b5cf6", to: "#743ee6", shade: "rgba(91,33,182,0.42)" },
  },
  {
    id: "m4",
    name: "Frost Miner",
    dailyYield: 1,
    priceNum: 13,
    tier: "advanced",
    accent: "#0f357c",
    buttonTheme: { from: "#4cf3ff", via: "#06b6d4", to: "#0891b2", shade: "rgba(14,116,144,0.42)" },
  },
  {
    id: "m3",
    name: "Plasma Miner",
    dailyYield: 1.6,
    priceNum: 20,
    tier: "advanced",
    accent: "#361d6e",
    buttonTheme: { from: "#ff7ac3", via: "#ec4899", to: "#d62d80", shade: "rgba(157,23,77,0.42)" },
  },
  {
    id: "m1",
    name: "Crystal Miner",
    dailyYield: 2.5,
    priceNum: 30,
    tier: "advanced",
    accent: "#422369",
    buttonTheme: { from: "#8fa0ff", via: "#6366f1", to: "#4f46e5", shade: "rgba(55,48,163,0.42)" },
  },
  {
    id: "m8",
    name: "Gold Miner",
    dailyYield: 4.5,
    priceNum: 50,
    tier: "premium",
    accent: "#593239",
    buttonTheme: { from: "#ffe159", via: "#f59e0b", to: "#d97706", shade: "rgba(180,83,9,0.42)" },
  },
  {
    id: "m7",
    name: "Magma Miner",
    dailyYield: 10,
    priceNum: 100,
    tier: "premium",
    accent: "#65262f",
    buttonTheme: { from: "#ff9d4d", via: "#f97316", to: "#e05a0b", shade: "rgba(194,65,12,0.42)" },
  },
  {
    id: "m2",
    name: "Lava Miner",
    dailyYield: 22,
    priceNum: 200,
    tier: "premium",
    accent: "#662550",
    buttonTheme: { from: "#ff758f", via: "#f43f5e", to: "#dc2646", shade: "rgba(159,18,57,0.42)" },
  },
  {
    id: "m9",
    name: "Quantum Miner",
    dailyYield: 60,
    priceNum: 500,
    tier: "premium",
    accent: "#402e5d",
    buttonTheme: { from: "#47e6ab", via: "#10b981", to: "#059669", shade: "rgba(4,120,87,0.42)" },
  },
];

export const MINERS: Machine[] = MACHINES.map((m) => ({
  ...m,
  rate: m.dailyYield / 24,
  video: videoModules[`../assets/miners/${m.id}.webm`] ?? "",
  power: `${formatDollar(m.dailyYield)} Per Day`,
  price: `${m.priceNum}$`,
}));
