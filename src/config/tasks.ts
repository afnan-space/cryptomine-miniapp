/**
 * Tasks catalogue — sample data for UI development only.
 * Rewards are demo values; social links are placeholders — replace the
 * URLs with the real channel handles before release.
 */

export type TaskStatus = "idle" | "started" | "done";

export type TaskIcon = "telegram" | "x" | "youtube" | "ads";

export interface Task {
  id: string;
  title: string;
  description: string;
  /** Demo coin reward. */
  reward: number;
  /** Opened when the task starts (ads run an internal countdown instead). */
  url?: string;
  /** Brand gradient start color (icon tile + button). */
  color: string;
  /** Brand gradient end color. */
  color2: string;
  /** Icon color on the gradient tile. */
  iconColor: string;
  /** Button text color. */
  textColor: string;
  icon: TaskIcon;
  /** Idle-state button label. */
  action: string;
}

export const TASKS: Task[] = [
  {
    id: "telegram",
    title: "Join Telegram",
    description: "Join our Telegram channel",
    reward: 1000,
    url: "https://t.me/CryptoMine", // placeholder — replace with the real channel
    color: "#3DB9F1",
    color2: "#1877F2",
    iconColor: "#ffffff",
    textColor: "#ffffff",
    icon: "telegram",
    action: "Join",
  },
  {
    id: "x",
    title: "Follow on X",
    description: "Follow us on X (Twitter)",
    reward: 500,
    url: "https://x.com/CryptoMine", // placeholder — replace with the real profile
    color: "#F2F4F7",
    color2: "#C6CBD4",
    iconColor: "#0b0f1c",
    textColor: "#0b0f1c",
    icon: "x",
    action: "Follow",
  },
  {
    id: "youtube",
    title: "Subscribe YouTube",
    description: "Subscribe to our YouTube channel",
    reward: 1500,
    url: "https://youtube.com/@CryptoMine", // placeholder — replace with the real channel
    color: "#FF4E45",
    color2: "#E60023",
    iconColor: "#ffffff",
    textColor: "#ffffff",
    icon: "youtube",
    action: "Subscribe",
  },
  {
    id: "ads",
    title: "Watch Ads",
    description: "Watch a short ad video",
    reward: 200,
    color: "#FFD75E",
    color2: "#F0A320",
    iconColor: "#0b0f1c",
    textColor: "#0b0f1c",
    icon: "ads",
    action: "Watch",
  },
];
