"""Order story: separate pickup code, manager payment view, rider
new-request notifications, COD breakdown fields."""
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from app.services import rider_portal_service, staff_service
from tests.test_15_rider_dispatch import _FakeClient, _customer, _delivery, _order, _ride


def _fake():
    order = _order(customer_checkout={
        "payment_method": "jazzcash", "delivery_code": "4821", "pickup_code": "7315",
        "payment_details": {"method": "jazzcash", "sender_name": "Ayesha",
                            "sender_number": "03019876543", "amount": "1347",
                            "account": "03001234567", "tracking_id": "TXN1",
                            "status": "pending"},
    })
    return _FakeClient({
        "rider_profiles": [], "rides": [_ride()],
        "customer_deliveries": [_delivery(pickup_code="7315")],
        "customer_orders": [order], "customer_profiles": [_customer()],
        "customer_order_items": [], "customer_addresses": [],
        "rider_offer_declines": [], "customer_notifications": [],
        "customer_payments": [{"id": "pay-1", "order_id": "ord-1",
                               "customer_id": "cust-1", "amount": 1347.5,
                               "method": "jazzcash", "status": "submitted",
                               "receipt_path": "cust-1/pay-1.jpg",
                               "created_at": "2026-12-09T00:00:00+00:00"}],
    })


def _patches(fake):
    return [
        patch("app.services.rider_portal_service.get_mobile_client", return_value=fake),
        patch("app.services.rider_service.get_mobile_client", return_value=fake),
        patch("app.services.staff_service.get_mobile_client", return_value=fake),
        patch("app.services.payment_service.receipt_signed_url", return_value="https://signed/receipt.jpg"),
        patch("app.services.rider_portal_service._sync_mirror_status", return_value=None),
        patch("app.services.rider_portal_service.customer_order_number", return_value=7),
    ]


def test_pickup_code_wrong_then_right():
    fake = _fake()
    for p in _patches(fake):
        p.start()
    try:
        with pytest.raises(HTTPException) as exc:
            rider_portal_service.update_ride_status("rider-1", "ride-1", "picked_up", pickup_code="0000")
        assert exc.value.status_code == 422
        # Delivery code does NOT work as pickup code (separate codes).
        with pytest.raises(HTTPException):
            rider_portal_service.update_ride_status("rider-1", "ride-1", "picked_up", pickup_code="4821")
        out = rider_portal_service.update_ride_status("rider-1", "ride-1", "picked_up", pickup_code="7315")
        assert out["status"] == "picked_up"
        assert "pickup_code" not in out  # never leaked to rider payload
    finally:
        for p in _patches(fake):
            p.stop()


def test_manager_payment_pending_view_and_cod_breakdown():
    fake = _fake()
    for p in _patches(fake):
        p.start()
    try:
        items = staff_service.list_payments("payment_pending")["items"]
        assert len(items) == 1
        assert items[0]["receipt_url"] == "https://signed/receipt.jpg"
        assert items[0]["payment_details"]["tracking_id"] == "TXN1"
        assert items[0]["payment_tab"] == "payment_pending"
        view0 = staff_service._payment_view(fake._tables["customer_orders"]["ord-1"])
        assert view0["pickup_code"] == "7315"
        assert view0["delivery_code"] == "4821"
        assert view0["receipt_url"] == "https://signed/receipt.jpg"
        # COD breakdown math on a COD order.
        cod = _order("ord-2", customer_checkout={"payment_method": "cod"})
        view = staff_service._payment_view(cod)
        assert view["order_price"] == 1250.0
        assert view["ride_price"] == 97.5
        assert view["cash_to_collect"] == 1347.5
    finally:
        for p in _patches(fake):
            p.stop()


def test_rider_notifications_include_new_request():
    fake = _fake()
    fake._tables["rides"] = {}
    for p in _patches(fake):
        p.start()
    try:
        notes = rider_portal_service.list_notifications("rider-1")
        assert notes and notes[0]["type"] == "new_request"
        assert "Ayesha Khan" in notes[0]["message"]
    finally:
        for p in _patches(fake):
            p.stop()
