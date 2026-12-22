"""
Run StockSaathi Smart Reorder Recommendations on the SYNTHETIC dataset
and the saved 7-day Random Forest forecast CSV.
"""

from dataclasses import asdict
from pathlib import Path
import pandas as pd

from reorder_recommender import ReorderInput, recommend_reorder

SALES_CSV = Path("stocksaathi_synthetic_sales_clean.csv")
FORECAST_CSV = Path("latest_7d_forecast_synthetic.csv")
OUTPUT_CSV = Path("reorder_recommendations_synthetic.csv")

LEAD_TIME_BY_PRODUCT = {
    "P001": 1,
    "P002": 1,
    "P003": 3,
    "P004": 3,
    "P005": 2,
    "P006": 3,
    "P007": 2,
    "P008": 2,
    "P009": 4,
    "P010": 3,
}

SAMPLE_ON_ORDER = {
    "P005": 30.0,
}


def main() -> None:
    sales = pd.read_csv(SALES_CSV)
    sales["date"] = pd.to_datetime(sales["date"], errors="coerce")
    forecasts = pd.read_csv(FORECAST_CSV)
    forecast_map = dict(zip(forecasts["product_id"], forecasts["predicted_7d_qty"]))

    latest_date = sales["date"].max()
    results = []

    for product_id, group in sales.groupby("product_id", sort=True):
        group = group.sort_values("date")
        latest_row = group.loc[group["date"] == latest_date].iloc[0]

        closing_stock = max(
            float(latest_row["stock_available"]) - float(latest_row["daily_quantity_sold"]),
            0.0,
        )

        uncensored = group.loc[~group["is_stockout"].astype(bool)]
        recent_sales = uncensored["daily_quantity_sold"].tail(28).astype(float).tolist()

        rec = recommend_reorder(
            ReorderInput(
                product_id=str(product_id),
                product_name=str(latest_row["product_name"]),
                unit="pack",
                on_hand_stock=closing_stock,
                on_order_qty=SAMPLE_ON_ORDER.get(str(product_id), 0.0),
                lead_time_days=LEAD_TIME_BY_PRODUCT.get(str(product_id), 2),
                forecast_7d_qty=forecast_map.get(str(product_id)),
                history_days=len(uncensored),
                recent_daily_sales=recent_sales,
                cover_days=7,
            )
        )
        results.append(asdict(rec))

    out_df = pd.DataFrame(results)
    out_df.to_csv(OUTPUT_CSV, index=False)

    print("=" * 80)
    print("STOCKSAATHI SMART REORDER RECOMMENDATIONS (SYNTHETIC DATA DEMO)")
    print("=" * 80)
    print(
        out_df[
            [
                "product_id",
                "product_name",
                "status",
                "avg_daily_demand",
                "lead_time_days",
                "safety_stock",
                "reorder_point",
                "inventory_position",
                "recommended_qty",
            ]
        ].to_string(index=False)
    )
    print("\n--- SAMPLE SHOPKEEPER EXPLANATIONS ---")
    for row in results:
        print(f"[{row['product_id']} · {row['status']}] {row['explanation']}")

    print(f"\nSaved recommendations to: {OUTPUT_CSV.resolve()}")
    print("Reminder: Based on SYNTHETIC data only — not real shop orders.")


if __name__ == "__main__":
    main()
