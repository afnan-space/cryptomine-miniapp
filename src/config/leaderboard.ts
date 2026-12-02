import avatar1 from "../assets/avatars/u1.jpg";
import avatar2 from "../assets/avatars/u2.jpg";
import avatar3 from "../assets/avatars/u3.jpg";
import avatar4 from "../assets/avatars/u4.jpg";
import avatar5 from "../assets/avatars/u5.jpg";
import avatar6 from "../assets/avatars/u6.jpg";
import avatar7 from "../assets/avatars/u7.jpg";
import avatar8 from "../assets/avatars/u8.jpg";
import avatar9 from "../assets/avatars/u9.jpg";
import avatar10 from "../assets/avatars/u10.jpg";

export type LeaderboardPeriod = "daily" | "weekly" | "all_time";

export interface LeaderboardUser {
  rank: number;
  username: string;
  avatar: string;
  usdt: number;
}

export const LEADERBOARD_DATA: Record<LeaderboardPeriod, LeaderboardUser[]> = {
  daily: [
    { rank: 1, username: "@CryptoKing", avatar: avatar1, usdt: 456.0 },
    { rank: 2, username: "@MinerPro", avatar: avatar2, usdt: 382.0 },
    { rank: 3, username: "@BlockMaster", avatar: avatar3, usdt: 321.5 },
    { rank: 4, username: "@CoinHunter", avatar: avatar5, usdt: 248.0 },
    { rank: 5, username: "@MiningBoss", avatar: avatar6, usdt: 213.5 },
    { rank: 6, username: "@CryptoBoy", avatar: avatar7, usdt: 189.0 },
    { rank: 7, username: "@CyberMiner", avatar: avatar8, usdt: 154.0 },
    { rank: 8, username: "@DiamondHands", avatar: avatar9, usdt: 128.0 },
    { rank: 9, username: "@GoldDigger", avatar: avatar10, usdt: 102.5 },
    { rank: 10, username: "@HashMaster", avatar: avatar4, usdt: 94.0 },
  ],
  weekly: [
    { rank: 1, username: "@MegaMiner", avatar: avatar8, usdt: 3124.0 },
    { rank: 2, username: "@CryptoKing", avatar: avatar1, usdt: 2851.0 },
    { rank: 3, username: "@Satoshi99", avatar: avatar9, usdt: 2408.0 },
    { rank: 4, username: "@MinerPro", avatar: avatar2, usdt: 2153.0 },
    { rank: 5, username: "@BlockMaster", avatar: avatar3, usdt: 1729.0 },
    { rank: 6, username: "@CoinHunter", avatar: avatar5, usdt: 1512.0 },
    { rank: 7, username: "@MiningBoss", avatar: avatar6, usdt: 1380.0 },
    { rank: 8, username: "@CryptoBoy", avatar: avatar7, usdt: 1195.0 },
    { rank: 9, username: "@GoldDigger", avatar: avatar10, usdt: 954.0 },
    { rank: 10, username: "@HashMaster", avatar: avatar4, usdt: 820.0 },
  ],
  all_time: [
    { rank: 1, username: "@WhaleMaster", avatar: avatar9, usdt: 18500.0 },
    { rank: 2, username: "@Satoshi99", avatar: avatar3, usdt: 14200.0 },
    { rank: 3, username: "@CryptoKing", avatar: avatar1, usdt: 11500.0 },
    { rank: 4, username: "@MegaMiner", avatar: avatar8, usdt: 9800.0 },
    { rank: 5, username: "@MinerPro", avatar: avatar2, usdt: 7600.0 },
    { rank: 6, username: "@BlockMaster", avatar: avatar5, usdt: 6450.0 },
    { rank: 7, username: "@MiningBoss", avatar: avatar6, usdt: 5300.0 },
    { rank: 8, username: "@CoinHunter", avatar: avatar7, usdt: 4700.0 },
    { rank: 9, username: "@CyberMiner", avatar: avatar10, usdt: 3950.0 },
    { rank: 10, username: "@HashMaster", avatar: avatar4, usdt: 3120.0 },
  ],
};
