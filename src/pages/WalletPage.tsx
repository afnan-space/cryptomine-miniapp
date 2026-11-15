import { useState } from "react";
import {
  IconCheck,
  IconChevronRight,
  IconCopy,
  IconDeposit,
  IconWithdraw,
  IconWallet,
  IconPickaxe,
  IconReferral,
} from "../components/icons";
import goldCoin from "../assets/gold-coin.png";
import { AnimatedCounter } from "../components/AnimatedCounter";
import { formatUsdt } from "../config/appData";

export type WalletSubTab = "deposit" | "withdraw" | "history";

interface Transaction {
  id: string;
  type: "deposit" | "withdraw" | "mining" | "referral";
  title: string;
  amountCoins?: number;
  amountUsdt?: number;
  date: string;
  status: "completed" | "pending";
  txHash?: string;
}

const INITIAL_TRANSACTIONS: Transaction[] = [
  {
    id: "tx-1",
    type: "mining",
    title: "Mining Rig Yield Payout",
    amountCoins: 1200,
    amountUsdt: 12.0,
    date: "10 mins ago",
    status: "completed",
    txHash: "ton:7a3f...91c4",
  },
  {
    id: "tx-2",
    type: "referral",
    title: "Squad Referral Commission",
    amountCoins: 500,
    amountUsdt: 5.0,
    date: "3 hours ago",
    status: "completed",
    txHash: "ton:2b9e...54d1",
  },
  {
    id: "tx-3",
    type: "deposit",
    title: "USDT Deposit (TON Jetton)",
    amountUsdt: 25.0,
    amountCoins: 2500,
    date: "Yesterday",
    status: "completed",
    txHash: "ton:91e2...88fa",
  },
  {
    id: "tx-4",
    type: "withdraw",
    title: "USDT Withdrawal to Wallet",
    amountUsdt: 10.0,
    amountCoins: 1000,
    date: "3 days ago",
    status: "completed",
    txHash: "ton:4c81...00ff",
  },
];

interface Particle {
  id: number;
  emoji: string;
  dx: string;
  dy: string;
}

const BURST_EMOJIS = ["✨", "🪙", "💎", "⭐", "🎉", "💰"];

interface WalletPageProps {
  initialSubTab?: WalletSubTab;
  onBack: () => void;
  onNotify?: (msg: string) => void;
  balanceCoins?: number;
  onUpdateBalance?: (newCoins: number) => void;
}

export default function WalletPage({
  initialSubTab = "deposit",
  onBack,
  onNotify,
  balanceCoins = 1248.5,
  onUpdateBalance,
}: WalletPageProps) {
  const [subTab, setSubTab] = useState<WalletSubTab>(initialSubTab);
  const [connectedWallet, setConnectedWallet] = useState<{
    address: string;
    name: string;
  } | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [showWalletModal, setShowWalletModal] = useState(false);

  // Deposit state
  const [depositCurrency, setDepositCurrency] = useState<"USDT" | "TON">("USDT");
  const [copiedDeposit, setCopiedDeposit] = useState(false);

  // Withdraw state
  const [withdrawAddress, setWithdrawAddress] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [isSubmittingWithdraw, setIsSubmittingWithdraw] = useState(false);

  // History state & filter
  const [transactions, setTransactions] = useState<Transaction[]>(INITIAL_TRANSACTIONS);
  const [historyFilter, setHistoryFilter] = useState<"all" | "deposit" | "withdraw" | "mining">("all");

  // Particle burst
  const [particles, setParticles] = useState<Particle[]>([]);

  const currentCoins = balanceCoins;
  const currentUsdt = currentCoins * 0.01;

  // Deposit address for demo
  const DEMO_DEPOSIT_ADDRESS = "EQC28kFqE_8z7X0K9_Yn94jXw7PqQ8mL4rTvZ1AbC8dEfGh";

  const triggerParticles = () => {
    const newParticles: Particle[] = Array.from({ length: 18 }, (_, i) => {
      const angle = (i / 18) * 360 + (Math.random() * 20 - 10);
      const distance = 50 + Math.random() * 60;
      const rad = (angle * Math.PI) / 180;
      return {
        id: Date.now() + i,
        emoji: BURST_EMOJIS[i % BURST_EMOJIS.length],
        dx: `${Math.cos(rad) * distance}px`,
        dy: `${Math.sin(rad) * distance - 30}px`,
      };
    });
    setParticles(newParticles);
    setTimeout(() => setParticles([]), 1100);
  };

  // Connect wallet handler
  const handleConnectWallet = (walletName: string) => {
    setIsConnecting(true);
    setTimeout(() => {
      setIsConnecting(false);
      setShowWalletModal(false);
      const mockAddress = "UQDx8...7K3m";
      setConnectedWallet({ address: mockAddress, name: walletName });
      setWithdrawAddress(mockAddress);
      triggerParticles();
      onNotify?.(`🎉 Connected to ${walletName}!`);
    }, 600);
  };

  const handleDisconnectWallet = () => {
    setConnectedWallet(null);
    setWithdrawAddress("");
    onNotify?.("Wallet disconnected");
  };

  // Copy deposit address
  const handleCopyDepositAddress = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(DEMO_DEPOSIT_ADDRESS);
      }
      setCopiedDeposit(true);
      triggerParticles();
      onNotify?.("Deposit address copied! 📋");
      setTimeout(() => setCopiedDeposit(false), 2000);
    } catch {
      setCopiedDeposit(true);
      setTimeout(() => setCopiedDeposit(false), 2000);
    }
  };

  // Quick Demo Deposit Simulator
  const handleSimulateDeposit = (usdtAmount: number) => {
    const coinAmount = usdtAmount * 100;
    const newTotal = currentCoins + coinAmount;
    onUpdateBalance?.(newTotal);

    const newTx: Transaction = {
      id: `tx-${Date.now()}`,
      type: "deposit",
      title: `${usdtAmount} USDT Deposit (Demo)`,
      amountUsdt: usdtAmount,
      amountCoins: coinAmount,
      date: "Just now",
      status: "completed",
      txHash: `ton:${Math.random().toString(36).substring(2, 10)}`,
    };

    setTransactions((prev) => [newTx, ...prev]);
    triggerParticles();
    onNotify?.(`+${usdtAmount} USDT (+${coinAmount.toLocaleString()} Coins) Deposited! 💰`);
  };

  // Withdraw submit handler
  const handleWithdrawSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(withdrawAmount);

    if (isNaN(amountNum) || amountNum <= 0) {
      onNotify?.("Please enter a valid withdrawal amount");
      return;
    }
    if (amountNum > currentUsdt) {
      onNotify?.("Insufficient balance");
      return;
    }
    if (!withdrawAddress.trim()) {
      onNotify?.("Please enter or connect a destination address");
      return;
    }

    setIsSubmittingWithdraw(true);

    setTimeout(() => {
      setIsSubmittingWithdraw(false);
      const coinsDeducted = amountNum * 100;
      onUpdateBalance?.(Math.max(0, currentCoins - coinsDeducted));

      const newTx: Transaction = {
        id: `tx-${Date.now()}`,
        type: "withdraw",
        title: `Withdrawal of ${amountNum} USDT`,
        amountUsdt: amountNum,
        amountCoins: coinsDeducted,
        date: "Just now",
        status: "pending",
        txHash: `ton:${Math.random().toString(36).substring(2, 10)}`,
      };

      setTransactions((prev) => [newTx, ...prev]);
      setWithdrawAmount("");
      triggerParticles();
      onNotify?.(`Withdrawal request for ${amountNum} USDT submitted! 🚀`);
      setSubTab("history");
    }, 800);
  };

  const filteredTransactions = transactions.filter((tx) => {
    if (historyFilter === "all") return true;
    return tx.type === historyFilter;
  });

  return (
    <div className="flex flex-col gap-3.5 px-3 pb-8 select-none">
      {/* Particle Burst Overlay */}
      {particles.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center">
          {particles.map((p) => (
            <span
              key={p.id}
              className="absolute text-2xl select-none"
              style={
                {
                  "--dx": p.dx,
                  "--dy": p.dy,
                  animation: "particle-burst 1s cubic-bezier(0.1, 0.9, 0.2, 1) forwards",
                } as React.CSSProperties
              }
            >
              {p.emoji}
            </span>
          ))}
        </div>
      )}

      {/* Top Header */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-2xl border-b-4 border-[#0F1622] bg-[#1A2533] text-white shadow-md transition-all duration-150 active:translate-y-1 active:border-b-0 hover:bg-[#223042]"
          aria-label="Back to home"
        >
          <IconChevronRight className="h-5 w-5 rotate-180" />
        </button>

        <div className="text-center">
          <h2 className="text-lg font-black tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
            My Crypto Wallet
          </h2>
          <span className="flex items-center justify-center gap-1 text-[10px] font-extrabold text-[#58CC02]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#58CC02] animate-pulse" />
            TON Blockchain Mainnet
          </span>
        </div>

        <div className="flex h-10 w-10 items-center justify-center rounded-2xl border-b-4 border-[#0F1622] bg-[#1A2533] text-amber-300 shadow-md">
          <IconWallet className="h-5 w-5" />
        </div>
      </div>

      {/* Balance & Status Hero Card (Duolingo 3D Chunky Gamified Card) */}
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-[#182635] via-[#121B26] to-[#0D151E] p-4 shadow-2xl backdrop-blur-md">
        <div className="pointer-events-none absolute -right-6 -top-6 h-32 w-32 rounded-full bg-amber-400/10 blur-2xl" />

        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Total Net Balance
          </span>
          <span className="rounded-full bg-[#58CC02]/20 border border-[#58CC02]/30 px-2.5 py-0.5 text-[10px] font-black uppercase text-[#58CC02]">
            🟢 100% Synced
          </span>
        </div>

        <div className="mt-2 flex items-baseline gap-2">
          <img
            src={goldCoin}
            alt=""
            className="h-7 w-7 self-center drop-shadow-[0_0_10px_rgba(255,201,60,0.5)]"
          />
          <span className="text-3xl font-black tracking-tight text-white drop-shadow">
            <AnimatedCounter value={currentCoins} duration={600} />
          </span>
          <span className="text-xs font-bold text-slate-400">Coins</span>
        </div>

        <p className="mt-0.5 text-sm font-extrabold text-amber-400">
          ≈ ${formatUsdt(currentUsdt)} USDT
        </p>

        {/* 2 Sub-metric capsules */}
        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <div className="rounded-2xl border border-white/10 border-b-2 border-b-black/30 bg-[#16212D] p-2.5 shadow-sm">
            <span className="text-[10px] font-black uppercase text-slate-400">
              Available to Withdraw
            </span>
            <p className="mt-0.5 text-sm font-black text-emerald-400">
              ${formatUsdt(currentUsdt)} USDT
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 border-b-2 border-b-black/30 bg-[#16212D] p-2.5 shadow-sm">
            <span className="text-[10px] font-black uppercase text-slate-400">
              Staked in Miners
            </span>
            <p className="mt-0.5 text-sm font-black text-sky-400">
              35.00 USDT
            </p>
          </div>
        </div>
      </div>

      {/* TON Web3 Wallet Connection Card */}
      <div className="rounded-3xl border border-white/10 border-b-4 border-b-black/40 bg-[#121A24]/90 p-3.5 shadow-xl backdrop-blur-md">
        {connectedWallet ? (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0088cc]/20 border border-[#0088cc]/40 text-xl shadow-inner">
                💎
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-black text-white">
                    {connectedWallet.name}
                  </span>
                  <span className="h-2 w-2 rounded-full bg-[#58CC02] animate-ping" />
                </div>
                <p className="font-mono text-xs text-slate-300">
                  {connectedWallet.address}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDisconnectWallet}
              className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-1.5 text-xs font-black text-rose-300 hover:bg-rose-500/25 active:scale-95 transition-all"
            >
              Disconnect
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xl">💎</span>
                <div>
                  <h4 className="text-xs sm:text-sm font-black text-white">
                    Connect Web3 TON Wallet
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Required for automated 1-click payouts
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-amber-400/15 border border-amber-400/30 px-2 py-0.5 text-[10px] font-black text-amber-300">
                Recommended
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowWalletModal(true)}
              className="group relative flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0098EA] border-b-[4px] border-[#006ca7] py-2.5 px-4 font-black uppercase tracking-wider text-white shadow-md active:translate-y-1 active:border-b-0 hover:brightness-110 transition-all text-xs sm:text-sm"
            >
              <span>💎</span>
              <span>Connect TON Wallet</span>
            </button>
          </div>
        )}
      </div>

      {/* Duolingo Style 3D Pill Tabs: Deposit / Withdraw / History */}
      <div className="relative flex justify-center gap-1.5 rounded-2xl border border-white/5 bg-[#121A24]/90 p-1.5 backdrop-blur-sm shadow-inner">
        {/* Sliding 3D Green Pill Indicator */}
        <div
          className={`pointer-events-none absolute bottom-1.5 top-1.5 w-[calc(33.333%-4px)] rounded-xl border-b-4 border-[#469E00] bg-[#58CC02] shadow-[0_3px_12px_rgba(88,204,2,0.35)] transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            subTab === "deposit"
              ? "left-1.5"
              : subTab === "withdraw"
              ? "left-[calc(33.333%+1px)]"
              : "left-[calc(66.666%+0.5px)]"
          }`}
        />

        {(
          [
            { id: "deposit", label: "Deposit" },
            { id: "withdraw", label: "Withdraw" },
            { id: "history", label: "History" },
          ] as const
        ).map(({ id, label }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`relative z-10 flex-1 rounded-xl py-2 text-xs font-black transition-colors duration-200 active:scale-95 ${
                active ? "text-[#0A1A05]" : "text-slate-300 hover:text-white"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* ===================== TAB 1: DEPOSIT ===================== */}
      {subTab === "deposit" && (
        <div className="flex flex-col gap-3.5">
          {/* Currency Selector */}
          <div className="flex gap-2">
            {(["USDT", "TON"] as const).map((curr) => {
              const active = depositCurrency === curr;
              return (
                <button
                  key={curr}
                  type="button"
                  onClick={() => setDepositCurrency(curr)}
                  className={`flex-1 rounded-2xl py-2.5 px-3 text-xs font-black transition-all ${
                    active
                      ? "border-2 border-amber-400 border-b-4 border-b-amber-600 bg-amber-500/20 text-white shadow"
                      : "border border-white/10 bg-[#141E2A] text-slate-300 hover:bg-[#1A2637]"
                  }`}
                >
                  {curr === "USDT" ? "💎 USDT (TON Jetton)" : "💎 TON (Native)"}
                </button>
              );
            })}
          </div>

          {/* Deposit QR & Address Card */}
          <div className="rounded-3xl border border-white/10 bg-[#141E2A] p-4 text-center shadow-lg">
            <p className="text-xs font-black uppercase tracking-wider text-slate-300">
              Your {depositCurrency} Deposit Address
            </p>

            {/* Stylized QR Code Graphic */}
            <div className="my-3 flex justify-center">
              <div className="relative h-36 w-36 rounded-2xl border-2 border-amber-400/50 bg-white p-2.5 shadow-[0_0_20px_rgba(255,201,60,0.25)] flex items-center justify-center">
                {/* SVG QR Code Simulation */}
                <svg viewBox="0 0 100 100" className="h-full w-full">
                  <rect x="0" y="0" width="100" height="100" fill="white" />
                  {/* Top Left Finder */}
                  <rect x="5" y="5" width="30" height="30" fill="#070b1a" rx="4" />
                  <rect x="10" y="10" width="20" height="20" fill="white" rx="2" />
                  <rect x="15" y="15" width="10" height="10" fill="#070b1a" rx="2" />
                  {/* Top Right Finder */}
                  <rect x="65" y="5" width="30" height="30" fill="#070b1a" rx="4" />
                  <rect x="70" y="10" width="20" height="20" fill="white" rx="2" />
                  <rect x="75" y="15" width="10" height="10" fill="#070b1a" rx="2" />
                  {/* Bottom Left Finder */}
                  <rect x="5" y="65" width="30" height="30" fill="#070b1a" rx="4" />
                  <rect x="10" y="70" width="20" height="20" fill="white" rx="2" />
                  <rect x="15" y="75" width="10" height="10" fill="#070b1a" rx="2" />
                  {/* Data Matrix Dots */}
                  <rect x="42" y="12" width="6" height="6" fill="#070b1a" />
                  <rect x="52" y="22" width="6" height="6" fill="#070b1a" />
                  <rect x="42" y="32" width="6" height="6" fill="#070b1a" />
                  <rect x="42" y="42" width="16" height="16" fill="#0098EA" rx="3" />
                  <rect x="15" y="45" width="8" height="8" fill="#070b1a" />
                  <rect x="70" y="45" width="8" height="8" fill="#070b1a" />
                  <rect x="45" y="70" width="10" height="10" fill="#070b1a" />
                  <rect x="70" y="70" width="12" height="12" fill="#070b1a" />
                </svg>
              </div>
            </div>

            {/* Address pill & Copy Button */}
            <div className="flex items-center gap-2 rounded-2xl bg-navy-950/90 border border-white/10 p-2">
              <span className="flex-1 truncate font-mono text-xs font-bold text-amber-300">
                {DEMO_DEPOSIT_ADDRESS}
              </span>
              <button
                type="button"
                onClick={handleCopyDepositAddress}
                className="flex items-center gap-1 rounded-xl bg-[#58CC02] border-b-2 border-[#3D8C00] px-3 py-1.5 text-xs font-black text-black active:scale-95 shadow"
              >
                {copiedDeposit ? (
                  <>
                    <IconCheck className="h-4 w-4" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <IconCopy className="h-4 w-4" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            <p className="mt-2 text-[11px] font-medium text-slate-400">
              Only send <span className="text-amber-300 font-bold">{depositCurrency}</span> to this address. Minimum: 5 {depositCurrency}.
            </p>
          </div>

          {/* Quick Demo Deposit Simulator */}
          <div className="rounded-3xl border border-white/10 bg-[#121A24]/90 p-3.5 shadow-lg">
            <span className="text-xs font-black uppercase tracking-wider text-slate-300">
              ⚡ Test Quick Deposit (Demo Simulator)
            </span>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Instantly top-up mock balance to purchase mining machines:
            </p>

            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {[10, 50, 100].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => handleSimulateDeposit(amt)}
                  className="rounded-2xl border border-white/10 border-b-4 border-b-[#0B121A] bg-[#141E2A] py-2.5 px-2 text-center font-black text-white hover:bg-[#1A2637] active:translate-y-1 active:border-b-0 shadow-sm transition-all"
                >
                  <span className="block text-xs text-amber-300">+{amt} USDT</span>
                  <span className="block text-[10px] text-slate-400">+{(amt * 100).toLocaleString()} Coins</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================== TAB 2: WITHDRAW ===================== */}
      {subTab === "withdraw" && (
        <form onSubmit={handleWithdrawSubmit} className="flex flex-col gap-3.5">
          {/* Destination Address Field */}
          <div className="rounded-3xl border border-white/10 bg-[#141E2A] p-3.5 shadow-lg">
            <label className="text-xs font-black uppercase tracking-wider text-slate-300">
              Destination TON Address
            </label>
            <div className="mt-1.5 flex items-center gap-2 rounded-2xl bg-navy-950/90 border border-white/10 p-2">
              <input
                type="text"
                placeholder="Paste TON or USDT address (EQ...)"
                value={withdrawAddress}
                onChange={(e) => setWithdrawAddress(e.target.value)}
                className="flex-1 bg-transparent text-xs font-mono font-bold text-white placeholder-slate-500 focus:outline-none"
              />
              {connectedWallet && (
                <button
                  type="button"
                  onClick={() => setWithdrawAddress(connectedWallet.address)}
                  className="rounded-xl bg-amber-400/20 border border-amber-400/30 px-2 py-1 text-[10px] font-black text-amber-300 whitespace-nowrap active:scale-95"
                >
                  Use Connected
                </button>
              )}
            </div>
          </div>

          {/* Amount Field with Presets */}
          <div className="rounded-3xl border border-white/10 bg-[#141E2A] p-3.5 shadow-lg">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black uppercase tracking-wider text-slate-300">
                Withdraw Amount (USDT)
              </label>
              <span className="text-[11px] font-bold text-slate-400">
                Max: ${formatUsdt(currentUsdt)} USDT
              </span>
            </div>

            <div className="mt-1.5 flex items-center gap-2 rounded-2xl bg-navy-950/90 border border-white/10 p-2">
              <input
                type="number"
                step="any"
                min="1"
                placeholder="0.00"
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                className="flex-1 bg-transparent text-base font-black text-white placeholder-slate-500 focus:outline-none"
              />
              <span className="text-xs font-black text-amber-400">USDT</span>
              <button
                type="button"
                onClick={() => setWithdrawAmount(currentUsdt.toFixed(2))}
                className="rounded-xl bg-[#58CC02] border-b-2 border-[#3D8C00] px-2.5 py-1 text-xs font-black text-black active:scale-95 shadow"
              >
                MAX
              </button>
            </div>

            {/* Quick percentage chips */}
            <div className="mt-2.5 flex gap-2">
              {[25, 50, 75, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setWithdrawAmount(((currentUsdt * pct) / 100).toFixed(2))}
                  className="flex-1 rounded-xl border border-white/10 bg-navy-950/80 py-1.5 text-[11px] font-black text-slate-300 hover:text-white active:scale-95"
                >
                  {pct}%
                </button>
              ))}
            </div>

            {/* Fee summary */}
            <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
              <span>Network Fee</span>
              <span className="font-bold text-slate-200">0.10 USDT</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-xs font-bold text-white">
              <span>Estimated Arrival</span>
              <span className="text-emerald-400">~2 minutes</span>
            </div>
          </div>

          {/* Submit Withdraw Button (Duolingo 3D Chunky Style) */}
          <button
            type="submit"
            disabled={isSubmittingWithdraw}
            className="group relative flex w-full items-center justify-center gap-2 rounded-2xl bg-[#58CC02] border-b-[5px] border-[#3D8C00] py-3.5 px-6 font-black uppercase tracking-wider text-white shadow-[0_8px_24px_rgba(88,204,2,0.45)] transition-all active:translate-y-1 active:border-b-0 hover:brightness-110 focus-visible:outline-none cursor-pointer disabled:opacity-60"
          >
            <span className="text-lg">💸</span>
            <span className="text-sm sm:text-base">
              {isSubmittingWithdraw ? "Processing..." : "Withdraw Funds"}
            </span>
          </button>
        </form>
      )}

      {/* ===================== TAB 3: TRANSACTION HISTORY ===================== */}
      {subTab === "history" && (
        <div className="flex flex-col gap-3">
          {/* Filter Chips */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: "all", label: "All" },
                { id: "mining", label: "Mining" },
                { id: "deposit", label: "Deposits" },
                { id: "withdraw", label: "Withdrawals" },
              ] as const
            ).map(({ id, label }) => {
              const active = historyFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setHistoryFilter(id)}
                  className={`rounded-full px-3 py-1 text-xs font-extrabold transition-all ${
                    active
                      ? "bg-[#58CC02] text-white shadow-[0_2px_8px_rgba(88,204,2,0.4)]"
                      : "border border-white/10 bg-[#141E2A] text-slate-300 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* History Items: Directly on the background (no outer black box) */}
          <div className="flex flex-col gap-2.5">
            {filteredTransactions.map((tx) => {
              const isPlus = tx.type === "deposit" || tx.type === "mining" || tx.type === "referral";
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between rounded-2xl border border-white/10 border-b-4 border-b-[#0B121A] bg-[#141E2A] p-3 shadow-sm hover:bg-[#1A2637] transition-all"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg ${
                        tx.type === "deposit"
                          ? "bg-emerald-500/20 text-emerald-400"
                          : tx.type === "withdraw"
                          ? "bg-sky-500/20 text-sky-400"
                          : tx.type === "mining"
                          ? "bg-amber-500/20 text-amber-400"
                          : "bg-purple-500/20 text-purple-400"
                      }`}
                    >
                      {tx.type === "deposit" ? (
                        <IconDeposit className="h-5 w-5" />
                      ) : tx.type === "withdraw" ? (
                        <IconWithdraw className="h-5 w-5" />
                      ) : tx.type === "mining" ? (
                        <IconPickaxe className="h-5 w-5" />
                      ) : (
                        <IconReferral className="h-5 w-5" />
                      )}
                    </div>

                    <div>
                      <h4 className="text-xs sm:text-sm font-black text-white">
                        {tx.title}
                      </h4>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[10px] text-slate-400">{tx.date}</span>
                        {tx.txHash && (
                          <span className="font-mono text-[9px] text-slate-500">
                            {tx.txHash}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <span
                      className={`block text-xs sm:text-sm font-black ${
                        isPlus ? "text-emerald-400" : "text-slate-200"
                      }`}
                    >
                      {isPlus ? "+" : "-"}
                      {tx.amountUsdt ? `${tx.amountUsdt.toFixed(2)} USDT` : `${tx.amountCoins} Coins`}
                    </span>
                    <span
                      className={`inline-block mt-0.5 rounded-full px-2 py-0.2 text-[9px] font-black uppercase ${
                        tx.status === "completed"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {tx.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Wallet Connection Modal */}
      {showWalletModal && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/85 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="relative w-full max-w-sm rounded-3xl border-2 border-white/20 bg-navy-900 p-5 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowWalletModal(false)}
              className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full bg-navy-950 text-slate-400 hover:text-white"
            >
              ✕
            </button>

            <div className="text-center">
              <span className="text-3xl">💎</span>
              <h3 className="mt-2 text-lg font-black text-white">
                Connect TON Wallet
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Choose your preferred TON wallet provider to connect to CryptoMine
              </p>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              {[
                { name: "Telegram Wallet (@wallet)", icon: "✈️" },
                { name: "Tonkeeper", icon: "🛡️" },
                { name: "MyTonWallet", icon: "⚡" },
                { name: "OKX / Bitget Wallet", icon: "🌐" },
              ].map((w) => (
                <button
                  key={w.name}
                  type="button"
                  onClick={() => handleConnectWallet(w.name)}
                  disabled={isConnecting}
                  className="flex items-center justify-between rounded-2xl border border-white/10 border-b-4 border-b-black/50 bg-[#16212D] p-3 text-left font-black text-white hover:bg-[#1E2C3D] active:translate-y-1 active:border-b-0 transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl">{w.icon}</span>
                    <span className="text-xs sm:text-sm">{w.name}</span>
                  </div>
                  <span className="text-slate-400 text-xs">➔</span>
                </button>
              ))}
            </div>

            <p className="mt-4 text-center text-[10px] text-slate-500">
              By connecting, you agree to CryptoMine Terms & On-chain Security rules.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
