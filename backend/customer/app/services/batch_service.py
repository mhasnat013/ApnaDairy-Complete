"""Batch freshness categories (A/B/C) and near-expiry dynamic pricing.

Grading path — catalog products (used by marketplace_service.serialize_product): product
   rows carry no sensor readings, so the category comes from expiry math
   (freshness_days + shelf-life fraction) and ai_price is a near-expiry
   discount on the final price. The label is a freshness category, never
   an AI grade claim. The shelf-life fraction uses the realistic
   per-category shelf life in SHELF_LIFE_DAYS when the product category
   is known, else the product row's own made_on/expires_on span.

Why not the joblib models here: ai/model1 + ai/model2 are binary files
and cannot be served from this backend, and the iot-reading edge
function's predict action needs live sensor inputs (temperature, ph,
ec, tds) which catalog product rows do not carry. Wiring the models
needs his laptop (binary files) as a follow-up.
"""

from datetime import date
from typing import Any, Dict, Optional

# Realistic shelf life in days per product category. Keys are the DB
# product_category enum values. Lassi has no ordered value, so it falls
# back to the product row's own made_on/expires_on span.
SHELF_LIFE_DAYS = {
    "milk": 3,
    "yogurt": 7,
    "cream": 7,
    "butter": 30,
    "cheese": 30,
    "ghee": 180,
}

# Label-style spellings that map to an enum key above.
_SHELF_LIFE_ALIASES = {
    "desi ghee": "ghee",
    "desi_ghee": "ghee",
}


def shelf_life_days(category: Any) -> Optional[int]:
    """Shelf life in days for a product category, or None if unknown."""
    if category is None:
        return None
    key = str(category).strip().lower()
    key = _SHELF_LIFE_ALIASES.get(key, key)
    return SHELF_LIFE_DAYS.get(key)


def _shelf_span_days(
    category: Any, made_on: Any, expires_on: Any
) -> Optional[int]:
    """Denominator for the shelf-life fraction: the per-category shelf
    life when the category is known, else the product row's own
    made_on/expires_on span. Returns None when neither is known."""
    shelf = shelf_life_days(category)
    if shelf is not None:
        return shelf
    made = _parse_date(made_on)
    exp = _parse_date(expires_on)
    if made is not None and exp is not None and (exp - made).days > 0:
        return (exp - made).days
    return None


def _parse_date(value: Any) -> Optional[date]:
    if isinstance(value, date):
        return value
    if not value:
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except (ValueError, TypeError):
        return None


def _freshness_days(expires_on: Any) -> Optional[int]:
    exp = _parse_date(expires_on)
    if exp is None:
        return None
    return (exp - date.today()).days


def near_expiry_discount(freshness_days: Optional[int]) -> float:
    """Discount fraction applied as expiry approaches (0.0 = no discount)."""
    if freshness_days is None or freshness_days >= 3:
        return 0.0
    if freshness_days == 2:
        return 0.05
    if freshness_days == 1:
        return 0.10
    return 0.15


def categorize_product(
    freshness_days: Optional[int] = None,
    made_on: Any = None,
    expires_on: Any = None,
    final_price: Optional[float] = None,
    product_category: Any = None,
) -> Dict[str, Any]:
    """Freshness category + dynamic price for one catalog product row.

    Category: A = fresh, B = mid-life, C = near expiry, None = unknown
    dates (never invent a grade without dates). The shelf-life fraction
    is measured against the realistic per-category shelf life
    (SHELF_LIFE_DAYS) when product_category is known, else against the
    product row's own made_on/expires_on span.
    """
    if freshness_days is None:
        freshness_days = _freshness_days(expires_on)
    category: Optional[str] = None
    if freshness_days is not None:
        if freshness_days < 0:
            category = "C"
        else:
            fraction: Optional[float] = None
            span = _shelf_span_days(product_category, made_on, expires_on)
            if span is not None and span > 0:
                fraction = freshness_days / span
            if freshness_days >= 3 and (fraction is None or fraction >= 0.5):
                category = "A"
            elif freshness_days >= 1 and (fraction is None or fraction >= 0.2):
                category = "B"
            else:
                category = "C"
    ai_price: Optional[float] = None
    if final_price is not None:
        try:
            ai_price = round(
                float(final_price) * (1 - near_expiry_discount(freshness_days)), 2
            )
        except (TypeError, ValueError):
            ai_price = None
    return {"freshness_category": category, "ai_price": ai_price}
