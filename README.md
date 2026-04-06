# fraudlens

real-time fraud detection engine that scores transactions in under 5ms, explains every decision with SHAP, and discovers fraud rings using graph analysis.

every payment platform needs fraud detection. most use a rules engine ("block if amount > $5000"). fraudlens uses ML to catch the patterns rules miss - velocity spikes, new device + high amount combos, coordinated ring activity across shared devices and IPs.

## the problem

rules-based fraud detection catches obvious fraud. ML-based detection catches the rest:

| what rules catch | what ML catches |
|---|---|
| amount > $10,000 | $200 charge at 3am from a new device in a new city |
| blocked countries | 15 small transactions in 10 minutes (velocity attack) |
| known bad cards | 5 users sharing the same device ID (fraud ring) |
| duplicate transactions | amount patterns that deviate from a user's history |

fraudlens does both. rules as a first pass, ML for everything else, graph analysis for ring detection.

## how it works

### phase 1: transaction comes in

a payment event hits the Rust feature engine. it computes 8 behavioral features from Redis in under 5ms.

```mermaid
flowchart TD
    A[Transaction event] --> B[Rust Feature Engine]
    B --> C[Redis: velocity check]
    B --> D[Redis: device/location history]
    B --> E[Redis: amount statistics]
    C --> F[8 computed features]
    D --> F
    E --> F
```

**features computed:**
| feature | what it measures | why it matters |
|---|---|---|
| velocity_1h | transactions in last hour | rapid-fire attacks |
| velocity_24h | transactions in last 24h | sustained abuse |
| amount_zscore | std deviations from user's mean | unusual amounts |
| is_new_device | first time seeing this device | stolen credentials |
| is_new_location | first time from this location | account takeover |
| hour_of_day | 0-23 hour extraction | 3am transactions are riskier |
| is_round_amount | amount is multiple of 50 | testing stolen cards |
| time_since_last | seconds since last transaction | bot-like speed |

### phase 2: ML scoring + graph check (parallel)

the feature engine sends two requests simultaneously - one to the ML service for scoring, one to the graph service for ring detection.

```mermaid
flowchart TD
    A[8 computed features] --> B[ML Service]
    A --> C[Graph Service]
    
    B --> D[XGBoost prediction]
    D --> E[SHAP explanation]
    E --> F["score: 0.87, top factors: amount_zscore +0.45, velocity_1h +0.23"]
    
    C --> G[Neo4j query]
    G --> H[find shared devices/IPs]
    H --> I["ring detected: 4 users sharing device-xyz"]
```

**ML service** - XGBoost model trained on fraud data. every prediction comes with SHAP values explaining exactly which features pushed the score up or down. no black boxes.

**graph service** - Neo4j stores relationships between users, devices, and IPs. if 3+ users share a device or IP with high transaction volume, it flags a potential fraud ring.

### phase 3: decision

the feature engine combines the ML score with the graph risk modifier and makes a decision:

```mermaid
flowchart TD
    A[ML score: 0.87] --> D{combined score}
    B[Graph risk: +0.1] --> D
    D --> E{threshold check}
    E -->|score < 0.3| F[ALLOW - green]
    E -->|0.3 to 0.7| G[FLAG - manual review]
    E -->|score > 0.7| H[BLOCK - rejected]
```

every decision includes:
- the fraud score (0 to 1)
- which features contributed most (SHAP values)
- whether a fraud ring was detected
- human-readable explanation ("blocked because: amount is 4.2 standard deviations above normal + new device + 12 transactions in last hour")

### phase 4: investigate

the React dashboard lets analysts investigate flagged transactions and explore fraud rings visually.

```mermaid
flowchart TD
    A[Dashboard] --> B[Transaction list with filters]
    A --> C[SHAP waterfall charts]
    A --> D[D3.js fraud ring graph]
    A --> E[Real-time fraud score timeline]
    
    D --> F[nodes: users, devices, IPs]
    D --> G[edges: shared connections]
    D --> H[color: risk level green to red]
```

the fraud ring visualization is a force-directed graph where you can see which users share devices and IPs. click a node to see all its transactions.

## quickstart

```bash
git clone https://github.com/Nixxx19/fraudlens.git
cd fraudlens
docker compose up --build
```

then simulate some transactions:

```bash
docker compose --profile tools run simulator --count 100
```

open http://localhost:3000 to see the dashboard.

### services

| service | port | what |
|---|---|---|
| dashboard | http://localhost:3000 | investigation UI |
| feature engine | http://localhost:3001 | Rust scoring API |
| ml service | http://localhost:5000 | XGBoost + SHAP |
| graph service | http://localhost:5001 | Neo4j ring detection |
| neo4j browser | http://localhost:7474 | graph exploration |
| postgres | 5432 | transaction storage |
| redis | 6379 | feature computation cache |

## api

```bash
# score a transaction
curl -X POST http://localhost:3001/api/score \
  -H "Content-Type: application/json" \
  -d '{
    "transaction_id": "txn-001",
    "user_id": "user-42",
    "amount": 4999.99,
    "merchant": "Electronics Store",
    "category": "electronics",
    "location": "Lagos",
    "ip_address": "192.168.1.100",
    "device_id": "device-unknown-xyz",
    "timestamp": "2024-01-15T03:30:00Z"
  }'

# response:
{
  "transaction_id": "txn-001",
  "score": 0.87,
  "decision": "block",
  "risk_level": "critical",
  "explanations": [
    "amount is 4.2 std deviations above user average",
    "new device not seen before",
    "transaction at 3:30 AM (high risk hour)",
    "fraud ring detected: 3 users sharing this device"
  ],
  "shap_values": {
    "amount_zscore": 0.45,
    "is_new_device": 0.18,
    "hour_of_day": 0.12,
    "velocity_1h": 0.08
  },
  "graph_risk": {
    "ring_detected": true,
    "ring_size": 3,
    "shared_device": true
  },
  "features": {
    "velocity_1h": 3,
    "velocity_24h": 12,
    "amount_zscore": 4.2,
    "is_new_device": 1,
    "is_new_location": 1,
    "hour_of_day": 3,
    "is_round_amount": 0,
    "time_since_last": 45
  }
}
```

## architecture decisions

**why rust for the feature engine** - the feature engine is the hot path. every transaction passes through it. rust gives us consistent sub-5ms latency with zero garbage collection pauses. go would work too, but rust's performance ceiling is higher and it looks better on a resume.

**why xgboost, not a neural network** - for tabular fraud data, gradient boosted trees consistently outperform deep learning. they're also faster to train, faster to inference, and interpretable with SHAP. neural networks are overkill here.

**why shap for explainability** - regulators and analysts need to know WHY a transaction was blocked. "the model said so" doesn't cut it. SHAP values give per-feature attribution for every single prediction. the waterfall chart shows exactly which features pushed the score up or down.

**why neo4j for ring detection** - fraud rings are a graph problem. finding "all users who share a device with users who share an IP" is a one-line Cypher query but a nightmare in SQL. neo4j makes this natural.

**why redis for features** - velocity features need sub-millisecond lookups on recent transaction history. redis sorted sets with timestamp scores give O(log N) range queries. perfect for "count transactions in last hour."

## tech stack

| layer | tech | role |
|---|---|---|
| feature engine | Rust + Axum | sub-5ms feature computation |
| ml scoring | Python + XGBoost + SHAP | fraud prediction + explainability |
| graph analysis | Python + Neo4j | fraud ring detection |
| feature cache | Redis | velocity tracking, device/location history |
| graph database | Neo4j | user-device-IP relationships |
| transaction store | PostgreSQL | transaction records, audit log |
| dashboard | React + D3.js + Recharts | investigation UI, fraud ring visualization |
| simulator | Python + Faker | realistic transaction generation |
| deployment | Docker Compose | 7 services, one command |

## what makes this different

| | typical fraud tutorial | fraudlens |
|---|---|---|
| scoring | rules engine or basic threshold | XGBoost ML with behavioral features |
| explainability | none ("blocked") | SHAP values for every decision |
| ring detection | none | Neo4j graph analysis |
| latency | 100ms+ (Python) | sub-5ms (Rust feature engine) |
| features | amount + country | 8 behavioral features from Redis |
| visualization | none | D3.js fraud ring graph + SHAP waterfall |
| testing | none | transaction simulator with configurable fraud rate |
| deployment | single script | docker compose with 7 services |

## project structure

```
fraudlens/
├── docker-compose.yml                7 services
│
├── feature-engine/                   Rust + Axum
│   └── src/
│       ├── main.rs                   API server, routing
│       ├── features.rs               Redis-based feature computation
│       ├── models.rs                 data structs + decision logic
│       └── scorer.rs                 ML + graph service clients
│
├── ml-service/                       Python + XGBoost
│   ├── train.py                      model training script
│   └── main.py                       prediction API + SHAP
│
├── graph-service/                    Python + Neo4j
│   └── main.py                       ring detection API
│
├── simulator/                        Python + Faker
│   └── simulate.py                   transaction generator
│
├── dashboard/                        React + D3.js
│   └── src/
│       ├── pages/
│       │   ├── Dashboard.tsx         overview + charts
│       │   ├── TransactionList.tsx   filterable table
│       │   ├── TransactionDetail.tsx SHAP waterfall + score gauge
│       │   └── FraudRings.tsx        D3 force-directed graph
│       └── components/
│           ├── ScoreGauge.tsx        semicircular fraud gauge
│           ├── DecisionBadge.tsx     allow/flag/block badge
│           └── StatsCard.tsx         metric card
│
└── db/init.sql                       PostgreSQL schema
```
