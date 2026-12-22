"""
Generate a SYNTHETIC daily grocery retail sales dataset for StockSaathi
demand forecasting experiments.

IMPORTANT: All rows in the generated CSV are 100% SYNTHETIC.
They do NOT represent real shop sales.
"""

from pathlib import Path
import numpy as np
import pandas as pd

SEED = 42
NUM_DAYS = 210  # 30 full weeks (>= 180 days requirement)
END_DATE = "2026-11-30"
OUTPUT_CSV = Path("stocksaathi_synthetic_sales_210d.csv")

# Representative Indian kirana / grocery catalog (prices in INR)
PRODUCTS = [
    {
        "product_id": "P001",
        "product_name": "Full Cream Milk 500ml",
        "category": "Dairy",
        "base_price": 34.00,
        "base_demand": 28.0,
        "zero_prob": 0.02,
        "weekend_boost": 1.25,
        "salary_week_boost": 1.04,
        "restock_qty": 140,
        "reorder_level": 80,
        "lead_time_days": 1,
        "promo_eligible": False,
    },
    {
        "product_id": "P002",
        "product_name": "Curd Pouch 400g",
        "category": "Dairy",
        "base_price": 36.00,
        "base_demand": 14.0,
        "zero_prob": 0.05,
        "weekend_boost": 1.32,
        "salary_week_boost": 1.04,
        "restock_qty": 70,
        "reorder_level": 42,
        "lead_time_days": 1,
        "promo_eligible": False,
    },
    {
        "product_id": "P003",
        "product_name": "Whole Wheat Atta 5kg",
        "category": "Grains & Flour",
        "base_price": 265.00,
        "base_demand": 5.0,
        "zero_prob": 0.10,
        "weekend_boost": 1.35,
        "salary_week_boost": 1.25,
        "restock_qty": 36,
        "reorder_level": 24,
        "lead_time_days": 3,
        "promo_eligible": True,
    },
    {
        "product_id": "P004",
        "product_name": "Sona Masoori Rice 5kg",
        "category": "Grains & Flour",
        "base_price": 310.00,
        "base_demand": 4.2,
        "zero_prob": 0.12,
        "weekend_boost": 1.30,
        "salary_week_boost": 1.25,
        "restock_qty": 32,
        "reorder_level": 21,
        "lead_time_days": 3,
        "promo_eligible": True,
    },
    {
        "product_id": "P005",
        "product_name": "Sunflower Cooking Oil 1L",
        "category": "Cooking Oil",
        "base_price": 145.00,
        "base_demand": 7.0,
        "zero_prob": 0.07,
        "weekend_boost": 1.28,
        "salary_week_boost": 1.22,
        "restock_qty": 42,
        "reorder_level": 26,
        "lead_time_days": 2,
        "promo_eligible": True,
    },
    {
        "product_id": "P006",
        "product_name": "Toor Dal 1kg",
        "category": "Pulses",
        "base_price": 165.00,
        "base_demand": 6.0,
        "zero_prob": 0.09,
        "weekend_boost": 1.28,
        "salary_week_boost": 1.20,
        "restock_qty": 42,
        "reorder_level": 28,
        "lead_time_days": 3,
        "promo_eligible": False,
    },
    {
        "product_id": "P007",
        "product_name": "Assam Tea Pack 250g",
        "category": "Beverages",
        "base_price": 120.00,
        "base_demand": 8.0,
        "zero_prob": 0.06,
        "weekend_boost": 1.22,
        "salary_week_boost": 1.15,
        "restock_qty": 48,
        "reorder_level": 30,
        "lead_time_days": 2,
        "promo_eligible": True,
    },
    {
        "product_id": "P008",
        "product_name": "Cream Biscuits 150g",
        "category": "Snacks",
        "base_price": 25.00,
        "base_demand": 18.0,
        "zero_prob": 0.04,
        "weekend_boost": 1.45,
        "salary_week_boost": 1.08,
        "restock_qty": 108,
        "reorder_level": 70,
        "lead_time_days": 2,
        "promo_eligible": True,
    },
    {
        "product_id": "P009",
        "product_name": "Turmeric Powder 200g",
        "category": "Spices & Condiments",
        "base_price": 68.00,
        "base_demand": 3.8,
        "zero_prob": 0.16,
        "weekend_boost": 1.20,
        "salary_week_boost": 1.15,
        "restock_qty": 30,
        "reorder_level": 22,
        "lead_time_days": 4,
        "promo_eligible": False,
    },
    {
        "product_id": "P010",
        "product_name": "Bath Soap 125g",
        "category": "Personal Care",
        "base_price": 42.00,
        "base_demand": 9.0,
        "zero_prob": 0.08,
        "weekend_boost": 1.25,
        "salary_week_boost": 1.18,
        "restock_qty": 63,
        "reorder_level": 42,
        "lead_time_days": 3,
        "promo_eligible": True,
    },
]

# Relative weekday demand pattern (0=Monday ... 6=Sunday)
BASE_WEEKDAY_FACTORS = {
    0: 0.96,  # Monday
    1: 0.90,  # Tuesday
    2: 0.92,  # Wednesday
    3: 0.97,  # Thursday
    4: 1.08,  # Friday
    5: 1.00,  # Saturday (scaled by product weekend_boost)
    6: 1.06,  # Sunday (scaled by product weekend_boost)
}


def generate_dataset(seed: int = SEED) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    dates = pd.date_range(end=END_DATE, periods=NUM_DAYS, freq="D")
    rows: list[dict] = []

    for product in PRODUCTS:
        # Healthy opening inventory at the start of the period
        on_hand = int(product["restock_qty"])
        pending_arrival_idx: int | None = None

        # Mild per-product linear trend over 210 days (-6% to +12%)
        trend_end = float(rng.uniform(0.94, 1.12))

        for day_idx, current_date in enumerate(dates):
            # Receive scheduled supplier delivery at start of day
            if pending_arrival_idx is not None and day_idx >= pending_arrival_idx:
                on_hand += int(product["restock_qty"])
                pending_arrival_idx = None

            # Opening stock available at the start of the day
            stock_available = int(on_hand)

            weekday = current_date.weekday()
            day_name = current_date.day_name()

            # Weekly seasonality
            weekday_factor = BASE_WEEKDAY_FACTORS[weekday]
            if weekday in (5, 6):
                weekday_factor *= product["weekend_boost"]

            # Slight early-month bump (days 1–5) typical for household staples
            salary_factor = product["salary_week_boost"] if current_date.day <= 5 else 1.0

            # Gentle trend over time
            progress = day_idx / max(NUM_DAYS - 1, 1)
            trend_factor = 1.0 + (trend_end - 1.0) * progress

            # Occasional 5% promotion discount (~5% of eligible days)
            is_promo = bool(product["promo_eligible"] and rng.random() < 0.05)
            selling_price = round(
                product["base_price"] * (0.95 if is_promo else 1.0), 2
            )
            promo_lift = 1.25 if is_promo else 1.0

            # Random daily fluctuation (log-normal noise centered around ~1.0)
            daily_noise = float(rng.lognormal(mean=0.0, sigma=0.18))

            expected_demand = (
                product["base_demand"]
                * weekday_factor
                * salary_factor
                * trend_factor
                * promo_lift
                * daily_noise
            )

            # Occasional true zero-demand day vs Poisson count demand
            if rng.random() < product["zero_prob"]:
                raw_demand = 0
            else:
                raw_demand = int(rng.poisson(lam=max(expected_demand, 0.1)))

            # Sales cannot exceed opening stock available that day
            daily_quantity_sold = min(raw_demand, stock_available)
            on_hand = stock_available - daily_quantity_sold

            # Place a restock order when stock falls to/below reorder level
            if on_hand <= product["reorder_level"] and pending_arrival_idx is None:
                # 15% chance of a 3-day supplier delay (creates occasional stockouts)
                extra_delay = 3 if rng.random() < 0.15 else 0
                pending_arrival_idx = day_idx + product["lead_time_days"] + extra_delay

            rows.append(
                {
                    "date": current_date.strftime("%Y-%m-%d"),
                    "product_id": product["product_id"],
                    "product_name": product["product_name"],
                    "category": product["category"],
                    "daily_quantity_sold": daily_quantity_sold,
                    "selling_price": selling_price,
                    "day_of_week": day_name,
                    "stock_available": stock_available,
                    "data_source": "synthetic",
                }
            )

    df = pd.DataFrame(rows)
    df = df.sort_values(["date", "product_id"]).reset_index(drop=True)

    # Built-in integrity checks before export
    assert len(df) == NUM_DAYS * len(PRODUCTS), "Unexpected row count"
    assert df.isna().sum().sum() == 0, "Unexpected missing values"
    assert (df["daily_quantity_sold"] >= 0).all(), "Negative sales found"
    assert (df["stock_available"] >= 0).all(), "Negative stock found"
    assert (df["daily_quantity_sold"] <= df["stock_available"]).all(), (
        "Sold quantity exceeds opening stock"
    )
    assert (df["data_source"] == "synthetic").all(), "Missing synthetic label"

    return df


def main() -> None:
    df = generate_dataset()
    df.to_csv(OUTPUT_CSV, index=False)

    zero_total = int((df["daily_quantity_sold"] == 0).sum())
    stockout_days = int((df["stock_available"] == 0).sum())
    natural_zero_days = int(
        ((df["daily_quantity_sold"] == 0) & (df["stock_available"] > 0)).sum()
    )

    print("=" * 64)
    print("SYNTHETIC DATASET CREATED (NOT REAL SHOP SALES)")
    print("=" * 64)
    print(f"File:               {OUTPUT_CSV.resolve()}")
    print(f"Rows:               {len(df):,}")
    print(f"Products:           {df['product_id'].nunique()}")
    print(f"Date range:         {df['date'].min()} to {df['date'].max()} ({NUM_DAYS} days)")
    print(f"Zero-sales rows:    {zero_total} ({natural_zero_days} in-stock + {stockout_days} stockout)")
    print("\nAverage daily quantity sold by weekday:")
    order = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    print(
        df.groupby("day_of_week")["daily_quantity_sold"]
        .mean()
        .reindex(order)
        .round(2)
        .to_string()
    )


if __name__ == "__main__":
    main()
