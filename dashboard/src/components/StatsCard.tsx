import React from "react";

interface StatsCardProps {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  trend?: { value: number; positive: boolean };
}

export default function StatsCard({ label, value, icon, trend }: StatsCardProps) {
  return (
    <div className="card flex items-start gap-4">
      <div className="p-3 bg-gray-700/50 rounded-lg text-indigo-400 shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-sm text-gray-400 truncate">{label}</p>
        <p className="text-2xl font-bold text-white mt-1">{value}</p>
        {trend && (
          <p
            className={`text-xs mt-1 ${
              trend.positive ? "text-green-400" : "text-red-400"
            }`}
          >
            {trend.positive ? "\u2191" : "\u2193"} {Math.abs(trend.value)}%
          </p>
        )}
      </div>
    </div>
  );
}
