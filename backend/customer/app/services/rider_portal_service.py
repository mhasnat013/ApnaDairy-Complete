"""Rider-portal data access for the B2C customer backend.

Binds to the real MOBILE Supabase project (service-role client, same as
the other B2C services). New tables come from migration
database/customer/11_rider_tables.sql (NOT applied here — stage only):
    rider_profiles, rider_documents, rides.
Existing tables read (defensively — column names are read with .get, so
an order row missing an address/total degrades to null/0, never a crash):
    customer_deliveries (unassigned offers + live location + chat thread),
    customer_orders (totals, payment method, addresses),
    customer_profiles (customer name/phone for the rider's screens).

One active ride is enforced here, not just in the app: accept fails while
the rider has an accepted/picked-up ride, and every status change checks
the ride belongs to the rider and follows accepted -> picked_up ->
delivered (cancel only from accepted/picked_up).
"""
from datetime import datetime, timezone
import logging
import re
from typing import Any, Optional

from fastapi import HTTPException

from app.db.supabase_client import get_mobile_client
from app.services import rider_service

logger = logging.getLogger(__name__)

_PROFILES = "rider_profiles"
_DOCUMENTS = "rider_documents"
_RIDES = "rides"
_DELIVERIES = "customer_deliveries"
_ORDERS = "customer_orders"
_CUSTOMERS = "customer_profiles"
_NOTIFICATIONS = "customer_notifications"

BUCKET = "rider-documents"  # private bucket; create in Supabase Storage first
MAX_UPLOAD_BYTES = 5 * 1024 * 1024

DOC_TYPES = {
    "bike_front",
    "bike_back",
    "bike_copy_front",
    "bike_copy_back",
    "cnic_front",
    "cnic_back",
    "selfie",
}

ACTIVE_STATUSES = ("accepted", "picked_up")
OFFER_STATUSES = ("pending", "accepted", "preparing", "dispatched")
_PHONE_RE = re.compile(r"^03\d{9}$")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _as_list(value: Any) -> list[dict[str, Any]]:
    return value if isinstance(value, list) else []


def _as_float(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _valid_pk_phone(value: str) -> bool:
    return bool(_PHONE_RE.match(re.sub(r"\D", "", value)))


# ---------------------------------------------------------------- profiles

def get_rider_by_auth(auth_user_id: str) -> Optional[dict[str, Any]]:
    """rider_profiles row for the auth user, or None (onboarding not done)."""
    client = get_mobile_client()
    resp = (
        client.table(_PROFILES)
        .select("*")
        .eq("auth_user_id", auth_user_id)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else None


def _require_rider(auth_user_id: str) -> dict[str, Any]:
    row = get_rider_by_auth(auth_user_id)
    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Rider profile not found. Complete onboarding first.",
        )
    return row


def upsert_profile(
    auth_user_id: str, email: Optional[str], data: dict[str, Any]
) -> dict[str, Any]:
    """Create the rider_profiles row on first save, update it afterwards.
    WhatsApp + phone are compulsory for going online; both are validated
    here (the app validates too, but the server is the authority)."""
    for key in ("phone", "whatsapp_number"):
        value = data.get(key)
        if value is not None and not _valid_pk_phone(str(value)):
            raise HTTPException(
                status_code=422,
                detail=f"Enter a valid {key.replace('_', ' ')} (03XXXXXXXXX).",
            )
    client = get_mobile_client()
    existing = get_rider_by_auth(auth_user_id)
    clean = {k: v for k, v in data.items() if v is not None}
    if existing is None:
        row = {"auth_user_id": auth_user_id, "email": email, **clean}
        resp = client.table(_PROFILES).insert(row).execute()
        rows = resp.data or []
        if not rows:
            raise HTTPException(status_code=500, detail="Could not save the rider profile.")
        return rows[0]
    resp = (
        client.table(_PROFILES)
        .update({**clean, "updated_at": _now_iso()})
        .eq("id", existing["id"])
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else existing


def get_me(auth_user_id: str, email: Optional[str]) -> dict[str, Any]:
    row = get_rider_by_auth(auth_user_id)
    active = get_active_ride_row(row["id"]) if row else None
    return {
        "user_id": auth_user_id,
        "email": email,
        "rider_profile": row,
        "verification_status": (row or {}).get("verification_status", "pending"),
        "has_active_ride": active is not None,
    }


# --------------------------------------------------------------- documents

def list_documents(rider_id: str) -> list[dict[str, Any]]:
    client = get_mobile_client()
    resp = (
        client.table(_DOCUMENTS)
        .select("doc_type,path")
        .eq("rider_id", rider_id)
        .execute()
    )
    return resp.data or []


def store_document(
    rider_id: str, contents: bytes, filename: str, doc_type: str
) -> str:
    """Store one photo in the rider-documents bucket + upsert its row."""
    if doc_type not in DOC_TYPES:
        raise HTTPException(status_code=422, detail="Unknown document type.")
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413, detail="This photo is too large (max 5 MB)."
        )
    path = f"{rider_id}/{doc_type}.jpg"
    client = get_mobile_client()
    try:
        client.storage.from_(BUCKET).upload(
            path, contents, {"content-type": "image/jpeg", "upsert": "true"}
        )
    except Exception as exc:
        if "not found" in str(exc).lower():
            raise HTTPException(
                status_code=503, detail="Document storage not configured yet."
            ) from exc
        raise HTTPException(status_code=500, detail="Document upload failed.") from exc
    existing = (
        client.table(_DOCUMENTS)
        .select("id")
        .eq("rider_id", rider_id)
        .eq("doc_type", doc_type)
        .limit(1)
        .execute()
    )
    rows = existing.data or []
    if rows:
        client.table(_DOCUMENTS).update({"path": path}).eq("id", rows[0]["id"]).execute()
    else:
        client.table(_DOCUMENTS).insert(
            {"rider_id": rider_id, "doc_type": doc_type, "path": path}
        ).execute()
    return path


def submit_verification(rider_id: str) -> str:
    """File for SuperAdmin review. Requires all 7 documents first; approval
    itself is a staff action (no endpoint here approves a rider)."""
    docs = {d.get("doc_type") for d in list_documents(rider_id) if d.get("path")}
    missing = sorted(DOC_TYPES - docs)
    if missing:
        raise HTTPException(
            status_code=422,
            detail=f"Upload all documents first. Missing: {', '.join(missing)}.",
        )
    client = get_mobile_client()
    client.table(_PROFILES).update(
        {"verification_status": "submitted", "updated_at": _now_iso()}
    ).eq("id", rider_id).execute()
    return "submitted"


# ------------------------------------------------------------------- rides

def _order_info(order_id: Optional[str]) -> dict[str, Any]:
    """Order row fields the rider screens need, read defensively."""
    if not order_id:
        return {}
    client = get_mobile_client()
    resp = (
        client.table(_ORDERS).select("*").eq("id", order_id).limit(1).execute()
    )
    rows = resp.data or []
    if not rows:
        return {}
    row = rows[0]
    customer: dict[str, Any] = {}
    customer_id = row.get("customer_id")
    if customer_id:
        cresp = (
            client.table(_CUSTOMERS)
            .select("first_name,last_name,phone")
            .eq("id", customer_id)
            .limit(1)
            .execute()
        )
        crows = cresp.data or []
        if crows:
            customer = crows[0]
    first = (customer.get("first_name") or "").strip()
    last = (customer.get("last_name") or "").strip()
    return {
        "customer_name": (f"{first} {last}".strip()) or None,
        "customer_phone": customer.get("phone"),
        "pickup_address": (
            row.get("pickup_address")
            or row.get("shop_address")
            or row.get("manager_address")
        ),
        "delivery_address": (
            row.get("delivery_address") or row.get("address") or row.get("customer_address")
        ),
        "total_amount": _as_float(row.get("total_amount") or row.get("total")),
        "payment_method": row.get("payment_method"),
    }


def _notify_customer(customer_id: Optional[str], title: str, body: str) -> None:
    """Insert into mobile.customer_notifications (kind="delivery");
    failures never break the caller. Same fail-open pattern as
    order_service._notify. Skipped when the customer cannot be determined."""
    if not customer_id:
        return
    try:
        get_mobile_client().table(_NOTIFICATIONS).insert(
            {
                "customer_id": customer_id,
                "title": title,
                "body": body,
                "kind": "delivery",
            }
        ).execute()
    except Exception as exc:  # noqa: BLE001 - notifications must not break rides
        logger.warning("rider notification insert failed: %s", exc)


def _customer_id_for_order(order_id: Optional[str]) -> Optional[str]:
    """customer_id from the order row, read defensively; None when the
    order is missing or has no customer."""
    if not order_id:
        return None
    try:
        client = get_mobile_client()
        resp = (
            client.table(_ORDERS)
            .select("customer_id")
            .eq("id", order_id)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        return rows[0].get("customer_id") if rows else None
    except Exception as exc:  # noqa: BLE001 - notification lookup must not break rides
        logger.warning("customer lookup failed for order %s: %s", order_id, exc)
        return None


def _ride_out(row: dict[str, Any]) -> dict[str, Any]:
    info = _order_info(row.get("order_id"))
    live_latitude = None
    live_longitude = None
    live_updated_at = None
    delivery_id = row.get("delivery_id")
    if delivery_id:
        try:
            delivery = rider_service.get_delivery_by_id(delivery_id)
        except Exception as exc:  # noqa: BLE001 - live position must never break the ride view
            logger.warning("live location lookup failed for %s: %s", delivery_id, exc)
            delivery = None
        if delivery:
            live_latitude = delivery.get("current_latitude")
            live_longitude = delivery.get("current_longitude")
            live_updated_at = (
                delivery.get("location_updated_at") or delivery.get("updated_at")
            )
    return {
        "id": str(row.get("id")),
        "order_id": row.get("order_id"),
        "delivery_id": row.get("delivery_id"),
        "status": row.get("status"),
        "customer_name": info.get("customer_name"),
        "customer_phone": info.get("customer_phone"),
        "pickup_address": info.get("pickup_address"),
        "delivery_address": info.get("delivery_address"),
        "total_amount": info.get("total_amount", 0),
        "payment_method": info.get("payment_method"),
        "live_latitude": live_latitude,
        "live_longitude": live_longitude,
        "live_updated_at": live_updated_at,
        "created_at": row.get("created_at"),
        "accepted_at": row.get("accepted_at"),
        "picked_up_at": row.get("picked_up_at"),
        "delivered_at": row.get("delivered_at"),
    }


def get_active_ride_row(rider_id: str) -> Optional[dict[str, Any]]:
    client = get_mobile_client()
    resp = (
        client.table(_RIDES)
        .select("*")
        .eq("rider_id", rider_id)
        .in_("status", list(ACTIVE_STATUSES))
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else None


def list_available_rides() -> list[dict[str, Any]]:
    """Unassigned deliveries in a dispatchable state, newest first."""
    client = get_mobile_client()
    resp = (
        client.table(_DELIVERIES)
        .select("*")
        .is_("rider_id", "null")
        .in_("status", list(OFFER_STATUSES))
        .order("assigned_at", desc=True)
        .limit(50)
        .execute()
    )
    out = []
    for row in resp.data or []:
        info = _order_info(row.get("order_id"))
        out.append(
            {
                "delivery_id": str(row.get("id")),
                "order_id": row.get("order_id"),
                "customer_name": info.get("customer_name"),
                "pickup_address": info.get("pickup_address"),
                "delivery_address": info.get("delivery_address"),
                "total_amount": info.get("total_amount", 0),
                "payment_method": info.get("payment_method"),
                "created_at": row.get("assigned_at") or row.get("created_at"),
            }
        )
    return out


def list_rides(rider_id: str) -> list[dict[str, Any]]:
    client = get_mobile_client()
    resp = (
        client.table(_RIDES)
        .select("*")
        .eq("rider_id", rider_id)
        .order("created_at", desc=True)
        .limit(100)
        .execute()
    )
    return [_ride_out(r) for r in (resp.data or [])]


def _get_ride(rider_id: str, ride_id: str) -> Optional[dict[str, Any]]:
    client = get_mobile_client()
    resp = (
        client.table(_RIDES)
        .select("*")
        .eq("id", ride_id)
        .eq("rider_id", rider_id)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else None


def accept_ride(rider: dict[str, Any], delivery_id: str) -> dict[str, Any]:
    """Accept an unassigned delivery. 409 while another ride is active;
    409 if another rider took it first (rider_id no longer null)."""
    if get_active_ride_row(rider["id"]) is not None:
        raise HTTPException(
            status_code=409,
            detail="You already have an active ride. Finish or cancel it first.",
        )
    delivery = rider_service.get_delivery_by_id(delivery_id)
    if delivery is None:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    if delivery.get("rider_id"):
        raise HTTPException(
            status_code=409, detail="This ride was already taken by another rider."
        )
    client = get_mobile_client()
    client.table(_DELIVERIES).update(
        {
            "rider_id": rider["id"],
            "rider_name": rider.get("full_name"),
            "rider_phone": rider.get("phone"),
            "vehicle_label": rider.get("bike_model"),
            "vehicle_plate": rider.get("bike_plate"),
        }
    ).eq("id", delivery_id).execute()
    events = _as_list(delivery.get("events"))
    events.append({"status": "accepted", "at": _now_iso(), "note": "Rider accepted the ride."})
    client.table(_DELIVERIES).update({"events": events}).eq("id", delivery_id).execute()
    resp = (
        client.table(_RIDES)
        .insert(
            {
                "rider_id": rider["id"],
                "order_id": delivery.get("order_id"),
                "delivery_id": delivery_id,
                "status": "accepted",
                "accepted_at": _now_iso(),
            }
        )
        .execute()
    )
    rows = resp.data or []
    if not rows:
        raise HTTPException(status_code=500, detail="Could not accept the ride.")
    return _ride_out(rows[0])


def update_ride_status(
    rider_id: str, ride_id: str, status: str
) -> dict[str, Any]:
    """accepted -> picked_up -> delivered only; anything else is a 422."""
    row = _get_ride(rider_id, ride_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Ride not found.")
    current = row.get("status")
    allowed = {"accepted": "picked_up", "picked_up": "delivered"}
    if allowed.get(current) != status:
        raise HTTPException(
            status_code=422,
            detail=f"Cannot move a {current} ride to {status}.",
        )
    client = get_mobile_client()
    patch: dict[str, Any] = {"status": status, "updated_at": _now_iso()}
    if status == "picked_up":
        patch["picked_up_at"] = _now_iso()
    else:
        patch["delivered_at"] = _now_iso()
    client.table(_RIDES).update(patch).eq("id", ride_id).execute()
    delivery_id = row.get("delivery_id")
    if delivery_id:
        delivery = rider_service.get_delivery_by_id(delivery_id)
        if delivery is not None:
            events = _as_list(delivery.get("events"))
            events.append(
                {
                    "status": "dispatched" if status == "picked_up" else "delivered",
                    "at": _now_iso(),
                    "note": "Order picked up." if status == "picked_up" else "Order delivered.",
                }
            )
            update: dict[str, Any] = {"events": events}
            if status == "picked_up":
                update["status"] = "dispatched"
            else:
                update["status"] = "delivered"
                update["delivered_at"] = _now_iso()
            client.table(_DELIVERIES).update(update).eq("id", delivery_id).execute()
    if status == "picked_up":
        _notify_customer(
            _customer_id_for_order(row.get("order_id")),
            "Rider picked up your order",
            "Your rider has picked up your order and is on the way.",
        )
    else:
        _notify_customer(
            _customer_id_for_order(row.get("order_id")),
            "Your order was delivered",
            "Your order has been delivered. Thank you!",
        )
    return _ride_out({**row, **patch})


def cancel_ride(
    rider_id: str, ride_id: str, reason: Optional[str]
) -> dict[str, Any]:
    """Cancel an active ride; the delivery is freed for another rider."""
    row = _get_ride(rider_id, ride_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Ride not found.")
    if row.get("status") not in ACTIVE_STATUSES:
        raise HTTPException(
            status_code=422,
            detail=f"Cannot cancel a {row.get('status')} ride.",
        )
    client = get_mobile_client()
    client.table(_RIDES).update(
        {
            "status": "cancelled",
            "cancel_reason": reason,
            "cancelled_at": _now_iso(),
            "updated_at": _now_iso(),
        }
    ).eq("id", ride_id).execute()
    delivery_id = row.get("delivery_id")
    if delivery_id:
        delivery = rider_service.get_delivery_by_id(delivery_id)
        if delivery is not None:
            events = _as_list(delivery.get("events"))
            events.append(
                {"status": "cancelled", "at": _now_iso(), "note": reason or "Rider cancelled the ride."}
            )
            client.table(_DELIVERIES).update(
                {
                    "rider_id": None,
                    "rider_name": None,
                    "rider_phone": None,
                    "vehicle_label": None,
                    "vehicle_plate": None,
                    "events": events,
                }
            ).eq("id", delivery_id).execute()
    _notify_customer(
        _customer_id_for_order(row.get("order_id")),
        "Your rider cancelled the delivery",
        "Your rider cancelled the delivery. We will assign another rider shortly.",
    )
    return _ride_out({**row, "status": "cancelled"})


def post_location(
    rider_id: str, ride_id: str, latitude: float, longitude: float
) -> None:
    """Live coordinates from the rider's phone onto the delivery row, so
    the customer's tracking screen moves. Same store as the staff-keyed
    endpoint in app/api/v1/rider.py (update_location)."""
    row = _get_ride(rider_id, ride_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Ride not found.")
    if row.get("status") not in ACTIVE_STATUSES:
        raise HTTPException(status_code=422, detail="This ride is not active.")
    delivery_id = row.get("delivery_id")
    if not delivery_id:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    updated = rider_service.update_location(delivery_id, latitude, longitude)
    if updated is None:
        raise HTTPException(status_code=404, detail="Delivery not found.")


def get_performance(rider_id: str) -> dict[str, Any]:
    client = get_mobile_client()
    resp = (
        client.table(_RIDES).select("status,order_id").eq("rider_id", rider_id).execute()
    )
    rows = resp.data or []
    delivered = [r for r in rows if r.get("status") == "delivered"]
    value = 0.0
    for r in delivered:
        info = _order_info(r.get("order_id"))
        value += info.get("total_amount", 0)
    available = list_available_rides()
    return {
        "delivered_count": len(delivered),
        "active_count": len([r for r in rows if r.get("status") in ACTIVE_STATUSES]),
        "cancelled_count": len([r for r in rows if r.get("status") == "cancelled"]),
        "available_count": len(available),
        "delivered_order_value": value,
    }


def list_notifications(rider_id: str) -> list[dict[str, Any]]:
    """Ride-event feed (no separate notifications table is written for
    riders in v1 — read-tracking would need a column that does not exist)."""
    client = get_mobile_client()
    resp = (
        client.table(_RIDES)
        .select("*")
        .eq("rider_id", rider_id)
        .order("updated_at", desc=True)
        .limit(20)
        .execute()
    )
    titles = {
        "accepted": "Ride accepted",
        "picked_up": "Order picked up",
        "delivered": "Order delivered",
        "cancelled": "Ride cancelled",
    }
    out = []
    for r in resp.data or []:
        status = str(r.get("status") or "")
        out.append(
            {
                "id": str(r.get("id")),
                "ride_id": str(r.get("id")),
                "order_id": r.get("order_id"),
                "type": status,
                "title": titles.get(status, "Ride update"),
                "message": f"Order {str(r.get('order_id') or '')[:8]} — {titles.get(status, status)}."
                if r.get("order_id")
                else titles.get(status, "Ride update"),
                "created_at": r.get("updated_at") or r.get("created_at"),
            }
        )
    return out
