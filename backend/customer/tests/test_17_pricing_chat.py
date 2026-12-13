"""Rider v2 — variable delivery pricing, quote endpoint, server-side
checkout fee, 3-way order chat, direct customer<->manager chat.

Pricing: fee = Rs 100 base + Rs 10/km, nearest Rs 10, minimum = base.
No tiers. Distance: Google (Directions alternatives + Dijkstra, then
Distance Matrix) only when GOOGLE_MAPS_API_KEY is set — mocked here,
no network and no billing; otherwise haversine x 1.3 labelled
"estimated"; missing coordinates -> "unavailable", never a guess.

Same in-memory fake harness style as test_15/test_16.
"""
import os

os.environ.setdefault("STAFF_API_KEY", "test-staff-key")

from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_current_customer
from app.main import app
from app.services import pricing_service, rider_portal_service

STAFF_KEY = "test-staff-key"
SHOP = (33.6844, 73.0479)       # Islamabad
CUSTOMER = (33.7294, 73.0931)   # ~6.5 km straight-line from SHOP


# ---------------------------------------------------------------- fake client

class _Resp:
    def __init__(self, data):
        self.data = data


class _FakeTable:
    def __init__(self, store, counter):
        self._store = store
        self._counter = counter
        self._eqs: dict[str, Any] = {}
        self._nulls: set[str] = set()
        self._ins: dict[str, set] = {}
        self._order = None
        self._limit = None
        self._updates = None
        self._insert_rows = None
        self._delete = False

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

    def insert(self, rows):
        self._insert_rows = rows if isinstance(rows, list) else [rows]
        return self

    def delete(self):
        self._delete = True
        return self

    def _matches(self, row):
        return (
            all(row.get(k) == v for k, v in self._eqs.items())
            and all(row.get(k) is None for k in self._nulls)
            and all(row.get(k) in vals for k, vals in self._ins.items())
        )

    def execute(self):
        if self._insert_rows is not None:
            inserted = []
            for raw in self._insert_rows:
                self._counter[0] += 1
                row = dict(raw)
                row.setdefault("id", f"new-{self._counter[0]}")
                row.setdefault(
                    "created_at", f"2026-12-13T00:00:{self._counter[0]:02d}+00:00"
                )
                self._store[row["id"]] = row
                inserted.append(dict(row))
            return _Resp(inserted)
        rows = [r for r in self._store.values() if self._matches(r)]
        if self._delete:
            for r in rows:
                self._store.pop(r["id"], None)
            return _Resp([dict(r) for r in rows])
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
        self._counter = [100]

    def table(self, name):
        return _FakeTable(self._tables.setdefault(name, {}), self._counter)


class _MissingChatClient:
    """Mobile client before SQL 16 is applied: chat tables do not exist."""

    def table(self, name):
        if name in ("chat_threads", "chat_messages"):
            raise Exception(
                f"Could not find the table 'public.{name}' in the schema cache"
            )
        raise AssertionError(f"unexpected table {name}")


# ---------------------------------------------------------------- fixtures

def _mobile_tables():
    return {
        "customer_profiles": [
            {"id": "cust-1", "auth_user_id": "auth-cust-1",
             "first_name": "Ayesha", "last_name": "Khan", "phone": "03019876543",
             "verification_status": "approved"},
        ],
        "customer_addresses": [
            {"id": "addr-1", "customer_id": "cust-1", "label": "Home",
             "address_line": "House 12, Street 4", "city": "Islamabad",
             "phone": "03019876543",
             "latitude": CUSTOMER[0], "longitude": CUSTOMER[1]},
        ],
        "customer_orders": [
            {"id": "ord-1", "customer_id": "cust-1", "area_manager_id": "mgr-1",
             "address_id": "addr-1", "status": "preparing",
             "fulfilment_type": "delivery", "distance_km": 8.5,
             "delivery_fee": 190.0, "total_amount": 1250.0,
             "customer_checkout": {"payment_method": "cod"},
             "created_at": "2026-12-13T00:00:00+00:00"},
        ],
        "customer_order_items": [
            {"id": "li-1", "order_id": "ord-1", "product_id": "prod-1",
             "product_name": "Fresh Milk", "quantity": 2, "unit_price": 200.0},
        ],
        "customer_deliveries": [
            {"id": "del-1", "order_id": "ord-1", "customer_id": "cust-1",
             "rider_id": "rider-1", "rider_name": "Bilal Ahmed",
             "status": "dispatched", "messages": [], "events": [],
             "delivery_code": "4821",
             "assigned_at": "2026-12-13T00:00:00+00:00",
             "created_at": "2026-12-13T00:00:00+00:00"},
        ],
        "customer_notifications": [],
        "customer_cart_items": [],
        "chat_threads": [],
        "chat_messages": [],
        "rides": [],
        "rider_offer_declines": [],
    }


def _web_tables():
    return {
        "area_managers": [
            {"id": "mgr-1", "center_name": "G-9 Shop", "city": "Islamabad",
             "latitude": SHOP[0], "longitude": SHOP[1]},
            # Shop whose coordinates were never set.
            {"id": "mgr-nocoords", "center_name": "No Pin Shop",
             "city": "Islamabad", "latitude": None, "longitude": None},
        ],
        "products": [
            {"id": "prod-1", "name": "Fresh Milk", "price": 200.0,
             "discount_pct": 0, "area_manager_id": "mgr-1",
             "is_available": True},
        ],
    }


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.delenv("GOOGLE_MAPS_API_KEY", raising=False)
    mobile = _FakeClient(_mobile_tables())
    web = _FakeClient(_web_tables())
    patches = [
        patch("app.services.chat_service.get_mobile_client", return_value=mobile),
        patch("app.services.chat_service.get_web_client", return_value=web),
        patch("app.services.rider_service.get_mobile_client", return_value=mobile),
        patch("app.services.pricing_service.get_web_client", return_value=web),
        patch("app.services.order_service.get_mobile_client", return_value=mobile),
        patch("app.services.order_service.get_web_client", return_value=web),
        patch(
            "app.services.order_service._require_verified_and_clear_dues",
            side_effect=lambda customer_id: None,
        ),
        patch(
            "app.services.order_service._sync_order_row_to_web",
            side_effect=lambda *a, **k: None,
        ),
    ]
    for p in patches:
        p.start()
    app.dependency_overrides[get_current_customer] = lambda: "cust-1"
    yield TestClient(app, raise_server_exceptions=False), mobile, web
    for p in patches:
        p.stop()
    app.dependency_overrides.clear()


# ---------------------------------------------------------------- pricing formula

@pytest.mark.parametrize(
    "distance_km,expected_fee",
    [(0, 100), (3, 130), (5, 150), (10, 200), (20, 300), (35, 450)],
)
def test_variable_fee_formula(distance_km, expected_fee):
    assert pricing_service.delivery_fee_for_distance(distance_km) == expected_fee


def test_fee_rounding_and_minimum():
    # Nearest Rs 10, half-up; minimum is the base fare.
    assert pricing_service.delivery_fee_for_distance(0.1) == 100
    assert pricing_service.delivery_fee_for_distance(2.4) == 120   # 124 -> 120
    assert pricing_service.delivery_fee_for_distance(2.5) == 130   # 125 -> 130
    assert pricing_service.delivery_fee_for_distance(5.4) == 150   # 154 -> 150
    assert pricing_service.delivery_fee_for_distance(5.6) == 160   # 156 -> 160


def test_fee_is_variable_not_tiers():
    # Every kilometre costs the same; no tier jumps anywhere.
    fees = [pricing_service.delivery_fee_for_distance(d / 10) for d in range(0, 401)]
    assert all(b >= a for a, b in zip(fees, fees[1:]))
    assert all(b - a <= 10 for a, b in zip(fees, fees[1:]))
    # The example points from the correction, exactly.
    assert pricing_service.BASE_FARE_RS == 100
    assert pricing_service.PER_KM_RATE_RS == 10


# ---------------------------------------------------------------- Dijkstra

def test_dijkstra_shortest_route_choice():
    # Route 0 starts shortest (1 km) but loses overall (101 km);
    # route 1 wins at 100 km. A greedy/first-segment pick would fail.
    distance, route_index = pricing_service.shortest_route_distance_km(
        [[1.0, 100.0], [50.0, 50.0], [10.0, 10.0, 10.0]]
    )
    assert distance == 30.0
    assert route_index == 2
    distance, route_index = pricing_service.shortest_route_distance_km(
        [[1.0, 100.0], [50.0, 50.0]]
    )
    assert (distance, route_index) == (100.0, 1)


def test_dijkstra_graph_and_unusable_routes():
    graph = {
        "a": [("b", 4.0), ("c", 1.0)],
        "c": [("b", 2.0), ("d", 5.0)],
        "b": [("d", 1.0)],
        "d": [],
    }
    distance, path = pricing_service.dijkstra_shortest_path(graph, "a", "d")
    assert distance == 4.0
    assert path == ["a", "c", "b", "d"]
    assert pricing_service.dijkstra_shortest_path(graph, "d", "a") is None
    assert pricing_service.shortest_route_distance_km([]) is None
    assert pricing_service.shortest_route_distance_km([[], [-1.0]]) is None


# ---------------------------------------------------------------- distance providers

def test_haversine_fallback_basis_estimated(client):
    quote = pricing_service.quote_delivery("mgr-1", CUSTOMER[0], CUSTOMER[1])
    straight = pricing_service.haversine_km(SHOP[0], SHOP[1], CUSTOMER[0], CUSTOMER[1])
    assert quote["basis"] == "estimated"
    assert quote["distance_km"] == round(straight * pricing_service.ROAD_FACTOR, 1)
    assert quote["delivery_fee"] == pricing_service.delivery_fee_for_distance(
        quote["distance_km"]
    )


def test_missing_coordinates_unavailable(client):
    # Shop coordinates not set.
    quote = pricing_service.quote_delivery("mgr-nocoords", CUSTOMER[0], CUSTOMER[1])
    assert quote == {"distance_km": None, "delivery_fee": None, "basis": "unavailable"}
    # Unknown shop.
    quote = pricing_service.quote_delivery("mgr-ghost", CUSTOMER[0], CUSTOMER[1])
    assert quote["basis"] == "unavailable" and quote["delivery_fee"] is None
    # Customer coordinates missing/invalid — never invented.
    for lat, lng in [(None, None), (CUSTOMER[0], None), (999, 73.0), (0, 0)]:
        quote = pricing_service.quote_delivery("mgr-1", lat, lng)
        assert quote["basis"] == "unavailable", (lat, lng)
        assert quote["distance_km"] is None and quote["delivery_fee"] is None


def test_google_directions_shortest_alternative(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_MAPS_API_KEY", "test-key-not-real")
    directions = {
        "status": "OK",
        "routes": [
            {"legs": [{"steps": [{"distance": {"value": 4000}},
                                 {"distance": {"value": 4000}}]}]},   # 8 km
            {"legs": [{"steps": [{"distance": {"value": 2500}},
                                 {"distance": {"value": 2500}}]}]},   # 5 km
        ],
    }
    with patch.object(
        pricing_service, "_http_get_json", return_value=directions
    ) as http:
        quote = pricing_service.quote_delivery("mgr-1", CUSTOMER[0], CUSTOMER[1])
    assert http.call_count == 1  # Directions answered; no Matrix call
    assert quote == {"distance_km": 5.0, "delivery_fee": 150.0, "basis": "road"}


def test_google_distance_matrix_fallback(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_MAPS_API_KEY", "test-key-not-real")
    replies = [
        {"status": "ZERO_RESULTS", "routes": []},
        {"status": "OK",
         "rows": [{"elements": [{"status": "OK",
                                 "distance": {"value": 10000}}]}]},
    ]
    with patch.object(pricing_service, "_http_get_json", side_effect=replies):
        quote = pricing_service.quote_delivery("mgr-1", CUSTOMER[0], CUSTOMER[1])
    assert quote == {"distance_km": 10.0, "delivery_fee": 200.0, "basis": "road"}


def test_google_failure_falls_back_to_estimated(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_MAPS_API_KEY", "test-key-not-real")
    with patch.object(
        pricing_service, "_http_get_json", side_effect=RuntimeError("down")
    ):
        quote = pricing_service.quote_delivery("mgr-1", CUSTOMER[0], CUSTOMER[1])
    assert quote["basis"] == "estimated"
    assert quote["delivery_fee"] is not None


# ---------------------------------------------------------------- quote endpoint

def test_delivery_quote_endpoint_shape(client):
    tc, _mobile, _web = client
    r = tc.post(
        "/api/v1/checkout/delivery-quote",
        json={"manager_id": "mgr-1", "latitude": CUSTOMER[0],
              "longitude": CUSTOMER[1]},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"distance_km", "delivery_fee", "basis"}
    assert body["basis"] == "estimated"
    assert body["delivery_fee"] == pricing_service.delivery_fee_for_distance(
        body["distance_km"]
    )
    # Shop without coordinates: honest unavailable, still 200 shape.
    r = tc.post(
        "/api/v1/checkout/delivery-quote",
        json={"manager_id": "mgr-nocoords", "latitude": CUSTOMER[0],
              "longitude": CUSTOMER[1]},
    )
    assert r.status_code == 200, r.text
    assert r.json() == {
        "distance_km": None, "delivery_fee": None, "basis": "unavailable"
    }


# ---------------------------------------------------------------- checkout fee

def test_checkout_computes_fee_server_side(client):
    tc, mobile, _web = client
    # Client claims 1 km / Rs 1 — the server must ignore both.
    r = tc.post(
        "/api/v1/checkout/",
        json={
            "address_id": "addr-1",
            "payment_method": "cod",
            "fulfilment_type": "delivery",
            "distance_km": 1,
            "delivery_fee": 1,
            "items": [{"product_id": "prod-1", "quantity": 2}],
        },
    )
    assert r.status_code == 200, r.text
    order = r.json()["orders"][0]
    expected = pricing_service.quote_delivery("mgr-1", CUSTOMER[0], CUSTOMER[1])
    assert order["distance_km"] == expected["distance_km"]
    assert order["delivery_fee"] == expected["delivery_fee"]
    assert order["delivery_fee"] != 1
    stored = mobile._tables["customer_orders"][order["id"]]
    assert stored["distance_km"] == expected["distance_km"]
    assert stored["delivery_fee"] == expected["delivery_fee"]
    assert stored["customer_checkout"]["delivery_fee_basis"] == "estimated"


# ---------------------------------------------------------------- rider payloads

def test_rider_payloads_carry_distance_fee_earnings(client):
    _tc, mobile, _web = client
    # Incoming offers.
    mobile._tables["customer_deliveries"]["del-1"]["rider_id"] = None
    mobile._tables["customer_deliveries"]["del-1"]["status"] = "pending"
    with patch(
        "app.services.rider_portal_service.get_mobile_client", return_value=mobile
    ), patch(
        "app.services.rider_portal_service.customer_order_number", return_value=1
    ):
        offers = rider_portal_service.list_available_rides("rider-1")
    assert offers and offers[0]["distance_km"] == 8.5
    assert offers[0]["delivery_fee"] == 190.0
    assert offers[0]["earnings"] == 190.0

    # Current ride (_ride_out) + performance earnings.
    ride_row = {"id": "ride-1", "order_id": "ord-1", "delivery_id": "del-1",
                "status": "picked_up"}
    mobile._tables["rides"]["ride-1"] = {
        "id": "ride-1", "rider_id": "rider-1", "order_id": "ord-1",
        "delivery_id": "del-1", "status": "delivered",
    }
    with patch(
        "app.services.rider_portal_service.get_mobile_client", return_value=mobile
    ), patch(
        "app.services.rider_service.get_mobile_client", return_value=mobile
    ), patch(
        "app.services.rider_portal_service.customer_order_number", return_value=1
    ):
        current = rider_portal_service._ride_out(ride_row)
        performance = rider_portal_service.get_performance("rider-1")
    assert current["distance_km"] == 8.5
    assert current["delivery_fee"] == 190.0
    assert current["earnings"] == 190.0
    assert performance["delivered_count"] == 1
    assert performance["total_earnings"] == 190.0
    assert performance["delivered_order_value"] == 1250.0


# ---------------------------------------------------------------- 3-way order chat

def test_manager_posts_in_order_thread_and_purge_holds(client):
    tc, mobile, _web = client
    staff = {"X-Staff-Key": STAFF_KEY}
    # Manager posts into the same thread as customer + rider.
    r = tc.post(
        "/api/v1/staff/orders/ord-1/chat",
        headers=staff,
        json={"text": "Your milk is on the way."},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["chat_closed"] is False
    assert body["messages"][-1]["sender_role"] == "manager"
    assert body["messages"][-1]["from"] == "manager"
    assert body["messages"][-1]["text"] == "Your milk is on the way."
    # Customer and rider post too — one shared thread.
    r = tc.post("/api/v1/rider/deliveries/del-1/message",
                json={"text": "Thank you!"})
    assert r.status_code == 200, r.text
    assert r.json()["messages"][-1]["sender_role"] == "customer"
    # The customer delivery view shows the manager message (3-way).
    r = tc.get("/api/v1/rider/order/ord-1")
    assert r.status_code == 200, r.text
    roles = [m.get("sender_role") or m.get("from") for m in r.json()["messages"]]
    assert roles == ["manager", "customer"]
    # Manager read agrees.
    r = tc.get("/api/v1/staff/orders/ord-1/chat", headers=staff)
    assert r.status_code == 200, r.text
    assert [m["sender_role"] for m in r.json()["messages"]] == [
        "manager", "customer",
    ]
    # Delivered: thread purged (the delivered transition clears
    # messages), reads return chat_closed, sends return 410.
    delivery = mobile._tables["customer_deliveries"]["del-1"]
    delivery["status"] = "delivered"
    delivery["messages"] = []
    r = tc.get("/api/v1/staff/orders/ord-1/chat", headers=staff)
    assert r.status_code == 200, r.text
    assert r.json()["messages"] == []
    assert r.json()["chat_closed"] is True
    r = tc.post(
        "/api/v1/staff/orders/ord-1/chat",
        headers=staff,
        json={"text": "Hello again"},
    )
    assert r.status_code == 410, r.text
    assert "closed" in r.json()["detail"].lower()


def test_order_chat_requires_staff_key_and_known_order(client):
    tc, _mobile, _web = client
    r = tc.get("/api/v1/staff/orders/ord-1/chat")
    assert r.status_code == 401, r.text
    r = tc.get(
        "/api/v1/staff/orders/ord-ghost/chat", headers={"X-Staff-Key": STAFF_KEY}
    )
    assert r.status_code == 404, r.text


# ---------------------------------------------------------------- direct chat

def test_direct_chat_send_read_both_sides(client):
    tc, _mobile, _web = client
    staff = {"X-Staff-Key": STAFF_KEY}
    # Empty thread before the first message (GET creates nothing).
    r = tc.get("/api/v1/chat/manager/mgr-1")
    assert r.status_code == 200, r.text
    assert r.json()["thread_id"] is None
    assert r.json()["messages"] == []
    # Customer sends; thread is created.
    r = tc.post("/api/v1/chat/manager/mgr-1",
                json={"text": "Do you have buffalo milk tomorrow?"})
    assert r.status_code == 200, r.text
    thread_id = r.json()["thread_id"]
    assert thread_id
    assert r.json()["messages"][-1]["sender_role"] == "customer"
    assert r.json()["messages"][-1]["body"] == "Do you have buffalo milk tomorrow?"
    # Customer thread list shows it with a preview.
    r = tc.get("/api/v1/chat/threads")
    assert r.status_code == 200, r.text
    assert [t["thread_id"] for t in r.json()["threads"]] == [thread_id]
    assert r.json()["threads"][0]["last_message"].startswith("Do you have")
    # Staff list + read + reply as manager.
    r = tc.get("/api/v1/staff/chat", headers=staff)
    assert r.status_code == 200, r.text
    assert [t["thread_id"] for t in r.json()["threads"]] == [thread_id]
    r = tc.get(f"/api/v1/staff/chat/{thread_id}", headers=staff)
    assert r.status_code == 200, r.text
    assert len(r.json()["messages"]) == 1
    r = tc.post(f"/api/v1/staff/chat/{thread_id}", headers=staff,
                json={"text": "Yes, fresh batch at 7am."})
    assert r.status_code == 200, r.text
    assert r.json()["messages"][-1]["sender_role"] == "manager"
    # Customer reads the full thread back; second send reuses the thread.
    r = tc.post("/api/v1/chat/manager/mgr-1", json={"text": "Book 2 litres."})
    assert r.status_code == 200, r.text
    assert r.json()["thread_id"] == thread_id
    assert [m["sender_role"] for m in r.json()["messages"]] == [
        "customer", "manager", "customer",
    ]
    # Unknown shop is a plain 404.
    r = tc.post("/api/v1/chat/manager/mgr-ghost", json={"text": "Hi"})
    assert r.status_code == 404, r.text


def test_direct_chat_503_when_table_missing(client):
    tc, _mobile, _web = client
    with patch(
        "app.services.chat_service.get_mobile_client",
        return_value=_MissingChatClient(),
    ):
        r = tc.get("/api/v1/chat/manager/mgr-1")
        assert r.status_code == 503, r.text
        assert r.json()["detail"] == "Chat is not set up yet."
        r = tc.post("/api/v1/chat/manager/mgr-1", json={"text": "Hi"})
        assert r.status_code == 503, r.text
        r = tc.get("/api/v1/staff/chat", headers={"X-Staff-Key": STAFF_KEY})
        assert r.status_code == 503, r.text
        # No raw database codes/messages leak to the caller.
        assert "schema cache" not in r.text
        assert "chat_threads" not in r.text
