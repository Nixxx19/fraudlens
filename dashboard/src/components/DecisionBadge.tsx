interface DecisionBadgeProps {
  decision: string;
}

const colorMap: Record<string, string> = {
  allow: "bg-green-500/20 text-green-400 border-green-500/30",
  flag: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  block: "bg-red-500/20 text-red-400 border-red-500/30",
};

export default function DecisionBadge({ decision }: DecisionBadgeProps) {
  const normalized = decision.toLowerCase();
  const colors = colorMap[normalized] || "bg-gray-500/20 text-gray-400 border-gray-500/30";

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${colors}`}
    >
      {decision.toUpperCase()}
    </span>
  );
}
