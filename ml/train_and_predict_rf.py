"""
StockSaathi Phase 4: Scale-Invariant 7-Day Product Demand Forecasting
  1. Moving-average baseline (7-day rolling daily avg x 7)
  2. Random Forest Regression model (scikit-learn) trained on normalized
     volume-independent features and normalized target so unseen shop products
     generalize without relying on product_id or category.

Objective:
  For each product on date t, predict total units likely to be sold
  over the next 7 days: sum(sales[t+1 ... t+7]), by predicting the ratio
  target_next_7d / (max(roll_mean_28, 0.1) * 7) and multiplying back.

Data-leakage safeguards:
  - Every feature uses ONLY observations on or before day t (plus known future calendar dates).
  - Chronological train/test split with a 7-day purge gap so NO training target
    window overlaps the test set.
  - Leave-one-product-out (LOPO) evaluation uses the same date split and purge gap
    while also withholding all training rows from the evaluated product.
  - Rows whose 7-day target includes a stockout day are excluded from training
    and main demand evaluation (reported transparently).

IMPORTANT: Trained on 100% SYNTHETIC data. Do NOT claim real-world accuracy
before retraining and evaluating on real StockSaathi shop sales.
"""

from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from sklearn.pipeline import Pipeline

INPUT_CSV = Path("stocksaathi_synthetic_sales_clean.csv")
MODEL_DIR = Path("models")
MODEL_PATH = MODEL_DIR / "stocksaathi_rf_7d.joblib"
PREDICTIONS_CSV = Path("latest_7d_forecast_synthetic.csv")

HORIZON_DAYS = 7
RANDOM_STATE = 42
MIN_SCALE = 0.1

SCALED_FEATURES = [
    "sales_t",
    "lag_1",
    "lag_2",
    "lag_3",
    "lag_7",
    "lag_14",
    "roll_mean_7",
    "roll_mean_14",
    "roll_std_7",
    "roll_std_14",
    "trend_7_vs_28",
    "slope_14d",
]

NUMERIC_FEATURES = [
    "sales_t",
    "lag_1",
    "lag_2",
    "lag_3",
    "lag_7",
    "lag_14",
    "roll_mean_7",
    "roll_mean_14",
    "roll_std_7",
    "roll_std_14",
    "zero_ratio_14",
    "stockout_count_7",
    "trend_7_vs_28",
    "ratio_7_vs_28",
    "slope_14d",
    "day_of_week_num",
    "is_weekend",
    "next_7d_early_month_days",
    "price_ratio",
]
FEATURE_COLUMNS = list(NUMERIC_FEATURES)


def count_early_month_days_ahead(dates: pd.Series, horizon: int = HORIZON_DAYS) -> pd.Series:
    """Count how many of the next `horizon` calendar days fall on days 1..5 of a month."""
    values = []
    for dt in dates:
        future_days = [dt + pd.Timedelta(days=offset) for offset in range(1, horizon + 1)]
        values.append(sum(1 for d in future_days if d.day <= 5))
    return pd.Series(values, index=dates.index, dtype=int)


def rolling_slope(series: pd.Series, window: int = 14) -> pd.Series:
    """Ordinary least-squares linear slope over the last `window` days ending at t."""
    x = np.arange(window, dtype=float)
    x_centered = x - x.mean()
    denom = float((x_centered ** 2).sum())

    def _slope(arr: np.ndarray) -> float:
        if np.isnan(arr).any():
            return np.nan
        y_centered = arr - arr.mean()
        return float((x_centered * y_centered).sum() / denom)

    return series.rolling(window=window, min_periods=window).apply(_slope, raw=True)


def scale_features(
    feature_df: pd.DataFrame,
    min_scale: float = MIN_SCALE,
    horizon_days: int = HORIZON_DAYS,
    include_target: bool = False,
) -> pd.DataFrame:
    """
    Shared scaling helper used by both training and ml/app.py inference.
    Divides volume-dependent features by max(roll_mean_28, min_scale), keeping
    NaN roll_mean_28 values as NaN so products with too few in-stock days are
    skipped cleanly. When include_target=True, also computes target_scaled =
    target_next_7d / (max(roll_mean_28, min_scale) * horizon_days).
    """
    df = feature_df.copy()
    scale = pd.to_numeric(df["roll_mean_28"], errors="coerce").clip(lower=min_scale)
    for col in SCALED_FEATURES:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce") / scale
    if include_target and "target_next_7d" in df.columns:
        df["target_scaled"] = (
            pd.to_numeric(df["target_next_7d"], errors="coerce")
            / (scale * horizon_days)
        )
    return df


def unscale_predictions(
    scaled_preds: np.ndarray,
    roll_mean_28: np.ndarray,
    horizon_days: int = HORIZON_DAYS,
    min_scale: float = MIN_SCALE,
) -> np.ndarray:
    """Multiply normalized ratio predictions back to 7-day unit totals.
    Returns 0 whenever roll_mean_28 is 0."""
    rm28 = np.asarray(roll_mean_28, dtype=float)
    scale = np.maximum(rm28, min_scale)
    raw_units = np.asarray(scaled_preds, dtype=float) * scale * horizon_days
    return np.where(rm28 <= 0.0, 0.0, np.clip(raw_units, 0.0, None))


def build_features(raw_df: pd.DataFrame, include_targets: bool = True) -> pd.DataFrame:
    """
    Build strictly backward-looking features per product.
    When include_targets=True, also compute the next-7-day sum target (t+1..t+7)
    and whether any day in that future window had a stockout.
    """
    df = raw_df.copy()
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df["daily_quantity_sold"] = pd.to_numeric(df["daily_quantity_sold"], errors="coerce")
    df["selling_price"] = pd.to_numeric(df["selling_price"], errors="coerce")
    df["stock_available"] = pd.to_numeric(df["stock_available"], errors="coerce")
    if "is_stockout" not in df.columns:
        df["is_stockout"] = df["stock_available"] == 0
    df["is_stockout"] = df["is_stockout"].astype(bool)

    df = df.sort_values(["product_id", "date"]).reset_index(drop=True)

    df["expanding_max_price"] = df.groupby("product_id")["selling_price"].cummax()
    df["price_ratio"] = np.where(
        df["expanding_max_price"] > 0,
        df["selling_price"] / df["expanding_max_price"],
        1.0,
    )

    df["obs_demand"] = np.where(df["is_stockout"], np.nan, df["daily_quantity_sold"])

    grouped_parts: list[pd.DataFrame] = []
    for _, g in df.groupby("product_id", sort=False):
        g = g.sort_values("date").copy()
        s_raw = g["daily_quantity_sold"].astype(float)
        s_obs = g["obs_demand"].astype(float)

        g["sales_t"] = s_raw
        g["lag_1"] = s_raw.shift(1)
        g["lag_2"] = s_raw.shift(2)
        g["lag_3"] = s_raw.shift(3)
        g["lag_7"] = s_raw.shift(7)
        g["lag_14"] = s_raw.shift(14)

        g["roll_mean_7"] = s_obs.rolling(7, min_periods=3).mean()
        g["roll_mean_14"] = s_obs.rolling(14, min_periods=5).mean()
        g["roll_mean_28"] = s_obs.rolling(28, min_periods=10).mean()
        g["roll_std_7"] = s_obs.rolling(7, min_periods=3).std().fillna(0.0)
        g["roll_std_14"] = s_obs.rolling(14, min_periods=5).std().fillna(0.0)
        g["zero_ratio_14"] = (s_obs == 0).astype(float).rolling(14, min_periods=5).mean()
        g["stockout_count_7"] = g["is_stockout"].astype(float).rolling(7, min_periods=1).sum()

        g["trend_7_vs_28"] = g["roll_mean_7"] - g["roll_mean_28"]
        g["ratio_7_vs_28"] = np.where(
            g["roll_mean_28"] > 0.1,
            g["roll_mean_7"] / g["roll_mean_28"],
            1.0,
        )
        s_for_slope = s_obs.ffill().fillna(0.0)
        g["slope_14d"] = rolling_slope(s_for_slope, window=14)

        g["day_of_week_num"] = g["date"].dt.day_of_week
        g["is_weekend"] = (g["day_of_week_num"] >= 5).astype(int)
        g["next_7d_early_month_days"] = count_early_month_days_ahead(g["date"], HORIZON_DAYS)

        g["baseline_ma7_7d"] = g["roll_mean_7"] * HORIZON_DAYS

        if include_targets:
            future_sales_sum = sum(s_raw.shift(-step) for step in range(1, HORIZON_DAYS + 1))
            future_stockouts = sum(
                g["is_stockout"].astype(int).shift(-step)
                for step in range(1, HORIZON_DAYS + 1)
            )
            g["target_next_7d"] = future_sales_sum
            g["target_has_stockout"] = future_stockouts > 0
            g["target_end_date"] = g["date"] + pd.Timedelta(days=HORIZON_DAYS)

        grouped_parts.append(g)

    result = pd.concat(grouped_parts, ignore_index=True)
    return result.sort_values(["date", "product_id"]).reset_index(drop=True)


def build_pipeline() -> Pipeline:
    model = RandomForestRegressor(
        n_estimators=300,
        max_depth=12,
        min_samples_leaf=4,
        max_features=0.7,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    return Pipeline(steps=[("model", model)])


def evaluate_predictions(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(root_mean_squared_error(y_true, y_pred))
    denom = float(np.sum(np.abs(y_true)))
    wape_pct = float(np.sum(np.abs(y_true - y_pred)) / denom * 100) if denom > 0 else float("nan")
    return {"mae": mae, "rmse": rmse, "wape_pct": wape_pct}


def evaluate_leave_one_product_out(
    train_df: pd.DataFrame,
    test_df: pd.DataFrame,
) -> tuple[dict, pd.DataFrame]:
    actual_parts: list[np.ndarray] = []
    ma_parts: list[np.ndarray] = []
    lopo_parts: list[np.ndarray] = []
    rows: list[dict] = []

    for (pid, pname), fold_test in test_df.groupby(["product_id", "product_name"]):
        fold_train = train_df[train_df["product_id"] != pid]
        if fold_train.empty or fold_test.empty:
            continue
        pipe = build_pipeline()
        pipe.fit(
            fold_train[FEATURE_COLUMNS],
            fold_train["target_scaled"].to_numpy(dtype=float),
        )
        scaled_pred = pipe.predict(fold_test[FEATURE_COLUMNS])
        fold_pred = unscale_predictions(
            scaled_pred,
            fold_test["roll_mean_28"].to_numpy(dtype=float),
            horizon_days=HORIZON_DAYS,
            min_scale=MIN_SCALE,
        )
        fold_actual = fold_test["target_next_7d"].to_numpy(dtype=float)
        fold_ma = fold_test["baseline_ma7_7d"].to_numpy(dtype=float)

        actual_parts.append(fold_actual)
        ma_parts.append(fold_ma)
        lopo_parts.append(fold_pred)

        m_ma = evaluate_predictions(fold_actual, fold_ma)
        m_rf = evaluate_predictions(fold_actual, fold_pred)
        rows.append(
            {
                "product_id": pid,
                "product_name": pname,
                "test_rows": len(fold_test),
                "ma_mae": round(m_ma["mae"], 2),
                "lopo_mae": round(m_rf["mae"], 2),
                "ma_wape_pct": round(m_ma["wape_pct"], 1),
                "lopo_wape_pct": round(m_rf["wape_pct"], 1),
            }
        )

    y_all = np.concatenate(actual_parts)
    ma_all = np.concatenate(ma_parts)
    lopo_all = np.concatenate(lopo_parts)
    summary = {
        "moving_average_7d": evaluate_predictions(y_all, ma_all),
        "random_forest": evaluate_predictions(y_all, lopo_all),
        "product_count": int(len(rows)),
        "test_rows": int(len(y_all)),
    }
    return summary, pd.DataFrame(rows)


def train_and_evaluate(input_csv: Path = INPUT_CSV, model_path: Path = MODEL_PATH) -> dict:
    if not input_csv.exists():
        raise FileNotFoundError(
            f"Missing {input_csv}. Run generate_synthetic_sales.py and inspect_and_clean.py first."
        )

    raw_df = pd.read_csv(input_csv)
    featured = build_features(raw_df, include_targets=True)
    scaled = scale_features(featured, min_scale=MIN_SCALE, horizon_days=HORIZON_DAYS, include_target=True)
    model_df = scaled.dropna(
        subset=FEATURE_COLUMNS + ["roll_mean_28", "target_next_7d", "target_scaled", "baseline_ma7_7d"]
    ).copy()

    all_dates = sorted(model_df["date"].unique())
    if len(all_dates) < 60:
        raise ValueError("Need at least 60 usable dates after lag warm-up to split safely.")

    test_start_date = all_dates[-35]
    train_raw = model_df[model_df["target_end_date"] < test_start_date].copy()
    test_raw = model_df[model_df["date"] >= test_start_date].copy()

    train_stockouts_dropped = int(train_raw["target_has_stockout"].sum())
    test_stockouts_dropped = int(test_raw["target_has_stockout"].sum())
    train_df = train_raw[~train_raw["target_has_stockout"]].copy()
    test_df = test_raw[~test_raw["target_has_stockout"]].copy()

    assert train_df["target_end_date"].max() < test_df["date"].min(), (
        "Data leakage detected: train target overlaps test period!"
    )

    X_train = train_df[FEATURE_COLUMNS]
    y_train_scaled = train_df["target_scaled"].to_numpy(dtype=float)
    X_test = test_df[FEATURE_COLUMNS]
    y_test = test_df["target_next_7d"].to_numpy(dtype=float)
    test_rm28 = test_df["roll_mean_28"].to_numpy(dtype=float)
    baseline_pred = test_df["baseline_ma7_7d"].to_numpy(dtype=float)

    pipeline = build_pipeline()
    pipeline.fit(X_train, y_train_scaled)
    rf_pred = unscale_predictions(
        pipeline.predict(X_test),
        test_rm28,
        horizon_days=HORIZON_DAYS,
        min_scale=MIN_SCALE,
    )

    ma_metrics = evaluate_predictions(y_test, baseline_pred)
    rf_metrics = evaluate_predictions(y_test, rf_pred)
    mae_diff = rf_metrics["mae"] - ma_metrics["mae"]
    rmse_diff = rf_metrics["rmse"] - ma_metrics["rmse"]
    mae_change_pct = (mae_diff / ma_metrics["mae"] * 100) if ma_metrics["mae"] > 0 else 0.0
    rmse_change_pct = (rmse_diff / ma_metrics["rmse"] * 100) if ma_metrics["rmse"] > 0 else 0.0

    lopo_metrics, lopo_df = evaluate_leave_one_product_out(train_df, test_df)
    lopo_ma = lopo_metrics["moving_average_7d"]
    lopo_rf = lopo_metrics["random_forest"]

    print("=" * 72)
    print("STOCKSAATHI 7-DAY DEMAND FORECASTING EVALUATION (SYNTHETIC DATA)")
    print("=" * 72)
    print(
        f"Features:   {len(FEATURE_COLUMNS)} scale-invariant numeric features "
        "(no product_id, category, or roll_mean_28)"
    )
    print(
        f"Train rows: {len(train_df):,} "
        f"(dates {train_df['date'].min().date()} to {train_df['date'].max().date()}, "
        f"targets end <= {train_df['target_end_date'].max().date()}; "
        f"dropped {train_stockouts_dropped} stockout-window rows)"
    )
    print(
        f"Test rows:  {len(test_df):,} "
        f"(dates {test_df['date'].min().date()} to {test_df['date'].max().date()}, "
        f"targets end <= {test_df['target_end_date'].max().date()}; "
        f"dropped {test_stockouts_dropped} stockout-window rows)"
    )
    print(
        f"Purge gap:  {(test_df['date'].min() - train_df['target_end_date'].max()).days} day(s) "
        "between last train target and first test date (zero overlap)"
    )

    print("\n--- OVERALL TEST METRICS (7-day total units sold) ---")
    print(
        f"Moving Average (7d) Baseline -> MAE: {ma_metrics['mae']:.2f} | "
        f"RMSE: {ma_metrics['rmse']:.2f} | WAPE: {ma_metrics['wape_pct']:.1f}%"
    )
    print(
        f"Random Forest Regressor      -> MAE: {rf_metrics['mae']:.2f} | "
        f"RMSE: {rf_metrics['rmse']:.2f} | WAPE: {rf_metrics['wape_pct']:.1f}%"
    )
    print(
        f"Change vs Baseline           -> MAE: {mae_diff:+.2f} ({mae_change_pct:+.1f}%) | "
        f"RMSE: {rmse_diff:+.2f} ({rmse_change_pct:+.1f}%)"
    )

    print("\n--- LEAVE-ONE-PRODUCT-OUT (UNSEEN PRODUCTS, SAME DATE SPLIT & PURGE GAP) ---")
    print(
        f"Moving Average (7d) Baseline -> MAE: {lopo_ma['mae']:.2f} | "
        f"RMSE: {lopo_ma['rmse']:.2f} | WAPE: {lopo_ma['wape_pct']:.1f}%"
    )
    print(
        f"Random Forest (LOPO)         -> MAE: {lopo_rf['mae']:.2f} | "
        f"RMSE: {lopo_rf['rmse']:.2f} | WAPE: {lopo_rf['wape_pct']:.1f}%"
    )
    print(
        f"LOPO Change vs Baseline      -> MAE: {lopo_rf['mae'] - lopo_ma['mae']:+.2f} | "
        f"WAPE: {lopo_rf['wape_pct'] - lopo_ma['wape_pct']:+.1f} pts"
    )
    print("\n--- PER-PRODUCT LEAVE-ONE-PRODUCT-OUT ERROR ---")
    print(lopo_df.to_string(index=False))

    importances = pipeline.named_steps["model"].feature_importances_
    imp_df = (
        pd.DataFrame({"feature": FEATURE_COLUMNS, "importance": importances})
        .sort_values("importance", ascending=False)
        .head(10)
    )
    print("\n--- TOP 10 RANDOM FOREST FEATURES ---")
    print(imp_df.to_string(index=False))

    model_path.parent.mkdir(parents=True, exist_ok=True)
    bundle = {
        "model": pipeline,
        "feature_columns": FEATURE_COLUMNS,
        "scaled_features": SCALED_FEATURES,
        "min_scale": MIN_SCALE,
        "target_scaling": "roll_mean_28",
        "horizon_days": HORIZON_DAYS,
        "trained_on": "synthetic_data_only",
        "train_range": (
            str(train_df["date"].min().date()),
            str(train_df["date"].max().date()),
        ),
        "test_range": (
            str(test_df["date"].min().date()),
            str(test_df["date"].max().date()),
        ),
        "metrics": {
            "moving_average_7d": ma_metrics,
            "random_forest": rf_metrics,
            "leave_one_product_out": lopo_metrics,
        },
    }
    joblib.dump(bundle, model_path)
    print(f"\nSaved trained model bundle to: {model_path.resolve()}")
    return bundle


def predict_next_7_days(
    sales_df: pd.DataFrame,
    model_path: Path = MODEL_PATH,
    as_of_date: str | None = None,
) -> pd.DataFrame:
    if not model_path.exists():
        raise FileNotFoundError(f"Model file not found: {model_path}")

    bundle = joblib.load(model_path)
    pipeline = bundle["model"]
    feature_cols = bundle["feature_columns"]
    horizon = int(bundle["horizon_days"])
    min_scale = float(bundle.get("min_scale", MIN_SCALE))

    featured = build_features(sales_df, include_targets=False)
    scaled = scale_features(featured, min_scale=min_scale, horizon_days=horizon, include_target=False)
    target_date = (
        pd.to_datetime(as_of_date) if as_of_date is not None else scaled["date"].max()
    )
    latest = scaled[scaled["date"] == target_date].copy()
    if latest.empty:
        raise ValueError(f"No rows found for as_of_date={target_date.date()}.")

    missing_features = latest[feature_cols].isna().any(axis=1)
    if missing_features.any():
        skipped = latest.loc[missing_features, "product_id"].tolist()
        print(f"Warning: Skipping products with insufficient history (<14 days): {skipped}")
        latest = latest.loc[~missing_features].copy()
    if latest.empty:
        raise ValueError("No products had enough history (>= 14 days) for prediction.")

    scaled_preds = pipeline.predict(latest[feature_cols])
    preds = unscale_predictions(
        scaled_preds,
        latest["roll_mean_28"].to_numpy(dtype=float),
        horizon_days=horizon,
        min_scale=min_scale,
    )
    start_date = (target_date + pd.Timedelta(days=1)).date()
    end_date = (target_date + pd.Timedelta(days=horizon)).date()

    output = pd.DataFrame(
        {
            "product_id": latest["product_id"].to_numpy(),
            "product_name": latest["product_name"].to_numpy(),
            "as_of_date": str(target_date.date()),
            "forecast_start_date": str(start_date),
            "forecast_end_date": str(end_date),
            "recent_daily_avg_7d": latest["roll_mean_7"].round(2).to_numpy(),
            "baseline_ma7_7d_qty": latest["baseline_ma7_7d"].round(1).to_numpy(),
            "predicted_7d_qty": np.round(preds, 1),
            "data_source": bundle["trained_on"],
        }
    ).sort_values("predicted_7d_qty", ascending=False).reset_index(drop=True)
    return output


def main() -> None:
    train_and_evaluate(INPUT_CSV, MODEL_PATH)
    raw_df = pd.read_csv(INPUT_CSV)
    forecast_df = predict_next_7_days(raw_df, MODEL_PATH)
    forecast_df.to_csv(PREDICTIONS_CSV, index=False)

    print("\n" + "=" * 72)
    print("SAMPLE NEXT-7-DAY FORECAST (FROM LATEST SYNTHETIC DATE)")
    print("=" * 72)
    print(
        forecast_df[
            [
                "product_id",
                "product_name",
                "forecast_start_date",
                "forecast_end_date",
                "baseline_ma7_7d_qty",
                "predicted_7d_qty",
            ]
        ].to_string(index=False)
    )
    print(f"\nSaved sample forecast CSV to: {PREDICTIONS_CSV.resolve()}")
    print("Reminder: Forecasts are from a model trained on SYNTHETIC data only.")


if __name__ == "__main__":
    main()
