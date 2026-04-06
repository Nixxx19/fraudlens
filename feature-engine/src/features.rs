use chrono::Timelike;
use redis::AsyncCommands;

use crate::models::{Features, Transaction};

/// Compute all features for a given transaction using Redis for state.
pub async fn compute_features(
    redis: &mut redis::aio::MultiplexedConnection,
    txn: &Transaction,
) -> Result<Features, Box<dyn std::error::Error + Send + Sync>> {
    let now_ts = txn.timestamp.timestamp() as f64;
    let user = &txn.user_id;

    let txn_key = format!("user:{}:txns", user);
    let device_key = format!("user:{}:devices", user);
    let location_key = format!("user:{}:locations", user);
    let amounts_key = format!("user:{}:amounts", user);

    // --- velocity_1h: count of transactions in last 3600 seconds ---
    let one_hour_ago = now_ts - 3600.0;
    let velocity_1h: u64 = redis::cmd("ZCOUNT")
        .arg(&txn_key)
        .arg(one_hour_ago)
        .arg(now_ts)
        .query_async(redis)
        .await
        .unwrap_or(0);

    // --- velocity_24h: count in last 86400 seconds ---
    let twenty_four_hours_ago = now_ts - 86400.0;
    let velocity_24h: u64 = redis::cmd("ZCOUNT")
        .arg(&txn_key)
        .arg(twenty_four_hours_ago)
        .arg(now_ts)
        .query_async(redis)
        .await
        .unwrap_or(0);

    // --- time_since_last: get the most recent transaction timestamp ---
    // ZREVRANGE with WITHSCORES returns [member, score, member, score, ...]
    let last_txn_raw: Vec<String> = redis::cmd("ZREVRANGE")
        .arg(&txn_key)
        .arg(0i64)
        .arg(0i64)
        .arg("WITHSCORES")
        .query_async(redis)
        .await
        .unwrap_or_default();

    let time_since_last = if last_txn_raw.len() >= 2 {
        // Format is [member, score] where score is the timestamp
        if let Ok(last_ts) = last_txn_raw[1].parse::<f64>() {
            (now_ts - last_ts).max(0.0)
        } else {
            -1.0 // no previous transaction
        }
    } else {
        -1.0 // no previous transaction
    };

    // --- is_new_device ---
    let device_exists: bool = redis.sismember(&device_key, &txn.device_id).await.unwrap_or(false);
    let is_new_device: u8 = if device_exists { 0 } else { 1 };

    // --- is_new_location ---
    let location_exists: bool = redis.sismember(&location_key, &txn.location).await.unwrap_or(false);
    let is_new_location: u8 = if location_exists { 0 } else { 1 };

    // --- amount_zscore ---
    let past_amounts: Vec<String> = redis.lrange(&amounts_key, 0, -1).await.unwrap_or_default();
    let amount_zscore = compute_zscore(txn.amount, &past_amounts);

    // --- hour_of_day ---
    let hour_of_day = txn.timestamp.hour();

    // --- is_round_amount ---
    let is_round_amount: u8 = if txn.amount > 0.0 && (txn.amount % 50.0).abs() < 0.01 {
        1
    } else {
        0
    };

    // --- Now persist this transaction's data into Redis ---
    // Add to sorted set for velocity tracking
    let member = format!("{}:{}", txn.transaction_id, now_ts);
    let _: Result<(), _> = redis.zadd(&txn_key, &member, now_ts).await;

    // Expire old entries (older than 24h) to keep the set bounded
    let _: Result<(), _> = redis::cmd("ZREMRANGEBYSCORE")
        .arg(&txn_key)
        .arg("-inf")
        .arg(twenty_four_hours_ago)
        .query_async(redis)
        .await;

    // Add device and location
    let _: Result<(), _> = redis.sadd(&device_key, &txn.device_id).await;
    let _: Result<(), _> = redis.sadd(&location_key, &txn.location).await;

    // Push amount to list (keep last 100)
    let _: Result<(), _> = redis.lpush(&amounts_key, txn.amount.to_string()).await;
    let _: Result<(), _> = redis.ltrim(&amounts_key, 0, 99).await;

    // Set TTL on all keys (30 days)
    let ttl_seconds: i64 = 30 * 24 * 3600;
    for key in &[&txn_key, &device_key, &location_key, &amounts_key] {
        let _: Result<(), _> = redis.expire(*key, ttl_seconds).await;
    }

    Ok(Features {
        velocity_1h,
        velocity_24h,
        amount_zscore,
        is_new_device,
        is_new_location,
        hour_of_day,
        is_round_amount,
        time_since_last,
    })
}

/// Compute z-score: (value - mean) / stddev
fn compute_zscore(value: f64, past_amounts_str: &[String]) -> f64 {
    let amounts: Vec<f64> = past_amounts_str
        .iter()
        .filter_map(|s| s.parse::<f64>().ok())
        .collect();

    if amounts.is_empty() {
        return 0.0;
    }

    let n = amounts.len() as f64;
    let mean = amounts.iter().sum::<f64>() / n;

    if n < 2.0 {
        // Not enough data for meaningful stddev
        return if (value - mean).abs() < 0.01 { 0.0 } else { 1.0 };
    }

    let variance = amounts.iter().map(|a| (a - mean).powi(2)).sum::<f64>() / (n - 1.0);
    let stddev = variance.sqrt();

    if stddev < 0.01 {
        // All amounts are basically the same
        return if (value - mean).abs() < 0.01 { 0.0 } else { 3.0 };
    }

    (value - mean) / stddev
}

/// Compute features without Redis (fallback when Redis is unavailable).
/// All velocity/history features default to "unknown" safe values.
pub fn compute_features_fallback(txn: &Transaction) -> Features {
    let hour_of_day = txn.timestamp.hour();
    let is_round_amount: u8 = if txn.amount > 0.0 && (txn.amount % 50.0).abs() < 0.01 {
        1
    } else {
        0
    };

    Features {
        velocity_1h: 0,
        velocity_24h: 0,
        amount_zscore: 0.0,
        is_new_device: 1, // assume new when we cannot check
        is_new_location: 1,
        hour_of_day,
        is_round_amount,
        time_since_last: -1.0,
    }
}
