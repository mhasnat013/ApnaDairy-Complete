"""SuperAdmin approvals: staff rider list/verify + customer KYC list.

Approval must land on the MOBILE rows the app gates on
(rider_profiles.verification_status for rider incoming/accept,
customer_profiles.verification_status for customer buying).
"""
import os

os.environ.setdefault("STAFF_API_KEY", "test-staff-key")

from unittest.mock import patch  # noqa: E402

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.api.v1.staff import router  # noqa: E402
from app.services import staff_service  # noqa: E402

H = {"X-Staff-Key": "test-staff-key"}


class _Result:
    def __init__(self, data):
        self.data = data


class FakeTable:
    def __init__(self, name, store):
        self.name, self.store = name, store
        self._filters, self._in = [], []
        self._order = self._limit = self._range = None
        self._op = self._payload = None

    def select(self, *c):
        self._op = "select"
        return self

    def insert(self, payload):
        self._op, self._payload = "insert", payload
        return self

    def update(self, payload):
        self._op, self._payload = "update", payload
        return self

    def eq(self, col, val):
        self._filters.append((col, val))
        return self

    def in_(self, col, vals):
        self._in.append((col, list(vals)))
        return self

    def order(self, col, desc=False):
        self._order = (col, desc)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def range(self, start, end):
        self._range = (start, end)
        return self

    def _filtered(self):
        rows = list(self.store.get(self.name, []))
        for col, val in self._filters:
            rows = [r for r in rows if r.get(col) == val]
        for col, vals in self._in:
            rows = [r for r in rows if r.get(col) in vals]
        if self._order:
            col, desc = self._order
            rows.sort(key=lambda r: r.get(col) or "", reverse=desc)
        if self._range:
            rows = rows[self._range[0] : self._range[1] + 1]
        if self._limit is not None:
            rows = rows[: self._limit]
        return rows

    def execute(self):
        if self._op == "insert":
            payload = dict(self._payload)
            payload.setdefault("id", f"{self.name}-new")
            self.store.setdefault(self.name, []).append(payload)
            return _Result([payload])
        if self._op == "update":
            rows = self._filtered()
            for r in rows:
                r.update(self._payload)
            return _Result(rows)
        return _Result(self._filtered())


class _Storage:
    def from_(self, bucket):
        self.bucket = bucket
        return self

    def create_signed_url(self, path, expires):
        return {"signedURL": f"https://signed.example/{self.bucket}/{path}"}


class FakeClient:
    def __init__(self, store):
        self.store = store
        self.storage = _Storage()

    def table(self, name):
        return FakeTable(name, self.store)


def make_store():
    return {
        "rider_profiles": [
            {"id": "r1", "full_name": "Demo Rider", "email": "rider.demo@apnadairy.test",
             "phone": "03001234567", "bike_model": "Honda CD 70", "bike_plate": "ICT-123",
             "city": "Islamabad", "verification_status": "submitted",
             "created_at": "2026-12-09T00:00:00+00:00"},
            {"id": "r2", "full_name": "New Rider", "verification_status": "pending",
             "created_at": "2026-12-10T00:00:00+00:00"},
            {"id": "r3", "full_name": "Old Rider", "verification_status": "approved",
             "created_at": "2026-12-01T00:00:00+00:00"},
        ],
        "rider_documents": [
            {"id": "d1", "rider_id": "r1", "doc_type": "cnic_front", "path": "r1/cnic_front.jpg"},
            {"id": "d2", "rider_id": "r1", "doc_type": "selfie", "path": "r1/selfie.jpg"},
        ],
        "customer_profiles": [
            {"id": "c1", "first_name": "Bilal", "last_name": "Ahmed",
             "email": "bilal.ahmed@apnadairy.test", "verification_status": "submitted",
             "created_at": "2026-12-02T00:00:00+00:00"},
            {"id": "c2", "first_name": "Sara", "verification_status": "pending",
             "created_at": "2026-12-03T00:00:00+00:00"},
        ],
        "customer_verifications": [
            {"id": "v1", "customer_id": "c1", "status": "submitted",
             "created_at": "2026-12-02T01:00:00+00:00",
             "documents": {"full_name": "Bilal Ahmed", "phone": "0300",
                           "address": "G-9, Islamabad",
                           "cnic_front_path": "c1/cnic_front.jpg",
                           "cnic_back_path": "c1/cnic_back.jpg"}},
        ],
        "customer_notifications": [],
        "audit_logs": [],
    }


def make_client(store):
    app = FastAPI()
    app.include_router(router)
    fake = FakeClient(store)
    return TestClient(app), patch.object(
        staff_service, "get_mobile_client", lambda: fake
    )


def test_rider_list_pending_includes_submitted_with_docs_and_counts():
    store = make_store()
    client, ctx = make_client(store)
    with ctx:
        r = client.get("/staff/riders?verification_status=pending", headers=H)
    assert r.status_code == 200, r.text
    body = r.json()
    assert [i["id"] for i in body["items"]] == ["r2", "r1"]  # newest first
    r1 = next(i for i in body["items"] if i["id"] == "r1")
    assert {d["doc_type"] for d in r1["documents"]} == {"cnic_front", "selfie"}
    assert r1["documents"][0]["url"].startswith("https://signed.example/rider-documents/")
    assert body["counts"] == {"submitted": 1, "pending": 1, "approved": 1}


def test_rider_approve_flips_mobile_profile_and_audits():
    store = make_store()
    client, ctx = make_client(store)
    with ctx:
        r = client.post("/staff/riders/r1/verify", headers=H, json={"approved": True})
    assert r.status_code == 200, r.text
    assert r.json()["verification_status"] == "approved"
    assert store["rider_profiles"][0]["verification_status"] == "approved"
    assert store["audit_logs"][0]["action"] == "rider.verify"


def test_rider_reject_stores_reason_and_unknown_is_404():
    store = make_store()
    client, ctx = make_client(store)
    with ctx:
        r = client.post(
            "/staff/riders/r2/verify", headers=H,
            json={"approved": False, "rejection_reason": "Bike copy unclear"},
        )
        assert r.status_code == 200, r.text
        assert store["rider_profiles"][1]["verification_status"] == "rejected"
        assert store["rider_profiles"][1]["rejection_reason"] == "Bike copy unclear"
        r = client.post("/staff/riders/nope/verify", headers=H, json={"approved": True})
        assert r.status_code == 404


def test_customer_list_pending_includes_submitted_with_kyc_docs():
    store = make_store()
    client, ctx = make_client(store)
    with ctx:
        r = client.get("/staff/customers?verification_status=pending", headers=H)
    assert r.status_code == 200, r.text
    body = r.json()
    assert {i["id"] for i in body["items"]} == {"c1", "c2"}
    c1 = next(i for i in body["items"] if i["id"] == "c1")
    sub = c1["verification_submission"]
    assert sub["status"] == "submitted"
    assert sub["documents"]["cnic_front_url"].startswith(
        "https://signed.example/customer-documents/"
    )
    c2 = next(i for i in body["items"] if i["id"] == "c2")
    assert c2["verification_submission"] is None
    assert body["counts"] == {"submitted": 1, "pending": 1}


def test_customer_approve_syncs_profile_and_submission():
    store = make_store()
    client, ctx = make_client(store)
    with ctx:
        r = client.post("/staff/customers/c1/verify", headers=H, json={"approved": True})
    assert r.status_code == 200, r.text
    assert store["customer_profiles"][0]["verification_status"] == "approved"
    assert store["customer_verifications"][0]["status"] == "approved"


def test_approvals_require_staff_key():
    store = make_store()
    client, ctx = make_client(store)
    with ctx:
        assert client.get("/staff/riders").status_code == 401
        assert client.post(
            "/staff/riders/r1/verify", json={"approved": True}
        ).status_code == 401
