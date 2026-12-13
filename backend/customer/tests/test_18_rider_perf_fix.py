"""Rider performance 500 fix + delivered flips customer_orders.

Regression: get_performance() called list_available_rides(), which sent
customer_deliveries.status=in.(pending,accepted,preparing,dispatched)
to PostgREST. accepted/preparing are ORDER statuses; the deliveries
status column rejects them at the DB level, so the query raised and
GET /rider-portal/performance 500'd even for a rider with zero rides
(and GET /rider/incoming with it). The fake below reproduces that DB
behaviour: any status in_() filter on customer_deliveries carrying a
value outside the delivery-status domain raises, like Postgres.

Also: a rider-delivered ride must flip customer_orders.status to
'delivered' (else a delivered COD order counts as unpaid dues forever).
"""
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.api.v1 import rider_portal
from app.main import app

RIDER_ID = "rider-1"
RIDER_AUTH = "auth-rider-1"
# Delivery-row status domain in the real DB (accepted/preparing are not
# delivery statuses and are rejected by the column).
DELIVERY_STATUSES = {"pending", "assigned", "dispatched", "delivered", "cancelled"}


class _Resp:
    def __init__(self, data):
        self.data = data


class _FakeTable:
    def __init__(self, name, store):
        self._name = name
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
        if self._name == "customer_deliveries" and key == "status":
            bad = set(values) - DELIVERY_STATUSES
            if bad:
                raise Exception(
                    f'invalid input value for enum delivery_status: "{sorted(bad)[0]}"'
                )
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
        self._tables = {
            name: {r["id"]: dict(r) for r in rows} for name, rows in tables.items()
        }

    def table(self, name):
        return _FakeTable(name, self._tables.setdefault(name, {}))


def _tables(**over):
    tables = {
        "rider_profiles": [
            {
                "id": RIDER_ID,
                "auth_user_id": RIDER_AUTH,
                "full_name": "Demo Rider",
                "phone": "03001234567",
                "whatsapp_number": "03001234567",
                "email": "rider@test.pk",
                "bike_model": "Honda CD 70",
                "bike_plate": "ICT-123",
                "city": "Islamabad",
                "verification_status": "approved",
                "is_online": True,
                "created_at": "2026-12-09T00:00:00+00:00",
                "updated_at": "2026-12-09T00:00:00+00:00",
            }
        ],
        "customer_deliveries": [
            {
                "id": "del-1",
                "order_id": "ord-1",
                "customer_id": "cust-1",
                "rider_id": None,
                "status": "pending",
                "delivery_code": "4821",
                "messages": [],
                "events": [],
                "assigned_at": "2026-12-13T00:00:00+00:00",
                "created_at": "2026-12-13T00:00:00+00:00",
            }
        ],
        "rides": [],
        "customer_orders": [
            {
                "id": "ord-1",
                "customer_id": "cust-1",
                "status": "preparing",
                "fulfilment_type": "delivery",
                "distance_km": 5.0,
                "delivery_fee": 150.0,
                "total_amount": 1000.0,
                "payment_method": "cod",
                "web_order_id": "web-1",
                "delivery_address": "House 1, G-9, Islamabad",
                "created_at": "2026-12-13T00:00:00+00:00",
            }
        ],
        "customer_profiles": [
            {"id": "cust-1", "first_name": "Bilal", "last_name": "Ahmed", "phone": "0300"}
        ],
        "customer_order_items": [
            {"id": "li-1", "order_id": "ord-1", "product_name": "Butter", "quantity": 1}
        ],
        "rider_offer_declines": [],
        "customer_notifications": [],
    }
    tables.update(over)
    return tables


@pytest.fixture()
def client():
    fake = _FakeClient(_tables())
    patches = [
        patch("app.services.rider_portal_service.get_mobile_client", return_value=fake),
        patch("app.services.rider_service.get_mobile_client", return_value=fake),
        patch("app.services.staff_service.get_mobile_client", return_value=fake),
        patch("app.services.rider_portal_service.customer_order_number", return_value=3),
        patch("app.services.rider_portal_service._sync_mirror_status", return_value=None),
    ]
    for p in patches:
        p.start()
    app.dependency_overrides[rider_portal.get_current_rider] = lambda: {
        "auth_user_id": RIDER_AUTH,
        "email": "rider@test.pk",
    }
    yield TestClient(app, raise_server_exceptions=False), fake
    for p in patches:
        p.stop()
    app.dependency_overrides.clear()


def test_performance_zero_rides_does_not_500(client):
    tc, _ = client
    r = tc.get("/api/v1/rider-portal/performance")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["delivered_count"] == 0
    assert body["available_count"] == 1  # the pending unassigned offer


def test_incoming_lists_pending_offer(client):
    tc, _ = client
    r = tc.get("/api/v1/rider/incoming")
    assert r.status_code == 200, r.text
    assert [o["order_id"] for o in r.json()] == ["ord-1"]


def test_performance_survives_bad_offer_row(client):
    tc, fake = client
    # Legacy row: customer_checkout stored as a string, not a dict.
    fake._tables["customer_orders"]["ord-1"]["customer_checkout"] = "not-a-dict"
    fake._tables["customer_orders"]["ord-1"]["fulfilment_type"] = None
    r = tc.get("/api/v1/rider-portal/performance")
    assert r.status_code == 200, r.text


def test_delivered_ride_flips_customer_order_status(client):
    tc, fake = client
    fake._tables["rides"]["ride-1"] = {
        "id": "ride-1",
        "rider_id": RIDER_ID,
        "order_id": "ord-1",
        "delivery_id": "del-1",
        "status": "on_the_way",
        "created_at": "2026-12-13T00:10:00+00:00",
        "updated_at": "2026-12-13T00:10:00+00:00",
    }
    fake._tables["customer_deliveries"]["del-1"]["rider_id"] = RIDER_ID
    fake._tables["customer_deliveries"]["del-1"]["status"] = "dispatched"
    r = tc.post(
        "/api/v1/rider/rides/ride-1/status",
        json={"status": "delivered", "delivery_code": "4821"},
    )
    assert r.status_code == 200, r.text
    assert fake._tables["rides"]["ride-1"]["status"] == "delivered"
    assert fake._tables["customer_deliveries"]["del-1"]["status"] == "delivered"
    assert fake._tables["customer_deliveries"]["del-1"]["messages"] == []
    # The fix: the order itself is delivered, so COD dues clear.
    assert fake._tables["customer_orders"]["ord-1"]["status"] == "delivered"
