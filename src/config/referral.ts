import avatar1 from "../assets/Untitled design (4)/1.png";
import avatar2 from "../assets/Untitled design (4)/2.png";
import avatar3 from "../assets/Untitled design (4)/3.png";
import avatar5 from "../assets/Untitled design (4)/5.png";
import avatar7 from "../assets/Untitled design (4)/7.png";

export interface InvitedFriend {
  id: string;
  name: string;
  username: string;
  avatar: string;
  joinedAt: string;
  rewardEarned: number;
  status: "active" | "mining";
}

export const REFERRAL_CONFIG = {
  /** Reward for user and invited friend */
  bonusPerInvite: 5000,
  /** Percentage of friend's mined coins earned as commission */
  commissionRatePercent: 10,
  /** Bot username for invite links */
  botUsername: "CryptoMine_bot",
};

export const DEMO_REFERRAL_STATS = {
  totalInvited: 12,
  totalBonusCoins: 60000,
  commissionCoins: 8420,
};

export const DEMO_INVITED_FRIENDS: InvitedFriend[] = [
  {
    id: "f1",
    name: "Alex Johnson",
    username: "@alex_crypto",
    avatar: avatar1,
    joinedAt: "Today, 14:20",
    rewardEarned: 5000,
    status: "mining",
  },
  {
    id: "f2",
    name: "Sarah Miller",
    username: "@sarah_ton",
    avatar: avatar2,
    joinedAt: "Yesterday",
    rewardEarned: 5000,
    status: "mining",
  },
  {
    id: "f3",
    name: "David Kim",
    username: "@david_miner",
    avatar: avatar3,
    joinedAt: "3 days ago",
    rewardEarned: 5000,
    status: "active",
  },
  {
    id: "f4",
    name: "Michael Chen",
    username: "@mike_web3",
    avatar: avatar5,
    joinedAt: "5 days ago",
    rewardEarned: 5000,
    status: "mining",
  },
  {
    id: "f5",
    name: "Elena Rostova",
    username: "@elena_ton",
    avatar: avatar7,
    joinedAt: "1 week ago",
    rewardEarned: 5000,
    status: "active",
  },
];

