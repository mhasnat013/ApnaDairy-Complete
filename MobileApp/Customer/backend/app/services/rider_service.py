"""Rider/delivery data access for the B2C customer app.

Binds to the real `customer_deliveries` table in the MOBILE Supabase project
(read+write there is fine; the WEB project is never touched here).

Table columns (bind exactly):
    id, order_id, customer_id, rider_id, rider_name, rider_phone,
    vehicle_label, vehicle_plate, rider_rating, status,
    current_latitude, current_longitude, messages (JSON array of
    {from, sender_role, text, at} — the 3-way order thread: customer,
    rider and, during an active delivery, the area manager), events
    (JSON array of {status, at, note}),
    customer_rating, customer_rating_comment, rider_photo_path,
    assigned_at, delivered_at.

All JSON access is defensive (.get with defaults) since rows come from the
real database.
"""
from datetime import datetime, timezone
import logging
from typing import Any, Optional

from app.db.supabase_client import get_mobile_client

logger = logging.getLogger(__name__)

_TABLE = "customer_deliveries"

# Order chat lives only during an active delivery: delivered AND
# cancelled both close it and purge the thread (2026-12-14 rule).
CHAT_CLOSED_STATUSES = ("delivered", "cancelled")


def chat_closed(row: Optional[dict[str, Any]]) -> bool:
    return bool(row) and str(row.get("status")) in CHAT_CLOSED_STATUSES


def purge_delivery_chat(delivery_id: str) -> None:
    """Delete the order-chat thread on a delivery row. Best-effort:
    callers gate reads/sends on status too, so a failed purge never
    resurrects the chat."""
    if not delivery_id:
        return
    try:
        get_mobile_client().table(_TABLE).update({"messages": []}).eq(
            "id", delivery_id
        ).execute()
    except Exception as exc:  # noqa: BLE001 - status gate still closes chat
        logger.warning("chat purge failed for %s: %s", delivery_id, exc)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _as_list(value: Any) -> list[dict[str, Any]]:
    return value if isinstance(value, list) else []


def get_latest_delivery_for_order(order_id: str, customer_id: str) -> Optional[dict[str, Any]]:
    """Latest delivery row for an order owned by the customer, or None."""
    client = get_mobile_client()
    resp = (
        client.table(_TABLE)
        .select("*")
        .eq("order_id", order_id)
        .eq("customer_id", customer_id)
        .order("assigned_at", desc=True)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else None


def get_delivery(delivery_id: str, customer_id: str) -> Optional[dict[str, Any]]:
    """Delivery row only if it belongs to the customer, else None."""
    client = get_mobile_client()
    resp = (
        client.table(_TABLE)
        .select("*")
        .eq("id", delivery_id)
        .eq("customer_id", customer_id)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else None


def append_customer_message(delivery_id: str, customer_id: str, text: str) -> Optional[list[dict[str, Any]]]:
    """Append a customer chat message; returns the updated list, or None if
    the delivery is not owned by the customer. Raises
    ValueError("chat_closed") when the delivery is delivered — the chat
    closes on delivery and nothing is saved afterwards (2026-12-09
    rule 3)."""
    row = get_delivery(delivery_id, customer_id)
    if row is None:
        return None
    if chat_closed(row):
        purge_delivery_chat(delivery_id)
        raise ValueError("chat_closed")
    messages = _as_list(row.get("messages"))
    messages.append(
        {"from": "customer", "sender_role": "customer", "text": text, "at": _now_iso()}
    )
    client = get_mobile_client()
    client.table(_TABLE).update({"messages": messages}).eq("id", delivery_id).execute()
    return messages


def get_delivery_by_id(delivery_id: str) -> Optional[dict[str, Any]]:
    """Delivery row by id without customer scoping (staff use), or None."""
    client = get_mobile_client()
    resp = (
        client.table(_TABLE)
        .select("*")
        .eq("id", delivery_id)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else None


def append_rider_message(delivery_id: str, text: str) -> Optional[list[dict[str, Any]]]:
    """Append a rider chat message; returns the updated list, or None if
    the delivery does not exist. Message shape mirrors append_customer_message
    exactly ({from, text, at}) so the customer chat screen renders it.
    Raises ValueError("chat_closed") when the delivery is delivered —
    the chat closes on delivery and nothing is saved afterwards
    (2026-12-09 rule 3)."""
    row = get_delivery_by_id(delivery_id)
    if row is None:
        return None
    if chat_closed(row):
        purge_delivery_chat(delivery_id)
        raise ValueError("chat_closed")
    messages = _as_list(row.get("messages"))
    messages.append(
        {"from": "rider", "sender_role": "rider", "text": text, "at": _now_iso()}
    )
    client = get_mobile_client()
    client.table(_TABLE).update({"messages": messages}).eq("id", delivery_id).execute()
    return messages


def get_latest_delivery_by_order(order_id: str) -> Optional[dict[str, Any]]:
    """Latest delivery row for an order, no customer scoping (staff /
    area-manager use), or None."""
    client = get_mobile_client()
    resp = (
        client.table(_TABLE)
        .select("*")
        .eq("order_id", order_id)
        .order("assigned_at", desc=True)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else None


def append_manager_message(delivery_id: str, text: str) -> Optional[list[dict[str, Any]]]:
    """Append an area-manager chat message to the SAME order thread the
    customer and rider use (3-way chat during an active delivery,
    rider v2). Message shape mirrors the customer/rider appends
    ({from, sender_role, text, at}) so every existing chat screen
    renders it; sender_role/from are both "manager". Raises
    ValueError("chat_closed") when the delivery is delivered — the
    thread was purged at delivery and nothing is saved afterwards."""
    row = get_delivery_by_id(delivery_id)
    if row is None:
        return None
    if chat_closed(row):
        purge_delivery_chat(delivery_id)
        raise ValueError("chat_closed")
    messages = _as_list(row.get("messages"))
    messages.append(
        {"from": "manager", "sender_role": "manager", "text": text, "at": _now_iso()}
    )
    client = get_mobile_client()
    client.table(_TABLE).update({"messages": messages}).eq("id", delivery_id).execute()
    return messages


def update_location(
    delivery_id: str, latitude: float, longitude: float
) -> Optional[dict[str, Any]]:
    """Update a delivery's live coordinates (staff/rider use).

    Returns the updated row, or None if the delivery does not exist.
    The updated_at stamp is best-effort: the column is added by
    migration 09 (database/customer/09_customer_deliveries_updated_at.sql)
    and may not exist yet — the coordinates are always saved either way.
    The location_updated_at stamp (SQL 14,
    database/customer/14_rider_live_location.sql) is stamped the same
    best-effort way, so the customer view can tell how fresh the live
    position is; it is skipped silently when the column is not applied yet.
    """
    row = get_delivery_by_id(delivery_id)
    if row is None:
        return None
    client = get_mobile_client()
    resp = (
        client.table(_TABLE)
        .update({"current_latitude": latitude, "current_longitude": longitude})
        .eq("id", delivery_id)
        .execute()
    )
    rows = resp.data or []
    updated = rows[0] if rows else row
    try:
        client.table(_TABLE).update({"updated_at": _now_iso()}).eq(
            "id", delivery_id
        ).execute()
    except Exception as exc:  # noqa: BLE001 - column may not exist yet
        logger.warning(
            "delivery updated_at stamp skipped for %s: %s", delivery_id, exc
        )
    try:
        client.table(_TABLE).update({"location_updated_at": _now_iso()}).eq(
            "id", delivery_id
        ).execute()
    except Exception as exc:  # noqa: BLE001 - SQL 14 column may not exist yet
        logger.warning(
            "delivery location_updated_at stamp skipped for %s: %s",
            delivery_id,
            exc,
        )
    return updated


def rate_delivery(
    delivery_id: str,
    customer_id: str,
    rating: int,
    comment: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    """Rate a delivered delivery. Returns the updated row; None if not owned
    by the customer; raises ValueError("not_delivered") if not delivered."""
    row = get_delivery(delivery_id, customer_id)
    if row is None:
        return None
    if row.get("status") != "delivered":
        raise ValueError("not_delivered")
    client = get_mobile_client()
    resp = (
        client.table(_TABLE)
        .update({"customer_rating": rating, "customer_rating_comment": comment})
        .eq("id", delivery_id)
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else None
