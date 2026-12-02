import avatar1 from "../assets/avatars/u1.jpg";
import avatar2 from "../assets/avatars/u2.jpg";
import avatar3 from "../assets/avatars/u3.jpg";
import avatar4 from "../assets/avatars/u5.jpg";
import avatar5 from "../assets/avatars/u10.jpg";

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
  /** Free Mystery Gift Boxes / Spins awarded per invited friend */
  boxesPerInvite: 1,
  /** Coins awarded per invited friend */
  coinsPerInvite: 10,
  /** Percentage of friend's 3$+ deposit earned as commission */
  commissionRatePercent: 8,
  /** Minimum friend deposit in USD required to earn referral commission */
  minDepositForCommissionUsd: 3,
  /** Bot username for invite links */
  botUsername: "CryptoMine_bot",
};

export const DEMO_REFERRAL_STATS = {
  totalInvited: 12,
  totalBonusUsdt: 60.0,
  commissionUsdt: 84.2,
};

export const DEMO_INVITED_FRIENDS: InvitedFriend[] = [
  {
    id: "f1",
    name: "Jared Snyder",
    username: "@jared_us",
    avatar: avatar1,
    joinedAt: "Today, 14:20",
    rewardEarned: 5.0,
    status: "mining",
  },
  {
    id: "f2",
    name: "Sonali Nair",
    username: "@sonali_in",
    avatar: avatar2,
    joinedAt: "Yesterday",
    rewardEarned: 5.0,
    status: "mining",
  },
  {
    id: "f3",
    name: "Abigail Campbell",
    username: "@abigail_c",
    avatar: avatar3,
    joinedAt: "3 days ago",
    rewardEarned: 5.0,
    status: "active",
  },
  {
    id: "f4",
    name: "Stanley Barnes",
    username: "@stanley_b",
    avatar: avatar4,
    joinedAt: "5 days ago",
    rewardEarned: 5.0,
    status: "mining",
  },
  {
    id: "f5",
    name: "Akshitha Shenoy",
    username: "@akshitha_s",
    avatar: avatar5,
    joinedAt: "1 week ago",
    rewardEarned: 5.0,
    status: "active",
  },
];
