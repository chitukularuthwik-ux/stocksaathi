import math
import unittest

from reorder_recommender import ReorderInput, recommend_reorder


class TestSmartReorderRecommender(unittest.TestCase):
    def test_healthy_stock_does_not_reorder(self):
        rec = recommend_reorder(
            ReorderInput(
                product_id="P001",
                product_name="Full Cream Milk 500ml",
                unit="pack",
                on_hand_stock=120,
                on_order_qty=0,
                lead_time_days=1,
                forecast_7d_qty=210,
                history_days=30,
                recent_daily_sales=[28, 30, 32, 29, 31, 35, 36, 27, 29, 30],
            )
        )
        self.assertEqual(rec.status, "healthy")
        self.assertFalse(rec.should_reorder)
        self.assertEqual(rec.recommended_qty, 0.0)
        self.assertEqual(rec.demand_source, "ml_forecast_7d")
        self.assertIn("No order needed", rec.explanation)

    def test_low_stock_uses_exact_rop_formula_and_ml_forecast(self):
        sales = [8, 10, 12, 9, 11, 10, 9, 11, 10, 12]
        rec = recommend_reorder(
            ReorderInput(
                product_id="P007",
                product_name="Assam Tea Pack 250g",
                unit="pack",
                on_hand_stock=15,
                on_order_qty=0,
                lead_time_days=3,
                forecast_7d_qty=70,
                history_days=60,
                recent_daily_sales=sales,
                cover_days=7,
            )
        )
        self.assertEqual(rec.status, "reorder_now")
        self.assertTrue(rec.should_reorder)
        self.assertEqual(rec.demand_source, "ml_forecast_7d")
        self.assertAlmostEqual(rec.avg_daily_demand, 10.0)
        self.assertGreater(rec.safety_stock, 0)
        self.assertGreaterEqual(rec.reorder_point, math.ceil(10.0 * 3 + rec.safety_stock - 1))
        self.assertGreater(rec.recommended_qty, 0)
        self.assertIn("7-day ML forecast", rec.explanation)

    def test_out_of_stock_flags_out_of_stock(self):
        rec = recommend_reorder(
            ReorderInput(
                product_id="P004",
                product_name="Sona Masoori Rice 5kg",
                unit="pcs",
                on_hand_stock=0,
                on_order_qty=0,
                lead_time_days=3,
                forecast_7d_qty=28,
                history_days=40,
                recent_daily_sales=[3, 4, 5, 4, 3, 5, 4],
            )
        )
        self.assertEqual(rec.status, "out_of_stock")
        self.assertTrue(rec.should_reorder)
        self.assertGreater(rec.recommended_qty, rec.reorder_point)
        self.assertIn("out of usable stock", rec.explanation)

    def test_pending_purchase_prevents_duplicate_order(self):
        rec = recommend_reorder(
            ReorderInput(
                product_id="P005",
                product_name="Sunflower Cooking Oil 1L",
                unit="pcs",
                on_hand_stock=10,
                on_order_qty=40,
                lead_time_days=2,
                forecast_7d_qty=49,
                history_days=45,
                recent_daily_sales=[6, 7, 8, 7, 6, 8, 7],
            )
        )
        self.assertEqual(rec.status, "covered_by_order")
        self.assertFalse(rec.should_reorder)
        self.assertEqual(rec.recommended_qty, 0.0)
        self.assertEqual(rec.inventory_position, 50.0)
        self.assertIn("duplicate order", rec.explanation)

    def test_partial_pending_purchase_reduces_order_qty(self):
        base = ReorderInput(
            product_id="P006",
            product_name="Toor Dal 1kg",
            unit="pcs",
            on_hand_stock=5,
            on_order_qty=0,
            lead_time_days=3,
            forecast_7d_qty=42,
            history_days=30,
            recent_daily_sales=[5, 6, 7, 6, 5, 7, 6],
        )
        with_po = ReorderInput(**{**base.__dict__, "on_order_qty": 10})
        rec_base = recommend_reorder(base)
        rec_po = recommend_reorder(with_po)
        self.assertTrue(rec_po.should_reorder)
        self.assertEqual(rec_base.recommended_qty - rec_po.recommended_qty, 10.0)

    def test_insufficient_history_falls_back_to_product_reorder_level(self):
        rec = recommend_reorder(
            ReorderInput(
                product_id="NEW1",
                product_name="New Brand Noodles",
                unit="pack",
                on_hand_stock=8,
                on_order_qty=0,
                lead_time_days=2,
                forecast_7d_qty=None,
                history_days=0,
                recent_daily_sales=[],
                product_reorder_level=15,
            )
        )
        self.assertEqual(rec.demand_source, "product_reorder_fallback")
        self.assertEqual(rec.reorder_point, 15.0)
        self.assertEqual(rec.recommended_qty, 22.0)
        self.assertIn("saved reorder level", rec.explanation)

    def test_insufficient_history_without_reorder_level_does_not_guess(self):
        rec = recommend_reorder(
            ReorderInput(
                product_id="NEW2",
                product_name="New Spice Jar",
                unit="pcs",
                on_hand_stock=5,
                history_days=0,
                recent_daily_sales=[],
                product_reorder_level=0,
            )
        )
        self.assertEqual(rec.status, "insufficient_data")
        self.assertFalse(rec.should_reorder)
        self.assertEqual(rec.recommended_qty, 0.0)

    def test_short_history_uses_historical_mean_fallback(self):
        rec = recommend_reorder(
            ReorderInput(
                product_id="SHORT1",
                product_name="Fresh Bread",
                unit="pack",
                on_hand_stock=4,
                lead_time_days=2,
                forecast_7d_qty=999,
                history_days=4,
                recent_daily_sales=[6, 8, 6, 8],
            )
        )
        self.assertEqual(rec.demand_source, "historical_mean")
        self.assertAlmostEqual(rec.avg_daily_demand, 7.0)
        self.assertIn("limited history", rec.explanation)

    def test_zero_demand_product_avoids_reorder(self):
        rec = recommend_reorder(
            ReorderInput(
                product_id="DEAD1",
                product_name="Seasonal Drink",
                unit="pcs",
                on_hand_stock=0,
                lead_time_days=2,
                history_days=20,
                recent_daily_sales=[0] * 14,
            )
        )
        self.assertEqual(rec.status, "no_demand")
        self.assertFalse(rec.should_reorder)
        self.assertEqual(rec.recommended_qty, 0.0)

    def test_zero_lead_time_has_zero_safety_stock(self):
        rec = recommend_reorder(
            ReorderInput(
                product_id="LOCAL1",
                product_name="Local Milk Crate",
                unit="pcs",
                on_hand_stock=0,
                lead_time_days=0,
                forecast_7d_qty=70,
                history_days=21,
                recent_daily_sales=[10] * 10,
                cover_days=5,
            )
        )
        self.assertEqual(rec.safety_stock, 0.0)
        self.assertEqual(rec.reorder_point, 0.0)
        self.assertEqual(rec.recommended_qty, 50.0)

    def test_expired_stock_is_excluded_and_flagged(self):
        rec = recommend_reorder(
            ReorderInput(
                product_id="P002",
                product_name="Curd Pouch 400g",
                unit="pack",
                on_hand_stock=5,
                expired_stock_qty=12,
                lead_time_days=1,
                forecast_7d_qty=70,
                history_days=30,
                recent_daily_sales=[9, 10, 11, 10, 9, 11, 10],
            )
        )
        self.assertEqual(rec.on_hand_stock, 5.0)
        self.assertTrue(rec.should_reorder)
        self.assertIn("12 pack expired stock excluded", rec.explanation)

    def test_fractional_unit_and_order_multiple(self):
        rec_kg = recommend_reorder(
            ReorderInput(
                product_id="LOOSE1",
                product_name="Loose Sugar",
                unit="kg",
                on_hand_stock=2.5,
                lead_time_days=2,
                forecast_7d_qty=21.0,
                history_days=30,
                recent_daily_sales=[2.8, 3.2, 3.0, 2.9, 3.1, 3.0, 3.0],
                cover_days=5,
            )
        )
        self.assertGreater(rec_kg.recommended_qty, 0)
        self.assertTrue(rec_kg.should_reorder)

        rec_case = recommend_reorder(
            ReorderInput(
                product_id="CASE1",
                product_name="Soap Box",
                unit="pcs",
                on_hand_stock=2,
                lead_time_days=2,
                forecast_7d_qty=35,
                history_days=30,
                recent_daily_sales=[5] * 10,
                min_order_qty=20,
                order_multiple=12,
            )
        )
        self.assertEqual(rec_case.recommended_qty % 12, 0)
        self.assertGreaterEqual(rec_case.recommended_qty, 20)

    def test_negative_lead_time_raises_error(self):
        with self.assertRaises(ValueError):
            recommend_reorder(
                ReorderInput(product_id="ERR", product_name="Bad Item", lead_time_days=-1)
            )


if __name__ == "__main__":
    unittest.main()
