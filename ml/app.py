from __future__ import annotations

from contextlib import asynccontextmanager
from dataclasses import asdict, is_dataclass
from datetime import date
import logging
import math
import hmac
import os
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from reorder_recommender import ReorderInput, recommend_reorder
from train_and_predict_rf import MIN_SCALE, build_features, scale_features, unscale_predictions

logger = logging.getLogger("stocksaathi.ml_api")
logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO"),
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)

MODEL_PATH = Path(os.getenv("MODEL_PATH", "models/stocksaathi_rf_7d.joblib"))
MIN_HISTORY_DAYS = int(os.getenv("MIN_HISTORY_DAYS", "15"))
DEFAULT_HORIZON_DAYS = 7

SYNTHETIC_DISCLAIMER = (
    "Predictions use a model trained on synthetic demonstration data, not real shop sales. "
    "Retrain on verified store history before relying on forecasts for purchasing decisions."
)


class ModelState:
    def __init__(self) -> None:
        self.model: Any = None
        self.feature_columns: list[str] = []
        self.horizon_days: int = DEFAULT_HORIZON_DAYS
        self.min_scale: float = MIN_SCALE
        self.target_scaling: str | None = None
        self.trained_on: str = "synthetic_data_only"
        self.train_range: list[str] | None = None
        self.test_range: list[str] | None = None
        self.metrics: dict[str, Any] = {}
        self.loaded: bool = False
        self.load_error: str | None = None

    def load(self, path: Path) -> None:
        if not path.exists():
            self.loaded = False
            self.load_error = f"Model file not found at '{path}'."
            logger.error(self.load_error)
            return

        try:
            artifact = joblib.load(path)
            if isinstance(artifact, dict) and "model" in artifact:
                self.model = artifact["model"]
                raw_cols = (
                    artifact.get("feature_columns")
                    or artifact.get("feature_cols")
                    or getattr(self.model, "feature_names_in_", None)
                    or []
                )
                self.feature_columns = list(raw_cols)
                self.horizon_days = int(artifact.get("horizon_days", DEFAULT_HORIZON_DAYS))
                self.min_scale = float(artifact.get("min_scale", MIN_SCALE))
                self.target_scaling = artifact.get("target_scaling")
                self.trained_on = str(
                    artifact.get("trained_on") or artifact.get("data_source") or "synthetic_data_only"
                )
                train_range = artifact.get("train_range")
                test_range = artifact.get("test_range")
                self.train_range = list(train_range) if train_range else None
                self.test_range = list(test_range) if test_range else None
                self.metrics = dict(artifact.get("metrics") or {})
            else:
                self.model = artifact
                raw_cols = getattr(self.model, "feature_names_in_", None)
                self.feature_columns = list(raw_cols) if raw_cols is not None else []
                self.horizon_days = DEFAULT_HORIZON_DAYS
                self.trained_on = "synthetic_data_only"

            if not hasattr(self.model, "predict"):
                raise ValueError("Loaded artifact does not expose a predict() method.")

            if not self.feature_columns:
                raise ValueError("Model artifact is missing 'feature_columns'.")

            self.loaded = True
            self.load_error = None
            logger.info(
                "Loaded model from %s (features=%d, horizon_days=%d, trained_on=%s)",
                path,
                len(self.feature_columns),
                self.horizon_days,
                self.trained_on,
            )
        except Exception as exc:
            self.model = None
            self.loaded = False
            self.load_error = f"Failed to load model: {type(exc).__name__}: {exc}"
            logger.exception("Failed to load model from %s", path)


model_state = ModelState()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    model_state.load(MODEL_PATH)
    yield


app = FastAPI(
    title="StockSaathi ML Service",
    description=(
        "Standalone FastAPI service for 7-day grocery demand forecasting "
        "and smart reorder recommendations."
    ),
    version="1.0.0",
    lifespan=lifespan,
)


def _error_response(status_code: int, message: str, errors: Any = None) -> JSONResponse:
    payload: dict[str, Any] = {
        "status": "error",
        "message": message,
    }
    if errors is not None:
        payload["errors"] = jsonable_encoder(errors)
    return JSONResponse(status_code=status_code, content=payload)



ML_API_KEY = os.getenv("ML_API_KEY", "").strip()


@app.middleware("http")
async def verify_ml_api_key(request: Request, call_next):
    if ML_API_KEY and request.url.path not in ("/health", "/docs", "/openapi.json"):
        provided = request.headers.get("X-ML-API-Key", "")
        if not hmac.compare_digest(provided, ML_API_KEY):
            return _error_response(401, "Unauthorized ML service request.")
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    return _error_response(
        status_code=422,
        message="Invalid request payload.",
        errors=exc.errors(),
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    return _error_response(
        status_code=exc.status_code,
        message=str(exc.detail),
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error in FastAPI service: %s", exc)
    return _error_response(
        status_code=500,
        message="Internal server error while processing the request.",
    )


class SalesRecord(BaseModel):
    model_config = ConfigDict(extra="ignore")

    date: date
    product_id: str = Field(min_length=1, max_length=64)
    product_name: str = Field(default="", max_length=200)
    category: str = Field(default="", max_length=120)
    daily_quantity_sold: float = Field(ge=0)
    selling_price: float = Field(default=0.0, ge=0)
    stock_available: float = Field(ge=0)
    is_stockout: bool | None = None
    is_demand_spike: bool = False
    data_source: str = Field(default="unknown", max_length=64)

    @field_validator("product_id", "product_name", "category", "data_source")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("daily_quantity_sold", "selling_price", "stock_available")
    @classmethod
    def must_be_finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Value must be a finite number.")
        return value

    @model_validator(mode="after")
    def validate_stock_consistency(self) -> "SalesRecord":
        if self.daily_quantity_sold > self.stock_available + 1e-9:
            raise ValueError("daily_quantity_sold cannot exceed stock_available.")
        if self.is_stockout is None:
            self.is_stockout = self.daily_quantity_sold == 0 and self.stock_available == 0
        return self


class PredictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    records: list[SalesRecord] = Field(min_length=1, max_length=50000)
    product_ids: list[str] | None = None

    @field_validator("product_ids")
    @classmethod
    def clean_product_ids(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        cleaned = [pid.strip() for pid in value if pid.strip()]
        return cleaned or None


class ReorderItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: str = Field(min_length=1, max_length=64)
    product_name: str = Field(min_length=1, max_length=200)
    unit: str = Field(default="pcs", min_length=1, max_length=32)
    on_hand_stock: float = Field(default=0.0, ge=0)
    expired_stock_qty: float = Field(default=0.0, ge=0)
    on_order_qty: float = Field(default=0.0, ge=0)
    lead_time_days: int = Field(default=2, ge=0)
    forecast_7d_qty: float | None = Field(default=None, ge=0)
    history_days: int = Field(default=0, ge=0)
    recent_daily_sales: list[float] = Field(default_factory=list)
    product_reorder_level: float = Field(default=0.0, ge=0)
    service_z: float = Field(default=1.65, ge=0)
    cover_days: int = Field(default=7, gt=0)
    min_order_qty: float = Field(default=0.0, ge=0)
    order_multiple: float = Field(default=0.0, ge=0)

    @field_validator("product_id", "product_name", "unit")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator(
        "on_hand_stock",
        "expired_stock_qty",
        "on_order_qty",
        "product_reorder_level",
        "service_z",
        "min_order_qty",
        "order_multiple",
    )
    @classmethod
    def must_be_finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Value must be a finite number.")
        return value

    @field_validator("forecast_7d_qty")
    @classmethod
    def optional_finite(cls, value: float | None) -> float | None:
        if value is not None and not math.isfinite(value):
            raise ValueError("Value must be a finite number.")
        return value

    @field_validator("recent_daily_sales")
    @classmethod
    def validate_recent_sales(cls, values: list[float]) -> list[float]:
        for v in values:
            if not math.isfinite(v) or v < 0:
                raise ValueError("recent_daily_sales entries must be finite and >= 0.")
        return values


class ReorderBatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[ReorderItemRequest] = Field(min_length=1, max_length=500)


@app.get("/health")
def health_check() -> dict[str, Any]:
    response: dict[str, Any] = {
        "status": "ok" if model_state.loaded else "degraded",
        "service": "stocksaathi-ml-service",
        "model_loaded": model_state.loaded,
        "model_path": str(MODEL_PATH),
        "feature_count": len(model_state.feature_columns),
        "horizon_days": model_state.horizon_days,
        "trained_on": model_state.trained_on,
    }
    if model_state.train_range:
        response["train_range"] = model_state.train_range
    if model_state.test_range:
        response["test_range"] = model_state.test_range
    if model_state.metrics:
        response["metrics"] = model_state.metrics
    if model_state.load_error:
        response["error"] = model_state.load_error
    return response


@app.post("/predict")
def predict_demand(payload: PredictRequest) -> dict[str, Any]:
    if not model_state.loaded or model_state.model is None:
        raise HTTPException(
            status_code=503,
            detail=model_state.load_error or "Forecasting model is not loaded.",
        )

    rows = [record.model_dump() for record in payload.records]
    raw_df = pd.DataFrame(rows)
    raw_df["date"] = pd.to_datetime(raw_df["date"])
    raw_df["day_of_week"] = raw_df["date"].dt.day_of_week
    raw_df["revenue"] = raw_df["daily_quantity_sold"] * raw_df["selling_price"]

    dup_count = int(raw_df.duplicated(subset=["date", "product_id"]).sum())
    if dup_count > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Found {dup_count} duplicate (date, product_id) record(s).",
        )

    raw_df = raw_df.sort_values(["product_id", "date"]).reset_index(drop=True)

    available_ids = sorted(raw_df["product_id"].unique().tolist())
    if payload.product_ids is not None:
        requested_ids = sorted(set(payload.product_ids))
    else:
        requested_ids = available_ids

    eligible_ids: list[str] = []
    skipped_products: list[dict[str, Any]] = []
    counts_by_product = raw_df.groupby("product_id")["date"].count().to_dict()
    in_stock_counts = (
        raw_df[~raw_df["is_stockout"].astype(bool)]
        .groupby("product_id")["date"]
        .count()
        .to_dict()
    )

    for pid in requested_ids:
        history_days = int(counts_by_product.get(pid, 0))
        in_stock_days = int(in_stock_counts.get(pid, 0))
        if history_days < MIN_HISTORY_DAYS:
            skipped_products.append(
                {
                    "product_id": pid,
                    "history_days": history_days,
                    "in_stock_days": in_stock_days,
                    "reason": f"Requires at least {MIN_HISTORY_DAYS} daily records.",
                }
            )
        elif in_stock_days == 0:
            skipped_products.append(
                {
                    "product_id": pid,
                    "history_days": history_days,
                    "in_stock_days": 0,
                    "reason": "Too few in-stock days to build forecast features.",
                }
            )
        else:
            eligible_ids.append(pid)

    if not eligible_ids:
        return {
            "status": "ok",
            "horizon_days": model_state.horizon_days,
            "trained_on": model_state.trained_on,
            "prediction_count": 0,
            "predictions": [],
            "skipped_products": skipped_products,
            "disclaimer": SYNTHETIC_DISCLAIMER,
        }

    filtered_df = raw_df[raw_df["product_id"].isin(eligible_ids)].copy()

    try:
        feature_df = build_features(filtered_df, include_targets=False)
    except Exception as exc:
        logger.exception("Feature engineering failed: %s", exc)
        raise HTTPException(
            status_code=400,
            detail=f"Unable to build model features from input records: {type(exc).__name__}.",
        ) from exc

    if feature_df.empty:
        for pid in eligible_ids:
            skipped_products.append(
                {
                    "product_id": pid,
                    "history_days": int(counts_by_product.get(pid, 0)),
                    "in_stock_days": int(in_stock_counts.get(pid, 0)),
                    "reason": "Too few in-stock days to build forecast features.",
                }
            )
        return {
            "status": "ok",
            "horizon_days": model_state.horizon_days,
            "trained_on": model_state.trained_on,
            "prediction_count": 0,
            "predictions": [],
            "skipped_products": skipped_products,
            "disclaimer": SYNTHETIC_DISCLAIMER,
        }

    latest_rows = (
        feature_df.sort_values(["product_id", "date"])
        .groupby("product_id", as_index=False)
        .tail(1)
        .reset_index(drop=True)
    )

    present_ids = set(latest_rows["product_id"].astype(str).tolist())
    for pid in eligible_ids:
        if pid not in present_ids:
            skipped_products.append(
                {
                    "product_id": pid,
                    "history_days": int(counts_by_product.get(pid, 0)),
                    "in_stock_days": int(in_stock_counts.get(pid, 0)),
                    "reason": "Too few in-stock days to build forecast features.",
                }
            )

    missing_cols = [col for col in model_state.feature_columns if col not in latest_rows.columns]
    if missing_cols:
        raise HTTPException(
            status_code=500,
            detail=f"Feature pipeline is missing required model columns: {missing_cols}.",
        )

    scaled_latest = scale_features(
        latest_rows,
        min_scale=model_state.min_scale,
        horizon_days=model_state.horizon_days,
        include_target=False,
    )
    X_pred_all = scaled_latest[model_state.feature_columns].replace([np.inf, -np.inf], np.nan)
    invalid_mask = X_pred_all.isna().any(axis=1)
    if invalid_mask.any():
        for _, bad_row in latest_rows[invalid_mask].iterrows():
            pid = str(bad_row["product_id"])
            skipped_products.append(
                {
                    "product_id": pid,
                    "history_days": int(counts_by_product.get(pid, 0)),
                    "in_stock_days": int(in_stock_counts.get(pid, 0)),
                    "reason": "Too few in-stock days to build forecast features.",
                }
            )
        latest_rows = latest_rows[~invalid_mask].reset_index(drop=True)
        X_pred = X_pred_all[~invalid_mask].reset_index(drop=True)
    else:
        X_pred = X_pred_all

    if latest_rows.empty:
        return {
            "status": "ok",
            "horizon_days": model_state.horizon_days,
            "trained_on": model_state.trained_on,
            "prediction_count": 0,
            "predictions": [],
            "skipped_products": skipped_products,
            "disclaimer": SYNTHETIC_DISCLAIMER,
        }

    try:
        scaled_preds = model_state.model.predict(X_pred)
        raw_preds = unscale_predictions(
            scaled_preds,
            latest_rows["roll_mean_28"].to_numpy(dtype=float),
            horizon_days=model_state.horizon_days,
            min_scale=model_state.min_scale,
        )
    except Exception as exc:
        logger.exception("Model prediction failed: %s", exc)
        raise HTTPException(
            status_code=500,
            detail=f"Model inference failed: {type(exc).__name__}.",
        ) from exc

    predictions: list[dict[str, Any]] = []
    for idx, row in latest_rows.iterrows():
        pred_total = max(0.0, float(raw_preds[idx]))
        pid = str(row["product_id"])
        as_of = pd.to_datetime(row["date"]).date().isoformat()
        predictions.append(
            {
                "product_id": pid,
                "product_name": str(row.get("product_name", "")),
                "as_of_date": as_of,
                "history_days": int(counts_by_product.get(pid, 0)),
                "predicted_7d_qty": round(pred_total, 2),
                "predicted_avg_daily_qty": round(pred_total / model_state.horizon_days, 2),
                "trained_on": model_state.trained_on,
            }
        )

    return {
        "status": "ok",
        "horizon_days": model_state.horizon_days,
        "trained_on": model_state.trained_on,
        "prediction_count": len(predictions),
        "predictions": predictions,
        "skipped_products": skipped_products,
        "disclaimer": SYNTHETIC_DISCLAIMER,
    }


@app.post("/recommend-reorder")
def recommend_reorder_endpoint(payload: ReorderBatchRequest) -> dict[str, Any]:
    recommendations: list[dict[str, Any]] = []
    summary: dict[str, int] = {}

    for item in payload.items:
        data = item.model_dump()
        data["recent_daily_sales"] = tuple(data["recent_daily_sales"])
        try:
            reorder_input = ReorderInput(**data)
            result = recommend_reorder(reorder_input)
        except ValueError as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid reorder input for '{item.product_id}': {exc}",
            ) from exc
        except Exception as exc:
            logger.exception("Reorder recommendation failed for %s: %s", item.product_id, exc)
            raise HTTPException(
                status_code=500,
                detail=f"Reorder calculation failed for '{item.product_id}': {type(exc).__name__}.",
            ) from exc

        result_dict = asdict(result) if is_dataclass(result) else dict(result)
        recommendations.append(result_dict)

        status_key = str(
            result_dict.get("action")
            or result_dict.get("status")
            or result_dict.get("recommendation")
            or "unknown"
        )
        summary[status_key] = summary.get(status_key, 0) + 1

    return {
        "status": "ok",
        "count": len(recommendations),
        "summary": summary,
        "recommendations": recommendations,
    }
