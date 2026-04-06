import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import StatsCard from "../components/StatsCard";
import DecisionBadge from "../components/DecisionBadge";

interface Stats {
  totalTransactions: number;
  fraudRate: number;
  blockedCount: number;
  avgScore: number;
}

interface Transaction {
  id: string;
  timestamp: string;
  userId: string;
  amount: number;
  merchant: string;
  fraudScore: number;
  decision: string;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<Stats | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [statsRes, txRes] = await Promise.all([
          axios.get("/api/stats"),
          axios.get("/api/transactions?limit=20"),
        ]);
        setStats(statsRes.data);
        setTransactions(txRes.data.transactions || txRes.data || []);
      } catch (err) {
        console.error("Failed to fetch dashboard data:", err);
        // Use demo data on failure
        setStats({
          totalTransactions: 12847,
          fraudRate: 3.2,
          blockedCount: 411,
          avgScore: 0.18,
        });
        setTransactions(generateDemoTransactions(20));
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const chartData = transactions.map((tx, i) => ({
    name: new Date(tx.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    score: +(tx.fraudScore * 100).toFixed(1),
    index: i,
  }));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-bold">Dashboard</h1>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard
          label="Total Transactions"
          value={stats?.totalTransactions?.toLocaleString() ?? "-"}
          icon={
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
          }
        />
        <StatsCard
          label="Fraud Rate"
          value={`${stats?.fraudRate?.toFixed(1) ?? "-"}%`}
          icon={
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          }
        />
        <StatsCard
          label="Blocked"
          value={stats?.blockedCount?.toLocaleString() ?? "-"}
          icon={
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
            </svg>
          }
        />
        <StatsCard
          label="Avg Score"
          value={(stats?.avgScore ?? 0).toFixed(2)}
          icon={
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
          }
        />
      </div>

      {/* Fraud Score Chart */}
      <div className="card">
        <h2 className="text-lg font-semibold mb-4">Fraud Scores Over Time</h2>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
            <XAxis dataKey="name" stroke="#6b7280" fontSize={12} />
            <YAxis stroke="#6b7280" fontSize={12} domain={[0, 100]} />
            <Tooltip
              contentStyle={{
                backgroundColor: "#1f2937",
                border: "1px solid #374151",
                borderRadius: "8px",
                color: "#e5e7eb",
              }}
              formatter={(value: number) => [`${value}`, "Score"]}
            />
            <Line
              type="monotone"
              dataKey="score"
              stroke="#6366f1"
              strokeWidth={2}
              dot={{ fill: "#6366f1", r: 3 }}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Recent Transactions */}
      <div className="card overflow-hidden">
        <h2 className="text-lg font-semibold mb-4">Recent Transactions</h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-700">
                <th className="table-header px-4 py-3">Time</th>
                <th className="table-header px-4 py-3">User</th>
                <th className="table-header px-4 py-3">Amount</th>
                <th className="table-header px-4 py-3">Merchant</th>
                <th className="table-header px-4 py-3">Score</th>
                <th className="table-header px-4 py-3">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700/50">
              {transactions.map((tx) => (
                <tr
                  key={tx.id}
                  onClick={() => navigate(`/transaction/${tx.id}`)}
                  className="hover:bg-gray-700/30 cursor-pointer transition-colors"
                >
                  <td className="table-cell">
                    {new Date(tx.timestamp).toLocaleString()}
                  </td>
                  <td className="table-cell font-mono text-xs">{tx.userId}</td>
                  <td className="table-cell">
                    ${tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="table-cell">{tx.merchant}</td>
                  <td className="table-cell">
                    <span
                      className={`font-mono ${
                        tx.fraudScore > 0.7
                          ? "text-red-400"
                          : tx.fraudScore > 0.4
                          ? "text-yellow-400"
                          : "text-green-400"
                      }`}
                    >
                      {(tx.fraudScore * 100).toFixed(0)}
                    </span>
                  </td>
                  <td className="table-cell">
                    <DecisionBadge decision={tx.decision} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function generateDemoTransactions(n: number): Transaction[] {
  const merchants = ["Amazon", "Walmart", "Target", "BestBuy", "Uber", "DoorDash", "Steam", "Apple"];
  const decisions = ["allow", "allow", "allow", "flag", "block"];
  return Array.from({ length: n }, (_, i) => {
    const score = Math.random();
    const decision = score > 0.7 ? "block" : score > 0.4 ? "flag" : "allow";
    return {
      id: `tx-${1000 + i}`,
      timestamp: new Date(Date.now() - i * 300000).toISOString(),
      userId: `user-${Math.floor(Math.random() * 500)}`,
      amount: +(Math.random() * 2000 + 5).toFixed(2),
      merchant: merchants[Math.floor(Math.random() * merchants.length)],
      fraudScore: +score.toFixed(3),
      decision,
    };
  });
}
