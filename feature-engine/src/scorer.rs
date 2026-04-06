use reqwest::Client;
use std::time::Duration;
use tracing::warn;

use crate::models::{
    Features, FraudDecision, GraphCheckRequest, GraphCheckResponse, ScoringRequest,
    ScoringResponse, Transaction,
};

const ML_SERVICE_URL: &str = "http://ml-service:5000/predict";
const GRAPH_SERVICE_URL: &str = "http://graph-service:5001/check";
const REQUEST_TIMEOUT: Duration = Duration::from_millis(2000);

/// Call the Python ML scoring service and the graph risk service,
/// then combine results into a FraudDecision.
pub async fn score_transaction(
    client: &Client,
    txn: &Transaction,
    features: &Features,
) -> FraudDecision {
    let scoring_req = ScoringRequest {
        transaction_id: txn.transaction_id.clone(),
        user_id: txn.user_id.clone(),
        amount: txn.amount,
        merchant: txn.merchant.clone(),
        category: txn.category.clone(),
        features: features.clone(),
    };

    // Fire both requests concurrently
    let ml_future = call_ml_service(client, &scoring_req);
    let graph_future = call_graph_service(client, txn);
    let (ml_result, graph_result) = tokio::join!(ml_future, graph_future);

    let (score, shap_values) = match ml_result {
        Ok(resp) => (resp.score, resp.shap_values),
        Err(e) => {
            warn!("ML service call failed, using fallback scoring: {}", e);
            let fallback_score = fallback_score(features);
            (fallback_score, std::collections::HashMap::new())
        }
    };

    let graph_risk = match graph_result {
        Ok(resp) => Some(resp),
        Err(e) => {
            warn!("Graph service call failed, skipping ring detection: {}", e);
            None
        }
    };

    FraudDecision::from_scoring(
        txn.transaction_id.clone(),
        score,
        features.clone(),
        shap_values,
        graph_risk,
    )
}

async fn call_ml_service(
    client: &Client,
    req: &ScoringRequest,
) -> Result<ScoringResponse, Box<dyn std::error::Error + Send + Sync>> {
    let resp = client
        .post(ML_SERVICE_URL)
        .json(req)
        .timeout(REQUEST_TIMEOUT)
        .send()
        .await?;

    if !resp.status().is_success() {
        return Err(format!("ML service returned status {}", resp.status()).into());
    }

    let scoring_resp: ScoringResponse = resp.json().await?;
    Ok(scoring_resp)
}

async fn call_graph_service(
    client: &Client,
    txn: &Transaction,
) -> Result<GraphCheckResponse, Box<dyn std::error::Error + Send + Sync>> {
    let req = GraphCheckRequest {
        user_id: txn.user_id.clone(),
        device_id: txn.device_id.clone(),
        ip_address: txn.ip_address.clone(),
    };

    let resp = client
        .post(GRAPH_SERVICE_URL)
        .json(&req)
        .timeout(REQUEST_TIMEOUT)
        .send()
        .await?;

    if !resp.status().is_success() {
        return Err(format!("Graph service returned status {}", resp.status()).into());
    }

    let graph_resp: GraphCheckResponse = resp.json().await?;
    Ok(graph_resp)
}

/// Rule-based fallback scoring when the ML service is unreachable.
/// Returns a score between 0.0 and 1.0.
fn fallback_score(features: &Features) -> f64 {
    let mut score: f64 = 0.1; // base risk

    // Velocity signals
    if features.velocity_1h > 10 {
        score += 0.25;
    } else if features.velocity_1h > 5 {
        score += 0.15;
    } else if features.velocity_1h > 3 {
        score += 0.05;
    }

    if features.velocity_24h > 30 {
        score += 0.15;
    } else if features.velocity_24h > 15 {
        score += 0.08;
    }

    // Amount anomaly
    if features.amount_zscore > 3.0 {
        score += 0.2;
    } else if features.amount_zscore > 2.0 {
        score += 0.1;
    }

    // New device/location
    if features.is_new_device == 1 {
        score += 0.1;
    }
    if features.is_new_location == 1 {
        score += 0.08;
    }

    // Risky hours (1am - 5am)
    if features.hour_of_day >= 1 && features.hour_of_day <= 5 {
        score += 0.1;
    }

    // Round amount
    if features.is_round_amount == 1 {
        score += 0.03;
    }

    // Rapid-fire transactions (less than 30 seconds apart)
    if features.time_since_last >= 0.0 && features.time_since_last < 30.0 {
        score += 0.15;
    }

    score.clamp(0.0, 1.0)
}
