"""
StockSaathi Smart Reorder Recommendation Module.

Core formula:
    Reorder Point = Average Daily Demand x Supplier Lead Time + Safety Stock
    Inventory Position = Usable On-Hand Stock + Outstanding Purchases (On Order)

If Inventory Position <= Reorder Point (and there is real demand or a configured
reorder level), recommend ordering enough to reach:
    Target Stock Level = Reorder Point + Average Daily Demand x Cover Days
    Recommended Qty = Target Stock Level - Inventory Position

Otherwise, recommend 0 to avoid unnecessary purchases.

NOTE: When run against synthetic sales/forecasts, outputs are for testing only
and do NOT represent real shop recommendations.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
import statistics
from typing import Sequence

WHOLE_UNITS = {"pcs", "pack", "dozen", "box"}
DEFAULT_LEAD_TIME_DAYS = 2
DEFAULT_SERVICE_Z = 1.65  # ~95% cycle service level
DEFAULT_COVER_DAYS = 7
MIN_DAYS_FOR_ML = 14
MIN_DAYS_FOR_STD = 7


@dataclass(frozen=True)
class ReorderInput:
    product_id: str
    product_name: str
    unit: str = "pcs"
    on_hand_stock: float = 0.0
    expired_stock_qty: float = 0.0
    on_order_qty: float = 0.0
    lead_time_days: int = DEFAULT_LEAD_TIME_DAYS
    forecast_7d_qty: float | None = None
    history_days: int = 0
    recent_daily_sales: Sequence[float] = ()
    product_reorder_level: float = 0.0
    service_z: float = DEFAULT_SERVICE_Z
    cover_days: int = DEFAULT_COVER_DAYS
    min_order_qty: float = 0.0
    order_multiple: float = 0.0


@dataclass(frozen=True)
class ReorderRecommendation:
    product_id: str
    product_name: str
    unit: str
    status: str
    demand_source: str
    avg_daily_demand: float
    lead_time_days: int
    safety_stock: float
    reorder_point: float
    on_hand_stock: float
    on_order_qty: float
    inventory_position: float
    target_stock_level: float
    days_of_cover_on_hand: float | None
    recommended_qty: float
    should_reorder: bool
    explanation: str


def _is_whole_unit(unit: str) -> bool:
    return unit.strip().lower() in WHOLE_UNITS


def _round_qty(value: float, unit: str, round_up: bool = False) -> float:
    safe = max(float(value), 0.0)
    if _is_whole_unit(unit):
        return float(math.ceil(safe - 1e-9)) if round_up else float(round(safe))
    if round_up:
        return round(math.ceil((safe - 1e-9) * 100) / 100, 2)
    return round(safe, 2)


def _format_qty(value: float, unit: str) -> str:
    if _is_whole_unit(unit):
        return f"{int(round(value))} {unit}"
    return f"{value:.2f}".rstrip("0").rstrip(".") + f" {unit}"


def _clean_sales_list(sales: Sequence[float]) -> list[float]:
    cleaned: list[float] = []
    for val in sales:
        if val is None:
            continue
        fval = float(val)
        if math.isfinite(fval) and fval >= 0:
            cleaned.append(fval)
    return cleaned


def _apply_order_constraints(
    raw_qty: float,
    unit: str,
    min_order_qty: float,
    order_multiple: float,
) -> float:
    if raw_qty <= 0:
        return 0.0
    qty = _round_qty(raw_qty, unit, round_up=True)
    if min_order_qty > 0 and qty < min_order_qty:
        qty = _round_qty(min_order_qty, unit, round_up=True)
    if order_multiple > 0:
        steps = math.ceil((qty - 1e-9) / order_multiple)
        qty = _round_qty(steps * order_multiple, unit, round_up=True)
    return qty


def recommend_reorder(item: ReorderInput) -> ReorderRecommendation:
    if item.lead_time_days < 0:
        raise ValueError("lead_time_days cannot be negative")
    if item.cover_days < 0:
        raise ValueError("cover_days cannot be negative")
    if item.service_z < 0:
        raise ValueError("service_z cannot be negative")

    unit = item.unit.strip().lower() or "pcs"
    on_hand = max(float(item.on_hand_stock), 0.0)
    expired_qty = max(float(item.expired_stock_qty), 0.0)
    on_order = max(float(item.on_order_qty), 0.0)
    lead_time = int(item.lead_time_days)
    inventory_position = round(on_hand + on_order, 4)

    sales_history = _clean_sales_list(item.recent_daily_sales)
    effective_history_days = max(int(item.history_days), len(sales_history))

    expired_note = (
        f" ({_format_qty(expired_qty, unit)} expired stock excluded from usable stock.)"
        if expired_qty > 0
        else ""
    )

    if (
        item.forecast_7d_qty is not None
        and math.isfinite(float(item.forecast_7d_qty))
        and float(item.forecast_7d_qty) >= 0
        and effective_history_days >= MIN_DAYS_FOR_ML
    ):
        avg_daily = float(item.forecast_7d_qty) / 7.0
        demand_source = "ml_forecast_7d"
    elif len(sales_history) > 0:
        avg_daily = sum(sales_history) / len(sales_history)
        demand_source = "historical_mean"
    elif item.product_reorder_level > 0:
        rop = _round_qty(item.product_reorder_level, unit, round_up=True)
        target = _round_qty(rop * 2, unit, round_up=True)
        if inventory_position <= rop:
            raw_order = max(target - inventory_position, 0.0)
            rec_qty = _apply_order_constraints(
                raw_order, unit, item.min_order_qty, item.order_multiple
            )
            status = "out_of_stock" if on_hand <= 0 else "reorder_now"
            explanation = (
                f"Not enough sales history yet to forecast demand. Using your saved reorder "
                f"level ({_format_qty(rop, unit)}) as a fallback. Usable stock is "
                f"{_format_qty(on_hand, unit)} with {_format_qty(on_order, unit)} on order "
                f"(inventory position {_format_qty(inventory_position, unit)}). "
                f"Suggested top-up: {_format_qty(rec_qty, unit)} — review before ordering."
                f"{expired_note}"
            )
            should_reorder = rec_qty > 0
        else:
            rec_qty = 0.0
            should_reorder = False
            if on_hand <= rop and on_order > 0:
                status = "covered_by_order"
                explanation = (
                    f"Not enough sales history yet; using your saved reorder level "
                    f"({_format_qty(rop, unit)}). On-hand stock is low ({_format_qty(on_hand, unit)}), "
                    f"but {_format_qty(on_order, unit)} already on order brings your inventory "
                    f"position to {_format_qty(inventory_position, unit)}. No new order needed."
                    f"{expired_note}"
                )
            else:
                status = "healthy"
                explanation = (
                    f"Not enough sales history yet; using your saved reorder level "
                    f"({_format_qty(rop, unit)}). Current inventory position "
                    f"({_format_qty(inventory_position, unit)}) is above the reorder point, "
                    f"so no order is needed.{expired_note}"
                )
        return ReorderRecommendation(
            product_id=item.product_id,
            product_name=item.product_name,
            unit=unit,
            status=status,
            demand_source="product_reorder_fallback",
            avg_daily_demand=0.0,
            lead_time_days=lead_time,
            safety_stock=0.0,
            reorder_point=rop,
            on_hand_stock=round(on_hand, 2),
            on_order_qty=round(on_order, 2),
            inventory_position=round(inventory_position, 2),
            target_stock_level=target,
            days_of_cover_on_hand=None,
            recommended_qty=rec_qty,
            should_reorder=should_reorder,
            explanation=explanation,
        )
    else:
        return ReorderRecommendation(
            product_id=item.product_id,
            product_name=item.product_name,
            unit=unit,
            status="insufficient_data",
            demand_source="none",
            avg_daily_demand=0.0,
            lead_time_days=lead_time,
            safety_stock=0.0,
            reorder_point=0.0,
            on_hand_stock=round(on_hand, 2),
            on_order_qty=round(on_order, 2),
            inventory_position=round(inventory_position, 2),
            target_stock_level=0.0,
            days_of_cover_on_hand=None,
            recommended_qty=0.0,
            should_reorder=False,
            explanation=(
                f"No sales history or reorder level is set for {item.product_name} yet. "
                f"Record sales or set a manual reorder level before auto-ordering."
                f"{expired_note}"
            ),
        )

    if avg_daily <= 0:
        return ReorderRecommendation(
            product_id=item.product_id,
            product_name=item.product_name,
            unit=unit,
            status="no_demand",
            demand_source=demand_source,
            avg_daily_demand=0.0,
            lead_time_days=lead_time,
            safety_stock=0.0,
            reorder_point=0.0,
            on_hand_stock=round(on_hand, 2),
            on_order_qty=round(on_order, 2),
            inventory_position=round(inventory_position, 2),
            target_stock_level=0.0,
            days_of_cover_on_hand=None,
            recommended_qty=0.0,
            should_reorder=False,
            explanation=(
                f"Recent average demand for {item.product_name} is 0 {unit}/day "
                f"(source: {demand_source}). No purchase recommended until demand resumes."
                f"{expired_note}"
            ),
        )

    if lead_time == 0:
        safety_stock = 0.0
        safety_note = "same-day delivery (0-day lead time, no lead-time buffer needed)"
    elif len(sales_history) >= MIN_DAYS_FOR_STD:
        daily_std = statistics.stdev(sales_history)
        safety_stock = item.service_z * daily_std * math.sqrt(lead_time)
        safety_note = f"95% buffer from {len(sales_history)}-day sales variation"
    else:
        safety_stock = avg_daily * 0.5 * math.sqrt(lead_time)
        safety_note = "conservative fallback buffer (fewer than 7 days of history)"

    reorder_point_raw = avg_daily * lead_time + safety_stock
    safety_stock_rounded = _round_qty(safety_stock, unit, round_up=True)
    reorder_point_rounded = _round_qty(reorder_point_raw, unit, round_up=True)

    target_stock_raw = reorder_point_raw + avg_daily * item.cover_days
    target_stock_rounded = _round_qty(target_stock_raw, unit, round_up=True)

    days_cover = round(on_hand / avg_daily, 1)

    source_label = (
        f"7-day ML forecast ({avg_daily:.2f} {unit}/day)"
        if demand_source == "ml_forecast_7d"
        else f"recent sales average ({avg_daily:.2f} {unit}/day, limited history)"
    )

    if inventory_position <= reorder_point_raw:
        raw_needed = max(target_stock_raw - inventory_position, 0.0)
        rec_qty = _apply_order_constraints(
            raw_needed, unit, item.min_order_qty, item.order_multiple
        )
        should_reorder = rec_qty > 0
        status = "out_of_stock" if on_hand <= 0 else "reorder_now"

        if on_hand <= 0:
            lead_msg = f"{item.product_name} is out of usable stock"
        else:
            lead_msg = (
                f"Inventory position ({_format_qty(inventory_position, unit)}) is at or below "
                f"the reorder point ({_format_qty(reorder_point_rounded, unit)})"
            )

        explanation = (
            f"{lead_msg}. Based on {source_label}, {lead_time}-day supplier lead time, "
            f"and {_format_qty(safety_stock_rounded, unit)} safety stock ({safety_note}). "
            f"Usable stock: {_format_qty(on_hand, unit)} (~{days_cover} days cover), "
            f"on order: {_format_qty(on_order, unit)}. "
            f"Order {_format_qty(rec_qty, unit)} to reach {_format_qty(target_stock_rounded, unit)} "
            f"(covers lead time + safety buffer + {item.cover_days} days of sales)."
            f"{expired_note}"
        )
    else:
        rec_qty = 0.0
        should_reorder = False
        if on_hand <= reorder_point_raw and on_order > 0:
            status = "covered_by_order"
            explanation = (
                f"On-hand stock ({_format_qty(on_hand, unit)}, ~{days_cover} days cover) is "
                f"below the reorder point ({_format_qty(reorder_point_rounded, unit)}), "
                f"but {_format_qty(on_order, unit)} already on order brings your inventory "
                f"position to {_format_qty(inventory_position, unit)}. Do not place a duplicate order."
                f"{expired_note}"
            )
        else:
            status = "healthy"
            explanation = (
                f"No order needed. Inventory position ({_format_qty(inventory_position, unit)}) "
                f"is safely above the reorder point ({_format_qty(reorder_point_rounded, unit)}), "
                f"using {source_label}, {lead_time}-day lead time, and "
                f"{_format_qty(safety_stock_rounded, unit)} safety stock. "
                f"Usable stock covers about {days_cover} days."
                f"{expired_note}"
            )

    return ReorderRecommendation(
        product_id=item.product_id,
        product_name=item.product_name,
        unit=unit,
        status=status,
        demand_source=demand_source,
        avg_daily_demand=round(avg_daily, 2),
        lead_time_days=lead_time,
        safety_stock=safety_stock_rounded,
        reorder_point=reorder_point_rounded,
        on_hand_stock=round(on_hand, 2),
        on_order_qty=round(on_order, 2),
        inventory_position=round(inventory_position, 2),
        target_stock_level=target_stock_rounded,
        days_of_cover_on_hand=days_cover,
        recommended_qty=rec_qty,
        should_reorder=should_reorder,
        explanation=explanation,
    )
