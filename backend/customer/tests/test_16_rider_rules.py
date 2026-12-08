"""2026-12-09 rider rules — workflow steps, rider-info end, chat close,
multi-auth live. Same in-memory fake harness as test_15; the live
endpoint is exercised through its REAL auth dependency (patched
validate_supabase_jwt + fake client), not an override.
"""
import os

os.environ.setdefault("STAFF_API_KEY", "test-staff-key")

from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.api.v1 import rider_portal
from app.core.deps import get_current_customer
from app.main import app

RIDER_ID = "rider-1"
RIDER_AUTH = "auth-rider-1"
OTHER_RIDER_ID = "rider-2"
OTHER_AUTH = "auth-rider-2"
CUST_AUTH = "auth-cust-1"
OTHER_CUST_AUTH = "auth-cust-2"
STAFF_KEY = "test-staff-key"


# ---------------------------------------------------------------- fake client

class _Resp:
    def __init__(self, data):
        self.data = data


class _FakeTable:
    def __init__(self, store):
        self._store = store
        self._eqs: dict[str, Any] = {}
        self._nulls: set[str] = set()
        self._ins: dict[str, set] = {}
        self._order = None
        self._limit = None
        self._updates = None
        self._insert_row = None

    def select(self, *_a, **_k):
        return self

    def eq(self, key, value):
        self._eqs[key] = value
        return self

    def is_(self, key, value):
        if value == "null":
            self._nulls.add(key)
        return self

    def in_(self, key, values):
        self._ins[key] = set(values)
        return self

    def order(self, col, desc=False):
        self._order = (col, desc)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def update(self, values):
        self._updates = values
        return self

    def insert(self, row):
        self._insert_row = dict(row)
        return self

    def execute(self):
        if self._insert_row is not None:
            row = dict(self._insert_row)
            row.setdefault("id", f"new-{len(self._store) + 1}")
            self._store[row["id"]] = row
            return _Resp([dict(row)])
        rows = [
            r
            for r in self._store.values()
            if all(r.get(k) == v for k, v in self._eqs.items())
            and all(r.get(k) is None for k in self._nulls)
            and all(r.get(k) in vals for k, vals in self._ins.items())
        ]
        if self._updates is not None:
            for r in rows:
                r.update(self._updates)
            return _Resp([dict(r) for r in rows])
        if self._order:
            col, desc = self._order
            rows.sort(key=lambda r: r.get(col) or "", reverse=desc)
        if self._limit is not None:
            rows = rows[: self._limit]
        return _Resp([dict(r) for r in rows])


class _FakeClient:
    def __init__(self, tables):
        self._tables = {name: {r["id"]: dict(r) for r in rows} for name, rows in tables.items()}

    def table(self, name):
        return _FakeTable(self._tables.setdefault(name, {}))


# ---------------------------------------------------------------- fixtures

def _rider_profile(rider_id=RIDER_ID, auth=RIDER_AUTH, **kw):
    row = {
        "id": rider_id,
        "auth_user_id": auth,
        "full_name": "Bilal Ahmed",
        "phone": "03001234567",
        "whatsapp_number": "03001234567",
        "email": "rider@test.pk",
        "bike_model": "Suzuki GD 110",
        "bike_plate": "ICT-123",
        "city": "Islamabad",
        "verification_status": "approved",
        "is_online": True,
        "created_at": "2026-12-01T00:00:00+00:00",
        "updated_at": "2026-12-01T00:00:00+00:00",
    }
    row.update(kw)
    return row


def _order(order_id="ord-1", **kw):
    row = {
        "id": order_id,
        "customer_id": "cust-1",
        "status": "preparing",
        "fulfilment_type": "delivery",
        "distance_km": 6.5,
        "delivery_fee": 97.5,
        "total_amount": 1250.0,
        "payment_method": "cod",
        "web_order_id": "web-1",
        "address_id": "addr-1",
        "delivery_address": "House 12, Street 4, G-9/1, Islamabad",
        "created_at": "2026-12-09T00:00:00+00:00",
    }
    row.update(kw)
    return row


def _delivery(delivery_id="del-1", order_id="ord-1", **kw):
    row = {
        "id": delivery_id,
        "order_id": order_id,
        "customer_id": "cust-1",
        "rider_id": None,
        "rider_name": None,
        "rider_phone": None,
        "vehicle_label": None,
        "vehicle_plate": None,
        "status": "pending",
        "current_latitude": None,
        "current_longitude": None,
        "location_updated_at": None,
        "updated_at": "2026-12-09T00:00:00+00:00",
        "delivery_code": "4821",
        "messages": [],
        "events": [],
        "assigned_at": "2026-12-09T00:00:00+00:00",
        "created_at": "2026-12-09T00:00:00+00:00",
    }
    row.update(kw)
    return row


def _customer(customer_id="cust-1", auth=CUST_AUTH, **kw):
    row = {
        "id": customer_id,
        "auth_user_id": auth,
        "first_name": "Ayesha",
        "last_name": "Khan",
        "phone": "03019876543",
    }
    row.update(kw)
    return row


@pytest.fixture()
def client():
    tables = {
        "rider_profiles": [_rider_profile()],
        "customer_deliveries": [_delivery()],
        "rides": [],
        "customer_orders": [_order()],
        "customer_profiles": [_customer()],
        "customer_order_items": [
            {"id": "li-1", "order_id": "ord-1", "product_name": "Fresh Milk", "quantity": 2},
        ],
        "customer_addresses": [
            {"id": "addr-1", "customer_id": "cust-1", "latitude": 33.6844, "longitude": 73.0479}
        ],
        "rider_offer_declines": [],
        "customer_notifications": [],
    }
    fake = _FakeClient(tables)
    jwt_sub = {"sub": RIDER_AUTH}
    patches = [
        patch("app.services.rider_portal_service.get_mobile_client", return_value=fake),
        patch("app.services.rider_service.get_mobile_client", return_value=fake),
        patch("app.services.staff_service.get_mobile_client", return_value=fake),
        patch("app.api.v1.rider_portal.get_mobile_client", return_value=fake),
        patch(
            "app.api.v1.rider_portal.validate_supabase_jwt",
            side_effect=lambda token: {"sub": jwt_sub["sub"], "email": "u@test.pk"},
        ),
        patch("app.services.rider_portal_service.customer_order_number", return_value=7),
        patch(
            "app.services.rider_portal_service._sync_mirror_status",
            side_effect=lambda web_id, status: None,
        ),
    ]
    for p in patches:
        p.start()
    app.dependency_overrides[rider_portal.get_current_rider] = lambda: {
        "auth_user_id": RIDER_AUTH,
        "email": "rider@test.pk",
    }
    app.dependency_overrides[get_current_customer] = lambda: "cust-1"
    yield TestClient(app, raise_server_exceptions=False), fake, jwt_sub
    for p in patches:
        p.stop()
    app.dependency_overrides.clear()


def _deliver(client, ride_id):
    """Drive an accepted ride to delivered (code 4821 on del-1)."""
    tc, fake, _ = client
    r = tc.post(f"/api/v1/rider/rides/{ride_id}/status", json={"status": "picked_up"})
    assert r.status_code == 200, r.text
    r = tc.post(f"/api/v1/rider/rides/{ride_id}/status", json={"status": "on_the_way"})
    assert r.status_code == 200, r.text
    r = tc.post(
        f"/api/v1/rider/rides/{ride_id}/status",
        json={"status": "delivered", "delivery_code": "4821"},
    )
    assert r.status_code == 200, r.text
    return r.json()


def _accepted_ride(client):
    tc, fake, _ = client
    r = tc.post("/api/v1/rider/incoming/ord-1/accept")
    assert r.status_code == 200, r.text
    return tc, fake, r.json()["id"]


# ---------------------------------------------------------------- rule 1: steps

def test_ride_steps_follow_the_flow(client):
    tc, fake, ride_id = _accepted_ride(client)
    r = tc.get("/api/v1/rider/current")
    assert r.status_code == 200, r.text
    body = r.json()
    assert [s["key"] for s in body["steps"]] == [
        "placed", "accepted", "picked_up", "on_the_way", "delivered",
    ]
    assert body["current_step"] == "accepted"
    r = tc.post(f"/api/v1/rider/rides/{ride_id}/status", json={"status": "picked_up"})
    assert r.json()["current_step"] == "picked_up"
    r = tc.post(f"/api/v1/rider/rides/{ride_id}/status", json={"status": "on_the_way"})
    assert r.json()["current_step"] == "on_the_way"
    r = tc.post(
        f"/api/v1/rider/rides/{ride_id}/status",
        json={"status": "delivered", "delivery_code": "4821"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["current_step"] == "delivered"
    assert [s["key"] for s in body["steps"]] == [
        "placed", "accepted", "picked_up", "on_the_way", "delivered",
    ]


def test_cancelled_ride_steps_include_cancelled(client):
    tc, fake, ride_id = _accepted_ride(client)
    r = tc.post(
        f"/api/v1/rider/rides/{ride_id}/status",
        json={"status": "cancelled", "cancel_reason": "Bike broke down"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["current_step"] == "cancelled"
    assert [s["key"] for s in body["steps"]][-1] == "cancelled"
    # Customer delivery view agrees (cancelled event drives the step).
    r = tc.get("/api/v1/rider/order/ord-1")
    assert r.status_code == 200, r.text
    assert r.json()["current_step"] == "cancelled"


def test_customer_delivery_out_steps_while_active(client):
    tc, fake, ride_id = _accepted_ride(client)
    r = tc.get("/api/v1/rider/order/ord-1")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["current_step"] == "accepted"
    assert [s["key"] for s in body["steps"]] == [
        "placed", "accepted", "picked_up", "on_the_way", "delivered",
    ]
    assert body["chat_closed"] is False
    assert body["rider"]["name"] == "Bilal Ahmed"


# ------------------------------------------------- rule 2: rider info ends

def test_delivered_live_nulls_rider_fields(client):
    tc, fake, ride_id = _accepted_ride(client)
    r = tc.post(
        f"/api/v1/rider/rides/{ride_id}/location",
        json={"latitude": 33.7, "longitude": 73.06},
    )
    assert r.status_code == 200, r.text
    _deliver(client, ride_id)
    r = tc.get(
        f"/api/v1/rider/rides/{ride_id}/live",
        headers={"Authorization": "Bearer rider-token"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["rider_latitude"] is None
    assert body["rider_longitude"] is None
    assert body["rider_updated_at"] is None
    assert body["ride"]["live_latitude"] is None
    assert body["ride"]["live_longitude"] is None
    assert body["ride"]["live_updated_at"] is None
    # Customer coordinates are not rider info: still served.
    assert body["customer_latitude"] == 33.6844
    assert body["customer_longitude"] == 73.0479
    assert body["ride"]["current_step"] == "delivered"


def test_delivered_customer_view_nulls_rider_and_closes_chat(client):
    tc, fake, ride_id = _accepted_ride(client)
    _deliver(client, ride_id)
    r = tc.get("/api/v1/rider/order/ord-1")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["rider"] is None
    assert body["live"] == {"latitude": None, "longitude": None}
    assert body["live_updated_at"] is None
    assert body["messages"] == []
    assert body["chat_closed"] is True
    assert body["current_step"] == "delivered"


# ------------------------------------------------- rule 3: chat closes

def test_chat_purged_and_closed_on_delivery(client):
    tc, fake, ride_id = _accepted_ride(client)
    # Chat works while the ride is active, both sides.
    r = tc.post(
        f"/api/v1/rider-portal/rides/{ride_id}/messages",
        json={"text": "I am on my way"},
    )
    assert r.status_code == 200, r.text
    r = tc.post("/api/v1/rider/deliveries/del-1/message", json={"text": "Ok, thanks"})
    assert r.status_code == 200, r.text
    assert len(fake._tables["customer_deliveries"]["del-1"]["messages"]) == 2
    _deliver(client, ride_id)
    # Messages are gone from the row itself.
    assert fake._tables["customer_deliveries"]["del-1"]["messages"] == []
    # Rider read: closed + empty.
    r = tc.get(f"/api/v1/rider-portal/rides/{ride_id}/messages")
    assert r.status_code == 200, r.text
    assert r.json() == {"messages": [], "chat_closed": True}
    # Nobody can send any more: rider, customer, staff all get 410.
    r = tc.post(
        f"/api/v1/rider-portal/rides/{ride_id}/messages",
        json={"text": "Hello again"},
    )
    assert r.status_code == 410, r.text
    r = tc.post("/api/v1/rider/deliveries/del-1/message", json={"text": "Hello"})
    assert r.status_code == 410, r.text
    r = tc.post(
        "/api/v1/staff/deliveries/del-1/message",
        headers={"X-Staff-Key": STAFF_KEY},
        json={"text": "Staff hello"},
    )
    assert r.status_code == 410, r.text


# ------------------------------------------------- rule 4: multi-auth live

def test_live_readable_by_rider_customer_and_staff(client):
    tc, fake, ride_id = _accepted_ride(client)
    # Rider (own ride, JWT).
    r = tc.get(
        f"/api/v1/rider/rides/{ride_id}/live",
        headers={"Authorization": "Bearer rider-token"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["ride"]["id"] == ride_id
    # Customer who owns the order (JWT).
    _, _, jwt_sub = client
    jwt_sub["sub"] = CUST_AUTH
    r = tc.get(
        f"/api/v1/rider/rides/{ride_id}/live",
        headers={"Authorization": "Bearer customer-token"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["ride"]["id"] == ride_id
    # Staff/manager (X-Staff-Key, no Bearer).
    r = tc.get(
        f"/api/v1/rider/rides/{ride_id}/live",
        headers={"X-Staff-Key": STAFF_KEY},
    )
    assert r.status_code == 200, r.text
    assert r.json()["ride"]["id"] == ride_id


def test_live_rejects_wrong_caller(client):
    tc, fake, ride_id = _accepted_ride(client)
    _, _, jwt_sub = client
    # No auth at all.
    r = tc.get(f"/api/v1/rider/rides/{ride_id}/live")
    assert r.status_code == 401, r.text
    # Wrong staff key.
    r = tc.get(
        f"/api/v1/rider/rides/{ride_id}/live",
        headers={"X-Staff-Key": "wrong-key"},
    )
    assert r.status_code == 403, r.text
    # Another customer does not own the order.
    jwt_sub["sub"] = OTHER_CUST_AUTH
    fake._tables["customer_profiles"]["cust-2"] = _customer("cust-2", OTHER_CUST_AUTH)
    r = tc.get(
        f"/api/v1/rider/rides/{ride_id}/live",
        headers={"Authorization": "Bearer other-customer-token"},
    )
    assert r.status_code == 404, r.text
    # Another rider does not own the ride.
    jwt_sub["sub"] = OTHER_AUTH
    fake._tables["rider_profiles"][OTHER_RIDER_ID] = _rider_profile(
        OTHER_RIDER_ID, OTHER_AUTH
    )
    r = tc.get(
        f"/api/v1/rider/rides/{ride_id}/live",
        headers={"Authorization": "Bearer other-rider-token"},
    )
    assert r.status_code == 404, r.text
