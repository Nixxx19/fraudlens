"""
FraudLens Transaction Simulator

Generates realistic transaction data and sends it to the scoring API.
95% normal transactions, 5% fraudulent.
"""

import argparse
import random
import sys
import time
import uuid
from datetime import datetime, timedelta

import requests
from faker import Faker

fake = Faker()

# ANSI color codes
GREEN = "\033[92m"
RED = "\033[91m"
YELLOW = "\033[93m"
CYAN = "\033[96m"
RESET = "\033[0m"
BOLD = "\033[1m"

SCORING_URL = "http://localhost:3001/api/score"

# Pools for consistent user behavior
USER_POOL = [f"user_{i:04d}" for i in range(50)]
DEVICE_POOL = [str(uuid.uuid4()) for _ in range(30)]
MERCHANT_CATEGORIES = [
    "grocery",
    "restaurant",
    "gas_station",
    "online_retail",
    "electronics",
    "clothing",
    "travel",
    "entertainment",
    "healthcare",
    "utilities",
]
LOCATIONS = [
    "New York, NY",
    "Los Angeles, CA",
    "Chicago, IL",
    "Houston, TX",
    "Phoenix, AZ",
    "San Francisco, CA",
    "Seattle, WA",
    "Miami, FL",
    "Boston, MA",
    "Denver, CO",
]


def generate_normal_transaction() -> dict:
    """Generate a normal-looking transaction."""
    user_id = random.choice(USER_POOL)
    device_id = random.choice(DEVICE_POOL[:15])  # Normal users use common devices
    location = random.choice(LOCATIONS[:5])  # Consistent locations

    # Normal hours: 8am - 10pm
    hour = random.randint(8, 22)
    day_of_week = random.randint(0, 6)

    # Small to moderate amounts
    amount = round(random.lognormvariate(3.0, 1.0), 2)
    amount = min(amount, 500.0)

    return {
        "transaction_id": str(uuid.uuid4()),
        "user_id": user_id,
        "amount": amount,
        "merchant": fake.company(),
        "category": random.choice(MERCHANT_CATEGORIES[:6]),
        "location": location,
        "ip_address": fake.ipv4_private(),
        "device_id": device_id,
        "timestamp": datetime.now().isoformat(),
        "features": {
            "amount_zscore": round(random.gauss(0, 0.5), 4),
            "velocity_1h": round(random.uniform(0, 2), 4),
            "velocity_24h": round(random.uniform(1, 5), 4),
            "time_since_last_txn": round(random.uniform(1800, 86400), 4),
            "merchant_risk_score": round(random.uniform(0, 0.2), 4),
            "category_risk_score": round(random.uniform(0, 0.15), 4),
            "device_age_days": round(random.uniform(30, 365), 4),
            "account_age_days": round(random.uniform(180, 1800), 4),
            "distance_from_home": round(random.uniform(0, 20), 4),
            "distance_from_last_txn": round(random.uniform(0, 10), 4),
            "amount": amount,
            "hour_of_day": float(hour),
            "day_of_week": float(day_of_week),
            "is_weekend": float(day_of_week >= 5),
            "is_international": 0.0,
            "num_txns_1h": float(random.randint(0, 2)),
            "num_txns_24h": float(random.randint(1, 5)),
            "avg_amount_30d": round(random.uniform(20, 80), 4),
            "std_amount_30d": round(random.uniform(10, 30), 4),
            "max_amount_30d": round(random.uniform(100, 300), 4),
            "num_unique_merchants_24h": float(random.randint(1, 3)),
            "num_unique_devices_7d": 1.0,
            "num_unique_ips_7d": float(random.randint(1, 2)),
            "num_failed_txns_1h": 0.0,
            "ip_risk_score": round(random.uniform(0, 0.1), 4),
            "email_domain_risk": round(random.uniform(0, 0.05), 4),
            "card_present": float(random.choice([0, 1])),
            "recurring_merchant": float(random.choice([0, 1])),
            "amount_to_avg_ratio": round(random.uniform(0.5, 1.5), 4),
            "txn_count_deviation": round(random.gauss(0, 0.5), 4),
        },
    }


def generate_fraud_transaction() -> dict:
    """Generate a suspicious/fraudulent transaction."""
    user_id = random.choice(USER_POOL)
    # Fraudsters use new or shared devices
    device_id = str(uuid.uuid4())
    # Unusual location
    location = random.choice(LOCATIONS[5:]) if random.random() > 0.3 else fake.city()

    # Odd hours: midnight - 5am
    hour = random.randint(0, 5)
    day_of_week = random.randint(0, 6)

    # Large amounts
    amount = round(random.uniform(500, 10000), 2)

    return {
        "transaction_id": str(uuid.uuid4()),
        "user_id": user_id,
        "amount": amount,
        "merchant": fake.company(),
        "category": random.choice(["electronics", "travel", "online_retail"]),
        "location": location,
        "ip_address": fake.ipv4_public(),
        "device_id": device_id,
        "timestamp": datetime.now().isoformat(),
        "features": {
            "amount_zscore": round(random.uniform(2, 5), 4),
            "velocity_1h": round(random.uniform(5, 15), 4),
            "velocity_24h": round(random.uniform(10, 30), 4),
            "time_since_last_txn": round(random.uniform(10, 300), 4),
            "merchant_risk_score": round(random.uniform(0.5, 1.0), 4),
            "category_risk_score": round(random.uniform(0.4, 0.9), 4),
            "device_age_days": round(random.uniform(0, 2), 4),
            "account_age_days": round(random.uniform(1, 30), 4),
            "distance_from_home": round(random.uniform(200, 5000), 4),
            "distance_from_last_txn": round(random.uniform(100, 3000), 4),
            "amount": amount,
            "hour_of_day": float(hour),
            "day_of_week": float(day_of_week),
            "is_weekend": float(day_of_week >= 5),
            "is_international": float(random.choice([0, 1])),
            "num_txns_1h": float(random.randint(5, 15)),
            "num_txns_24h": float(random.randint(15, 40)),
            "avg_amount_30d": round(random.uniform(20, 80), 4),
            "std_amount_30d": round(random.uniform(10, 30), 4),
            "max_amount_30d": round(random.uniform(100, 300), 4),
            "num_unique_merchants_24h": float(random.randint(5, 10)),
            "num_unique_devices_7d": float(random.randint(3, 6)),
            "num_unique_ips_7d": float(random.randint(4, 8)),
            "num_failed_txns_1h": float(random.randint(2, 5)),
            "ip_risk_score": round(random.uniform(0.5, 1.0), 4),
            "email_domain_risk": round(random.uniform(0.3, 0.8), 4),
            "card_present": 0.0,
            "recurring_merchant": 0.0,
            "amount_to_avg_ratio": round(random.uniform(5, 20), 4),
            "txn_count_deviation": round(random.uniform(2, 5), 4),
        },
    }


def send_transaction(txn: dict) -> dict | None:
    """Send a transaction to the scoring API."""
    try:
        response = requests.post(SCORING_URL, json=txn, timeout=10)
        response.raise_for_status()
        return response.json()
    except requests.exceptions.ConnectionError:
        return {"error": "Connection refused - is the API running?"}
    except requests.exceptions.Timeout:
        return {"error": "Request timed out"}
    except Exception as e:
        return {"error": str(e)}


def print_result(index: int, txn: dict, result: dict | None):
    """Print transaction result with color coding."""
    txn_id = txn["transaction_id"][:8]
    user = txn["user_id"]
    amount = txn["amount"]

    if result and "error" in result:
        print(
            f"  {RED}[{index:3d}] ERROR{RESET} "
            f"txn={txn_id} user={user} ${amount:>10.2f} "
            f"- {result['error']}"
        )
        return

    if result is None:
        print(f"  {RED}[{index:3d}] ERROR{RESET} txn={txn_id} - No response")
        return

    decision = result.get("decision", "unknown")
    score = result.get("fraud_score", result.get("score", 0))

    if decision == "allow":
        color = GREEN
        icon = "ALLOW"
    elif decision == "block":
        color = RED
        icon = "BLOCK"
    elif decision == "flag":
        color = YELLOW
        icon = " FLAG"
    else:
        color = CYAN
        icon = decision.upper()[:5].rjust(5)

    print(
        f"  {color}{BOLD}[{index:3d}] {icon}{RESET} "
        f"txn={txn_id} user={user} "
        f"${amount:>10.2f} "
        f"score={score:.4f} "
        f"merchant={txn['merchant'][:20]}"
    )


def main():
    parser = argparse.ArgumentParser(description="FraudLens Transaction Simulator")
    parser.add_argument(
        "--count", type=int, default=100, help="Number of transactions to simulate"
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=0.1,
        help="Delay between transactions in seconds",
    )
    parser.add_argument(
        "--fraud-rate",
        type=float,
        default=0.05,
        help="Fraction of transactions that are fraudulent (default: 0.05)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Generate transactions without sending them",
    )
    args = parser.parse_args()

    print(f"\n{BOLD}{'=' * 70}")
    print(f"  FraudLens Transaction Simulator")
    print(f"  Generating {args.count} transactions ({args.fraud_rate:.0%} fraud rate)")
    print(f"  Target: {SCORING_URL}")
    print(f"{'=' * 70}{RESET}\n")

    stats = {"total": 0, "allow": 0, "flag": 0, "block": 0, "error": 0}

    for i in range(1, args.count + 1):
        # Determine if this transaction should be fraudulent
        is_fraud = random.random() < args.fraud_rate

        if is_fraud:
            txn = generate_fraud_transaction()
        else:
            txn = generate_normal_transaction()

        stats["total"] += 1

        if args.dry_run:
            label = f"{RED}FRAUD{RESET}" if is_fraud else f"{GREEN}LEGIT{RESET}"
            print(
                f"  [{i:3d}] {label} user={txn['user_id']} "
                f"${txn['amount']:>10.2f} {txn['category']}"
            )
        else:
            result = send_transaction(txn)
            print_result(i, txn, result)

            if result and "error" not in result:
                decision = result.get("decision", "unknown")
                if decision in stats:
                    stats[decision] += 1
            else:
                stats["error"] += 1

        if args.delay > 0 and i < args.count:
            time.sleep(args.delay)

    # Print summary
    print(f"\n{BOLD}{'=' * 70}")
    print(f"  Simulation Complete")
    print(f"{'=' * 70}{RESET}")
    print(f"  Total:   {stats['total']}")
    if not args.dry_run:
        print(f"  {GREEN}Allow:{RESET}   {stats['allow']}")
        print(f"  {YELLOW}Flag:{RESET}    {stats['flag']}")
        print(f"  {RED}Block:{RESET}   {stats['block']}")
        if stats["error"] > 0:
            print(f"  {RED}Errors:{RESET}  {stats['error']}")
    print()


if __name__ == "__main__":
    main()
