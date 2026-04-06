import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import DecisionBadge from "../components/DecisionBadge";

interface Transaction {
  id: string;
  timestamp: string;
  userId: string;
  amount: number;
  merchant: string;
  fraudScore: number;
  decision: string;
}

export default function TransactionList() {
  const navigate = useNavigate();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchTransactions = async () => {
      try {
        const res = await axios.get("/api/transactions");
        setTransactions(res.data.transactions || res.data || []);
      } catch (err) {
        console.error("Failed to fetch transactions:", err);
        setTransactions(generateDemoTransactions(100));
      } finally {
        setLoading(false);
      }
    };
    fetchTransactions();
  }, []);

  const filtered =
    filter === "all"
      ? transactions
      : transactions.filter((tx) => tx.decision.toLowerCase() === filter);

  const counts = {
    all: transactions.length,
    allow: transactions.filter((t) => t.decision.toLowerCase() === "allow").length,
    flag: transactions.filter((t) => t.decision.toLowerCase() === "flag").length,
    block: transactions.filter((t) => t.decision.toLowerCase() === "block").length,
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold">Transactions</h1>
        <div className="flex gap-2">
          {(["all", "allow", "flag", "block"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                filter === f
                  ? f === "allow"
                    ? "bg-green-600 text-white"
                    : f === "flag"
                    ? "bg-yellow-600 text-white"
                    : f === "block"
                    ? "bg-red-600 text-white"
                    : "bg-indigo-600 text-white"
                  : "bg-gray-800 text-gray-400 hover:text-white"
              }`}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}{" "}
              <span className="ml-1 opacity-70">({counts[f]})</span>
            </button>
          ))}
        </div>
      </div>

      <div className="card overflow-hidden">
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
              {filtered.map((tx) => (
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
                    <div className="flex items-center gap-2">
                      <div className="w-16 bg-gray-700 rounded-full h-1.5">
                        <div
                          className="h-1.5 rounded-full"
                          style={{
                            width: `${tx.fraudScore * 100}%`,
                            backgroundColor:
                              tx.fraudScore > 0.7
                                ? "#ef4444"
                                : tx.fraudScore > 0.4
                                ? "#eab308"
                                : "#22c55e",
                          }}
                        />
                      </div>
                      <span
                        className={`font-mono text-xs ${
                          tx.fraudScore > 0.7
                            ? "text-red-400"
                            : tx.fraudScore > 0.4
                            ? "text-yellow-400"
                            : "text-green-400"
                        }`}
                      >
                        {(tx.fraudScore * 100).toFixed(0)}
                      </span>
                    </div>
                  </td>
                  <td className="table-cell">
                    <DecisionBadge decision={tx.decision} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <div className="text-center py-12 text-gray-500">
            No transactions matching this filter.
          </div>
        )}
      </div>
    </div>
  );
}

function generateDemoTransactions(n: number): Transaction[] {
  const merchants = ["Amazon", "Walmart", "Target", "BestBuy", "Uber", "DoorDash", "Steam", "Apple", "Netflix", "Spotify"];
  return Array.from({ length: n }, (_, i) => {
    const score = Math.random();
    return {
      id: `tx-${1000 + i}`,
      timestamp: new Date(Date.now() - i * 180000).toISOString(),
      userId: `user-${Math.floor(Math.random() * 500)}`,
      amount: +(Math.random() * 5000 + 1).toFixed(2),
      merchant: merchants[Math.floor(Math.random() * merchants.length)],
      fraudScore: +score.toFixed(3),
      decision: score > 0.7 ? "block" : score > 0.4 ? "flag" : "allow",
    };
  });
}
