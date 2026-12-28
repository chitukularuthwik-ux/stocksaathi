from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
import sys
import unittest

ML_DIR = Path(__file__).resolve().parent
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

import app as ml_app
from reorder_recommender import ReorderInput, recommend_reorder


def _make_daily_records(product_id: str, product_name: str, days: int, stockout_fn, base_qty: float = 5.0) -> list[ml_app.SalesRecord]:
    start = date(2026, 11, 1)
    records: list[ml_app.SalesRecord] = []
    for i in range(days):
        is_so = bool(stockout_fn(i))
        qty = 0.0 if is_so else float(base_qty + (i % 3))
        end_stock = 0.0 if is_so else 20.0
        records.append(
            ml_app.SalesRecord(
                date=start + timedelta(days=i),
                product_id=product_id,
                product_name=product_name,
                category="Grocery",
                daily_quantity_sold=qty,
                selling_price=50.0,
                stock_available=end_stock + qty,
                is_stockout=is_so,
                data_source="live_store_sales",
            )
        )
    return records


class PredictStockoutHandlingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        model_path = ML_DIR / "models" / "stocksaathi_rf_7d.joblib"
        ml_app.model_state.load(model_path)
        if not ml_app.model_state.loaded:
            raise unittest.SkipTest(f"Model not loaded: {ml_app.model_state.load_error}")

    def test_mixed_batch_skips_mostly_out_of_stock_product_without_failing_healthy_product(self) -> None:
        healthy = _make_daily_records("prod_ok", "Healthy Rice", 30, lambda _i: False)
        mostly_out = _make_daily_records("prod_so", "Mostly Out Sugar", 30, lambda i: i >= 2)
        payload = ml_app.PredictRequest(records=healthy + mostly_out, product_ids=["prod_ok", "prod_so"])
        res = ml_app.predict_demand(payload)

        self.assertEqual(res["status"], "ok")
        self.assertEqual(res["prediction_count"], 1)
        self.assertEqual([p["product_id"] for p in res["predictions"]], ["prod_ok"])
        skipped_by_id = {s["product_id"]: s for s in res["skipped_products"]}
        self.assertIn("prod_so", skipped_by_id)
        self.assertEqual(skipped_by_id["prod_so"]["in_stock_days"], 2)
        self.assertIn("in-stock", skipped_by_id["prod_so"]["reason"].lower())

    def test_all_stockout_batch_returns_ok_with_skipped_products_and_fallback_works(self) -> None:
        all_out = _make_daily_records("prod_zero", "Out of Stock Oil", 20, lambda _i: True)
        payload = ml_app.PredictRequest(records=all_out, product_ids=["prod_zero"])
        res = ml_app.predict_demand(payload)

        self.assertEqual(res["status"], "ok")
        self.assertEqual(res["prediction_count"], 0)
        self.assertEqual(res["predictions"], [])
        self.assertEqual(len(res["skipped_products"]), 1)
        self.assertEqual(res["skipped_products"][0]["product_id"], "prod_zero")
        self.assertEqual(res["skipped_products"][0]["in_stock_days"], 0)

        rec_mean = recommend_reorder(
            ReorderInput(
                product_id="prod_zero",
                product_name="Out of Stock Oil",
                unit="pcs",
                on_hand_stock=0,
                expired_stock_qty=0,
                on_order_qty=0,
                lead_time_days=2,
                forecast_7d_qty=None,
                history_days=20,
                recent_daily_sales=(4.0, 5.0),
                product_reorder_level=10,
            )
        )
        self.assertEqual(rec_mean.demand_source, "historical_mean")

        rec_level = recommend_reorder(
            ReorderInput(
                product_id="prod_zero",
                product_name="Out of Stock Oil",
                unit="pcs",
                on_hand_stock=0,
                expired_stock_qty=0,
                on_order_qty=0,
                lead_time_days=2,
                forecast_7d_qty=None,
                history_days=20,
                recent_daily_sales=(),
                product_reorder_level=10,
            )
        )
        self.assertEqual(rec_level.demand_source, "product_reorder_fallback")

    def test_daily_sellout_product_is_predicted_and_reorders_above_zero(self) -> None:
        daily_sellout = [
            ml_app.SalesRecord(
                date=date(2026, 11, 28) + timedelta(days=i),
                product_id="prod_sellout",
                product_name="Daily Sellout Milk",
                category="Dairy",
                daily_quantity_sold=10.0,
                selling_price=30.0,
                stock_available=10.0,
                is_stockout=False,
                data_source="live_store_sales",
            )
            for i in range(30)
        ]
        payload = ml_app.PredictRequest(records=daily_sellout, product_ids=["prod_sellout"])
        res = ml_app.predict_demand(payload)

        self.assertEqual(res["status"], "ok")
        self.assertEqual(res["prediction_count"], 1)
        self.assertEqual(res["skipped_products"], [])
        pred_7d = res["predictions"][0]["predicted_7d_qty"]

        rec = recommend_reorder(
            ReorderInput(
                product_id="prod_sellout",
                product_name="Daily Sellout Milk",
                unit="pcs",
                on_hand_stock=0,
                expired_stock_qty=0,
                on_order_qty=0,
                lead_time_days=2,
                forecast_7d_qty=pred_7d,
                history_days=30,
                recent_daily_sales=tuple([10.0] * 28),
                product_reorder_level=0,
            )
        )
        self.assertGreater(rec.recommended_qty, 0)
        self.assertTrue(rec.should_reorder)
        self.assertEqual(rec.demand_source, "ml_forecast_7d")

    def test_forty_day_stockout_after_earlier_sales_reorders_above_zero(self) -> None:
        earlier_sales = tuple(float(i + 8) for i in range(28))
        rec = recommend_reorder(
            ReorderInput(
                product_id="prod_40d_out",
                product_name="Previously Active Soap",
                unit="pcs",
                on_hand_stock=0,
                expired_stock_qty=0,
                on_order_qty=0,
                lead_time_days=2,
                forecast_7d_qty=None,
                history_days=75,
                recent_daily_sales=earlier_sales,
                product_reorder_level=0,
            )
        )
        self.assertEqual(rec.demand_source, "historical_mean")
        self.assertGreater(rec.recommended_qty, 0)
        self.assertTrue(rec.should_reorder)

    def test_model_excludes_product_id_category_and_roll_mean_28_and_saves_lopo_metrics(self) -> None:
        cols = set(ml_app.model_state.feature_columns)
        self.assertNotIn("product_id", cols)
        self.assertNotIn("category", cols)
        self.assertNotIn("roll_mean_28", cols)
        self.assertIn("moving_average_7d", ml_app.model_state.metrics)
        self.assertIn("random_forest", ml_app.model_state.metrics)
        self.assertIn("leave_one_product_out", ml_app.model_state.metrics)

    def test_scaling_sales_by_10_multiplies_forecast_by_about_10(self) -> None:
        pattern = [
            4, 6, 5, 8, 7, 5, 9,
            5, 6, 4, 7, 8, 6, 10,
            4, 5, 6, 8, 7, 6, 8,
            5, 7, 6, 9, 8, 5, 7,
            6, 5, 7, 8, 6, 7, 9,
        ]
        records_1x = [
            ml_app.SalesRecord(
                date=date(2026, 11, 1) + timedelta(days=i),
                product_id="prod_1x",
                product_name="Unseen Item 1x",
                category="CustomA",
                daily_quantity_sold=float(q),
                selling_price=50.0,
                stock_available=100.0,
                is_stockout=False,
                data_source="live_store_sales",
            )
            for i, q in enumerate(pattern)
        ]
        records_10x = [
            ml_app.SalesRecord(
                date=date(2026, 11, 1) + timedelta(days=i),
                product_id="prod_10x",
                product_name="Unseen Item 10x",
                category="CustomB",
                daily_quantity_sold=float(q * 10),
                selling_price=50.0,
                stock_available=1000.0,
                is_stockout=False,
                data_source="live_store_sales",
            )
            for i, q in enumerate(pattern)
        ]
        payload = ml_app.PredictRequest(
            records=records_1x + records_10x,
            product_ids=["prod_1x", "prod_10x"],
        )
        res = ml_app.predict_demand(payload)
        self.assertEqual(res["status"], "ok")
        self.assertEqual(res["prediction_count"], 2)
        preds = {p["product_id"]: p["predicted_7d_qty"] for p in res["predictions"]}
        self.assertGreater(preds["prod_1x"], 0)
        ratio = preds["prod_10x"] / preds["prod_1x"]
        self.assertAlmostEqual(ratio, 10.0, delta=0.2)

    def test_zero_roll_mean_28_predicts_zero(self) -> None:
        zeros = [
            ml_app.SalesRecord(
                date=date(2026, 11, 1) + timedelta(days=i),
                product_id="prod_zero_sales",
                product_name="Idle Item",
                category="Misc",
                daily_quantity_sold=0.0,
                selling_price=20.0,
                stock_available=50.0,
                is_stockout=False,
                data_source="live_store_sales",
            )
            for i in range(30)
        ]
        payload = ml_app.PredictRequest(records=zeros, product_ids=["prod_zero_sales"])
        res = ml_app.predict_demand(payload)
        self.assertEqual(res["status"], "ok")
        self.assertEqual(res["prediction_count"], 1)
        self.assertEqual(res["predictions"][0]["predicted_7d_qty"], 0.0)


if __name__ == "__main__":
    unittest.main()
