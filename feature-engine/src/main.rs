mod features;
mod models;
mod scorer;

use axum::{
    extract::State,
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use redis::Client as RedisClient;
use reqwest::Client as HttpClient;
use serde_json::json;
use std::time::Instant;
use tower_http::cors::{Any, CorsLayer};
use tracing::{info, warn};

use crate::models::{FraudDecision, Transaction};

#[derive(Clone)]
struct AppState {
    redis: RedisClient,
    http: HttpClient,
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_target(false)
        .compact()
        .init();

    let redis_url = std::env::var("REDIS_URL").unwrap_or_else(|_| "redis://127.0.0.1:6379".into());
    let redis_client = RedisClient::open(redis_url.as_str()).expect("Failed to create Redis client");

    // Verify Redis connectivity at startup (non-fatal)
    match redis_client.get_multiplexed_async_connection().await {
        Ok(_) => info!("Connected to Redis at {}", redis_url),
        Err(e) => warn!("Redis not reachable at startup (will use fallback): {}", e),
    }

    let http_client = HttpClient::builder()
        .pool_max_idle_per_host(20)
        .build()
        .expect("Failed to create HTTP client");

    let state = AppState {
        redis: redis_client,
        http: http_client,
    };

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let app = Router::new()
        .route("/api/score", post(score_transaction))
        .route("/api/health", get(health_check))
        .layer(cors)
        .with_state(state);

    let bind_addr = std::env::var("BIND_ADDR").unwrap_or_else(|_| "0.0.0.0:3001".into());
    let listener = tokio::net::TcpListener::bind(&bind_addr)
        .await
        .expect("Failed to bind");

    info!("FraudLens Feature Engine listening on {}", bind_addr);
    axum::serve(listener, app).await.expect("Server error");
}

async fn score_transaction(
    State(state): State<AppState>,
    Json(txn): Json<Transaction>,
) -> Result<Json<FraudDecision>, (StatusCode, Json<serde_json::Value>)> {
    let start = Instant::now();

    info!(
        "Scoring transaction {} for user {} amount={}",
        txn.transaction_id, txn.user_id, txn.amount
    );

    // Compute features - try Redis, fall back to stateless computation
    let computed_features = match state.redis.get_multiplexed_async_connection().await {
        Ok(mut conn) => match features::compute_features(&mut conn, &txn).await {
            Ok(f) => f,
            Err(e) => {
                warn!("Feature computation with Redis failed: {}, using fallback", e);
                features::compute_features_fallback(&txn)
            }
        },
        Err(e) => {
            warn!("Redis connection failed: {}, using fallback features", e);
            features::compute_features_fallback(&txn)
        }
    };

    let feature_time = start.elapsed();
    info!(
        "Features computed in {:.2}ms: velocity_1h={}, velocity_24h={}, zscore={:.2}",
        feature_time.as_secs_f64() * 1000.0,
        computed_features.velocity_1h,
        computed_features.velocity_24h,
        computed_features.amount_zscore
    );

    // Score via ML + graph services
    let decision = scorer::score_transaction(&state.http, &txn, &computed_features).await;

    let total_time = start.elapsed();
    info!(
        "Transaction {} scored in {:.2}ms: score={:.3} risk={}",
        decision.transaction_id,
        total_time.as_secs_f64() * 1000.0,
        decision.score,
        decision.risk_level
    );

    Ok(Json(decision))
}

async fn health_check(State(state): State<AppState>) -> Json<serde_json::Value> {
    let redis_ok = match state.redis.get_multiplexed_async_connection().await {
        Ok(mut conn) => {
            let pong: Result<String, _> = redis::cmd("PING").query_async(&mut conn).await;
            pong.is_ok()
        }
        Err(_) => false,
    };

    Json(json!({
        "service": "fraudlens-feature-engine",
        "status": "ok",
        "redis_connected": redis_ok,
        "version": env!("CARGO_PKG_VERSION"),
    }))
}
