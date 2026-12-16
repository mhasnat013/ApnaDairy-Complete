"""Dynamic (near-expiry AI) pricing is actually charged.

Charged unit price single source of truth:
batch_service.charged_unit_price / charged_price_for_product, used by
cart snapshots + cart totals, checkout/order totals (dues/COD/JazzCash
derive from order total) and marketplace charged_price display.

Example product: price 768, discount 54% -> final_price 353.28.
2 days left -> charged 335.62 (5% near-expiry markdown).
Fresh (>=3 days) -> charged 353.28. Expired -> still blocked.
"""

from datetime import datetime, timedelta, timezone

from app.services import batch_service, cart_service, marketplace_service, order_service

PKT = timezone(timedelta(hours=5))


def _product(days_left):
    expires = (datetime.now(PKT).date() + timedelta(days=days_left)).isoformat()
    return {
        "id": "p-ghee",
        "name": "Desi Ghee",
        "category": "ghee",
        "unit": "kg",
        "price": 768,
        "discount_pct": 54,
        "expires_on": expires,
        "is_available": True,
        "area_manager_id": "mgr-1",
    }


def test_near_expiry_charges_ai_price():
    product = _product(2)
    assert batch_service.final_unit_price(768, 54) == 353.28
    assert batch_service.charged_price_for_product(product) == 335.62
    assert cart_service._snapshot_price(product) == 335.62
    assert order_service._snapshot_price(product) == 335.62


def test_expires_today_charges_15_percent_markdown():
    assert batch_service.charged_price_for_product(_product(0)) == 300.29


def test_fresh_product_charges_final_price():
    product = _product(5)
    assert batch_service.charged_price_for_product(product) == 353.28
    assert cart_service._snapshot_price(product) == 353.28
    assert order_service._snapshot_price(product) == 353.28


def test_no_expiry_charges_final_price():
    product = _product(2)
    product["expires_on"] = None
    assert batch_service.charged_price_for_product(product) == 353.28


def test_expired_still_blocked():
    product = _product(-1)
    assert order_service._is_expired(product) is True
    assert cart_service._is_available(product) is False


def test_marketplace_charged_price_matches_checkout():
    near = marketplace_service.serialize_product(_product(2))
    assert near["final_price"] == 353.28
    assert near["ai_price"] == 335.62
    assert near["charged_price"] == 335.62
    fresh = marketplace_service.serialize_product(_product(5))
    assert fresh["charged_price"] == fresh["final_price"] == 353.28
