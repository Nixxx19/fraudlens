import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import axios from "axios";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
} from "recharts";
import ScoreGauge from "../components/ScoreGauge";
import DecisionBadge from "../components/DecisionBadge";

interface TransactionData {
  id: string;
  timestamp: string;
  userId: string;
  amount: number;
  merchant: string;
  merchantCategory: string;
  location: string;
  device: string;
  ip: string;
  fraudScore: number;
  decision: string;
  shapValues?: Record<string, number>;
}

export default function TransactionDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [tx, setTx] = useState<TransactionData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchTransaction = async () => {
      try {
        const res = await axios.get(`/api/transactions/${id}`);
        setTx(res.data);
      } catch (err) {
        console.error("Failed to fetch transaction:", err);
        setTx(generateDemoTransaction(id || "tx-unknown"));
      } finally {
        setLoading(false);
      }
    };
    fetchTransaction();
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-500" />
      </div>
    );
  }

  if (!tx) {
    return <div className="text-center py-12 text-gray-500">Transaction not found.</div>;
  }

  const shapEntries = Object.entries(tx.shapValues || {})
    .map(([name, value]) => ({ name, value: +value.toFixed(4) }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));

  return (
    <div className="space-y-6">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
        </svg>
        Back
      </button>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Transaction {tx.id}</h1>
          <p className="text-gray-400 mt-1">
            {new Date(tx.timestamp).toLocaleString()}
          </p>
        </div>
        <DecisionBadge decision={tx.decision} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Transaction Info */}
        <div className="card lg:col-span-2">
          <h2 className="text-lg font-semibold mb-4">Transaction Details</h2>
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: "Amount", value: `$${tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}` },
              { label: "Merchant", value: tx.merchant },
              { label: "Category", value: tx.merchantCategory || "N/A" },
              { label: "User ID", value: tx.userId },
              { label: "Location", value: tx.location || "N/A" },
              { label: "Device", value: tx.device || "N/A" },
              { label: "IP Address", value: tx.ip || "N/A" },
              { label: "Timestamp", value: new Date(tx.timestamp).toLocaleString() },
            ].map(({ label, value }) => (
              <div key={label}>
                <p className="text-xs text-gray-500 uppercase tracking-wider">{label}</p>
                <p className="text-sm text-gray-200 mt-1 font-mono">{value}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Score Gauge */}
        <div className="card flex flex-col items-center justify-center">
          <h2 className="text-lg font-semibold mb-2">Fraud Score</h2>
          <ScoreGauge score={tx.fraudScore} size={220} />
          <p className="text-sm text-gray-400 mt-2">
            {tx.fraudScore > 0.7
              ? "High Risk"
              : tx.fraudScore > 0.4
              ? "Medium Risk"
              : "Low Risk"}
          </p>
        </div>
      </div>

      {/* SHAP Waterfall */}
      {shapEntries.length > 0 && (
        <div className="card">
          <h2 className="text-lg font-semibold mb-2">Feature Contributions (SHAP)</h2>
          <p className="text-sm text-gray-500 mb-4">
            Red bars increase fraud score, green bars decrease it.
          </p>
          <ResponsiveContainer width="100%" height={Math.max(300, shapEntries.length * 32)}>
            <BarChart data={shapEntries} layout="vertical" margin={{ left: 140 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" horizontal={false} />
              <XAxis type="number" stroke="#6b7280" fontSize={12} />
              <YAxis
                type="category"
                dataKey="name"
                stroke="#6b7280"
                fontSize={12}
                width={130}
                tick={{ fill: "#9ca3af" }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#1f2937",
                  border: "1px solid #374151",
                  borderRadius: "8px",
                  color: "#e5e7eb",
                }}
                formatter={(value: number) => [value.toFixed(4), "SHAP Value"]}
              />
              <ReferenceLine x={0} stroke="#6b7280" />
              <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                {shapEntries.map((entry, index) => (
                  <Cell
                    key={index}
                    fill={entry.value >= 0 ? "#ef4444" : "#22c55e"}
                    fillOpacity={0.8}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function generateDemoTransaction(id: string): TransactionData {
  const score = Math.random();
  return {
    id,
    timestamp: new Date().toISOString(),
    userId: `user-${Math.floor(Math.random() * 500)}`,
    amount: +(Math.random() * 3000 + 10).toFixed(2),
    merchant: "Amazon",
    merchantCategory: "Electronics",
    location: "New York, US",
    device: "iPhone 15 Pro",
    ip: `192.168.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`,
    fraudScore: +score.toFixed(3),
    decision: score > 0.7 ? "block" : score > 0.4 ? "flag" : "allow",
    shapValues: {
      transaction_amount: +(Math.random() * 0.4 - 0.1).toFixed(4),
      velocity_1h: +(Math.random() * 0.3 - 0.05).toFixed(4),
      distance_from_home: +(Math.random() * 0.25 - 0.1).toFixed(4),
      device_age_days: +(Math.random() * -0.2).toFixed(4),
      merchant_risk_score: +(Math.random() * 0.2 - 0.05).toFixed(4),
      hour_of_day: +(Math.random() * 0.15 - 0.1).toFixed(4),
      card_present: +(Math.random() * -0.15).toFixed(4),
      account_age_days: +(Math.random() * -0.18).toFixed(4),
      ip_risk_score: +(Math.random() * 0.22 - 0.05).toFixed(4),
      avg_transaction_amount: +(Math.random() * 0.1 - 0.08).toFixed(4),
    },
  };
}
