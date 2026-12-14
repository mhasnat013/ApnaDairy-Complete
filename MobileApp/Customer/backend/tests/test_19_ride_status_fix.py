"""Ride-status fix batch (live-verified bugs, 2026-12-13).

1. picked_up 500: update_ride_status wrote
   customer_deliveries.status='dispatched', which the
   customer_delivery_status enum rejects (same enum that lacked
   'pending'). The fake below enforces that enum on writes, like
   Postgres: picked_up must still return 200 (event lands, status
   column write fails open) and the ride must advance.
2. customer_orders.status never advanced during an active ride:
   accept -> accepted, picked_up/on_the_way -> dispatched,
   delivered -> delivered, rank-guarded (never regress, never touch
   cancelled/rejected), cancel reverts accepted -> pending.
3. Rider payloads: pickup_address / delivery_address / drop_address /
   payment_method were null — payment_method + address live in the
   checkout JSON, pickup is the web area_managers shop row.
4. Current-ride selection: active statuses only, newest first, a
   stale row with NULL created_at must not surface as current.
5. Sweep smoke: availability/incoming/accept/decline/current/status/
   location/live/performance/chat/notifications/me all answer.
"""
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.api.v1 import rider_portal
from app.main import app
from app.services import rider_portal_service

RIDER_ID = "rider-1"
RIDER_AUTH = "auth-rider-1"
# Real delivery-status enum domain (no 'dispatched' — that is the bug).
DELIVERY_STATUSES = {"pending", "assigned", "delivered", "cancelled"}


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

    def _check_enum(self, values):
        if self._name == "customer_deliveries" and "status" in values:
            if values["status"] not in DELIVERY_STATUSES:
                raise Exception(
                    "invalid input value for enum customer_delivery_status: "
                    f"\"{values['status']}\""
                )

    def execute(self):
        if self._insert_row is not None:
            self._check_enum(self._insert_row)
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
            self._check_enum(self._updates)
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
                "area_manager_id": "mgr-1",
                "address_id": "addr-1",
                "status": "pending",
                "fulfilment_type": "delivery",
                "distance_km": 5.0,
                "delivery_fee": 150.0,
                "total_amount": 935.0,
                "web_order_id": "web-1",
                # Real shape: no payment_method/delivery_address
                # columns — both live in the checkout JSON.
                "customer_checkout": {
                    "payment_method": "cod",
                    "fulfilment_type": "delivery",
                    "address_snapshot": {
                        "label": "Home",
                        "address_line": "House 12, Street 3, G-9/2",
                        "city": "Islamabad",
                        "latitude": 33.69,
                        "longitude": 73.03,
                    },
                },
                "created_at": "2026-12-13T00:00:00+00:00",
            }
        ],
        "customer_profiles": [
            {"id": "cust-1", "first_name": "Omar", "last_name": "Khalid", "phone": "0300"}
        ],
        "customer_addresses": [
            {
                "id": "addr-1",
                "customer_id": "cust-1",
                "label": "Home",
                "address_line": "House 12, Street 3, G-9/2",
                "city": "Islamabad",
                "latitude": 33.69,
                "longitude": 73.03,
            }
        ],
        "customer_order_items": [
            {"id": "li-1", "order_id": "ord-1", "product_name": "Desi Ghee", "quantity": 1}
        ],
        "rider_offer_declines": [],
        "customer_notifications": [],
        "rider_documents": [],
    }
    tables.update(over)
    return tables


def _web_tables():
    return {
        "area_managers": [
            {
                "id": "mgr-1",
                "center_name": "Tariq Milk Centre",
                "address": "Shop 4, G-9 Markaz",
                "city": "Islamabad",
                "latitude": 33.68,
                "longitude": 73.02,
            }
        ]
    }


@pytest.fixture()
def client():
    fake = _FakeClient(_tables())
    web = _FakeClient(_web_tables())
    rider_portal_service._SHOP_ADDRESS_CACHE.clear()
    patches = [
        patch("app.services.rider_portal_service.get_mobile_client", return_value=fake),
        patch("app.services.rider_portal_service.get_web_client", return_value=web),
        patch("app.services.rider_service.get_mobile_client", return_value=fake),
        patch("app.services.rider_portal_service.customer_order_number", return_value=15),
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
    rider_portal_service._SHOP_ADDRESS_CACHE.clear()


def _accept(tc):
    r = tc.post("/api/v1/rider/incoming/ord-1/accept")
    assert r.status_code == 200, r.text
    return r.json()


# ---------------------------------------------------------- bug 3 payloads

def test_incoming_payload_fields_populated(client):
    tc, _ = client
    r = tc.get("/api/v1/rider/incoming")
    assert r.status_code == 200, r.text
    offer = r.json()[0]
    assert offer["pickup_address"] == "Tariq Milk Centre, Shop 4, G-9 Markaz, Islamabad"
    assert offer["delivery_address"] == "House 12, Street 3, G-9/2, Islamabad"
    assert offer["drop_address"] == offer["delivery_address"]
    assert offer["payment_method"] == "cod"


def test_current_payload_fields_populated(client):
    tc, _ = client
    ride = _accept(tc)
    assert ride["pickup_address"] == "Tariq Milk Centre, Shop 4, G-9 Markaz, Islamabad"
    assert ride["delivery_address"] == "House 12, Street 3, G-9/2, Islamabad"
    assert ride["payment_method"] == "cod"
    r = tc.get("/api/v1/rider/current")
    assert r.status_code == 200, r.text
    assert r.json()["id"] == ride["id"]
    assert r.json()["payment_method"] == "cod"


# ------------------------------------------- bugs 1+2 status flow end to end

def test_full_ride_flow_statuses_and_order_sync(client):
    tc, fake = client
    ride = _accept(tc)
    # Accept advances the customer order pending -> accepted.
    assert fake._tables["customer_orders"]["ord-1"]["status"] == "accepted"

    # picked_up: delivery status='dispatched' is enum-rejected by the
    # fake (the live bug) — the endpoint must still return 200, the
    # timeline event must land, and the order must advance.
    r = tc.post(f"/api/v1/rider/rides/{ride['id']}/status", json={"status": "picked_up"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "picked_up"
    assert fake._tables["rides"][ride["id"]]["status"] == "picked_up"
    events = fake._tables["customer_deliveries"]["del-1"]["events"]
    assert any(e.get("status") == "dispatched" for e in events)
    assert fake._tables["customer_orders"]["ord-1"]["status"] == "dispatched"

    r = tc.post(f"/api/v1/rider/rides/{ride['id']}/status", json={"status": "on_the_way"})
    assert r.status_code == 200, r.text
    assert fake._tables["customer_orders"]["ord-1"]["status"] == "dispatched"

    r = tc.post(
        f"/api/v1/rider/rides/{ride['id']}/status",
        json={"status": "delivered", "delivery_code": "4821"},
    )
    assert r.status_code == 200, r.text
    assert fake._tables["customer_orders"]["ord-1"]["status"] == "delivered"
    assert fake._tables["customer_deliveries"]["del-1"]["status"] == "delivered"
    assert fake._tables["customer_deliveries"]["del-1"]["messages"] == []
    # No active ride remains current.
    assert tc.get("/api/v1/rider/current").json() is None


def test_order_status_never_regresses(client):
    tc, fake = client
    # Manager already moved it to preparing before the rider accepts.
    fake._tables["customer_orders"]["ord-1"]["status"] = "preparing"
    ride = _accept(tc)
    assert fake._tables["customer_orders"]["ord-1"]["status"] == "preparing"
    r = tc.post(f"/api/v1/rider/rides/{ride['id']}/status", json={"status": "picked_up"})
    assert r.status_code == 200, r.text
    assert fake._tables["customer_orders"]["ord-1"]["status"] == "dispatched"


def test_cancel_reverts_accepted_order_to_pending(client):
    tc, fake = client
    ride = _accept(tc)
    assert fake._tables["customer_orders"]["ord-1"]["status"] == "accepted"
    r = tc.post(
        f"/api/v1/rider/rides/{ride['id']}/status",
        json={"status": "cancelled", "cancel_reason": "Bike problem"},
    )
    assert r.status_code == 200, r.text
    assert fake._tables["customer_orders"]["ord-1"]["status"] == "pending"
    # Delivery freed for another rider.
    assert fake._tables["customer_deliveries"]["del-1"]["rider_id"] is None


# ------------------------------------------------- current-ride selection

def test_current_is_newest_active_not_stale(client):
    tc, fake = client
    fake._tables["rides"] = {
        # Stale accepted row, NULL created_at (Postgres DESC would
        # surface it first) and a completed row — neither is current.
        "ride-stale": {
            "id": "ride-stale", "rider_id": RIDER_ID, "order_id": "ord-1",
            "delivery_id": "del-1", "status": "accepted",
            "created_at": None, "accepted_at": None, "updated_at": None,
        },
        "ride-done": {
            "id": "ride-done", "rider_id": RIDER_ID, "order_id": "ord-1",
            "delivery_id": "del-1", "status": "delivered",
            "created_at": "2026-12-13T09:00:00+00:00",
            "updated_at": "2026-12-13T09:30:00+00:00",
        },
        "ride-live": {
            "id": "ride-live", "rider_id": RIDER_ID, "order_id": "ord-1",
            "delivery_id": "del-1", "status": "on_the_way",
            "created_at": "2026-12-13T08:00:00+00:00",
            "accepted_at": "2026-12-13T08:00:00+00:00",
            "updated_at": "2026-12-13T08:20:00+00:00",
        },
    }
    fake._tables["customer_deliveries"]["del-1"]["rider_id"] = RIDER_ID
    for path in ("/api/v1/rider/current", "/api/v1/rider-portal/rides/active"):
        r = tc.get(path)
        assert r.status_code == 200, r.text
        assert r.json()["id"] == "ride-live", path
        assert r.json()["status"] == "on_the_way", path
        assert r.json()["total_amount"] == 935.0, path


# ------------------------------------------------------------- sweep smoke

def test_rider_endpoints_sweep(client):
    tc, fake = client
    assert tc.get("/api/v1/rider-portal/me").status_code == 200
    r = tc.post("/api/v1/rider/availability", json={"online": True})
    assert r.status_code == 200, r.text
    assert tc.get("/api/v1/rider/incoming").status_code == 200
    assert tc.get("/api/v1/rider-portal/rides/available").status_code == 200

    ride = _accept(tc)
    assert tc.get("/api/v1/rider/current").status_code == 200
    assert tc.get("/api/v1/rider-portal/rides").status_code == 200
    assert tc.get("/api/v1/rider-portal/performance").status_code == 200
    assert tc.get("/api/v1/rider-portal/notifications").status_code == 200
    assert tc.get("/api/v1/rider-portal/documents").status_code == 200

    r = tc.post(
        f"/api/v1/rider/rides/{ride['id']}/location",
        json={"latitude": 33.69, "longitude": 73.03},
    )
    assert r.status_code == 200, r.text
    r = tc.get(f"/api/v1/rider/rides/{ride['id']}/live")
    # Live as the rider needs the rider JWT lane; the dependency
    # override only covers get_current_rider, so a 401 here is the
    # auth lane answering, not a 500. The service path is covered by
    # test_live_payload below.
    assert r.status_code in (200, 401), r.text

    r = tc.post(
        f"/api/v1/rider-portal/rides/{ride['id']}/messages",
        json={"text": "On my way"},
    )
    assert r.status_code == 200, r.text
    r = tc.get(f"/api/v1/rider-portal/rides/{ride['id']}/messages")
    assert r.status_code == 200, r.text
    assert r.json()["messages"][0]["text"] == "On my way"
    assert r.json()["chat_closed"] is False


def test_live_payload(client):
    tc, _ = client
    ride = _accept(tc)
    out = rider_portal_service.get_live_ride(RIDER_ID, ride["id"])
    assert out["ride"]["id"] == ride["id"]
    assert out["customer_latitude"] == 33.69
    assert out["customer_longitude"] == 73.03


def test_decline_hides_offer(client):
    tc, _ = client
    r = tc.post("/api/v1/rider/incoming/ord-1/decline")
    assert r.status_code == 200, r.text
    assert tc.get("/api/v1/rider/incoming").json() == []


def test_location_failure_is_clean_503(client):
    tc, _ = client
    ride = _accept(tc)
    with patch(
        "app.services.rider_portal_service.rider_service.update_location",
        side_effect=Exception("db down"),
    ):
        r = tc.post(
            f"/api/v1/rider/rides/{ride['id']}/location",
            json={"latitude": 33.69, "longitude": 73.03},
        )
    assert r.status_code == 503, r.text
    assert "db down" not in r.text
