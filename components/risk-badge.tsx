import type { Level } from "@/lib/types";

const styles: Record<Level, string> = {
  red: "bg-red-600 text-white",
  amber: "bg-amber-400 text-black",
  green: "bg-green-700 text-white",
};

export function RiskBadge({ level }: { level: Level }) {
  return (
    <span className={`rounded-full px-3 py-1 text-sm font-semibold capitalize ${styles[level]}`}>
      {level}
    </span>
  );
}
