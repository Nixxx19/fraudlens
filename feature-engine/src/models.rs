use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Transaction {
    pub transaction_id: String,
    pub user_id: String,
    pub amount: f64,
    pub merchant: String,
    pub category: String,
    pub location: String,
    pub ip_address: String,
    pub device_id: String,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Features {
    pub velocity_1h: u64,
    pub velocity_24h: u64,
    pub amount_zscore: f64,
    pub is_new_device: u8,
    pub is_new_location: u8,
    pub hour_of_day: u32,
    pub is_round_amount: u8,
    pub time_since_last: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScoringRequest {
    pub transaction_id: String,
    pub user_id: String,
    pub amount: f64,
    pub merchant: String,
    pub category: String,
    pub features: Features,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScoringResponse {
    pub transaction_id: String,
    pub score: f64,
    #[serde(default)]
    pub shap_values: std::collections::HashMap<String, f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphCheckRequest {
    pub user_id: String,
    pub device_id: String,
    pub ip_address: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphCheckResponse {
    pub is_in_ring: bool,
    pub ring_size: u32,
    pub risk_modifier: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FraudDecision {
    pub transaction_id: String,
    pub score: f64,
    pub risk_level: String,
    pub features: Features,
    pub explanation: Vec<String>,
    pub graph_risk: Option<GraphCheckResponse>,
}

impl FraudDecision {
    pub fn from_scoring(
        transaction_id: String,
        mut score: f64,
        features: Features,
        shap_values: std::collections::HashMap<String, f64>,
        graph_risk: Option<GraphCheckResponse>,
    ) -> Self {
        if let Some(ref gr) = graph_risk {
            score = (score + gr.risk_modifier).clamp(0.0, 1.0);
        }

        let risk_level = if score >= 0.85 {
            "critical".to_string()
        } else if score >= 0.65 {
            "high".to_string()
        } else if score >= 0.4 {
            "medium".to_string()
        } else {
            "low".to_string()
        };

        let mut explanation = Vec::new();

        // Build explanations from SHAP values (top contributors)
        let mut shap_sorted: Vec<_> = shap_values.into_iter().collect();
        shap_sorted.sort_by(|a, b| b.1.abs().partial_cmp(&a.1.abs()).unwrap_or(std::cmp::Ordering::Equal));
        for (feature_name, value) in shap_sorted.iter().take(3) {
            if *value > 0.05 {
                explanation.push(format!("{} increased risk by {:.1}%", feature_name, value * 100.0));
            } else if *value < -0.05 {
                explanation.push(format!("{} decreased risk by {:.1}%", feature_name, value.abs() * 100.0));
            }
        }

        // Add rule-based explanations from features
        if features.velocity_1h > 5 {
            explanation.push(format!("{} transactions in the last hour (unusual)", features.velocity_1h));
        }
        if features.amount_zscore > 2.0 {
            explanation.push(format!("Amount is {:.1} std deviations above average", features.amount_zscore));
        }
        if features.is_new_device == 1 {
            explanation.push("Transaction from a new device".to_string());
        }
        if features.is_new_location == 1 {
            explanation.push("Transaction from a new location".to_string());
        }
        if features.hour_of_day >= 1 && features.hour_of_day <= 5 {
            explanation.push(format!("Unusual hour: {}:00", features.hour_of_day));
        }
        if let Some(ref gr) = graph_risk {
            if gr.is_in_ring {
                explanation.push(format!("User linked to fraud ring (size: {})", gr.ring_size));
            }
        }

        if explanation.is_empty() {
            explanation.push("No significant risk factors detected".to_string());
        }

        FraudDecision {
            transaction_id,
            score,
            risk_level,
            features,
            explanation,
            graph_risk,
        }
    }
}
