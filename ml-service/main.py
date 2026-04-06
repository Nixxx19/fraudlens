"""
FraudLens ML Service - FastAPI server for fraud prediction with SHAP explanations.
"""

from contextlib import asynccontextmanager
from typing import Any

import joblib
import numpy as np
import shap
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel


model_data: dict[str, Any] = {}
explainer: shap.TreeExplainer | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load model and create SHAP explainer on startup."""
    global model_data, explainer

    try:
        model_data = joblib.load("model.joblib")
        explainer = shap.TreeExplainer(model_data["model"])
        print(f"Model loaded. Features: {len(model_data['feature_names'])}")
    except FileNotFoundError:
        print("WARNING: model.joblib not found. Run train.py first.")
        raise RuntimeError("Model file not found. Run train.py first.")

    yield

    model_data.clear()
    explainer = None


app = FastAPI(title="FraudLens ML Service", version="1.0.0", lifespan=lifespan)


class PredictRequest(BaseModel):
    features: dict[str, float]


class PredictResponse(BaseModel):
    score: float
    is_fraud: bool
    shap_values: dict[str, float]
    top_factors: list[str]


@app.post("/predict", response_model=PredictResponse)
async def predict(request: PredictRequest):
    """Run fraud prediction with SHAP explanations."""
    if not model_data or explainer is None:
        raise HTTPException(status_code=503, detail="Model not loaded")

    feature_names = model_data["feature_names"]
    model = model_data["model"]

    # Build feature array in the correct order, defaulting missing features to 0
    feature_array = np.array(
        [[request.features.get(name, 0.0) for name in feature_names]]
    )

    # Get prediction probability
    proba = model.predict_proba(feature_array)[0]
    fraud_score = float(proba[1])
    is_fraud = fraud_score >= 0.5

    # Compute SHAP values
    shap_vals = explainer.shap_values(feature_array)

    # shap_values returns array for binary classification
    # Use class 1 (fraud) SHAP values
    if isinstance(shap_vals, list):
        sv = shap_vals[1][0]
    else:
        sv = shap_vals[0]

    # Build SHAP values dict
    shap_dict = {
        name: round(float(val), 4) for name, val in zip(feature_names, sv)
    }

    # Get top contributing factors sorted by absolute SHAP value
    sorted_factors = sorted(
        zip(feature_names, sv), key=lambda x: abs(x[1]), reverse=True
    )
    top_factors = [
        f"{name}: {'+' if val >= 0 else ''}{val:.4f}"
        for name, val in sorted_factors[:5]
    ]

    return PredictResponse(
        score=round(fraud_score, 4),
        is_fraud=is_fraud,
        shap_values=shap_dict,
        top_factors=top_factors,
    )


@app.get("/health")
async def health():
    """Health check endpoint."""
    model_loaded = bool(model_data) and explainer is not None
    return {
        "status": "healthy" if model_loaded else "degraded",
        "model_loaded": model_loaded,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=5000)
