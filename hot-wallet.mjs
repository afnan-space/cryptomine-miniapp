import { ethers } from "ethers";

const BSC_RPCS = [
  "https://bsc-dataseed.binance.org",
  "https://bsc-dataseed1.defibit.io",
  "https://bsc-rpc.publicnode.com",
];

const BSC_USDT_CONTRACT = "0x55d398326f99059fF775485246999027B3197955";
const ERC20_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function transfer(address to, uint256 value) returns (bool)",
];

function createBscProvider(rpcUrl) {
  return new ethers.JsonRpcProvider(rpcUrl, { name: "bnb", chainId: 56 }, { staticNetwork: true });
}

export function getConnectedHotWalletAddress() {
  const pk = String(process.env.HOT_WALLET_PRIVATE_KEY || "").trim();
  if (pk) {
    try {
      const normalized = pk.startsWith("0x") ? pk : `0x${pk}`;
      return new ethers.Wallet(normalized).address;
    } catch {
      return null;
    }
  }
  const envAddr = String(process.env.HOT_WALLET_ADDRESS || "").trim();
  return ethers.isAddress(envAddr) ? ethers.getAddress(envAddr) : null;
}

export function hasHotWalletSigner() {
  const pk = String(process.env.HOT_WALLET_PRIVATE_KEY || "").trim();
  if (!pk) return false;
  try {
    const normalized = pk.startsWith("0x") ? pk : `0x${pk}`;
    new ethers.Wallet(normalized);
    return true;
  } catch {
    return false;
  }
}

async function fetchBnbPriceUsd() {
  const sources = [
    async () => {
      const r = await fetch("https://api.binance.com/api/v3/ticker/price?symbol=BNBUSDT");
      const j = await r.json();
      const p = parseFloat(j?.price);
      return Number.isFinite(p) && p > 0 ? p : null;
    },
    async () => {
      const r = await fetch(
        "https://api.coingecko.com/api/v3/simple/price?ids=binancecoin&vs_currencies=usd",
      );
      const j = await r.json();
      const p = parseFloat(j?.binancecoin?.usd);
      return Number.isFinite(p) && p > 0 ? p : null;
    },
  ];
  for (const fn of sources) {
    try {
      const p = await fn();
      if (p) return p;
    } catch {
      // try next source
    }
  }
  throw new Error("Unable to fetch live BNB/USD market price");
}

export async function getHotWalletBalancesRpc(fallbackAddress = null) {
  const address = getConnectedHotWalletAddress() || (ethers.isAddress(fallbackAddress || "") ? ethers.getAddress(fallbackAddress) : null);
  if (!address) {
    return {
      configured: false,
      signerConnected: false,
      address: null,
      usdtBalance: 0,
      bnbBalance: 0,
      error: null,
    };
  }

  for (const rpcUrl of BSC_RPCS) {
    try {
      const provider = createBscProvider(rpcUrl);
      const usdtContract = new ethers.Contract(BSC_USDT_CONTRACT, ERC20_ABI, provider);
      const [bnbRaw, usdtRaw] = await Promise.all([
        provider.getBalance(address),
        usdtContract.balanceOf(address),
      ]);
      const bnbBalance = Math.floor(parseFloat(ethers.formatEther(bnbRaw)) * 1000000) / 1000000;
      const usdtBalance = Math.floor(parseFloat(ethers.formatUnits(usdtRaw, 18)) * 10000) / 10000;
      return {
        configured: true,
        signerConnected: hasHotWalletSigner(),
        address,
        bnbBalance,
        usdtBalance,
        error: null,
      };
    } catch {
      // try next RPC
    }
  }

  return {
    configured: true,
    signerConnected: hasHotWalletSigner(),
    address,
    usdtBalance: 0,
    bnbBalance: 0,
    error: "BSC RPC lookup timed out",
  };
}

export async function executeHotWalletPayout({ coinSymbol, network, toAddress, amountUsdt }) {
  const pk = String(process.env.HOT_WALLET_PRIVATE_KEY || "").trim();
  if (!pk) {
    throw new Error("Hot wallet private key is not configured.");
  }

  const normalizedPk = pk.startsWith("0x") ? pk : `0x${pk}`;
  const sym = String(coinSymbol || "USDT").trim().toUpperCase();
  if (sym !== "USDT" && sym !== "BNB") {
    throw new Error(`${sym} (${network || "non-BSC"}) cannot be auto-paid from BSC Hot Wallet.`);
  }

  if (!ethers.isAddress(String(toAddress || "").trim())) {
    throw new Error("Recipient address is not a valid BSC (0x...) address.");
  }
  const recipient = ethers.getAddress(String(toAddress).trim());
  const usdAmt = Number(amountUsdt);
  if (!Number.isFinite(usdAmt) || usdAmt <= 0) {
    throw new Error("Invalid payout amount");
  }

  let lastErr = null;
  for (const rpcUrl of BSC_RPCS) {
    try {
      const provider = createBscProvider(rpcUrl);
      const signer = new ethers.Wallet(normalizedPk, provider);
      const feeData = await provider.getFeeData();
      const gasPrice = feeData.gasPrice || ethers.parseUnits("1.5", "gwei");
      const bnbRaw = await provider.getBalance(signer.address);

      if (sym === "USDT") {
        const usdt = new ethers.Contract(BSC_USDT_CONTRACT, ERC20_ABI, signer);
        const amountWei = ethers.parseUnits(usdAmt.toFixed(6), 18);
        const usdtBalWei = await usdt.balanceOf(signer.address);

        if (usdtBalWei < amountWei) {
          const haveUsdt = parseFloat(ethers.formatUnits(usdtBalWei, 18)).toFixed(4);
          throw new Error(
            `Insufficient Hot Wallet USDT (${haveUsdt} USDT available, need ${usdAmt.toFixed(4)} USDT).`,
          );
        }

        const estGas = await usdt.transfer.estimateGas(recipient, amountWei).catch(() => 65000n);
        const minGasCost = (estGas * 12n * gasPrice) / 10n;
        if (bnbRaw < minGasCost) {
          const haveBnb = parseFloat(ethers.formatEther(bnbRaw)).toFixed(6);
          const needBnb = parseFloat(ethers.formatEther(minGasCost)).toFixed(6);
          throw new Error(
            `Insufficient Hot Wallet BNB for gas (${haveBnb} BNB available, need ~${needBnb} BNB).`,
          );
        }

        const tx = await usdt.transfer(recipient, amountWei, {
          gasLimit: (estGas * 12n) / 10n,
          gasPrice,
        });
        await Promise.race([
          tx.wait(1),
          new Promise((r) => setTimeout(r, 25000)),
        ]);

        return {
          txHash: tx.hash,
          bscScanUrl: `https://bscscan.com/tx/${tx.hash}`,
          fromAddress: signer.address,
          coinSymbol: "USDT",
          paidAmount: usdAmt,
        };
      }

      // Native BNB payout converted from USD
      const bnbPrice = await fetchBnbPriceUsd();
      const bnbAmtFloat = usdAmt / bnbPrice;
      const valueWei = ethers.parseEther(bnbAmtFloat.toFixed(8));
      const gasLimit = 21000n;
      const gasCost = gasLimit * gasPrice;

      if (bnbRaw < valueWei + gasCost) {
        const haveBnb = parseFloat(ethers.formatEther(bnbRaw)).toFixed(6);
        const needBnb = parseFloat(ethers.formatEther(valueWei + gasCost)).toFixed(6);
        throw new Error(
          `Insufficient Hot Wallet BNB (${haveBnb} BNB available, need ~${needBnb} BNB incl. gas).`,
        );
      }

      const tx = await signer.sendTransaction({
        to: recipient,
        value: valueWei,
        gasLimit,
        gasPrice,
      });
      await Promise.race([
        tx.wait(1),
        new Promise((r) => setTimeout(r, 25000)),
      ]);

      return {
        txHash: tx.hash,
        bscScanUrl: `https://bscscan.com/tx/${tx.hash}`,
        fromAddress: signer.address,
        coinSymbol: "BNB",
        paidAmount: bnbAmtFloat,
      };
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || "");
      // Non-RPC domain errors (insufficient balance/gas/validation) should fail immediately without retrying RPCs
      if (
        msg.includes("Insufficient") ||
        msg.includes("not configured") ||
        msg.includes("Invalid") ||
        msg.includes("cannot be auto-paid")
      ) {
        throw err;
      }
    }
  }

  throw lastErr || new Error("BSC Hot Wallet transaction failed across RPC nodes");
}
