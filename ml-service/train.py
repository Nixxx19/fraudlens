"""
Training script for the FraudLens XGBoost fraud detection model.

Uses sklearn's make_classification to simulate the Kaggle credit card fraud
dataset distribution (30 features, ~0.17% fraud rate).
"""

import numpy as np
import pandas as pd
from sklearn.datasets import make_classification
from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    roc_auc_score,
)
import xgboost as xgb
import joblib


FEATURE_NAMES = [
    "amount_zscore",
    "velocity_1h",
    "velocity_24h",
    "time_since_last_txn",
    "merchant_risk_score",
    "category_risk_score",
    "device_age_days",
    "account_age_days",
    "distance_from_home",
    "distance_from_last_txn",
    "amount",
    "hour_of_day",
    "day_of_week",
    "is_weekend",
    "is_international",
    "num_txns_1h",
    "num_txns_24h",
    "avg_amount_30d",
    "std_amount_30d",
    "max_amount_30d",
    "num_unique_merchants_24h",
    "num_unique_devices_7d",
    "num_unique_ips_7d",
    "num_failed_txns_1h",
    "ip_risk_score",
    "email_domain_risk",
    "card_present",
    "recurring_merchant",
    "amount_to_avg_ratio",
    "txn_count_deviation",
]


def generate_dataset(n_samples: int = 300_000, fraud_rate: float = 0.0017):
    """Generate a synthetic fraud detection dataset mimicking real distribution."""
    n_fraud = int(n_samples * fraud_rate)
    n_legit = n_samples - n_fraud

    X, y = make_classification(
        n_samples=n_samples,
        n_features=30,
        n_informative=15,
        n_redundant=5,
        n_clusters_per_class=3,
        weights=[1 - fraud_rate, fraud_rate],
        flip_y=0.01,
        random_state=42,
        class_sep=1.5,
    )

    df = pd.DataFrame(X, columns=FEATURE_NAMES)
    df["is_fraud"] = y
    return df


def train_model():
    print("Generating synthetic fraud dataset...")
    df = generate_dataset()

    print(f"Dataset shape: {df.shape}")
    print(f"Fraud rate: {df['is_fraud'].mean():.4%}")

    X = df.drop("is_fraud", axis=1)
    y = df["is_fraud"]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    # Calculate scale_pos_weight for class imbalance
    n_neg = (y_train == 0).sum()
    n_pos = (y_train == 1).sum()
    scale_pos_weight = n_neg / n_pos if n_pos > 0 else 1.0

    print(f"\nTraining XGBoost (scale_pos_weight={scale_pos_weight:.1f})...")

    model = xgb.XGBClassifier(
        n_estimators=200,
        max_depth=6,
        learning_rate=0.1,
        scale_pos_weight=scale_pos_weight,
        eval_metric="aucpr",
        use_label_encoder=False,
        random_state=42,
        subsample=0.8,
        colsample_bytree=0.8,
        min_child_weight=5,
    )

    model.fit(
        X_train,
        y_train,
        eval_set=[(X_test, y_test)],
        verbose=False,
    )

    # Evaluate
    y_pred = model.predict(X_test)
    y_proba = model.predict_proba(X_test)[:, 1]

    accuracy = accuracy_score(y_test, y_pred)
    precision = precision_score(y_test, y_pred, zero_division=0)
    recall = recall_score(y_test, y_pred, zero_division=0)
    f1 = f1_score(y_test, y_pred, zero_division=0)
    auc_roc = roc_auc_score(y_test, y_proba)

    print("\n--- Model Evaluation ---")
    print(f"Accuracy:  {accuracy:.4f}")
    print(f"Precision: {precision:.4f}")
    print(f"Recall:    {recall:.4f}")
    print(f"F1 Score:  {f1:.4f}")
    print(f"AUC-ROC:   {auc_roc:.4f}")

    # Save model and feature names
    model_data = {
        "model": model,
        "feature_names": FEATURE_NAMES,
    }
    joblib.dump(model_data, "model.joblib")
    print("\nModel saved to model.joblib")


if __name__ == "__main__":
    train_model()
