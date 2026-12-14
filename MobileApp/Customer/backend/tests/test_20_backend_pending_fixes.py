"""Backend pending fixes (2026-12-14): manager->mobile status pull-sync,
staff manual assign creates a ride, dues include delivery_fee, real
product image_url from web products."""
from unittest.mock import patch

from app.services import (
    marketplace_service,
    order_service,
    payment_service,
    rider_portal_service,
    staff_service,
)


class _Result:
    def __init__(self, data):
        self.data = data


class FakeTable:
    def __init__(self, name, store):
        self.name, self.store = name, store
        self._filters, self._in, self._op, self._payload = [], None, None, None
        self._order = self._limit = None

    def select(self, *a, **k):
        self._op = "select"; return self

    def insert(self, payload):
        self._op, self._payload = "insert", payload; return self

    def update(self, payload):
        self._op, self._payload = "update", payload; return self

    def eq(self, col, val):
        self._filters.append((col, val)); return self

    def in_(self, col, vals):
        self._in = (col, [str(v) for v in vals]); return self

    def is_(self, col, val):
        self._filters.append((col, None)); return self

    def order(self, col, desc=False):
        self._order = (col, desc); return self

    def limit(self, n):
        self._limit = n; return self

    def _rows(self):
        rows = list(self.store.setdefault(self.name, []))
        for col, val in self._filters:
            rows = [r for r in rows if r.get(col) == val]
        if self._in:
            col, vals = self._in
            rows = [r for r in rows if str(r.get(col)) in vals]
        if self._order:
            col, desc = self._order
            rows.sort(key=lambda r: r.get(col) or "", reverse=desc)
        return rows[: self._limit] if self._limit else rows

    def execute(self):
        if self._op == "insert":
            payload = dict(self._payload)
            payload.setdefault("id", f"{self.name}-{len(self.store[self.name]) + 1}")
            self.store[self.name].append(payload)
            return _Result([payload])
        if self._op == "update":
            rows = self._rows()
            for r in rows:
                r.update(self._payload)
            return _Result(rows)
        return _Result(self._rows())


class FakeClient:
    def __init__(self, store):
        self.store = store

    def table(self, name):
        return FakeTable(name, self.store)


# ------------------------------------------------------- two-way sync ----

def test_pull_web_status_manager_change_reaches_mobile():
    mobile = {"customer_orders": [
        {"id": "o1", "status": "pending", "web_order_id": "shop-1"},
        {"id": "o2", "status": "accepted", "web_order_id": "shop-2"},
        {"id": "o3", "status": "preparing", "web_order_id": "shop-3"},
    ]}
    web = {"shop_orders": [
        {"id": "shop-1", "status": "preparing"},
        {"id": "shop-2", "status": "pending"},   # ambiguous: never regress
        {"id": "shop-3", "status": "cancelled"},
    ]}
    rows = [dict(r) for r in mobile["customer_orders"]]
    with patch.object(order_service, "get_mobile_client", lambda: FakeClient(mobile)), \
         patch.object(order_service, "get_web_client", lambda: FakeClient(web)):
        order_service.pull_web_status(rows)
    assert [r["status"] for r in rows] == ["preparing", "accepted", "cancelled"]
    assert mobile["customer_orders"][0]["status"] == "preparing"
    assert mobile["customer_orders"][2]["status"] == "cancelled"


# ------------------------------------------------- manual assign ride ----

def _assign_store():
    return {
        "customer_orders": [{"id": "o1", "customer_id": "c1", "status": "pending"}],
        "customer_deliveries": [{
            "id": "d1", "order_id": "o1", "customer_id": "c1",
            "status": "pending", "rider_id": None, "events": [],
            "delivery_code": "1234", "assigned_at": "2026-12-14T00:00:00Z",
        }],
        "rider_profiles": [{
            "id": "r1", "full_name": "Bilal", "phone": "03007654321",
            "bike_model": "CD70", "bike_plate": "LHR-1",
        }],
        "rides": [], "customer_notifications": [], "audit_logs": [],
    }


def test_manual_assign_by_phone_creates_ride_and_dispatch():
    store = _assign_store()
    with patch.object(staff_service, "get_mobile_client", lambda: FakeClient(store)), \
         patch.object(order_service, "get_mobile_client", lambda: FakeClient(store)), \
         patch.object(order_service, "get_web_client", lambda: FakeClient({})), \
         patch.object(rider_portal_service, "get_mobile_client", lambda: FakeClient(store)):
        out = staff_service.assign_rider("o1", "Bilal", "0300-7654321", None, None)
    assert out["rider_id"] == "r1"
    assert out["status"] == "assigned"
    assert out["dispatch_created"] is True
    assert len(store["rides"]) == 1
    assert store["rides"][0]["rider_id"] == "r1"
    assert store["rides"][0]["status"] == "accepted"
    assert store["customer_orders"][0]["status"] == "accepted"


def test_manual_assign_external_rider_no_ride():
    store = _assign_store()
    with patch.object(staff_service, "get_mobile_client", lambda: FakeClient(store)), \
         patch.object(order_service, "get_mobile_client", lambda: FakeClient(store)), \
         patch.object(order_service, "get_web_client", lambda: FakeClient({})), \
         patch.object(rider_portal_service, "get_mobile_client", lambda: FakeClient(store)):
        out = staff_service.assign_rider("o1", "External", "03009999999", "Bike", "X-1")
    assert out["rider_id"] is None
    assert out["dispatch_created"] is False
    assert store["rides"] == []
    assert store["customer_deliveries"][0]["status"] == "assigned"


# ---------------------------------------------------------------- dues ----

def test_dues_include_delivery_fee():
    store = {
        "customer_orders": [
            {"id": "o1", "customer_id": "c1", "status": "preparing",
             "total_amount": 500.0, "delivery_fee": 130.0},
            {"id": "o2", "customer_id": "c1", "status": "pending",
             "total_amount": 200.0,
             "customer_checkout": {"delivery_fee": 100.0}},
        ],
        "customer_payments": [],
    }
    unpaid, total = payment_service.compute_dues(FakeClient(store), "c1")
    assert total == 930.0
    by_id = {o["order_id"]: o for o in unpaid}
    assert by_id["o1"]["amount_due"] == 630.0
    assert by_id["o2"]["delivery_fee"] == 100.0


# --------------------------------------------------------- product image ----

def test_item_image_from_web_products():
    mobile = {"customer_order_items": [
        {"id": "i1", "order_id": "o1", "product_id": "p1",
         "product_name": "Fresh cow milk", "quantity": 2},
    ]}
    web = {"products": [{"id": "p1", "image_url": "https://cdn.example/milk.jpg"}]}
    with patch.object(rider_portal_service, "get_mobile_client", lambda: FakeClient(mobile)), \
         patch.object(rider_portal_service, "get_web_client", lambda: FakeClient(web)):
        summary, image = rider_portal_service._item_details("o1")
    assert summary == "Fresh cow milk x2"
    assert image == "https://cdn.example/milk.jpg"


def test_marketplace_image_enrichment_fail_open_and_real():
    rows = [{"id": "p1", "name": "Milk"}]
    web = {"products": [{"id": "p1", "image_url": "https://cdn.example/milk.jpg"}]}
    with patch.object(marketplace_service, "get_web_client", lambda: FakeClient(web)):
        marketplace_service._attach_product_images(rows)
    assert rows[0]["image_url"] == "https://cdn.example/milk.jpg"
    assert marketplace_service.product_image_url({}) is None
