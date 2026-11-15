import avatar1 from "../assets/Untitled design (4)/1.png";
import avatar2 from "../assets/Untitled design (4)/2.png";
import avatar3 from "../assets/Untitled design (4)/3.png";
import avatar4 from "../assets/Untitled design (4)/4.png";
import avatar5 from "../assets/Untitled design (4)/5.png";
import avatar6 from "../assets/Untitled design (4)/6.png";
import avatar7 from "../assets/Untitled design (4)/7.png";
import avatar8 from "../assets/Untitled design (4)/8.png";
import avatar9 from "../assets/Untitled design (4)/9.png";
import avatar10 from "../assets/Untitled design (4)/10.png";

export type LeaderboardPeriod = "daily" | "weekly" | "all_time";

export interface LeaderboardUser {
  rank: number;
  username: string;
  avatar: string;
  coins: number;
  isCurrentUser?: boolean;
}

export const LEADERBOARD_DATA: Record<LeaderboardPeriod, LeaderboardUser[]> = {
  daily: [
    { rank: 1, username: "@CryptoKing", avatar: avatar1, coins: 45600 },
    { rank: 2, username: "@MinerPro", avatar: avatar2, coins: 38200 },
    { rank: 3, username: "@BlockMaster", avatar: avatar3, coins: 32150 },
    { rank: 4, username: "@User123", avatar: avatar4, coins: 28400, isCurrentUser: true },
    { rank: 5, username: "@CoinHunter", avatar: avatar5, coins: 24800 },
    { rank: 6, username: "@MiningBoss", avatar: avatar6, coins: 21350 },
    { rank: 7, username: "@CryptoBoy", avatar: avatar7, coins: 18900 },
    { rank: 8, username: "@CyberMiner", avatar: avatar8, coins: 15400 },
    { rank: 9, username: "@DiamondHands", avatar: avatar9, coins: 12800 },
    { rank: 10, username: "@GoldDigger", avatar: avatar10, coins: 10250 },
  ],
  weekly: [
    { rank: 1, username: "@MegaMiner", avatar: avatar8, coins: 312400 },
    { rank: 2, username: "@CryptoKing", avatar: avatar1, coins: 285100 },
    { rank: 3, username: "@Satoshi99", avatar: avatar9, coins: 240800 },
    { rank: 4, username: "@MinerPro", avatar: avatar2, coins: 215300 },
    { rank: 5, username: "@User123", avatar: avatar4, coins: 194500, isCurrentUser: true },
    { rank: 6, username: "@BlockMaster", avatar: avatar3, coins: 172900 },
    { rank: 7, username: "@CoinHunter", avatar: avatar5, coins: 151200 },
    { rank: 8, username: "@MiningBoss", avatar: avatar6, coins: 138000 },
    { rank: 9, username: "@CryptoBoy", avatar: avatar7, coins: 119500 },
    { rank: 10, username: "@GoldDigger", avatar: avatar10, coins: 95400 },
  ],
  all_time: [
    { rank: 1, username: "@WhaleMaster", avatar: avatar9, coins: 1850000 },
    { rank: 2, username: "@Satoshi99", avatar: avatar3, coins: 1420000 },
    { rank: 3, username: "@CryptoKing", avatar: avatar1, coins: 1150000 },
    { rank: 4, username: "@MegaMiner", avatar: avatar8, coins: 980000 },
    { rank: 5, username: "@User123", avatar: avatar4, coins: 890000, isCurrentUser: true },
    { rank: 6, username: "@MinerPro", avatar: avatar2, coins: 760000 },
    { rank: 7, username: "@BlockMaster", avatar: avatar5, coins: 645000 },
    { rank: 8, username: "@MiningBoss", avatar: avatar6, coins: 530000 },
    { rank: 9, username: "@CoinHunter", avatar: avatar7, coins: 470000 },
    { rank: 10, username: "@CyberMiner", avatar: avatar10, coins: 395000 },
  ],
};

