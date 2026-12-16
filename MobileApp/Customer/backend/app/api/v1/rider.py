"""/rider — active delivery for an order: rider card, live location, chat, rating."""
from fastapi import APIRouter, Depends, HTTPException

from app.core.deps import get_current_customer, require_staff
from app.schemas.rider import DeliveryOut, LocationIn, MessageIn, RateIn, RiderInfo
from app.services import delivery_schedule, rider_portal_service, rider_service

router = APIRouter(prefix="/rider", tags=["rider"])


def _normalize_event(event):
    """Map a stored delivery event to the shape the app renders.

    Staff writes events as {status, at, note, by}; the track screen
    reads {type, message, created_at}. Original keys are kept so no
    existing reader breaks; only the missing aliases are filled in.
    """
    if not isinstance(event, dict):
        return {"type": "", "message": str(event), "created_at": None}
    out = dict(event)
    out["type"] = out.get("type") or out.get("status") or ""
    out["message"] = out.get("message") or out.get("note") or out.get("body") or ""
    out["created_at"] = out.get("created_at") or out.get("at")
    return out


def _normalize_message(message):
    """Add the created_at alias chat screens read (stored key is at)."""
    if not isinstance(message, dict):
        return message
    out = dict(message)
    out["created_at"] = out.get("created_at") or out.get("at")
    return out


def _normalize_messages(messages):
    if not isinstance(messages, list):
        return []
    return [_normalize_message(m) for m in messages]


def _delivery_out(row: dict) -> DeliveryOut:
    """Build DeliveryOut defensively. Rider info is returned as null with an
    honest message when the rider is not assigned yet — never fabricated.
    Once the order is delivered, the rider's info ends (2026-12-09
    rule 2): rider, live location and chat are all returned empty, and
    chat_closed is True (the messages were deleted at delivery)."""
    status = row.get("status")
    delivered = str(status) == "delivered"
    steps, current_step = rider_portal_service.delivery_steps(
        status, row.get("events")
    )
    if delivered:
        rider = None
        message = "Delivered. Rider details are no longer shown."
        live = {"latitude": None, "longitude": None}
        live_updated_at = None
        messages: list = []
        map_coords = {
            "shop_latitude": None,
            "shop_longitude": None,
            "customer_latitude": None,
            "customer_longitude": None,
        }
    else:
        map_coords = rider_portal_service.delivery_map_coords(row.get("order_id"))
        fields = rider_portal_service.order_delivery_fields(row.get("order_id"))
        if row.get("rider_name") or row.get("rider_id"):
            rider = RiderInfo(
                name=row.get("rider_name"),
                phone=row.get("rider_phone"),
                rating=row.get("rider_rating"),
                photo_path=row.get("rider_photo_path"),
                vehicle_label=row.get("vehicle_label"),
                vehicle_plate=row.get("vehicle_plate"),
            )
            message = None
        else:
            rider = None
            message = "Rider not assigned yet."
        live = {"latitude": row.get("current_latitude"), "longitude": row.get("current_longitude")}
        live_updated_at = row.get("location_updated_at") or row.get("updated_at")
        # Cancelled purges chat too (delivered handled above).
        if rider_service.chat_closed(row):
            if row.get("messages"):
                rider_service.purge_delivery_chat(str(row.get("id")))
            messages = []
        else:
            messages = _normalize_messages(row.get("messages"))
    return DeliveryOut(
        delivery_id=str(row.get("id")),
        order_id=str(row.get("order_id")),
        status=status,
        rider=rider,
        message=message,
        live=live,
        shop_latitude=map_coords["shop_latitude"],
        shop_longitude=map_coords["shop_longitude"],
        customer_latitude=map_coords["customer_latitude"],
        customer_longitude=map_coords["customer_longitude"],
        distance_km=None if delivered else fields.get("distance_km"),
        delivery_fee=None if delivered else fields.get("delivery_fee"),
        rider_to_customer_distance_km=None if delivered else delivery_schedule.distance_km(
            live["latitude"], live["longitude"],
            map_coords["customer_latitude"], map_coords["customer_longitude"],
        ),
        rider_to_shop_distance_km=None if delivered else delivery_schedule.distance_km(
            live["latitude"], live["longitude"],
            map_coords["shop_latitude"], map_coords["shop_longitude"],
        ),
        delivery_timing=None if delivered else fields.get("delivery_timing"),
        scheduled_date=None if delivered else fields.get("scheduled_date"),
        scheduled_time_slot=None if delivered else fields.get("scheduled_time_slot"),
        scheduled_label=None if delivered else fields.get("scheduled_label"),
        live_updated_at=live_updated_at,
        delivery_code=row.get("delivery_code"),
        messages=messages,
        events=[_normalize_event(e) for e in row.get("events")]
        if isinstance(row.get("events"), list)
        else [],
        steps=[{"key": s["key"], "label": s["label"]} for s in steps],
        current_step=current_step,
        chat_closed=rider_service.chat_closed(row),
    )


@router.get("/order/{order_id}", response_model=DeliveryOut)
def delivery_for_order(order_id: str, customer_id: str = Depends(get_current_customer)):
    row = rider_service.get_latest_delivery_for_order(order_id, customer_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Delivery not found for this order.")
    # Read receipts: customer viewing the thread marks rider/manager
    # messages read (WhatsApp double-tick on the rider's chat list).
    msgs = row.get("messages")
    if isinstance(msgs, list):
        changed = False
        for m in msgs:
            if isinstance(m, dict) and (m.get("sender_role") or m.get("from")) != "customer" and not m.get("read_by_customer"):
                m["read_by_customer"] = True
                changed = True
        if changed:
            try:
                from app.db.supabase_client import get_mobile_client
                get_mobile_client().table("customer_deliveries").update(
                    {"messages": msgs}
                ).eq("id", row.get("id")).execute()
            except Exception:  # noqa: BLE001 - receipts never break tracking
                pass
    return _delivery_out(row)


@router.post(
    "/deliveries/{delivery_id}/location",
    dependencies=[Depends(require_staff)],
)
def update_location(delivery_id: str, payload: LocationIn):
    """Live coordinates from the rider's device (staff-keyed, same
    X-Staff-Key pattern as the other staff endpoints). No GPS sender
    client exists yet; the rider app posts here when it has one."""
    row = rider_service.update_location(
        delivery_id, payload.latitude, payload.longitude
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    return {"ok": True}


@router.post("/deliveries/{delivery_id}/message")
def send_message(
    delivery_id: str,
    payload: MessageIn,
    customer_id: str = Depends(get_current_customer),
):
    try:
        messages = rider_service.append_customer_message(delivery_id, customer_id, payload.text)
    except ValueError as exc:
        if str(exc) == "chat_closed":
            raise HTTPException(
                status_code=410,
                detail="This chat is closed. The order is finished.",
            )
        raise
    if messages is None:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    return {"messages": _normalize_messages(messages)}


@router.post("/deliveries/{delivery_id}/rate")
def rate_delivery(
    delivery_id: str,
    payload: RateIn,
    customer_id: str = Depends(get_current_customer),
):
    try:
        row = rider_service.rate_delivery(delivery_id, customer_id, payload.rating, payload.comment)
    except ValueError as exc:
        if str(exc) == "not_delivered":
            raise HTTPException(
                status_code=422,
                detail="Delivery can only be rated after it is delivered.",
            )
        raise
    if row is None:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    return {"ok": True}
