"""Staff (web-admin) service: order management, payment verification, complaint
handling, customer verification.

Reads/writes the MOBILE Supabase project only. Every mutation appends a row to
audit_logs (best effort) and creates a customer_notifications entry.
"""
import logging
import secrets
import re
from datetime import datetime, timezone

from fastapi import HTTPException

from app.db.supabase_client import get_mobile_client, get_web_client
from app.services import delivery_schedule, payment_service
from app.services.order_service import _sync_mirror_status, customer_order_number, pull_web_status
from app.services.rider_portal_service import OFFER_STATUSES, _sync_customer_order_status, items_summary

STAFF_ACTOR = "staff"

logger = logging.getLogger(__name__)


def _new_code(exclude: str | None = None) -> str:
    """Cryptographically random 4-digit code distinct from `exclude`."""
    while True:
        code = f"{1000 + secrets.randbelow(9000)}"
        if code != exclude:
            return code

#: Allowed order status transitions.
ORDER_TRANSITIONS = {
    # Vocabulary matches the customer_orders.status CHECK constraint
    # in the real DB (seed data uses accepted/preparing/dispatched).
    "pending": ["accepted", "rejected"],
    "accepted": ["preparing", "cancelled"],
    "preparing": ["dispatched", "cancelled"],
    "dispatched": ["delivered"],
    "delivered": [],
    "rejected": [],
    "cancelled": [],
}

#: Allowed complaint statuses (for staff responses).
COMPLAINT_STATUSES = {"open", "in_review", "resolved", "rejected"}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _audit(action: str, entity: str, entity_id: str, meta: dict | None = None) -> None:
    """Best-effort audit row: must never break the staff action itself."""
    try:
        get_mobile_client().table("audit_logs").insert(
            {
                "actor": STAFF_ACTOR,
                "action": action,
                "entity": entity,
                "entity_id": entity_id,
                "meta": meta or {},
                "created_at": _now_iso(),
            }
        ).execute()
    except Exception:
        pass


def _notify(customer_id: str, title: str, body: str, kind: str) -> None:
    if not customer_id:
        return
    try:
        get_mobile_client().table("customer_notifications").insert(
            {
                "customer_id": customer_id,
                "title": title,
                "body": body,
                "kind": kind,
                "is_read": False,
                "created_at": _now_iso(),
            }
        ).execute()
    except Exception:
        pass


def _get_by_id(table: str, row_id: str, not_found_detail: str) -> dict:
    res = (
        get_mobile_client().table(table).select("*").eq("id", row_id).execute()
    )
    rows = res.data or []
    if not rows:
        raise HTTPException(status_code=404, detail=not_found_detail)
    return rows[0]


def _latest_delivery(order_id: str) -> dict | None:
    """Newest customer_deliveries row for an order, or None (skipped gracefully)."""
    res = (
        get_mobile_client()
        .table("customer_deliveries")
        .select("*")
        .eq("order_id", order_id)
        .order("assigned_at", desc=True)
        .limit(1)
        .execute()
    )
    rows = res.data or []
    return rows[0] if rows else None



def _payment_view(order: dict) -> dict:
    """Manager order-tab payment sub-tab fields for one order: method,
    status (pending/submitted/verified/rejected), JazzCash sender
    details, signed receipt picture URL, both codes, COD breakdown.
    Fail-open display data."""
    checkout = dict(order.get("customer_checkout") or {})
    details = checkout.get("payment_details") or {}
    payment = None
    try:
        payment = payment_service.get_active_payment_for_order(get_mobile_client(), str(order.get("id")))
    except Exception:
        payment = None
    receipt_path = (payment or {}).get("receipt_path") or order.get("payment_receipt_path")
    receipt_url = None
    if receipt_path:
        try:
            receipt_url = payment_service.receipt_signed_url(get_mobile_client(), str(receipt_path))
        except Exception:
            receipt_url = None
    method = (payment or {}).get("method") or details.get("method") or checkout.get("payment_method")
    pstatus = (payment or {}).get("status") or details.get("status")
    # Normalise for manager sub-tabs: submitted == payment pending.
    tab = {"submitted": "payment_pending", "pending": "payment_pending",
           "verified": "verified", "paid": "verified", "rejected": "rejected"}.get(str(pstatus or ""), pstatus)
    fee = order.get("delivery_fee") if order.get("delivery_fee") is not None else checkout.get("delivery_fee")
    total = float(order.get("total_amount") or 0)
    return {
        "payment_id": (payment or {}).get("id"),
        "payment_method": method,
        "payment_status": pstatus,
        "payment_tab": tab,
        "payment_details": details or None,
        "receipt_path": receipt_path,
        "receipt_url": receipt_url,
        # Manager sees ONLY the pickup code. The delivery code stays
        # with the customer; it is never sent on the staff channel.
        "pickup_code": checkout.get("pickup_code"),
        "order_price": total,
        "ride_price": fee,
        "distance_km": order.get("distance_km") if order.get("distance_km") is not None else checkout.get("distance_km"),
        "delivery_fee": fee,
        "fulfilment_type": order.get("fulfilment_type") or checkout.get("fulfilment_type"),
        **delivery_schedule.schedule_fields(checkout),
        # Rider fare is always cash: COD = order + fare, online = fare only.
        "cash_to_collect": (total + float(fee or 0)) if str(method or "").lower() == "cod" else float(fee or 0),
    }


def _ensure_manager_pickup_code(order: dict) -> None:
    """Legacy delivery orders placed before pickup codes: mint+persist
    one so manager can show it and rider entry can match. No-op for
    pickup-fulfilment / terminal orders or when a code exists."""
    checkout = dict(order.get("customer_checkout") or {})
    fulfilment = order.get("fulfilment_type") or checkout.get("fulfilment_type")
    existing_pickup = str(checkout.get("pickup_code") or "").strip()
    if fulfilment != "delivery" or (
        existing_pickup and existing_pickup != str(checkout.get("delivery_code") or "").strip()
    ):
        return
    if str(order.get("status")) in ("delivered", "cancelled", "rejected"):
        return
    checkout["pickup_code"] = _new_code(
        exclude=str(checkout.get("delivery_code") or "").strip() or None
    )
    order["customer_checkout"] = checkout
    try:
        get_mobile_client().table("customer_orders").update(
            {"customer_checkout": checkout}).eq("id", str(order.get("id"))).execute()
    except Exception:
        pass

# ---------------------------------------------------------------- orders ----


def list_orders(
    area_manager_id: str | None, status: str | None, page: int, page_size: int
) -> dict:
    q = (
        get_mobile_client()
        .table("customer_orders")
        .select("*")
        .order("created_at", desc=True)
    )
    if area_manager_id:
        q = q.eq("area_manager_id", area_manager_id)
    if status:
        q = q.eq("status", status)
    start = max(0, (page - 1) * page_size)
    res = q.range(start, start + page_size - 1).execute()
    items = res.data or []
    # Manager web may have moved the shop order directly; pull that
    # status back so the staff board and mobile agree (two-way sync).
    pull_web_status(items)
    if status:
        items = [i for i in items if i.get("status") == status]
    for i in items:
        _ensure_manager_pickup_code(i)
        i.update(_payment_view(i))
        # Raw checkout JSON carries both codes — strip them from the
        # staff payload (pickup_code above is the manager's copy).
        if isinstance(i.get("customer_checkout"), dict):
            i["customer_checkout"] = {
                k: v for k, v in i["customer_checkout"].items()
                if k not in ("pickup_code", "delivery_code")
            }
    return {
        "items": items,
        "page": page,
        "page_size": page_size,
    }


def set_order_status(order_id: str, status: str, note: str | None) -> dict:
    order = _get_by_id("customer_orders", order_id, "Order not found.")
    pull_web_status([order])
    current = order.get("status")
    allowed = ORDER_TRANSITIONS.get(current, [])
    if status not in allowed:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid status transition: {current} -> {status}.",
        )
    now = _now_iso()
    upd = (
        get_mobile_client()
        .table("customer_orders")
        .update({"status": status, "updated_at": now})
        .eq("id", order_id)
        .execute()
    )
    updated = (upd.data or [order])[0]

    # Mirror the new status to the web shop order (fail-open: a mirror
    # failure never fails the staff status change).
    _sync_mirror_status(order.get("web_order_id"), status)

    # Append a staff event to the order's delivery timeline (graceful if none).
    delivery = _latest_delivery(order_id)
    if delivery is not None:
        events = delivery.get("events") or []
        events.append({ "status": status, "at": now, "note": note, "by": STAFF_ACTOR})
        delivery_update: dict = {"events": events}
        if status == "delivered":
            # Same chat-close rule as the rider delivered transition
            # (2026-12-09 rule 3): the delivery row itself is marked
            # delivered and its chat messages are deleted, so the chat
            # endpoints return closed/empty whichever path delivered
            # the order.
            delivery_update.update(
                {"status": "delivered", "delivered_at": now, "messages": []}
            )
        get_mobile_client().table("customer_deliveries").update(
            delivery_update
        ).eq("id", delivery["id"]).execute()

    _notify(
        order.get("customer_id"),
        f"Order {status}",
        f"Your order is now {status}." + (f" Note: {note}" if note else ""),
        "order",
    )
    _audit(
        "order.status",
        "customer_orders",
        order_id,
        {"from": current, "to": status, "note": note},
    )
    return updated


def _resolve_app_rider(rider_id: str | None, rider_phone: str) -> dict | None:
    """Registered rider_profiles row for a manual assignment: by id when
    staff sends one, else by phone match (digits compared, so
    0300-1234567 == 03001234567). None = external rider (name/phone
    only). Fail-open: a lookup hiccup degrades to external, never 500s
    the assignment."""
    try:
        client = get_mobile_client()
        if rider_id:
            res = client.table("rider_profiles").select("*").eq("id", rider_id).limit(1).execute()
            rows = res.data or []
            return rows[0] if rows else None
        digits = re.sub(r"\D", "", rider_phone or "")
        if not digits:
            return None
        res = client.table("rider_profiles").select("*").limit(500).execute()
        for row in res.data or []:
            for key in ("phone", "whatsapp_number"):
                if re.sub(r"\D", "", str(row.get(key) or "")) == digits:
                    return row
    except Exception as exc:  # noqa: BLE001 - degrade to external rider
        logger.warning("manual assign rider lookup failed: %s", exc)
    return None


def _create_manual_ride(rider: dict, order_id: str, delivery_id: str, now: str) -> dict | None:
    """Create the rides row a manually assigned app rider needs: the
    rider app's Current screen reads rides by rider_id, so without this
    row a staff assignment was invisible to the rider (and the delivery
    stayed broadcast). Idempotent per delivery; one-active-ride rule
    enforced with a 409, same as dispatch accept."""
    client = get_mobile_client()
    existing = (
        client.table("rides").select("*").eq("delivery_id", delivery_id).execute()
    )
    for row in existing.data or []:
        if str(row.get("rider_id")) == str(rider["id"]) and row.get("status") in (
            "accepted", "picked_up", "on_the_way",
        ):
            return row
        if row.get("status") in ("accepted", "picked_up", "on_the_way"):
            # Reassignment supersedes the previous rider's ride.
            client.table("rides").update(
                {"status": "cancelled", "cancelled_at": now,
                 "cancel_reason": "Reassigned by staff."}
            ).eq("id", row["id"]).execute()
    active = (
        client.table("rides").select("id,status").eq("rider_id", rider["id"]).execute()
    )
    if any(r.get("status") in ("accepted", "picked_up", "on_the_way") for r in (active.data or [])):
        raise HTTPException(
            status_code=409,
            detail="This rider already has an active ride. Finish it first.",
        )
    res = client.table("rides").insert(
        {
            "rider_id": rider["id"],
            "order_id": order_id,
            "delivery_id": delivery_id,
            "status": "accepted",
            "accepted_at": now,
        }
    ).execute()
    rows = res.data or []
    return rows[0] if rows else None


def assign_rider(
    order_id: str,
    rider_name: str,
    rider_phone: str,
    vehicle_label: str | None,
    vehicle_plate: str | None,
    rider_id: str | None = None,
) -> dict:
    """Manual staff assignment creates a real dispatch: the delivery row
    leaves the unassigned broadcast (status 'assigned', rider_id set
    when the rider is registered), a rides row is created for an app
    rider so it appears on their Current screen, the order advances to
    accepted (rank-guarded), and a delivery code exists for the door
    check. External riders (no app profile) get the delivery row only."""
    order = _get_by_id("customer_orders", order_id, "Order not found.")
    pull_web_status([order])
    if str(order.get("status")) in ("delivered", "cancelled", "rejected"):
        raise HTTPException(status_code=422, detail="This order is closed.")
    rider = _resolve_app_rider(rider_id, rider_phone)
    if rider_id and rider is None:
        raise HTTPException(status_code=404, detail="Rider not found.")
    if rider is not None:
        # One-active-ride check BEFORE mutating the delivery, so a busy
        # rider rejection leaves the order still broadcast/unassigned.
        active = (
            get_mobile_client().table("rides").select("id,order_id,status")
            .eq("rider_id", rider["id"]).execute()
        )
        if any(
            r.get("status") in ("accepted", "picked_up", "on_the_way")
            and str(r.get("order_id")) != str(order_id)
            for r in (active.data or [])
        ):
            raise HTTPException(
                status_code=409,
                detail="This rider already has an active ride. Finish it first.",
            )
    now = _now_iso()
    event = {
        "status": "assigned",
        "at": now,
        "rider_name": rider_name,
        "rider_phone": rider_phone,
        "by": STAFF_ACTOR,
    }
    # One stable, separate pair in the checkout JSON (source of truth):
    # manager shows pickup_code, customer shows delivery_code. Mint
    # only what is missing/equal, persist, then mirror to the row.
    _ensure_manager_pickup_code(order)
    checkout = dict(order.get("customer_checkout") or {})
    if not str(checkout.get("delivery_code") or "").strip() or \
            str(checkout.get("delivery_code")).strip() == str(checkout.get("pickup_code") or "").strip():
        checkout["delivery_code"] = _new_code(
            exclude=str(checkout.get("pickup_code") or "").strip() or None)
        order["customer_checkout"] = checkout
        try:
            get_mobile_client().table("customer_orders").update(
                {"customer_checkout": checkout}).eq("id", str(order_id)).execute()
        except Exception:
            pass
    existing = _latest_delivery(order_id)
    client = get_mobile_client()
    fields = {
        "status": "assigned",
        "rider_id": rider["id"] if rider else None,
        "rider_name": rider_name,
        "rider_phone": rider_phone,
        "vehicle_label": vehicle_label or (rider or {}).get("bike_model"),
        "vehicle_plate": vehicle_plate or (rider or {}).get("bike_plate"),
    }
    if existing is not None:
        events = existing.get("events") or []
        events.append(event)
        payload = {**fields, "events": events}
        # Checkout pair wins, never mint a second code on the row.
        payload["delivery_code"] = checkout["delivery_code"]
        payload["pickup_code"] = checkout.get("pickup_code")
        try:
            res = client.table("customer_deliveries").update(payload).eq("id", existing["id"]).execute()
        except Exception:
            payload.pop("pickup_code", None)  # SQL 20 not applied yet
            try:
                res = client.table("customer_deliveries").update(payload).eq("id", existing["id"]).execute()
            except Exception:
                payload.pop("delivery_code", None)  # SQL 15 not applied yet
                res = client.table("customer_deliveries").update(payload).eq("id", existing["id"]).execute()
        delivery = (res.data or [{**existing, **payload}])[0]
    else:
        payload = {
            "order_id": order_id,
            "customer_id": order.get("customer_id"),
            **fields,
            "delivery_code": checkout["delivery_code"],
            "pickup_code": checkout.get("pickup_code"),
            "events": [event],
            "assigned_at": now,
        }
        try:
            res = client.table("customer_deliveries").insert(payload).execute()
        except Exception:
            payload.pop("pickup_code", None)  # SQL 20 not applied yet
            try:
                res = client.table("customer_deliveries").insert(payload).execute()
            except Exception:
                payload.pop("delivery_code", None)  # SQL 15 not applied yet
                res = client.table("customer_deliveries").insert(payload).execute()
        delivery = (res.data or [])[0]

    ride = None
    if rider is not None:
        ride = _create_manual_ride(rider, order_id, str(delivery["id"]), now)
    # Same advance as dispatch accept (rank-guarded, never regresses a
    # manager-side preparing/dispatched).
    _sync_customer_order_status(order_id, "accepted")

    _notify(
        order.get("customer_id"),
        "Rider assigned",
        f"{rider_name} ({rider_phone}) is delivering your order.",
        "delivery",
    )
    _audit(
        "order.assign_rider",
        "customer_deliveries",
        delivery["id"],
        {"order_id": order_id, "rider_name": rider_name,
         "rider_id": rider["id"] if rider else None,
         "ride_id": ride["id"] if ride else None},
    )
    return {**delivery, "ride_id": ride["id"] if ride else None,
            "dispatch_created": ride is not None}


def _unassigned_item(
    delivery: dict | None, order: dict | None
) -> dict:
    """One unassigned-delivery row for the staff board: assignment_status
    + assigned rider (null here) so the web admin can tell unassigned
    from assigned at a glance."""
    order_id = str(
        (delivery or {}).get("order_id") or (order or {}).get("id") or ""
    )
    if order is None and order_id:
        # Delivery-row path: read the order so distance/fee/schedule
        # show on the manager board, not just on legacy rows.
        try:
            rows = (
                get_mobile_client().table("customer_orders")
                .select("customer_id,fulfilment_type,distance_km,delivery_fee,customer_checkout")
                .eq("id", order_id).limit(1).execute().data or []
            )
            order = rows[0] if rows else None
        except Exception:
            order = None
    customer_id = (order or {}).get("customer_id") or (delivery or {}).get(
        "customer_id"
    )
    customer_name = None
    if customer_id:
        try:
            cresp = (
                get_mobile_client()
                .table("customer_profiles")
                .select("first_name,last_name")
                .eq("id", customer_id)
                .limit(1)
                .execute()
            )
            crows = cresp.data or []
            if crows:
                first = (crows[0].get("first_name") or "").strip()
                last = (crows[0].get("last_name") or "").strip()
                customer_name = f"{first} {last}".strip() or None
        except Exception:
            pass
    order_number = None
    if customer_id and order_id:
        try:
            order_number = customer_order_number(str(customer_id), order_id)
        except Exception:
            pass
    return {
        "order_id": order_id,
        "order_number": order_number,
        "customer_name": customer_name,
        "assignment_status": "unassigned",
        "assigned_rider": None,
        "delivery_id": str(delivery.get("id")) if delivery else None,
        "delivery_status": (delivery or {}).get("status"),
        "fulfilment_type": (order or {}).get("fulfilment_type"),
        "distance_km": (order or {}).get("distance_km"),
        "delivery_fee": (order or {}).get("delivery_fee"),
        **delivery_schedule.schedule_fields((order or {}).get("customer_checkout")),
        "items_summary": items_summary(order_id),
        "created_at": (
            (delivery or {}).get("assigned_at")
            or (delivery or {}).get("created_at")
            or (order or {}).get("created_at")
        ),
    }


def list_unassigned_deliveries() -> dict:
    """Delivery orders still waiting for a rider (manager-facing,
    GET /staff/unassigned-deliveries). Two sources: unassigned
    customer_deliveries rows (rider_id null, dispatchable state) and
    delivery orders with no delivery row at all (placed before dispatch
    rows existed at checkout). Newest first, capped at 50."""
    client = get_mobile_client()
    # No status=in.(...) filter here: customer_deliveries.status
    # rejects some OFFER_STATUSES values at the DB level (see
    # rider_portal_service.OFFER_STATUSES) — filter in Python.
    res = (
        client.table("customer_deliveries")
        .select("*")
        .is_("rider_id", "null")
        .order("assigned_at", desc=True)
        .limit(200)
        .execute()
    )
    rows = [r for r in (res.data or []) if r.get("status") in OFFER_STATUSES][:50]
    seen_orders = {str(r.get("order_id")) for r in rows if r.get("order_id")}
    orders = (
        client.table("customer_orders")
        .select(
            "id,customer_id,status,fulfilment_type,distance_km,delivery_fee,created_at,customer_checkout"
        )
        .eq("fulfilment_type", "delivery")
        .in_("status", ["pending", "accepted", "preparing"])
        .order("created_at", desc=True)
        .limit(50)
        .execute()
    )
    order_rows = {str(r.get("id")): r for r in (orders.data or [])}
    # An order with ANY delivery row (assigned or not) is covered by the
    # row path above — the legacy branch is only for orders with no row.
    covered: set[str] = set()
    if order_rows:
        cov = (
            client.table("customer_deliveries")
            .select("order_id")
            .in_("order_id", list(order_rows))
            .execute()
        )
        covered = {str(r.get("order_id")) for r in (cov.data or []) if r.get("order_id")}
    items = [
        _unassigned_item(r, order_rows.get(str(r.get("order_id")))) for r in rows
    ]
    for order_id, orow in order_rows.items():
        if order_id not in seen_orders and order_id not in covered:
            items.append(_unassigned_item(None, orow))
    items.sort(key=lambda i: str(i.get("created_at") or ""), reverse=True)
    return {"items": items[:50]}


# --------------------------------------------------------------- payments ----


def list_payments(status: str | None) -> dict:
    # Manager sub-tabs: ?status=payment_pending (JazzCash submitted +
    # COD pending), verified, rejected. Raw statuses still accepted.
    q = (
        get_mobile_client()
        .table("customer_payments")
        .select("*")
        .order("created_at", desc=True)
    )
    if status == "payment_pending":
        q = q.in_("status", ["submitted", "pending"])
    elif status:
        q = q.eq("status", status)
    items = q.execute().data or []
    for pay in items:
        order = {}
        try:
            rows = get_mobile_client().table("customer_orders").select("*").eq("id", str(pay.get("order_id"))).limit(1).execute().data or []
            order = rows[0] if rows else {}
        except Exception:
            order = {}
        view = _payment_view(order) if order else {}
        pay["receipt_url"] = view.get("receipt_url")
        pay["payment_details"] = view.get("payment_details")
        pay["payment_tab"] = view.get("payment_tab")
        pay["order_total"] = order.get("total_amount")
        pay["area_manager_id"] = order.get("area_manager_id")
        pay["web_order_id"] = order.get("web_order_id")
    return {"items": items}


def verify_payment(payment_id: str, verified: bool, note: str | None) -> dict:
    payment = _get_by_id("customer_payments", payment_id, "Payment not found.")
    new_status = "verified" if verified else "rejected"
    res = (
        get_mobile_client()
        .table("customer_payments")
        .update({"status": new_status, "verified_by": STAFF_ACTOR})
        .eq("id", payment_id)
        .execute()
    )
    updated = (res.data or [payment])[0]
    # Mirror decision to order checkout JSON + web shop order so the
    # manager web sub-tab and customer view agree (fail-open).
    try:
        orows = get_mobile_client().table("customer_orders").select("*").eq("id", str(payment.get("order_id"))).limit(1).execute().data or []
        if orows:
            order = orows[0]
            checkout = dict(order.get("customer_checkout") or {})
            details = dict(checkout.get("payment_details") or {})
            details["status"] = new_status
            checkout["payment_details"] = details
            get_mobile_client().table("customer_orders").update({"customer_checkout": checkout}).eq("id", str(order.get("id"))).execute()
            if order.get("web_order_id"):
                try:
                    get_web_client().table("shop_orders").update(
                        {"payment_status": new_status, "payment_details": details}
                    ).eq("id", str(order["web_order_id"])).execute()
                except Exception:
                    try:
                        get_web_client().table("shop_orders").update(
                            {"payment_status": new_status}
                        ).eq("id", str(order["web_order_id"])).execute()
                    except Exception:
                        pass
    except Exception:
        pass
    _notify(
        payment.get("customer_id"),
        f"Payment {new_status}",
        f"Your payment of {payment.get('amount')} was {new_status}."
        + (f" Note: {note}" if note else ""),
        "payment",
    )
    _audit(
        "payment.verify",
        "customer_payments",
        payment_id,
        {"verified": verified, "status": new_status, "note": note},
    )
    return updated


# ------------------------------------------------------------- complaints ----


def list_complaints(status: str | None) -> dict:
    q = (
        get_mobile_client()
        .table("customer_complaints")
        .select("*")
        .order("created_at", desc=True)
    )
    if status:
        q = q.eq("status", status)
    res = q.execute()
    return {"items": res.data or []}


def respond_complaint(
    complaint_id: str, text: str, status: str | None
) -> dict:
    complaint = _get_by_id("customer_complaints", complaint_id, "Complaint not found.")
    if status is not None and status not in COMPLAINT_STATUSES:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid complaint status: {status}.",
        )
    messages = complaint.get("messages") or []
    messages.append({"from": STAFF_ACTOR, "text": text, "at": _now_iso()})
    payload: dict = {"messages": messages, "updated_at": _now_iso()}
    if status is not None:
        payload["status"] = status
    res = (
        get_mobile_client()
        .table("customer_complaints")
        .update(payload)
        .eq("id", complaint_id)
        .execute()
    )
    updated = (res.data or [complaint])[0]
    _notify(
        complaint.get("customer_id"),
        "Complaint update",
        text,
        "complaint",
    )
    _audit(
        "complaint.respond",
        "customer_complaints",
        complaint_id,
        {"status": status, "text": text},
    )
    return updated


# -------------------------------------------------------------- customers ----

#: Private buckets holding KYC / rider documents (mobile project).
_CUSTOMER_DOCS_BUCKET = "customer-documents"
_RIDER_DOCS_BUCKET = "rider-documents"


def _signed_url(bucket: str, path: str | None) -> str | None:
    """1-hour signed URL for a private document, or None (fail-open:
    the approvals list must render even when storage is unreachable)."""
    if not path:
        return None
    try:
        res = (
            get_mobile_client()
            .storage.from_(bucket)
            .create_signed_url(path, 3600)
        )
        if isinstance(res, dict):
            return res.get("signedURL") or res.get("signed_url")
        signed = getattr(res, "signed_url", None) or getattr(
            res, "signedURL", None
        )
        return str(signed) if signed else None
    except Exception:
        return None


def _status_counts(table: str) -> dict:
    """{verification_status: n} for the approvals tab badges (fail-open)."""
    try:
        res = (
            get_mobile_client()
            .table(table)
            .select("verification_status")
            .limit(1000)
            .execute()
        )
        counts: dict = {}
        for row in res.data or []:
            key = row.get("verification_status") or "pending"
            counts[key] = counts.get(key, 0) + 1
        return counts
    except Exception:
        return {}


def _attach_customer_kyc(items: list[dict]) -> None:
    """Attach each customer's latest KYC submission (documents JSONB +
    signed CNIC/photo URLs) so SuperAdmin can actually review it.
    Fail-open: profiles still list when the submissions read fails."""
    for item in items:
        item.setdefault("verification_submission", None)
    if not items:
        return
    try:
        res = (
            get_mobile_client()
            .table("customer_verifications")
            .select("*")
            .in_("customer_id", [str(i["id"]) for i in items if i.get("id")])
            .order("created_at", desc=True)
            .execute()
        )
    except Exception:
        return
    latest: dict = {}
    for row in res.data or []:
        latest.setdefault(str(row.get("customer_id")), row)
    for item in items:
        row = latest.get(str(item.get("id")))
        if not row:
            continue
        docs = dict(row.get("documents") or {})
        for key in ("cnic_front_path", "cnic_back_path", "profile_photo_path"):
            if docs.get(key):
                docs[key.replace("_path", "_url")] = _signed_url(
                    _CUSTOMER_DOCS_BUCKET, docs[key]
                )
        item["verification_submission"] = {
            "id": row.get("id"),
            "status": row.get("status"),
            "rejection_reason": row.get("rejection_reason"),
            "created_at": row.get("created_at"),
            "documents": docs,
        }


def list_customers(
    verification_status: str | None, page: int, page_size: int
) -> dict:
    q = (
        get_mobile_client()
        .table("customer_profiles")
        .select("*")
        .order("created_at", desc=True)
    )
    if verification_status == "pending":
        # "Pending" on the approvals screen = awaiting a decision:
        # never submitted (pending) or submitted and under review.
        q = q.in_("verification_status", ["pending", "submitted"])
    elif verification_status:
        q = q.eq("verification_status", verification_status)
    start = max(0, (page - 1) * page_size)
    res = q.range(start, start + page_size - 1).execute()
    items = res.data or []
    _attach_customer_kyc(items)
    return {
        "items": items,
        "page": page,
        "page_size": page_size,
        "counts": _status_counts("customer_profiles"),
    }


def verify_customer(
    customer_id: str,
    approved: bool,
    rejection_reason: str | None,
    area_manager_id: str | None,
) -> dict:
    customer = _get_by_id("customer_profiles", customer_id, "Customer not found.")
    new_status = "approved" if approved else "rejected"
    # Sync the latest KYC submission row FIRST (fail closed: if this write
    # fails, the profile below is untouched and staff can retry). Without
    # this, the submission row stays 'submitted' forever, so the status
    # endpoint never reflects the decision and a rejected customer can never
    # resubmit (has_active_submission stays true).
    latest = (
        get_mobile_client()
        .table("customer_verifications")
        .select("id")
        .eq("customer_id", customer_id)
        # created_at, not submitted_at: the table DDL defines no
        # submitted_at column (see verification_service).
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    if latest.data:
        get_mobile_client().table("customer_verifications").update(
            {
                "status": new_status,
                "rejection_reason": rejection_reason if not approved else None,
                "updated_at": _now_iso(),
            }
        ).eq("id", latest.data[0]["id"]).execute()
    payload: dict = {"verification_status": new_status, "updated_at": _now_iso()}
    if area_manager_id is not None:
        payload["area_manager_id"] = area_manager_id
    res = (
        get_mobile_client()
        .table("customer_profiles")
        .update(payload)
        .eq("id", customer_id)
        .execute()
    )
    updated = (res.data or [customer])[0]
    _notify(
        customer_id,
        f"Verification {new_status}",
        (
            "Your account verification was approved."
            if approved
            else f"Your verification was rejected. Reason: {rejection_reason or 'not specified'}"
        ),
        "verification",
    )
    _audit(
        "customer.verify",
        "customer_profiles",
        customer_id,
        {
            "approved": approved,
            "verification_status": new_status,
            "rejection_reason": rejection_reason,
            "area_manager_id": area_manager_id,
        },
    )
    return updated

# ----------------------------------------------------------------- riders ----
# SuperAdmin approval writes the MOBILE rider_profiles row directly — the
# same verification_status the app's incoming/accept gate checks. (The web
# `riders` mirror + set_verification RPC never synced back, so web approval
# previously did nothing in the app.)


def _attach_rider_documents(items: list[dict]) -> None:
    """Attach each rider's uploaded documents with signed URLs (fail-open)."""
    for item in items:
        item.setdefault("documents", [])
    if not items:
        return
    try:
        res = (
            get_mobile_client()
            .table("rider_documents")
            .select("*")
            .in_("rider_id", [str(i["id"]) for i in items if i.get("id")])
            .execute()
        )
    except Exception:
        return
    by_rider: dict = {}
    for row in res.data or []:
        doc = {
            "id": row.get("id"),
            "doc_type": row.get("doc_type"),
            "path": row.get("path"),
            "uploaded_at": row.get("uploaded_at") or row.get("created_at"),
            "url": _signed_url(_RIDER_DOCS_BUCKET, row.get("path")),
        }
        by_rider.setdefault(str(row.get("rider_id")), []).append(doc)
    for item in items:
        item["documents"] = by_rider.get(str(item.get("id")), [])


def list_riders(
    verification_status: str | None, page: int, page_size: int
) -> dict:
    q = (
        get_mobile_client()
        .table("rider_profiles")
        .select("*")
        .order("created_at", desc=True)
    )
    if verification_status == "pending":
        # Awaiting a decision: profile created (pending) or documents
        # submitted for review (submitted).
        q = q.in_("verification_status", ["pending", "submitted"])
    elif verification_status:
        q = q.eq("verification_status", verification_status)
    start = max(0, (page - 1) * page_size)
    res = q.range(start, start + page_size - 1).execute()
    items = res.data or []
    _attach_rider_documents(items)
    return {
        "items": items,
        "page": page,
        "page_size": page_size,
        "counts": _status_counts("rider_profiles"),
    }


def verify_rider(
    rider_id: str, approved: bool, rejection_reason: str | None
) -> dict:
    rider = _get_by_id("rider_profiles", rider_id, "Rider not found.")
    new_status = "approved" if approved else "rejected"
    payload: dict = {
        "verification_status": new_status,
        "rejection_reason": None if approved else rejection_reason,
        "updated_at": _now_iso(),
    }
    try:
        res = (
            get_mobile_client()
            .table("rider_profiles")
            .update(payload)
            .eq("id", rider_id)
            .execute()
        )
    except Exception:
        # Older rider_profiles DDL may lack rejection_reason; the status
        # flip (what the app gates on) must still land.
        payload.pop("rejection_reason", None)
        res = (
            get_mobile_client()
            .table("rider_profiles")
            .update(payload)
            .eq("id", rider_id)
            .execute()
        )
    updated = (res.data or [{**rider, **payload}])[0]
    _audit(
        "rider.verify",
        "rider_profiles",
        rider_id,
        {
            "approved": approved,
            "verification_status": new_status,
            "rejection_reason": rejection_reason,
        },
    )
    return updated


def verify_order_payment(order_id: str, verified: bool, note: str | None) -> dict:
    rows = get_mobile_client().table("customer_payments").select("*").eq("order_id", order_id).limit(1).execute().data or []
    if not rows:
        orows = get_mobile_client().table("customer_orders").select("id").eq("web_order_id", order_id).limit(1).execute().data or []
        if orows:
            rows = get_mobile_client().table("customer_payments").select("*").eq("order_id", str(orows[0]["id"])).limit(1).execute().data or []
    if not rows:
        raise HTTPException(status_code=404, detail="Payment not found for this order.")
    return verify_payment(str(rows[0]["id"]), verified, note)
