"""Worker rider-backend — /rider dispatch (inDrive) + ride flow + live.

TestClient + dependency_overrides; patches
app.services.rider_portal_service.get_mobile_client (and the same
getter in rider_service / staff_service, which the portal service
calls through) with an in-memory fake backed by the real column sets.
"""
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.api.v1 import rider_portal
from app.main import app

RIDER_ID = "rider-1"
RIDER_AUTH = "auth-rider-1"
OTHER_RIDER_ID = "rider-2"
OTHER_AUTH = "auth-rider-2"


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


def _customer(customer_id="cust-1", **kw):
    row = {"id": customer_id, "first_name": "Ayesha", "last_name": "Khan", "phone": "03019876543"}
    row.update(kw)
    return row


def _ride(ride_id="ride-1", **kw):
    row = {
        "id": ride_id,
        "rider_id": RIDER_ID,
        "order_id": "ord-1",
        "delivery_id": "del-1",
        "status": "accepted",
        "accepted_at": "2026-12-09T00:10:00+00:00",
        "picked_up_at": None,
        "delivered_at": None,
        "cancelled_at": None,
        "cancel_reason": None,
        "created_at": "2026-12-09T00:10:00+00:00",
        "updated_at": "2026-12-09T00:10:00+00:00",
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
            {"id": "li-2", "order_id": "ord-1", "product_name": "Desi Ghee", "quantity": 1},
        ],
        "customer_addresses": [
            {"id": "addr-1", "customer_id": "cust-1", "latitude": 33.6844, "longitude": 73.0479}
        ],
        "rider_offer_declines": [],
        "customer_notifications": [],
    }
    fake = _FakeClient(tables)
    mirror_calls = []
    patches = [
        patch("app.services.rider_portal_service.get_mobile_client", return_value=fake),
        patch("app.services.rider_service.get_mobile_client", return_value=fake),
        patch("app.services.staff_service.get_mobile_client", return_value=fake),
        patch("app.services.rider_portal_service.customer_order_number", return_value=7),
        patch("app.services.staff_service.customer_order_number", return_value=7),
        patch("app.services.staff_service.items_summary", return_value="Fresh Milk x2, Desi Ghee x1"),
        patch(
            "app.services.rider_portal_service._sync_mirror_status",
            side_effect=lambda web_id, status: mirror_calls.append((web_id, status)),
        ),
    ]
    for p in patches:
        p.start()
    app.dependency_overrides[rider_portal.get_current_rider] = lambda: {
        "auth_user_id": RIDER_AUTH,
        "email": "rider@test.pk",
    }
    # GET /rider/rides/{id}/live is multi-auth since the 2026-12-09 rules
    # (rider JWT / customer JWT / X-Staff-Key); the rider leg is the
    # default here so the live tests keep exercising the rider path.
    app.dependency_overrides[rider_portal.get_live_ride_caller] = lambda: {
        "kind": "rider",
        "rider_id": RIDER_ID,
    }
    yield TestClient(app, raise_server_exceptions=False), fake, mirror_calls
    for p in patches:
        p.stop()
    app.dependency_overrides.clear()


# ---------------------------------------------------------------- availability

def test_availability_online_requires_phone(client):
    tc, fake, _ = client
    fake._tables["rider_profiles"][RIDER_ID]["phone"] = None
    fake._tables["rider_profiles"][RIDER_ID]["whatsapp_number"] = None
    r = tc.post("/api/v1/rider/availability", json={"online": True})
    assert r.status_code == 422, r.text


def test_availability_toggle_round_trip(client):
    tc, fake, _ = client
    r = tc.post("/api/v1/rider/availability", json={"online": False})
    assert r.status_code == 200, r.text
    assert r.json()["is_online"] is False
    r = tc.post("/api/v1/rider/availability", json={"online": True})
    assert r.status_code == 200, r.text
    assert r.json()["is_online"] is True


# ---------------------------------------------------------------- incoming

def test_incoming_empty_when_offline(client):
    tc, fake, _ = client
    fake._tables["rider_profiles"][RIDER_ID]["is_online"] = False
    r = tc.get("/api/v1/rider/incoming")
    assert r.status_code == 200, r.text
    assert r.json() == []


def test_incoming_empty_when_unapproved(client):
    tc, fake, _ = client
    fake._tables["rider_profiles"][RIDER_ID]["verification_status"] = "pending"
    r = tc.get("/api/v1/rider/incoming")
    assert r.status_code == 200, r.text
    assert r.json() == []


def test_incoming_offer_shape(client):
    tc, fake, _ = client
    r = tc.get("/api/v1/rider/incoming")
    assert r.status_code == 200, r.text
    items = r.json()
    assert len(items) == 1
    offer = items[0]
    assert offer["order_id"] == "ord-1"
    assert offer["order_number"] == 7
    assert offer["customer_name"] == "Ayesha Khan"
    assert offer["drop_address"] == "House 12, Street 4, G-9/1, Islamabad"
    assert offer["distance_km"] == 6.5
    assert offer["delivery_fee"] == 97.5
    assert offer["items_summary"] == "Fresh Milk x2, Desi Ghee x1"


def test_incoming_hides_pickup_orders(client):
    tc, fake, _ = client
    fake._tables["customer_orders"]["ord-1"]["fulfilment_type"] = "pickup"
    r = tc.get("/api/v1/rider/incoming")
    assert r.status_code == 200, r.text
    assert r.json() == []


def test_decline_hides_offer_for_this_rider_only(client):
    tc, fake, _ = client
    r = tc.post("/api/v1/rider/incoming/ord-1/decline")
    assert r.status_code == 200, r.text
    assert r.json()["ok"] is True
    r = tc.get("/api/v1/rider/incoming")
    assert r.json() == []
    # Another rider still sees it.
    fake._tables["rider_profiles"][OTHER_RIDER_ID] = _rider_profile(
        OTHER_RIDER_ID, OTHER_AUTH
    )
    app.dependency_overrides[rider_portal.get_current_rider] = lambda: {
        "auth_user_id": OTHER_AUTH,
        "email": "other@test.pk",
    }
    r = tc.get("/api/v1/rider/incoming")
    assert len(r.json()) == 1


# ---------------------------------------------------------------- accept

def test_accept_by_order_creates_ride_and_notifies(client):
    tc, fake, _ = client
    r = tc.post("/api/v1/rider/incoming/ord-1/accept")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "accepted"
    assert body["order_id"] == "ord-1"
    assert body["delivery_id"] == "del-1"
    delivery = fake._tables["customer_deliveries"]["del-1"]
    assert delivery["rider_id"] == RIDER_ID
    notes = list(fake._tables["customer_notifications"].values())
    assert notes and notes[0]["title"] == "A rider accepted your order"


def test_accept_second_rider_gets_409(client):
    tc, fake, _ = client
    r = tc.post("/api/v1/rider/incoming/ord-1/accept")
    assert r.status_code == 200, r.text
    fake._tables["rider_profiles"][OTHER_RIDER_ID] = _rider_profile(
        OTHER_RIDER_ID, OTHER_AUTH
    )
    app.dependency_overrides[rider_portal.get_current_rider] = lambda: {
        "auth_user_id": OTHER_AUTH,
        "email": "other@test.pk",
    }
    r = tc.post("/api/v1/rider/incoming/ord-1/accept")
    assert r.status_code == 409, r.text


def test_accept_while_active_ride_gets_409(client):
    tc, fake, _ = client
    fake._tables["rides"]["ride-1"] = _ride()
    fake._tables["customer_deliveries"]["del-2"] = _delivery("del-2", "ord-2")
    fake._tables["customer_orders"]["ord-2"] = _order("ord-2")
    r = tc.post("/api/v1/rider/incoming/ord-2/accept")
    assert r.status_code == 409, r.text


def test_accept_unknown_order_404(client):
    tc, fake, _ = client
    r = tc.post("/api/v1/rider/incoming/ord-nope/accept")
    assert r.status_code == 404, r.text


# ---------------------------------------------------------------- ride flow

def _accepted_ride(client):
    tc, fake, mirror = client
    r = tc.post("/api/v1/rider/incoming/ord-1/accept")
    assert r.status_code == 200, r.text
    return tc, fake, mirror, r.json()["id"]


def test_status_flow_picked_up_on_the_way_delivered(client):
    tc, fake, mirror, ride_id = _accepted_ride(client)
    r = tc.post(f"/api/v1/rider/rides/{ride_id}/status", json={"status": "picked_up"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "picked_up"
    assert ("web-1", "dispatched") in mirror
    r = tc.post(f"/api/v1/rider/rides/{ride_id}/status", json={"status": "on_the_way"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "on_the_way"
    # Delivered without the code is refused while the delivery has one.
    r = tc.post(f"/api/v1/rider/rides/{ride_id}/status", json={"status": "delivered"})
    assert r.status_code == 422, r.text
    r = tc.post(
        f"/api/v1/rider/rides/{ride_id}/status",
        json={"status": "delivered", "delivery_code": "0000"},
    )
    assert r.status_code == 422, r.text
    r = tc.post(
        f"/api/v1/rider/rides/{ride_id}/status",
        json={"status": "delivered", "delivery_code": "4821"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "delivered"
    assert ("web-1", "delivered") in mirror
    notes = list(fake._tables["customer_notifications"].values())
    titles = [n["title"] for n in notes]
    assert "Rider picked up your order" in titles
    assert "Your rider is on the way" in titles
    assert "Your order was delivered" in titles


def test_status_illegal_transitions_422(client):
    tc, fake, _, ride_id = _accepted_ride(client)
    r = tc.post(f"/api/v1/rider/rides/{ride_id}/status", json={"status": "delivered"})
    assert r.status_code == 422, r.text
    r = tc.post(f"/api/v1/rider/rides/{ride_id}/status", json={"status": "on_the_way"})
    assert r.status_code == 422, r.text


def test_cancel_only_before_pickup_with_reason(client):
    tc, fake, _, ride_id = _accepted_ride(client)
    r = tc.post(
        f"/api/v1/rider/rides/{ride_id}/status",
        json={"status": "cancelled"},
    )
    assert r.status_code == 422, r.text  # reason required
    r = tc.post(
        f"/api/v1/rider/rides/{ride_id}/status",
        json={"status": "cancelled", "cancel_reason": "Bike broke down"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "cancelled"
    # Freed delivery is offered again.
    assert fake._tables["customer_deliveries"]["del-1"]["rider_id"] is None
    r = tc.get("/api/v1/rider/incoming")
    assert len(r.json()) == 1


def test_cancel_after_pickup_422(client):
    tc, fake, _, ride_id = _accepted_ride(client)
    r = tc.post(f"/api/v1/rider/rides/{ride_id}/status", json={"status": "picked_up"})
    assert r.status_code == 200, r.text
    r = tc.post(
        f"/api/v1/rider/rides/{ride_id}/status",
        json={"status": "cancelled", "cancel_reason": "Changed mind"},
    )
    assert r.status_code == 422, r.text
    r = tc.post(
        f"/api/v1/rider-portal/rides/{ride_id}/cancel", json={"reason": "Changed mind"}
    )
    assert r.status_code == 422, r.text


# ---------------------------------------------------------------- current/live

def test_current_ride_null_then_active(client):
    tc, fake, _ = client
    r = tc.get("/api/v1/rider/current")
    assert r.status_code == 200, r.text
    assert r.json() is None
    tc.post("/api/v1/rider/incoming/ord-1/accept")
    r = tc.get("/api/v1/rider/current")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "accepted"


def test_live_nulls_honest_before_any_fix(client):
    tc, fake, _, ride_id = _accepted_ride(client)
    fake._tables["customer_addresses"]["addr-1"]["latitude"] = None
    fake._tables["customer_addresses"]["addr-1"]["longitude"] = None
    fake._tables["customer_deliveries"]["del-1"]["location_updated_at"] = None
    fake._tables["customer_deliveries"]["del-1"]["updated_at"] = None
    r = tc.get(f"/api/v1/rider/rides/{ride_id}/live")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["rider_latitude"] is None
    assert body["rider_longitude"] is None
    assert body["rider_updated_at"] is None
    assert body["customer_latitude"] is None
    assert body["customer_longitude"] is None


def test_live_returns_posted_fix_and_customer_coords(client):
    tc, fake, _, ride_id = _accepted_ride(client)
    r = tc.post(
        f"/api/v1/rider/rides/{ride_id}/location",
        json={"latitude": 33.7000, "longitude": 73.0600},
    )
    assert r.status_code == 200, r.text
    r = tc.get(f"/api/v1/rider/rides/{ride_id}/live")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["rider_latitude"] == 33.7
    assert body["rider_longitude"] == 73.06
    assert body["rider_updated_at"] is not None
    assert body["customer_latitude"] == 33.6844
    assert body["customer_longitude"] == 73.0479


def test_location_post_rejected_when_ride_not_active(client):
    tc, fake, _ = client
    fake._tables["rides"]["ride-1"] = _ride(status="delivered")
    r = tc.post(
        "/api/v1/rider/rides/ride-1/location",
        json={"latitude": 33.7, "longitude": 73.06},
    )
    assert r.status_code == 422, r.text


# ---------------------------------------------------------------- unassigned

def test_staff_unassigned_lists_waiting_order(client):
    tc, fake, _ = client
    r = tc.get("/api/v1/staff/unassigned-deliveries", headers={"X-Staff-Key": "test-staff-key"})
    assert r.status_code == 200, r.text
    items = r.json()["items"]
    assert len(items) == 1
    assert items[0]["order_id"] == "ord-1"
    assert items[0]["assignment_status"] == "unassigned"
    assert items[0]["assigned_rider"] is None
    # After a rider accepts, the order leaves the board.
    tc.post("/api/v1/rider/incoming/ord-1/accept")
    r = tc.get("/api/v1/staff/unassigned-deliveries", headers={"X-Staff-Key": "test-staff-key"})
    assert r.json()["items"] == []


def test_staff_unassigned_requires_staff_key(client):
    tc, fake, _ = client
    r = tc.get("/api/v1/staff/unassigned-deliveries")
    assert r.status_code == 401, r.text
