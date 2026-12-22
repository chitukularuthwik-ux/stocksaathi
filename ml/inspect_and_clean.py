"""
Inspect and clean the StockSaathi SYNTHETIC grocery sales CSV
before training a demand forecasting model.
"""

from pathlib import Path
import pandas as pd

INPUT_CSV = Path("stocksaathi_synthetic_sales_210d.csv")
OUTPUT_CLEAN_CSV = Path("stocksaathi_synthetic_sales_clean.csv")

EXPECTED_COLUMNS = [
    "date",
    "product_id",
    "product_name",
    "category",
    "daily_quantity_sold",
    "selling_price",
    "day_of_week",
    "stock_available",
    "data_source",
]


def main() -> None:
    df = pd.read_csv(INPUT_CSV)

    print("=== 1. BASIC OVERVIEW ===")
    print(f"Shape: {df.shape}")
    print(f"Columns: {list(df.columns)}")
    missing_cols = set(EXPECTED_COLUMNS) - set(df.columns)
    if missing_cols:
        raise ValueError(f"Missing expected columns: {sorted(missing_cols)}")

    print("\nSynthetic data label counts:")
    print(df["data_source"].value_counts(dropna=False).to_string())
    print("\nFirst 5 rows:")
    print(df.head().to_string(index=False))

    # === 2. TYPE CONVERSION ===
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    for col in ["daily_quantity_sold", "selling_price", "stock_available"]:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    for text_col in ["product_id", "product_name", "category", "day_of_week", "data_source"]:
        df[text_col] = df[text_col].astype("string").str.strip()

    print("\n=== 3. MISSING VALUES ===")
    print(df.isna().sum().to_string())
    df = df.dropna(subset=["date", "product_id"]).copy()

    # === 4. DUPLICATES ===
    dup_count = int(df.duplicated(subset=["date", "product_id"]).sum())
    print(f"\n=== 4. DUPLICATES ===\nDuplicate (date, product_id) rows: {dup_count}")
    if dup_count > 0:
        df = df.drop_duplicates(subset=["date", "product_id"], keep="last").copy()

    # === 5. DATE CONTINUITY CHECK ===
    full_range = pd.date_range(df["date"].min(), df["date"].max(), freq="D")
    expected_rows = len(full_range) * df["product_id"].nunique()
    print("\n=== 5. DATE CONTINUITY ===")
    print(f"Unique dates: {df['date'].nunique()} (expected {len(full_range)})")
    print(f"Row count:    {len(df)} (expected {expected_rows})")

    # === 6. RANGE & BUSINESS-RULE CHECKS ===
    bad_qty = int((df["daily_quantity_sold"] < 0).sum())
    bad_price = int((df["selling_price"] <= 0).sum())
    bad_stock = int((df["stock_available"] < 0).sum())
    oversold = int((df["daily_quantity_sold"] > df["stock_available"]).sum())

    print("\n=== 6. VALIDATION CHECKS ===")
    print(f"Negative daily_quantity_sold: {bad_qty}")
    print(f"Non-positive selling_price:   {bad_price}")
    print(f"Negative stock_available:     {bad_stock}")
    print(f"Sold > stock_available:       {oversold}")

    df = df[
        (df["daily_quantity_sold"] >= 0)
        & (df["selling_price"] > 0)
        & (df["stock_available"] >= 0)
        & (df["daily_quantity_sold"] <= df["stock_available"])
    ].copy()

    # Recompute day_of_week from date so labels always match
    df["day_of_week"] = df["date"].dt.day_name()
    df["daily_quantity_sold"] = df["daily_quantity_sold"].round().astype(int)
    df["stock_available"] = df["stock_available"].round().astype(int)
    df["selling_price"] = df["selling_price"].round(2)

    # === 7. ZERO-SALES VS STOCKOUT DIAGNOSTIC ===
    natural_zeros = int(
        ((df["daily_quantity_sold"] == 0) & (df["stock_available"] > 0)).sum()
    )
    stockouts = int((df["stock_available"] == 0).sum())
    print("\n=== 7. ZERO-SALES DIAGNOSTIC ===")
    print(f"In-stock zero-demand days: {natural_zeros}")
    print(f"Stockout days (stock = 0): {stockouts}")

    # Flag stockouts so forecasting models don't mistake them for zero demand
    df["is_stockout"] = df["stock_available"] == 0

    # === 8. PER-PRODUCT OUTLIER CHECK (IQR) ===
    q1 = df.groupby("product_id")["daily_quantity_sold"].transform(lambda s: s.quantile(0.25))
    q3 = df.groupby("product_id")["daily_quantity_sold"].transform(lambda s: s.quantile(0.75))
    upper_fence = q3 + 1.5 * (q3 - q1)
    df["is_demand_spike"] = df["daily_quantity_sold"] > upper_fence
    print("\n=== 8. OUTLIER DIAGNOSTIC (FLAGGED, NOT DELETED) ===")
    print(f"Flagged high-demand spikes: {int(df['is_demand_spike'].sum())}")

    # === 9. SAVE CLEAN DATASET ===
    df = df.sort_values(["date", "product_id"]).reset_index(drop=True)
    df["date"] = df["date"].dt.strftime("%Y-%m-%d")
    df.to_csv(OUTPUT_CLEAN_CSV, index=False)
    print(f"\nSaved cleaned synthetic dataset to: {OUTPUT_CLEAN_CSV.resolve()}")
    print("Reminder: this dataset is SYNTHETIC and does not represent real shop sales.")


if __name__ == "__main__":
    main()
