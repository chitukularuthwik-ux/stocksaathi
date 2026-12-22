"""
Exploratory Data Analysis (EDA) for StockSaathi SYNTHETIC grocery sales data.

Performs:
  1. Missing-value analysis
  2. Duplicate detection
  3. Daily sales analysis
  4. Weekly sales analysis
  5. Product-wise sales analysis
  6. Category-wise sales analysis
  7. Sales trend visualization
  8. Identification of unusual sales patterns

Generates PNG charts inside ./charts/ and does NOT train any ML model.
IMPORTANT: All data analyzed here is 100% SYNTHETIC (not real shop sales).
"""

from pathlib import Path
import matplotlib

matplotlib.use("Agg")  # Non-interactive backend: saves PNGs cleanly without GUI issues
import matplotlib.pyplot as plt
import matplotlib.dates as mdates
import pandas as pd

INPUT_CSV = Path("stocksaathi_synthetic_sales_clean.csv")
CHARTS_DIR = Path("charts")
WEEKDAY_ORDER = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
]


def load_data(path: Path) -> pd.DataFrame:
    if not path.exists():
        raise FileNotFoundError(
            f"Could not find {path}. Run generate_synthetic_sales.py and inspect_and_clean.py first."
        )
    df = pd.read_csv(path)
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df["daily_quantity_sold"] = pd.to_numeric(df["daily_quantity_sold"], errors="coerce")
    df["selling_price"] = pd.to_numeric(df["selling_price"], errors="coerce")
    df["stock_available"] = pd.to_numeric(df["stock_available"], errors="coerce")
    df["revenue"] = (df["daily_quantity_sold"] * df["selling_price"]).round(2)

    if "is_stockout" not in df.columns:
        df["is_stockout"] = df["stock_available"] == 0
    if "is_demand_spike" not in df.columns:
        q1 = df.groupby("product_id")["daily_quantity_sold"].transform(lambda s: s.quantile(0.25))
        q3 = df.groupby("product_id")["daily_quantity_sold"].transform(lambda s: s.quantile(0.75))
        df["is_demand_spike"] = df["daily_quantity_sold"] > (q3 + 1.5 * (q3 - q1))

    return df


def print_header(title: str) -> None:
    print(f"\n{'=' * 72}\n{title}\n{'=' * 72}")


def analyze_missing_and_duplicates(df: pd.DataFrame) -> None:
    print_header("1. MISSING-VALUE ANALYSIS")
    missing_counts = df.isna().sum()
    missing_pct = (missing_counts / len(df) * 100).round(2)
    summary = pd.DataFrame({"missing_count": missing_counts, "missing_pct": missing_pct})
    print(summary.to_string())
    print(f"\nTotal missing cells: {int(missing_counts.sum())}")

    print_header("2. DUPLICATE DETECTION")
    full_dups = int(df.duplicated().sum())
    key_dups = int(df.duplicated(subset=["date", "product_id"]).sum())
    print(f"Exact duplicate rows:               {full_dups}")
    print(f"Duplicate (date, product_id) pairs: {key_dups}")


def analyze_daily_sales(df: pd.DataFrame) -> pd.DataFrame:
    print_header("3. DAILY SALES ANALYSIS")
    daily = (
        df.groupby("date", as_index=False)
        .agg(
            total_units=("daily_quantity_sold", "sum"),
            total_revenue=("revenue", "sum"),
            products_with_sales=("daily_quantity_sold", lambda s: int((s > 0).sum())),
            stockout_products=("is_stockout", "sum"),
            spike_products=("is_demand_spike", "sum"),
        )
        .sort_values("date")
        .reset_index(drop=True)
    )
    daily["rolling_7d_units"] = daily["total_units"].rolling(7, min_periods=1).mean()
    daily["rolling_14d_units"] = daily["total_units"].rolling(14, min_periods=1).mean()

    print(f"Days analyzed:         {len(daily)} ({daily['date'].min().date()} to {daily['date'].max().date()})")
    print(f"Total units sold:      {int(daily['total_units'].sum()):,}")
    print(f"Total revenue (INR):   ₹{daily['total_revenue'].sum():,.2f}")
    print(f"Mean daily units:      {daily['total_units'].mean():.2f} (std: {daily['total_units'].std():.2f})")
    print(f"Median daily units:    {daily['total_units'].median():.2f}")
    print(f"Mean daily revenue:    ₹{daily['total_revenue'].mean():,.2f}")

    best = daily.loc[daily["total_units"].idxmax()]
    worst = daily.loc[daily["total_units"].idxmin()]
    print(
        f"Highest day:           {best['date'].date()} ({best['date'].day_name()}) — "
        f"{int(best['total_units'])} units, ₹{best['total_revenue']:,.2f}"
    )
    print(
        f"Lowest day:            {worst['date'].date()} ({worst['date'].day_name()}) — "
        f"{int(worst['total_units'])} units, ₹{worst['total_revenue']:,.2f}"
    )
    return daily


def analyze_weekly_sales(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    print_header("4. WEEKLY SALES ANALYSIS")
    df_week = df.copy()
    df_week["day_of_week"] = df_week["date"].dt.day_name()

    weekday_summary = (
        df_week.groupby("day_of_week")
        .agg(
            avg_units_per_product=("daily_quantity_sold", "mean"),
            total_units=("daily_quantity_sold", "sum"),
            total_revenue=("revenue", "sum"),
        )
        .reindex(WEEKDAY_ORDER)
    )
    weekday_summary["avg_units_per_product"] = weekday_summary["avg_units_per_product"].round(2)
    weekday_summary["total_revenue"] = weekday_summary["total_revenue"].round(2)
    print("By day of week (across all 30 weeks):")
    print(weekday_summary.to_string())

    weekend_avg = df_week[df_week["day_of_week"].isin(["Saturday", "Sunday"])]["daily_quantity_sold"].mean()
    weekday_avg = df_week[~df_week["day_of_week"].isin(["Saturday", "Sunday"])]["daily_quantity_sold"].mean()
    uplift = (weekend_avg / weekday_avg - 1.0) * 100
    print(
        f"\nWeekend vs weekday avg units/product: "
        f"{weekend_avg:.2f} vs {weekday_avg:.2f} ({uplift:+.1f}% weekend uplift)"
    )

    df_week["week_start"] = (
        df_week["date"] - pd.to_timedelta(df_week["date"].dt.weekday, unit="D")
    )
    weekly_totals = (
        df_week.groupby("week_start", as_index=False)
        .agg(
            days=("date", "nunique"),
            total_units=("daily_quantity_sold", "sum"),
            total_revenue=("revenue", "sum"),
            stockout_rows=("is_stockout", "sum"),
        )
        .sort_values("week_start")
        .reset_index(drop=True)
    )
    full_weeks = weekly_totals[weekly_totals["days"] == 7]
    print(f"\nFull 7-day weeks: {len(full_weeks)} (partial edge weeks: {len(weekly_totals) - len(full_weeks)})")
    print(
        f"Full-week units — min: {int(full_weeks['total_units'].min())}, "
        f"mean: {full_weeks['total_units'].mean():.1f}, "
        f"max: {int(full_weeks['total_units'].max())}"
    )
    return weekday_summary, weekly_totals


def analyze_products(df: pd.DataFrame) -> pd.DataFrame:
    print_header("5. PRODUCT-WISE SALES ANALYSIS")
    prod = (
        df.groupby(["product_id", "product_name", "category"], as_index=False)
        .agg(
            total_units=("daily_quantity_sold", "sum"),
            avg_daily_units=("daily_quantity_sold", "mean"),
            std_daily_units=("daily_quantity_sold", "std"),
            median_units=("daily_quantity_sold", "median"),
            total_revenue=("revenue", "sum"),
            avg_price=("selling_price", "mean"),
            zero_sales_days=("daily_quantity_sold", lambda s: int((s == 0).sum())),
            stockout_days=("is_stockout", "sum"),
        )
        .sort_values("total_units", ascending=False)
        .reset_index(drop=True)
    )
    prod["cv"] = (prod["std_daily_units"] / prod["avg_daily_units"]).round(2)
    prod["avg_daily_units"] = prod["avg_daily_units"].round(2)
    prod["std_daily_units"] = prod["std_daily_units"].round(2)
    prod["total_revenue"] = prod["total_revenue"].round(2)
    prod["avg_price"] = prod["avg_price"].round(2)

    print(
        prod[
            [
                "product_id",
                "product_name",
                "total_units",
                "avg_daily_units",
                "cv",
                "total_revenue",
                "zero_sales_days",
                "stockout_days",
            ]
        ].to_string(index=False)
    )
    print("\nNote: cv = std / mean (higher cv means more volatile daily demand).")
    return prod


def analyze_categories(df: pd.DataFrame) -> pd.DataFrame:
    print_header("6. CATEGORY-WISE SALES ANALYSIS")
    cat = (
        df.groupby("category", as_index=False)
        .agg(
            products=("product_id", "nunique"),
            total_units=("daily_quantity_sold", "sum"),
            total_revenue=("revenue", "sum"),
            avg_daily_units=("daily_quantity_sold", "mean"),
            stockout_days=("is_stockout", "sum"),
        )
        .sort_values("total_revenue", ascending=False)
        .reset_index(drop=True)
    )
    cat["unit_share_pct"] = (cat["total_units"] / cat["total_units"].sum() * 100).round(1)
    cat["revenue_share_pct"] = (cat["total_revenue"] / cat["total_revenue"].sum() * 100).round(1)
    cat["avg_daily_units"] = cat["avg_daily_units"].round(2)
    cat["total_revenue"] = cat["total_revenue"].round(2)

    print(cat.to_string(index=False))
    return cat


def analyze_unusual_patterns(df: pd.DataFrame, daily: pd.DataFrame) -> None:
    print_header("8. UNUSUAL SALES PATTERNS")

    spikes = df[df["is_demand_spike"]].sort_values("daily_quantity_sold", ascending=False)
    print(f"High-demand product spikes (IQR rule): {len(spikes)} rows")
    if not spikes.empty:
        print("Top 10 spikes:")
        print(
            spikes[
                ["date", "product_id", "product_name", "day_of_week", "daily_quantity_sold", "selling_price"]
            ]
            .head(10)
            .to_string(index=False)
        )

    mean_u = daily["total_units"].mean()
    std_u = daily["total_units"].std()
    unusual_high = daily[daily["total_units"] > mean_u + 2 * std_u]
    unusual_low = daily[daily["total_units"] < mean_u - 2 * std_u]
    print(f"\nStore-wide unusual HIGH days (> mean + 2*std = {mean_u + 2*std_u:.1f}): {len(unusual_high)}")
    if not unusual_high.empty:
        print(unusual_high[["date", "total_units", "total_revenue"]].to_string(index=False))
    print(f"\nStore-wide unusual LOW days (< mean - 2*std = {mean_u - 2*std_u:.1f}):  {len(unusual_low)}")
    if not unusual_low.empty:
        print(unusual_low[["date", "total_units", "stockout_products"]].to_string(index=False))

    stockouts = df[df["is_stockout"]]
    print(f"\nStockout rows (opening stock = 0): {len(stockouts)}")
    if not stockouts.empty:
        print("Stockouts by product:")
        print(
            stockouts.groupby(["product_id", "product_name"])
            .size()
            .sort_values(ascending=False)
            .to_string()
        )

    early = df[df["date"].dt.day <= 5]["daily_quantity_sold"].mean()
    rest = df[df["date"].dt.day > 5]["daily_quantity_sold"].mean()
    early_uplift = (early / rest - 1.0) * 100
    print(
        f"\nEarly-month effect (days 1–5 vs 6–31): "
        f"{early:.2f} vs {rest:.2f} avg units/product ({early_uplift:+.1f}%)"
    )

    max_price = df.groupby("product_id")["selling_price"].transform("max")
    promo_rows = df[df["selling_price"] < max_price]
    regular_rows = df[(df["selling_price"] == max_price) & (df["product_id"].isin(promo_rows["product_id"]))]
    if not promo_rows.empty:
        p_avg = promo_rows["daily_quantity_sold"].mean()
        r_avg = regular_rows["daily_quantity_sold"].mean()
        print(
            f"Promo-price days ({len(promo_rows)} rows, discounted items only): "
            f"{p_avg:.2f} vs {r_avg:.2f} regular avg units ({(p_avg / r_avg - 1) * 100:+.1f}%)"
        )


def save_charts(
    df: pd.DataFrame,
    daily: pd.DataFrame,
    weekday_summary: pd.DataFrame,
    prod: pd.DataFrame,
    cat: pd.DataFrame,
) -> None:
    CHARTS_DIR.mkdir(parents=True, exist_ok=True)
    plt.rcParams.update({"axes.edgecolor": "#CBD5E1", "axes.linewidth": 0.8})

    # Chart 1: Daily sales trend + rolling averages
    fig, ax = plt.subplots(figsize=(12, 4.8))
    ax.plot(daily["date"], daily["total_units"], color="#94A3B8", alpha=0.6, linewidth=1.0, label="Daily units")
    ax.plot(daily["date"], daily["rolling_7d_units"], color="#0F766E", linewidth=2.0, label="7-day rolling avg")
    ax.plot(daily["date"], daily["rolling_14d_units"], color="#1E293B", linewidth=1.6, linestyle="--", label="14-day rolling avg")
    ax.set_title("Daily Units Sold & Trend (SYNTHETIC Data)", fontsize=13, fontweight="bold")
    ax.set_ylabel("Total units sold")
    ax.xaxis.set_major_locator(mdates.WeekdayLocator(interval=3))
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%d %b"))
    ax.grid(axis="y", linestyle=":", alpha=0.5)
    ax.legend(frameon=False)
    fig.savefig(CHARTS_DIR / "01_daily_sales_trend.png", dpi=150, bbox_inches="tight")
    plt.close(fig)

    # Chart 2: Weekly pattern (Monday -> Sunday)
    fig, ax = plt.subplots(figsize=(9, 4.5))
    colors = ["#0F766E" if d in ("Saturday", "Sunday") else "#475569" for d in weekday_summary.index]
    bars = ax.bar(weekday_summary.index, weekday_summary["avg_units_per_product"], color=colors, width=0.62)
    ax.bar_label(bars, fmt="%.2f", padding=3, fontsize=9)
    ax.set_title("Average Daily Units per Product by Day of Week (SYNTHETIC Data)", fontsize=12, fontweight="bold")
    ax.set_ylabel("Avg units sold / product / day")
    ax.set_ylim(0, weekday_summary["avg_units_per_product"].max() * 1.18)
    ax.grid(axis="y", linestyle=":", alpha=0.5)
    plt.xticks(rotation=20)
    fig.savefig(CHARTS_DIR / "02_weekly_pattern.png", dpi=150, bbox_inches="tight")
    plt.close(fig)

    # Chart 3: Product-wise units and revenue
    fig, axes = plt.subplots(1, 2, figsize=(13, 5.2))
    prod_u = prod.sort_values("total_units", ascending=True)
    axes[0].barh(prod_u["product_name"], prod_u["total_units"], color="#0F766E")
    axes[0].set_title("Total Units Sold by Product", fontsize=11, fontweight="bold")
    axes[0].set_xlabel("Units sold (210 days)")
    axes[0].grid(axis="x", linestyle=":", alpha=0.5)

    prod_r = prod.sort_values("total_revenue", ascending=True)
    axes[1].barh(prod_r["product_name"], prod_r["total_revenue"] / 1000, color="#334155")
    axes[1].set_title("Total Revenue by Product (INR thousands)", fontsize=11, fontweight="bold")
    axes[1].set_xlabel("Revenue (₹ thousands)")
    axes[1].grid(axis="x", linestyle=":", alpha=0.5)

    fig.suptitle("Product-Wise Performance (SYNTHETIC Data)", fontsize=13, fontweight="bold", y=1.02)
    fig.tight_layout()
    fig.savefig(CHARTS_DIR / "03_product_sales.png", dpi=150, bbox_inches="tight")
    plt.close(fig)

    # Chart 4: Category-wise revenue & unit share
    fig, axes = plt.subplots(1, 2, figsize=(12.5, 4.8))
    cat_r = cat.sort_values("total_revenue", ascending=True)
    bars_r = axes[0].barh(cat_r["category"], cat_r["revenue_share_pct"], color="#0F766E")
    axes[0].bar_label(bars_r, fmt="%.1f%%", padding=3, fontsize=8.5)
    axes[0].set_title("Category Share of Revenue (%)", fontsize=11, fontweight="bold")
    axes[0].set_xlim(0, cat_r["revenue_share_pct"].max() * 1.2)
    axes[0].grid(axis="x", linestyle=":", alpha=0.5)

    cat_u = cat.sort_values("unit_share_pct", ascending=True)
    bars_u = axes[1].barh(cat_u["category"], cat_u["unit_share_pct"], color="#475569")
    axes[1].bar_label(bars_u, fmt="%.1f%%", padding=3, fontsize=8.5)
    axes[1].set_title("Category Share of Units Sold (%)", fontsize=11, fontweight="bold")
    axes[1].set_xlim(0, cat_u["unit_share_pct"].max() * 1.2)
    axes[1].grid(axis="x", linestyle=":", alpha=0.5)

    fig.suptitle("Category-Wise Demand Mix (SYNTHETIC Data)", fontsize=13, fontweight="bold", y=1.02)
    fig.tight_layout()
    fig.savefig(CHARTS_DIR / "04_category_revenue.png", dpi=150, bbox_inches="tight")
    plt.close(fig)

    # Chart 5: Unusual sales patterns (high spikes & stockout days)
    fig, ax = plt.subplots(figsize=(12, 4.8))
    ax.plot(daily["date"], daily["total_units"], color="#64748B", linewidth=1.1, label="Daily total units")
    mean_u = daily["total_units"].mean()
    std_u = daily["total_units"].std()
    ax.axhline(mean_u, color="#0F766E", linestyle="--", linewidth=1.0, label=f"Mean ({mean_u:.1f})")
    ax.axhline(mean_u + 2 * std_u, color="#B45309", linestyle=":", linewidth=1.1, label=f"+2 std ({mean_u + 2*std_u:.1f})")
    ax.axhline(mean_u - 2 * std_u, color="#DC2626", linestyle=":", linewidth=1.1, label=f"-2 std ({mean_u - 2*std_u:.1f})")

    high_days = daily[daily["total_units"] > mean_u + 2 * std_u]
    stockout_days = daily[daily["stockout_products"] > 0]
    ax.scatter(high_days["date"], high_days["total_units"], color="#D97706", s=52, zorder=4, label="Unusual high day")
    ax.scatter(stockout_days["date"], stockout_days["total_units"], color="#DC2626", marker="x", s=45, zorder=5, label="Day with ≥1 stockout")

    ax.set_title("Unusual Daily Sales Patterns & Stockouts (SYNTHETIC Data)", fontsize=13, fontweight="bold")
    ax.set_ylabel("Total units sold")
    ax.xaxis.set_major_locator(mdates.WeekdayLocator(interval=3))
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%d %b"))
    ax.grid(axis="y", linestyle=":", alpha=0.5)
    ax.legend(frameon=False, ncol=3, loc="upper left", fontsize=8.5)
    fig.savefig(CHARTS_DIR / "05_unusual_patterns.png", dpi=150, bbox_inches="tight")
    plt.close(fig)

    print_header("7. CHARTS GENERATED")
    for chart in sorted(CHARTS_DIR.glob("*.png")):
        print(f"Saved: {chart.resolve()}")


def main() -> None:
    df = load_data(INPUT_CSV)
    print("NOTE: Exploratory analysis on 100% SYNTHETIC data (not real shop sales).")
    analyze_missing_and_duplicates(df)
    daily = analyze_daily_sales(df)
    weekday_summary, _ = analyze_weekly_sales(df)
    prod = analyze_products(df)
    cat = analyze_categories(df)
    analyze_unusual_patterns(df, daily)
    save_charts(df, daily, weekday_summary, prod, cat)
    print("\nEDA complete. No ML model was trained.")


if __name__ == "__main__":
    main()
